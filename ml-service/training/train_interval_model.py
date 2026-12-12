"""Step A4: learn the expected-period window instead of a fixed +-3 days.

Run from the ml-service directory (after A1-A3 are in place):
    python training/train_interval_model.py

Trains two Gradient Boosting quantile models (10th and 90th percentile of the
next cycle length) so the window can be wider for variable users and narrower
for regular ones. It then measures, with participant-wise cross-validation,
how often the real next cycle length falls inside the window ("coverage") and
how wide the window is, and compares that with the old fixed +-3 days.

Outputs:
    models/interval_model.joblib       final quantile models (trained on all data)
    models/interval_evaluation.json    measured coverage / width
Quote only the numbers in the JSON file.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.impute import SimpleImputer
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import Pipeline

from evaluate_models import (
    BLEND_WEIGHT,
    add_personal_mean,
    age_group_of,
    out_of_fold_predictions,
)
from train_fehring_model import (
    DATA_PATH,
    FEATURE_COLUMNS,
    MODEL_DIR,
    N_SPLITS,
    prepare_data,
)

INTERVAL_MODEL_PATH = MODEL_DIR / "interval_model.joblib"
INTERVAL_RESULTS_PATH = MODEL_DIR / "interval_evaluation.json"

LOWER_Q = 0.10
UPPER_Q = 0.90
NOMINAL_COVERAGE = UPPER_Q - LOWER_Q   # 0.80
FIXED_TOLERANCE_DAYS = 3
MIN_CYCLE_LENGTH = 18
MAX_CYCLE_LENGTH = 60


def make_quantile_model(alpha: float) -> Pipeline:
    return Pipeline([
        ("impute", SimpleImputer(strategy="median")),
        ("model", GradientBoostingRegressor(
            loss="quantile", alpha=alpha,
            n_estimators=100, max_depth=2, learning_rate=0.05,
            subsample=0.8, min_samples_leaf=20, random_state=42)),
    ])


def interval_stats(actual, low, high) -> dict:
    actual = np.asarray(actual, dtype=float)
    low = np.asarray(low, dtype=float)
    high = np.asarray(high, dtype=float)
    # The app works in whole days: it rounds the window ends, as it rounds
    # the predicted cycle length, so coverage is measured the same way.
    inside = (actual >= np.round(low)) & (actual <= np.round(high))
    return {
        "n": int(len(actual)),
        "coverage_pct": round(float(inside.mean() * 100), 1),
        "mean_width_days": round(float(np.mean(high - low)), 2),
    }


def main() -> None:
    data = prepare_data(DATA_PATH)
    data["age_group"] = data["age"].map(age_group_of)
    data = add_personal_mean(data)

    y = data["target_next_cycle_length"].to_numpy(dtype=float)
    X = data[FEATURE_COLUMNS].astype("float64")
    groups = data["ClientID"].to_numpy()

    # Centre of the window = the app's blended prediction (out of fold).
    oof = out_of_fold_predictions(data)
    centre = oof["blend_extra_trees_with_personal_mean"].to_numpy()

    low = np.full(len(data), np.nan)
    high = np.full(len(data), np.nan)
    for tr, va in GroupKFold(n_splits=N_SPLITS).split(X, y, groups):
        assert not set(groups[tr]) & set(groups[va])
        lo_model = make_quantile_model(LOWER_Q).fit(X.iloc[tr], y[tr])
        hi_model = make_quantile_model(UPPER_Q).fit(X.iloc[tr], y[tr])
        low[va] = lo_model.predict(X.iloc[va])
        high[va] = hi_model.predict(X.iloc[va])

    # The window must contain the point estimate and stay in a valid range.
    low = np.clip(np.minimum(low, centre), MIN_CYCLE_LENGTH, MAX_CYCLE_LENGTH)
    high = np.clip(np.maximum(high, centre), MIN_CYCLE_LENGTH, MAX_CYCLE_LENGTH)

    # Old rule: predicted length rounded to a whole day, then +-3 days.
    fixed_low = np.round(centre) - FIXED_TOLERANCE_DAYS
    fixed_high = np.round(centre) + FIXED_TOLERANCE_DAYS

    result = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "dataset": DATA_PATH.name,
        "validation": f"GroupKFold, {N_SPLITS} folds, participant-wise",
        "centre": f"{int(BLEND_WEIGHT*100)}% Extra Trees + "
                  f"{int((1-BLEND_WEIGHT)*100)}% personal mean",
        "nominal_coverage_pct": round(NOMINAL_COVERAGE * 100),
        "overall": {
            "fixed_plus_minus_3_days": interval_stats(y, fixed_low, fixed_high),
            "quantile_window": interval_stats(y, low, high),
        },
        "by_age_group": {},
        "by_user_variability": {},
        "caveats": [
            "Exploratory evaluation on one research dataset; not clinical validation.",
            "Coverage near the nominal value means the window is well "
            "calibrated; it is not a guarantee for any single user.",
            "No participants under 18 or over 45.",
        ],
    }

    for name in sorted(data["age_group"].unique()):
        m = (data["age_group"] == name).to_numpy()
        result["by_age_group"][name] = {
            "participants": int(data.loc[m, "ClientID"].nunique()),
            "fixed_plus_minus_3_days": interval_stats(y[m], fixed_low[m], fixed_high[m]),
            "quantile_window": interval_stats(y[m], low[m], high[m]),
        }

    # Is the window wider for more variable users (the whole point)?
    std = data["rolling_cycle_std"]
    if std.notna().sum() > 30:
        cut = std.median()
        for label, m in (
            ("regular (std at or below median)", (std <= cut).to_numpy()),
            ("variable (std above median)", (std > cut).to_numpy()),
        ):
            result["by_user_variability"][label] = {
                "fixed_plus_minus_3_days": interval_stats(y[m], fixed_low[m], fixed_high[m]),
                "quantile_window": interval_stats(y[m], low[m], high[m]),
            }

    INTERVAL_RESULTS_PATH.parent.mkdir(parents=True, exist_ok=True)
    INTERVAL_RESULTS_PATH.write_text(json.dumps(result, indent=2))

    # Final models on all data, used by predict_from_node.py.
    joblib.dump({
        "lower": make_quantile_model(LOWER_Q).fit(X, y),
        "upper": make_quantile_model(UPPER_Q).fit(X, y),
        "feature_columns": FEATURE_COLUMNS,
        "lower_quantile": LOWER_Q,
        "upper_quantile": UPPER_Q,
        "created_at": result["created_at"],
    }, INTERVAL_MODEL_PATH)

    print(f"Nominal coverage: {result['nominal_coverage_pct']}%\n")
    for k, v in result["overall"].items():
        print(f"{k:26} coverage={v['coverage_pct']}%  width={v['mean_width_days']} days")
    print("\nBy age group:")
    for g, v in result["by_age_group"].items():
        print(f"  {g:12} n={v['participants']:3}  fixed={v['fixed_plus_minus_3_days']['coverage_pct']}%/"
              f"{v['fixed_plus_minus_3_days']['mean_width_days']}d   "
              f"quantile={v['quantile_window']['coverage_pct']}%/{v['quantile_window']['mean_width_days']}d")
    print("\nBy user variability:")
    for g, v in result["by_user_variability"].items():
        print(f"  {g:34} fixed={v['fixed_plus_minus_3_days']['coverage_pct']}%/"
              f"{v['fixed_plus_minus_3_days']['mean_width_days']}d   "
              f"quantile={v['quantile_window']['coverage_pct']}%/{v['quantile_window']['mean_width_days']}d")
    print(f"\nSaved: {INTERVAL_MODEL_PATH}\n       {INTERVAL_RESULTS_PATH}")


if __name__ == "__main__":
    main()