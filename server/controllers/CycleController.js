
import CycleHistory from "../models/CycleHistory.js";

const MIN_CYCLE_LENGTH = 18;
const MAX_CYCLE_LENGTH = 60;
const MIN_BLEEDING_DAYS = 1;
const MAX_BLEEDING_DAYS = 15;

const ALLOWED_CYCLE_PHASES = [
    "Menstrual",
    "Follicular",
    "Ovulation",
    "Luteal"
];

const HEURISTIC_CYCLE_MIN = 21;
const HEURISTIC_CYCLE_MAX = 35;

const DAY_IN_MS = 24 * 60 * 60 * 1000;

// Convert a date into a UTC day number.
function getUtcDayNumber(value) {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return null;
    }

    return Date.UTC(
        date.getUTCFullYear(),
        date.getUTCMonth(),
        date.getUTCDate()
    ) / DAY_IN_MS;
}

// Validate cycle input.
function validateCycleInput(body, requireCycleStart = false) {
    if (
        requireCycleStart &&
        (body.cycleStart === undefined || body.cycleStart === null || body.cycleStart === "")
    ) {
        return "cycleStart is required.";
    }

    let cycleStart = null;

    if (body.cycleStart !== undefined) {
        cycleStart = new Date(body.cycleStart);

        if (Number.isNaN(cycleStart.getTime())) {
            return "cycleStart must be a valid date.";
        }

        if (getUtcDayNumber(cycleStart) > getUtcDayNumber(new Date())) {
            return "Future dates cannot be used as period start dates.";
        }
    }

    if (body.cycleEnd !== undefined && body.cycleEnd !== null && body.cycleEnd !== "") {
        const cycleEnd = new Date(body.cycleEnd);

        if (Number.isNaN(cycleEnd.getTime())) {
            return "cycleEnd must be a valid date.";
        }

        if (cycleStart && cycleEnd < cycleStart) {
            return "cycleEnd must not be before cycleStart.";
        }
    }

    if (body.bleedingDays !== undefined && body.bleedingDays !== null) {
        if (
            typeof body.bleedingDays !== "number" ||
            !Number.isInteger(body.bleedingDays) ||
            body.bleedingDays < MIN_BLEEDING_DAYS ||
            body.bleedingDays > MAX_BLEEDING_DAYS
        ) {
            return `bleedingDays must be a number between ${MIN_BLEEDING_DAYS} and ${MAX_BLEEDING_DAYS}.`;
        }
    }

    if (
        body.cyclePhase !== undefined &&
        body.cyclePhase !== null &&
        !ALLOWED_CYCLE_PHASES.includes(body.cyclePhase)
    ) {
        return `cyclePhase must be one of ${ALLOWED_CYCLE_PHASES.join(", ")}.`;
    }

    if (
        body.ovulationDate !== undefined &&
        body.ovulationDate !== null &&
        Number.isNaN(new Date(body.ovulationDate).getTime())
    ) {
        return "ovulationDate must be a valid date.";
    }

    if (body.cycleEnd === "" || body.ovulationDate === "") {
        return "Dates cannot be empty.";
    }

    return null;
}

// Calculate cycle length between two dates.
function calculateCycleLength(previousDate, currentDate) {
    const previousDay = getUtcDayNumber(previousDate);
    const currentDay = getUtcDayNumber(currentDate);

    if (previousDay === null || currentDay === null) {
        return null;
    }

    return currentDay - previousDay;
}

// Calculate irregular-cycle flag.
function isIrregularCycle(cycleLength) {
    if (cycleLength === null) {
        return false;
    }

    return (
        cycleLength < HEURISTIC_CYCLE_MIN ||
        cycleLength > HEURISTIC_CYCLE_MAX
    );
}

// ==============================
// Add New Cycle
// ==============================

export const addCycle = async (req, res) => {
    try {
        const validationError = validateCycleInput(req.body, true);

        if (validationError) {
            return res.status(400).json({
                success: false,
                message: validationError
            });
        }

        const {
            cycleStart,
            cycleEnd,
            bleedingDays,
            ovulationDate,
            cyclePhase,
            notes
        } = req.body;

        const userId = req.user.id;
        const newCycleDay = getUtcDayNumber(cycleStart);

        // Check for duplicate start dates.
        const existingCycle = await CycleHistory.findOne({
            user: userId,
            cycleStart: {
                $gte: new Date(newCycleDay * DAY_IN_MS),
                $lt: new Date((newCycleDay + 1) * DAY_IN_MS)
            }
        });

        if (existingCycle) {
            return res.status(409).json({
                success: false,
                message: "A cycle with this start date already exists."
            });
        }

        // Find the latest previously recorded cycle.
        const previousCycle = await CycleHistory.findOne({
            user: userId
        }).sort({ cycleStart: -1 });

        let cycleLength = null;
        let isIrregular = false;

        if (previousCycle) {
            const previousDay = getUtcDayNumber(previousCycle.cycleStart);

            if (newCycleDay <= previousDay) {
                return res.status(400).json({
                    success: false,
                    message: "A new cycle must have a start date later than the previous recorded cycle."
                });
            }

            cycleLength = calculateCycleLength(
                previousCycle.cycleStart,
                cycleStart
            );

            isIrregular = isIrregularCycle(cycleLength);
        }

        if (
            bleedingDays &&
            cycleLength !== null &&
            bleedingDays > cycleLength
        ) {
            return res.status(400).json({
                success: false,
                message: "Bleeding days cannot exceed the cycle length."
            });
        }

        const cycle = await CycleHistory.create({
            user: userId,
            cycleStart,
            cycleEnd,
            cycleLength,
            bleedingDays,
            ovulationDate,
            cyclePhase,
            isIrregular,
            notes
        });

        return res.status(201).json({
            success: true,
            message: "Cycle added successfully.",
            data: cycle
        });

    } catch (error) {
        console.error("Add Cycle Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to add cycle.",
            error: error.message
        });
    }
};

// ==============================
// Get All Cycles
// ==============================

export const getAllCycles = async (req, res) => {
    try {
        const cycles = await CycleHistory.find({
            user: req.user.id
        }).sort({
            cycleStart: -1
        });

        return res.status(200).json({
            success: true,
            count: cycles.length,
            data: cycles
        });

    } catch (error) {
        console.error("Get All Cycles Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to fetch cycle history."
        });
    }
};

// ==============================
// Get Latest Cycle
// ==============================

export const getLatestCycle = async (req, res) => {
    try {
        const cycle = await CycleHistory.findOne({
            user: req.user.id
        }).sort({
            cycleStart: -1
        });

        if (!cycle) {
            return res.status(404).json({
                success: false,
                message: "No cycle history found."
            });
        }

        return res.status(200).json({
            success: true,
            data: cycle
        });

    } catch (error) {
        console.error("Get Latest Cycle Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to fetch latest cycle."
        });
    }
};

// ==============================
// Get Cycle By Id
// ==============================

export const getCycleById = async (req, res) => {
    try {
        const cycle = await CycleHistory.findById(req.params.id);

        if (!cycle) {
            return res.status(404).json({
                success: false,
                message: "Cycle not found."
            });
        }

        if (cycle.user.toString() !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: "You are not authorized to access this cycle."
            });
        }

        return res.status(200).json({
            success: true,
            data: cycle
        });

    } catch (error) {
        console.error("Get Cycle By Id Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to fetch cycle."
        });
    }
};

// ==============================
// Update Cycle
// ==============================

export const updateCycle = async (req, res) => {
    try {
        const cycle = await CycleHistory.findById(req.params.id);

        if (!cycle) {
            return res.status(404).json({
                success: false,
                message: "Cycle not found."
            });
        }

        if (cycle.user.toString() !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: "You are not authorized to update this cycle."
            });
        }

        const validationError = validateCycleInput(req.body);

        if (validationError) {
            return res.status(400).json({
                success: false,
                message: validationError
            });
        }

        // Only allow fields that the user is permitted to update.
        const allowedFields = [
            "cycleStart",
            "cycleEnd",
            "bleedingDays",
            "ovulationDate",
            "cyclePhase",
            "notes"
        ];

        const updates = {};

        for (const field of allowedFields) {
            if (req.body[field] !== undefined) {
                updates[field] = req.body[field];
            }
        }

        const updatedStart = updates.cycleStart || cycle.cycleStart;

        const updatedEnd =
    updates.cycleEnd !== undefined
        ? updates.cycleEnd
        : cycle.cycleEnd;

if (updatedEnd) {
    const endDay = getUtcDayNumber(updatedEnd);
    const startDay = getUtcDayNumber(updatedStart);

    if (endDay < startDay) {
        return res.status(400).json({
            success: false,
            message: "Cycle end date must not be before cycle start date."
        });
    }

    if (endDay > getUtcDayNumber(new Date())) {
        return res.status(400).json({
            success: false,
            message: "Cycle end date cannot be in the future."
        });
    }
}
        const updatedStartDay = getUtcDayNumber(updatedStart);

        // Check for duplicate start dates.
        const duplicateCycle = await CycleHistory.findOne({
            user: req.user.id,
            _id: { $ne: cycle._id },
            cycleStart: {
                $gte: new Date(updatedStartDay * DAY_IN_MS),
                $lt: new Date((updatedStartDay + 1) * DAY_IN_MS)
            }
        });

        if (duplicateCycle) {
            return res.status(409).json({
                success: false,
                message: "Another cycle already exists with this start date."
            });
        }

        // Find the previous and next cycles.
        const previousCycle = await CycleHistory.findOne({
    user: req.user.id,
    _id: { $ne: cycle._id },
    cycleStart: { $lt: updatedStart }
}).sort({ cycleStart: -1 });

const nextCycle = await CycleHistory.findOne({
    user: req.user.id,
    _id: { $ne: cycle._id },
    cycleStart: { $gt: updatedStart }
}).sort({ cycleStart: 1 });

        let newCycleLength = null;

        if (previousCycle) {
            newCycleLength = calculateCycleLength(
                previousCycle.cycleStart,
                updatedStart
            );

            if (newCycleLength <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Cycle start date must be later than the previous cycle."
                });
            }
        }

        if (
            updates.bleedingDays &&
            newCycleLength !== null &&
            updates.bleedingDays > newCycleLength
        ) {
            return res.status(400).json({
                success: false,
                message: "Bleeding days cannot exceed the cycle length."
            });
        }

        // Recalculate the updated cycle.
        updates.cycleLength = newCycleLength;
        updates.isIrregular = isIrregularCycle(newCycleLength);

        Object.assign(cycle, updates);
        await cycle.save();

        // Changing this cycle's start date also changes the next
        // cycle's length because that interval starts here.
        if (nextCycle) {
            const nextLength = calculateCycleLength(
                cycle.cycleStart,
                nextCycle.cycleStart
            );

            nextCycle.cycleLength = nextLength;
            nextCycle.isIrregular = isIrregularCycle(nextLength);

            await nextCycle.save();
        }

        return res.status(200).json({
            success: true,
            message: "Cycle updated successfully.",
            data: cycle
        });

    } catch (error) {
        console.error("Update Cycle Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to update cycle.",
            error: error.message
        });
    }
};

// ==============================
// Current Cycle Phase
// ==============================

const DEFAULT_CYCLE_LENGTH_ASSUMPTION = 28;
const DEFAULT_PERIOD_LENGTH_ASSUMPTION = 5;
const LUTEAL_PHASE_LENGTH = 14;
const OVULATION_WINDOW_DAYS = 1;

function average(numbers) {
    return numbers.reduce((sum, number) => sum + number, 0) / numbers.length;
}

function standardDeviation(numbers) {
    if (numbers.length < 2) return 0;

    const mean = average(numbers);

    const variance =
        numbers.reduce(
            (sum, number) => sum + (number - mean) ** 2,
            0
        ) / numbers.length;

    return Math.sqrt(variance);
}

export function calculateCyclePhase({
    latestCycleStart,
    historicalCycleLengths = [],
    historicalBleedingDays = [],
    today = new Date()
}) {
    const cycleDay =
        Math.floor(
            (getUtcDayNumber(today) - getUtcDayNumber(latestCycleStart))
        ) + 1;

    const usedDefaultCycleLength = historicalCycleLengths.length === 0;
    const usedDefaultPeriodLength = historicalBleedingDays.length === 0;

    const avgCycleLength = usedDefaultCycleLength
        ? DEFAULT_CYCLE_LENGTH_ASSUMPTION
        : Math.round(average(historicalCycleLengths));

    const avgPeriodLength = usedDefaultPeriodLength
        ? DEFAULT_PERIOD_LENGTH_ASSUMPTION
        : Math.round(average(historicalBleedingDays));

    const rawOvulationDay = avgCycleLength - LUTEAL_PHASE_LENGTH;

    const ovulationDay = Math.min(
        Math.max(rawOvulationDay, avgPeriodLength + 1),
        avgCycleLength - 1
    );

    const ovulationWindowStart = ovulationDay - OVULATION_WINDOW_DAYS;
    const ovulationWindowEnd = ovulationDay + OVULATION_WINDOW_DAYS;

    let phase;

    if (cycleDay <= avgPeriodLength) {
        phase = "Menstrual";
    } else if (cycleDay < ovulationWindowStart) {
        phase = "Follicular";
    } else if (cycleDay <= ovulationWindowEnd) {
        phase = "Ovulation";
    } else {
        phase = "Luteal";
    }

    let confidence = 0.5;

    if (historicalCycleLengths.length >= 3) {
        confidence += 0.2;
    }

    if (
        historicalCycleLengths.length >= 2 &&
        standardDeviation(historicalCycleLengths) <= 3
    ) {
        confidence += 0.15;
    }

    const runningLong = cycleDay > avgCycleLength;

    if (runningLong) {
        confidence -= 0.2;
    }

    if (usedDefaultCycleLength) {
        confidence = Math.min(confidence, 0.4);
    }

    confidence = Math.max(0.3, Math.min(0.95, confidence));

    let explanation =
        `Estimated from cycle day ${cycleDay} of an assumed ` +
        `${avgCycleLength}-day cycle` +
        (usedDefaultCycleLength
            ? " (no cycle history yet, using a general default assumption)"
            : ` (based on the average of your last ${historicalCycleLengths.length} recorded cycle(s))`) +
        `, with ovulation estimated around day ${ovulationDay}.`;

    if (runningLong) {
        explanation +=
            " This cycle has already run longer than your typical length, " +
            "so this estimate may be less reliable.";
    }

    return {
        phase,
        cycleDay,
        confidence: Math.round(confidence * 100) / 100,
        estimatedCycleLength: avgCycleLength,
        estimatedPeriodLength: avgPeriodLength,
        estimatedOvulationDay: ovulationDay,
        explanation,
        note: "Estimated current cycle phase based on available cycle information. This is not a medical diagnosis."
    };
}

export const getCurrentPhase = async (req, res) => {
    try {
        const cycles = await CycleHistory.find({
            user: req.user.id
        }).sort({
            cycleStart: -1
        });

        if (!cycles.length) {
            return res.status(404).json({
                success: false,
                message: "No cycle history found. Add a cycle first."
            });
        }

        const latestCycle = cycles[0];

        // Exclude the latest cycle because its completed length
        // is not known until the next period is recorded.
        const historicalCycleLengths = cycles
            .slice(1)
            .map((cycle) => cycle.cycleLength)
            .filter(
                (value) =>
                    typeof value === "number" &&
                    Number.isFinite(value) &&
                    value >= MIN_CYCLE_LENGTH &&
                    value <= MAX_CYCLE_LENGTH
            );

        const historicalBleedingDays = cycles
            .map((cycle) => cycle.bleedingDays)
            .filter(
                (value) =>
                    typeof value === "number" &&
                    Number.isFinite(value) &&
                    value >= MIN_BLEEDING_DAYS &&
                    value <= MAX_BLEEDING_DAYS
            );

        const result = calculateCyclePhase({
            latestCycleStart: latestCycle.cycleStart,
            historicalCycleLengths,
            historicalBleedingDays,
            today: new Date()
        });

        return res.status(200).json({
            success: true,
            data: result
        });

    } catch (error) {
        console.error("Get Current Phase Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to calculate current cycle phase."
        });
    }
};

// ==============================
// Delete Cycle
// ==============================

export const deleteCycle = async (req, res) => {
    try {
        const cycle = await CycleHistory.findById(req.params.id);

        if (!cycle) {
            return res.status(404).json({
                success: false,
                message: "Cycle not found."
            });
        }

        if (cycle.user.toString() !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: "You are not authorized to delete this cycle."
            });
        }

        // Find the previous cycle.
const previousCycle = await CycleHistory.findOne({
    user: req.user.id,
    cycleStart: { $lt: cycle.cycleStart }
}).sort({ cycleStart: -1 });

// Find the next cycle.
const nextCycle = await CycleHistory.findOne({
    user: req.user.id,
    cycleStart: { $gt: cycle.cycleStart }
}).sort({ cycleStart: 1 });

// Delete current cycle.
await CycleHistory.findByIdAndDelete(req.params.id);

// Recalculate the next cycle's length.
if (nextCycle) {
    if (previousCycle) {
        const newLength = calculateCycleLength(
            previousCycle.cycleStart,
            nextCycle.cycleStart
        );

        nextCycle.cycleLength = newLength;
        nextCycle.isIrregular = isIrregularCycle(newLength);
    } else {
        nextCycle.cycleLength = null;
        nextCycle.isIrregular = false;
    }

    await nextCycle.save();
}

        return res.status(200).json({
            success: true,
            message: "Cycle deleted successfully."
        });

    } catch (error) {
        console.error("Delete Cycle Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to delete cycle."
        });
    }
};
