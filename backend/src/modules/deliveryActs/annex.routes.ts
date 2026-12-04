import { Router, Request, Response } from "express";
import { requireAdminOrManager, requireRole } from "../../middleware/auth";
import { asyncHandler } from "../../utils/httpError";
import { recordAudit } from "../audit/audit.service";
import * as service from "./annex.service";
import { physicalSignSchema, uploadSignedScan } from "./physicalSign";

/**
 * Anexo I del proyecto (paso 2 del proceso Starlink). Montado en /api/projects/:id/annex.
 * Lo ven administración y gerencia; lo llena, completa y envía un administrador.
 */
const router = Router({ mergeParams: true });
const p = (req: Request) => req.params as Record<string, string>;
const admin = requireRole("ADMIN");

router.use(requireAdminOrManager);

router.get(
  "/",
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await service.getAnnex(p(req).id));
  })
);

router.post(
  "/",
  admin,
  asyncHandler(async (req: Request, res: Response) => {
    const annex = await service.createAnnex(p(req).id, service.saveAnnexSchema.parse(req.body), req.user!.sub);
    await recordAudit({ userId: req.user!.sub, action: "CREATE_ANNEX", resourceType: "ServiceAnnex", resourceId: annex.id, ipAddress: req.ip });
    res.status(201).json({ annex });
  })
);

router.patch(
  "/",
  admin,
  asyncHandler(async (req: Request, res: Response) => {
    const annex = await service.updateAnnex(p(req).id, service.saveAnnexSchema.parse(req.body));
    await recordAudit({ userId: req.user!.sub, action: "UPDATE_ANNEX", resourceType: "ServiceAnnex", resourceId: annex.id, ipAddress: req.ip });
    res.json({ annex });
  })
);

router.post(
  "/complete",
  admin,
  asyncHandler(async (req: Request, res: Response) => {
    const annex = await service.completeAnnex(p(req).id, req.user!.sub);
    await recordAudit({ userId: req.user!.sub, action: "COMPLETE_ANNEX", resourceType: "ServiceAnnex", resourceId: annex.id, ipAddress: req.ip });
    res.json({ annex });
  })
);

router.post(
  "/reopen",
  admin,
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ annex: await service.reopenAnnex(p(req).id) });
  })
);

router.post(
  "/send",
  admin,
  asyncHandler(async (req: Request, res: Response) => {
    const body = service.sendAnnexSchema.parse(req.body);
    const annex = await service.sendAnnex(p(req).id, body, req.user!.sub);
    await recordAudit({ userId: req.user!.sub, action: "SEND_ANNEX", resourceType: "ServiceAnnex", resourceId: annex.id, ipAddress: req.ip, metadata: { to: body.to, cc: body.cc } });
    res.json({ annex });
  })
);

router.post(
  "/cancel-send",
  admin,
  asyncHandler(async (req: Request, res: Response) => {
    const annex = await service.cancelAnnexSend(p(req).id);
    await recordAudit({ userId: req.user!.sub, action: "CANCEL_ANNEX_SEND", resourceType: "ServiceAnnex", resourceId: annex.id, ipAddress: req.ip });
    res.json({ annex });
  })
);

router.post(
  "/physical-sign",
  admin,
  uploadSignedScan.array("files", 10),
  asyncHandler(async (req: Request, res: Response) => {
    const body = physicalSignSchema.parse(req.body);
    const annex = await service.signAnnexPhysically(p(req).id, body, req.files as Express.Multer.File[], req.user!.sub);
    await recordAudit({ userId: req.user!.sub, action: "SIGN_ANNEX_PHYSICAL", resourceType: "ServiceAnnex", resourceId: annex.id, ipAddress: req.ip, metadata: { signedName: body.signedName } });
    res.json({ annex });
  })
);

router.get(
  "/pdf",
  asyncHandler(async (req: Request, res: Response) => {
    const { buffer, fileName } = await service.annexPdfForProject(p(req).id, req.query.print === "1");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `${req.query.inline ? "inline" : "attachment"}; filename="${fileName}"`);
    res.setHeader("Cache-Control", "no-store");
    res.send(buffer);
  })
);

export default router;
