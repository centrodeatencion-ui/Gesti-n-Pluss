import { Router } from "express";
import { requireRole, requireAdminOrManager } from "../../middleware/auth";
import { uploadPhotos as uploadPhotosMiddleware } from "../../middleware/upload";
import * as controller from "./dailyReports.controller";

const router = Router({ mergeParams: true });

router.get("/", controller.list);
router.get("/today", requireRole("TECHNICIAN"), controller.getToday);
router.get("/:reportId", controller.get);
router.get("/photos/:photoId/file", controller.getPhotoFile);

router.post("/", requireRole("TECHNICIAN"), controller.saveDraft);
router.put("/:reportId", requireRole("TECHNICIAN"), controller.updateDraft);
router.post("/:reportId/submit", requireRole("TECHNICIAN"), controller.submit);
router.post("/:reportId/validate", requireAdminOrManager, controller.validate);
router.post("/:reportId/request-correction", requireAdminOrManager, controller.requestCorrection);

router.post("/:reportId/photos", requireRole("TECHNICIAN"), uploadPhotosMiddleware.array("photos", 10), controller.uploadPhotos);
router.delete("/:reportId/photos/:photoId", requireRole("TECHNICIAN"), controller.deletePhoto);

export default router;
