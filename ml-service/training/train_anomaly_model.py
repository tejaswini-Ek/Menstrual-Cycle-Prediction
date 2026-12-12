"""Train the Isolation Forest anomaly-detection model (Module 2).

Unlike Module 1 (regression against a known target), this dataset has no
ground-truth "anomaly" / "irregular cycle" label, so the model is trained
purely unsupervised: it learns what a "typical" combination of the
selected features looks like, and flags rows that sit far from that
pattern.

In addition to fitting the Isolation Forest, this script computes and
saves everything `anomaly.py` needs to turn a single raw model score into
the documented [0.00, 1.00] anomaly score, a Low/Moderate/High risk
label, and a short explanation:

    - score_low / score_high : used to normalize the raw decision score
    - feature_means / feature_stds : used to explain *why* a case is
      flagged (z-score of each numeric input vs. the training data)
    - risk_thresholds : the Low/Moderate/High cut points

It also writes `anomaly_model_metrics.json` with unsupervised evaluation
statistics. Because there is no ground truth, conventional accuracy /
precision / recall / F1 / ROC-AUC are not computed or invented -- see
`why_no_accuracy` in the saved metrics.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import joblib
import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.pipeline import Pipeline


SERVICE_DIR = Path(__file__).resolve().parents[1]

if str(SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(SERVICE_DIR))

from utils.preprocessing import (
    NUMERIC_FEATURES,
    create_preprocessor,
    load_dataset,
    split_features_target,
)


MODEL_DIR = SERVICE_DIR / "models"
MODEL_PATH = MODEL_DIR / "anomaly_model.joblib"
METRICS_PATH = MODEL_DIR / "anomaly_model_metrics.json"

# Percentiles of the *training* raw-score distribution used to normalize
# the Isolation Forest's decision_function output into a 0.00-1.00 scale.
# Percentiles (rather than the theoretical min/max) keep the score
# well-spread and robust to a handful of extreme outliers, which is
# common with tree-based anomaly scores.
SCORE_LOW_PERCENTILE = 5
SCORE_HIGH_PERCENTILE = 95

# Project heuristic for turning a continuous anomaly score into a
# readable label. This is NOT a clinically validated cutoff -- it is
# just a reasonable three-way split of the 0-1 score range, applied
# consistently by anomaly.py. See STEP 6 of the project spec.
RISK_THRESHOLDS = {"low_max": 0.30, "moderate_max": 0.60}

# Isolation Forest's contamination parameter only affects the internal
# predict() label boundary used for the "anomalies_detected" reporting
# stat below (it has no effect on the raw decision_function score that
# anomaly.py actually uses). "auto" produced an uncalibrated ~89%
# anomaly rate on this dataset's tight score range, which is not a
# meaningful contamination estimate. 0.1 is a commonly used default
# assumption in unsupervised anomaly detection when no ground truth is
# available (i.e. "assume roughly 1 in 10 cases looks atypical"), and
# is used here purely to make the reported statistics readable.
CONTAMINATION = 0.1


def train_anomaly_model(
    data_path: str | Path | None = None,
) -> dict:
    """Train and save the Isolation Forest model and its scoring metadata."""

    MODEL_DIR.mkdir(
        parents=True,
        exist_ok=True,
    )

    data = load_dataset(data_path)
    x, _ = split_features_target(data)

    if len(x) < 10:
        raise ValueError(
            "At least 10 rows are required for anomaly detection."
        )

    model_pipeline = Pipeline(
        [
            (
                "preprocessor",
                create_preprocessor(),
            ),
            (
                "model",
                IsolationForest(
                    n_estimators=250,
                    contamination=CONTAMINATION,
                    random_state=42,
                    n_jobs=-1,
                ),
            ),
        ]
    )

    model_pipeline.fit(x)

    # decision_function: higher = more normal, lower = more anomalous.
    # Flip the sign so higher = more anomalous, matching the public
    # 0.00 (very normal) -> 1.00 (highly anomalous) scale used by anomaly.py.
    raw_decision = model_pipeline.decision_function(x)
    raw_anomaly_scores = -raw_decision

    score_low = float(
        np.percentile(raw_anomaly_scores, SCORE_LOW_PERCENTILE)
    )
    score_high = float(
        np.percentile(raw_anomaly_scores, SCORE_HIGH_PERCENTILE)
    )

    if score_high <= score_low:
        score_high = score_low + 1e-6

    normalized_scores = np.clip(
        (raw_anomaly_scores - score_low) / (score_high - score_low),
        0.0,
        1.0,
    )

    # -1 = anomaly, 1 = normal (Isolation Forest's own convention).
    predicted_labels = model_pipeline.predict(x)
    n_anomalies = int((predicted_labels == -1).sum())

    feature_means = {
        column: float(x[column].mean()) for column in NUMERIC_FEATURES
    }
    feature_stds = {
        column: float(x[column].std(ddof=0)) or 1e-6
        for column in NUMERIC_FEATURES
    }

    model_bundle = {
        "model": model_pipeline,
        "feature_columns": list(x.columns),
        "rows_used": int(len(x)),
        "score_low": score_low,
        "score_high": score_high,
        "feature_means": feature_means,
        "feature_stds": feature_stds,
        "risk_thresholds": RISK_THRESHOLDS,
    }

    joblib.dump(
        model_bundle,
        MODEL_PATH,
    )

    risk_counts = {"Low": 0, "Moderate": 0, "High": 0}

    for score in normalized_scores:
        if score < RISK_THRESHOLDS["low_max"]:
            risk_counts["Low"] += 1
        elif score < RISK_THRESHOLDS["moderate_max"]:
            risk_counts["Moderate"] += 1
        else:
            risk_counts["High"] += 1

    metrics = {
        "algorithm": "Isolation Forest (unsupervised)",
        "rows_used": int(len(x)),
        "why_no_accuracy": (
            "The dataset has no ground-truth anomaly/irregular-cycle "
            "label, so conventional accuracy, precision, recall, F1, "
            "or ROC-AUC cannot be honestly computed. The statistics "
            "below describe how the unsupervised model behaves on the "
            "training data instead."
        ),
        "contamination_rate": round(n_anomalies / len(x), 4),
        "anomalies_detected": n_anomalies,
        "normal_count": int(len(x) - n_anomalies),
        "raw_score_distribution": {
            "min": float(raw_anomaly_scores.min()),
            "max": float(raw_anomaly_scores.max()),
            "mean": float(raw_anomaly_scores.mean()),
            "std": float(raw_anomaly_scores.std()),
        },
        "normalized_score_distribution": {
            "min": round(float(normalized_scores.min()), 4),
            "max": round(float(normalized_scores.max()), 4),
            "mean": round(float(normalized_scores.mean()), 4),
            "std": round(float(normalized_scores.std()), 4),
        },
        "score_normalization": {
            "method": (
                f"Percentile clip: raw score at the "
                f"{SCORE_LOW_PERCENTILE}th percentile maps to 0.00, "
                f"raw score at the {SCORE_HIGH_PERCENTILE}th percentile "
                "maps to 1.00, values are clipped to [0, 1]."
            ),
            "score_low": score_low,
            "score_high": score_high,
        },
        "risk_thresholds": RISK_THRESHOLDS,
        "risk_level_distribution_on_training_data": risk_counts,
    }

    METRICS_PATH.write_text(
        json.dumps(metrics, indent=2),
        encoding="utf-8",
    )

    summary = {
        "model_path": str(MODEL_PATH),
        "metrics_path": str(METRICS_PATH),
        "rows_used": int(len(x)),
        "algorithm": "Isolation Forest",
        "status": "trained",
    }

    print(
        json.dumps(
            summary,
            indent=2,
        )
    )

    return metrics


if __name__ == "__main__":
    train_anomaly_model()