import { Request, Response } from "express";
import { asyncHandler } from "../../utils/httpError";
import { loginSchema, changePasswordSchema, forgotPasswordSchema } from "./auth.validators";
import * as authService from "./auth.service";
import { prisma } from "../../lib/prisma";
import { recordAudit } from "../audit/audit.service";
import { HttpError } from "../../utils/httpError";

export const login = asyncHandler(async (req: Request, res: Response) => {
  const body = loginSchema.parse(req.body);
  const user = await authService.login(body.email, body.password, { ip: req.ip, userAgent: req.headers["user-agent"] }, res);
  await recordAudit({ userId: user.id, action: "LOGIN", resourceType: "User", resourceId: user.id, ipAddress: req.ip });
  res.json({ user });
});

export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const user = await authService.refreshSession(req.cookies?.[authService.REFRESH_COOKIE], { ip: req.ip, userAgent: req.headers["user-agent"] }, res);
  res.json({ user });
});

export const logout = asyncHandler(async (req: Request, res: Response) => {
  await authService.logout(req.cookies?.[authService.REFRESH_COOKIE], res);
  if (req.user) {
    await recordAudit({ userId: req.user.sub, action: "LOGOUT", resourceType: "User", resourceId: req.user.sub, ipAddress: req.ip });
  }
  res.json({ ok: true });
});

export const me = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw HttpError.unauthorized();
  const user = await prisma.user.findUnique({
    where: { id: req.user.sub },
    select: { id: true, email: true, name: true, role: true, mustChangePassword: true, phone: true },
  });
  if (!user) throw HttpError.unauthorized();
  res.json({ user });
});

export const changePassword = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw HttpError.unauthorized();
  const body = changePasswordSchema.parse(req.body);
  await authService.changeOwnPassword(req.user.sub, body.currentPassword, body.newPassword);
  await authService.logout(req.cookies?.[authService.REFRESH_COOKIE], res);
  await recordAudit({ userId: req.user.sub, action: "CHANGE_PASSWORD", resourceType: "User", resourceId: req.user.sub, ipAddress: req.ip });
  res.json({ ok: true, message: "Contraseña actualizada. Inicie sesión nuevamente." });
});

export const forgotPassword = asyncHandler(async (req: Request, res: Response) => {
  const body = forgotPasswordSchema.parse(req.body);
  await authService.forgotPassword(body.email);
  await recordAudit({ action: "FORGOT_PASSWORD_REQUEST", resourceType: "User", ipAddress: req.ip, metadata: { email: body.email } });
  res.json({ ok: true, message: "Si el correo está registrado, recibirás una contraseña temporal en breve." });
});
