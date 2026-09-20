import { Router } from "express";
import { requireAdminOrManager } from "../../middleware/auth";
import * as controller from "./obstacles.controller";

const router = Router({ mergeParams: true });

router.get("/", controller.list);
router.post("/", controller.create);
router.patch("/:obstacleId", requireAdminOrManager, controller.update);

export default router;
