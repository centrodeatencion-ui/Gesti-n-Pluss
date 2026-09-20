import { randomUUID, createHash } from "node:crypto";
import { Response } from "express";
import { prisma } from "../../lib/prisma";
import { env } from "../../config/env";
import { hashPassword, verifyPassword, validatePasswordStrength } from "../../utils/password";
import { signAccessToken, signRefreshToken, verifyRefreshToken } from "../../utils/jwt";
import { HttpError } from "../../utils/httpError";
import { sendEmail } from "../email/email.service";
import { passwordResetEmail } from "../email/email.templates";

const REFRESH_COOKIE = "refresh_token";
const ACCESS_COOKIE = "access_token";

function cookieOptions(maxAgeMs: number) {
  return {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: "lax" as const,
    domain: env.cookieDomain,
    maxAge: maxAgeMs,
    path: "/",
  };
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function login(email: string, password: string, meta: { ip?: string; userAgent?: string }, res: Response) {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user || !user.active) throw HttpError.unauthorized("Credenciales inválidas.");

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) throw HttpError.unauthorized("Credenciales inválidas.");

  await issueSession(user.id, user.role, user.email, meta, res);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
  };
}

async function issueSession(
  userId: string,
  role: "ADMIN" | "TECHNICIAN" | "MANAGER",
  email: string,
  meta: { ip?: string; userAgent?: string },
  res: Response
) {
  const accessToken = signAccessToken({ sub: userId, role, email });
  const jti = randomUUID();
  const refreshToken = signRefreshToken({ sub: userId, jti });

  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: hashToken(refreshToken),
      userAgent: meta.userAgent,
      ip: meta.ip,
      expiresAt: new Date(Date.now() + env.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000),
    },
  });

  res.cookie(ACCESS_COOKIE, accessToken, cookieOptions(env.jwtAccessExpiresMin * 60 * 1000));
  res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions(env.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000));
}

export async function refreshSession(refreshToken: string | undefined, meta: { ip?: string; userAgent?: string }, res: Response) {
  if (!refreshToken) throw HttpError.unauthorized();

  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw HttpError.unauthorized("Sesión expirada.");
  }

  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(refreshToken) } });
  if (!stored || stored.revoked || stored.expiresAt < new Date()) {
    throw HttpError.unauthorized("Sesión expirada.");
  }

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user || !user.active) throw HttpError.unauthorized();

  await prisma.refreshToken.update({ where: { id: stored.id }, data: { revoked: true } });
  await issueSession(user.id, user.role, user.email, meta, res);

  return { id: user.id, email: user.email, name: user.name, role: user.role, mustChangePassword: user.mustChangePassword };
}

export async function logout(refreshToken: string | undefined, res: Response) {
  if (refreshToken) {
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(refreshToken) },
      data: { revoked: true },
    });
  }
  res.clearCookie(ACCESS_COOKIE, { path: "/", domain: env.cookieDomain });
  res.clearCookie(REFRESH_COOKIE, { path: "/", domain: env.cookieDomain });
}

export async function changeOwnPassword(userId: string, currentPassword: string, newPassword: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });

  const ok = await verifyPassword(currentPassword, user.passwordHash);
  if (!ok) throw HttpError.badRequest("La contraseña actual no es correcta.");

  const strengthError = validatePasswordStrength(newPassword);
  if (strengthError) throw HttpError.badRequest(strengthError);

  const sameAsOld = await verifyPassword(newPassword, user.passwordHash);
  if (sameAsOld) throw HttpError.badRequest("La nueva contraseña debe ser diferente a la actual.");

  const passwordHash = await hashPassword(newPassword);
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash, mustChangePassword: false },
  });

  await prisma.refreshToken.updateMany({ where: { userId }, data: { revoked: true } });
}

/**
 * Autoservicio de "olvidé mi contraseña": si el correo existe y está activo,
 * genera una contraseña temporal y la envía por correo. Responde igual en
 * ambos casos (exista o no el correo) para no filtrar qué cuentas existen.
 */
export async function forgotPassword(email: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user || !user.active) return;

  const tempPassword = env.defaultTempPassword || "Cambiar123";
  const passwordHash = await hashPassword(tempPassword);

  await prisma.user.update({ where: { id: user.id }, data: { passwordHash, mustChangePassword: true } });
  await prisma.refreshToken.updateMany({ where: { userId: user.id }, data: { revoked: true } });

  const { subject, html } = passwordResetEmail({ name: user.name, tempPassword });
  await sendEmail({ to: user.email, subject, html });
}

export { ACCESS_COOKIE, REFRESH_COOKIE };
