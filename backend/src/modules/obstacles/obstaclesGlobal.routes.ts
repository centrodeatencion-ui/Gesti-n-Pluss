import { Router } from "express";
import { requireAuth, requireAdminOrManager } from "../../middleware/auth";
import * as controller from "./obstacles.controller";

const router = Router();

router.get("/open", requireAuth, requireAdminOrManager, controller.listOpen);

export default router;
