
"""Feature construction shared by model training and live inference."""

from __future__ import annotations

import pandas as pd

from utils.preprocessing import FEATURE_COLUMNS


def features_from_dataset(data: pd.DataFrame) -> pd.DataFrame:
    """Return training features in the expected column order."""
    return data.loc[:, FEATURE_COLUMNS].copy()


def features_from_user(user) -> pd.DataFrame:
    """
    Build prediction features from a UserInput object.

    Stage 1:
        Current cycle length is unknown and remains None.

    Stage 2:
        Current cycle length is available and included.
    """

    history = list(
        getattr(user, "previous_cycle_lengths", []) or []
    )

    # History must contain completed cycles only,
    # ordered from oldest to newest.
    previous = history[-1] if history else None

    recent_history = history[-3:]

    rolling_mean = (
        sum(recent_history) / len(recent_history)
        if recent_history
        else None
    )

    rolling_std = (
        float(pd.Series(recent_history, dtype="float64").std())
        if len(recent_history) > 1
        else None
    )

    current_cycle_length = (
        user.cycle_length
        if user.stage == "updated"
        else None
    )

    row = {
        "age": user.age,
        "bmi": user.bmi,
        "stress_level": user.stress_level,
        "exercise_frequency": user.exercise_frequency,
        "sleep_hours": user.sleep_hours,
        "diet": user.diet,

        "cycle_start_month": user.cycle_start_date.month,

        "cycle_start_day_of_year":
            user.cycle_start_date.timetuple().tm_yday,

        "current_cycle_length": current_cycle_length,

        "period_length": user.period_length,

        "previous_cycle_length": previous,

        "rolling_cycle_mean": rolling_mean,

        "rolling_cycle_std": rolling_std,

        "symptoms": (
            ", ".join(user.symptoms)
            if user.symptoms
            else "None"
        ),
    }

    return pd.DataFrame(
        [row],
        columns=FEATURE_COLUMNS
    )
