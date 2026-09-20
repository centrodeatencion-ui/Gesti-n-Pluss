import { Request, Response } from "express";
import { asyncHandler } from "../../utils/httpError";
import { createUserSchema, updateUserSchema } from "./users.validators";
import * as service from "./users.service";
import { recordAudit } from "../audit/audit.service";
import { notifyUser } from "../notifications/notifications.service";
import { sendEmail } from "../email/email.service";

export const list = asyncHandler(async (req: Request, res: Response) => {
  const users = await service.listUsers(req.query as any);
  res.json({ users });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const body = createUserSchema.parse(req.body);
  const { user, temporaryPassword, emailIsPending } = await service.createUser(body);

  await recordAudit({ userId: req.user!.sub, action: "CREATE_USER", resourceType: "User", resourceId: user.id, ipAddress: req.ip, metadata: { role: user.role, emailIsPending } });

  if (!emailIsPending) {
    await sendEmail({
      to: user.email,
      subject: `Acceso a ${process.env.APP_NAME ?? "Pluss_Gestión"}`,
      html: `<p>Hola ${user.name},</p><p>Se creó tu cuenta con el rol <b>${user.role}</b>.</p><p>Correo: ${user.email}<br/>Contraseña temporal: <b>${temporaryPassword}</b></p><p>Deberás cambiarla en tu primer inicio de sesión.</p>`,
    });
  }

  res.status(201).json({ user, temporaryPassword, emailIsPending });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const body = updateUserSchema.parse(req.body);
  const user = await service.updateUser(req.params.id, body);
  await recordAudit({ userId: req.user!.sub, action: "UPDATE_USER", resourceType: "User", resourceId: user.id, ipAddress: req.ip, metadata: body });
  res.json({ user });
});

export const resetPassword = asyncHandler(async (req: Request, res: Response) => {
  const { temporaryPassword } = await service.resetPassword(req.params.id);
  await recordAudit({ userId: req.user!.sub, action: "RESET_PASSWORD", resourceType: "User", resourceId: req.params.id, ipAddress: req.ip });
  await notifyUser(req.params.id, "Contraseña restablecida", "Un administrador restableció tu contraseña. Usa la contraseña temporal para ingresar y cámbiala de inmediato.");
  res.json({ ok: true, temporaryPassword });
});
