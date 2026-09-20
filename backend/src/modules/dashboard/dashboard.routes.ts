import { Router } from "express";
import { requireAuth, requireAdminOrManager } from "../../middleware/auth";
import * as controller from "./dashboard.controller";

const router = Router();

router.use(requireAuth);

router.get("/summary", requireAdminOrManager, controller.summary);
router.get("/board", controller.board);
router.get("/missing-reports", requireAdminOrManager, controller.missingReports);
router.get("/activity", requireAdminOrManager, controller.activity);
router.get("/analytics", requireAdminOrManager, controller.analytics);

export default router;
