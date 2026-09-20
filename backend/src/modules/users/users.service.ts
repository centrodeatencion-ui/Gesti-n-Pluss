import { prisma } from "../../lib/prisma";
import { env } from "../../config/env";
import { hashPassword } from "../../utils/password";
import { HttpError } from "../../utils/httpError";
import { PENDING_EMAIL_DOMAIN } from "./users.validators";

const USER_SELECT = {
  id: true,
  email: true,
  name: true,
  phone: true,
  dpi: true,
  role: true,
  active: true,
  mustChangePassword: true,
  lastLoginAt: true,
  createdAt: true,
} as const;

export function isPendingEmail(email: string): boolean {
  return email.toLowerCase().endsWith(`@${PENDING_EMAIL_DOMAIN}`);
}

function pendingEmailFor(dpi: string): string {
  const digits = dpi.replace(/[^0-9a-zA-Z]/g, "");
  return `dpi-${digits}@${PENDING_EMAIL_DOMAIN}`.toLowerCase();
}

export async function listUsers(filters: { role?: string; active?: string; q?: string }) {
  return prisma.user.findMany({
    where: {
      deletedAt: null,
      role: filters.role ? (filters.role as any) : undefined,
      active: filters.active !== undefined ? filters.active === "true" : undefined,
      OR: filters.q
        ? [
            { name: { contains: filters.q, mode: "insensitive" } },
            { email: { contains: filters.q, mode: "insensitive" } },
            { dpi: { contains: filters.q, mode: "insensitive" } },
          ]
        : undefined,
    },
    select: USER_SELECT,
    orderBy: { name: "asc" },
  });
}

export async function createUser(input: {
  email?: string;
  name: string;
  phone?: string;
  dpi?: string;
  role: "ADMIN" | "TECHNICIAN" | "MANAGER";
}) {
  if (input.dpi) {
    const existingDpi = await prisma.user.findUnique({ where: { dpi: input.dpi } });
    if (existingDpi) throw HttpError.conflict("Ya existe un usuario con ese número de DPI.");
  }

  const email = (input.email || pendingEmailFor(input.dpi!)).toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw HttpError.conflict("Ya existe un usuario con ese correo electrónico.");

  const tempPassword = env.defaultTempPassword || "Cambiar123";
  const passwordHash = await hashPassword(tempPassword);

  const user = await prisma.user.create({
    data: {
      email,
      name: input.name,
      phone: input.phone,
      dpi: input.dpi,
      role: input.role,
      passwordHash,
      mustChangePassword: true,
    },
    select: USER_SELECT,
  });

  return { user, temporaryPassword: tempPassword, emailIsPending: isPendingEmail(email) };
}

export async function updateUser(
  id: string,
  input: Partial<{ name: string; email: string; phone: string; dpi: string; role: "ADMIN" | "TECHNICIAN" | "MANAGER"; active: boolean }>
) {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user || user.deletedAt) throw HttpError.notFound("Usuario no encontrado.");

  if (input.email) {
    const existing = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
    if (existing && existing.id !== id) throw HttpError.conflict("Ya existe un usuario con ese correo electrónico.");
  }
  if (input.dpi) {
    const existingDpi = await prisma.user.findUnique({ where: { dpi: input.dpi } });
    if (existingDpi && existingDpi.id !== id) throw HttpError.conflict("Ya existe un usuario con ese número de DPI.");
  }

  return prisma.user.update({
    where: { id },
    data: { ...input, email: input.email?.toLowerCase() },
    select: USER_SELECT,
  });
}

export async function resetPassword(id: string) {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user || user.deletedAt) throw HttpError.notFound("Usuario no encontrado.");

  const tempPassword = env.defaultTempPassword || "Cambiar123";
  const passwordHash = await hashPassword(tempPassword);

  await prisma.user.update({ where: { id }, data: { passwordHash, mustChangePassword: true } });
  await prisma.refreshToken.updateMany({ where: { userId: id }, data: { revoked: true } });

  return { temporaryPassword: tempPassword };
}
