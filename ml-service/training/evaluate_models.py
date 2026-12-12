"""Step A2: honest model comparison for next-cycle-length prediction.

Run from the ml-service directory:
    python training/evaluate_models.py

Every number is computed here from the real Fehring data with
participant-wise cross-validation (a participant's cycles are never in both
the training and the validation part of a fold). Results are written to
models/evaluation_results.json. Quote only numbers from that file.

This is an exploratory research-data evaluation, not clinical validation.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from sklearn.ensemble import (
    ExtraTreesRegressor,
    GradientBoostingRegressor,
    RandomForestRegressor,
)
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

# Re-use the exact data preparation used for training.
from train_fehring_model import (
    DATA_PATH,
    FEATURE_COLUMNS,
    MODEL_DIR,
    N_SPLITS,
    prepare_data,
)

try:  # XGBoost is optional: skipped (and reported) if not installed.
    from xgboost import XGBRegressor
except Exception:  # noqa: BLE001
    XGBRegressor = None

RESULTS_PATH = MODEL_DIR / "evaluation_results.json"
RANDOM_STATE = 42
BLEND_WEIGHT = 0.5  # same 50/50 blend as predict_from_node.py

# Age groups with real data in the Fehring set. Others have no participants.
AGE_GROUPS = [("18-24", 18, 24), ("25-34", 25, 34), ("35-45", 35, 45)]


# --------------------------------------------------------------------------
# Models
# --------------------------------------------------------------------------

def make_models() -> dict:
    """Name -> unfitted sklearn-style estimator (imputer inside each fold)."""
    impute = lambda: SimpleImputer(strategy="median")  # noqa: E731

    models = {
        "ridge": Pipeline([
            ("impute", impute()), ("scale", StandardScaler()),
            ("model", Ridge(alpha=1.0)),
        ]),
        "random_forest": Pipeline([
            ("impute", impute()),
            ("model", RandomForestRegressor(
                n_estimators=300, min_samples_leaf=5,
                random_state=RANDOM_STATE, n_jobs=-1)),
        ]),
        "extra_trees": Pipeline([
            ("impute", impute()),
            ("model", ExtraTreesRegressor(
                n_estimators=300, min_samples_leaf=5,
                random_state=RANDOM_STATE, n_jobs=-1)),
        ]),
        "gradient_boosting": Pipeline([
            ("impute", impute()),
            ("model", GradientBoostingRegressor(
                n_estimators=150, max_depth=2, learning_rate=0.05,
                subsample=0.8, random_state=RANDOM_STATE)),
        ]),
    }
    if XGBRegressor is not None:
        models["xgboost"] = Pipeline([
            ("impute", impute()),
            ("model", XGBRegressor(
                n_estimators=200, max_depth=2, learning_rate=0.05,
                subsample=0.8, random_state=RANDOM_STATE, n_jobs=1)),
        ])
    return models


# --------------------------------------------------------------------------
# Metrics
# --------------------------------------------------------------------------

def error_metrics(actual, predicted) -> dict:
    actual = np.asarray(actual, dtype=float)
    predicted = np.asarray(predicted, dtype=float)
    error = np.abs(actual - predicted)
    return {
        "n": int(len(actual)),
        "mae_days": round(float(error.mean()), 3),
        "rmse_days": round(float(np.sqrt(np.mean((actual - predicted) ** 2))), 3),
        "median_abs_error_days": round(float(np.median(error)), 3),
        "within_2_days_pct": round(float((error <= 2).mean() * 100), 1),
        "within_3_days_pct": round(float((error <= 3).mean() * 100), 1),
    }


def age_group_of(age) -> str:
    if pd.isna(age):
        return "age unknown"
    age = float(age)
    for name, low, high in AGE_GROUPS:
        if low <= age < high + 1:
            return name
    return "outside 18-45"


# --------------------------------------------------------------------------
# Evaluation
# --------------------------------------------------------------------------

def add_personal_mean(data: pd.DataFrame) -> pd.DataFrame:
    """Mean of ALL completed cycles so far (what the app's personal average
    uses). Uses only cycles up to and including the current one, so it never
    sees the target."""
    data = data.copy()
    data["personal_mean"] = (
        data.groupby("ClientID")["current_cycle_length"]
        .transform(lambda v: v.expanding().mean())
    )
    return data


def out_of_fold_predictions(data: pd.DataFrame) -> pd.DataFrame:
    """One out-of-fold prediction per row for every method."""
    y = data["target_next_cycle_length"].to_numpy(dtype=float)
    groups = data["ClientID"].to_numpy()
    X = data[FEATURE_COLUMNS].astype("float64")

    predictions = {
        "baseline_previous_cycle": data["current_cycle_length"].to_numpy(dtype=float),
        "baseline_personal_mean": data["personal_mean"].to_numpy(dtype=float),
    }
    for name in make_models():
        predictions[name] = np.full(len(data), np.nan)

    splitter = GroupKFold(n_splits=N_SPLITS)
    for train_idx, valid_idx in splitter.split(X, y, groups):
        # No participant may appear on both sides of a fold.
        assert not set(groups[train_idx]) & set(groups[valid_idx])
        for name, model in make_models().items():
            model.fit(X.iloc[train_idx], y[train_idx])
            predictions[name][valid_idx] = model.predict(X.iloc[valid_idx])

    out = pd.DataFrame(predictions, index=data.index)

    # The app's blend: 50% model + 50% personal mean (for each tree model).
    for name in ("extra_trees", "random_forest", "gradient_boosting", "xgboost"):
        if name in out:
            out[f"blend_{name}_with_personal_mean"] = (
                BLEND_WEIGHT * out[name]
                + (1 - BLEND_WEIGHT) * out["baseline_personal_mean"]
            )
    return out


def evaluate(data: pd.DataFrame) -> dict:
    preds = out_of_fold_predictions(data)
    y = data["target_next_cycle_length"]
    groups = data["age_group"]

    overall = {name: error_metrics(y, preds[name]) for name in preds}
    by_age = {}
    for group in [g[0] for g in AGE_GROUPS] + ["outside 18-45", "age unknown"]:
        mask = (groups == group).to_numpy()
        if mask.sum() == 0:
            continue
        by_age[group] = {
            "participants": int(data.loc[mask, "ClientID"].nunique()),
            "records": int(mask.sum()),
            "methods": {name: error_metrics(y[mask], preds.loc[mask, name])
                        for name in preds},
        }
    return {"overall": overall, "by_age_group": by_age}


def main() -> None:
    data = prepare_data(DATA_PATH)
    data["age_group"] = data["age"].map(age_group_of)
    data = add_personal_mean(data)

    # (a) With the A1 fix: Age/BMI recovered per participant.
    after_fix = evaluate(data)

    # (b) Without it: raw per-row Age/BMI (mostly missing), for comparison.
    raw = data.copy()
    raw["age"] = raw["Age"]
    raw["bmi"] = raw["BMI"]
    before_fix = evaluate(raw)["overall"]

    results = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "dataset": DATA_PATH.name,
        "target": "next recorded cycle length (days)",
        "records": int(len(data)),
        "participants": int(data["ClientID"].nunique()),
        "validation": f"GroupKFold, {N_SPLITS} folds, participant-wise",
        "blend": f"{int(BLEND_WEIGHT*100)}% model + "
                 f"{int((1-BLEND_WEIGHT)*100)}% personal mean",
        "xgboost_included": XGBRegressor is not None,
        "features": FEATURE_COLUMNS,
        "with_age_bmi_recovery": after_fix,
        "without_age_bmi_recovery_overall": before_fix,
        "caveats": [
            "Exploratory evaluation on one research dataset; not clinical validation.",
            "No participants under 18 or over 45 exist in this dataset.",
            "Small age groups give unstable estimates; see the counts.",
        ],
    }
    RESULTS_PATH.parent.mkdir(parents=True, exist_ok=True)
    RESULTS_PATH.write_text(json.dumps(results, indent=2))

    # Readable summary
    print(f"\nRecords: {results['records']}  Participants: {results['participants']}")
    print(f"XGBoost included: {results['xgboost_included']}\n")
    print(f"{'method':46} {'MAE':>6} {'RMSE':>6} {'<=2d%':>6} {'<=3d%':>6}")
    for name, m in after_fix["overall"].items():
        print(f"{name:46} {m['mae_days']:6.3f} {m['rmse_days']:6.3f} "
              f"{m['within_2_days_pct']:6.1f} {m['within_3_days_pct']:6.1f}")
    print("\nMAE without age/BMI recovery (for comparison):")
    for name in ("extra_trees", "blend_extra_trees_with_personal_mean"):
        print(f"  {name}: {before_fix[name]['mae_days']}")
    print("\nBy age group (MAE):")
    for group, info in after_fix["by_age_group"].items():
        et = info["methods"]["extra_trees"]["mae_days"]
        pm = info["methods"]["baseline_personal_mean"]["mae_days"]
        bl = info["methods"]["blend_extra_trees_with_personal_mean"]["mae_days"]
        print(f"  {group:14} participants={info['participants']:3} "
              f"records={info['records']:4}  extra_trees={et}  "
              f"personal_mean={pm}  blend={bl}")
    print(f"\nSaved: {RESULTS_PATH}")


if __name__ == "__main__":
    main()