import express from "express";

import protect from "../middleware/authMiddleware.js";
import { validateObjectIdParam } from "../middleware/validateObjectId.js";

import {

addDailyLog,
getAllLogs,
getTodayLog,
getLogById,
getStressIntelligence,
updateLog,
deleteLog

} from "../controllers/logController.js";

const router=express.Router();

router.param("id", validateObjectIdParam);

router.post("/",protect,addDailyLog);

router.get("/",protect,getAllLogs);

router.get("/today",protect,getTodayLog);

router.get("/stress-intelligence",protect,getStressIntelligence);

router.get("/:id",protect,getLogById);

router.put("/:id",protect,updateLog);

router.delete("/:id",protect,deleteLog);

export default router;