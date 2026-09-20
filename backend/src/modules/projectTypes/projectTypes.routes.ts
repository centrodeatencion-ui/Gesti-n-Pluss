import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../middleware/auth";
import { asyncHandler } from "../../utils/httpError";
import { prisma } from "../../lib/prisma";
import { recordAudit } from "../audit/audit.service";

const router = Router();

router.use(requireAuth);

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    res.json({ projectTypes: await prisma.projectType.findMany({ where: { active: true }, orderBy: { name: "asc" } }) });
  })
);

const createSchema = z.object({ code: z.string().min(2), name: z.string().min(2), description: z.string().optional() });

router.post(
  "/",
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const body = createSchema.parse(req.body);
    const projectType = await prisma.projectType.create({ data: body });
    await recordAudit({ userId: req.user!.sub, action: "CREATE_PROJECT_TYPE", resourceType: "ProjectType", resourceId: projectType.id, ipAddress: req.ip });
    res.status(201).json({ projectType });
  })
);

export default router;
