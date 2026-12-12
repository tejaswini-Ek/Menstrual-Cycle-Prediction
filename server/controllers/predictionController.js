import { spawn } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

import User from "../models/User.js";
import CycleHistory from "../models/CycleHistory.js";
import Prediction from "../models/Prediction.js";
import DailyLog from "../models/DailyLog.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const pythonScript = path.resolve(
    __dirname,
    "../../ml-service/predict_from_node.py"
);

const PYTHON_EXECUTABLE =
    process.env.PYTHON_EXECUTABLE ||
    (process.platform === "win32" ? "python" : "python3");
const PYTHON_TIMEOUT =
    (Number(process.env.PYTHON_TIMEOUT_SECONDS) > 0
        ? Number(process.env.PYTHON_TIMEOUT_SECONDS)
        : 30) * 1000;
const MAX_OUTPUT_SIZE = 1024 * 1024;

const DAY_IN_MS = 24 * 60 * 60 * 1000;

const getUtcDayNumber = (value) => {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return null;
    }

    return Date.UTC(
        date.getUTCFullYear(),
        date.getUTCMonth(),
        date.getUTCDate()
    ) / DAY_IN_MS;
};

// Lifestyle inputs for the unusual-cycle check come from the user's own
// daily logs (last 30 days). Diet is not logged anywhere, so it stays a
// default. Anything missing falls back to a default and is reported as such.
const LIFESTYLE_WINDOW_DAYS = 30;
const MIN_LOGS_FOR_LIFESTYLE = 3;

const average = (values) =>
    values.reduce((sum, value) => sum + value, 0) / values.length;

const getLifestyleFromLogs = async (userId) => {
    const since = new Date(Date.now() - LIFESTYLE_WINDOW_DAYS * DAY_IN_MS);

    const logs = await DailyLog.find({
        user: userId,
        date: { $gte: since }
    }).lean();

    const lifestyle = {
        stressLevel: 3,
        sleepHours: 7,
        exerciseFrequency: "Moderate",
        sources: {
            stress: "default",
            sleep: "default",
            exercise: "default",
            diet: "default (not logged)"
        }
    };

    if (logs.length < MIN_LOGS_FOR_LIFESTYLE) {
        return lifestyle;
    }

    const numbers = (picker) =>
        logs.map(picker).filter((v) => typeof v === "number" && Number.isFinite(v));

    // Logs use a 1-10 stress scale; the model uses 1-5.
    const stress = numbers((log) => log.mentalHealth?.stressLevel);
    if (stress.length >= MIN_LOGS_FOR_LIFESTYLE) {
        lifestyle.stressLevel = Math.min(5, Math.max(1, Math.round(average(stress) / 2)));
        lifestyle.sources.stress = `average of ${stress.length} daily logs`;
    }

    const sleep = numbers((log) => log.lifestyle?.sleepHours);
    if (sleep.length >= MIN_LOGS_FOR_LIFESTYLE) {
        lifestyle.sleepHours = Number(average(sleep).toFixed(1));
        lifestyle.sources.sleep = `average of ${sleep.length} daily logs`;
    }

    // Average exercise minutes per day -> Low / Moderate / High, using the
    // same 10 and 30 minute cut-offs as the stress estimate. This mapping is
    // an assumption: the training data recorded exercise frequency, not minutes.
    const exercise = numbers((log) => log.lifestyle?.exerciseMinutes);
    if (exercise.length >= MIN_LOGS_FOR_LIFESTYLE) {
        const minutes = average(exercise);
        lifestyle.exerciseFrequency =
            minutes >= 30 ? "High" : minutes >= 10 ? "Moderate" : "Low";
        lifestyle.sources.exercise = `average of ${exercise.length} daily logs`;
    }

    return lifestyle;
};

const runPythonPrediction = (payload) => {
    return new Promise((resolve, reject) => {
        const python = spawn(PYTHON_EXECUTABLE, [pythonScript], {
            windowsHide: true,
            stdio: ["pipe", "pipe", "pipe"]
        });

        let output = "";
        let errorOutput = "";
        let settled = false;

        const finish = (error, result) => {
            if (settled) return;

            settled = true;
            clearTimeout(timeout);

            if (error) {
                reject(error);
            } else {
                resolve(result);
            }
        };

        const timeout = setTimeout(() => {
            python.kill();

            finish(
                new Error("Python prediction timed out. Please try again.")
            );
        }, PYTHON_TIMEOUT);

        python.stdout.on("data", (data) => {
            output += data.toString();

            if (output.length > MAX_OUTPUT_SIZE) {
                python.kill();

                finish(
                    new Error("Python prediction output exceeded the allowed size.")
                );
            }
        });

        python.stderr.on("data", (data) => {
            errorOutput += data.toString();

            if (errorOutput.length > MAX_OUTPUT_SIZE) {
                errorOutput = errorOutput.slice(-MAX_OUTPUT_SIZE);
            }
        });

        python.on("error", (error) => {
            finish(
                new Error(`Unable to start Python: ${error.message}`)
            );
        });

        python.on("close", (code) => {
            if (settled) return;

            if (code !== 0) {
                return finish(
                    new Error(
                        errorOutput.trim() ||
                        `Python prediction process exited with code ${code}.`
                    )
                );
            }

            try {
                const result = JSON.parse(output.trim());

                if (!result || result.error) {
                    return finish(
                        new Error(result?.error || "Invalid Python prediction response.")
                    );
                }

                if (
                    !result.predictedNextPeriod ||
                    Number.isNaN(new Date(result.predictedNextPeriod).getTime())
                ) {
                    return finish(
                        new Error("Python returned an invalid predicted period date.")
                    );
                }

                finish(null, result);
            } catch {
                finish(
                    new Error("Unable to parse Python prediction response as JSON.")
                );
            }
        });

        python.stdin.on("error", (error) => {
            finish(
                new Error(`Unable to send data to Python: ${error.message}`)
            );
        });

        python.stdin.end(JSON.stringify(payload));
    });
};

export const createPrediction = async (req, res) => {
    try {
        const userId = req.user?.id;

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Authentication is required."
            });
        }

        // Default to "updated": it uses the latest completed cycle as input,
        // which is the setup the model was evaluated with, and it is the stage
        // that runs the cycle-regularity check. Callers may still send
        // stage: "initial" explicitly.
        const stage = req.body?.stage || "updated";

        if (!["initial", "updated"].includes(stage)) {
            return res.status(400).json({
                success: false,
                message: "Stage must be initial or updated."
            });
        }

        // 1. Fetch user profile
        const user = await User.findById(userId).lean();

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found."
            });
        }

        const age = Number(user.age);
        const height = Number(user.height);
        const weight = Number(user.weight);

        if (
            !Number.isFinite(age) ||
            age <= 0 ||
            !Number.isFinite(height) ||
            height <= 0 ||
            !Number.isFinite(weight) ||
            weight <= 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Please enter valid age, height and weight in your profile."
            });
        }

        // Assumption: height is stored in centimetres and weight in kilograms.
        const heightInMeters = height / 100;
        const bmi = weight / (heightInMeters * heightInMeters);

        if (!Number.isFinite(bmi) || bmi <= 0) {
            return res.status(400).json({
                success: false,
                message: "Unable to calculate BMI. Please check your profile measurements."
            });
        }

        // 2. Fetch cycle history
        const cycles = await CycleHistory.find({
            user: userId
        })
            .sort({ cycleStart: 1 })
            .lean();

        if (cycles.length < 2) {
            return res.status(400).json({
                success: false,
                message: "Please record at least two period start dates before requesting a prediction."
            });
        }

        // 3. Validate cycle dates and reject duplicate start dates
        const cycleDateNumbers = [];

        for (const cycle of cycles) {
            const dayNumber = getUtcDayNumber(cycle.cycleStart);

            if (dayNumber === null) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid cycle start date found in your cycle history."
                });
            }

            if (dayNumber > getUtcDayNumber(new Date())) {
                return res.status(400).json({
                    success: false,
                    message: "Future dates cannot be used as completed period start dates."
                });
            }

            cycleDateNumbers.push(dayNumber);
        }

        for (let i = 1; i < cycleDateNumbers.length; i++) {
            if (cycleDateNumbers[i] === cycleDateNumbers[i - 1]) {
                return res.status(400).json({
                    success: false,
                    message: "Duplicate period start dates were found. Please correct your cycle history."
                });
            }
        }

        // 4. Calculate completed cycle lengths
        const completedCycleLengths = [];

        for (let i = 1; i < cycles.length; i++) {
            const days = cycleDateNumbers[i] - cycleDateNumbers[i - 1];

            if (days < 18 || days > 60) {
                continue;
            }

            completedCycleLengths.push(days);
        }

        if (completedCycleLengths.length === 0) {
            return res.status(400).json({
                success: false,
                message: "No valid completed cycle intervals were found. Please check your cycle history."
            });
        }

        // The latest recorded period must have a valid preceding interval.
        const latestCycleLength =
            cycleDateNumbers[cycleDateNumbers.length - 1] -
            cycleDateNumbers[cycleDateNumbers.length - 2];

        if (latestCycleLength < 18 || latestCycleLength > 60) {
            return res.status(400).json({
                success: false,
                message: "The latest cycle interval is outside the accepted range. Please verify your period dates."
            });
        }

        // 5. Prepare the selected prediction stage
        let currentCycleLength = null;
        let previousCycleLengths = [...completedCycleLengths];

       
if (stage === "updated") {
    currentCycleLength = latestCycleLength;

    previousCycleLengths = completedCycleLengths.slice(0, -1);
}

        // 6. Prepare the prediction input
       
// 6. Prepare the prediction input

const latestCycle = cycles[cycles.length - 1];

const periodLengthSource = latestCycle;

const periodLength =
    Number(periodLengthSource?.bleedingDays) > 0
        ? Number(periodLengthSource.bleedingDays)
        : 5;

const lifestyle = await getLifestyleFromLogs(userId);

const payload = {
    userId: userId.toString(),
    stage,

    age,
    bmi: Number(bmi.toFixed(2)),

    cycleStartDate: new Date(
        latestCycle.cycleStart
    ).toISOString().split("T")[0],

    currentCycleLength,
    previousCycleLengths,

    averageCycleLength:
        Number(user.averageCycleLength) > 0
            ? Number(user.averageCycleLength)
            : 28,

    stressLevel: lifestyle.stressLevel,
    exerciseFrequency: lifestyle.exerciseFrequency,
    sleepHours: lifestyle.sleepHours,
    diet: "Balanced",

    periodLength,
    symptoms: []
};

console.log("Prediction Payload:", {
  stage: payload.stage,
  currentCycleLength: payload.currentCycleLength,
  previousCycleLengths: payload.previousCycleLengths,
  periodLength: payload.periodLength,
  cycleStartDate: payload.cycleStartDate
});


        // 7. Run Python prediction
        const result = await runPythonPrediction(payload);

        // 8. Validate returned prediction date
        const predictedDate = new Date(result.predictedNextPeriod);

        if (Number.isNaN(predictedDate.getTime())) {
            return res.status(502).json({
                success: false,
                message: "The prediction service returned an invalid date."
            });
        }

        // 9. Prepare anomaly information
        const anomaly = result.anomalyDetection || {};

        
const anomalyDetection = anomaly.error
    ? {
        error: anomaly.error
    }
    : {
        status: anomaly.cycleStatus || anomaly.status,
        riskLevel: anomaly.riskLevel,
        reason: anomaly.reason,
        flaggedChecks: anomaly.flaggedChecks || [],
        cyclesUsed: anomaly.cyclesUsed,
        method: anomaly.method,
        modelSignal: anomaly.modelSignal
    };


        const earliestRangeDate = result.predictionRange?.earliest
            ? new Date(result.predictionRange.earliest)
            : null;
        const latestRangeDate = result.predictionRange?.latest
            ? new Date(result.predictionRange.latest)
            : null;
        const predictionRange =
            earliestRangeDate &&
            latestRangeDate &&
            !Number.isNaN(earliestRangeDate.getTime()) &&
            !Number.isNaN(latestRangeDate.getTime()) &&
            earliestRangeDate <= latestRangeDate
                ? {
                    earliest: earliestRangeDate,
                    latest: latestRangeDate
                }
                : undefined;


        // 10. Save prediction
        const prediction = await Prediction.create({
            user: userId,
            predictedNextPeriod: predictedDate,
            predictionRange,
            confidence: null,
            reason: result.predictionStrategy || "Prediction generated.",
            anomalyDetection,
            stage,
            predictedCycleLength: result.predictedCycleLength,
            ageGroup: result.ageGroup,
            ageGroupPolicy: result.ageGroupPolicy,
            windowMethod: result.predictionRange?.method,
            explanation: result.explanation,
            lifestyleInputs: lifestyle.sources,
            modelVersion: result.modelVersion
        });

        // 11. Return response
        return res.status(201).json({
            success: true,
            message: "Prediction generated successfully.",

            stage,

            prediction,

            predictionDetails: {
                ...result,
                lifestyleInputs: lifestyle.sources,
                modelVersion: result.modelVersion || "unverified",
                predictionMode: stage
            }
        });

    } catch (error) {
        console.error("Prediction Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to generate prediction.",
            error:
                process.env.NODE_ENV === "development"
                    ? error.message
                    : "Prediction service error."
        });
    }
};