import { Router } from "express";
import { requireAuth, requireRole, requireAdminOrManager, requireSuperAdmin } from "../../middleware/auth";
import * as controller from "./projects.controller";
import phasesRoutes from "../phases/phases.routes";
import dailyReportsRoutes from "../dailyReports/dailyReports.routes";
import obstaclesRoutes from "../obstacles/obstacles.routes";
import documentsRoutes from "../documents/documents.routes";
import pdfRoutes from "../pdf/pdf.routes";
import workReportsRoutes from "../workReports/workReports.routes";
import deliveryActsRoutes from "../deliveryActs/deliveryActs.routes";
import annexRoutes from "../deliveryActs/annex.routes";

const router = Router();

router.use(requireAuth);

router.get("/", controller.list);
router.get("/:id", controller.get);
router.get("/:id/history", controller.history);
router.get("/:id/assignments", controller.listAssignments);

router.post("/", requireRole("ADMIN"), controller.create);
router.patch("/:id", requireRole("ADMIN"), controller.update);
router.put("/:id/financial", requireRole("ADMIN"), controller.updateFinancial);
router.post("/:id/archive", requireRole("ADMIN"), controller.archive);
router.post("/:id/unarchive", requireRole("ADMIN"), controller.unarchive);
router.delete("/:id", requireSuperAdmin, controller.remove);

router.post("/:id/status", requireAdminOrManager, controller.changeStatus);
router.post("/:id/pause", requireAdminOrManager, controller.pause);
router.post("/:id/resume", requireAdminOrManager, controller.resume);

router.post("/:id/assignments", requireAdminOrManager, controller.assign);
router.delete("/:id/assignments/:assignmentId", requireAdminOrManager, controller.unassign);

router.use("/:id/phases", phasesRoutes);
router.use("/:id/daily-reports", dailyReportsRoutes);
router.use("/:id/obstacles", obstaclesRoutes);
router.use("/:id/documents", documentsRoutes);
router.use("/:id/pdf", pdfRoutes);
router.use("/:id/work-reports", workReportsRoutes);
router.use("/:id/delivery-acts", deliveryActsRoutes);
router.use("/:id/annex", annexRoutes);
router.get("/:id/process", controller.processStatus);

export default router;
