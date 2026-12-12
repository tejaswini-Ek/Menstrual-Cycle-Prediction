# """
# Train and evaluate two-stage menstrual cycle prediction models.

# Run from the ml-service directory:

#     python training/train_cycle_model.py
# """

# from __future__ import annotations

# import json
# import sys
# from pathlib import Path

# import joblib
# import numpy as np
# import pandas as pd

# from sklearn.compose import ColumnTransformer
# from sklearn.ensemble import (
#     RandomForestRegressor,
#     ExtraTreesRegressor,
# )
# from sklearn.impute import SimpleImputer
# from sklearn.metrics import (
#     mean_absolute_error,
#     mean_squared_error,
#     median_absolute_error,
#     r2_score,
# )
# from sklearn.pipeline import Pipeline
# from sklearn.preprocessing import OneHotEncoder, StandardScaler


# # --------------------------------------------------
# # 1. Paths and imports
# # --------------------------------------------------

# SERVICE_DIR = Path(__file__).resolve().parents[1]

# if str(SERVICE_DIR) not in sys.path:
#     sys.path.insert(0, str(SERVICE_DIR))

# from utils.preprocessing import (
#     INITIAL_FEATURE_COLUMNS,
#     UPDATED_FEATURE_COLUMNS,
#     NUMERIC_FEATURES,
#     CATEGORICAL_FEATURES,
#     load_datasets,
# )


# MODEL_DIR = SERVICE_DIR / "models"

# MODEL_PATH = MODEL_DIR / "cycle_model.joblib"

# METRICS_PATH = MODEL_DIR / "cycle_model_metrics.json"

# SYNTHETIC_DATA_PATH = (
#     SERVICE_DIR
#     / "data"
#     / "menstrual_cycle_synthetic_train_only.csv"
# )

# MIN_CYCLE_LENGTH = 18
# MAX_CYCLE_LENGTH = 60


# STAGES = {
#     "initial": {
#         "features": INITIAL_FEATURE_COLUMNS,
#         "target": "cycle_length",
#     },
#     "updated": {
#         "features": UPDATED_FEATURE_COLUMNS,
#         "target": "target_next_cycle_length",
#     },
# }


# # --------------------------------------------------
# # 2. Evaluation metrics
# # --------------------------------------------------

# def regression_metrics(actual, predicted):

#     actual = np.asarray(actual, dtype=float)
#     predicted = np.asarray(predicted, dtype=float)

#     return {
#         "mae_days": round(
#             float(mean_absolute_error(actual, predicted)), 3
#         ),

#         "rmse_days": round(
#             float(np.sqrt(mean_squared_error(actual, predicted))), 3
#         ),

#         "median_absolute_error_days": round(
#             float(median_absolute_error(actual, predicted)), 3
#         ),

#         "r2": (
#             round(float(r2_score(actual, predicted)), 4)
#             if len(actual) > 1
#             else None
#         ),
#     }


# # --------------------------------------------------
# # 3. Chronological train/validation/test split
# # --------------------------------------------------

# def chronological_user_split(data, stage_name):

#     """
#     Split original records chronologically for each user.

#     Initial stage:
#         Uses the current cycle as the target.

#     Updated stage:
#         Uses the next cycle as the target.
#         Therefore, split assignment uses the position
#         of the next-cycle target.
#     """

#     data = data.sort_values(
#         ["user_id", "cycle_start_date"]
#     )

#     train_indices = []
#     validation_indices = []
#     test_indices = []

#     for _, group in data.groupby("user_id", sort=False):

#         indices = list(group.index)

#         total = len(indices)

#         if total < (5 if stage_name == "initial" else 2):
#             continue

#         train_end = int(total * 0.60)

#         validation_end = (
#             train_end + int(total * 0.20)
#         )

#         for position, index in enumerate(indices):

#             if stage_name == "initial":
#                 split_position = position
#             else:
#                 split_position = position + 1

#             if split_position < train_end:

#                 train_indices.append(index)

#             elif split_position < validation_end:

#                 validation_indices.append(index)

#             else:

#                 test_indices.append(index)

#     if (
#         len(train_indices) == 0
#         or len(validation_indices) == 0
#         or len(test_indices) == 0
#     ):

#         raise ValueError(
#             f"Not enough original records for {stage_name} split. "
#             f"Train={len(train_indices)}, "
#             f"Validation={len(validation_indices)}, "
#             f"Test={len(test_indices)}"
#         )

#     return (
#         train_indices,
#         validation_indices,
#         test_indices,
#     )


# # --------------------------------------------------
# # 4. Model preprocessing pipeline
# # --------------------------------------------------

# def make_pipeline(model, feature_columns):

#     numeric = [
#         column
#         for column in NUMERIC_FEATURES
#         if column in feature_columns
#     ]

#     categorical = [
#         column
#         for column in CATEGORICAL_FEATURES
#         if column in feature_columns
#     ]

#     transformers = []

#     if numeric:

#         numeric_pipeline = Pipeline([
#             (
#                 "imputer",
#                 SimpleImputer(strategy="median"),
#             ),
#             (
#                 "scaler",
#                 StandardScaler(),
#             ),
#         ])

#         transformers.append(
#             ("numeric", numeric_pipeline, numeric)
#         )

#     if categorical:

#         categorical_pipeline = Pipeline([
#             (
#                 "imputer",
#                 SimpleImputer(strategy="most_frequent"),
#             ),
#             (
#                 "one_hot",
#                 OneHotEncoder(
#                     handle_unknown="ignore",
#                     sparse_output=False,
#                 ),
#             ),
#         ])

#         transformers.append(
#             ("categorical", categorical_pipeline, categorical)
#         )

#     preprocessor = ColumnTransformer(
#         transformers,
#         remainder="drop",
#     )

#     return Pipeline([
#         ("preprocessor", preprocessor),
#         ("model", model),
#     ])


# # --------------------------------------------------
# # 5. Candidate models
# # --------------------------------------------------

# def create_models(feature_columns):

#     models = {

#         "random_forest": make_pipeline(
#             RandomForestRegressor(
#                 n_estimators=350,
#                 min_samples_leaf=3,
#                 max_features=0.8,
#                 random_state=42,
#                 n_jobs=-1,
#             ),
#             feature_columns,
#         ),

#         "extra_trees": make_pipeline(
#             ExtraTreesRegressor(
#                 n_estimators=350,
#                 min_samples_leaf=3,
#                 max_features=0.8,
#                 random_state=42,
#                 n_jobs=-1,
#             ),
#             feature_columns,
#         ),
#     }

#     try:

#         from xgboost import XGBRegressor

#         models["xgboost"] = make_pipeline(
#             XGBRegressor(
#                 n_estimators=250,
#                 max_depth=3,
#                 learning_rate=0.03,
#                 subsample=0.85,
#                 colsample_bytree=0.85,
#                 objective="reg:squarederror",
#                 random_state=42,
#                 n_jobs=2,
#             ),
#             feature_columns,
#         )

#     except ImportError:

#         print(
#             "XGBoost not installed. "
#             "Skipping XGBoost."
#         )

#     return models


# # --------------------------------------------------
# # 6. Baseline predictions
# # --------------------------------------------------

# def create_baseline_predictions(
#     target_values,
#     reference_data,
#     stage_name,
# ):

#     training_mean = float(target_values.mean())

#     training_median = float(target_values.median())

#     predictions = {

#         "training_mean": np.full(
#             len(reference_data),
#             training_mean,
#         ),

#         "training_median": np.full(
#             len(reference_data),
#             training_median,
#         ),
#     }

#     if stage_name == "initial":

#         predictions["personalized_history_mean"] = (
#             reference_data["rolling_cycle_mean"]
#             .fillna(training_median)
#             .to_numpy(dtype=float)
#         )

#     else:

#         predictions["previous_observed_cycle"] = (
#             reference_data["current_cycle_length"]
#             .fillna(training_median)
#             .to_numpy(dtype=float)
#         )

#         predictions["personalized_history_mean"] = (
#             reference_data["baseline_rolling_mean"]
#             .fillna(training_median)
#             .to_numpy(dtype=float)
#         )

#     return {
#         name: np.clip(
#             values,
#             MIN_CYCLE_LENGTH,
#             MAX_CYCLE_LENGTH,
#         )
#         for name, values in predictions.items()
#     }


# # --------------------------------------------------
# # 7. Train and evaluate one stage
# # --------------------------------------------------

# def train_stage(
#     data,
#     train_indices,
#     validation_indices,
#     test_indices,
#     feature_columns,
#     target_column,
#     stage_name,
#     synthetic_data=None,
# ):

#     print("\n" + "=" * 55)
#     print(f"Training stage: {stage_name.upper()}")
#     print("=" * 55)

#     # Original records are split into three parts.

#     original_train = data.loc[
#         train_indices
#     ].copy()

#     validation = data.loc[
#         validation_indices
#     ].copy()

#     test = data.loc[
#         test_indices
#     ].copy()

#     # Synthetic records are added only to training.

#     if synthetic_data is not None and not synthetic_data.empty:

#         synthetic_train = synthetic_data.copy()

#     else:

#         synthetic_train = data.iloc[0:0].copy()

#     train = pd.concat(
#         [
#             original_train,
#             synthetic_train,
#         ],
#         ignore_index=True,
#     )

#     print(
#         "Original training records:",
#         len(original_train),
#     )

#     print(
#         "Synthetic training records:",
#         len(synthetic_train),
#     )

#     print(
#         "Combined training records:",
#         len(train),
#     )

#     print(
#         "Validation records:",
#         len(validation),
#     )

#     print(
#         "Test records:",
#         len(test),
#     )

#     # Features

#     x_train = train[feature_columns]

#     x_validation = validation[feature_columns]

#     x_test = test[feature_columns]

#     # Targets

#     y_train = train[target_column].astype(float)

#     y_validation = validation[target_column].astype(float)

#     y_test = test[target_column].astype(float)

#     # ----------------------------------------------
#     # Train candidate models
#     # ----------------------------------------------

#     candidate_models = create_models(feature_columns)

#     validation_predictions = {}

#     for name, model in candidate_models.items():

#         print(f"Fitting {name}...")

#         model.fit(
#             x_train,
#             y_train,
#         )

#         validation_predictions[name] = np.clip(
#             model.predict(x_validation),
#             MIN_CYCLE_LENGTH,
#             MAX_CYCLE_LENGTH,
#         )

#     # ----------------------------------------------
#     # Validation baselines
#     # ----------------------------------------------

#     validation_baselines = create_baseline_predictions(
#         y_train,
#         validation,
#         stage_name,
#     )

#     validation_all_predictions = {
#         **validation_baselines,
#         **validation_predictions,
#     }

#     validation_comparison = {

#         name: regression_metrics(
#             y_validation,
#             values,
#         )

#         for name, values in validation_all_predictions.items()
#     }

#     # ----------------------------------------------
#     # Select the best baseline
#     # ----------------------------------------------

#     best_baseline_name = min(
#         validation_baselines,
#         key=lambda name: (
#             validation_comparison[name]["mae_days"]
#         ),
#     )

#     best_baseline_mae = validation_comparison[
#         best_baseline_name
#     ]["mae_days"]

#     # ----------------------------------------------
#     # Select the best ML model
#     # ----------------------------------------------

#     best_model_name = min(
#         validation_predictions,
#         key=lambda name: (
#             validation_comparison[name]["mae_days"]
#         ),
#     )

#     best_model_mae = validation_comparison[
#         best_model_name
#     ]["mae_days"]

#     # An ML model must beat the best baseline.

#     if best_model_mae >= best_baseline_mae:

#         selected_model_name = None

#         selection_reason = (
#             "No ML model improved on the best baseline "
#             "using validation MAE."
#         )

#     else:

#         selected_model_name = best_model_name

#         selection_reason = (
#             "Selected using validation MAE because it "
#             "performed better than the best baseline."
#         )

#     print(
#         "\nSelected baseline:",
#         best_baseline_name,
#     )

#     print(
#         "Selected model:",
#         selected_model_name,
#     )

#     print(
#         "Selection reason:",
#         selection_reason,
#     )

#     # ----------------------------------------------
#     # Refit using training + validation
#     # ----------------------------------------------

#     final_training = pd.concat(
#         [
#             train,
#             validation,
#         ],
#         ignore_index=True,
#     )

#     final_training = final_training.sort_values(
#         ["user_id", "cycle_start_date"]
#     )

#     x_final_train = final_training[
#         feature_columns
#     ]

#     y_final_train = final_training[
#         target_column
#     ].astype(float)

#     final_models = create_models(
#         feature_columns
#     )

#     for name, model in final_models.items():

#         print(
#             f"Refitting {name} on training + validation..."
#         )

#         model.fit(
#             x_final_train,
#             y_final_train,
#         )

#     # ----------------------------------------------
#     # Final test evaluation
#     # ----------------------------------------------

#     test_predictions = {}

#     for name, model in final_models.items():

#         test_predictions[name] = np.clip(
#             model.predict(x_test),
#             MIN_CYCLE_LENGTH,
#             MAX_CYCLE_LENGTH,
#         )

#     test_baselines = create_baseline_predictions(
#         y_final_train,
#         test,
#         stage_name,
#     )

#     test_all_predictions = {
#         **test_baselines,
#         **test_predictions,
#     }

#     test_comparison = {

#         name: regression_metrics(
#             y_test,
#             values,
#         )

#         for name, values in test_all_predictions.items()
#     }

#     # ----------------------------------------------
#     # Age-group evaluation
#     # ----------------------------------------------

#     age_group_results = {}

#     for group in [
#         "18-24",
#         "25-34",
#         "35-45",
#     ]:

#         mask = (
#             test["age_group"]
#             .astype(str)
#             .eq(group)
#         )

#         if not mask.any():

#             age_group_results[group] = {
#                 "status": "No test records",
#             }

#             continue

#         positions = np.flatnonzero(
#             mask.to_numpy()
#         )

#         group_result = {

#             "test_records": int(mask.sum()),

#             "unique_test_users": int(
#                 test.loc[mask, "user_id"].nunique()
#             ),

#             "selected_baseline": {

#                 "name": best_baseline_name,

#                 "metrics": regression_metrics(
#                     y_test.iloc[positions],
#                     test_baselines[
#                         best_baseline_name
#                     ][positions],
#                 ),
#             },
#         }

#         if selected_model_name is not None:

#             group_result["selected_model"] = {

#                 "name": selected_model_name,

#                 "metrics": regression_metrics(
#                     y_test.iloc[positions],
#                     test_predictions[
#                         selected_model_name
#                     ][positions],
#                 ),
#             }

#         age_group_results[group] = group_result

#     # ----------------------------------------------
#     # Store inference fallback
#     # ----------------------------------------------

#     if best_baseline_name == "training_mean":

#         fallback_value = float(
#             y_final_train.mean()
#         )

#     else:

#         fallback_value = float(
#             y_final_train.median()
#         )

#     return {

#         "models": final_models,

#         "selected_model": selected_model_name,

#         "selection_reason": selection_reason,

#         "selected_baseline": best_baseline_name,

#         "baseline_value": fallback_value,

#         "metrics": {

#             "stage": stage_name,

#             "target": target_column,

#             "training_records": len(train),

#             "original_training_records": len(original_train),

#             "synthetic_training_records": len(synthetic_train),

#             "validation_records": len(validation),

#             "final_training_records": len(final_training),

#             "test_records": len(test),

#             "unique_test_users": int(
#                 test["user_id"].nunique()
#             ),

#             "validation_comparison": validation_comparison,

#             "test_comparison": test_comparison,

#             "age_groups": age_group_results,
#         },
#     }


# # --------------------------------------------------
# # 8. Prepare and train each stage
# # --------------------------------------------------

# def train_and_evaluate_stage(
#     data,
#     stage_name,
#     synthetic_data=None,
# ):

#     config = STAGES[stage_name]

#     feature_columns = config["features"]

#     target_column = config["target"]

#     if data.empty:

#         raise ValueError(
#             f"No usable records found for {stage_name} stage."
#         )

#     required_columns = (
#         feature_columns
#         + [
#             target_column,
#             "user_id",
#             "cycle_start_date",
#             "age_group",
#         ]
#     )

#     missing = [
#         column
#         for column in required_columns
#         if column not in data.columns
#     ]

#     if missing:

#         raise ValueError(
#             f"Missing columns for {stage_name} stage: {missing}"
#         )

#     # Clean original data.

#     data = data.dropna(
#         subset=[target_column]
#     ).copy()

#     data[target_column] = pd.to_numeric(
#         data[target_column],
#         errors="coerce",
#     )

#     data = data.dropna(
#         subset=[target_column]
#     )

#     data = data[
#         data[target_column].between(
#             MIN_CYCLE_LENGTH,
#             MAX_CYCLE_LENGTH,
#         )
#     ].copy()

#     # Clean synthetic data separately.

#     if synthetic_data is None:

#         synthetic_stage = data.iloc[0:0].copy()

#     else:

#         synthetic_stage = synthetic_data.dropna(
#             subset=[target_column]
#         ).copy()

#         synthetic_stage[target_column] = pd.to_numeric(
#             synthetic_stage[target_column],
#             errors="coerce",
#         )

#         synthetic_stage = synthetic_stage.dropna(
#             subset=[target_column]
#         )

#         synthetic_stage = synthetic_stage[
#             synthetic_stage[target_column].between(
#                 MIN_CYCLE_LENGTH,
#                 MAX_CYCLE_LENGTH,
#             )
#         ].copy()

#     # Split only original records.

#     (
#         train_indices,
#         validation_indices,
#         test_indices,
#     ) = chronological_user_split(
#         data,
#         stage_name,
#     )

#     print(f"\n{stage_name.upper()} dataset split:")

#     print(
#         "Original usable rows:",
#         len(data),
#     )

#     print(
#         "Original unique users:",
#         data["user_id"].nunique(),
#     )

#     print(
#         "Synthetic usable rows:",
#         len(synthetic_stage),
#     )

#     print(
#         "Original training:",
#         len(train_indices),
#     )

#     print(
#         "Original validation:",
#         len(validation_indices),
#     )

#     print(
#         "Original testing:",
#         len(test_indices),
#     )

#     result = train_stage(
#         data=data,
#         train_indices=train_indices,
#         validation_indices=validation_indices,
#         test_indices=test_indices,
#         feature_columns=feature_columns,
#         target_column=target_column,
#         stage_name=stage_name,
#         synthetic_data=synthetic_stage,
#     )

#     dataset_info = {

#         "original_usable_rows": int(len(data)),

#         "synthetic_usable_rows": int(
#             len(synthetic_stage)
#         ),

#         "unique_users": int(
#             data["user_id"].nunique()
#         ),

#         "training_rows": len(train_indices),

#         "validation_rows": len(validation_indices),

#         "test_rows": len(test_indices),
#     }

#     return result, dataset_info


# # --------------------------------------------------
# # 9. Main training function
# # --------------------------------------------------



# def main():

#     MODEL_DIR.mkdir(
#         parents=True,
#         exist_ok=True,
#     )

#     print("=" * 60)
#     print("MENSTRUAL CYCLE MODEL TRAINING")
#     print("Dataset mode: ORIGINAL ONLY")
#     print("=" * 60)

#     # ----------------------------------------------
#     # Load original dataset only
#     # ----------------------------------------------

#     initial_data, updated_data = load_datasets(
#         "original"
#     )

#     print("\nDataset overview:")

#     print(
#         "Original initial records:",
#         len(initial_data),
#     )

#     print(
#         "Original updated records:",
#         len(updated_data),
#     )

#     print(
#         "Initial unique users:",
#         initial_data["user_id"].nunique(),
#     )

#     print(
#         "Updated unique users:",
#         updated_data["user_id"].nunique(),
#     )

#     # ----------------------------------------------
#     # Stage 1: Initial prediction
#     # ----------------------------------------------

#     initial_result, initial_dataset_info = (
#         train_and_evaluate_stage(
#             data=initial_data,
#             stage_name="initial",
#             synthetic_data=None,
#         )
#     )

#     # ----------------------------------------------
#     # Stage 2: Updated prediction
#     # ----------------------------------------------

#     updated_result, updated_dataset_info = (
#         train_and_evaluate_stage(
#             data=updated_data,
#             stage_name="updated",
#             synthetic_data=None,
#         )
#     )

#     # ----------------------------------------------
#     # Prepare final metrics
#     # ----------------------------------------------

#     metrics = {

#         "evaluation": (
#             "Original dataset only. Records are split "
#             "chronologically for each user. Training, "
#             "validation and testing contain original "
#             "observations only. Synthetic records are "
#             "not used in this experiment."
#         ),

#         "dataset": {

#             "mode": "original_only",

#             "initial": initial_dataset_info,

#             "updated": updated_dataset_info,
#         },

#         "initial_prediction": initial_result["metrics"],

#         "updated_prediction": updated_result["metrics"],

#         "notes": [

#             "Only original dataset records are used.",

#             "No synthetic records are included.",

#             "Initial prediction uses valid cycle records as targets.",

#             "Initial prediction excludes current_cycle_length.",

#             "Updated prediction uses the following recorded cycle as its target.",

#             "Updated prediction includes current_cycle_length.",

#             "Initial and updated stages use separate chronological splits.",

#             "Updated-stage samples are assigned by next-cycle target position.",

#             "Validation and test records contain original observations only.",

#             "Random Forest and Extra Trees are evaluated as candidate models.",

#             "XGBoost is evaluated when installed.",

#             "A machine learning model is selected only if its validation MAE "
#             "is better than the best baseline.",

#             "Test data is used only for final performance evaluation.",

#             "Age-group results do not select models using test performance.",

#             "R2 is reported without alteration and may be negative.",

#             "MAE, RMSE and R2 are regression metrics, not accuracy percentages.",

#             "Evaluation measures future-cycle prediction for users "
#             "with historical records.",

#             "Results are exploratory and are not clinical validation.",
#         ],
#     }

#     # ----------------------------------------------
#     # Save model bundle
#     # ----------------------------------------------

#     bundle = {

#         "models": {

#             "initial": initial_result["models"],

#             "updated": updated_result["models"],
#         },

#         "selected_models": {

#             "initial": initial_result["selected_model"],

#             "updated": updated_result["selected_model"],
#         },

#         "baseline_fallbacks": {

#             "initial": {

#                 "name": initial_result["selected_baseline"],

#                 "value": initial_result["baseline_value"],
#             },

#             "updated": {

#                 "name": updated_result["selected_baseline"],

#                 "value": updated_result["baseline_value"],
#             },
#         },

#         "selection_reasons": {

#             "initial": initial_result["selection_reason"],

#             "updated": updated_result["selection_reason"],
#         },

#         "feature_columns": {

#             "initial": INITIAL_FEATURE_COLUMNS,

#             "updated": UPDATED_FEATURE_COLUMNS,
#         },

#         "min_cycle_length": MIN_CYCLE_LENGTH,

#         "max_cycle_length": MAX_CYCLE_LENGTH,

#         "metrics": metrics,
#     }

#     # ----------------------------------------------
#     # Save model and metrics
#     # ----------------------------------------------

#     joblib.dump(
#         bundle,
#         MODEL_PATH,
#     )

#     METRICS_PATH.write_text(
#         json.dumps(
#             metrics,
#             indent=2,
#         ),
#         encoding="utf-8",
#     )

#     print("\nTraining completed successfully.")

#     print("\nFinal metrics:")

#     print(
#         json.dumps(
#             metrics,
#             indent=2,
#         )
#     )

#     print("\nSaved model:")
#     print(MODEL_PATH)

#     print("\nSaved metrics:")
#     print(METRICS_PATH)


# # --------------------------------------------------
# # Run
# # --------------------------------------------------

# if __name__ == "__main__":
#     main()




#     MODEL_DIR.mkdir(
#         parents=True,
#         exist_ok=True,
#     )

#     print(
#         "Loading original records and "
#         "train-only synthetic records..."
#     )

#     # ----------------------------------------------
#     # Load original dataset
#     # ----------------------------------------------

#     initial_data, updated_data = load_datasets(
#         "original"
#     )

#     # ----------------------------------------------
#     # Load train-only synthetic dataset
#     # ----------------------------------------------

#     # if not SYNTHETIC_DATA_PATH.exists():

#     #     raise FileNotFoundError(
#     #         "Train-only synthetic dataset not found: "
#     #         f"{SYNTHETIC_DATA_PATH}"
#     #     )

#     # synthetic_raw = pd.read_csv(
#     #     SYNTHETIC_DATA_PATH
#     # )

#     # synthetic_raw = normalize_dataset_columns(
#     #     synthetic_raw
#     # )

#     # # Mark every row as synthetic.

#     # synthetic_raw["record_type"] = "Synthetic"

#     # # Prepare synthetic features.

#     # synthetic_prepared = prepare_training_frame(
#     #     synthetic_raw
#     # )

#     # synthetic_initial = synthetic_prepared.dropna(
#     #     subset=[
#     #         "cycle_length",
#     #         "age",
#     #     ]
#     # ).copy()

#     # synthetic_updated = synthetic_prepared.dropna(
#     #     subset=[
#     #         "target_next_cycle_length",
#     #         "current_cycle_length",
#     #         "age",
#     #     ]
#     # ).copy()

#     # ----------------------------------------------
#     # Dataset overview
#     # ----------------------------------------------

#     print("\nDataset overview:")

#     print(
#         "Original initial records:",
#         len(initial_data),
#     )

#     # print(
#     #     "Synthetic initial records:",
#     #     len(synthetic_initial),
#     # )

#     print(
#         "Original updated records:",
#         len(updated_data),
#     )

#     # print(
#     #     "Synthetic updated records:",
#     #     len(synthetic_updated),
#     # )

#     # ----------------------------------------------
#     # Stage 1: Initial prediction
#     # ----------------------------------------------

#     initial_result, initial_dataset_info = (
#         train_and_evaluate_stage(
#             data=initial_data,
#             stage_name="initial",
#             synthetic_data=synthetic_initial,
#         )
#     )

#     # ----------------------------------------------
#     # Stage 2: Updated prediction
#     # ----------------------------------------------

#     updated_result, updated_dataset_info = (
#         train_and_evaluate_stage(
#             data=updated_data,
#             stage_name="updated",
#             synthetic_data=synthetic_updated,
#         )
#     )

#     # ----------------------------------------------
#     # Prepare final metrics
#     # ----------------------------------------------

#     metrics = {

#         "evaluation": (
#             "Original records are split per user chronologically. "
#             # "The train-only synthetic dataset is added exclusively "
#             "to training. Validation and test sets contain original "
#             "records only. Updated-stage records are assigned "
#             "according to the chronological position of their "
#             "next-cycle target."
#         ),

#         "dataset": {

#             "initial": initial_dataset_info,

#             "updated": updated_dataset_info,
#         },

#         "initial_prediction": initial_result["metrics"],

#         "updated_prediction": updated_result["metrics"],

#         "notes": [

#             "Initial prediction uses valid cycle records as targets.",

#             "Initial prediction excludes current_cycle_length.",

#             "Updated prediction uses the following recorded cycle as its target.",

#             "Updated prediction includes current_cycle_length.",

#             "Initial and updated stages use separate chronological splits.",

#             "Updated-stage samples are assigned by next-cycle target position.",

#             # "Synthetic records are used only in model training.",

#             "Validation and test records contain original records only.",

#             # "Synthetic records are not real observations.",

#             "Preprocessing pipelines are fitted using training data.",

#             "Model selection uses validation MAE only.",

#             "Test data is used only for final performance evaluation.",

#             "Age-group results do not select models using test performance.",

#             "R2 is reported without alteration and may be negative.",

#             "MAE, RMSE and R2 are regression metrics, not accuracy percentages.",

#             "Evaluation measures performance for users with historical records.",

#             # "Synthetic training source: menstrual_cycle_synthetic_train_only.csv.",

#             "Results are exploratory and are not clinical validation.",
#         ],
#     }

#     # ----------------------------------------------
#     # Save model bundle
#     # ----------------------------------------------

#     bundle = {

#         "models": {

#             "initial": initial_result["models"],

#             "updated": updated_result["models"],
#         },

#         "selected_models": {

#             "initial": initial_result["selected_model"],

#             "updated": updated_result["selected_model"],
#         },

#         "baseline_fallbacks": {

#             "initial": {

#                 "name": initial_result["selected_baseline"],

#                 "value": initial_result["baseline_value"],
#             },

#             "updated": {

#                 "name": updated_result["selected_baseline"],

#                 "value": updated_result["baseline_value"],
#             },
#         },

#         "selection_reasons": {

#             "initial": initial_result["selection_reason"],

#             "updated": updated_result["selection_reason"],
#         },

#         "feature_columns": {

#             "initial": INITIAL_FEATURE_COLUMNS,

#             "updated": UPDATED_FEATURE_COLUMNS,
#         },

#         "min_cycle_length": MIN_CYCLE_LENGTH,

#         "max_cycle_length": MAX_CYCLE_LENGTH,

#         "metrics": metrics,
#     }

#     # ----------------------------------------------
#     # Save model and metrics
#     # ----------------------------------------------

#     joblib.dump(
#         bundle,
#         MODEL_PATH,
#     )

#     METRICS_PATH.write_text(
#         json.dumps(
#             metrics,
#             indent=2,
#         ),
#         encoding="utf-8",
#     )

#     print("\nTraining completed successfully.")

#     print("\nFinal metrics:")

#     print(
#         json.dumps(
#             metrics,
#             indent=2,
#         )
#     )

#     print("\nSaved model:")
#     print(MODEL_PATH)

#     print("\nSaved metrics:")
#     print(METRICS_PATH)


"""
Train and evaluate the two-stage menstrual cycle prediction models.

Run from the ml-service directory:
    python training/train_cycle_model.py

Original records are split chronologically per user. Synthetic records from
menstrual_cycle_synthetic_train_only.csv are added to training only.
Validation and test sets always contain original records only.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from sklearn.compose import ColumnTransformer
from sklearn.ensemble import ExtraTreesRegressor, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    median_absolute_error,
    r2_score,
)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler


# ---------------------------------------------------------------------
# 1. Paths and preprocessing imports
# ---------------------------------------------------------------------

SERVICE_DIR = Path(__file__).resolve().parents[1]

if str(SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(SERVICE_DIR))

from utils.preprocessing import (  # noqa: E402
    INITIAL_FEATURE_COLUMNS,
    UPDATED_FEATURE_COLUMNS,
    NUMERIC_FEATURES,
    CATEGORICAL_FEATURES,
    load_datasets,
    normalize_dataset_columns,
    prepare_training_frame,
)

MODEL_DIR = SERVICE_DIR / "models"
MODEL_PATH = MODEL_DIR / "cycle_model.joblib"
METRICS_PATH = MODEL_DIR / "cycle_model_metrics.json"
SYNTHETIC_DATA_PATH = (
    SERVICE_DIR / "data" / "menstrual_cycle_synthetic_train_only.csv"
)

MIN_CYCLE_LENGTH = 18
MAX_CYCLE_LENGTH = 60

STAGES = {
    "initial": {
        "features": INITIAL_FEATURE_COLUMNS,
        "target": "cycle_length",
    },
    "updated": {
        "features": UPDATED_FEATURE_COLUMNS,
        "target": "target_next_cycle_length",
    },
}

AGE_GROUPS = ["18-24", "25-34", "35-45"]


# ---------------------------------------------------------------------
# 2. Metrics
# ---------------------------------------------------------------------

def regression_metrics(actual, predicted):
    actual = np.asarray(actual, dtype=float)
    predicted = np.asarray(predicted, dtype=float)

    return {
        "mae_days": round(float(mean_absolute_error(actual, predicted)), 3),
        "rmse_days": round(
            float(np.sqrt(mean_squared_error(actual, predicted))), 3
        ),
        "median_absolute_error_days": round(
            float(median_absolute_error(actual, predicted)), 3
        ),
        "r2": round(float(r2_score(actual, predicted)), 4)
        if len(actual) > 1 else None,
    }


# ---------------------------------------------------------------------
# 3. Chronological split of ORIGINAL records only
# ---------------------------------------------------------------------

def chronological_user_split(data, stage_name):
    """
    Split each original user's records by chronological target position.

    Initial stage predicts the cycle represented by the row.
    Updated stage predicts the following cycle, so its target position is
    one cycle later than the feature-row position.
    """
    if stage_name not in STAGES:
        raise ValueError("stage_name must be 'initial' or 'updated'.")

    ordered = data.sort_values(
        ["user_id", "cycle_start_date"]
    )

    train_indices = []
    validation_indices = []
    test_indices = []

    for _, group in ordered.groupby("user_id", sort=False):
        indices = list(group.index)
        usable_rows = len(indices)

        # Updated data omits the final cycle because it has no next-cycle
        # target. Add one back to recover the user's original cycle count.
        total_cycles = usable_rows + (1 if stage_name == "updated" else 0)

        if total_cycles < 5:
            continue

        train_end = int(total_cycles * 0.60)
        validation_end = train_end + int(total_cycles * 0.20)

        for row_position, index in enumerate(indices):
            target_position = (
                row_position if stage_name == "initial"
                else row_position + 1
            )

            if target_position < train_end:
                train_indices.append(index)
            elif target_position < validation_end:
                validation_indices.append(index)
            else:
                test_indices.append(index)

    if not train_indices or not validation_indices or not test_indices:
        raise ValueError(
            f"Not enough original records for {stage_name} split. "
            f"Train={len(train_indices)}, "
            f"Validation={len(validation_indices)}, "
            f"Test={len(test_indices)}"
        )

    return train_indices, validation_indices, test_indices


# ---------------------------------------------------------------------
# 4. Model preprocessing and candidate models
# ---------------------------------------------------------------------

def make_pipeline(model, feature_columns):
    numeric = [c for c in NUMERIC_FEATURES if c in feature_columns]
    categorical = [c for c in CATEGORICAL_FEATURES if c in feature_columns]

    transformers = []

    if numeric:
        numeric_pipeline = Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ])
        transformers.append(("numeric", numeric_pipeline, numeric))

    if categorical:
        categorical_pipeline = Pipeline([
            (
                "imputer",
                SimpleImputer(
                    strategy="most_frequent",
                    keep_empty_features=True,
                ),
            ),
            (
                "one_hot",
                OneHotEncoder(
                    handle_unknown="ignore",
                    sparse_output=False,
                ),
            ),
        ])
        transformers.append(("categorical", categorical_pipeline, categorical))

    preprocessor = ColumnTransformer(
        transformers=transformers,
        remainder="drop",
    )

    return Pipeline([
        ("preprocessor", preprocessor),
        ("model", model),
    ])


def create_models(feature_columns):
    models = {
        "random_forest": make_pipeline(
            RandomForestRegressor(
                n_estimators=350,
                min_samples_leaf=3,
                max_features=0.8,
                random_state=42,
                n_jobs=-1,
            ),
            feature_columns,
        ),
        "extra_trees": make_pipeline(
            ExtraTreesRegressor(
                n_estimators=350,
                min_samples_leaf=3,
                max_features=0.8,
                random_state=42,
                n_jobs=-1,
            ),
            feature_columns,
        ),
    }

    try:
        from xgboost import XGBRegressor

        models["xgboost"] = make_pipeline(
            XGBRegressor(
                n_estimators=250,
                max_depth=3,
                learning_rate=0.03,
                subsample=0.85,
                colsample_bytree=0.85,
                objective="reg:squarederror",
                random_state=42,
                n_jobs=2,
            ),
            feature_columns,
        )
    except ImportError:
        print("XGBoost not installed. Skipping XGBoost.")

    return models


# ---------------------------------------------------------------------
# 5. Baseline predictions
# ---------------------------------------------------------------------

def create_baseline_predictions(target_values, reference_data, stage_name):
    training_mean = float(target_values.mean())
    training_median = float(target_values.median())

    predictions = {
        "training_mean": np.full(len(reference_data), training_mean),
        "training_median": np.full(len(reference_data), training_median),
    }

    if stage_name == "initial":
        predictions["personalized_history_mean"] = (
            reference_data["rolling_cycle_mean"]
            .fillna(training_median)
            .to_numpy(dtype=float)
        )
    else:
        predictions["previous_observed_cycle"] = (
            reference_data["current_cycle_length"]
            .fillna(training_median)
            .to_numpy(dtype=float)
        )
        predictions["personalized_history_mean"] = (
            reference_data["baseline_rolling_mean"]
            .fillna(training_median)
            .to_numpy(dtype=float)
        )

    return {
        name: np.clip(values, MIN_CYCLE_LENGTH, MAX_CYCLE_LENGTH)
        for name, values in predictions.items()
    }


# ---------------------------------------------------------------------
# 6. Dataset cleaning
# ---------------------------------------------------------------------

def clean_stage_data(data, target_column, stage_name):
    if data is None or data.empty:
        return pd.DataFrame()

    required = [
        target_column,
        "user_id",
        "cycle_start_date",
        "age_group",
    ]
    missing = [column for column in required if column not in data.columns]
    if missing:
        raise ValueError(
            f"{stage_name} dataset is missing required columns: {missing}"
        )

    cleaned = data.copy()
    cleaned[target_column] = pd.to_numeric(
        cleaned[target_column], errors="coerce"
    )
    cleaned = cleaned.dropna(subset=[target_column])
    cleaned = cleaned[
        cleaned[target_column].between(
            MIN_CYCLE_LENGTH, MAX_CYCLE_LENGTH
        )
    ].copy()

    cleaned["cycle_start_date"] = pd.to_datetime(
        cleaned["cycle_start_date"], errors="coerce"
    )
    cleaned = cleaned.dropna(
        subset=["user_id", "cycle_start_date"]
    )

    return cleaned


def load_synthetic_datasets():
    """
    Read the standalone train-only synthetic CSV and build the same
    engineered features/targets used for the original dataset.
    """
    if not SYNTHETIC_DATA_PATH.exists():
        raise FileNotFoundError(
            "Train-only synthetic dataset was not found:\n"
            f"{SYNTHETIC_DATA_PATH}\n"
            "Generate it before running model training."
        )

    print("\nLoading train-only synthetic records:")
    print(SYNTHETIC_DATA_PATH)

    synthetic_raw = pd.read_csv(SYNTHETIC_DATA_PATH)
    synthetic_raw = normalize_dataset_columns(synthetic_raw)

    # Force the source marker. Never treat these records as original.
    synthetic_raw["record_type"] = "Synthetic"

    synthetic_prepared = prepare_training_frame(synthetic_raw)

    synthetic_initial = clean_stage_data(
        synthetic_prepared, "cycle_length", "synthetic initial"
    )
    synthetic_updated = clean_stage_data(
        synthetic_prepared, "target_next_cycle_length", "synthetic updated"
    )

    return synthetic_initial, synthetic_updated


# ---------------------------------------------------------------------
# 7. Train and evaluate one stage
# ---------------------------------------------------------------------

def train_stage(
    data,
    train_indices,
    validation_indices,
    test_indices,
    feature_columns,
    target_column,
    stage_name,
    synthetic_data=None,
):
    print("\n" + "=" * 55)
    print(f"TRAINING STAGE: {stage_name.upper()}")
    print("=" * 55)

    original_train = data.loc[train_indices].copy()
    validation = data.loc[validation_indices].copy()
    test = data.loc[test_indices].copy()

    if synthetic_data is None:
        synthetic_train = data.iloc[0:0].copy()
    else:
        synthetic_train = synthetic_data.copy()

    # Synthetic records are appended to training only.
    train = pd.concat(
        [original_train, synthetic_train],
        ignore_index=True,
    )

    print("Original training records:", len(original_train))
    print("Synthetic training records:", len(synthetic_train))
    print("Combined training records:", len(train))
    print("Validation records (original only):", len(validation))
    print("Test records (original only):", len(test))

    x_train = train[feature_columns]
    y_train = train[target_column].astype(float)

    x_validation = validation[feature_columns]
    y_validation = validation[target_column].astype(float)

    x_test = test[feature_columns]
    y_test = test[target_column].astype(float)

    # Fit candidate models using training data only.
    candidate_models = create_models(feature_columns)
    validation_predictions = {}

    for name, model in candidate_models.items():
        print(f"Fitting {name}...")
        model.fit(x_train, y_train)
        validation_predictions[name] = np.clip(
            model.predict(x_validation),
            MIN_CYCLE_LENGTH,
            MAX_CYCLE_LENGTH,
        )

    # Compare models with simple baselines on original validation data.
    validation_baselines = create_baseline_predictions(
        y_train, validation, stage_name
    )
    validation_all = {
        **validation_baselines,
        **validation_predictions,
    }
    validation_comparison = {
        name: regression_metrics(y_validation, values)
        for name, values in validation_all.items()
    }

    best_baseline_name = min(
        validation_baselines,
        key=lambda name: validation_comparison[name]["mae_days"],
    )
    best_model_name = min(
        validation_predictions,
        key=lambda name: validation_comparison[name]["mae_days"],
    )

    best_baseline_mae = validation_comparison[best_baseline_name]["mae_days"]
    best_model_mae = validation_comparison[best_model_name]["mae_days"]

    if best_model_mae < best_baseline_mae:
        selected_model_name = best_model_name
        selection_reason = (
            "Selected because validation MAE was lower than the best baseline."
        )
    else:
        selected_model_name = None
        selection_reason = (
            "No ML model improved on the best baseline using validation MAE."
        )

    print("\nSelected baseline:", best_baseline_name)
    print("Selected model:", selected_model_name)
    print("Selection reason:", selection_reason)

    # Refit candidate models using original train + original validation
    # + synthetic training records. Test data is never included.
    # Row order does not affect model fitting. Avoid sorting here because
    # original and synthetic user IDs may use different data types.
    final_training = pd.concat(
        [train, validation],
        ignore_index=True,
    )

    x_final_train = final_training[feature_columns]
    y_final_train = final_training[target_column].astype(float)

    final_models = create_models(feature_columns)
    for name, model in final_models.items():
        print(f"Refitting {name} on training + validation...")
        model.fit(x_final_train, y_final_train)

    test_predictions = {
        name: np.clip(
            model.predict(x_test),
            MIN_CYCLE_LENGTH,
            MAX_CYCLE_LENGTH,
        )
        for name, model in final_models.items()
    }

    test_baselines = create_baseline_predictions(
        y_final_train, test, stage_name
    )
    test_all = {**test_baselines, **test_predictions}
    test_comparison = {
        name: regression_metrics(y_test, values)
        for name, values in test_all.items()
    }

    # Report test metrics by age group. These results do not select models.
    age_group_results = {}
    for group in AGE_GROUPS:
        mask = test["age_group"].astype(str).eq(group)
        if not mask.any():
            age_group_results[group] = {"status": "No test records"}
            continue

        positions = np.flatnonzero(mask.to_numpy())
        group_result = {
            "test_records": int(mask.sum()),
            "unique_test_users": int(test.loc[mask, "user_id"].nunique()),
            "selected_baseline": {
                "name": best_baseline_name,
                "metrics": regression_metrics(
                    y_test.iloc[positions],
                    test_baselines[best_baseline_name][positions],
                ),
            },
        }

        if selected_model_name is not None:
            group_result["selected_model"] = {
                "name": selected_model_name,
                "metrics": regression_metrics(
                    y_test.iloc[positions],
                    test_predictions[selected_model_name][positions],
                ),
            }

        age_group_results[group] = group_result

    fallback_value = (
        float(y_final_train.mean())
        if best_baseline_name == "training_mean"
        else float(y_final_train.median())
    )

    metrics = {
        "stage": stage_name,
        "target": target_column,
        "training_records": int(len(train)),
        "original_training_records": int(len(original_train)),
        "synthetic_training_records": int(len(synthetic_train)),
        "validation_records": int(len(validation)),
        "final_training_records": int(len(final_training)),
        "test_records": int(len(test)),
        "unique_test_users": int(test["user_id"].nunique()),
        "validation_comparison": validation_comparison,
        "test_comparison": test_comparison,
        "age_groups": age_group_results,
    }

    return {
        "models": final_models,
        "selected_model": selected_model_name,
        "selection_reason": selection_reason,
        "selected_baseline": best_baseline_name,
        "baseline_value": fallback_value,
        "metrics": metrics,
    }


# ---------------------------------------------------------------------
# 8. Prepare and train a stage
# ---------------------------------------------------------------------

def train_and_evaluate_stage(data, stage_name, synthetic_data=None):
    config = STAGES[stage_name]
    feature_columns = config["features"]
    target_column = config["target"]

    if data.empty:
        raise ValueError(f"No original records available for {stage_name}.")

    required = feature_columns + [
        target_column,
        "user_id",
        "cycle_start_date",
        "age_group",
    ]
    missing = [column for column in required if column not in data.columns]
    if missing:
        raise ValueError(
            f"Original {stage_name} dataset is missing columns: {missing}"
        )

    original_stage = clean_stage_data(data, target_column, stage_name)
    synthetic_stage = clean_stage_data(
        synthetic_data, target_column, f"synthetic {stage_name}"
    )

    missing_synthetic_features = [
        column for column in feature_columns
        if column not in synthetic_stage.columns
    ] if not synthetic_stage.empty else []
    if missing_synthetic_features:
        raise ValueError(
            f"Synthetic {stage_name} dataset is missing feature columns: "
            f"{missing_synthetic_features}"
        )

    if original_stage.empty:
        raise ValueError(
            f"No usable original records remain for {stage_name}."
        )

    train_indices, validation_indices, test_indices = (
        chronological_user_split(original_stage, stage_name)
    )

    print(f"\n{stage_name.upper()} DATASET SPLIT")
    print("Original usable rows:", len(original_stage))
    print("Original unique users:", original_stage["user_id"].nunique())
    print("Synthetic usable rows:", len(synthetic_stage))
    print("Original training rows:", len(train_indices))
    print("Original validation rows:", len(validation_indices))
    print("Original test rows:", len(test_indices))

    result = train_stage(
        data=original_stage,
        train_indices=train_indices,
        validation_indices=validation_indices,
        test_indices=test_indices,
        feature_columns=feature_columns,
        target_column=target_column,
        stage_name=stage_name,
        synthetic_data=synthetic_stage,
    )

    dataset_info = {
        "original_usable_rows": int(len(original_stage)),
        "synthetic_usable_rows": int(len(synthetic_stage)),
        "original_unique_users": int(original_stage["user_id"].nunique()),
        "original_training_rows": int(len(train_indices)),
        "original_validation_rows": int(len(validation_indices)),
        "original_test_rows": int(len(test_indices)),
    }

    return result, dataset_info


# ---------------------------------------------------------------------
# 9. Main
# ---------------------------------------------------------------------

def main():
    MODEL_DIR.mkdir(parents=True, exist_ok=True)

    print("=" * 65)
    print("MENSTRUAL CYCLE MODEL TRAINING")
    print("Original data: train / validation / test")
    print("Synthetic data: training only")
    print("=" * 65)

    print("\nLoading original dataset...")
    initial_data, updated_data = load_datasets("original")

    synthetic_initial, synthetic_updated = load_synthetic_datasets()

    print("\nDATASET OVERVIEW")
    print("Original initial records:", len(initial_data))
    print("Original updated records:", len(updated_data))
    print("Synthetic initial records:", len(synthetic_initial))
    print("Synthetic updated records:", len(synthetic_updated))
    print("Original participants:", initial_data["user_id"].nunique())
    print(
        "Synthetic participants:",
        synthetic_initial["user_id"].nunique()
        if not synthetic_initial.empty else 0,
    )

    initial_result, initial_dataset_info = train_and_evaluate_stage(
        data=initial_data,
        stage_name="initial",
        synthetic_data=synthetic_initial,
    )

    updated_result, updated_dataset_info = train_and_evaluate_stage(
        data=updated_data,
        stage_name="updated",
        synthetic_data=synthetic_updated,
    )

    metrics = {
        "evaluation": (
            "Original records are split chronologically per user. "
            "Synthetic records are included in training only. "
            "Validation and test sets contain original records only. "
            "Synthetic records are generated data, not independent real "
            "participants. Updated-stage split assignment follows the "
            "position of the next-cycle target."
        ),
        "dataset": {
            "mode": "original_plus_train_only_synthetic",
            "synthetic_source": SYNTHETIC_DATA_PATH.name,
            "initial": initial_dataset_info,
            "updated": updated_dataset_info,
        },
        "initial_prediction": initial_result["metrics"],
        "updated_prediction": updated_result["metrics"],
        "notes": [
            "Initial prediction target is cycle_length.",
            "Initial prediction excludes current_cycle_length.",
            "Updated prediction target is target_next_cycle_length.",
            "Updated prediction includes current_cycle_length.",
            "Synthetic records are added only to training.",
            "Validation and test records are original observations only.",
            "Model selection uses validation MAE, not test performance.",
            "Test data is used only for final evaluation.",
            "Age-group results are descriptive and do not select models.",
            "R2 is reported without alteration and may be negative.",
            "MAE, RMSE and R2 are regression metrics, not accuracy percentages.",
            "Results are exploratory and are not clinical validation.",
        ],
    }

    bundle = {
        "models": {
            "initial": initial_result["models"],
            "updated": updated_result["models"],
        },
        "selected_models": {
            "initial": initial_result["selected_model"],
            "updated": updated_result["selected_model"],
        },
        "baseline_fallbacks": {
            "initial": {
                "name": initial_result["selected_baseline"],
                "value": initial_result["baseline_value"],
            },
            "updated": {
                "name": updated_result["selected_baseline"],
                "value": updated_result["baseline_value"],
            },
        },
        "selection_reasons": {
            "initial": initial_result["selection_reason"],
            "updated": updated_result["selection_reason"],
        },
        "feature_columns": {
            "initial": INITIAL_FEATURE_COLUMNS,
            "updated": UPDATED_FEATURE_COLUMNS,
        },
        "min_cycle_length": MIN_CYCLE_LENGTH,
        "max_cycle_length": MAX_CYCLE_LENGTH,
        "metrics": metrics,
    }

    joblib.dump(bundle, MODEL_PATH)
    METRICS_PATH.write_text(
        json.dumps(metrics, indent=2),
        encoding="utf-8",
    )

    print("\nTraining completed successfully.")
    print("\nFinal metrics:")
    print(json.dumps(metrics, indent=2))
    print("\nSaved model:", MODEL_PATH)
    print("Saved metrics:", METRICS_PATH)


if __name__ == "__main__":
    main()

