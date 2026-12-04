import { Request, Response } from "express";
import { asyncHandler, HttpError } from "../../utils/httpError";
import { prisma } from "../../lib/prisma";
import { recordAudit } from "../audit/audit.service";
import { CLOUDFLARE_LOGOUT_PATH } from "../../lib/cloudflareAccess";

// Con Cloudflare Access no existe un "login" explícito: se registra un inicio de sesión cuando
// el usuario abre la aplicación y no había actividad registrada en las últimas horas.
const LOGIN_AUDIT_GAP_MS = 8 * 60 * 60 * 1000;

export const me = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw HttpError.unauthorized();
  const user = await prisma.user.findUnique({
    where: { id: req.user.sub },
    select: { id: true, email: true, name: true, role: true, isSuperAdmin: true, phone: true, lastLoginAt: true },
  });
  if (!user) throw HttpError.unauthorized();

  if (!user.lastLoginAt || Date.now() - user.lastLoginAt.getTime() > LOGIN_AUDIT_GAP_MS) {
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await recordAudit({ userId: user.id, action: "LOGIN", resourceType: "User", resourceId: user.id, ipAddress: req.ip, metadata: { via: "cloudflare-access" } });
  }

  const { lastLoginAt: _omit, ...publicUser } = user;
  res.json({ user: publicUser });
});

export const logout = asyncHandler(async (req: Request, res: Response) => {
  if (req.user) {
    await recordAudit({ userId: req.user.sub, action: "LOGOUT", resourceType: "User", resourceId: req.user.sub, ipAddress: req.ip });
  }
  // La sesión real la maneja Cloudflare: el frontend redirige a esta URL para cerrarla.
  res.json({ ok: true, logoutUrl: CLOUDFLARE_LOGOUT_PATH });
});
