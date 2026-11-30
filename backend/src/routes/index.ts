import { Router } from "express";
import authRoutes from "../modules/auth/auth.routes";
import usersRoutes from "../modules/users/users.routes";
import clientsRoutes from "../modules/clients/clients.routes";
import projectsRoutes from "../modules/projects/projects.routes";
import projectTypesRoutes from "../modules/projectTypes/projectTypes.routes";
import phaseTemplatesRoutes from "../modules/phases/phaseTemplates.routes";
import dashboardRoutes from "../modules/dashboard/dashboard.routes";
import rankingRoutes from "../modules/ranking/ranking.routes";
import notificationsRoutes from "../modules/notifications/notifications.routes";
import obstaclesGlobalRoutes from "../modules/obstacles/obstaclesGlobal.routes";
import settingsRoutes from "../modules/settings/settings.routes";
import auditRoutes from "../modules/audit/audit.routes";
import searchRoutes from "../modules/search/search.routes";
import vehiclesRoutes from "../modules/vehicles/vehicles.routes";
import myReportsRoutes from "../modules/dailyReports/myReports.routes";
import odooRoutes from "../modules/odoo/odoo.routes";

const router = Router();

router.use("/auth", authRoutes);
router.use("/users", usersRoutes);
router.use("/clients", clientsRoutes);
router.use("/projects", projectsRoutes);
router.use("/project-types", projectTypesRoutes);
router.use("/phase-templates", phaseTemplatesRoutes);
router.use("/dashboard", dashboardRoutes);
router.use("/ranking", rankingRoutes);
router.use("/notifications", notificationsRoutes);
router.use("/obstacles", obstaclesGlobalRoutes);
router.use("/settings", settingsRoutes);
router.use("/audit", auditRoutes);
router.use("/search", searchRoutes);
router.use("/vehicles", vehiclesRoutes);
router.use("/my-reports", myReportsRoutes);
router.use("/odoo", odooRoutes);

export default router;
