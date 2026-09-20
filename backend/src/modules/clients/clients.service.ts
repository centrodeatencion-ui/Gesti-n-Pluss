import { prisma } from "../../lib/prisma";
import { HttpError } from "../../utils/httpError";
import { z } from "zod";
import { createClientSchema, updateClientSchema, contactSchema } from "./clients.validators";

type CreateClientInput = z.infer<typeof createClientSchema>;
type UpdateClientInput = z.infer<typeof updateClientSchema>;
type ContactInput = z.infer<typeof contactSchema>;

export async function listClients(q?: string, includeArchived = false) {
  return prisma.client.findMany({
    where: {
      deletedAt: includeArchived ? undefined : null,
      OR: q
        ? [{ name: { contains: q, mode: "insensitive" } }, { legalName: { contains: q, mode: "insensitive" } }]
        : undefined,
    },
    include: { contacts: true, _count: { select: { projects: true } } },
    orderBy: { name: "asc" },
  });
}

export async function getClient(id: string) {
  const client = await prisma.client.findUnique({ where: { id }, include: { contacts: true } });
  if (!client) throw HttpError.notFound("Cliente no encontrado.");
  return client;
}

export async function createClient(input: CreateClientInput) {
  return prisma.client.create({
    data: {
      name: input.name,
      legalName: input.legalName,
      taxId: input.taxId,
      address: input.address,
      notes: input.notes,
      contacts: input.contacts?.length
        ? { create: input.contacts.map((c) => ({ ...c, email: c.email || null })) }
        : undefined,
    },
    include: { contacts: true },
  });
}

export async function updateClient(id: string, input: UpdateClientInput) {
  await getClient(id);
  return prisma.client.update({
    where: { id },
    data: {
      name: input.name,
      legalName: input.legalName,
      taxId: input.taxId,
      address: input.address,
      notes: input.notes,
    },
    include: { contacts: true },
  });
}

export async function archiveClient(id: string) {
  const client = await getClient(id);
  if (client.deletedAt) throw HttpError.badRequest("El cliente ya está archivado.");
  return prisma.client.update({ where: { id }, data: { deletedAt: new Date() }, include: { contacts: true } });
}

export async function unarchiveClient(id: string) {
  const client = await getClient(id);
  if (!client.deletedAt) throw HttpError.badRequest("El cliente no está archivado.");
  return prisma.client.update({ where: { id }, data: { deletedAt: null }, include: { contacts: true } });
}

export async function addContact(clientId: string, input: ContactInput) {
  await getClient(clientId);
  return prisma.clientContact.create({ data: { clientId, ...input, email: input.email || null } });
}
