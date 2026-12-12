"""Step A3: does age help, and which method should each age group use?

Run from the ml-service directory (after evaluate_models.py works):
    python training/age_group_analysis.py

Part 1 tests whether age information improves the Extra Trees model.
Part 2 writes models/age_group_policy.json: for each age group, which
prediction method to use and why. The app (steps B2/C1) reads this file.

All numbers come from participant-wise cross-validation on the real
Fehring data. Choices are made on the same data they are measured on, so
they are slightly optimistic; groups with few participants are not given
their own choice.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone

import numpy as np
import pandas as pd
from sklearn.ensemble import ExtraTreesRegressor
from sklearn.impute import SimpleImputer
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import Pipeline

from evaluate_models import (
    AGE_GROUPS,
    add_personal_mean,
    age_group_of,
    error_metrics,
    out_of_fold_predictions,
)
from train_fehring_model import (
    DATA_PATH,
    FEATURE_COLUMNS,
    MODEL_DIR,
    N_SPLITS,
    prepare_data,
)

POLICY_PATH = MODEL_DIR / "age_group_policy.json"
MIN_PARTICIPANTS_FOR_OWN_CHOICE = 20   # fewer than this -> use the default
MIN_IMPROVEMENT_DAYS = 0.05            # smaller differences are treated as noise
DEFAULT_METHOD = "blend_extra_trees_with_personal_mean"
CANDIDATES = [
    "baseline_personal_mean",
    "extra_trees",
    "blend_extra_trees_with_personal_mean",
]
GROUP_NAMES = [g[0] for g in AGE_GROUPS]


def extra_trees():
    return Pipeline([
        ("impute", SimpleImputer(strategy="median")),
        ("model", ExtraTreesRegressor(
            n_estimators=300, min_samples_leaf=5,
            random_state=42, n_jobs=-1)),
    ])


def cv_mae(data: pd.DataFrame, columns: list[str]) -> float:
    """Out-of-fold MAE of Extra Trees using the given feature columns."""
    y = data["target_next_cycle_length"].to_numpy(dtype=float)
    X = data[columns].astype("float64")
    groups = data["ClientID"].to_numpy()
    pred = np.full(len(data), np.nan)
    for tr, va in GroupKFold(n_splits=N_SPLITS).split(X, y, groups):
        model = extra_trees()
        model.fit(X.iloc[tr], y[tr])
        pred[va] = model.predict(X.iloc[va])
    return round(float(np.mean(np.abs(y - pred))), 3)


def age_feature_test(data: pd.DataFrame) -> dict:
    """Compare: no age / age as a number (current) / number + age group."""
    with_group = data.copy()
    dummy_cols = []
    for name in GROUP_NAMES:
        col = f"age_group_{name}"
        with_group[col] = (with_group["age_group"] == name).astype(float)
        dummy_cols.append(col)

    no_age = [c for c in FEATURE_COLUMNS if c != "age"]
    return {
        "extra_trees_without_age_mae": cv_mae(data, no_age),
        "extra_trees_with_age_number_mae": cv_mae(data, FEATURE_COLUMNS),
        "extra_trees_with_age_number_and_group_mae": cv_mae(
            with_group, FEATURE_COLUMNS + dummy_cols),
    }


def choose_policy(data: pd.DataFrame, preds: pd.DataFrame) -> dict:
    y = data["target_next_cycle_length"]
    groups = {}
    for name in GROUP_NAMES:
        mask = (data["age_group"] == name).to_numpy()
        participants = int(data.loc[mask, "ClientID"].nunique())
        metrics = {m: error_metrics(y[mask], preds.loc[mask, m])
                   for m in CANDIDATES}
        default_mae = metrics[DEFAULT_METHOD]["mae_days"]

        method, reason = DEFAULT_METHOD, "default method"
        if participants < MIN_PARTICIPANTS_FOR_OWN_CHOICE:
            reason = (f"only {participants} participants; "
                      "too few for a separate choice")
        else:
            best = min(CANDIDATES, key=lambda m: metrics[m]["mae_days"])
            gain = default_mae - metrics[best]["mae_days"]
            if best != DEFAULT_METHOD and gain >= MIN_IMPROVEMENT_DAYS:
                method = best
                reason = (f"{best} was {gain:.3f} days better than the "
                          "default in cross-validation")
            else:
                reason = ("no alternative beat the default by "
                          f"{MIN_IMPROVEMENT_DAYS} days or more")

        groups[name] = {
            "participants": participants,
            "records": int(mask.sum()),
            "method": method,
            "reason": reason,
            "mae_days_by_method": {m: metrics[m]["mae_days"] for m in CANDIDATES},
            "within_3_days_pct_chosen": metrics[method]["within_3_days_pct"],
        }

    groups["under_18"] = {
        "participants": 0, "records": 0,
        "method": "baseline_personal_mean",
        "reason": "no participants under 18 in the dataset; show a general "
                  "estimate with a wider range and say it is less certain",
    }
    groups["46_and_above"] = {
        "participants": 0, "records": 0,
        "method": "baseline_personal_mean",
        "reason": "no participants over 45 in the dataset; show a general "
                  "estimate with a wider range and say it is less certain",
    }
    return groups


def main() -> None:
    data = prepare_data(DATA_PATH)
    data["age_group"] = data["age"].map(age_group_of)
    data = add_personal_mean(data)

    feature_test = age_feature_test(data)
    preds = out_of_fold_predictions(data)
    policy = choose_policy(data, preds)

    out = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "dataset": DATA_PATH.name,
        "age_feature_test": feature_test,
        "rules": {
            "min_participants_for_own_choice": MIN_PARTICIPANTS_FOR_OWN_CHOICE,
            "min_improvement_days": MIN_IMPROVEMENT_DAYS,
            "default_method": DEFAULT_METHOD,
        },
        "policy_by_age_group": policy,
        "caveats": [
            "Choices are made on the same cross-validation data they are "
            "measured on, so they are slightly optimistic.",
            "Groups with few participants give unstable estimates.",
            "No participants under 18 or over 45; those groups use a general "
            "estimate and must be shown as less certain.",
        ],
    }
    POLICY_PATH.parent.mkdir(parents=True, exist_ok=True)
    POLICY_PATH.write_text(json.dumps(out, indent=2))

    print("Does age help? (Extra Trees MAE, days)")
    for k, v in feature_test.items():
        print(f"  {k}: {v}")
    print("\nPolicy by age group:")
    for name, info in policy.items():
        print(f"  {name:13} n={info['participants']:3}  -> {info['method']}")
        print(f"                 {info['reason']}")
    print(f"\nSaved: {POLICY_PATH}")


if __name__ == "__main__":
    main()