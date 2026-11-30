import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth";
import * as controller from "./dailyReports.controller";

/** Rutas de reportes del técnico que no dependen de un proyecto concreto. */
const router = Router();

router.get("/corrections", requireAuth, requireRole("TECHNICIAN"), controller.myCorrections);

export default router;
