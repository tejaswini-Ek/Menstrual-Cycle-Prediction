// Pure helper functions for the prediction feedback loop (step C2).
// No database access here, so they are easy to test.

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

// An actual date further than this from the predicted date is treated as a
// typing mistake. This is a design choice, not a measured value.
export const MAX_DISTANCE_FROM_PREDICTION_DAYS = 90;

// Below this many recorded results the summary carries a "small sample" note.
export const SMALL_SAMPLE_LIMIT = 5;

// Parse "YYYY-MM-DD" into a UTC-midnight Date. Returns null if invalid
// (wrong format, or a date that does not exist such as 2026-02-30).
export const parseDateOnly = (value) => {
    if (typeof value !== "string" || !DATE_ONLY.test(value)) {
        return null;
    }

    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));

    if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day
    ) {
        return null;
    }

    return date;
};

export const utcDayNumber = (date) =>
    Math.floor(
        Date.UTC(
            date.getUTCFullYear(),
            date.getUTCMonth(),
            date.getUTCDate()
        ) / DAY_MS
    );

// Returns an error message, or null when the date is acceptable.
export const validateActualDate = (actualDate, predictedDate, now = new Date()) => {
    if (utcDayNumber(actualDate) > utcDayNumber(now)) {
        return "The actual period date cannot be in the future.";
    }

    const distance = Math.abs(
        utcDayNumber(actualDate) - utcDayNumber(predictedDate)
    );

    if (distance > MAX_DISTANCE_FROM_PREDICTION_DAYS) {
        return (
            "That date is more than " +
            `${MAX_DISTANCE_FROM_PREDICTION_DAYS} days away from the ` +
            "predicted date. Please check it."
        );
    }

    return null;
};

// predictionError: whole days, actual minus predicted.
//   positive = period started later than predicted
//   negative = period started earlier than predicted
// withinWindow: true/false, or null when the prediction has no window.
export const computeFeedback = (predictedDate, range, actualDate) => {
    const predictionError =
        utcDayNumber(actualDate) - utcDayNumber(predictedDate);

    let withinWindow = null;

    if (range?.earliest && range?.latest) {
        const actual = utcDayNumber(actualDate);
        withinWindow =
            actual >= utcDayNumber(new Date(range.earliest)) &&
            actual <= utcDayNumber(new Date(range.latest));
    }

    return { predictionError, withinWindow };
};

export const describeError = (predictionError) => {
    if (predictionError === 0) {
        return "Your period started on the predicted date.";
    }

    const days = Math.abs(predictionError);
    const unit = days === 1 ? "day" : "days";

    return predictionError > 0
        ? `Your period started ${days} ${unit} later than predicted.`
        : `Your period started ${days} ${unit} earlier than predicted.`;
};

const round = (value, places) => {
    const factor = 10 ** places;
    return Math.round(value * factor) / factor;
};

const median = (sorted) => {
    const middle = Math.floor(sorted.length / 2);

    return sorted.length % 2
        ? sorted[middle]
        : (sorted[middle - 1] + sorted[middle]) / 2;
};

// Summary of one user's own recorded results. Returns null when there are
// none: nothing is ever estimated or filled in.
export const summarizeFeedback = (items) => {
    const valid = items.filter((item) => Number.isFinite(item?.predictionError));

    if (valid.length === 0) {
        return null;
    }

    const absolute = valid
        .map((item) => Math.abs(item.predictionError))
        .sort((a, b) => a - b);

    const share = (limit) =>
        round(
            (absolute.filter((value) => value <= limit).length / absolute.length) * 100,
            1
        );

    const withWindow = valid.filter((item) => typeof item.withinWindow === "boolean");

    return {
        recordedResults: valid.length,
        meanAbsoluteErrorDays: round(
            absolute.reduce((sum, value) => sum + value, 0) / absolute.length,
            2
        ),
        medianAbsoluteErrorDays: median(absolute),
        within1DayPct: share(1),
        within2DaysPct: share(2),
        within3DaysPct: share(3),
        // Average signed error: positive means periods tend to start later
        // than predicted, negative means earlier.
        meanSignedErrorDays: round(
            valid.reduce((sum, item) => sum + item.predictionError, 0) / valid.length,
            2
        ),
        withinWindowPct: withWindow.length
            ? round(
                (withWindow.filter((item) => item.withinWindow).length /
                    withWindow.length) * 100,
                1
            )
            : null,
        resultsWithWindow: withWindow.length
    };
};