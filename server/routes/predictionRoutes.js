
import express from "express";
import protect from "../middleware/authMiddleware.js";

import {
    createPrediction
} from "../controllers/predictionController.js";

const router = express.Router();

router.post("/", protect, createPrediction);

export default router;
