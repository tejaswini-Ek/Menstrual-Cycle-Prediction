"""Generate initial and updated menstrual cycle predictions.

Patched version. What changed compared with the previous file:

1. Uses models/fehring_cycle_model.joblib (trained on REAL cycle records).
   The old cycle_model.joblib was trained on random 25-50 day data and
   predicted ~37 days for everybody.
2. Blends the ML model 50/50 with the user's own average cycle length.
   Participant-wise cross-validation on the real data:
       global mean   MAE 2.89 d
       model only    MAE 2.26 d
       personal mean MAE 2.21 d
       50/50 blend   MAE 2.18 d   (~75% of predictions within +-3 days)
3. Never falls back to ~37 days. Fallbacks are the user's own history,
   then 29 days (the average of the real data).
4. Returns a prediction window (earliest / latest) in addition to a date.

The JSON keys the Node controller already reads are unchanged.

Semantics (identical to training in training/train_fehring_model.py):
    "completed cycles" = previousCycleLengths (+ currentCycleLength when
    stage == "updated"). The model predicts the length of the cycle that
    FOLLOWS the most recent completed cycle.
"""

from __future__ import annotations

import json
import math
import sys
import warnings
from datetime import date, timedelta
from pathlib import Path

import joblib
import pandas as pd

from schemas import UserInput
from anomaly import predict_anomaly

warnings.filterwarnings("ignore")

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "models" / "fehring_cycle_model.joblib"

MIN_CYCLE_LENGTH = 18
MAX_CYCLE_LENGTH = 60

# Average cycle length of the real (Fehring) dataset. Used only when the
# model is unavailable AND the user has no history.
GENERAL_FALLBACK_CYCLE = 29.0

# Weight of the ML model in the blend (rest goes to the personal mean).
# 0.5 gave the lowest cross-validated error (see module docstring).
MODEL_BLEND_WEIGHT = 0.5

# Practical tolerance: about 75% of real cycles land within +-3 days of the
# blended prediction, ~91% within +-5 days.
TOLERANCE_DAYS = 3


# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------

def clamp_cycle_length(value):
    value = float(value)
    if not math.isfinite(value):
        raise ValueError("Predicted cycle length is not a valid number.")
    return max(MIN_CYCLE_LENGTH, min(MAX_CYCLE_LENGTH, value))


def get_recent_history(history):
    """Keep only plausible completed cycle lengths, oldest -> newest."""
    recent = []
    for value in history or []:
        try:
            number = int(value)
        except (TypeError, ValueError):
            continue
        if MIN_CYCLE_LENGTH <= number <= MAX_CYCLE_LENGTH:
            recent.append(number)
    return recent


def as_optional_float(value):
    if value in (None, ""):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def build_completed_cycles(payload, stage, history):
    """History of completed cycles, oldest -> newest."""
    if stage != "updated":
        return list(history)

    current_length = payload.get("currentCycleLength")
    if current_length is None:
        raise ValueError(
            "Current completed cycle length is required for updated prediction."
        )
    current_length = int(current_length)
    if not MIN_CYCLE_LENGTH <= current_length <= MAX_CYCLE_LENGTH:
        raise ValueError("Current cycle length is outside the supported range.")
    return list(history) + [current_length]


def build_feature_row(payload, completed, feature_columns):
    """Build one feature row exactly like train_fehring_model.prepare_data.

    Training row = the cycle that just completed:
        current_cycle_length  = that cycle's length
        previous_cycle_length = the cycle before it
        rolling_cycle_mean    = mean of up to 3 cycles BEFORE it (excl. it)
        rolling_cycle_std     = std  of up to 3 cycles BEFORE it (needs >= 2)
    """
    current = completed[-1] if completed else None
    prior = completed[:-1]
    prior_recent = prior[-3:]

    row = {
        "current_cycle_length": current,
        "previous_cycle_length": prior[-1] if prior else None,
        "rolling_cycle_mean": (
            sum(prior_recent) / len(prior_recent) if prior_recent else None
        ),
        "rolling_cycle_std": (
            float(pd.Series(prior_recent, dtype="float64").std())
            if len(prior_recent) > 1
            else None
        ),
        "age": as_optional_float(payload.get("age")),
        "bmi": as_optional_float(payload.get("bmi")),
        "period_length": as_optional_float(payload.get("periodLength", 5)),
    }

    missing = [column for column in feature_columns if column not in row]
    if missing:
        raise ValueError(f"Unsupported model feature columns: {missing}")

    frame = pd.DataFrame(
        [[row[column] for column in feature_columns]],
        columns=feature_columns,
    )
    # None -> NaN so the pipeline's median imputer can handle it.
    return frame.astype("float64")


def get_age_group(age):
    if age is None:
        return None
    age = int(age)
    if age < 18:
        return "Under 18"
    if age <= 24:
        return "18-24"
    if age <= 34:
        return "25-34"
    if age <= 45:
        return "35-45"
    return "Above 45"


def run_anomaly_detection(payload):
    """Run anomaly detection without blocking the cycle prediction."""
    try:
        user_data = {
            "user_id": payload.get("userId", "unknown"),
            "age": payload.get("age"),
            "bmi": payload.get("bmi"),
            "stress_level": payload.get("stressLevel", 3),
            "exercise_frequency": payload.get("exerciseFrequency", "Moderate"),
            "sleep_hours": payload.get("sleepHours", 7),
            "diet": payload.get("diet", "Balanced"),
            "cycle_start_date": payload.get("cycleStartDate"),
            "cycle_length": payload.get("currentCycleLength"),
            "period_length": payload.get("periodLength", 5),
            "symptoms": payload.get("symptoms", []),
            "previous_cycle_lengths": payload.get("previousCycleLengths", []),
            "stage": "updated",
        }
        user = UserInput.from_mapping(user_data)
        result = predict_anomaly(user)
        if hasattr(result, "to_dict"):
            result = result.to_dict()
        return (
            result
            if isinstance(result, dict)
            else {"error": "Unexpected anomaly detection response."}
        )
    except Exception as error:  # noqa: BLE001 - must never block prediction
        return {"error": str(error)}


def load_model_bundle():
    """Return (bundle, model, model_name) or (None, None, None)."""
    if not MODEL_PATH.exists():
        return None, None, None

    bundle = joblib.load(MODEL_PATH)
    if not isinstance(bundle, dict) or "models" not in bundle:
        raise ValueError("The loaded file is not a compatible Fehring model bundle.")

    model_name = bundle.get("selected_model")
    models = bundle.get("models", {})
    if model_name and model_name in models:
        return bundle, models[model_name], model_name

    # The training script found no ML model better than the baselines:
    # honour that and use history only.
    return bundle, None, None


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------

def main():
    try:
        payload = json.loads(sys.stdin.read())
        stage = payload.get("stage", "initial")
        if stage not in ("initial", "updated"):
            raise ValueError("Stage must be initial or updated.")

        cycle_start_value = payload.get("cycleStartDate")
        if not cycle_start_value:
            raise ValueError("Cycle start date is required.")
        cycle_start_date = date.fromisoformat(str(cycle_start_value)[:10])

        history = get_recent_history(payload.get("previousCycleLengths", []))
        completed = build_completed_cycles(payload, stage, history)

        personal_mean = (
            sum(completed) / len(completed) if completed else None
        )

        bundle, model, model_name = load_model_bundle()

        model_prediction = None
        model_version = "no-model"
        model_metrics = {}

        if model is not None:
            feature_columns = bundle.get("feature_columns")
            if not feature_columns:
                raise ValueError("Feature columns are missing from the model bundle.")
            features = build_feature_row(payload, completed, feature_columns)
            model_prediction = float(model.predict(features)[0])
            model_version = bundle.get("created_at", "fehring-model-version-unknown")
            model_metrics = bundle.get("cross_validation_metrics", {})

        # ---- choose the final prediction --------------------------------
        if model_prediction is not None and personal_mean is not None:
            final_prediction = (
                MODEL_BLEND_WEIGHT * model_prediction
                + (1 - MODEL_BLEND_WEIGHT) * personal_mean
            )
            strategy = (
                f"Blend: {int(MODEL_BLEND_WEIGHT * 100)}% {model_name} "
                f"+ {int((1 - MODEL_BLEND_WEIGHT) * 100)}% personal average "
                f"of {len(completed)} completed cycle(s)"
            )
            selected_baseline = "personalized_history_mean"
        elif model_prediction is not None:
            final_prediction = model_prediction
            strategy = (
                f"ML model only ({model_name}); no completed cycles logged yet"
            )
            selected_baseline = None
        elif personal_mean is not None:
            final_prediction = personal_mean
            strategy = (
                f"Personal average of {len(completed)} completed cycle(s)"
            )
            selected_baseline = "personalized_history_mean"
        else:
            final_prediction = GENERAL_FALLBACK_CYCLE
            strategy = "General fallback: no model and no cycle history"
            selected_baseline = "general_fallback_estimate"

        final_prediction = clamp_cycle_length(final_prediction)
        predicted_cycle_length = int(round(final_prediction))
        predicted_next_period = cycle_start_date + timedelta(
            days=predicted_cycle_length
        )

        result = {
            "stage": stage,
            "predictedCycleLength": predicted_cycle_length,
            "predictedCycleLengthDecimal": round(final_prediction, 2),
            "predictedNextPeriod": predicted_next_period.isoformat(),
            "predictionRange": {
                "earliest": (
                    predicted_next_period - timedelta(days=TOLERANCE_DAYS)
                ).isoformat(),
                "latest": (
                    predicted_next_period + timedelta(days=TOLERANCE_DAYS)
                ).isoformat(),
                "toleranceDays": TOLERANCE_DAYS,
            },
            "predictionStrategy": strategy,
            "selectedModel": model_name,
            "modelPrediction": (
                round(model_prediction, 2) if model_prediction is not None else None
            ),
            "personalizedPrediction": (
                round(personal_mean, 2) if personal_mean is not None else None
            ),
            "personalizedPredictionUsed": personal_mean is not None,
            "completedCyclesUsed": len(completed),
            "ageGroup": get_age_group(payload.get("age")),
            "modelVersion": model_version,
            "modelMetrics": model_metrics,
            "anomalyDetection": (
                run_anomaly_detection(payload)
                if stage == "updated"
                else {
                    "message": "Anomaly detection is only run for updated predictions."
                }
            ),
            "selectedBaseline": selected_baseline,
            "disclaimer": (
                "This is an estimated period date, not a medical diagnosis. "
                "Actual cycle dates may vary by a few days."
            ),
        }
        print(json.dumps(result, default=str, allow_nan=False))

    except Exception as error:  # noqa: BLE001
        print(json.dumps({"error": str(error)}))
        sys.exit(1)


if __name__ == "__main__":
    main()