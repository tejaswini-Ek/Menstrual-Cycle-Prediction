import CycleHistory from "../models/CycleHistory.js";
import DailyLog from "../models/DailyLog.js";
import Prediction from "../models/Prediction.js";
import { calculateCyclePhase } from "./CycleController.js";
import {
    AGE_GUIDANCE,
    UNKNOWN_AGE_GUIDANCE,
    buildRecommendations,
    getAgeGroup
} from "../utils/recommendationRules.js";

const DAY_IN_MS = 24 * 60 * 60 * 1000;
const LOG_WINDOW_DAYS = 14;

// Same limits CycleController uses for the phase estimate.
const MIN_CYCLE_LENGTH = 18;
const MAX_CYCLE_LENGTH = 60;
const MIN_BLEEDING_DAYS = 1;
const MAX_BLEEDING_DAYS = 15;

const mean = (values) =>
    values.length
        ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10
        : null;

const numbers = (logs, pick) =>
    logs.map(pick).filter((v) => typeof v === "number" && Number.isFinite(v));

async function getPhase(userId) {
    const cycles = await CycleHistory.find({ user: userId })
        .sort({ cycleStart: -1 })
        .lean();

    if (!cycles.length) return null;

    const historicalCycleLengths = cycles
        .slice(1)
        .map((c) => c.cycleLength)
        .filter((v) => Number.isFinite(v) && v >= MIN_CYCLE_LENGTH && v <= MAX_CYCLE_LENGTH);

    const historicalBleedingDays = cycles
        .map((c) => c.bleedingDays)
        .filter((v) => Number.isFinite(v) && v >= MIN_BLEEDING_DAYS && v <= MAX_BLEEDING_DAYS);

    return calculateCyclePhase({
        latestCycleStart: cycles[0].cycleStart,
        historicalCycleLengths,
        historicalBleedingDays,
        today: new Date()
    });
}

// GET /api/recommendations
export const getRecommendations = async (req, res) => {
    try {
        const userId = req.user.id;
        const since = new Date(Date.now() - LOG_WINDOW_DAYS * DAY_IN_MS);

        const [phase, recentLogs, latestPrediction] = await Promise.all([
            getPhase(userId),
            DailyLog.find({ user: userId, date: { $gte: since } }).lean(),
            Prediction.findOne({
                user: userId,
                "anomalyDetection.status": { $exists: true }
            })
                .sort({ createdAt: -1 })
                .select("anomalyDetection.status")
                .lean()
        ]);

        const symptomCounts = {};
        recentLogs.forEach((log) =>
            (log.physicalHealth?.symptoms || []).forEach((s) => {
                symptomCounts[s] = (symptomCounts[s] || 0) + 1;
            })
        );

        const logs = {
            count: recentLogs.length,
            avgSleep: mean(numbers(recentLogs, (l) => l.lifestyle?.sleepHours)),
            avgStress: mean(numbers(recentLogs, (l) => l.mentalHealth?.stressLevel)),
            avgExercise: mean(numbers(recentLogs, (l) => l.lifestyle?.exerciseMinutes)),
            avgPain: mean(numbers(recentLogs, (l) => l.physicalHealth?.painLevel)),
            topSymptoms: Object.entries(symptomCounts)
                .map(([name, count]) => ({ name, count }))
                .sort((a, b) => b.count - a.count)
        };

        const ageGroup = getAgeGroup(req.user.age);

        return res.status(200).json({
            success: true,
            ageGroup,
            ageGuidance: ageGroup ? AGE_GUIDANCE[ageGroup] : UNKNOWN_AGE_GUIDANCE,
            basedOn: {
                recentLogs: logs.count,
                logWindowDays: LOG_WINDOW_DAYS,
                hasCycleHistory: Boolean(phase),
                hasPatternCheck: Boolean(latestPrediction)
            },
            recommendations: buildRecommendations({
                phase,
                logs,
                pattern: latestPrediction?.anomalyDetection || null
            }),
            disclaimer:
                "These are general wellness suggestions based on the " +
                "information you recorded. They are not medical advice or " +
                "a diagnosis. If you are worried about your health, please " +
                "speak to a doctor."
        });
    } catch (error) {
        console.error("Recommendations Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to build your recommendations."
        });
    }
};