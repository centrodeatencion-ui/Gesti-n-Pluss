import { Router } from "express";
import { requireAuth, requireAdminOrManager } from "../../middleware/auth";
import * as controller from "./clients.controller";

const router = Router();

router.use(requireAuth, requireAdminOrManager);

router.get("/", controller.list);
router.get("/:id", controller.get);
router.post("/", controller.create);
router.patch("/:id", controller.update);
router.post("/:id/contacts", controller.addContact);
router.post("/:id/archive", controller.archive);
router.post("/:id/unarchive", controller.unarchive);

export default router;
