import bcrypt from "bcryptjs";

import User from "../models/User.js";
import CycleHistory from "../models/CycleHistory.js";
import DailyLog from "../models/DailyLog.js";
import Prediction from "../models/Prediction.js";
import Anomaly from "../models/Anomaly.js";
import ChatHistory from "../models/ChatHistory.js";
import MedicalRecord from "../models/MedicalRecord.js";
import Notification from "../models/Notification.js";

// Every collection that stores data belonging to a user.
const USER_DATA_MODELS = [
    CycleHistory,
    DailyLog,
    Prediction,
    Anomaly,
    ChatHistory,
    MedicalRecord,
    Notification
];

// GET /api/account/export
// Sends the logged-in user's own data as a downloadable JSON file.
export const exportMyData = async (req, res) => {
    try {
        const userId = req.user.id;

        const [user, cycles, dailyLogs, predictions] = await Promise.all([
            User.findById(userId).select("-password").lean(),
            CycleHistory.find({ user: userId }).sort({ cycleStart: 1 }).lean(),
            DailyLog.find({ user: userId }).sort({ date: 1 }).lean(),
            Prediction.find({ user: userId }).sort({ createdAt: 1 }).lean()
        ]);

        const stamp = new Date().toISOString().slice(0, 10);

        res.setHeader(
            "Content-Disposition",
            `attachment; filename="cyclecare-my-data-${stamp}.json"`
        );

        return res.status(200).json({
            exportedAt: new Date().toISOString(),
            note:
                "This file contains the information stored for your " +
                "account. Predictions are estimates, not a diagnosis.",
            profile: user,
            cycles,
            dailyLogs,
            predictions
        });
    } catch (error) {
        console.error("Export Data Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to export your data."
        });
    }
};

// DELETE /api/account
// Body: { "password": "..." }
// Permanently deletes the account and everything stored for it.
export const deleteMyAccount = async (req, res) => {
    try {
        const { password } = req.body || {};

        if (typeof password !== "string" || !password) {
            return res.status(400).json({
                success: false,
                message: "Please enter your password to delete your account."
            });
        }

        const user = await User.findById(req.user.id).select("+password");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "Account not found."
            });
        }

        const matches = await bcrypt.compare(password, user.password);

        if (!matches) {
            return res.status(401).json({
                success: false,
                message: "That password is not correct."
            });
        }

        // Delete the user's records first, the account last, so a failure
        // part-way never leaves records without an owner they can reach.
        await Promise.all(
            USER_DATA_MODELS.map((Model) => Model.deleteMany({ user: user._id }))
        );

        await User.deleteOne({ _id: user._id });

        return res.status(200).json({
            success: true,
            message: "Your account and all of its data have been deleted."
        });
    } catch (error) {
        console.error("Delete Account Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to delete your account."
        });
    }
};