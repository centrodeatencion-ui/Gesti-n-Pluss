import { Router } from "express";
import { requireAuth, requireAdminOrManager } from "../../middleware/auth";
import * as controller from "./clients.controller";
import clientLogoRoutes from "./clientLogo.routes";

const router = Router();

router.use(requireAuth, requireAdminOrManager);

router.get("/", controller.list);
router.get("/:id", controller.get);
router.post("/", controller.create);
router.patch("/:id", controller.update);
router.post("/:id/contacts", controller.addContact);
router.patch("/:id/contacts/:contactId", controller.updateContact);
router.delete("/:id/contacts/:contactId", controller.deleteContact);
router.post("/:id/archive", controller.archive);
router.post("/:id/unarchive", controller.unarchive);
router.use("/:id/logo", clientLogoRoutes);

export default router;
