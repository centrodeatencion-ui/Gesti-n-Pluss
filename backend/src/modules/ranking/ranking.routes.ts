import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import * as controller from "./ranking.controller";

const router = Router();

router.use(requireAuth);

router.get("/me", controller.myScore);
router.get("/me/events", controller.myEvents);
router.get("/monthly", controller.monthly);

export default router;
