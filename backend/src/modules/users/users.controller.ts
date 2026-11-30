import { Request, Response } from "express";
import { asyncHandler } from "../../utils/httpError";
import { createUserSchema, updateUserSchema, userFiltersSchema } from "./users.validators";
import * as service from "./users.service";
import { recordAudit } from "../audit/audit.service";
import { sendEmail } from "../email/email.service";
import { welcomeEmail } from "../email/email.templates";

export const list = asyncHandler(async (req: Request, res: Response) => {
  const users = await service.listUsers(userFiltersSchema.parse(req.query));
  res.json({ users });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const body = createUserSchema.parse(req.body);
  const { user, emailIsPending } = await service.createUser(body);

  await recordAudit({ userId: req.user!.sub, action: "CREATE_USER", resourceType: "User", resourceId: user.id, ipAddress: req.ip, metadata: { role: user.role, emailIsPending } });

  if (!emailIsPending) {
    const { subject, html } = welcomeEmail({ name: user.name, email: user.email, role: user.role });
    await sendEmail({ to: user.email, subject, html });
  }

  res.status(201).json({ user, emailIsPending });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const body = updateUserSchema.parse(req.body);
  const user = await service.updateUser(req.params.id, body, req.user!.sub);
  await recordAudit({ userId: req.user!.sub, action: "UPDATE_USER", resourceType: "User", resourceId: user.id, ipAddress: req.ip, metadata: body });
  res.json({ user });
});
