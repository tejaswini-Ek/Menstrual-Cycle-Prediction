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

const API = "http://localhost:5000";

let token = "";

async function register() {
    console.log("\n========== REGISTER ==========\n");

    const fullName = await ask("Full Name: ");
    const email = await ask("Email: ");
    const password = await ask("Password: ");
    const age = await ask("Age: ");

    try {
        const response = await axios.post(
            `${API}/api/auth/register`,
            {
                fullName,
                email,
                password,
                age: Number(age)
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

function displayModelAccuracy() {

    try {

        const metricsPath = path.join(
            process.cwd(),
            "..",
            "ml-service",
            "models",
            "cycle_model_metrics.json"
        );

        const metrics = JSON.parse(
            fs.readFileSync(metricsPath, "utf8")
        );

        console.log("\n===================================");
        console.log("          MODEL ACCURACY");
        console.log("===================================");

        console.log("\nRandom Forest");
        console.log(
            `MAE              : ${metrics.random_forest.mae_days} days`
        );
        console.log(
            `R²               : ${metrics.random_forest.r2}`
        );
        console.log(
            `Accuracy         : ${metrics.random_forest.accuracy_percent}%`
        );

        console.log("\nXGBoost");
        console.log(
            `MAE              : ${metrics.xgboost.mae_days} days`
        );
        console.log(
            `R²               : ${metrics.xgboost.r2}`
        );
        console.log(
            `Accuracy         : ${metrics.xgboost.accuracy_percent}%`
        );

        console.log("\nEnsemble");
        console.log(
            `MAE              : ${metrics.ensemble.mae_days} days`
        );
        console.log(
            `R²               : ${metrics.ensemble.r2}`
        );
        console.log(
            `Accuracy         : ${metrics.ensemble.accuracy_percent}%`
        );

        console.log("\n===================================\n");

    } catch (error) {

        console.log("\nUnable to load model accuracy.");

        console.log(
            "Make sure you have trained the model first."
        );

        console.log(
            `Error: ${error.message}\n`
        );
    }

    console.log("Stress Intelligence: Rule-Based Scoring");
    console.log("ML Accuracy: Not applicable\n");
}

async function predict() {

    if (!token) {
        console.log(
            "\nPlease login/register first.\n"
        );
        return;
    }

    console.log("\n===================================");
    console.log("       MENSTRUAL PREDICTION");
    console.log("===================================\n");

    const age = await ask("Age: ");
    const bmi = await ask("BMI: ");
    const stressLevel = await ask(
        "Stress Level (1-5): "
    );
    const exerciseFrequency = await ask(
        "Exercise Frequency (Low/Moderate/High): "
    );
    const sleepHours = await ask(
        "Sleep Hours: "
    );
    const diet = await ask(
        "Diet: "
    );
    const cycleStartDate = await ask(
        "Cycle Start Date (YYYY-MM-DD): "
    );
    const cycleLength = await ask(
        "Current Cycle Length: "
    );
    const periodLength = await ask(
        "Period Length: "
    );
    const symptomsInput = await ask(
        "Symptoms (comma separated): "
    );
    const previousInput = await ask(
        "Previous Cycle Lengths (comma separated): "
    );

    const symptoms =
        symptomsInput
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean);

    const previousCycleLengths =
        previousInput
            .split(",")
            .map((x) => Number(x.trim()))
            .filter((x) => !Number.isNaN(x));

    const input = {
        age: Number(age),
        bmi: Number(bmi),
        stressLevel: Number(stressLevel),
        exerciseFrequency,
        sleepHours: Number(sleepHours),
        diet,
        cycleStartDate,
        cycleLength: Number(cycleLength),
        periodLength: Number(periodLength),
        symptoms,
        previousCycleLengths
    };

    try {

        console.log(
            "\nGenerating prediction...\n"
        );

        const response = await axios.post(
            `${API}/api/predictions`,
            input,
            {
                headers: {
                    Authorization:
                        `Bearer ${token}`
                }
            }
        );

        const prediction =
            response.data.prediction;

        console.log(
            "==================================="
        );
        console.log(
            "          PREDICTION RESULT"
        );
        console.log(
            "==================================="
        );

        console.log(
            `Random Forest Prediction : ${prediction.randomForest} days`
        );

        console.log(
            `XGBoost Prediction       : ${prediction.xgboost} days`
        );

        console.log(
            `Ensemble Prediction      : ${prediction.ensemble} days`
        );

        console.log(
            `Predicted Cycle Length   : ${prediction.predictedCycleLength} days`
        );

        console.log(
            `Predicted Next Period    : ${prediction.predictedNextPeriod}`
        );

        console.log(
            `MongoDB Prediction ID    : ${prediction.databaseId}`
        );

        console.log(
            "==================================="
        );

        const anomaly = prediction.anomalyDetection;

        console.log(
            "\nANOMALY DETECTION"
        );
        console.log(
            "-----------------------------------"
        );

        if (!anomaly || anomaly.error) {
            console.log(
                anomaly?.error ||
                "Anomaly detection is unavailable."
            );
        } else {
            console.log(
                `Cycle Status  : ${anomaly.cycleStatus}`
            );
            console.log(
                `Anomaly Score : ${anomaly.anomalyScore}`
            );
            console.log(
                `Risk Level    : ${anomaly.riskLevel}`
            );
            console.log(
                `\nReason:\n${anomaly.reason}`
            );
        }

        console.log(
            "===================================\n"
        );

        displayModelAccuracy();

    } catch (error) {

        console.log(
            "\nPrediction Error:"
        );

        console.log(
            error.response?.data ||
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
        console.log(`Log ID: ${response.data._id}\n`);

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

        const logs = response.data;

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

        existing = response.data;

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
        console.log(`Cycle ID: ${response.data._id}`);

        if (response.data.cycleLength) {
            console.log(
                `Calculated Cycle Length: ${response.data.cycleLength} days`
            );
            console.log(
                `Marked Irregular: ${response.data.isIrregular ? "Yes" : "No"}`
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

        const cycles = response.data;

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
        printCycle(response.data);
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

        existing = response.data;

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

        const result = response.data;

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
        console.log("15. Exit");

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