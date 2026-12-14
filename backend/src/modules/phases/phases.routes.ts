import { Router } from "express";
import { requireAdminOrManager } from "../../middleware/auth";
import * as controller from "./phases.controller";

const router = Router({ mergeParams: true });

router.get("/", controller.list);
router.post("/apply-template", requireAdminOrManager, controller.applyTemplate);
router.post("/", requireAdminOrManager, controller.create);
router.put("/percents", requireAdminOrManager, controller.setPercents);
router.patch("/:phaseId", requireAdminOrManager, controller.update);
router.delete("/:phaseId", requireAdminOrManager, controller.remove);

export default router;
