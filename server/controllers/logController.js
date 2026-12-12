
import DailyLog from "../models/DailyLog.js";
import CycleHistory from "../models/CycleHistory.js";

const ALLOWED_SYMPTOMS = [
    "Cramps",
    "Bloating",
    "Headache",
    "Fatigue",
    "Mood Swings",
    "Acne",
    "Backache"
];

const ALLOWED_FLOW = ["None", "Light", "Medium", "Heavy"];

const DAY_IN_MS = 24 * 60 * 60 * 1000;

// --------------------
// Date Helpers
// --------------------

function getDayRange(value) {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return null;
    }

    const start = new Date(date);
    start.setUTCHours(0, 0, 0, 0);

    const end = new Date(start.getTime() + DAY_IN_MS);

    return { start, end };
}

function isValidNumber(value, min, max) {
    return (
        typeof value === "number" &&
        Number.isFinite(value) &&
        value >= min &&
        value <= max
    );
}

// --------------------
// Validate Daily Log
// --------------------

function validateDailyLogInput(body, isCreate = false) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return "Invalid request body.";
    }

    if (isCreate && !body.mentalHealth) {
        return "Mental health information is required.";
    }

    if (body.date !== undefined) {
        const date = new Date(body.date);

        if (Number.isNaN(date.getTime())) {
            return "Date must be valid.";
        }

        if (getDayRange(date).start > getDayRange(new Date()).start) {
            return "Future dates cannot be used for daily logs.";
        }
    }

    if (body.mentalHealth !== undefined) {
        if (
            !body.mentalHealth ||
            typeof body.mentalHealth !== "object" ||
            Array.isArray(body.mentalHealth)
        ) {
            return "mentalHealth must be an object.";
        }

        const { mood, stressLevel } = body.mentalHealth;

        if (
            isCreate && mood === undefined
        ) {
            return "Mood is required.";
        }

        if (
            isCreate && stressLevel === undefined
        ) {
            return "Stress level is required.";
        }

        if (
            mood !== undefined &&
            !isValidNumber(mood, 1, 10)
        ) {
            return "Mood must be a number between 1 and 10.";
        }

        if (
            stressLevel !== undefined &&
            !isValidNumber(stressLevel, 1, 10)
        ) {
            return "Stress level must be a number between 1 and 10.";
        }
    }

    if (body.physicalHealth !== undefined) {
        const physical = body.physicalHealth;

        if (
            !physical ||
            typeof physical !== "object" ||
            Array.isArray(physical)
        ) {
            return "physicalHealth must be an object.";
        }

        if (
            physical.bleeding !== undefined &&
            typeof physical.bleeding !== "boolean"
        ) {
            return "physicalHealth.bleeding must be true or false.";
        }

        if (
            physical.painLevel !== undefined &&
            !isValidNumber(physical.painLevel, 0, 10)
        ) {
            return "Pain level must be a number between 0 and 10.";
        }

        if (
            physical.flow !== undefined &&
            !ALLOWED_FLOW.includes(physical.flow)
        ) {
            return `Flow must be one of ${ALLOWED_FLOW.join(", ")}.`;
        }

        if (physical.symptoms !== undefined) {
            if (!Array.isArray(physical.symptoms)) {
                return "Symptoms must be an array.";
            }

            const invalidSymptoms = physical.symptoms.filter(
                symptom => !ALLOWED_SYMPTOMS.includes(symptom)
            );

            if (invalidSymptoms.length > 0) {
                return `Unknown symptoms: ${invalidSymptoms.join(", ")}.`;
            }
        }
    }

    if (body.lifestyle !== undefined) {
        const lifestyle = body.lifestyle;

        if (
            !lifestyle ||
            typeof lifestyle !== "object" ||
            Array.isArray(lifestyle)
        ) {
            return "lifestyle must be an object.";
        }

        const { sleepHours, waterIntake, exerciseMinutes } = lifestyle;

        if (
            sleepHours !== undefined &&
            !isValidNumber(sleepHours, 0, 24)
        ) {
            return "Sleep hours must be between 0 and 24.";
        }

        if (
            waterIntake !== undefined &&
            (!Number.isFinite(waterIntake) || waterIntake < 0)
        ) {
            return "Water intake must be a non-negative number.";
        }

        if (
            exerciseMinutes !== undefined &&
            (!Number.isFinite(exerciseMinutes) || exerciseMinutes < 0)
        ) {
            return "Exercise minutes must be a non-negative number.";
        }
    }

    if (body.vitals !== undefined) {
        const vitals = body.vitals;

        if (
            !vitals ||
            typeof vitals !== "object" ||
            Array.isArray(vitals)
        ) {
            return "vitals must be an object.";
        }

        for (const field of ["weight", "bodyTemperature"]) {
            if (
                vitals[field] !== undefined &&
                (!Number.isFinite(vitals[field]) || vitals[field] <= 0)
            ) {
                return `${field} must be a positive number.`;
            }
        }
    }

    if (
        body.notes !== undefined &&
        typeof body.notes !== "string"
    ) {
        return "Notes must be text.";
    }

    return null;
}

// --------------------
// Find Existing Daily Log
// --------------------

async function findDailyLogForDate(userId, date, excludeId = null) {
    const range = getDayRange(date);

    const query = {
        user: userId,
        date: {
            $gte: range.start,
            $lt: range.end
        }
    };

    if (excludeId) {
        query._id = { $ne: excludeId };
    }

    return DailyLog.findOne(query);
}

// --------------------
// Automatic Cycle Tracking
// --------------------

async function syncCycleWithDailyLog(userId, log) {
    const bleeding = log.physicalHealth?.bleeding;

    if (bleeding === true) {
        const logDay = getDayRange(log.date).start;

        // Check whether a cycle already starts on this date.
        const existingCycle = await CycleHistory.findOne({
            user: userId,
            cycleStart: {
                $gte: logDay,
                $lt: new Date(logDay.getTime() + DAY_IN_MS)
            }
        });

        if (existingCycle) {
            return;
        }

        // Find the currently active cycle.
        const activeCycle = await CycleHistory.findOne({
            user: userId,
            cycleEnd: null
        }).sort({ cycleStart: -1 });

        // Do not create an earlier cycle behind a later recorded cycle.
        if (activeCycle && logDay <= getDayRange(activeCycle.cycleStart).start) {
            return;
        }

        const previousCycle = await CycleHistory.findOne({
            user: userId
        }).sort({ cycleStart: -1 });

        let cycleLength = null;
        let isIrregular = false;

        if (previousCycle) {
            cycleLength = Math.round(
                (
                    logDay - getDayRange(previousCycle.cycleStart).start
                ) / DAY_IN_MS
            );

            isIrregular = cycleLength < 21 || cycleLength > 35;
        }

        await CycleHistory.create({
            user: userId,
            cycleStart: logDay,
            cycleLength,
            isIrregular,
            cyclePhase: "Menstrual"
        });

        return;
    }

    // End a cycle only when bleeding is explicitly recorded as false.
    if (bleeding === false) {
        const logDay = getDayRange(log.date).start;

        const activeCycle = await CycleHistory.findOne({
            user: userId,
            cycleEnd: null
        }).sort({ cycleStart: -1 });

        if (!activeCycle) {
            return;
        }

        const cycleStart = getDayRange(activeCycle.cycleStart).start;

        if (logDay < cycleStart) {
            return;
        }

                // Never overwrite a period length the user already recorded.
        if (activeCycle.bleedingDays != null) {
            return;
        }

        const bleedingDays = Math.floor(
            (logDay - cycleStart) / DAY_IN_MS
        ) + 1;

        // A "no bleeding" log far after the start (more than 15 days) is
        // not the end of that period, so it must not set the period length.
        if (bleedingDays > 15) {
            return;
        }

        activeCycle.cycleEnd = logDay;
        activeCycle.bleedingDays = bleedingDays;

        await activeCycle.save();
    }
}

// --------------------
// Add Daily Log
// --------------------

export const addDailyLog = async (req, res) => {
    try {
        const validationError = validateDailyLogInput(req.body, true);

        if (validationError) {
            return res.status(400).json({
                success: false,
                message: validationError
            });
        }

        const userId = req.user.id;
        const logDate = req.body.date || new Date();

        // Enforce one log per user per calendar day.
        const existingLog = await findDailyLogForDate(
            userId,
            logDate
        );

        if (existingLog) {
            return res.status(409).json({
                success: false,
                message: "You have already submitted a daily log for this date."
            });
        }

        const log = await DailyLog.create({
            user: userId,
            date: logDate,
            mentalHealth: req.body.mentalHealth,
            physicalHealth: req.body.physicalHealth,
            lifestyle: req.body.lifestyle,
            vitals: req.body.vitals,
            notes: req.body.notes
        });

        await syncCycleWithDailyLog(userId, log);

        return res.status(201).json({
            success: true,
            message: "Daily log added successfully.",
            data: log
        });

    } catch (error) {
        console.error("Add Daily Log Error:", error);

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "A daily log already exists for this date."
            });
        }

        return res.status(500).json({
            success: false,
            message: "Unable to add daily log."
        });
    }
};

// --------------------
// Get All Logs
// --------------------

export const getAllLogs = async (req, res) => {
    try {
        const logs = await DailyLog.find({
            user: req.user.id
        }).sort({
            date: -1
        });

        return res.status(200).json({
            success: true,
            count: logs.length,
            data: logs
        });

    } catch (error) {
        console.error("Get All Logs Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to fetch daily logs."
        });
    }
};

// --------------------
// Get Today's Log
// --------------------

export const getTodayLog = async (req, res) => {
    try {
        const today = getDayRange(new Date());

        const log = await DailyLog.findOne({
            user: req.user.id,
            date: {
                $gte: today.start,
                $lt: today.end
            }
        });

        if (!log) {
            return res.status(404).json({
                success: false,
                message: "No daily log found for today."
            });
        }

        return res.status(200).json({
            success: true,
            data: log
        });

    } catch (error) {
        console.error("Get Today Log Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to fetch today's log."
        });
    }
};

// --------------------
// Get Log By Id
// --------------------

export const getLogById = async (req, res) => {
    try {
        const log = await DailyLog.findById(req.params.id);

        if (!log) {
            return res.status(404).json({
                success: false,
                message: "Log not found."
            });
        }

        if (log.user.toString() !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: "You are not authorized to access this log."
            });
        }

        return res.status(200).json({
            success: true,
            data: log
        });

    } catch (error) {
        console.error("Get Log By Id Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to fetch log."
        });
    }
};

// --------------------
// Update Log
// --------------------

export const updateLog = async (req, res) => {
    try {
        const log = await DailyLog.findById(req.params.id);

        if (!log) {
            return res.status(404).json({
                success: false,
                message: "Log not found."
            });
        }

        if (log.user.toString() !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: "You are not authorized to update this log."
            });
        }

        const validationError = validateDailyLogInput(req.body);

        if (validationError) {
            return res.status(400).json({
                success: false,
                message: validationError
            });
        }

        // Only allow approved fields to be updated.
        const allowedFields = [
            "date",
            "mentalHealth",
            "physicalHealth",
            "lifestyle",
            "vitals",
            "notes"
        ];

        const updates = {};

        for (const field of allowedFields) {
            if (req.body[field] !== undefined) {
                updates[field] = req.body[field];
            }
        }

        const updatedDate = updates.date || log.date;

        // Prevent another log on the same date.
        const duplicateLog = await findDailyLogForDate(
            req.user.id,
            updatedDate,
            log._id
        );

        if (duplicateLog) {
            return res.status(409).json({
                success: false,
                message: "Another daily log already exists for this date."
            });
        }

        const previousDate = log.date;
        const previousBleeding = log.physicalHealth?.bleeding;

        Object.assign(log, updates);
        await log.save();

        // Synchronize cycle records when bleeding status or log date changes.
        const newBleeding = log.physicalHealth?.bleeding;

        if (
            previousBleeding !== newBleeding ||
            new Date(previousDate).getTime() !== new Date(log.date).getTime()
        ) {
            // If the old log represented a period start, update its cycle date.
            if (previousBleeding === true) {
                const oldRange = getDayRange(previousDate);

                const oldCycle = await CycleHistory.findOne({
                    user: req.user.id,
                    cycleStart: {
                        $gte: oldRange.start,
                        $lt: oldRange.end
                    }
                });

                if (oldCycle && newBleeding !== true) {
                    await CycleHistory.findByIdAndDelete(oldCycle._id);
                } else if (oldCycle && newBleeding === true) {
                    oldCycle.cycleStart = getDayRange(log.date).start;
                    await oldCycle.save();
                }
            }

            await syncCycleWithDailyLog(req.user.id, log);
        }

        return res.status(200).json({
            success: true,
            message: "Daily log updated successfully.",
            data: log
        });

    } catch (error) {
        console.error("Update Log Error:", error);

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "A daily log already exists for this date."
            });
        }

        return res.status(500).json({
            success: false,
            message: "Unable to update daily log."
        });
    }
};

// --------------------
// Stress Intelligence
// --------------------

const STRESS_CATEGORY_LOW_MAX = 3;
const STRESS_CATEGORY_MODERATE_MAX = 6;

const MIN_LOGS_FOR_TREND = 3;
const TREND_CHANGE_THRESHOLD = 1;
const MAX_TREND_LOGS = 7;

function sleepDeficitScore(sleepHours) {
    if (typeof sleepHours !== "number") return null;
    if (sleepHours >= 7) return 1;
    if (sleepHours >= 5) return 5;
    return 9;
}

function exerciseDeficitScore(exerciseMinutes) {
    if (typeof exerciseMinutes !== "number") return null;
    if (exerciseMinutes >= 30) return 1;
    if (exerciseMinutes >= 10) return 5;
    return 8;
}

function moodDeficitScore(mood) {
    if (typeof mood !== "number") return null;
    return 11 - mood;
}

function stressCategory(score) {
    if (score <= STRESS_CATEGORY_LOW_MAX) return "Low";
    if (score <= STRESS_CATEGORY_MODERATE_MAX) return "Moderate";
    return "High";
}

function computeStressScore(latestLog) {
    const stressLevel = latestLog.mentalHealth?.stressLevel;

    if (typeof stressLevel !== "number") {
        return null;
    }

    const mood = moodDeficitScore(latestLog.mentalHealth?.mood);
    const sleep = sleepDeficitScore(latestLog.lifestyle?.sleepHours);
    const exercise = exerciseDeficitScore(
        latestLog.lifestyle?.exerciseMinutes
    );

    const pain =
        typeof latestLog.physicalHealth?.painLevel === "number"
            ? latestLog.physicalHealth.painLevel
            : 0;

    const weightedSum =
        0.5 * stressLevel +
        0.15 * (mood ?? stressLevel) +
        0.15 * (sleep ?? stressLevel) +
        0.1 * (exercise ?? stressLevel) +
        0.1 * pain;

    return Math.round(
        Math.max(1, Math.min(10, weightedSum))
    );
}

function computeStressTrend(logsAscending) {
    const recentLogs = logsAscending.slice(-MAX_TREND_LOGS);

    if (recentLogs.length < MIN_LOGS_FOR_TREND) {
        return "Insufficient data";
    }

    const midpoint = Math.floor(recentLogs.length / 2);

    const earlierHalf = recentLogs.slice(0, midpoint);
    const recentHalf = recentLogs.slice(midpoint);

    const avg = logs =>
        logs.reduce(
            (sum, log) => sum + log.mentalHealth.stressLevel,
            0
        ) / logs.length;

    const earlierAvg = avg(earlierHalf);
    const recentAvg = avg(recentHalf);

    const difference = recentAvg - earlierAvg;

    if (difference >= TREND_CHANGE_THRESHOLD) return "Increasing";
    if (difference <= -TREND_CHANGE_THRESHOLD) return "Improving";

    return "Stable";
}

function detectFactors(latestLog, isIrregularCycle) {
    const factors = [];

    if (latestLog.mentalHealth?.stressLevel >= 7) {
        factors.push("High reported stress");
    }

    if (
        typeof latestLog.lifestyle?.sleepHours === "number" &&
        latestLog.lifestyle.sleepHours < 6
    ) {
        factors.push("Low sleep duration");
    }

    if (
        typeof latestLog.mentalHealth?.mood === "number" &&
        latestLog.mentalHealth.mood <= 4
    ) {
        factors.push("Low mood");
    }

    if (
        typeof latestLog.lifestyle?.exerciseMinutes === "number" &&
        latestLog.lifestyle.exerciseMinutes < 10
    ) {
        factors.push("Low exercise activity");
    }

    if (latestLog.physicalHealth?.painLevel >= 6) {
        factors.push("Elevated pain level");
    }

    if ((latestLog.physicalHealth?.symptoms?.length || 0) >= 3) {
        factors.push("High symptom burden");
    }

    if (isIrregularCycle) {
        factors.push("Recent cycle irregularity noted");
    }

    return factors;
}

function buildRecommendations(factors, category, trend) {
    const recommendations = [];

    const needsProfessionalNote =
        category === "High" && trend === "Increasing";

    if (factors.includes("Low sleep duration")) {
        recommendations.push("Aim for more consistent, sufficient sleep.");
    }

    if (factors.includes("Low exercise activity")) {
        recommendations.push("Consider light physical activity, such as a short walk.");
    }

    if (factors.includes("Low mood")) {
        recommendations.push("Consider activities that support your mood, and talk to someone you trust if this continues.");
    }

    if (factors.includes("Elevated pain level")) {
        recommendations.push("Monitor your pain levels and consider rest and gentle care.");
    }

    if (factors.includes("High symptom burden")) {
        recommendations.push("Continue tracking your symptoms.");
    }

    if (factors.includes("Recent cycle irregularity noted")) {
        recommendations.push("Keep monitoring your cycle in Cycle History.");
    }

    if (recommendations.length === 0 && !needsProfessionalNote) {
        recommendations.push("No specific concerns detected. Keep up your current habits.");
    }

    const capped = recommendations.slice(
        0,
        needsProfessionalNote ? 3 : 4
    );

    if (needsProfessionalNote) {
        capped.push(
            "If stress remains high for several days, consider speaking with a qualified healthcare professional."
        );
    }

    return capped;
}

export const getStressIntelligence = async (req, res) => {
    try {
        const logs = await DailyLog.find({
            user: req.user.id
        }).sort({
            date: 1
        });

        if (!logs.length) {
            return res.status(404).json({
                success: false,
                message: "No daily log data found."
            });
        }

        const latestLog = logs[logs.length - 1];

        const score = computeStressScore(latestLog);

        if (score === null) {
            return res.status(400).json({
                success: false,
                message: "Latest daily log is missing a stress level value."
            });
        }

        const category = stressCategory(score);
        const trend = computeStressTrend(logs);

        const latestCycle = await CycleHistory.findOne({
            user: req.user.id
        }).sort({
            cycleStart: -1
        });

        const factors = detectFactors(
            latestLog,
            latestCycle?.isIrregular || false
        );

        const recommendations = buildRecommendations(
            factors,
            category,
            trend
        );

        return res.status(200).json({
            success: true,
            stressLevel: score,
            category,
            trend,
            factors,
            recommendations,
            note: "Estimated stress based on recorded data. This is not a medical diagnosis."
        });

    } catch (error) {
        console.error("Stress Intelligence Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to calculate Stress Intelligence."
        });
    }
};

// --------------------
// Delete Log
// --------------------

export const deleteLog = async (req, res) => {
    try {
        const log = await DailyLog.findById(req.params.id);

        if (!log) {
            return res.status(404).json({
                success: false,
                message: "Log not found."
            });
        }

        if (log.user.toString() !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: "You are not authorized to delete this log."
            });
        }

        await DailyLog.findByIdAndDelete(req.params.id);

        return res.status(200).json({
            success: true,
            message: "Daily log deleted successfully."
        });

    } catch (error) {
        console.error("Delete Log Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to delete daily log."
        });
    }
};
