import { Router } from "express";
import { requireAuth, requireAdminOrManager } from "../../middleware/auth";
import * as controller from "./dashboard.controller";
import { asyncHandler } from "../../utils/httpError";
import { starlinkBoard } from "../deliveryActs/process.service";

const router = Router();

router.use(requireAuth);

router.get("/summary", requireAdminOrManager, controller.summary);
router.get("/board", controller.board);
router.get("/missing-reports", requireAdminOrManager, controller.missingReports);
router.get("/activity", requireAdminOrManager, controller.activity);
router.get("/analytics", requireAdminOrManager, controller.analytics);
// Proceso Starlink: informe → Anexo I → hoja de entrega, con el paso y avance de cada proyecto.
router.get(
  "/starlink",
  requireAdminOrManager,
  asyncHandler(async (_req, res) => {
    res.json(await starlinkBoard());
  })
);

export default router;
