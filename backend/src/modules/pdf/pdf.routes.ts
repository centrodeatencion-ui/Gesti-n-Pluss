import { Router } from "express";
import { requireAdminOrManager } from "../../middleware/auth";
import * as controller from "./pdf.controller";

const router = Router({ mergeParams: true });

router.get("/daily/:reportId", controller.dailyReport);
router.get("/historical", requireAdminOrManager, controller.historical);
// 24/11/2026: se retiró el "reporte ejecutivo con IA" (executive, ai-preview, send). Lo reemplazan los
// informes de avance y final de /work-reports.

export default router;
