
import pandas as pd
from pathlib import Path

DATA_PATH = Path("data/menstrual_cycle_dataset_with_factors.csv")

df = pd.read_csv(DATA_PATH)

df.columns = (
    df.columns.str.strip()
    .str.lower()
    .str.replace(r"[^a-z0-9]+", "_", regex=True)
    .str.strip("_")
)

print("\n========== 1. DATASET OVERVIEW ==========")
print("Total records:", len(df))
print("Unique users:", df["user_id"].nunique())
print("Columns:", df.columns.tolist())

print("\n========== 2. MISSING VALUES ==========")
print(df.isnull().sum())

print("\n========== 3. DUPLICATE RECORDS ==========")
print("Duplicate rows:", df.duplicated().sum())

df["cycle_length"] = pd.to_numeric(
    df["cycle_length"], errors="coerce"
)

print("\n========== 4. CYCLE LENGTH DISTRIBUTION ==========")
print(df["cycle_length"].describe())

print("\nCycle length categories:")
bins = [0, 24, 28, 32, 36, 40, 45, 60, 100]
labels = [
    "Below 25", "25-28", "29-32", "33-36",
    "37-40", "41-45", "46-60", "Above 60"
]

print(
    pd.cut(
        df["cycle_length"],
        bins=bins,
        labels=labels
    ).value_counts().sort_index()
)

print("\n========== 5. AGE GROUP ANALYSIS ==========")

df["age"] = pd.to_numeric(df["age"], errors="coerce")

df["age_group"] = pd.cut(
    df["age"],
    bins=[17, 24, 34, 45],
    labels=["18-24", "25-34", "35-45"],
    include_lowest=True
)

print(
    df.groupby("age_group", observed=False)["cycle_length"]
    .agg(["count", "mean", "median", "std", "min", "max"])
    .round(2)
)

print("\n========== 6. USER-LEVEL VARIABILITY ==========")

user_stats = (
    df.groupby("user_id")["cycle_length"]
    .agg(["count", "mean", "median", "std", "min", "max"])
)

user_stats["range"] = (
    user_stats["max"] - user_stats["min"]
)

print("\nOverall user statistics:")
print(user_stats.describe().round(2))

print("\nUsers with highest cycle variability:")
print(
    user_stats.sort_values("std", ascending=False)
    .head(10)
    .round(2)
)

print("\n========== 7. CYCLE START DATE CHECK ==========")

if "cycle_start_date" in df.columns:

    df["cycle_start_date"] = pd.to_datetime(
        df["cycle_start_date"],
        errors="coerce"
    )

    print(
        "Invalid dates:",
        df["cycle_start_date"].isna().sum()
    )

    print(
        "Duplicate user-date records:",
        df.duplicated(
            subset=["user_id", "cycle_start_date"]
        ).sum()
    )

print("\n========== AUDIT COMPLETED ==========")
