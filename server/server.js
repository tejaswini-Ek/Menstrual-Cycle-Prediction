import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";

import connectDB from "./config/db.js";
import authRoutes from "./routes/authRoutes.js";
import logRoutes from "./routes/logRoutes.js";
import cycleRoutes from "./routes/CycleRoutes.js";
import predictionRoutes from "./routes/predictionRoutes.js";
import recommendationRoutes from "./routes/recommendationRoutes.js";
import accountRoutes from "./routes/accountRoutes.js";
import { securityHeaders, apiLimiter } from "./middleware/security.js";
import { notFound, errorHandler } from "./middleware/errorMiddleware.js";

const app = express();

// Middleware
app.use(securityHeaders);
app.use(cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173",
    credentials: true
}));

app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

// Health check
app.get("/", (req, res) => {
    res.status(200).json({
        success: true,
        message: "Menstrual Health API is running"
    });
});

// API routes
app.use("/api", apiLimiter);
app.use("/api/auth", authRoutes);
app.use("/api/logs", logRoutes);
app.use("/api/cycles", cycleRoutes);
app.use("/api/predictions", predictionRoutes);
app.use("/api/recommendations", recommendationRoutes);
app.use("/api/account", accountRoutes);

// 404 handler and global error handler
app.use(notFound);
app.use(errorHandler);

// Start server only after database connection
const startServer = async () => {
    try {
        if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
            throw new Error(
                "JWT_SECRET is missing or too short (use at least 16 characters)"
            );
        }

        await connectDB();

        const PORT = process.env.PORT || 5000;

        app.listen(PORT, () => {
            console.log(`Server running on port ${PORT}`);
        });
    } catch (error) {
        console.error("Failed to start server:", error.message);
        process.exit(1);
    }
};

startServer();