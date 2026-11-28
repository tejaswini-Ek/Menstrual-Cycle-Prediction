"""Training, persistence, and inference for Random Forest, XGBoost, and Isolation Forest."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import (
    IsolationForest,
    RandomForestRegressor,
)
from sklearn.impute import SimpleImputer
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

from config import (
    CATEGORICAL_FEATURES,
    FEATURE_COLUMNS,
    MAX_CYCLE_LENGTH,
    MIN_CYCLE_LENGTH,
)
from data_loader import (
    dataset_summary,
    find_default_dataset,
    read_dataset,
)
from features import (
    features_from_dataset,
    features_from_user,
)
from learning import feedback_training_rows
from schemas import UserInput


MODEL_FILE = "cycle_prediction_models.joblib"
METRICS_FILE = "training_metrics.json"


def make_preprocessor() -> ColumnTransformer:
    """Create the preprocessing pipeline for numeric and categorical fields."""

    numeric_pipeline = Pipeline(
        [
            (
                "imputer",
                SimpleImputer(
                    strategy="median",
                ),
            ),
        ]
    )

    categorical_pipeline = Pipeline(
        [
            (
                "imputer",
                SimpleImputer(
                    strategy="most_frequent",
                ),
            ),
            (
                "one_hot",
                OneHotEncoder(
                    handle_unknown="ignore",
                    sparse_output=False,
                ),
            ),
        ]
    )

    numeric_columns = [
        column
        for column in FEATURE_COLUMNS
        if column not in CATEGORICAL_FEATURES
    ]

    return ColumnTransformer(
        [
            (
                "numeric",
                numeric_pipeline,
                numeric_columns,
            ),
            (
                "categorical",
                categorical_pipeline,
                CATEGORICAL_FEATURES,
            ),
        ],
        remainder="drop",
        verbose_feature_names_out=False,
    )


def create_xgboost_model() -> Any:
    """Create the XGBoost regression model."""

    try:
        from xgboost import XGBRegressor

    except ImportError as exc:
        raise RuntimeError(
            "XGBoost is not installed. "
            "Install it with: pip install xgboost"
        ) from exc

    return XGBRegressor(
        n_estimators=250,
        max_depth=4,
        learning_rate=0.04,
        subsample=0.85,
        colsample_bytree=0.85,
        objective="reg:squarederror",
        random_state=42,
        n_jobs=2,
    )


def create_model_pipeline(model: Any) -> Pipeline:
    """Attach preprocessing to a machine-learning model."""

    return Pipeline(
        [
            (
                "preprocessor",
                make_preprocessor(),
            ),
            (
                "model",
                model,
            ),
        ]
    )


def train_models(
    data_path: str | Path | None = None,
    model_dir: str | Path = "ml-service/models",
    feedback_file: str | Path | None = None,
) -> dict[str, Any]:
    """Train Random Forest, XGBoost, and Isolation Forest models."""

    source = (
        Path(data_path)
        if data_path
        else find_default_dataset()
    )

    output_dir = Path(model_dir)
    output_dir.mkdir(
        parents=True,
        exist_ok=True,
    )

    data = read_dataset(source)

    feedback_path = (
        Path(feedback_file)
        if feedback_file
        else output_dir / "accuracy_history.json"
    )

    feedback_rows = feedback_training_rows(
        feedback_path
    )

    if feedback_rows:
        data = pd.concat(
            [
                data,
                pd.DataFrame(feedback_rows),
            ],
            ignore_index=True,
        )

    if len(data) < 10:
        raise ValueError(
            "At least 10 usable rows are required to train the models."
        )

    x = features_from_dataset(data)

    y = data[
        "target_next_cycle_length"
    ].astype(float)

    x_train, x_test, y_train, y_test = train_test_split(
        x,
        y,
        test_size=0.2,
        random_state=42,
    )

    random_forest = create_model_pipeline(
        RandomForestRegressor(
            n_estimators=350,
            min_samples_leaf=2,
            random_state=42,
            n_jobs=2,
        )
    )

    random_forest.fit(
        x_train,
        y_train,
    )

    rf_predictions = np.clip(
        random_forest.predict(x_test),
        MIN_CYCLE_LENGTH,
        MAX_CYCLE_LENGTH,
    )

    xgboost = create_model_pipeline(
        create_xgboost_model()
    )

    xgboost.fit(
        x_train,
        y_train,
    )

    xgb_predictions = np.clip(
        xgboost.predict(x_test),
        MIN_CYCLE_LENGTH,
        MAX_CYCLE_LENGTH,
    )

    anomaly_detector = create_model_pipeline(
        IsolationForest(
            n_estimators=250,
            contamination="auto",
            random_state=42,
            n_jobs=2,
        )
    )

    anomaly_detector.fit(x)

    ensemble_predictions = (
        rf_predictions + xgb_predictions
    ) / 2

    metrics: dict[str, Any] = {
        "dataset": str(source),
        "summary": dataset_summary(data),
        "feedback_rows_included": len(feedback_rows),
        "models": {
            "random_forest": {
                "mae_days": round(
                    float(
                        mean_absolute_error(
                            y_test,
                            rf_predictions,
                        )
                    ),
                    3,
                ),
                "r2": round(
                    float(
                        r2_score(
                            y_test,
                            rf_predictions,
                        )
                    ),
                    3,
                ),
            },
            "xgboost": {
                "mae_days": round(
                    float(
                        mean_absolute_error(
                            y_test,
                            xgb_predictions,
                        )
                    ),
                    3,
                ),
                "r2": round(
                    float(
                        r2_score(
                            y_test,
                            xgb_predictions,
                        )
                    ),
                    3,
                ),
            },
            "ensemble": {
                "mae_days": round(
                    float(
                        mean_absolute_error(
                            y_test,
                            ensemble_predictions,
                        )
                    ),
                    3,
                ),
                "r2": round(
                    float(
                        r2_score(
                            y_test,
                            ensemble_predictions,
                        )
                    ),
                    3,
                ),
            },
            "isolation_forest": {
                "available": True,
            },
        },
    }

    model_bundle = {
        "random_forest": random_forest,
        "xgboost": xgboost,
        "isolation_forest": anomaly_detector,
        "feature_columns": FEATURE_COLUMNS,
        "metrics": metrics,
    }

    model_file = output_dir / MODEL_FILE
    metrics_file = output_dir / METRICS_FILE

    joblib.dump(
        model_bundle,
        model_file,
    )

    metrics_file.write_text(
        json.dumps(
            metrics,
            indent=2,
        ),
        encoding="utf-8",
    )

    return metrics


@dataclass
class ModelStore:
    """Loads saved models and performs prediction."""

    bundle: dict[str, Any]
    model_dir: Path

    @property
    def metrics(self) -> dict[str, Any]:
        return self.bundle.get(
            "metrics",
            {},
        )

    @classmethod
    def load(
        cls,
        model_dir: str | Path = "ml-service/models",
        data_path: str | Path | None = None,
        feedback_file: str | Path | None = None,
        auto_train: bool = True,
    ) -> "ModelStore":
        """Load saved models or train them automatically."""

        directory = Path(model_dir)
        model_file = directory / MODEL_FILE

        if not model_file.exists():
            if not auto_train:
                raise FileNotFoundError(
                    f"{model_file} does not exist. "
                    "Run the train command first."
                )

            train_models(
                data_path=data_path,
                model_dir=directory,
                feedback_file=feedback_file,
            )

        return cls(
            bundle=joblib.load(model_file),
            model_dir=directory,
        )

    def predict_cycle_length(
        self,
        user: UserInput,
    ) -> dict[str, float | int | str]:
        """Predict the user's next cycle length."""

        features = features_from_user(user)

        rf_prediction = float(
            self.bundle[
                "random_forest"
            ].predict(features)[0]
        )

        xgb_prediction = float(
            self.bundle[
                "xgboost"
            ].predict(features)[0]
        )

        rf_prediction = float(
            np.clip(
                rf_prediction,
                MIN_CYCLE_LENGTH,
                MAX_CYCLE_LENGTH,
            )
        )

        xgb_prediction = float(
            np.clip(
                xgb_prediction,
                MIN_CYCLE_LENGTH,
                MAX_CYCLE_LENGTH,
            )
        )

        ensemble_prediction = (
            rf_prediction + xgb_prediction
        ) / 2

        ensemble_prediction = float(
            np.clip(
                ensemble_prediction,
                MIN_CYCLE_LENGTH,
                MAX_CYCLE_LENGTH,
            )
        )

        return {
            "predicted_next_cycle_length": round(
                ensemble_prediction,
                1,
            ),
            "rounded_cycle_length": int(
                round(ensemble_prediction)
            ),
            "random_forest_prediction": round(
                rf_prediction,
                1,
            ),
            "xgboost_prediction": round(
                xgb_prediction,
                1,
            ),
            "ensemble_method": (
                "mean(Random Forest, XGBoost)"
            ),
        }

    def anomaly_score(
        self,
        user: UserInput,
    ) -> dict[str, float | int | str]:
        """Detect whether a user pattern is unusual."""

        features = features_from_user(user)

        anomaly_model = self.bundle[
            "isolation_forest"
        ]

        prediction = anomaly_model.predict(
            features
        )[0]

        score = float(
            anomaly_model.decision_function(
                features
            )[0]
        )

        return {
            "isolation_forest_label": (
                "normal"
                if int(prediction) == 1
                else "anomaly"
            ),
            "isolation_forest_score": round(
                score,
                4,
            ),
        }