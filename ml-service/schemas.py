
"""Input and output data models for CycleCare AI."""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import asdict, dataclass, field
from datetime import date, datetime
from typing import Any

from config import (
    DIETS,
    EXERCISE_LEVELS,
    MAX_CYCLE_LENGTH,
    MAX_PERIOD_LENGTH,
    MIN_CYCLE_LENGTH,
    MIN_PERIOD_LENGTH,
)


# --------------------------------------------------
# DATE UTILITIES
# --------------------------------------------------

def parse_date(value: str | date | datetime) -> date:
    """Convert a string, date, or datetime into a date object."""

    if isinstance(value, datetime):
        return value.date()

    if isinstance(value, date):
        return value

    if not isinstance(value, str) or not value.strip():
        raise ValueError("Date must be a valid date string")

    try:
        text = value.strip().replace("Z", "+00:00")
        return datetime.fromisoformat(text).date()
    except ValueError as exc:
        raise ValueError(
            f"Invalid date format: {value}. Use ISO format."
        ) from exc


# --------------------------------------------------
# NUMERIC UTILITIES
# --------------------------------------------------

def _float(value: Any, field_name: str) -> float:
    """Convert a value into a finite float."""

    try:
        number = float(value)

        if not math.isfinite(number):
            raise ValueError

        return number

    except (TypeError, ValueError, OverflowError) as exc:
        raise ValueError(
            f"{field_name} must be a valid finite number"
        ) from exc


def _int(value: Any, field_name: str) -> int:
    """Convert a value into an integer without truncating decimals."""

    try:
        number = float(value)

        if not math.isfinite(number) or not number.is_integer():
            raise ValueError

        return int(number)

    except (TypeError, ValueError, OverflowError) as exc:
        raise ValueError(
            f"{field_name} must be an integer"
        ) from exc


# --------------------------------------------------
# SYMPTOM NORMALIZATION
# --------------------------------------------------

def normalize_symptoms(value: Any) -> list[str]:
    """Normalize symptoms into a sorted list of unique strings."""

    if value is None:
        return []

    if isinstance(value, str):
        values = value.replace(";", ",").split(",")

    elif isinstance(value, (list, tuple, set)):
        values = list(value)

    else:
        raise ValueError(
            "symptoms must be a list or comma-separated string"
        )

    return sorted({
        str(item).strip().title()
        for item in values
        if str(item).strip()
    })


# --------------------------------------------------
# USER INPUT MODEL
# --------------------------------------------------

@dataclass
class UserInput:
    """Validated user and menstrual-cycle information."""

    user_id: str
    age: int
    bmi: float
    stress_level: int
    exercise_frequency: str
    sleep_hours: float
    diet: str
    cycle_start_date: date

    # Cycle information
    cycle_length: int | None = None
    period_length: int = 5

    # History and symptoms
    symptoms: list[str] = field(default_factory=list)
    previous_cycle_lengths: list[int] = field(default_factory=list)

    # Optional additional information
    mood_score: int | None = None
    activity_minutes: int | None = None
    actual_next_cycle_start_date: date | None = None

    # Optional location information
    latitude: float | None = None
    longitude: float | None = None

    # Prediction stage
    stage: str = "initial"

    def __post_init__(self) -> None:
        """Normalize and validate all input fields."""

        # ------------------------------------------
        # DATE CONVERSION
        # ------------------------------------------

        self.cycle_start_date = parse_date(self.cycle_start_date)

        if self.actual_next_cycle_start_date is not None:
            self.actual_next_cycle_start_date = parse_date(
                self.actual_next_cycle_start_date
            )

        # ------------------------------------------
        # BASIC TYPE CONVERSION
        # ------------------------------------------

        self.user_id = str(self.user_id or "cli-user").strip()

        if not self.user_id:
            raise ValueError("user_id cannot be empty")

        self.age = _int(self.age, "age")
        self.bmi = _float(self.bmi, "bmi")
        self.stress_level = _int(
            self.stress_level, "stress_level"
        )
        self.sleep_hours = _float(
            self.sleep_hours, "sleep_hours"
        )
        self.period_length = _int(
            self.period_length, "period_length"
        )

        if self.cycle_length is not None:
            self.cycle_length = _int(
                self.cycle_length, "cycle_length"
            )

        # ------------------------------------------
        # PREVIOUS CYCLE LENGTH CONVERSION
        # ------------------------------------------

        if isinstance(self.previous_cycle_lengths, str):
            previous_values = (
                self.previous_cycle_lengths
                .replace(";", ",")
                .split(",")
            )
        else:
            previous_values = self.previous_cycle_lengths or []

        self.previous_cycle_lengths = [
            _int(item, "previous_cycle_lengths")
            for item in previous_values
        ]

        # ------------------------------------------
        # OPTIONAL FIELD CONVERSION
        # ------------------------------------------

        if self.mood_score is not None:
            self.mood_score = _int(
                self.mood_score, "mood_score"
            )

        if self.activity_minutes is not None:
            self.activity_minutes = _int(
                self.activity_minutes, "activity_minutes"
            )

        if self.latitude is not None:
            self.latitude = _float(
                self.latitude, "latitude"
            )

        if self.longitude is not None:
            self.longitude = _float(
                self.longitude, "longitude"
            )

        self.symptoms = normalize_symptoms(self.symptoms)

        # ------------------------------------------
        # STAGE VALIDATION
        # ------------------------------------------

        if self.stage not in ("initial", "updated"):
            raise ValueError(
                "stage must be initial or updated"
            )

        if self.stage == "updated" and self.cycle_length is None:
            raise ValueError(
                "cycle_length is required for updated prediction"
            )

        # ------------------------------------------
        # USER INFORMATION VALIDATION
        # ------------------------------------------

        if not 1 <= self.age <= 100:
            raise ValueError(
                "age must be between 1 and 100"
            )

        if not 10 <= self.bmi <= 80:
            raise ValueError(
                "bmi must be between 10 and 80"
            )

        if not 1 <= self.stress_level <= 5:
            raise ValueError(
                "stress_level must be between 1 and 5"
            )

        if self.exercise_frequency not in EXERCISE_LEVELS:
            raise ValueError(
                f"exercise_frequency must be one of {EXERCISE_LEVELS}"
            )

        if self.diet not in DIETS:
            raise ValueError(
                f"diet must be one of {DIETS}"
            )

        if not 0 <= self.sleep_hours <= 24:
            raise ValueError(
                "sleep_hours must be between 0 and 24"
            )

        # ------------------------------------------
        # CYCLE LENGTH VALIDATION
        # ------------------------------------------

        if self.cycle_length is not None:
            if not (
                MIN_CYCLE_LENGTH
                <= self.cycle_length
                <= MAX_CYCLE_LENGTH
            ):
                raise ValueError(
                    f"cycle_length must be between "
                    f"{MIN_CYCLE_LENGTH} and {MAX_CYCLE_LENGTH}"
                )

        # Validate every previous cycle
        for length in self.previous_cycle_lengths:
            if not (
                MIN_CYCLE_LENGTH
                <= length
                <= MAX_CYCLE_LENGTH
            ):
                raise ValueError(
                    f"Every previous cycle length must be between "
                    f"{MIN_CYCLE_LENGTH} and {MAX_CYCLE_LENGTH}"
                )

        # ------------------------------------------
        # PERIOD LENGTH VALIDATION
        # ------------------------------------------

        if not (
            MIN_PERIOD_LENGTH
            <= self.period_length
            <= MAX_PERIOD_LENGTH
        ):
            raise ValueError(
                f"period_length must be between "
                f"{MIN_PERIOD_LENGTH} and {MAX_PERIOD_LENGTH}"
            )

        # ------------------------------------------
        # OPTIONAL HEALTH INFORMATION VALIDATION
        # ------------------------------------------

        if self.mood_score is not None:
            if not 1 <= self.mood_score <= 5:
                raise ValueError(
                    "mood_score must be between 1 and 5"
                )

        if self.activity_minutes is not None:
            if not 0 <= self.activity_minutes <= 1440:
                raise ValueError(
                    "activity_minutes must be between 0 and 1440"
                )

        # ------------------------------------------
        # LOCATION VALIDATION
        # ------------------------------------------

        if self.latitude is not None:
            if not -90 <= self.latitude <= 90:
                raise ValueError(
                    "latitude must be between -90 and 90"
                )

        if self.longitude is not None:
            if not -180 <= self.longitude <= 180:
                raise ValueError(
                    "longitude must be between -180 and 180"
                )

        # ------------------------------------------
        # DATE CONSISTENCY VALIDATION
        # ------------------------------------------

        if self.cycle_start_date > date.today():
            raise ValueError(
                "cycle_start_date cannot be in the future"
            )

        if self.actual_next_cycle_start_date is not None:

            if (
                self.actual_next_cycle_start_date
                <= self.cycle_start_date
            ):
                raise ValueError(
                    "actual_next_cycle_start_date must be "
                    "after cycle_start_date"
                )

            actual_length = (
                self.actual_next_cycle_start_date
                - self.cycle_start_date
            ).days

            if not (
                MIN_CYCLE_LENGTH
                <= actual_length
                <= MAX_CYCLE_LENGTH
            ):
                raise ValueError(
                    "Actual cycle length calculated from dates "
                    f"must be between {MIN_CYCLE_LENGTH} "
                    f"and {MAX_CYCLE_LENGTH} days"
                )

    # --------------------------------------------------
    # CREATE OBJECT FROM DICTIONARY
    # --------------------------------------------------

    @classmethod
    def from_mapping(
        cls,
        values: Mapping[str, Any]
    ) -> "UserInput":
        """Create a validated UserInput object from a mapping."""

        if not isinstance(values, Mapping):
            raise ValueError("Input must be a dictionary or mapping")

        data = {
            str(key).strip().lower().replace(" ", "_"): value
            for key, value in values.items()
        }

        # Required fields
        required_fields = [
            "age",
            "bmi",
            "cycle_start_date",
        ]

        missing_fields = [
            field_name
            for field_name in required_fields
            if field_name not in data or data[field_name] is None
        ]

        if missing_fields:
            raise ValueError(
                "Missing required fields: "
                + ", ".join(missing_fields)
            )

        # Handle symptoms
        symptoms = data.get("symptoms", [])

        # Handle previous cycle history
        previous = data.get("previous_cycle_lengths", [])

        return cls(
            user_id=data.get("user_id", "cli-user"),
            age=data["age"],
            bmi=data["bmi"],
            stress_level=data.get("stress_level", 3),
            exercise_frequency=data.get(
                "exercise_frequency", "Moderate"
            ),
            sleep_hours=data.get("sleep_hours", 7),
            diet=data.get("diet", "Balanced"),
            cycle_start_date=data["cycle_start_date"],
            cycle_length=data.get("cycle_length"),
            period_length=data.get("period_length", 5),
            symptoms=symptoms,
            previous_cycle_lengths=previous,
            mood_score=data.get("mood_score"),
            activity_minutes=data.get("activity_minutes"),
            actual_next_cycle_start_date=data.get(
                "actual_next_cycle_start_date"
            ),
            latitude=data.get("latitude"),
            longitude=data.get("longitude"),
            stage=data.get("stage", "initial"),
        )

    # --------------------------------------------------
    # CONVERT OBJECT TO DICTIONARY
    # --------------------------------------------------

    def to_dict(self) -> dict[str, Any]:
        """Convert UserInput into a JSON-friendly dictionary."""

        result = asdict(self)

        result["cycle_start_date"] = (
            self.cycle_start_date.isoformat()
        )

        if self.actual_next_cycle_start_date is not None:
            result["actual_next_cycle_start_date"] = (
                self.actual_next_cycle_start_date.isoformat()
            )

        return result
