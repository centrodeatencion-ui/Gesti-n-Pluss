import { prisma } from "../../lib/prisma";
import { HttpError } from "../../utils/httpError";
import { PENDING_EMAIL_DOMAIN } from "./users.validators";

const USER_SELECT = {
  id: true,
  email: true,
  name: true,
  phone: true,
  dpi: true,
  role: true,
  isSuperAdmin: true,
  active: true,
  lastLoginAt: true,
  createdAt: true,
} as const;

// El acceso se autentica con Cloudflare Access (por correo); la columna passwordHash se
// conserva en el esquema pero ya no se usa, por eso se guarda vacía.
const NO_PASSWORD = "";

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

  const user = await prisma.user.create({
    data: {
      email,
      name: input.name,
      phone: input.phone,
      dpi: input.dpi,
      role: input.role,
      passwordHash: NO_PASSWORD,
      mustChangePassword: false,
    },
    select: USER_SELECT,
  });

  return { user, emailIsPending: isPendingEmail(email) };
}

export async function updateUser(
  id: string,
  input: Partial<{ name: string; email: string; phone: string; dpi: string; role: "ADMIN" | "TECHNICIAN" | "MANAGER"; active: boolean; isSuperAdmin: boolean }>,
  actingUserId: string
) {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user || user.deletedAt) throw HttpError.notFound("Usuario no encontrado.");

  // Super administrador: solo otro super administrador lo otorga o lo quita, y siempre queda al menos uno.
  if (input.isSuperAdmin !== undefined && input.isSuperAdmin !== user.isSuperAdmin) {
    const acting = await prisma.user.findUnique({ where: { id: actingUserId }, select: { isSuperAdmin: true } });
    if (!acting?.isSuperAdmin) throw HttpError.forbidden("Solo un super administrador puede cambiar esa marca.");
    if (input.isSuperAdmin && (input.role ?? user.role) !== "ADMIN") throw HttpError.badRequest("Solo un administrador puede ser super administrador.");
  }
  const losesSuper =
    user.isSuperAdmin && (input.isSuperAdmin === false || input.active === false || (input.role && input.role !== "ADMIN"));
  if (losesSuper) {
    const others = await prisma.user.count({ where: { isSuperAdmin: true, role: "ADMIN", active: true, deletedAt: null, id: { not: id } } });
    if (others === 0) throw HttpError.badRequest("Debe quedar al menos un super administrador activo.");
    if (input.role && input.role !== "ADMIN") input.isSuperAdmin = false;
  }

  // Evita que un administrador se deje a sí mismo (o al sistema) sin acceso administrativo.
  const losesAdmin = user.role === "ADMIN" && ((input.role && input.role !== "ADMIN") || input.active === false);
  if (losesAdmin) {
    if (id === actingUserId) throw HttpError.badRequest("No puede quitarse a sí mismo el rol de administrador ni desactivar su propia cuenta.");
    const otherActiveAdmins = await prisma.user.count({ where: { role: "ADMIN", active: true, deletedAt: null, id: { not: id } } });
    if (otherActiveAdmins === 0) throw HttpError.badRequest("Debe quedar al menos un administrador activo.");
  }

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
