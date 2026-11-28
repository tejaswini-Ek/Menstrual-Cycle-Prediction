"""Data loading and preprocessing for menstrual-cycle prediction.

Dataset modes:
    original  : use only the original 895-record dataset (default).
    augmented : use the combined original + synthetic dataset.
    synthetic : use only records marked Synthetic in the augmented dataset.

Set MENSTRUAL_DATASET_MODE=original|augmented|synthetic to choose a default.
Training scripts can also call load_datasets(dataset_mode="augmented").

Important:
Synthetic rows are identified by record_type. Keep them out of final test
sets when reporting performance on original observations.
"""

from __future__ import annotations

import os
import re
import zipfile
from pathlib import Path
from typing import Optional

import numpy as np
import pandas as pd

from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler


# ---------------------------------------------------------------------
# 1. Feature configuration
# ---------------------------------------------------------------------

FEATURE_COLUMNS = [
    "age",
    "bmi",
    "stress_level",
    "exercise_frequency",
    "sleep_hours",
    "diet",
    "cycle_start_month",
    "cycle_start_day_of_year",
    "current_cycle_length",
    "period_length",
    "previous_cycle_length",
    "rolling_cycle_mean",
    "rolling_cycle_std",
    "symptoms",
]

INITIAL_FEATURE_COLUMNS = [
    column for column in FEATURE_COLUMNS
    if column not in [
        "current_cycle_length",
        "period_length",
        "symptoms",
    ]
]

UPDATED_FEATURE_COLUMNS = FEATURE_COLUMNS.copy()

NUMERIC_FEATURES = [
    "age",
    "bmi",
    "stress_level",
    "sleep_hours",
    "cycle_start_month",
    "cycle_start_day_of_year",
    "current_cycle_length",
    "period_length",
    "previous_cycle_length",
    "rolling_cycle_mean",
    "rolling_cycle_std",
]

CATEGORICAL_FEATURES = [
    "exercise_frequency",
    "diet",
    "symptoms",
]

TARGET_INITIAL = "cycle_length"
TARGET_UPDATED = "target_next_cycle_length"

MIN_CYCLE_LENGTH = 18
MAX_CYCLE_LENGTH = 60
MIN_AGE = 18
MAX_AGE = 45

DATASET_MODES = {"original", "augmented", "synthetic"}


# ---------------------------------------------------------------------
# 2. Column normalization
# ---------------------------------------------------------------------

def normalize_column_name(name: str) -> str:
    """Convert a column name to lowercase snake_case."""
    name = str(name).strip().lower()
    name = re.sub(r"[^a-z0-9]+", "_", name)
    return name.strip("_")


def normalize_dataset_columns(data: pd.DataFrame) -> pd.DataFrame:
    """Normalize column names and map common aliases."""
    data = data.copy()
    data.columns = [normalize_column_name(column) for column in data.columns]

    aliases = {
        "userid": "user_id",
        "user": "user_id",
        "user_identifier": "user_id",
        "participant_id": "user_id",
        "client_id": "user_id",
        "cycle_start": "cycle_start_date",
        "period_start_date": "cycle_start_date",
        "start_date": "cycle_start_date",
        "date_of_period": "cycle_start_date",
        "cycle_start": "cycle_start_date",
        "cycle_length_days": "cycle_length",
        "length_of_cycle": "cycle_length",
        "lengthofcycle": "cycle_length",
        "period_length_days": "period_length",
        "length_of_menses": "period_length",
        "lengthofmenses": "period_length",
        "stress": "stress_level",
        "sleep": "sleep_hours",
        "exercise": "exercise_frequency",
        "bmi_value": "bmi",
        "participant_age": "age",
        "recordtype": "record_type",
        "data_type": "record_type",
        "source_type": "record_type",
    }

    for old_name, new_name in aliases.items():
        if old_name in data.columns and new_name not in data.columns:
            data.rename(columns={old_name: new_name}, inplace=True)

    required_columns = [
        "user_id",
        "cycle_start_date",
        "cycle_length",
        "age",
    ]
    missing_columns = [
        column for column in required_columns if column not in data.columns
    ]
    if missing_columns:
        raise ValueError(
            f"Dataset is missing required columns: {missing_columns}. "
            f"Available columns: {list(data.columns)}"
        )

    # Old/original datasets may not have a source marker.
    if "record_type" not in data.columns:
        data["record_type"] = "Original"
    else:
        data["record_type"] = (
            data["record_type"].astype("string").str.strip().str.title()
        )
        data["record_type"] = data["record_type"].fillna("Original")
        data.loc[data["record_type"] == "", "record_type"] = "Original"

    return data


# ---------------------------------------------------------------------
# 3. Dataset file discovery and reading
# ---------------------------------------------------------------------

def _data_directory() -> Path:
    return Path(__file__).resolve().parents[1] / "data"


def _candidate_paths(dataset_mode: str) -> list[Path]:
    data_dir = _data_directory()
    root = Path(__file__).resolve().parents[1]

    if dataset_mode == "original":
        names = [
            "menstrual_cycle_dataset_original.csv",
            "menstrual_cycle_dataset_with_factors.csv",
            "menstrual_cycle_dataset_with_factors.zip",
        ]
    else:
        names = [
            "menstrual_cycle_dataset_augmented_8895.csv",
            "menstrual_cycle_dataset_augmented.csv",
            "menstrual_cycle_dataset_augmented.zip",
        ]

    paths = []
    for name in names:
        paths.extend([data_dir / name, root / name])
    return paths


def find_dataset(dataset_mode: Optional[str] = None) -> Path:
    """Find a dataset file for original, augmented, or synthetic mode.

    Calling find_dataset() without an argument preserves compatibility and
    uses the MENSTRUAL_DATASET_MODE environment variable, defaulting to
    original.
    """
    mode = (
        dataset_mode
        or os.getenv("MENSTRUAL_DATASET_MODE", "original")
    ).strip().lower()

    if mode not in DATASET_MODES:
        raise ValueError(
            f"Invalid dataset_mode '{mode}'. Choose from "
            f"{sorted(DATASET_MODES)}."
        )

    search_mode = "original" if mode == "original" else "augmented"
    for path in _candidate_paths(search_mode):
        if path.exists():
            return path

    if search_mode == "original":
        expected = (
            "menstrual_cycle_dataset_original.csv or "
            "menstrual_cycle_dataset_with_factors.csv"
        )
    else:
        expected = "menstrual_cycle_dataset_augmented_8895.csv"

    raise FileNotFoundError(
        f"Could not find {expected} in {_data_directory()}. "
        "Place the selected CSV in ml-service/data/."
    )


def read_csv_or_zip(file_path: Path) -> pd.DataFrame:
    """Read a CSV file or a CSV stored inside a ZIP archive."""
    file_path = Path(file_path)
    if not file_path.exists():
        raise FileNotFoundError(f"Dataset file does not exist: {file_path}")

    if file_path.suffix.lower() == ".zip":
        with zipfile.ZipFile(file_path, "r") as archive:
            csv_files = [
                name for name in archive.namelist()
                if name.lower().endswith(".csv")
                and not name.startswith("__MACOSX/")
            ]
            if not csv_files:
                raise FileNotFoundError(
                    f"No CSV file found inside {file_path}"
                )

            matching = [
                name for name in csv_files
                if "menstrual_cycle_dataset_with_factors" in name.lower()
            ]
            if len(matching) == 1:
                selected = matching[0]
            elif len(csv_files) == 1:
                selected = csv_files[0]
            else:
                raise ValueError(
                    "Multiple CSV files found in ZIP archive. "
                    f"Please make the intended file unambiguous: {csv_files}"
                )

            with archive.open(selected) as file:
                return pd.read_csv(file)

    return pd.read_csv(file_path)


# ---------------------------------------------------------------------
# 4. Select the requested data source
# ---------------------------------------------------------------------

def load_raw_dataset(dataset_mode: Optional[str] = None) -> pd.DataFrame:
    """Load raw records and preserve the Original/Synthetic marker."""
    mode = (
        dataset_mode
        or os.getenv("MENSTRUAL_DATASET_MODE", "original")
    ).strip().lower()

    if mode not in DATASET_MODES:
        raise ValueError(
            f"Invalid dataset_mode '{mode}'. Choose from "
            f"{sorted(DATASET_MODES)}."
        )

    path = find_dataset(mode)
    print(f"Dataset mode: {mode}")
    print(f"Dataset found: {path}")

    raw = normalize_dataset_columns(read_csv_or_zip(path))
    raw["record_type"] = raw["record_type"].astype("string").str.title()

    if mode == "synthetic":
        raw = raw[raw["record_type"] == "Synthetic"].copy()
        if raw.empty:
            raise ValueError(
                "Synthetic mode was selected, but no Synthetic records "
                "were found in the augmented dataset."
            )

    if mode == "original":
        # The original file is expected to contain only real/original rows.
        # If it has a marker, retain only Original rows.
        raw = raw[raw["record_type"] != "Synthetic"].copy()

    if raw.empty:
        raise ValueError(f"No records found for dataset mode '{mode}'.")

    return raw.reset_index(drop=True)


# ---------------------------------------------------------------------
# 5. Prepare historical features and targets
# ---------------------------------------------------------------------

def prepare_training_frame(data: pd.DataFrame) -> pd.DataFrame:
    """Build historical features and supervised targets.

    Each row represents one recorded cycle.
    Rolling history features use only cycles before the current row.
    target_next_cycle_length is the next recorded cycle length for the
    same participant.
    """
    data = normalize_dataset_columns(data)

    data["cycle_start_date"] = pd.to_datetime(
        data["cycle_start_date"], errors="coerce"
    )

    numeric_columns = [
        "age",
        "bmi",
        "stress_level",
        "sleep_hours",
        "cycle_length",
        "period_length",
    ]
    for column in numeric_columns:
        if column in data.columns:
            data[column] = pd.to_numeric(data[column], errors="coerce")

    data = data.dropna(
        subset=["user_id", "cycle_start_date", "cycle_length"]
    ).copy()

    data = data[
        data["cycle_length"].between(MIN_CYCLE_LENGTH, MAX_CYCLE_LENGTH)
    ].copy()

    data = data.sort_values(
        ["user_id", "cycle_start_date"]
    ).reset_index(drop=True)

    # Fill age only from the same participant's available age values.
    data["age"] = data.groupby("user_id")["age"].transform(
        lambda values: values.fillna(values.median())
    )
    data = data.dropna(subset=["age"]).copy()
    data = data[data["age"].between(MIN_AGE, MAX_AGE)].copy()

    data = data.sort_values(
        ["user_id", "cycle_start_date"]
    ).reset_index(drop=True)

    if data.empty:
        raise ValueError(
            "No usable records remain after validating age and cycle length."
        )

    grouped = data.groupby("user_id", sort=False)

    data["current_cycle_length"] = data["cycle_length"]
    data["previous_cycle_length"] = grouped["cycle_length"].shift(1)

    data["rolling_cycle_mean"] = (
        data.groupby("user_id")["cycle_length"]
        .transform(
            lambda values: values.shift(1).rolling(
                window=3, min_periods=1
            ).mean()
        )
    )

    data["rolling_cycle_std"] = (
        data.groupby("user_id")["cycle_length"]
        .transform(
            lambda values: values.shift(1).rolling(
                window=3, min_periods=2
            ).std()
        )
    )

    data["target_next_cycle_length"] = (
        data.groupby("user_id")["cycle_length"].shift(-1)
    )

    # Baseline available after the current cycle has completed.
    data["baseline_rolling_mean"] = (
        data.groupby("user_id")["cycle_length"]
        .transform(
            lambda values: values.rolling(
                window=3, min_periods=1
            ).mean()
        )
    )

    data["cycle_start_month"] = data["cycle_start_date"].dt.month
    data["cycle_start_day_of_year"] = (
        data["cycle_start_date"].dt.dayofyear
    )

    optional_columns = [
        "bmi",
        "stress_level",
        "exercise_frequency",
        "sleep_hours",
        "diet",
        "period_length",
        "symptoms",
    ]
    for column in optional_columns:
        if column not in data.columns:
            data[column] = np.nan

    for column in ["exercise_frequency", "diet", "symptoms"]:
        data[column] = data[column].astype("string").str.strip()
        data[column] = data[column].replace(
            {
                "": pd.NA,
                "nan": pd.NA,
                "None": pd.NA,
                "none": pd.NA,
                "NaN": pd.NA,
            }
        )

    data["age_group"] = pd.cut(
        data["age"],
        bins=[17, 24, 34, 45],
        labels=["18-24", "25-34", "35-45"],
        include_lowest=True,
    )

    # Keep the source marker for downstream split/evaluation logic.
    data["record_type"] = (
        data["record_type"].fillna("Original").astype("string").str.title()
    )

    return data.reset_index(drop=True)


# ---------------------------------------------------------------------
# 6. Load initial and updated datasets
# ---------------------------------------------------------------------

def load_datasets(
    dataset_mode: Optional[str] = None,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Load initial and updated prediction datasets.

    dataset_mode:
        original  -> original records only (safe default).
        augmented -> original + synthetic records.
        synthetic -> synthetic records only.

    The selected mode can also be set through MENSTRUAL_DATASET_MODE.
    The record_type column is retained in both returned frames.
    """
    mode = (
        dataset_mode
        or os.getenv("MENSTRUAL_DATASET_MODE", "original")
    ).strip().lower()

    raw_data = load_raw_dataset(mode)
    print("Selected source records:", len(raw_data))

    prepared = prepare_training_frame(raw_data)
    print("Prepared dataset records:", len(prepared))

    initial_data = prepared.dropna(
        subset=["cycle_length", "age"]
    ).copy()
    initial_data = initial_data[
        initial_data["cycle_length"].between(
            MIN_CYCLE_LENGTH, MAX_CYCLE_LENGTH
        )
    ].reset_index(drop=True)

    updated_data = prepared.dropna(
        subset=["target_next_cycle_length", "current_cycle_length", "age"]
    ).copy()
    updated_data = updated_data[
        updated_data["target_next_cycle_length"].between(
            MIN_CYCLE_LENGTH, MAX_CYCLE_LENGTH
        )
        & updated_data["current_cycle_length"].between(
            MIN_CYCLE_LENGTH, MAX_CYCLE_LENGTH
        )
    ].reset_index(drop=True)

    if initial_data.empty:
        raise ValueError("Initial prediction dataset is empty.")
    if updated_data.empty:
        raise ValueError("Updated prediction dataset is empty.")

    print("\nDataset summary:")
    print("Mode:", mode)
    print("Initial records:", len(initial_data))
    print("Updated records:", len(updated_data))
    print("Unique users:", prepared["user_id"].nunique())
    print(
        "Original records:",
        int((prepared["record_type"] != "Synthetic").sum()),
    )
    print(
        "Synthetic records:",
        int((prepared["record_type"] == "Synthetic").sum()),
    )

    return initial_data, updated_data


def load_dataset(dataset_mode: Optional[str] = None) -> pd.DataFrame:
    """Backward-compatible loader returning the updated dataset."""
    _, updated_data = load_datasets(dataset_mode=dataset_mode)
    return updated_data


# ---------------------------------------------------------------------
# 7. Feature and target selection
# ---------------------------------------------------------------------

def split_features_target(
    data: pd.DataFrame,
    stage: str = "updated",
):
    """Return model features and target for the selected prediction stage."""
    if stage == "initial":
        feature_columns = INITIAL_FEATURE_COLUMNS
        target_column = TARGET_INITIAL
    elif stage == "updated":
        feature_columns = UPDATED_FEATURE_COLUMNS
        target_column = TARGET_UPDATED
    else:
        raise ValueError("stage must be either 'initial' or 'updated'.")

    missing_columns = [
        column for column in feature_columns + [target_column]
        if column not in data.columns
    ]
    if missing_columns:
        raise ValueError(
            f"Missing columns for {stage} training: {missing_columns}"
        )

    return data[feature_columns].copy(), data[target_column].copy()


# ---------------------------------------------------------------------
# 8. Preprocessing pipeline
# ---------------------------------------------------------------------

def create_preprocessor(stage: str = "updated") -> ColumnTransformer:
    """Create numeric and categorical preprocessing for a model stage."""
    if stage == "initial":
        feature_columns = INITIAL_FEATURE_COLUMNS
    elif stage == "updated":
        feature_columns = UPDATED_FEATURE_COLUMNS
    else:
        raise ValueError("stage must be either 'initial' or 'updated'.")

    numeric_features = [
        column for column in NUMERIC_FEATURES
        if column in feature_columns
    ]
    categorical_features = [
        column for column in CATEGORICAL_FEATURES
        if column in feature_columns
    ]

    transformers = []

    if numeric_features:
        numeric_pipeline = Pipeline(
            steps=[
                ("imputer", SimpleImputer(strategy="median")),
                ("scaler", StandardScaler()),
            ]
        )
        transformers.append(
            ("num", numeric_pipeline, numeric_features)
        )

    if categorical_features:
        categorical_pipeline = Pipeline(
            steps=[
                (
                    "imputer",
                    SimpleImputer(
                        strategy="most_frequent",
                        keep_empty_features=True,
                    ),
                ),
                (
                    "encoder",
                    OneHotEncoder(
                        handle_unknown="ignore",
                        sparse_output=False,
                    ),
                ),
            ]
        )
        transformers.append(
            ("cat", categorical_pipeline, categorical_features)
        )

    return ColumnTransformer(
        transformers=transformers,
        remainder="drop",
    )


# ---------------------------------------------------------------------
# 9. Original-only evaluation helper
# ---------------------------------------------------------------------

def split_original_and_synthetic(
    data: pd.DataFrame,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Separate original and synthetic records using record_type.

    Use original records for final evaluation. Synthetic records may be
    included in training experiments, but must not be described as real
    patient observations.
    """
    if "record_type" not in data.columns:
        raise ValueError(
            "record_type is missing. Load data through load_datasets() "
            "so original and synthetic records remain identifiable."
        )

    record_type = data["record_type"].astype("string").str.strip().str.title()
    original = data[record_type != "Synthetic"].copy()
    synthetic = data[record_type == "Synthetic"].copy()

    return original.reset_index(drop=True), synthetic.reset_index(drop=True)
