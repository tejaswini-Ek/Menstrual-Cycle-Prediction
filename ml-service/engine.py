
"""Application service that combines all prediction and insight modules."""

from __future__ import annotations

from datetime import date
from typing import Any


# from learning import record_prediction
# from models import ModelStore, train_models
# from notifications import build_notifications
# from recommendations import recommendations
# from schemas import UserInput
# from stress import calculate_stress


class MenstrualHealthEngine:
    """Main service for predictions, insights, alerts, and learning."""

    def __init__(
        self,
        model_dir: str = "ml-service/models",
        data_path: str | None = None,
        accuracy_file: str | None = None,
    ) -> None:
        self.model_dir = model_dir
        self.data_path = data_path
        self.accuracy_file = accuracy_file

        self.models = ModelStore.load(
            model_dir=model_dir,
            data_path=data_path,
            feedback_file=accuracy_file,
        )

    def predict(
        self,
        user: UserInput,
        today: date | None = None,
    ) -> dict[str, Any]:
        """Generate the complete health prediction response."""

        current_day = today or date.today()

        cycle_prediction = (
            self.models.predict_cycle_length(user)
        )

        predicted_length = int(
            cycle_prediction[
                "rounded_cycle_length"
            ]
        )

        predicted_period = user.cycle_start_date.fromordinal(
            user.cycle_start_date.toordinal()
            + predicted_length
        )

        fertility = fertility_window(
            predicted_period,
            predicted_length,
        )

        phase = cycle_phase(
            user.cycle_start_date,
            current_day,
            user.period_length,
            predicted_length,
        )

        model_anomaly = self.models.anomaly_score(user)

        safety = safety_engine(
            user,
            model_anomaly,
        )

        stress = calculate_stress(user)

        suggestions = recommendations(
            user,
            str(phase["phase"]),
            stress,
        )

        notifications = build_notifications(
            predicted_period,
            fertility,
            safety,
            current_day,
        )

        result: dict[str, Any] = {
            "user": user.to_dict(),
            "prediction": {
                **cycle_prediction,
                "predicted_next_period_date": (
                    predicted_period.isoformat()
                ),
                "fertility": fertility,
            },
            "cycle_phase": phase,
            "anomaly_detection": model_anomaly,
            "stress_intelligence": stress,
            "safety_engine": safety,
            "recommendations": suggestions,
            "notifications": notifications,
            "model_metrics": self.models.metrics.get(
                "models",
                {},
            ),
        }

        result["chatbot_hint"] = (
            "Use the chat command with this profile "
            "to ask context-aware questions."
        )

        return result

    def chat(
        self,
        user: UserInput,
        question: str,
        today: date | None = None,
    ) -> str:
        """Answer a context-aware health question."""

        result = self.predict(
            user,
            today=today,
        )

        return answer_question(
            question,
            {
                "prediction": result["prediction"],
                "safety": result["safety_engine"],
                "stress": result["stress_intelligence"],
                "phase": result["cycle_phase"],
            },
        )

    def record_actual(
        self,
        user: UserInput,
        predicted_period: date,
        actual_period: date,
    ) -> dict[str, Any]:
        """Record the actual period date for accuracy tracking."""

        return record_prediction(
            predicted_date=predicted_period,
            actual_date=actual_period,
            user_id=user.user_id,
            profile=user.to_dict(),
            file_path=(
                self.accuracy_file
                or "ml-service/models/accuracy_history.json"
            ),
        )

    def retrain(self) -> dict[str, Any]:
        """Retrain the models using the original data and feedback."""

        metrics = train_models(
            data_path=self.data_path,
            model_dir=self.model_dir,
            feedback_file=self.accuracy_file,
        )

        self.models = ModelStore.load(
            model_dir=self.model_dir,
            data_path=self.data_path,
            feedback_file=self.accuracy_file,
            auto_train=False,
        )

        return metrics
