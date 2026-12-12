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
# Quantile models trained by training/train_interval_model.py (step A4).
INTERVAL_MODEL_PATH = BASE_DIR / "models" / "interval_model.joblib"
# Age-group method choices written by training/age_group_analysis.py (A3/A5).
AGE_POLICY_PATH = BASE_DIR / "models" / "age_group_policy.json"

# The training data has no participants under 18 or over 45. For those ages
# the window is widened by this many days on each side as a PRECAUTION. This
# number is a design choice, not a measured value.
UNSUPPORTED_AGE_WIDEN_DAYS = 2

_AGE_GROUP_POLICY_KEYS = {
    "Under 18": "under_18",
    "18-24": "18-24",
    "25-34": "25-34",
    "35-45": "35-45",
    "Above 45": "46_and_above",
}
_UNSUPPORTED_AGE_GROUPS = {"Under 18", "Above 45"}

# Cycle-regularity checks (Fix 1). These are simple project heuristics, not
# medical thresholds. Cite a published source in your report if you use them.
REGULARITY_MIN_CYCLES = 3
REGULARITY_USUAL_RANGE = (21, 35)       # days; the range already used in the project
REGULARITY_MAX_SPREAD_DAYS = 9          # longest minus shortest recent cycle
REGULARITY_HIGH_SPREAD_DAYS = 14        # spread this large is reported as High
REGULARITY_MAX_DEVIATION_DAYS = 7       # latest cycle vs your recent average
REGULARITY_RECENT_CYCLES = 6

# Written by training/explain_model.py (step A6).
IMPORTANCE_PATH = BASE_DIR / "models" / "feature_importance.json"
# An input counts as one the model relies on only if shuffling it worsens the
# error by clearly more than the fold-to-fold spread.
IMPORTANCE_SPREAD_MULTIPLE = 2.0
IMPORTANCE_MIN_DAYS = 0.02

# Plain-language names for the explanation shown to the user.
FACTOR_LABELS = {
    "current_cycle_length": "your most recent cycle length",
    "previous_cycle_length": "the cycle before your most recent one",
    "rolling_cycle_mean": "the average of your last few cycles",
    "rolling_cycle_std": "how much your recent cycles vary",
    "age": "your age",
    "bmi": "your BMI",
    "period_length": "your period length",
}
# Only factors that move the model's output by at least this many days are
# listed (a design choice to keep the explanation short and not list noise).
EXPLANATION_MIN_EFFECT_DAYS = 0.3
EXPLANATION_MAX_FACTORS = 3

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


def run_model_signal(payload):
    """Isolation Forest result: a secondary signal, never the final status."""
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


def assess_cycle_regularity(payload):
    """Rule-based check of the user's own recent cycle lengths.

    Returns the fields the backend already stores (cycleStatus, riskLevel,
    reason) plus the list of checks that were flagged. No machine learning
    is involved, so every result can be explained in one sentence.
    """
    previous = get_recent_history(payload.get("previousCycleLengths", []))
    current = as_optional_float(payload.get("currentCycleLength"))
    lengths = list(previous)
    if current is not None and MIN_CYCLE_LENGTH <= current <= MAX_CYCLE_LENGTH:
        lengths.append(int(current))

    if len(lengths) < REGULARITY_MIN_CYCLES:
        return {
            "cycleStatus": "Not enough data",
            "riskLevel": "Unknown",
            "reason": (
                f"At least {REGULARITY_MIN_CYCLES} recorded cycles are needed "
                "to look at your pattern."
            ),
            "flaggedChecks": [],
            "cyclesUsed": len(lengths),
        }

    latest = lengths[-1]
    recent = lengths[-REGULARITY_RECENT_CYCLES:]
    earlier = lengths[:-1][-(REGULARITY_RECENT_CYCLES - 1):]
    earlier_mean = sum(earlier) / len(earlier)
    spread = max(recent) - min(recent)
    low, high = REGULARITY_USUAL_RANGE

    flags = []
    if not low <= latest <= high:
        flags.append(
            f"your latest cycle ({latest} days) is outside the commonly "
            f"used {low}-{high} day range"
        )
    if spread > REGULARITY_MAX_SPREAD_DAYS:
        flags.append(
            f"your last {len(recent)} cycles ranged over {spread} days "
            f"({min(recent)} to {max(recent)})"
        )
    deviation = abs(latest - earlier_mean)
    if deviation > REGULARITY_MAX_DEVIATION_DAYS:
        flags.append(
            f"your latest cycle ({latest} days) differs from your recent "
            f"average ({earlier_mean:.0f} days) by {deviation:.0f} days"
        )

        # "Irregular pattern" needs two different kinds of evidence: an unusual
    # latest cycle (outside the range or far from your average) AND a wide
    # spread across recent cycles. One odd cycle alone is "Some variation".
    latest_unusual = (
        not low <= latest <= high
        or deviation > REGULARITY_MAX_DEVIATION_DAYS
    )
    spread_wide = spread > REGULARITY_MAX_SPREAD_DAYS
    if (latest_unusual and spread_wide) or spread > REGULARITY_HIGH_SPREAD_DAYS:
        status, risk = "Irregular pattern", "High"
    elif flags:
        status, risk = "Some variation", "Moderate"
    else:
        status, risk = "Regular", "Low"

    if not flags:
        reason = "Your recent cycles look consistent."
    else:
        reason = (
            "This is based on a simple check of your own cycle lengths: "
            + "; ".join(flags) + ". "
            "Variation is common and this is not a diagnosis. If it "
            "continues or worries you, consider speaking with a healthcare "
            "professional."
        )

    return {
        "cycleStatus": status,
        "riskLevel": risk,
        "reason": reason,
        "flaggedChecks": flags,
        "cyclesUsed": len(lengths),
    }


def run_anomaly_detection(payload):
    """Cycle-regularity result: rules decide, the ML model is a side signal.

    Keeps the keys the backend already reads (cycleStatus, riskLevel, reason).
    """
    result = assess_cycle_regularity(payload)
    result["method"] = "rule-based check of your own cycle history"
    signal = run_model_signal(payload)
    if "error" in signal:
        result["modelSignal"] = {"error": signal["error"]}
    else:
        result["modelSignal"] = {
            "anomalyScore": signal.get("anomalyScore"),
            "note": (
                "Compared with patterns in the training data, which is "
                "partly synthetic. Informational only; it does not set the "
                "status above."
            ),
        }
    return result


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


def _format_factor_value(column, value):
    if column in ("current_cycle_length", "previous_cycle_length", "period_length"):
        return f"{int(round(value))} days"
    if column == "age":
        return f"{int(round(value))}"
    if column in ("rolling_cycle_mean", "rolling_cycle_std"):
        return f"{value:.1f} days"
    return f"{value:.1f}"


def load_reliable_factors():
    """Inputs the model measurably relies on, from feature_importance.json.

    Returns a set of feature names. Returns an empty set when the file is
    missing, so no per-factor lines are shown without evidence for them.
    """
    try:
        ranked = json.loads(IMPORTANCE_PATH.read_text())["features_ranked"]
    except Exception:  # noqa: BLE001
        return set()
    return {
        row["feature"]
        for row in ranked
        if row["mae_increase_days_when_shuffled"] >= IMPORTANCE_MIN_DAYS
        and row["mae_increase_days_when_shuffled"]
        > IMPORTANCE_SPREAD_MULTIPLE * row.get("fold_std", 0)
    }


def build_explanation(model, features, kind, weight, personal_mean, n_completed):
    """Plain-language, approximate explanation of one prediction.

    For each input we replace its value with 'unknown' (the model then uses
    the typical value from the research data) and see how much the model's
    estimate changes. This describes how the model reacts to your values; it
    is not a statement about what causes your cycle length.
    """
    factors = []

    if kind == "blend":
        summary = (
            f"Half of this estimate comes from your own average cycle length "
            f"({personal_mean:.1f} days over {n_completed} cycle(s)); the other "
            "half comes from a model that mainly uses your recent cycle lengths."
        )
    elif kind == "model_only" and n_completed == 0:
        summary = (
            "There is no cycle history yet, so this is a general estimate "
            "from a model that only has your age, BMI and period length. It "
            "is less certain until you record more cycles."
        )
    elif kind == "model_only":
        summary = (
            "This estimate comes from a model that mainly uses your recent "
            "cycle lengths."
        )
    elif kind == "personal":
        summary = (
            f"This estimate is your own average cycle length "
            f"({personal_mean:.1f} days over {n_completed} cycle(s))."
        )
    else:
        summary = (
            "There is no cycle history yet, so this is a general estimate "
            "based on the average cycle in the research data."
        )

    if (
        model is not None
        and features is not None
        and kind in ("blend", "model_only")
        and n_completed > 0
    ):
        reliable = load_reliable_factors()
        full = float(model.predict(features)[0])
        for column in features.columns:
            if column not in reliable:
                continue
            value = features.iloc[0][column]
            if pd.isna(value):
                continue
            hidden = features.copy()
            hidden[column] = float("nan")
            effect = (full - float(model.predict(hidden)[0])) * weight
            if abs(effect) < EXPLANATION_MIN_EFFECT_DAYS:
                continue
            factors.append({
                "factor": column,
                "label": FACTOR_LABELS.get(column, column),
                "value": _format_factor_value(column, float(value)),
                "effectDays": round(effect, 1),
                "text": (
                    f"{FACTOR_LABELS.get(column, column).capitalize()} "
                    f"({_format_factor_value(column, float(value))}) moved the "
                    f"estimate by about {effect:+.1f} day(s) compared with a "
                    "typical value in the research data."
                ),
            })
        factors.sort(key=lambda f: abs(f["effectDays"]), reverse=True)
        factors = factors[:EXPLANATION_MAX_FACTORS]

    return {
        "summary": summary,
        "factors": factors,
        "note": (
            "Approximate. Factor effects show how the model's output changes "
            "when a value is treated as unknown. They describe the model, not "
            "the cause of your cycle length, and this is not medical advice."
        ),
    }


def get_age_group_policy(age):
    """Which prediction method to use for this age, and why.

    Reads models/age_group_policy.json. Falls back to the default blend when
    the file or the age is missing, so behaviour never gets worse than before.
    """
    group = get_age_group(age)
    default = {
        "ageGroup": group,
        "method": "blend_extra_trees_with_personal_mean",
        "reason": "default method",
        "supportedByTrainingData": (
            None if group is None else group not in _UNSUPPORTED_AGE_GROUPS
        ),
        "widenDays": 0,
    }
    if group is None:
        return default

    if group in _UNSUPPORTED_AGE_GROUPS:
        default["method"] = "baseline_personal_mean"
        default["reason"] = (
            "no participants in this age range in the training data"
        )
        default["widenDays"] = UNSUPPORTED_AGE_WIDEN_DAYS

    try:
        policy = json.loads(AGE_POLICY_PATH.read_text())["policy_by_age_group"]
        entry = policy.get(_AGE_GROUP_POLICY_KEYS[group])
    except Exception:  # noqa: BLE001 - keep the defaults above
        return default

    if entry and entry.get("method"):
        default["method"] = entry["method"]
        default["reason"] = entry.get("reason", default["reason"])
    return default


def load_interval_bundle():
    """Return the learned-window models, or None if they are unavailable."""
    if not INTERVAL_MODEL_PATH.exists():
        return None
    try:
        bundle = joblib.load(INTERVAL_MODEL_PATH)
    except Exception:  # noqa: BLE001 - fall back to the fixed window
        return None
    if not isinstance(bundle, dict) or "lower" not in bundle or "upper" not in bundle:
        return None
    return bundle


def compute_prediction_window(payload, completed, final_prediction, widen_days=0):
    """Return (earliest_days, latest_days, method).

    Days are offsets from the cycle start date. Uses the learned
    10th-90th percentile models when available; otherwise the old fixed
    +-TOLERANCE_DAYS window around the rounded prediction.
    """
    bundle = load_interval_bundle()
    if bundle is not None:
        try:
            features = build_feature_row(
                payload, completed, bundle["feature_columns"]
            )
            low = min(float(bundle["lower"].predict(features)[0]), final_prediction)
            high = max(float(bundle["upper"].predict(features)[0]), final_prediction)
            return (
                int(round(clamp_cycle_length(low - widen_days))),
                int(round(clamp_cycle_length(high + widen_days))),
                "learned 10th-90th percentile window"
                + (f", widened by {widen_days} days each side" if widen_days else ""),
            )
        except Exception:  # noqa: BLE001 - never block the prediction
            pass

    centre = int(round(final_prediction))
    return (
        centre - TOLERANCE_DAYS - widen_days,
        centre + TOLERANCE_DAYS + widen_days,
        f"fixed +-{TOLERANCE_DAYS} days"
        + (f", widened by {widen_days} days each side" if widen_days else ""),
    )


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
        model_features = None
        fitted_model = None
        model_version = "no-model"
        model_metrics = {}

        if model is not None:
            feature_columns = bundle.get("feature_columns")
            if not feature_columns:
                raise ValueError("Feature columns are missing from the model bundle.")
            features = build_feature_row(payload, completed, feature_columns)
            model_prediction = float(model.predict(features)[0])
            model_features = features
            fitted_model = model
            model_version = bundle.get("created_at", "fehring-model-version-unknown")
            model_metrics = bundle.get("cross_validation_metrics", {})

        # ---- choose the final prediction --------------------------------
        age_policy = get_age_group_policy(payload.get("age"))
        chosen = age_policy["method"]

        if chosen == "baseline_personal_mean" and personal_mean is not None:
            final_prediction = personal_mean
            strategy = (
                f"Personal average of {len(completed)} completed cycle(s) "
                f"(method for age group {age_policy['ageGroup']}: "
                f"{age_policy['reason']})"
            )
            selected_baseline = "personalized_history_mean"
        elif chosen == "extra_trees" and model_prediction is not None:
            final_prediction = model_prediction
            strategy = (
                f"ML model only ({model_name}) "
                f"(method for age group {age_policy['ageGroup']}: "
                f"{age_policy['reason']})"
            )
            selected_baseline = None
        elif model_prediction is not None and personal_mean is not None:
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

        if strategy.startswith("Blend"):
            explain_kind, explain_weight = "blend", MODEL_BLEND_WEIGHT
        elif strategy.startswith("ML model only"):
            explain_kind, explain_weight = "model_only", 1.0
        elif strategy.startswith("Personal average"):
            explain_kind, explain_weight = "personal", 0.0
        else:
            explain_kind, explain_weight = "general", 0.0
        explanation = build_explanation(
            fitted_model, model_features, explain_kind, explain_weight,
            personal_mean, len(completed),
        )

        window_low, window_high, window_method = compute_prediction_window(
            payload, completed, final_prediction,
            widen_days=age_policy["widenDays"],
        )

        result = {
            "stage": stage,
            "predictedCycleLength": predicted_cycle_length,
            "predictedCycleLengthDecimal": round(final_prediction, 2),
            "predictedNextPeriod": predicted_next_period.isoformat(),
            "predictionRange": {
                "earliest": (
                    cycle_start_date + timedelta(days=window_low)
                ).isoformat(),
                "latest": (
                    cycle_start_date + timedelta(days=window_high)
                ).isoformat(),
                "method": window_method,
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
            "explanation": explanation,
            "ageGroupPolicy": {
                "method": age_policy["method"],
                "reason": age_policy["reason"],
                "supportedByTrainingData": age_policy["supportedByTrainingData"],
                "note": (
                    None
                    if age_policy["supportedByTrainingData"] is not False
                    else "The research data used to build this tool has no "
                         "participants in this age range, so this estimate is "
                         "less certain and the window is wider."
                ),
            },
            "modelVersion": model_version,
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