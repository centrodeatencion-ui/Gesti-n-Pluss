import { Router } from "express";
import { requireAuth, requireAdminOrManager } from "../../middleware/auth";
import * as controller from "./vehicles.controller";

const router = Router();

router.use(requireAuth, requireAdminOrManager);

router.get("/", controller.list);
router.get("/summary", controller.summary);
router.post("/", controller.create);
router.patch("/:id", controller.update);
router.post("/:id/archive", controller.archive);
router.post("/:id/unarchive", controller.unarchive);
router.get("/:id/history", controller.history);
router.post("/:id/assign", controller.assign);
router.delete("/:id/assignments/:assignmentId", controller.unassign);

export default router;
