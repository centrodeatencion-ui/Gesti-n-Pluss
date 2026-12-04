import { Router, Request, Response } from "express";
import { requireAdminOrManager, requireRole } from "../../middleware/auth";
import { asyncHandler } from "../../utils/httpError";
import { recordAudit } from "../audit/audit.service";
import * as service from "./deliveryActs.service";
import { physicalSignSchema, uploadSignedScan } from "./physicalSign";

/** Actas de entrega y aceptación. Montado en /api/projects/:id/delivery-acts (administración y gerencia). */
const router = Router({ mergeParams: true });
const p = (req: Request) => req.params as Record<string, string>;

router.use(requireAdminOrManager);

router.get(
  "/",
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ acts: await service.listActs(p(req).id) });
  })
);

router.get(
  "/defaults",
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ defaults: await service.actDefaults(p(req).id) });
  })
);

router.post(
  "/",
  asyncHandler(async (req: Request, res: Response) => {
    const body = service.createActSchema.parse(req.body);
    const act = await service.createAct(p(req).id, body, req.user!.sub);
    await recordAudit({ userId: req.user!.sub, action: "CREATE_DELIVERY_ACT", resourceType: "DeliveryAct", resourceId: act.id, ipAddress: req.ip });
    res.status(201).json({ act });
  })
);

router.get(
  "/:actId",
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ act: await service.getAct(p(req).id, p(req).actId) });
  })
);

router.patch(
  "/:actId",
  asyncHandler(async (req: Request, res: Response) => {
    const body = service.updateActSchema.parse(req.body);
    const act = await service.updateAct(p(req).id, p(req).actId, body);
    await recordAudit({ userId: req.user!.sub, action: "UPDATE_DELIVERY_ACT", resourceType: "DeliveryAct", resourceId: act.id, ipAddress: req.ip });
    res.json({ act });
  })
);

router.delete(
  "/:actId",
  requireRole("ADMIN"),
  asyncHandler(async (req: Request, res: Response) => {
    await service.archiveAct(p(req).id, p(req).actId);
    await recordAudit({ userId: req.user!.sub, action: "ARCHIVE_DELIVERY_ACT", resourceType: "DeliveryAct", resourceId: p(req).actId, ipAddress: req.ip });
    res.status(204).end();
  })
);

router.post(
  "/:actId/plus-signature",
  asyncHandler(async (req: Request, res: Response) => {
    const body = service.plusSignatureSchema.parse(req.body);
    res.json({ act: await service.setPlusSignature(p(req).id, p(req).actId, body) });
  })
);

router.get(
  "/:actId/plus-signature/:who",
  asyncHandler(async (req: Request, res: Response) => {
    const file = await service.plusSignatureFile(p(req).id, p(req).actId, p(req).who);
    if (!file) return res.status(404).end();
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "no-store");
    res.sendFile(file);
  })
);

router.post(
  "/:actId/send",
  asyncHandler(async (req: Request, res: Response) => {
    const body = service.sendActSchema.parse(req.body);
    const act = await service.sendAct(p(req).id, p(req).actId, body, req.user!.sub);
    await recordAudit({ userId: req.user!.sub, action: "SEND_DELIVERY_ACT", resourceType: "DeliveryAct", resourceId: act.id, ipAddress: req.ip, metadata: { to: body.to, cc: body.cc } });
    res.json({ act });
  })
);

router.post(
  "/:actId/cancel-send",
  asyncHandler(async (req: Request, res: Response) => {
    const act = await service.cancelSend(p(req).id, p(req).actId);
    await recordAudit({ userId: req.user!.sub, action: "CANCEL_DELIVERY_ACT_SEND", resourceType: "DeliveryAct", resourceId: act.id, ipAddress: req.ip });
    res.json({ act });
  })
);

router.post(
  "/:actId/physical-sign",
  requireRole("ADMIN"),
  uploadSignedScan.array("files", 10),
  asyncHandler(async (req: Request, res: Response) => {
    const body = physicalSignSchema.parse(req.body);
    const act = await service.signActPhysically(p(req).id, p(req).actId, body, req.files as Express.Multer.File[], req.user!.sub);
    await recordAudit({ userId: req.user!.sub, action: "SIGN_DELIVERY_ACT_PHYSICAL", resourceType: "DeliveryAct", resourceId: act.id, ipAddress: req.ip, metadata: { signedName: body.signedName } });
    res.json({ act });
  })
);

router.get(
  "/:actId/pdf",
  asyncHandler(async (req: Request, res: Response) => {
    const { buffer, fileName } = await service.actPdfForProject(p(req).id, p(req).actId, req.query.print === "1");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `${req.query.inline ? "inline" : "attachment"}; filename="${fileName}"`);
    res.setHeader("Cache-Control", "no-store");
    res.send(buffer);
  })
);

export default router;
