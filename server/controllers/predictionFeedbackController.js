import mongoose from "mongoose";

import Prediction from "../models/Prediction.js";
import {
    SMALL_SAMPLE_LIMIT,
    computeFeedback,
    describeError,
    parseDateOnly,
    summarizeFeedback,
    validateActualDate
} from "../utils/predictionFeedback.js";

const DEFAULT_LIST_LIMIT = 20;
const MAX_LIST_LIMIT = 100;

// GET /api/predictions
// The logged-in user's own predictions, newest first.
export const listPredictions = async (req, res) => {
    try {
        const requested = Number.parseInt(req.query.limit, 10);
        const limit = Number.isInteger(requested) && requested > 0
            ? Math.min(requested, MAX_LIST_LIMIT)
            : DEFAULT_LIST_LIMIT;

        const predictions = await Prediction.find({ user: req.user.id })
            .sort({ createdAt: -1 })
            .limit(limit)
            .lean();

        return res.status(200).json({
            success: true,
            count: predictions.length,
            predictions
        });
    } catch (error) {
        console.error("List Predictions Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to load your predictions."
        });
    }
};

// PATCH /api/predictions/:id/actual
// Body: { "actualPeriodDate": "YYYY-MM-DD" }
// Records when the period really started and stores the error in days.
// Sending it again replaces the earlier value (so a typo can be corrected).
export const recordActualPeriod = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid prediction id."
            });
        }

        const actualDate = parseDateOnly(req.body?.actualPeriodDate);

        if (!actualDate) {
            return res.status(400).json({
                success: false,
                message: "actualPeriodDate must be a real date in YYYY-MM-DD format."
            });
        }

        // The user filter is what stops anyone editing another user's data.
        const prediction = await Prediction.findOne({
            _id: id,
            user: req.user.id
        });

        if (!prediction) {
            return res.status(404).json({
                success: false,
                message: "Prediction not found."
            });
        }

        if (!prediction.predictedNextPeriod) {
            return res.status(400).json({
                success: false,
                message: "This prediction has no predicted date to compare with."
            });
        }

        const problem = validateActualDate(actualDate, prediction.predictedNextPeriod);

        if (problem) {
            return res.status(400).json({
                success: false,
                message: problem
            });
        }

        const { predictionError, withinWindow } = computeFeedback(
            prediction.predictedNextPeriod,
            prediction.predictionRange,
            actualDate
        );

        // "accuracy" is deliberately not set: only the measured error in days
        // and the inside/outside-window result are stored.
        prediction.feedback = {
            actualPeriodDate: actualDate,
            predictionError,
            withinWindow,
            recordedAt: new Date()
        };

        await prediction.save();

        return res.status(200).json({
            success: true,
            message: "Actual period date recorded.",
            summary: describeError(predictionError),
            feedback: prediction.feedback
        });
    } catch (error) {
        console.error("Record Actual Period Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to record the actual period date."
        });
    }
};

// GET /api/predictions/accuracy
// How accurate predictions were for THIS user, from their own recorded
// results only. Nothing is estimated when no results exist.
export const getAccuracySummary = async (req, res) => {
    try {
        const [predictionsMade, withResults] = await Promise.all([
            Prediction.countDocuments({ user: req.user.id }),
            Prediction.find({
                user: req.user.id,
                "feedback.actualPeriodDate": { $exists: true, $ne: null }
            })
                .select("feedback")
                .lean()
        ]);

        const accuracy = summarizeFeedback(
            withResults.map((item) => item.feedback)
        );

        if (!accuracy) {
            return res.status(200).json({
                success: true,
                predictionsMade,
                accuracy: null,
                message:
                    "No actual period dates have been recorded yet. Record " +
                    "when your period starts to see how accurate the " +
                    "predictions were for you."
            });
        }

        return res.status(200).json({
            success: true,
            predictionsMade,
            accuracy,
            note:
                accuracy.recordedResults < SMALL_SAMPLE_LIMIT
                    ? `Based on only ${accuracy.recordedResults} recorded ` +
                      "result(s); treat this as a rough indication."
                    : null,
            disclaimer:
                "Calculated only from your own recorded dates. It describes " +
                "past predictions and is not a medical measure."
        });
    } catch (error) {
        console.error("Accuracy Summary Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to calculate your accuracy summary."
        });
    }
};
