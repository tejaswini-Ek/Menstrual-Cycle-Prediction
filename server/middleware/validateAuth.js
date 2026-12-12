export const CONSENT_VERSION = "1";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isNumberInRange = (value, min, max) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max;

const fail = (res, message) =>
    res.status(400).json({ success: false, message });

// Checks the sign-up body before the controller runs.
// Only fields the app actually uses are allowed through; anything else
// (for example "role" or "isAdmin") is dropped.
export const validateRegister = (req, res, next) => {
    const body = req.body;

    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return fail(res, "Invalid request body.");
    }

    const { fullName, email, password } = body;

    if (
        typeof fullName !== "string" ||
        fullName.trim().length < 1 ||
        fullName.trim().length > 100
    ) {
        return fail(res, "Name must be 1 to 100 characters.");
    }

    if (
        typeof email !== "string" ||
        email.length > 254 ||
        !EMAIL.test(email.trim())
    ) {
        return fail(res, "Please provide a valid email address.");
    }

    if (
        typeof password !== "string" ||
        password.length < 8 ||
        password.length > 128
    ) {
        return fail(res, "Password must be 8 to 128 characters long.");
    }

    // Age is optional, but if sent it must be a sensible number.
    if (body.age !== undefined && !isNumberInRange(body.age, 10, 60)) {
        return fail(res, "Age must be a number between 10 and 60.");
    }

    if (body.height !== undefined && !isNumberInRange(body.height, 100, 250)) {
        return fail(res, "Height must be between 100 and 250 cm.");
    }

    if (body.weight !== undefined && !isNumberInRange(body.weight, 20, 300)) {
        return fail(res, "Weight must be between 20 and 300 kg.");
    }

    // Consent must be given explicitly. The time is set by the server.
    const consent = body.consent;

    if (
        !consent ||
        typeof consent !== "object" ||
        consent.healthData !== true ||
        consent.predictions !== true
    ) {
        return fail(
            res,
            "Please accept the privacy and consent information before creating an account."
        );
    }

    const allowed = [
        "fullName", "email", "password", "age", "height", "weight",
        "lastPeriodDate", "averageCycleLength", "bloodGroup",
        "hasPCOS", "hasThyroid", "medicalHistory", "emergencyContact", "consent"
    ];

    req.body = Object.fromEntries(
        Object.entries(body).filter(([key]) => allowed.includes(key))
    );

    req.body.consent = {
        healthData: true,
        predictions: true,
        acceptedAt: new Date(),
        version: CONSENT_VERSION
    };

    return next();
};

// Login: only checks the types so odd objects like {"$gt": ""} never
// reach the database query.
export const validateLogin = (req, res, next) => {
    const { email, password } = req.body || {};

    if (typeof email !== "string" || typeof password !== "string") {
        return fail(res, "Please provide email and password.");
    }

    if (email.length > 254 || password.length > 128) {
        return fail(res, "Email or password is too long.");
    }

    return next();
};