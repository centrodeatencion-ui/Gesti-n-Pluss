import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth";
import { asyncHandler } from "../../utils/httpError";
import * as service from "./phases.service";
import { createPhaseTemplateSchema } from "./phases.validators";
import { recordAudit } from "../audit/audit.service";

const router = Router();

router.use(requireAuth);

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    res.json({ templates: await service.listTemplates() });
  })
);

router.post(
  "/",
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const body = createPhaseTemplateSchema.parse(req.body);
    const template = await service.createTemplate(body);
    await recordAudit({ userId: req.user!.sub, action: "CREATE_PHASE_TEMPLATE", resourceType: "PhaseTemplate", resourceId: template.id, ipAddress: req.ip });
    res.status(201).json({ template });
  })
);

export default router;
