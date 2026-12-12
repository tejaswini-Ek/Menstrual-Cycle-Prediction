import express from "express";

import {
    registerUser,
    loginUser,
    getRegistrationStatus,
    getMe,
    updateProfile
} from "../controllers/authController.js";

import protect from "../middleware/authMiddleware.js";
import { authLimiter } from "../middleware/security.js";
import { validateRegister, validateLogin } from "../middleware/validateAuth.js";

const router = express.Router();

router.get("/status", getRegistrationStatus);
router.post("/register", authLimiter, validateRegister, registerUser);
router.post("/login", authLimiter, validateLogin, loginUser);

router.get("/me", protect, getMe);
router.get("/profile", protect, getMe);

router.put("/profile", protect, updateProfile);

export default router;