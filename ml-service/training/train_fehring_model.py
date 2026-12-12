
"""Train and evaluate a next-cycle-length model using Fehring data.

Run from the ml-service directory:
    python training/train_fehring_model.py
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from sklearn.ensemble import ExtraTreesRegressor, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    median_absolute_error,
    r2_score,
)
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import Pipeline
from data_prep import add_recovered_body_measures, summarize_recovery


SERVICE_DIR = Path(__file__).resolve().parents[1]

DATA_PATH = SERVICE_DIR / "data" / "Fehring_real_cycle_records_clean.csv"
MODEL_DIR = SERVICE_DIR / "models"

MODEL_PATH = MODEL_DIR / "fehring_cycle_model.joblib"
METRICS_PATH = MODEL_DIR / "fehring_cycle_model_metrics.json"

MIN_CYCLE_LENGTH = 18
MAX_CYCLE_LENGTH = 60
N_SPLITS = 5

FEATURE_COLUMNS = [
    "current_cycle_length",
    "previous_cycle_length",
    "rolling_cycle_mean",
    "rolling_cycle_std",
    "age",
    "bmi",
    "period_length",
]


def prepare_data(csv_path: Path) -> pd.DataFrame:
    """Create one supervised row for each cycle with a following cycle."""

    if not csv_path.exists():
        raise FileNotFoundError(
            f"Fehring CSV not found: {csv_path}\n"
            "Copy the cleaned CSV into ml-service/data and name it "
            "Fehring_real_cycle_records_clean.csv"
        )

    data = pd.read_csv(csv_path)

    required = [
        "ClientID",
        "CycleNumber",
        "LengthofCycle",
    ]

    missing = [
        column for column in required
        if column not in data.columns
    ]

    if missing:
        raise ValueError(
            f"Missing required Fehring columns: {missing}"
        )

    data = data.copy()

    # Step A1: Age/Height/Weight/BMI are recorded once per participant in the
    # raw file. Recover BMI (inches/pounds formula) and carry both Age and BMI
    # to every row of the same participant.
    raw_data = data.copy()
    data = add_recovered_body_measures(data)
    print("Body-measure recovery:", summarize_recovery(raw_data, data))

    data["LengthofCycle"] = pd.to_numeric(
        data["LengthofCycle"],
        errors="coerce",
    )

    data["CycleNumber"] = pd.to_numeric(
        data["CycleNumber"],
        errors="coerce",
    )

    data = data.dropna(
        subset=["ClientID", "CycleNumber", "LengthofCycle"]
    )

    data = data[
        data["LengthofCycle"].between(
            MIN_CYCLE_LENGTH,
            MAX_CYCLE_LENGTH,
        )
    ].copy()

    data = data.sort_values(
        ["ClientID", "CycleNumber"]
    ).reset_index(drop=True)

    # Exclude ambiguous repeated participant-cycle records.
    duplicate_mask = data.duplicated(
        subset=["ClientID", "CycleNumber"],
        keep=False,
    )

    if duplicate_mask.any():
        print(
            "Warning:",
            int(duplicate_mask.sum()),
            "rows have repeated participant-cycle combinations.",
        )

        data = data.loc[~duplicate_mask].copy()

    # Convert optional numeric fields.
    optional_columns = [
        "Age",
        "BMI",
        "LengthofMenses",
    ]

    for column in optional_columns:
        if column in data.columns:
            data[column] = pd.to_numeric(
                data[column],
                errors="coerce",
            )
        else:
            data[column] = np.nan

    # Each row uses information available at the end of that cycle.
    grouped = data.groupby("ClientID", sort=False)

    data["current_cycle_length"] = data["LengthofCycle"]

    data["previous_cycle_length"] = (
        grouped["LengthofCycle"].shift(1)
    )

    data["rolling_cycle_mean"] = (
        data.groupby("ClientID")["LengthofCycle"]
        .transform(
            lambda values: values.shift(1).rolling(
                window=3,
                min_periods=1,
            ).mean()
        )
    )

    data["rolling_cycle_std"] = (
        data.groupby("ClientID")["LengthofCycle"]
        .transform(
            lambda values: values.shift(1).rolling(
                window=3,
                min_periods=2,
            ).std()
        )
    )

    data["age"] = data["age_recovered"]
    data["bmi"] = data["bmi_recovered"]
    data["period_length"] = data["LengthofMenses"]

    # Target: the next recorded cycle length for the same participant.
    data["target_next_cycle_length"] = (
        data.groupby("ClientID")["LengthofCycle"].shift(-1)
    )

    # The last cycle for each participant has no known next-cycle target.
    data = data.dropna(
        subset=["target_next_cycle_length"]
    ).copy()

    data = data[
        data["target_next_cycle_length"].between(
            MIN_CYCLE_LENGTH,
            MAX_CYCLE_LENGTH,
        )
    ].reset_index(drop=True)

    if len(data) < N_SPLITS:
        raise ValueError(
            "Not enough supervised records for grouped cross-validation."
        )

    if data["ClientID"].nunique() < N_SPLITS:
        raise ValueError(
            f"At least {N_SPLITS} unique participants are required."
        )

    return data


def create_pipeline(model) -> Pipeline:
    """Build preprocessing and regression into one saved pipeline."""

    return Pipeline(
        steps=[
            (
                "imputer",
                SimpleImputer(strategy="median"),
            ),
            (
                "model",
                model,
            ),
        ]
    )


def create_models():
    return {
        "random_forest": create_pipeline(
            RandomForestRegressor(
                n_estimators=350,
                min_samples_leaf=3,
                max_features=0.8,
                random_state=42,
                n_jobs=-1,
            )
        ),
        "extra_trees": create_pipeline(
            ExtraTreesRegressor(
                n_estimators=350,
                min_samples_leaf=3,
                max_features=0.8,
                random_state=42,
                n_jobs=-1,
            )
        ),
    }


def calculate_metrics(actual, predicted):
    actual = np.asarray(actual, dtype=float)
    predicted = np.asarray(predicted, dtype=float)

    return {
        "mae_days": round(
            float(mean_absolute_error(actual, predicted)), 3
        ),
        "rmse_days": round(
            float(np.sqrt(mean_squared_error(actual, predicted))), 3
        ),
        "median_absolute_error_days": round(
            float(median_absolute_error(actual, predicted)), 3
        ),
        "r2": (
            round(float(r2_score(actual, predicted)), 4)
            if len(actual) > 1 else None
        ),
    }


def build_baselines(validation_data):
    """Calculate predictions using historical cycle information."""

    previous = validation_data[
        "current_cycle_length"
    ].to_numpy(dtype=float)

    history_mean = validation_data[
        "rolling_cycle_mean"
    ].to_numpy(dtype=float)

    return {
        "previous_cycle": np.clip(
            previous,
            MIN_CYCLE_LENGTH,
            MAX_CYCLE_LENGTH,
        ),
        "historical_mean": np.clip(
            np.where(
                np.isnan(history_mean),
                previous,
                history_mean,
            ),
            MIN_CYCLE_LENGTH,
            MAX_CYCLE_LENGTH,
        ),
    }


def evaluate_models(data):
    """Evaluate models without mixing participants across folds."""

    X = data[FEATURE_COLUMNS]
    y = data["target_next_cycle_length"].astype(float)
    groups = data["ClientID"]

    splitter = GroupKFold(n_splits=N_SPLITS)

    model_predictions = {
        name: np.full(len(data), np.nan)
        for name in create_models()
    }

    baseline_predictions = {
        "previous_cycle": np.full(len(data), np.nan),
        "historical_mean": np.full(len(data), np.nan),
    }

    fold_results = []

    for fold, (train_idx, validation_idx) in enumerate(
        splitter.split(X, y, groups),
        start=1,
    ):
        X_train = X.iloc[train_idx]
        X_validation = X.iloc[validation_idx]

        y_train = y.iloc[train_idx]
        y_validation = y.iloc[validation_idx]

        train_groups = set(groups.iloc[train_idx])
        validation_groups = set(groups.iloc[validation_idx])

        if train_groups.intersection(validation_groups):
            raise RuntimeError(
                "Participant leakage detected in cross-validation."
            )

        for name, model in create_models().items():
            model.fit(X_train, y_train)

            predictions = np.clip(
                model.predict(X_validation),
                MIN_CYCLE_LENGTH,
                MAX_CYCLE_LENGTH,
            )

            model_predictions[name][validation_idx] = predictions

        baselines = build_baselines(
            data.iloc[validation_idx]
        )

        for name, predictions in baselines.items():
            baseline_predictions[name][validation_idx] = predictions

        fold_results.append({
            "fold": fold,
            "training_records": len(train_idx),
            "validation_records": len(validation_idx),
            "training_participants": len(train_groups),
            "validation_participants": len(validation_groups),
        })

    all_predictions = {
        **baseline_predictions,
        **model_predictions,
    }

    comparison = {}

    for name, predictions in all_predictions.items():
        if np.isnan(predictions).any():
            raise RuntimeError(
                f"Missing cross-validation predictions for {name}."
            )

        comparison[name] = calculate_metrics(
            y,
            predictions,
        )

    return comparison, fold_results


def main():
    MODEL_DIR.mkdir(
        parents=True,
        exist_ok=True,
    )

    print("Loading Fehring dataset...")

    data = prepare_data(DATA_PATH)

    print("Usable supervised records:", len(data))
    print("Unique participants:", data["ClientID"].nunique())

    print("\nRunning participant-wise cross-validation...")

    comparison, fold_results = evaluate_models(data)

    print("\nCross-validation results:")

    for name, metrics in sorted(
        comparison.items(),
        key=lambda item: item[1]["mae_days"],
    ):
        print(
            f"{name}: "
            f"MAE={metrics['mae_days']} days, "
            f"RMSE={metrics['rmse_days']} days, "
            f"R2={metrics['r2']}"
        )

    # Choose the best ML model only if it beats both baselines.
    baseline_mae = min(
        comparison["previous_cycle"]["mae_days"],
        comparison["historical_mean"]["mae_days"],
    )

    model_names = [
        "random_forest",
        "extra_trees",
    ]

    best_model_name = min(
        model_names,
        key=lambda name: comparison[name]["mae_days"],
    )

    best_model_mae = comparison[
        best_model_name
    ]["mae_days"]

    if best_model_mae < baseline_mae:
        selected_model_name = best_model_name
        selection_reason = (
            "Selected because grouped cross-validation MAE "
            "was lower than both historical baselines."
        )
    else:
        selected_model_name = None
        selection_reason = (
            "No ML model outperformed both historical baselines. "
            "Use a historical baseline instead of the ML model."
        )

    # Fit candidate models on all eligible records for future inference.
    final_models = create_models()

    X = data[FEATURE_COLUMNS]
    y = data["target_next_cycle_length"].astype(float)

    for name, model in final_models.items():
        print(f"\nTraining final {name} model on all eligible records...")
        model.fit(X, y)

    bundle = {
        "dataset": "Fehring research dataset",
        "model_type": "next_cycle_length_regression",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "models": final_models,
        "selected_model": selected_model_name,
        "selection_reason": selection_reason,
        "feature_columns": FEATURE_COLUMNS,
        "min_cycle_length": MIN_CYCLE_LENGTH,
        "max_cycle_length": MAX_CYCLE_LENGTH,
        "training_records": int(len(data)),
        "unique_participants": int(data["ClientID"].nunique()),
        "baseline_metrics": {
            "previous_cycle": comparison["previous_cycle"],
            "historical_mean": comparison["historical_mean"],
        },
        "cross_validation_metrics": comparison,
    }

    metrics = {
        "dataset": DATA_PATH.name,
        "target": "next recorded cycle length",
        "training_records": int(len(data)),
        "unique_participants": int(data["ClientID"].nunique()),
        "features": FEATURE_COLUMNS,
        "cross_validation": {
            "method": "GroupKFold",
            "folds": N_SPLITS,
            "participant_leakage_check": "passed",
            "fold_details": fold_results,
        },
        "model_comparison": comparison,
        "selected_model": selected_model_name,
        "selection_reason": selection_reason,
        "notes": [
            "The target is the next recorded cycle length in days.",
            "Participants are kept separate across validation folds.",
            "No calendar period date is predicted by this model.",
            "Missing values are imputed within each training fold.",
            "Ovulation and luteal-phase fields are excluded.",
            "These results are exploratory and are not clinical validation.",
        ],
    }

    joblib.dump(bundle, MODEL_PATH)

    METRICS_PATH.write_text(
        json.dumps(metrics, indent=2),
        encoding="utf-8",
    )

    print("\nTraining completed.")
    print("Selected model:", selected_model_name)
    print("Reason:", selection_reason)
    print("Saved model:", MODEL_PATH)
    print("Saved metrics:", METRICS_PATH)


if __name__ == "__main__":
    main()
