
import numpy as np
import pandas as pd
from pathlib import Path

# --------------------------------------------------
# Configuration
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = BASE_DIR / "data"

SOURCE_FILE = DATA_DIR / "menstrual_cycle_dataset_with_factors.csv"
OUTPUT_FILE = DATA_DIR / "menstrual_cycle_synthetic_train_only.csv"

SYNTHETIC_USERS = 800
CYCLES_PER_USER = 10
RANDOM_SEED = 42

rng = np.random.default_rng(RANDOM_SEED)


# --------------------------------------------------
# Load original dataset
# --------------------------------------------------

if not SOURCE_FILE.exists():
    raise FileNotFoundError(f"Dataset not found: {SOURCE_FILE}")

df = pd.read_csv(SOURCE_FILE)

required_columns = [
    "User ID",
    "Age",
    "BMI",
    "Stress Level",
    "Exercise Frequency",
    "Sleep Hours",
    "Diet",
    "Cycle Start Date",
    "Cycle Length",
    "Period Length",
    "Next Cycle Start Date",
    "Symptoms",
]

missing = [col for col in required_columns if col not in df.columns]

if missing:
    raise ValueError(f"Missing columns: {missing}")

df["Cycle Start Date"] = pd.to_datetime(
    df["Cycle Start Date"], errors="coerce"
)

df["Next Cycle Start Date"] = pd.to_datetime(
    df["Next Cycle Start Date"], errors="coerce"
)

if df[["Cycle Start Date", "Next Cycle Start Date"]].isna().any().any():
    raise ValueError("Invalid or missing cycle dates found.")

df = df.sort_values(
    ["User ID", "Cycle Start Date"]
).reset_index(drop=True)


# --------------------------------------------------
# Create the same chronological training partition
# used by train_cycle_model.py
# --------------------------------------------------

training_profiles = {}

for user_id, group in df.groupby("User ID", sort=False):

    group = group.sort_values(
        "Cycle Start Date"
    ).reset_index(drop=True)

    total = len(group)

    train_end = int(total * 0.60)

    # Match the initial-stage training partition.
    training_rows = group.iloc[:train_end].copy()

    if len(training_rows) < 2:
        continue

    training_profiles[user_id] = training_rows


if not training_profiles:
    raise ValueError("No eligible training participants found.")


print("Original participants:", df["User ID"].nunique())
print("Eligible training participants:", len(training_profiles))


# --------------------------------------------------
# Generate synthetic participants
# --------------------------------------------------

synthetic_records = []

source_user_ids = list(training_profiles.keys())

next_user_id = int(pd.to_numeric(df["User ID"]).max()) + 1

for synthetic_index in range(SYNTHETIC_USERS):

    source_user_id = rng.choice(source_user_ids)

    source_history = training_profiles[source_user_id].copy()

    # Keep source records in chronological order.
    source_history = source_history.reset_index(drop=True)

    # Select a random starting point, then repeat the
    # chronological sequence to obtain 10 records.
    start_position = rng.integers(0, len(source_history))

    ordered_positions = [
        (start_position + i) % len(source_history)
        for i in range(CYCLES_PER_USER)
    ]

    synthetic_user_id = next_user_id + synthetic_index

    current_date = pd.Timestamp("2025-01-01") + pd.Timedelta(
        days=synthetic_index * 3
    )

    for position in ordered_positions:

        sampled_row = source_history.iloc[position]

        cycle_length = int(sampled_row["Cycle Length"])
        period_length = int(sampled_row["Period Length"])

        next_date = current_date + pd.Timedelta(
            days=cycle_length
        )

        record = {
            "User ID": synthetic_user_id,
            "Source User ID": source_user_id,
            "Age": sampled_row["Age"],
            "BMI": sampled_row["BMI"],
            "Stress Level": sampled_row["Stress Level"],
            "Exercise Frequency": sampled_row["Exercise Frequency"],
            "Sleep Hours": sampled_row["Sleep Hours"],
            "Diet": sampled_row["Diet"],
            "Cycle Start Date": current_date,
            "Cycle Length": cycle_length,
            "Period Length": period_length,
            "Next Cycle Start Date": next_date,
            "Symptoms": sampled_row["Symptoms"],
            "Record Type": "Synthetic",
        }

        synthetic_records.append(record)

        current_date = next_date


# --------------------------------------------------
# Save synthetic dataset
# --------------------------------------------------

synthetic_df = pd.DataFrame(synthetic_records)

synthetic_df.to_csv(
    OUTPUT_FILE,
    index=False
)


# --------------------------------------------------
# Validation summary
# --------------------------------------------------

print("\nSynthetic generation completed.")

print("Synthetic records:", len(synthetic_df))
print("Synthetic participants:", synthetic_df["User ID"].nunique())
print("Source participants:", synthetic_df["Source User ID"].nunique())

print("\nCycle length range:")
print(
    synthetic_df["Cycle Length"].min(),
    "to",
    synthetic_df["Cycle Length"].max()
)

print("\nRecords per synthetic participant:")
print(synthetic_df.groupby("User ID").size().value_counts())

print("\nRecord type counts:")
print(synthetic_df["Record Type"].value_counts())

print("\nOutput file:")
print(OUTPUT_FILE)

assert len(synthetic_df) == SYNTHETIC_USERS * CYCLES_PER_USER
assert synthetic_df["User ID"].nunique() == SYNTHETIC_USERS
assert synthetic_df.groupby("User ID").size().eq(CYCLES_PER_USER).all()
assert synthetic_df["Record Type"].eq("Synthetic").all()

print("\nAll basic validation checks passed.")
