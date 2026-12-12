"""Step A6 (part 1): which inputs does the model rely on?

Run from the ml-service directory (after A1-A2 are in place):
    python training/explain_model.py

Method: permutation importance with participant-wise cross-validation. For
each validation fold, one input at a time is shuffled and we measure how much
the model's average error (MAE, in days) gets worse. A bigger increase means
the model relies more on that input.

Output: models/feature_importance.json
Quote only the numbers in that file.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone

import numpy as np
from sklearn.model_selection import GroupKFold

from evaluate_models import make_models
from train_fehring_model import (
    DATA_PATH,
    FEATURE_COLUMNS,
    MODEL_DIR,
    N_SPLITS,
    prepare_data,
)

IMPORTANCE_PATH = MODEL_DIR / "feature_importance.json"
N_REPEATS = 10
RANDOM_STATE = 42

PLAIN_LABELS = {
    "current_cycle_length": "your most recent cycle length",
    "previous_cycle_length": "the cycle before your most recent one",
    "rolling_cycle_mean": "the average of your last few cycles",
    "rolling_cycle_std": "how much your recent cycles vary",
    "age": "your age",
    "bmi": "your BMI",
    "period_length": "how many days your period lasts",
}


def main() -> None:
    data = prepare_data(DATA_PATH)
    y = data["target_next_cycle_length"].to_numpy(dtype=float)
    X = data[FEATURE_COLUMNS].astype("float64")
    groups = data["ClientID"].to_numpy()
    rng = np.random.default_rng(RANDOM_STATE)

    increases = {c: [] for c in FEATURE_COLUMNS}
    base_errors = []

    for tr, va in GroupKFold(n_splits=N_SPLITS).split(X, y, groups):
        model = make_models()["extra_trees"]
        model.fit(X.iloc[tr], y[tr])
        X_va = X.iloc[va].copy()
        base = float(np.mean(np.abs(y[va] - model.predict(X_va))))
        base_errors.append(base)
        for column in FEATURE_COLUMNS:
            diffs = []
            for _ in range(N_REPEATS):
                shuffled = X_va.copy()
                shuffled[column] = rng.permutation(shuffled[column].to_numpy())
                err = float(np.mean(np.abs(y[va] - model.predict(shuffled))))
                diffs.append(err - base)
            increases[column].append(float(np.mean(diffs)))

    rows = []
    for column in FEATURE_COLUMNS:
        values = np.array(increases[column])
        rows.append({
            "feature": column,
            "plain_label": PLAIN_LABELS[column],
            "mae_increase_days_when_shuffled": round(float(values.mean()), 3),
            "fold_std": round(float(values.std()), 3),
            "missing_share_pct": round(float(X[column].isna().mean() * 100), 1),
        })
    rows.sort(key=lambda r: r["mae_increase_days_when_shuffled"], reverse=True)

    result = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "dataset": DATA_PATH.name,
        "model": "extra_trees",
        "method": f"permutation importance, GroupKFold {N_SPLITS} folds, "
                  f"{N_REPEATS} shuffles per feature",
        "records": int(len(data)),
        "participants": int(data["ClientID"].nunique()),
        "mean_base_mae_days": round(float(np.mean(base_errors)), 3),
        "features_ranked": rows,
        "caveats": [
            "Importance describes what the model relies on, not what causes "
            "a cycle to be longer or shorter.",
            "Inputs that are correlated share importance, so small values do "
            "not prove an input is unrelated to cycle length.",
            "Values near zero or within the fold spread (fold_std) are "
            "indistinguishable from no effect.",
        ],
    }
    IMPORTANCE_PATH.parent.mkdir(parents=True, exist_ok=True)
    IMPORTANCE_PATH.write_text(json.dumps(result, indent=2))

    print(f"Base MAE (extra_trees): {result['mean_base_mae_days']} days\n")
    print(f"{'feature':24} {'MAE increase':>13} {'fold std':>9} {'missing%':>9}")
    for r in rows:
        print(f"{r['feature']:24} {r['mae_increase_days_when_shuffled']:13.3f} "
              f"{r['fold_std']:9.3f} {r['missing_share_pct']:9.1f}")
    print(f"\nSaved: {IMPORTANCE_PATH}")


if __name__ == "__main__":
    main()