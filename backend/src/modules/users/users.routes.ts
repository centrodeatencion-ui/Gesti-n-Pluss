import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth";
import * as controller from "./users.controller";

const router = Router();

router.use(requireAuth, requireRole("ADMIN"));

router.get("/", controller.list);
router.post("/", controller.create);
router.patch("/:id", controller.update);
router.post("/:id/reset-password", controller.resetPassword);

export default router;
