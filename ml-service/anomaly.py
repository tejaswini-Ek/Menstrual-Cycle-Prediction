"""Module 2: Anomaly / irregular-cycle detection inference.

This module loads the Isolation Forest model trained by
`training/train_anomaly_model.py` and turns a single user's input
(the same `UserInput` used by Module 1) into:

    - anomalyScore : float in [0.00, 1.00]  (0 = very normal, 1 = highly anomalous)
    - cycleStatus  : "Regular" | "Irregular"
    - riskLevel    : "Low" | "Moderate" | "High"
    - reason       : short, non-diagnostic explanation

This is NOT a medical diagnosis. It only reports how different the
current cycle looks compared with patterns the model learned from the
training dataset.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import joblib
import pandas as pd

from schemas import UserInput

SERVICE_DIR = Path(__file__).resolve().parent
MODEL_PATH = SERVICE_DIR / "models" / "anomaly_model.joblib"

# Heuristic reference range mentioned in the explanation text only.
# This does NOT drive cycleStatus/riskLevel by itself -- it is purely
# supporting context, per project rules ("do not arbitrarily label
# every cycle outside 21-35 days as a medical abnormality").
HEURISTIC_CYCLE_MIN = 21
HEURISTIC_CYCLE_MAX = 35

_FRIENDLY_FEATURE_NAMES = {
    "current_cycle_length": "cycle length",
    "period_length": "period length",
    "sleep_hours": "sleep hours",
    "stress_level": "stress level",
    "bmi": "BMI",
    "previous_cycle_length": "previous cycle length",
    "rolling_cycle_std": "cycle-to-cycle variability",
    "age": "age",
}

_ZSCORE_REASON_THRESHOLD = 1.5


class AnomalyModelUnavailable(Exception):
    """Raised when the anomaly model has not been trained yet."""


_model_bundle: dict[str, Any] | None = None


def _load_bundle() -> dict[str, Any]:
    """Load (and cache) the trained anomaly-detection model bundle."""

    global _model_bundle

    if _model_bundle is not None:
        return _model_bundle

    if not MODEL_PATH.exists():
        raise AnomalyModelUnavailable(
            f"Anomaly model not found at {MODEL_PATH}. "
            "Run training/train_anomaly_model.py first."
        )

    _model_bundle = joblib.load(MODEL_PATH)
    return _model_bundle


def build_anomaly_features(user: UserInput) -> pd.DataFrame:
    """Build a single-row feature frame matching the anomaly model's schema."""

    history = user.previous_cycle_lengths

    previous_cycle_length = (
        history[-1] if history else user.cycle_length
    )

    history_for_stats = history[-3:] if history else [user.cycle_length]

    rolling_cycle_mean = sum(history_for_stats) / len(history_for_stats)

    rolling_cycle_std = (
        float(pd.Series(history_for_stats).std())
        if len(history_for_stats) > 1
        else 0.0
    )

    if pd.isna(rolling_cycle_std):
        rolling_cycle_std = 0.0

    row = {
        "age": user.age,
        "bmi": user.bmi,
        "stress_level": user.stress_level,
        "exercise_frequency": user.exercise_frequency,
        "sleep_hours": user.sleep_hours,
        "diet": user.diet,
        "cycle_start_month": user.cycle_start_date.month,
        "cycle_start_day_of_year": (
            user.cycle_start_date.timetuple().tm_yday
        ),
        "current_cycle_length": user.cycle_length,
        "period_length": user.period_length,
        "previous_cycle_length": previous_cycle_length,
        "rolling_cycle_mean": rolling_cycle_mean,
        "rolling_cycle_std": rolling_cycle_std,
        "symptoms": (
            ", ".join(user.symptoms) if user.symptoms else "None"
        ),
    }

    return pd.DataFrame([row])


def _risk_level(anomaly_score: float, thresholds: dict[str, float]) -> str:
    low_max = thresholds.get("low_max", 0.30)
    moderate_max = thresholds.get("moderate_max", 0.60)

    if anomaly_score < low_max:
        return "Low"

    if anomaly_score < moderate_max:
        return "Moderate"

    return "High"


def _build_reason(
    user: UserInput,
    feature_row: dict[str, Any],
    feature_means: dict[str, float],
    feature_stds: dict[str, float],
    risk_level: str,
) -> str:
    """Build a short, non-diagnostic explanation for the anomaly result."""

    contributions: list[tuple[str, float]] = []

    for feature, mean in feature_means.items():
        if feature not in feature_row:
            continue

        try:
            value = float(feature_row[feature])
        except (TypeError, ValueError):
            continue

        std = feature_stds.get(feature) or 1e-6
        z_score = (value - mean) / std
        contributions.append((feature, z_score))

    contributions.sort(key=lambda item: abs(item[1]), reverse=True)

    top_contributors = [
        name
        for name, z_score in contributions
        if abs(z_score) >= _ZSCORE_REASON_THRESHOLD
    ][:2]

    if risk_level == "Low":
        reason = "Current cycle is consistent with previous cycle patterns."
    elif top_contributors:
        friendly = [
            _FRIENDLY_FEATURE_NAMES.get(name, name.replace("_", " "))
            for name in top_contributors
        ]
        reason = (
            "The current cycle differs from learned normal patterns, "
            f"mainly driven by unusual {' and '.join(friendly)}."
        )
    else:
        reason = (
            "The current cycle differs somewhat from learned normal "
            "patterns based on the overall combination of inputs."
        )

    if not (HEURISTIC_CYCLE_MIN <= user.cycle_length <= HEURISTIC_CYCLE_MAX):
        reason += (
            f" Note: a {user.cycle_length}-day cycle falls outside the "
            f"commonly cited {HEURISTIC_CYCLE_MIN}-{HEURISTIC_CYCLE_MAX} "
            "day range (a general project heuristic, not a medical "
            "diagnosis)."
        )

    return reason


def predict_anomaly(user: UserInput) -> dict[str, Any]:
    """Run Module 2 (anomaly detection) for a single user input.

    Raises AnomalyModelUnavailable if the model hasn't been trained yet.
    """

    bundle = _load_bundle()

    model = bundle["model"]
    feature_columns = bundle.get("feature_columns")

    features = build_anomaly_features(user)

    if feature_columns:
        features = features.reindex(columns=feature_columns)

    raw_decision = float(model.decision_function(features)[0])
    raw_anomaly_score = -raw_decision

    score_low = bundle.get("score_low", -0.5)
    score_high = bundle.get("score_high", 0.5)

    denominator = (score_high - score_low) or 1e-6

    anomaly_score = (raw_anomaly_score - score_low) / denominator
    anomaly_score = max(0.0, min(1.0, anomaly_score))

    thresholds = bundle.get(
        "risk_thresholds",
        {"low_max": 0.30, "moderate_max": 0.60},
    )

    risk_level = _risk_level(anomaly_score, thresholds)
    cycle_status = "Regular" if risk_level == "Low" else "Irregular"

    feature_row = features.iloc[0].to_dict()

    reason = _build_reason(
        user,
        feature_row,
        bundle.get("feature_means", {}),
        bundle.get("feature_stds", {}),
        risk_level,
    )

    return {
        "anomalyScore": round(anomaly_score, 2),
        "cycleStatus": cycle_status,
        "riskLevel": risk_level,
        "reason": reason,
    }