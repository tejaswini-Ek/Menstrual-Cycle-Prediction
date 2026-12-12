CycleCare ML improvement patch

Copy these four files into the same relative paths in your existing project:
- ml-service/utils/preprocessing.py
- ml-service/features.py
- ml-service/training/train_cycle_model.py
- ml-service/predict_from_node.py

Back up the originals first.

From the ml-service directory:
  python -m pip install -r requirements.txt
  python training/train_cycle_model.py

Then test the Node-compatible prediction entry point:
  python predict_from_node.py

For the prediction test, send JSON through stdin as the Node controller does.
The frontend currently does not send previousCycleLengths, so personalized
prediction will only use the current cycle until the backend retrieves and
passes that user's saved cycle history.

The evaluation is a per-user chronological holdout: each user's latest
supervised row is held out. This measures future prediction for known users,
not generalization to entirely unseen users.

Do not interpret a negative R2 as success. The model metrics are written to
ml-service/models/cycle_model_metrics.json.
