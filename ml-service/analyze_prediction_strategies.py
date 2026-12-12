
import pandas as pd
import numpy as np

DATA_PATH = "data/menstrual_cycle_dataset_with_factors.csv"

df = pd.read_csv(DATA_PATH)

df["Cycle Start Date"] = pd.to_datetime(df["Cycle Start Date"])
df = df.sort_values(["User ID", "Cycle Start Date"])

results = []

for user_id, group in df.groupby("User ID"):

    cycles = group["Cycle Length"].astype(float).tolist()

    # Need previous cycles and a following actual cycle
    for i in range(2, len(cycles)):

        history = cycles[:i]
        actual = cycles[i]

        dataset_mean = np.mean(
            df[df["User ID"] != user_id]["Cycle Length"]
        )

        personal_mean = np.mean(history)

        recent_mean = np.mean(history[-3:])

        weights = np.arange(1, len(history[-3:]) + 1)
        weighted_mean = np.average(
            history[-3:],
            weights=weights
        )

        results.append({
            "User ID": user_id,
            "Actual": actual,
            "Dataset Mean": dataset_mean,
            "Personal Mean": personal_mean,
            "Recent 3 Mean": recent_mean,
            "Weighted Mean": weighted_mean
        })

results_df = pd.DataFrame(results)

print("\nPrediction Strategy MAE\n")

for strategy in [
    "Dataset Mean",
    "Personal Mean",
    "Recent 3 Mean",
    "Weighted Mean"
]:
    mae = np.mean(
        np.abs(results_df["Actual"] - results_df[strategy])
    )

    print(f"{strategy}: {mae:.2f} days")

print("\nTotal evaluation records:", len(results_df))
