import readline from "readline";
import axios from "axios";
import fs from "fs";
import path from "path";

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

const ask = (question) => {
    return new Promise((resolve) => {
        rl.question(question, resolve);
    });
};

const API = process.env.API_URL || "http://localhost:5000";

let token = "";

async function register() {
    console.log("\n========== REGISTER ==========\n");

    const fullName = await ask("Full Name: ");
    const email = await ask("Email: ");
    const password = await ask("Password: ");
    const age = await ask("Age (10-60): ");

    console.log(
        "\nCycleCare stores your cycle dates and daily health details to " +
        "make estimates for you. Estimates are not a medical diagnosis."
    );
    const consentInput = await ask(
        "Do you consent to health tracking and predictions? (yes/no): "
    );

    if (!consentInput.trim().toLowerCase().startsWith("y")) {
        console.log("\nRegistration cancelled: consent is required.\n");
        return;
    }

    try {
        const response = await axios.post(
            `${API}/api/auth/register`,
            {
                fullName,
                email,
                password,
                age: Number(age),
                consent: { healthData: true, predictions: true }
            }
        );

        token = response.data.token;

        console.log("\nRegistration successful!");
        console.log("Logged in automatically.\n");

    } catch (error) {
        console.log(
            "\nError:",
            error.response?.data?.message ||
            error.message
        );
    }
}

async function login() {
    console.log("\n========== LOGIN ==========\n");

    const email = await ask("Email: ");
    const password = await ask("Password: ");

    try {
        const response = await axios.post(
            `${API}/api/auth/login`,
            {
                email,
                password
            }
        );

        token = response.data.token;

        console.log("\nLogin successful!");
        console.log(
            `Welcome ${response.data.user.fullName}\n`
        );

    } catch (error) {
        console.log(
            "\nError:",
            error.response?.data?.message ||
            error.message
        );
    }
}

function readJson(fileName) {
    const filePath = path.join(
        process.cwd(),
        "..",
        "ml-service",
        "models",
        fileName
    );

    return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

// Prints the evaluation results saved by the training scripts.
// Nothing is typed in here: every number comes from the JSON files.
function displayModelAccuracy() {

    console.log("\n===================================");
    console.log("     MODEL EVALUATION (SAVED)");
    console.log("===================================");

    try {

        const evaluation = readJson("evaluation_results.json");
        const overall = evaluation.with_age_bmi_recovery.overall;

        console.log(
            `\nDataset: ${evaluation.dataset} ` +
            `(${evaluation.records} records, ${evaluation.participants} participants)`
        );
        console.log(`Validation: ${evaluation.validation}`);
        console.log("Target: next cycle length. Lower MAE is better.\n");

        const rows = [
            ["Previous cycle (baseline)", overall.baseline_previous_cycle],
            ["Personal average (baseline)", overall.baseline_personal_mean],
            ["Extra Trees model", overall.extra_trees],
            [
                "Extra Trees + personal average (used)",
                overall.blend_extra_trees_with_personal_mean
            ]
        ];

        rows.forEach(([label, row]) => {
            if (!row) return;
            console.log(
                `${label.padEnd(40)} MAE ${row.mae_days} days, ` +
                `within 3 days ${row.within_3_days_pct}%`
            );
        });

    } catch (error) {

        console.log("\nModel evaluation file not found.");
        console.log(
            "Run training/evaluate_models.py in ml-service to create it."
        );
        console.log(`(${error.message})`);
    }

    try {

        const intervals = readJson("interval_evaluation.json");
        const fixed = intervals.overall.fixed_plus_minus_3_days;
        const learned = intervals.overall.quantile_window;

        console.log(
            `\nDate window (target ${intervals.nominal_coverage_pct}% coverage):`
        );
        console.log(
            `Fixed +/-3 days : covers ${fixed.coverage_pct}%, ` +
            `average width ${fixed.mean_width_days} days`
        );
        console.log(
            `Learned window  : covers ${learned.coverage_pct}%, ` +
            `average width ${learned.mean_width_days} days`
        );

    } catch (error) {

        console.log("\nWindow evaluation file not found.");
        console.log(
            "Run training/train_interval_model.py in ml-service to create it."
        );
    }

    console.log(
        "\nThese results come from past data. Your own accuracy is shown " +
        "in 'View My Accuracy' once you record real period dates."
    );
    console.log("Cycle phase and stress use fixed rules, not ML.\n");
}

async function predict() {

    if (!token) {
        console.log(
            "\nPlease login/register first.\n"
        );
        return;
    }

    console.log("\n===================================");
    console.log("       CYCLE PREDICTION");
    console.log("===================================\n");
    console.log(
        "Uses your saved cycle history and daily logs. Nothing to type in.\n"
    );

    try {

        const response = await axios.post(
            `${API}/api/predictions`,
            {},
            { headers: { Authorization: `Bearer ${token}` } }
        );

        const d = response.data.predictionDetails || {};
        const range = d.predictionRange;

        console.log("===================================");
        console.log("          PREDICTION RESULT");
        console.log("===================================");

        console.log(`Estimated next period : ${d.predictedNextPeriod}`);

        if (range?.earliest && range?.latest) {
            console.log(
                `Likely window         : ${range.earliest} to ${range.latest}`
            );
        }

        console.log(`Estimated cycle length: ${d.predictedCycleLength} days`);
        console.log(`Cycles used           : ${d.completedCyclesUsed ?? "-"}`);
        console.log(`Age group             : ${d.ageGroup || "Not provided"}`);

        if (d.ageGroupPolicy?.note) {
            console.log(`Age note              : ${d.ageGroupPolicy.note}`);
        }

        if (d.explanation?.summary) {
            console.log(`\nHow this was worked out:\n${d.explanation.summary}`);

            (d.explanation.factors || []).forEach((f, i) => {
                console.log(`  ${i + 1}. ${f.text}`);
            });
        }

        const anomaly = d.anomalyDetection;

        console.log("\nCYCLE PATTERN CHECK");
        console.log("-----------------------------------");

        if (!anomaly || anomaly.error || anomaly.message) {
            console.log(
                anomaly?.error ||
                anomaly?.message ||
                "Pattern check is unavailable."
            );
        } else {
            console.log(
                `Status     : ${anomaly.cycleStatus || anomaly.status}`
            );
            console.log(`Variation  : ${anomaly.riskLevel}`);
            console.log(`Reason     : ${anomaly.reason}`);

            (anomaly.flaggedChecks || []).forEach((c) => {
                console.log(`  - ${c}`);
            });
        }

        console.log("===================================");
        console.log(`\n${d.disclaimer || "This is an estimate, not a diagnosis."}\n`);
        console.log(
            `Prediction ID: ${response.data.prediction?._id} ` +
            "(use 'Record Actual Period Date' after your period starts)\n"
        );

        displayModelAccuracy();

    } catch (error) {

        console.log("\nPrediction Error:");

        console.log(
            error.response?.data?.message ||
            error.message
        );
    }
}

async function addDailyLogCLI() {

    if (!token) {
        console.log("\nPlease login/register first.\n");
        return;
    }

    console.log("\n========== ADD DAILY HEALTH LOG ==========\n");

    const dateInput = await ask(
        "Date (YYYY-MM-DD, leave blank for today): "
    );
    const mood = await ask("Mood (1-10): ");
    const stressLevel = await ask("Stress Level (1-10): ");
    const bleedingInput = await ask("Bleeding today? (yes/no): ");
    const bleeding = bleedingInput.trim().toLowerCase().startsWith("y");

    let flow = "None";

    if (bleeding) {
        flow = await ask("Flow (None/Light/Medium/Heavy): ");
    }

    const painLevel = await ask("Pain Level (0-10): ");
    const symptomsInput = await ask(
        "Symptoms, comma separated (Cramps, Bloating, Headache, Fatigue, Mood Swings, Acne, Backache): "
    );
    const sleepHours = await ask("Sleep Hours: ");
    const waterIntake = await ask("Water Intake (litres): ");
    const exerciseMinutes = await ask("Exercise Minutes: ");
    const weight = await ask("Weight (kg, optional): ");
    const bodyTemperature = await ask("Body Temperature (°C, optional): ");
    const notes = await ask("Notes (optional): ");

    const symptoms = symptomsInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

    const body = {
        mentalHealth: {
            mood: Number(mood),
            stressLevel: Number(stressLevel)
        },
        physicalHealth: {
            bleeding,
            flow,
            painLevel: Number(painLevel),
            symptoms
        },
        lifestyle: {
            sleepHours: Number(sleepHours),
            waterIntake: Number(waterIntake),
            exerciseMinutes: Number(exerciseMinutes)
        },
        vitals: {
            weight: weight ? Number(weight) : undefined,
            bodyTemperature: bodyTemperature
                ? Number(bodyTemperature)
                : undefined
        },
        notes: notes || undefined
    };

    if (dateInput.trim()) {
        body.date = dateInput.trim();
    }

    try {

        const response = await axios.post(
            `${API}/api/logs`,
            body,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        console.log("\nDaily health log saved successfully!");
        console.log(`Log ID: ${response.data.data?._id}\n`);

    } catch (error) {

        console.log(
            "\nError saving log:",
            error.response?.data?.message || error.message
        );

    }
}

function printLog(log) {

    console.log("-----------------------------------");
    console.log(`ID           : ${log._id}`);
    console.log(`Date         : ${new Date(log.date).toDateString()}`);
    console.log(`Mood         : ${log.mentalHealth?.mood}`);
    console.log(`Stress Level : ${log.mentalHealth?.stressLevel}`);
    console.log(
        `Bleeding     : ${log.physicalHealth?.bleeding ? "Yes" : "No"} (${log.physicalHealth?.flow || "None"})`
    );
    console.log(`Pain Level   : ${log.physicalHealth?.painLevel}`);
    console.log(
        `Symptoms     : ${(log.physicalHealth?.symptoms || []).join(", ") || "None"}`
    );
    console.log(`Sleep Hours  : ${log.lifestyle?.sleepHours}`);
    console.log(`Water Intake : ${log.lifestyle?.waterIntake}`);
    console.log(`Exercise Min : ${log.lifestyle?.exerciseMinutes}`);
    console.log(`Notes        : ${log.notes || "-"}`);
    console.log("-----------------------------------");
}

async function viewDailyLogsCLI() {

    if (!token) {
        console.log("\nPlease login/register first.\n");
        return;
    }

    try {

        const response = await axios.get(
            `${API}/api/logs`,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        const logs = response.data.data || [];

        console.log("\n========== YOUR DAILY HEALTH LOGS ==========\n");

        if (!logs.length) {
            console.log("No logs found yet.\n");
            return;
        }

        logs.forEach(printLog);

        console.log("");

    } catch (error) {

        console.log(
            "\nError fetching logs:",
            error.response?.data?.message || error.message
        );

    }
}

async function updateDailyLogCLI() {

    if (!token) {
        console.log("\nPlease login/register first.\n");
        return;
    }

    const id = await ask(
        "\nEnter the Log ID to update (see 'View Daily Health Logs'): "
    );

    let existing;

    try {

        const response = await axios.get(
            `${API}/api/logs/${id}`,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        existing = response.data.data;

    } catch (error) {

        console.log(
            "\nError fetching log:",
            error.response?.data?.message || error.message
        );
        return;

    }

    console.log("\nCurrent values shown in brackets. Press Enter to keep.\n");

    const mood = await ask(
        `Mood (1-10) [${existing.mentalHealth?.mood}]: `
    );
    const stressLevel = await ask(
        `Stress Level (1-10) [${existing.mentalHealth?.stressLevel}]: `
    );
    const painLevel = await ask(
        `Pain Level (0-10) [${existing.physicalHealth?.painLevel}]: `
    );
    const sleepHours = await ask(
        `Sleep Hours [${existing.lifestyle?.sleepHours}]: `
    );
    const waterIntake = await ask(
        `Water Intake [${existing.lifestyle?.waterIntake}]: `
    );
    const notes = await ask(
        `Notes [${existing.notes || "-"}]: `
    );

    const body = {
        mentalHealth: {
            mood: mood ? Number(mood) : existing.mentalHealth?.mood,
            stressLevel: stressLevel
                ? Number(stressLevel)
                : existing.mentalHealth?.stressLevel
        },
        physicalHealth: {
            ...existing.physicalHealth,
            painLevel: painLevel
                ? Number(painLevel)
                : existing.physicalHealth?.painLevel
        },
        lifestyle: {
            ...existing.lifestyle,
            sleepHours: sleepHours
                ? Number(sleepHours)
                : existing.lifestyle?.sleepHours,
            waterIntake: waterIntake
                ? Number(waterIntake)
                : existing.lifestyle?.waterIntake
        },
        notes: notes || existing.notes
    };

    try {

        await axios.put(
            `${API}/api/logs/${id}`,
            body,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        console.log("\nLog updated successfully!\n");

    } catch (error) {

        console.log(
            "\nError updating log:",
            error.response?.data?.message || error.message
        );

    }
}

async function deleteDailyLogCLI() {

    if (!token) {
        console.log("\nPlease login/register first.\n");
        return;
    }

    const id = await ask(
        "\nEnter the Log ID to delete (see 'View Daily Health Logs'): "
    );

    const confirm = await ask(
        "Are you sure? This cannot be undone (yes/no): "
    );

    if (!confirm.trim().toLowerCase().startsWith("y")) {
        console.log("\nCancelled.\n");
        return;
    }

    try {

        await axios.delete(
            `${API}/api/logs/${id}`,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        console.log("\nLog deleted successfully!\n");

    } catch (error) {

        console.log(
            "\nError deleting log:",
            error.response?.data?.message || error.message
        );

    }
}

async function addCycleCLI() {

    if (!token) {
        console.log("\nPlease login/register first.\n");
        return;
    }

    console.log("\n========== ADD CYCLE HISTORY ==========\n");

    const cycleStart = await ask("Cycle Start Date (YYYY-MM-DD): ");
    const cycleEndInput = await ask(
        "Cycle End Date (YYYY-MM-DD, optional, leave blank if ongoing): "
    );
    const bleedingDaysInput = await ask("Bleeding Days (optional): ");
    const ovulationDateInput = await ask(
        "Ovulation Date (YYYY-MM-DD, optional): "
    );
    const cyclePhase = await ask(
        "Cycle Phase (Menstrual/Follicular/Ovulation/Luteal, optional): "
    );
    const notes = await ask("Notes (optional): ");

    const body = {
        cycleStart,
        cycleEnd: cycleEndInput.trim() || undefined,
        bleedingDays: bleedingDaysInput.trim()
            ? Number(bleedingDaysInput)
            : undefined,
        ovulationDate: ovulationDateInput.trim() || undefined,
        cyclePhase: cyclePhase.trim() || undefined,
        notes: notes || undefined
    };

    try {

        const response = await axios.post(
            `${API}/api/cycles`,
            body,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        console.log("\nCycle history record saved successfully!");
        const saved = response.data.data || {};
        console.log(`Cycle ID: ${saved._id}`);

        if (saved.cycleLength) {
            console.log(
                `Calculated Cycle Length: ${saved.cycleLength} days`
            );
            console.log(
                `Marked Irregular: ${saved.isIrregular ? "Yes" : "No"}`
            );
        } else {
            console.log(
                "(No previous cycle found yet, so cycle length wasn't calculated.)"
            );
        }

        console.log("");

    } catch (error) {

        console.log(
            "\nError saving cycle:",
            error.response?.data?.message || error.message
        );

    }
}

function printCycle(cycle) {

    console.log("-----------------------------------");
    console.log(`ID              : ${cycle._id}`);
    console.log(`Cycle Start     : ${new Date(cycle.cycleStart).toDateString()}`);
    console.log(
        `Cycle End       : ${cycle.cycleEnd ? new Date(cycle.cycleEnd).toDateString() : "Ongoing"}`
    );
    console.log(`Cycle Length    : ${cycle.cycleLength ?? "Not calculated"}`);
    console.log(`Bleeding Days   : ${cycle.bleedingDays ?? "-"}`);
    console.log(`Cycle Phase     : ${cycle.cyclePhase || "-"}`);
    console.log(`Irregular       : ${cycle.isIrregular ? "Yes" : "No"}`);
    console.log(`Notes           : ${cycle.notes || "-"}`);
    console.log("-----------------------------------");
}

async function viewAllCyclesCLI() {

    if (!token) {
        console.log("\nPlease login/register first.\n");
        return;
    }

    try {

        const response = await axios.get(
            `${API}/api/cycles`,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        const cycles = response.data.data || [];

        console.log("\n========== YOUR CYCLE HISTORY ==========\n");

        if (!cycles.length) {
            console.log("No cycle history found yet.\n");
            return;
        }

        cycles.forEach(printCycle);

        console.log("");

    } catch (error) {

        console.log(
            "\nError fetching cycle history:",
            error.response?.data?.message || error.message
        );

    }
}

async function viewLatestCycleCLI() {

    if (!token) {
        console.log("\nPlease login/register first.\n");
        return;
    }

    try {

        const response = await axios.get(
            `${API}/api/cycles/latest`,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        console.log("\n========== LATEST CYCLE ==========\n");
        printCycle(response.data.data);
        console.log("");

    } catch (error) {

        console.log(
            "\nError fetching latest cycle:",
            error.response?.data?.message || error.message
        );

    }
}

async function updateCycleCLI() {

    if (!token) {
        console.log("\nPlease login/register first.\n");
        return;
    }

    const id = await ask(
        "\nEnter the Cycle ID to update (see 'View All Cycle History'): "
    );

    let existing;

    try {

        const response = await axios.get(
            `${API}/api/cycles/${id}`,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        existing = response.data.data;

    } catch (error) {

        console.log(
            "\nError fetching cycle:",
            error.response?.data?.message || error.message
        );
        return;

    }

    console.log("\nCurrent values shown in brackets. Press Enter to keep.\n");

    const cycleEndInput = await ask(
        `Cycle End Date (YYYY-MM-DD) [${existing.cycleEnd ? new Date(existing.cycleEnd).toDateString() : "Ongoing"}]: `
    );
    const bleedingDaysInput = await ask(
        `Bleeding Days [${existing.bleedingDays ?? "-"}]: `
    );
    const cyclePhase = await ask(
        `Cycle Phase (Menstrual/Follicular/Ovulation/Luteal) [${existing.cyclePhase || "-"}]: `
    );
    const notes = await ask(`Notes [${existing.notes || "-"}]: `);

    const body = {};

    if (cycleEndInput.trim()) body.cycleEnd = cycleEndInput.trim();
    if (bleedingDaysInput.trim()) body.bleedingDays = Number(bleedingDaysInput);
    if (cyclePhase.trim()) body.cyclePhase = cyclePhase.trim();
    if (notes.trim()) body.notes = notes.trim();

    try {

        await axios.put(
            `${API}/api/cycles/${id}`,
            body,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        console.log("\nCycle updated successfully!\n");

    } catch (error) {

        console.log(
            "\nError updating cycle:",
            error.response?.data?.message || error.message
        );

    }
}

async function deleteCycleCLI() {

    if (!token) {
        console.log("\nPlease login/register first.\n");
        return;
    }

    const id = await ask(
        "\nEnter the Cycle ID to delete (see 'View All Cycle History'): "
    );

    const confirm = await ask(
        "Are you sure? This cannot be undone (yes/no): "
    );

    if (!confirm.trim().toLowerCase().startsWith("y")) {
        console.log("\nCancelled.\n");
        return;
    }

    try {

        await axios.delete(
            `${API}/api/cycles/${id}`,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        console.log("\nCycle deleted successfully!\n");

    } catch (error) {

        console.log(
            "\nError deleting cycle:",
            error.response?.data?.message || error.message
        );

    }
}

async function viewCyclePhaseCLI() {

    if (!token) {
        console.log("\nPlease login/register first.\n");
        return;
    }

    try {

        const response = await axios.get(
            `${API}/api/cycles/current-phase`,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        const result = response.data.data;

        console.log("\n========== CYCLE PHASE DETECTION ==========\n");
        console.log("(Rule-based estimate, not a machine-learning prediction)\n");
        console.log(`Current Cycle Day : ${result.cycleDay}`);
        console.log(`Current Phase     : ${result.phase}`);
        console.log(`Confidence        : ${Math.round(result.confidence * 100)}%`);
        console.log(`\nExplanation:\n${result.explanation}`);
        console.log(`\n${result.note}`);
        console.log("=============================================\n");

    } catch (error) {

        console.log(
            "\nError fetching cycle phase:",
            error.response?.data?.message || error.message
        );

    }
}

async function viewStressIntelligenceCLI() {

    if (!token) {
        console.log("\nPlease login/register first.\n");
        return;
    }

    try {

        const response = await axios.get(
            `${API}/api/logs/stress-intelligence`,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        const result = response.data;

        console.log("\n--------------------------------");
        console.log("STRESS INTELLIGENCE");
        console.log("--------------------------------\n");

        console.log(`Estimated Stress Level : ${result.stressLevel} / 10`);
        console.log(`Stress Category        : ${result.category}`);
        console.log(`Stress Trend            : ${result.trend}`);

        console.log("\nPossible Factors:");

        if (result.factors.length === 0) {
            console.log("None detected.");
        } else {
            result.factors.forEach((factor, index) => {
                console.log(`${index + 1}. ${factor}`);
            });
        }

        console.log("\nRecommendations:");

        result.recommendations.forEach((rec, index) => {
            console.log(`${index + 1}. ${rec}`);
        });

        console.log(`\n${result.note}`);
        console.log("--------------------------------\n");

    } catch (error) {

        console.log(
            "\nError fetching stress intelligence:",
            error.response?.data?.message || error.message
        );

    }
}

async function recordActualPeriodCLI() {

    if (!token) {
        console.log("\nPlease login/register first.\n");
        return;
    }

    let predictions;

    try {

        const response = await axios.get(
            `${API}/api/predictions`,
            { headers: { Authorization: `Bearer ${token}` } }
        );

        predictions = response.data.predictions || [];

    } catch (error) {

        console.log(
            "\nError fetching predictions:",
            error.response?.data?.message || error.message
        );
        return;
    }

    if (!predictions.length) {
        console.log("\nNo predictions yet. Run 'Predict Cycle' first.\n");
        return;
    }

    console.log("\n========== YOUR RECENT PREDICTIONS ==========\n");

    predictions.slice(0, 5).forEach((p, index) => {
        const recorded = p.feedback?.actualPeriodDate
            ? ` (actual: ${p.feedback.actualPeriodDate.slice(0, 10)})`
            : "";

        console.log(
            `${index + 1}. Estimated ${String(p.predictedNextPeriod).slice(0, 10)}` +
            `, made ${String(p.createdAt).slice(0, 10)}${recorded}`
        );
    });

    const pick = Number(await ask("\nWhich prediction (number)? "));
    const chosen = predictions.slice(0, 5)[pick - 1];

    if (!chosen) {
        console.log("\nInvalid choice.\n");
        return;
    }

    const actualPeriodDate = (
        await ask("Date your period actually started (YYYY-MM-DD): ")
    ).trim();

    try {

        const response = await axios.patch(
            `${API}/api/predictions/${chosen._id}/actual`,
            { actualPeriodDate },
            { headers: { Authorization: `Bearer ${token}` } }
        );

        console.log(`\n${response.data.summary}\n`);

    } catch (error) {

        console.log(
            "\nError recording date:",
            error.response?.data?.message || error.message
        );
    }
}

async function viewAccuracyCLI() {

    if (!token) {
        console.log("\nPlease login/register first.\n");
        return;
    }

    try {

        const response = await axios.get(
            `${API}/api/predictions/accuracy`,
            { headers: { Authorization: `Bearer ${token}` } }
        );

        const { accuracy, message, note, disclaimer, predictionsMade } =
            response.data;

        console.log("\n========== MY PREDICTION ACCURACY ==========\n");
        console.log(`Predictions made : ${predictionsMade}`);

        if (!accuracy) {
            console.log(`\n${message}\n`);
            return;
        }

        console.log(`Results recorded : ${accuracy.recordedResults}`);
        console.log(`Average miss     : ${accuracy.meanAbsoluteErrorDays} days`);
        console.log(`Within 1 day     : ${accuracy.within1DayPct}%`);
        console.log(`Within 2 days    : ${accuracy.within2DaysPct}%`);
        console.log(`Within 3 days    : ${accuracy.within3DaysPct}%`);
        console.log(
            `Inside window    : ${
                accuracy.withinWindowPct == null
                    ? "n/a"
                    : `${accuracy.withinWindowPct}%`
            }`
        );

        if (note) console.log(`\n${note}`);
        console.log(`\n${disclaimer}\n`);

    } catch (error) {

        console.log(
            "\nError fetching accuracy:",
            error.response?.data?.message || error.message
        );
    }
}

async function viewRecommendationsCLI() {

    if (!token) {
        console.log("\nPlease login/register first.\n");
        return;
    }

    try {

        const response = await axios.get(
            `${API}/api/recommendations`,
            { headers: { Authorization: `Bearer ${token}` } }
        );

        const r = response.data;

        console.log("\n========== RECOMMENDATIONS ==========\n");
        console.log(`${r.ageGuidance?.title}: ${r.ageGuidance?.text}\n`);

        (r.recommendations || []).forEach((item, index) => {
            console.log(`${index + 1}. ${item.title}`);
            console.log(`   ${item.text}`);
            console.log(`   Why: ${item.because}\n`);
        });

        console.log(`${r.disclaimer}\n`);

    } catch (error) {

        console.log(
            "\nError fetching recommendations:",
            error.response?.data?.message || error.message
        );
    }
}

async function menu() {

    while (true) {

        console.log(
            "\n==================================="
        );
        console.log(
            "      MENSTRUAL HEALTH SYSTEM"
        );
        console.log(
            "==================================="
        );

        console.log("1. Register");
        console.log("2. Login");
        console.log("3. Predict Cycle");
        console.log("4. Add Daily Health Log");
        console.log("5. View Daily Health Logs");
        console.log("6. Update Daily Health Log");
        console.log("7. Delete Daily Health Log");
        console.log("8. Add Cycle History");
        console.log("9. View All Cycle History");
        console.log("10. View Latest Cycle");
        console.log("11. Update Cycle History");
        console.log("12. Delete Cycle History");
        console.log("13. View Current Cycle Phase");
        console.log("14. View Stress Intelligence");
        console.log("15. Record Actual Period Date");
        console.log("16. View My Accuracy");
        console.log("17. View Recommendations");
        console.log("18. Exit");

        const choice =
            await ask("\nEnter choice: ");

        switch (choice) {

            case "1":
                await register();
                break;

            case "2":
                await login();
                break;

            case "3":
                await predict();
                break;

            case "4":
                await addDailyLogCLI();
                break;

            case "5":
                await viewDailyLogsCLI();
                break;

            case "6":
                await updateDailyLogCLI();
                break;

            case "7":
                await deleteDailyLogCLI();
                break;

            case "8":
                await addCycleCLI();
                break;

            case "9":
                await viewAllCyclesCLI();
                break;

            case "10":
                await viewLatestCycleCLI();
                break;

            case "11":
                await updateCycleCLI();
                break;

            case "12":
                await deleteCycleCLI();
                break;

            case "13":
                await viewCyclePhaseCLI();
                break;

            case "14":
                await viewStressIntelligenceCLI();
                break;

            case "15":
                await recordActualPeriodCLI();
                break;

            case "16":
                await viewAccuracyCLI();
                break;

            case "17":
                await viewRecommendationsCLI();
                break;

            case "18":
                console.log(
                    "\nExiting application..."
                );
                rl.close();
                return;

            default:
                console.log(
                    "\nInvalid choice."
                );
        }
    }
}

menu();