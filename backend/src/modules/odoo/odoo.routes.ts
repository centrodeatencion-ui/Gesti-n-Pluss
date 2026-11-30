import { Router, Request, Response } from "express";
import { z } from "zod";
import { requireAuth, requireRole, requireAdminOrManager } from "../../middleware/auth";
import { asyncHandler } from "../../utils/httpError";
import { recordAudit } from "../audit/audit.service";
import * as service from "./odoo.service";

const router = Router();
router.use(requireAuth);

// Los presupuestos son información financiera: los técnicos no la ven (igual que la pestaña Finanzas).
const listSchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    state: z.enum(["draft", "sent", "sale", "cancel"]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();
const orderIdSchema = z.coerce.number().int().positive();
const linkSchema = z.object({ projectId: z.string().min(1) }).strict();

router.get(
  "/status",
  requireAdminOrManager,
  asyncHandler(async (_req: Request, res: Response) => {
    res.json(await service.getStatus());
  })
);

router.get(
  "/quotations",
  requireAdminOrManager,
  asyncHandler(async (req: Request, res: Response) => {
    const q = listSchema.parse(req.query);
    const result = await service.listQuotations({ q: q.q || undefined, state: q.state, limit: q.pageSize, offset: (q.page - 1) * q.pageSize });
    res.json({ ...result, page: q.page, pageSize: q.pageSize });
  })
);

router.get(
  "/quotations/:orderId",
  requireAdminOrManager,
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ quotation: await service.getQuotation(orderIdSchema.parse(req.params.orderId)) });
  })
);

router.post(
  "/quotations/:orderId/link",
  requireRole("ADMIN"),
  asyncHandler(async (req: Request, res: Response) => {
    const orderId = orderIdSchema.parse(req.params.orderId);
    const { projectId } = linkSchema.parse(req.body);
    const result = await service.linkQuotationToProject(orderId, projectId);
    await recordAudit({
      userId: req.user!.sub,
      action: "LINK_ODOO_QUOTATION",
      resourceType: "Project",
      resourceId: projectId,
      ipAddress: req.ip,
      metadata: { odooOrderId: orderId, number: result.quotation.number },
    });
    res.json(result);
  })
);

router.post(
  "/quotations/:orderId/import-client",
  requireRole("ADMIN"),
  asyncHandler(async (req: Request, res: Response) => {
    const orderId = orderIdSchema.parse(req.params.orderId);
    const result = await service.importClientFromQuotation(orderId);
    if (result.created) {
      await recordAudit({
        userId: req.user!.sub,
        action: "IMPORT_ODOO_CLIENT",
        resourceType: "Client",
        resourceId: result.client.id,
        ipAddress: req.ip,
        metadata: { odooOrderId: orderId, odooPartnerId: result.client.odooPartnerId },
      });
    }
    res.status(result.created ? 201 : 200).json(result);
  })
);

router.post(
  "/projects/:projectId/unlink",
  requireRole("ADMIN"),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await service.unlinkQuotation(req.params.projectId);
    if (result.unlinked) {
      await recordAudit({ userId: req.user!.sub, action: "UNLINK_ODOO_QUOTATION", resourceType: "Project", resourceId: req.params.projectId, ipAddress: req.ip });
    }
    res.json(result);
  })
);

router.post(
  "/sync",
  requireAdminOrManager,
  asyncHandler(async (req: Request, res: Response) => {
    const projectId = typeof req.body?.projectId === "string" ? req.body.projectId : undefined;
    res.json(await service.syncLinked(projectId));
  })
);

export default router;
