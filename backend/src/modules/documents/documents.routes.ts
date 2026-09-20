import { Router } from "express";
import { requireAdminOrManager } from "../../middleware/auth";
import { uploadDocument } from "../../middleware/upload";
import * as controller from "./documents.controller";

const router = Router({ mergeParams: true });

router.get("/", controller.list);
router.get("/versions/:versionId/download", controller.download);

router.post("/", requireAdminOrManager, uploadDocument.single("file"), controller.create);
router.post("/:documentId/versions", requireAdminOrManager, uploadDocument.single("file"), controller.addVersion);
router.patch("/versions/:versionId", requireAdminOrManager, controller.updateVersionStatus);

export default router;
