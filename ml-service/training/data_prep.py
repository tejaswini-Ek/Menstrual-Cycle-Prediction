"""Data-preparation helpers for the Fehring dataset (step A1).

In the raw file, Age / Height / Weight / BMI are recorded only once per
participant (usually on the first cycle row), so most rows show them as
missing. They do not change between a participant's cycles in this study,
so we carry each participant's recorded value to all of her rows.

Units in this dataset: Height = inches, Weight = pounds.
BMI = 703 * weight_lb / height_in**2
"""

from __future__ import annotations

import numpy as np
import pandas as pd

# Plausible ranges. Values outside them are treated as missing
# (for example Weight = 0 appears in the raw file).
HEIGHT_IN_RANGE = (48.0, 84.0)      # about 122 cm to 213 cm
WEIGHT_LB_RANGE = (66.0, 450.0)     # about 30 kg to 204 kg
BMI_RANGE = (12.0, 60.0)
AGE_RANGE = (10.0, 60.0)


def _clean_range(series: pd.Series, low: float, high: float) -> pd.Series:
    """Convert to numbers; anything outside [low, high] becomes NaN."""
    values = pd.to_numeric(series, errors="coerce")
    return values.where(values.between(low, high))


def bmi_from_inches_pounds(height_in, weight_lb):
    """Standard BMI formula for inches and pounds."""
    return 703.0 * weight_lb / (height_in ** 2)


def add_recovered_body_measures(data: pd.DataFrame) -> pd.DataFrame:
    """Return a copy of `data` with Age and BMI filled per participant.

    Adds these columns:
        bmi_recovered   BMI calculated from Height/Weight when both are valid,
                        otherwise the dataset's own BMI (if valid), carried
                        to every row of the participant.
        age_recovered   Age carried to every row of the participant.
    Participants with no usable value keep NaN (the model's imputer
    handles them, and we count them in `summarize_recovery`).
    """
    data = data.copy()

    for column in ("Height", "Weight", "BMI", "Age"):
        if column not in data.columns:
            data[column] = np.nan

    height = _clean_range(data["Height"], *HEIGHT_IN_RANGE)
    weight = _clean_range(data["Weight"], *WEIGHT_LB_RANGE)
    dataset_bmi = _clean_range(data["BMI"], *BMI_RANGE)
    age = _clean_range(data["Age"], *AGE_RANGE)

    calculated_bmi = _clean_range(
        bmi_from_inches_pounds(height, weight), *BMI_RANGE
    )

    # Prefer the calculated BMI; fall back to the dataset's BMI value.
    row_bmi = calculated_bmi.fillna(dataset_bmi)

    # One value per participant (first valid value), then copy to all rows.
    by_client = data["ClientID"]
    data["bmi_recovered"] = row_bmi.groupby(by_client).transform("first")
    data["age_recovered"] = age.groupby(by_client).transform("first")

    return data


def summarize_recovery(before: pd.DataFrame, after: pd.DataFrame) -> dict:
    """Counts for the report: how much data the fix recovered."""
    per_client = after.groupby("ClientID")[["bmi_recovered", "age_recovered"]].first()
    return {
        "rows": int(len(after)),
        "participants": int(per_client.shape[0]),
        "rows_with_bmi_before": int(
            pd.to_numeric(before.get("BMI"), errors="coerce").notna().sum()
        ),
        "rows_with_bmi_after": int(after["bmi_recovered"].notna().sum()),
        "rows_with_age_before": int(
            pd.to_numeric(before.get("Age"), errors="coerce").notna().sum()
        ),
        "rows_with_age_after": int(after["age_recovered"].notna().sum()),
        "participants_without_bmi": int(per_client["bmi_recovered"].isna().sum()),
        "participants_without_age": int(per_client["age_recovered"].isna().sum()),
    }