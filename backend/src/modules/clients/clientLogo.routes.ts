import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { Router, Request, Response } from "express";
import { trimmedLogo } from "../workReports/workReports.pdf";
import { asyncHandler, HttpError } from "../../utils/httpError";
import { absolutePath, toRelative } from "../../lib/storage";
import { env } from "../../config/env";
import { prisma } from "../../lib/prisma";
import { recordAudit } from "../audit/audit.service";
import { logger } from "../../lib/logger";

/**
 * Logo del cliente para la portada de los informes. Se normaliza a PNG (conserva transparencia),
 * máx. 1200 px, en STORAGE_ROOT/clients/<id>/logo-<marca de tiempo>.png. Se monta dentro del
 * router de clientes, que ya exige ADMIN o MANAGER: los mismos que crean los informes, por eso
 * ambos pueden subirlo o quitarlo (queda en la auditoría).
 */
const ALLOWED = new Set(["image/png", "image/jpeg", "image/webp", "image/svg+xml"]);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => (ALLOWED.has(file.mimetype) ? cb(null, true) : cb(HttpError.badRequest("Use un logo PNG, JPG, WEBP o SVG."))),
});

const router = Router({ mergeParams: true });

async function getClient(id: string) {
  const client = await prisma.client.findUnique({ where: { id } });
  if (!client) throw HttpError.notFound("Cliente no encontrado.");
  return client;
}

async function removeFile(relative: string | null) {
  if (!relative) return;
  await fs.promises.unlink(absolutePath(relative)).catch((err) => logger.warn("No se pudo borrar el logo anterior", { error: err?.message }));
}

router.get(
  "/",
  asyncHandler(async (req: Request, res: Response) => {
    const client = await getClient(req.params.id);
    if (!client.logoPath) throw HttpError.notFound("El cliente no tiene logo.");
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "private, max-age=300");
    res.sendFile(absolutePath(client.logoPath));
  })
);

router.post(
  "/",
  upload.single("logo"),
  asyncHandler(async (req: Request, res: Response) => {
    const client = await getClient(req.params.id);
    if (!req.file) throw HttpError.badRequest("No se recibió el archivo del logo.");

    const dir = path.join(env.storageRoot, "clients", client.id);
    fs.mkdirSync(dir, { recursive: true });
    const finalPath = path.join(dir, `logo-${Date.now()}.png`);
    try {
      // Se recortan los márgenes vacíos del logo ("auto acople") para que llene su espacio.
      fs.writeFileSync(finalPath, await trimmedLogo(req.file.buffer, 1200));
    } catch {
      throw HttpError.badRequest("No se pudo procesar la imagen del logo.");
    }

    const updated = await prisma.client.update({ where: { id: client.id }, data: { logoPath: toRelative(finalPath) } });
    await removeFile(client.logoPath);
    await recordAudit({ userId: req.user!.sub, action: "UPDATE_CLIENT_LOGO", resourceType: "Client", resourceId: client.id, ipAddress: req.ip });
    res.json({ client: updated });
  })
);

router.delete(
  "/",
  asyncHandler(async (req: Request, res: Response) => {
    const client = await getClient(req.params.id);
    await prisma.client.update({ where: { id: client.id }, data: { logoPath: null } });
    await removeFile(client.logoPath);
    await recordAudit({ userId: req.user!.sub, action: "DELETE_CLIENT_LOGO", resourceType: "Client", resourceId: client.id, ipAddress: req.ip });
    res.status(204).end();
  })
);

export default router;
