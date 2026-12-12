import helmet from "helmet";
import rateLimit from "express-rate-limit";

// Sets safe default HTTP headers (no sniffing, no framing, etc.).
export const securityHeaders = helmet();

const tooMany = (message) => ({
    success: false,
    message
});

// Whole API: generous, only stops runaway scripts.
export const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 600,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: tooMany("Too many requests. Please wait a few minutes and try again.")
});

// Login and registration: strict, to slow down password guessing.
export const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: tooMany("Too many login or sign-up attempts. Please try again in 15 minutes.")
});

// Prediction runs a Python process, so it is the most expensive route.
export const predictionLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 10,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: tooMany("Too many prediction requests. Please wait a minute.")
});