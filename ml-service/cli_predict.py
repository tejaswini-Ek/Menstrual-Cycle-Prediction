from pathlib import Path
from datetime import timedelta

import joblib

from schemas import UserInput
from features import features_from_user
from anomaly import AnomalyModelUnavailable, predict_anomaly


MODEL_PATH = (
    Path(__file__).resolve().parent
    / "models"
    / "cycle_model.joblib"
)


def ask_int(prompt):
    return int(input(prompt).strip())


def ask_float(prompt):
    return float(input(prompt).strip())


def main():
    print("\n===================================")
    print("   MENSTRUAL HEALTH PREDICTION")
    print("===================================\n")

    user_id = input("Enter User ID: ").strip() or "cli-user"

    age = ask_int("Enter Age: ")
    bmi = ask_float("Enter BMI: ")

    stress_level = ask_int(
        "Enter Stress Level (1-5): "
    )

    exercise_frequency = input(
        "Enter Exercise Frequency "
        "(Low/Moderate/High): "
    ).strip()

    sleep_hours = ask_float(
        "Enter Sleep Hours: "
    )

    diet = input(
        "Enter Diet (Balanced/Vegetarian/Non-Vegetarian): "
    ).strip()

    cycle_start_date = input(
        "Enter Cycle Start Date (YYYY-MM-DD): "
    ).strip()

    cycle_length = ask_int(
        "Enter Current Cycle Length: "
    )

    period_length = ask_int(
        "Enter Period Length: "
    )

    symptoms_input = input(
        "Enter Symptoms (comma separated, or None): "
    ).strip()

    if symptoms_input.lower() == "none":
        symptoms = []
    else:
        symptoms = [
            item.strip()
            for item in symptoms_input.split(",")
            if item.strip()
        ]

    previous_input = input(
        "Enter Previous Cycle Lengths "
        "(comma separated, or leave empty): "
    ).strip()

    if previous_input:
        previous_cycle_lengths = [
            int(item.strip())
            for item in previous_input.split(",")
            if item.strip()
        ]
    else:
        previous_cycle_lengths = []

    user = UserInput(
        user_id=user_id,
        age=age,
        bmi=bmi,
        stress_level=stress_level,
        exercise_frequency=exercise_frequency,
        sleep_hours=sleep_hours,
        diet=diet,
        cycle_start_date=cycle_start_date,
        cycle_length=cycle_length,
        period_length=period_length,
        symptoms=symptoms,
        previous_cycle_lengths=previous_cycle_lengths,
    )

    print("\nLoading trained model...")

    bundle = joblib.load(MODEL_PATH)

    features = features_from_user(user)

    rf_prediction = float(
        bundle["random_forest"].predict(features)[0]
    )

    xgb_prediction = float(
        bundle["xgboost"].predict(features)[0]
    )

    min_length = bundle["min_cycle_length"]
    max_length = bundle["max_cycle_length"]

    rf_prediction = max(
        min_length,
        min(max_length, rf_prediction)
    )

    xgb_prediction = max(
        min_length,
        min(max_length, xgb_prediction)
    )

    ensemble_prediction = (
        rf_prediction + xgb_prediction
    ) / 2

    predicted_cycle_length = round(
        ensemble_prediction
    )

    predicted_next_period = (
        user.cycle_start_date
        + timedelta(days=predicted_cycle_length)
    )

    print("\n===================================")
    print("          PREDICTION RESULT")
    print("===================================")

    print(
        f"Random Forest Prediction : "
        f"{rf_prediction:.2f} days"
    )

    print(
        f"XGBoost Prediction       : "
        f"{xgb_prediction:.2f} days"
    )

    print(
        f"Ensemble Prediction      : "
        f"{ensemble_prediction:.2f} days"
    )

    print(
        f"Predicted Cycle Length   : "
        f"{predicted_cycle_length} days"
    )

    print(
        f"Predicted Next Period    : "
        f"{predicted_next_period}"
    )

    print("===================================")

    print("\nANOMALY DETECTION")
    print("-----------------------------------")

    try:
        anomaly = predict_anomaly(user)

        print(
            f"Cycle Status  : {anomaly['cycleStatus']}"
        )
        print(
            f"Anomaly Score : {anomaly['anomalyScore']}"
        )
        print(
            f"Risk Level    : {anomaly['riskLevel']}"
        )
        print(
            f"\nReason:\n{anomaly['reason']}"
        )

    except AnomalyModelUnavailable as error:
        print(str(error))

    print("===================================\n")


if __name__ == "__main__":
    main()