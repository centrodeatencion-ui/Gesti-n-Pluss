import { Request, Response } from "express";
import { asyncHandler } from "../../utils/httpError";
import { createClientSchema, updateClientSchema, contactSchema } from "./clients.validators";
import * as service from "./clients.service";
import { recordAudit } from "../audit/audit.service";

export const list = asyncHandler(async (req: Request, res: Response) => {
  const includeArchived = req.query.includeArchived === "true";
  res.json({ clients: await service.listClients(req.query.q as string | undefined, includeArchived) });
});

export const get = asyncHandler(async (req: Request, res: Response) => {
  res.json({ client: await service.getClient(req.params.id) });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const body = createClientSchema.parse(req.body);
  const client = await service.createClient(body);
  await recordAudit({ userId: req.user!.sub, action: "CREATE_CLIENT", resourceType: "Client", resourceId: client.id, ipAddress: req.ip });
  res.status(201).json({ client });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const body = updateClientSchema.parse(req.body);
  const client = await service.updateClient(req.params.id, body);
  await recordAudit({ userId: req.user!.sub, action: "UPDATE_CLIENT", resourceType: "Client", resourceId: client.id, ipAddress: req.ip });
  res.json({ client });
});

export const addContact = asyncHandler(async (req: Request, res: Response) => {
  const body = contactSchema.parse(req.body);
  const contact = await service.addContact(req.params.id, body);
  await recordAudit({ userId: req.user!.sub, action: "ADD_CLIENT_CONTACT", resourceType: "Client", resourceId: req.params.id, ipAddress: req.ip });
  res.status(201).json({ contact });
});

export const updateContact = asyncHandler(async (req: Request, res: Response) => {
  const body = contactSchema.partial().parse(req.body);
  const contact = await service.updateContact(req.params.id, req.params.contactId, body);
  await recordAudit({ userId: req.user!.sub, action: "UPDATE_CLIENT_CONTACT", resourceType: "Client", resourceId: req.params.id, ipAddress: req.ip, metadata: { contactId: contact.id } });
  res.json({ contact });
});

export const deleteContact = asyncHandler(async (req: Request, res: Response) => {
  await service.deleteContact(req.params.id, req.params.contactId);
  await recordAudit({ userId: req.user!.sub, action: "DELETE_CLIENT_CONTACT", resourceType: "Client", resourceId: req.params.id, ipAddress: req.ip, metadata: { contactId: req.params.contactId } });
  res.status(204).end();
});

export const archive = asyncHandler(async (req: Request, res: Response) => {
  const client = await service.archiveClient(req.params.id);
  await recordAudit({ userId: req.user!.sub, action: "ARCHIVE_CLIENT", resourceType: "Client", resourceId: client.id, ipAddress: req.ip });
  res.json({ client });
});

export const unarchive = asyncHandler(async (req: Request, res: Response) => {
  const client = await service.unarchiveClient(req.params.id);
  await recordAudit({ userId: req.user!.sub, action: "UNARCHIVE_CLIENT", resourceType: "Client", resourceId: client.id, ipAddress: req.ip });
  res.json({ client });
});
