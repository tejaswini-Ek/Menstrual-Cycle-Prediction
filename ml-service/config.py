"""Configuration for the menstrual health ML service."""

FEATURE_COLUMNS = [
    "age",
    "bmi",
    "stress_level",
    "exercise_frequency",
    "sleep_hours",
    "diet",
    "current_cycle_length",
    "previous_cycle_length",
    "rolling_cycle_mean",
    "rolling_cycle_std",
    "cycle_start_month",
    "cycle_start_day_of_year",
    "period_length",
    "symptoms",
]

CATEGORICAL_FEATURES = [
    "exercise_frequency",
    "diet",
    "symptoms",
]

MIN_CYCLE_LENGTH = 18
MAX_CYCLE_LENGTH = 60

MIN_PERIOD_LENGTH = 1
MAX_PERIOD_LENGTH = 15

DIETS = [
    "Balanced",
    "Low Carb",
    "Vegetarian",
    "Vegan",
    "High Protein",
]

EXERCISE_LEVELS = [
    "Low",
    "Moderate",
    "High",
]