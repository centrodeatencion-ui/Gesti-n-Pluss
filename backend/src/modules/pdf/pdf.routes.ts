import { Router } from "express";
import { requireAdminOrManager } from "../../middleware/auth";
import * as controller from "./pdf.controller";

const router = Router({ mergeParams: true });

router.get("/daily/:reportId", controller.dailyReport);
router.get("/executive", requireAdminOrManager, controller.executive);
router.get("/historical", requireAdminOrManager, controller.historical);
router.get("/executive/ai-preview", requireAdminOrManager, controller.aiSummaryPreview);
router.post("/executive/send", requireAdminOrManager, controller.sendToClient);

export default router;
