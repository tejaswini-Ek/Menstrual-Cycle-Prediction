import express from "express";

import protect from "../middleware/authMiddleware.js";
import { validateObjectIdParam } from "../middleware/validateObjectId.js";

import {

    addCycle,

    getAllCycles,

    getLatestCycle,

    getCurrentPhase,

    getCycleById,

    updateCycle,

    deleteCycle

} from "../controllers/CycleController.js";

const router = express.Router();

router.param("id", validateObjectIdParam);

router.post("/", protect, addCycle);

router.get("/", protect, getAllCycles);

router.get("/latest", protect, getLatestCycle);

router.get("/current-phase", protect, getCurrentPhase);

router.get("/:id", protect, getCycleById);

router.put("/:id", protect, updateCycle);

router.delete("/:id", protect, deleteCycle);

export default router;