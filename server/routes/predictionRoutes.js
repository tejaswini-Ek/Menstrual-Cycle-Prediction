import express from "express";
import protect from "../middleware/authMiddleware.js";
import { predictionLimiter } from "../middleware/security.js";
import { validateObjectIdParam } from "../middleware/validateObjectId.js";

import {
    createPrediction
} from "../controllers/predictionController.js";

import {
    getAccuracySummary,
    listPredictions,
    recordActualPeriod
} from "../controllers/predictionFeedbackController.js";

const router = express.Router();

router.param("id", validateObjectIdParam);

router.post("/", protect, predictionLimiter, createPrediction);
router.get("/", protect, listPredictions);

// Must stay above "/:id/..." routes so "accuracy" is not read as an id.
router.get("/accuracy", protect, getAccuracySummary);

router.patch("/:id/actual", protect, recordActualPeriod);

export default router;