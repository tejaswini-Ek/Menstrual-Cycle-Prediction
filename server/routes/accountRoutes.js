import express from "express";

import protect from "../middleware/authMiddleware.js";
import { authLimiter } from "../middleware/security.js";
import {
    deleteMyAccount,
    exportMyData
} from "../controllers/accountController.js";

const router = express.Router();

router.get("/export", protect, exportMyData);

// Same strict limit as login, because this checks a password.
router.delete("/", protect, authLimiter, deleteMyAccount);

export default router;