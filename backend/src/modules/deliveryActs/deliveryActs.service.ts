import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { env } from "../../config/env";
import { logger } from "../../lib/logger";
import { HttpError } from "../../utils/httpError";
import { absolutePath, projectDir, toRelative } from "../../lib/storage";
import { renderHtmlToPdf } from "../../lib/pdfRenderer";
import { equipmentListSchema, filledEquipment, mergeEquipment, readEquipment, syncEquipment, type EquipmentItem } from "../../lib/equipment";
import { esc } from "../pdf/pdf.templates";
import { sendEmail, notifyUser } from "../notifications/notifications.service";
import { clientContact, dateOnly, finishPdf, loadProject, longDateTime } from "../workReports/workReports.pdf";
import { ACT_FIT_PAGE, actTemplate, ActPdfData, AnnexData } from "./deliveryActs.template";
import { physicalSignedAt, physicalSignNote, scanToPdf, type PhysicalSignInput } from "./physicalSign";

// ---------------------------------------------------------------------------
// Validación
// ---------------------------------------------------------------------------

const text = (max: number) => z.string().trim().max(max);
const opt = (max: number) => text(max).optional().nullable().transform((v) => (v ? v : null));
const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (AAAA-MM-DD).")
  .transform((v) => new Date(`${v}T00:00:00.000Z`));

export const annexSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (AAAA-MM-DD)."),
    serviceName: text(200),
    serviceId: text(120),
    quoteNumber: text(120),
    place: text(80),
    client: text(200),
    contactTech: text(160),
    phone: text(80),
    email: text(160),
    address: text(400),
    product: text(200),
    installAddress: text(400),
    installDetail: text(1000),
    services: z.array(z.object({ quantity: text(20), description: text(300), monthlyFee: text(60) }).partial().strict()).max(20),
    duration: text(200),
    billing: z.object({ name: text(200), nit: text(40), address: text(400), phone: text(80) }).partial().strict(),
    loanEquipment: z.array(z.object({ quantity: text(20), description: text(300), value: text(60) }).partial().strict()).max(30),
    clientLegalRep: text(160),
    plusLegalRep: text(160),
  })
  .partial()
  .strict();

// ---- IP pública ----
export const NO_PUBLIC_IP = "No aplica";
const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const ipToInt = (ip: string) => ip.split(".").reduce((n, o) => n * 256 + Number(o), 0);

/** "190.56.10.20/30" → válido si la IP es IPv4 y el prefijo está entre /8 y /32. */
function parseCidr(v: string): { ip: string; prefix: number } | null {
  const m = /^\s*([\d.]+)\s*\/\s*(\d{1,2})\s*$/.exec(v);
  if (!m || !IPV4.test(m[1])) return null;
  const prefix = Number(m[2]);
  return prefix >= 8 && prefix <= 32 ? { ip: m[1], prefix } : null;
}

/** La puerta de enlace debe estar en la misma subred que la IP pública (salvo /31 y /32) y ser distinta de ella. */
function gatewayProblem(cidr: string, gateway: string): string | null {
  const c = parseCidr(cidr);
  if (!c || !IPV4.test(gateway)) return null;
  if (gateway === c.ip) return "La puerta de enlace no puede ser la misma IP pública.";
  if (c.prefix >= 31) return null;
  const mask = c.prefix === 0 ? 0 : (0xffffffff << (32 - c.prefix)) >>> 0;
  const net = (ipToInt(c.ip) & mask) >>> 0;
  const bcast = (net | (~mask >>> 0)) >>> 0;
  const own = ipToInt(c.ip);
  if (own === net || own === bcast) return `La IP pública ${c.ip} es la dirección de red o de broadcast de /${c.prefix}; revise la IP asignada.`;
  const g = ipToInt(gateway);
  if (((g & mask) >>> 0) !== net) return `La puerta de enlace ${gateway} no pertenece a la subred de ${cidr}.`;
  if (g === net || g === bcast) return `La puerta de enlace ${gateway} es la dirección de red o de broadcast de ${cidr}.`;
  return null;
}

const publicIpSchema = z
  .string()
  .trim()
  .max(40)
  .optional()
  .nullable()
  .transform((v) => (!v ? null : /^no\s*aplica$/i.test(v) ? NO_PUBLIC_IP : v.replace(/\s+/g, "")))
  // Se puede guardar la IP sola (como viene del informe); el prefijo se exige al enviar.
  .refine((v) => !v || v === NO_PUBLIC_IP || !!parseCidr(v) || IPV4.test(v), {
    message: "IP pública inválida: escríbala con su prefijo, p. ej. 190.56.10.20/30.",
  });
const gatewaySchema = z
  .string()
  .trim()
  .max(40)
  .optional()
  .nullable()
  .transform((v) => (v ? v : null))
  .refine((v) => !v || IPV4.test(v), { message: "Puerta de enlace inválida (IPv4, p. ej. 190.56.10.19)." });

const fields = {
  actDate: dateOnlySchema,
  installationNumber: opt(120),
  serviceType: opt(200),
  deliveryAddress: opt(500),
  publicIp: publicIpSchema,
  gateway: gatewaySchema,
  worksDone: opt(4000),
  equipment: equipmentListSchema.optional(),
  clientSignerName: opt(160),
  clientSignerPosition: opt(160),
  clientSignerEmail: z.string().trim().email("Correo del firmante inválido.").max(200).optional().nullable().or(z.literal("")).transform((v) => (v ? v.toLowerCase() : null)),
  clientItName: opt(160),
  clientItPosition: opt(160),
  technicianName: opt(160),
  technicianPosition: opt(160),
  engineerName: opt(160),
  includeAnnex: z.boolean().optional(),
  annex: annexSchema.optional(),
};

export const createActSchema = z.object(fields).strict();
export const updateActSchema = z.object(fields).partial().strict();

const emailList = z.array(z.string().trim().email("Correo inválido.").max(200)).max(10);
export const sendActSchema = z
  .object({
    to: z.string().trim().email("Correo del cliente inválido.").max(200),
    cc: emailList.optional().default([]),
    message: text(2000).optional(),
  })
  .strict();

const dataUrlPng = z
  .string()
  .max(2_000_000, "La firma es demasiado grande.")
  .regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, "Firma inválida.");

export const plusSignatureSchema = z.object({ who: z.enum(["technician", "engineer"]), dataUrl: dataUrlPng.nullable() }).strict();

export const signSchema = z
  .object({
    name: text(160).min(3, "Escriba su nombre completo."),
    position: text(160).optional().default(""),
    conformity: z.enum(["SI", "NO"]),
    comments: text(2000).optional().default(""),
    itName: text(160).optional().default(""),
    itPosition: text(160).optional().default(""),
    accept: z.literal(true, { errorMap: () => ({ message: "Debe confirmar que revisó el documento." }) }),
    signature: dataUrlPng,
  })
  .strict()
  .refine((d) => d.conformity === "SI" || d.comments.trim().length >= 5, { message: "Indique el motivo de la no conformidad.", path: ["comments"] });

/** El enlace de firma vence a los 30 días del envío; se puede reenviar para generar uno nuevo. */
export const LINK_DAYS = 30;

export const newToken = () => randomBytes(24).toString("base64url");
export const actNumber = (n: number) => `ACT-${String(n).padStart(6, "0")}`;
export const todayGT = () => new Date(`${new Date().toLocaleDateString("en-CA", { timeZone: "America/Guatemala" })}T00:00:00.000Z`);

// ---------------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------------

async function getOwned(projectId: string, actId: string) {
  const act = await prisma.deliveryAct.findUnique({ where: { id: actId }, include: { createdBy: { select: { name: true, email: true } } } });
  if (!act || act.projectId !== projectId || act.deletedAt) throw HttpError.notFound("Acta no encontrada.");
  return act;
}

/** Lo que ve la administración: todo menos el token (el enlace solo viaja por correo). */
function view<T extends { token: string; sentAt: Date | null }>(act: T) {
  const { token: _token, ...rest } = act;
  return { ...rest, linkExpiresAt: act.sentAt ? new Date(act.sentAt.getTime() + LINK_DAYS * 86400_000) : null };
}

export async function listActs(projectId: string) {
  const acts = await prisma.deliveryAct.findMany({
    where: { projectId, deletedAt: null },
    orderBy: { createdAt: "desc" },
    include: { createdBy: { select: { name: true, email: true } } },
  });
  const synced = [];
  for (const a of acts) synced.push(await syncActFromReport(a));
  return synced.map(view);
}

export async function getAct(projectId: string, actId: string) {
  return view(await syncActFromReport(await getOwned(projectId, actId)));
}

function technicalValue(technical: unknown, label: RegExp): string {
  if (!Array.isArray(technical)) return "";
  const row = (technical as { label?: string; value?: string }[]).find((r) => label.test(r?.label ?? ""));
  return row?.value?.replace(/\s+/g, "") ?? "";
}
/**
 * "Detalle de instalación" del Anexo I: las filas llenas del detalle técnico del informe
 * (plan, montaje, obstrucciones, velocidades, IP…) en una sola línea para que el anexo quepa en una hoja.
 */
export function installDetailFromReport(technical: unknown): string {
  if (!Array.isArray(technical)) return "";
  return (technical as { label?: string; value?: string }[])
    .filter((r) => r?.label?.trim() && r?.value?.trim() && !/^(por registrar|pendiente|-+|—)$/i.test(r.value.trim()))
    .map((r) => `${r.label!.trim()}: ${r.value!.trim().replace(/\.$/, "")}`)
    .join(" · ");
}

/** IP del informe: con prefijo ("x.x.x.x/30") o sola ("x.x.x.x"); en ese caso el acta pide el prefijo al enviar. */
function ipFromReport(technical: unknown): string | null {
  const v = technicalValue(technical, /ip\s*p[uú]blica/i);
  return parseCidr(v) || IPV4.test(v) ? v : null;
}
function gatewayFromReport(technical: unknown): string | null {
  const v = technicalValue(technical, /puerta\s*de\s*enlace|gateway/i);
  return IPV4.test(v) ? v : null;
}

/** Proceso Starlink: informe → Anexo I → hoja de entrega. */
export function isStarlinkProject(p: { reportTemplateKey: string | null; projectType?: { code: string } | null }) {
  return p.reportTemplateKey === "starlink" || p.projectType?.code === "STARLINK";
}

/** Datos del Anexo I guardado, con su fecha. */
export function annexWithDate(a: { data: unknown; annexDate: Date }): AnnexData {
  return { ...((a.data ?? {}) as AnnexData), date: a.annexDate.toISOString().slice(0, 10) };
}

/** Base común: proyecto, cliente, último informe y equipos (para el acta y el Anexo I). */
async function projectContext(projectId: string) {
  const project = await loadProject(projectId);
  const report = await prisma.workReport.findFirst({ where: { projectId, deletedAt: null }, orderBy: { createdAt: "desc" } });
  const daily = await prisma.dailyReport.findMany({ where: { projectId }, select: { equipment: true }, orderBy: { reportDate: "asc" } });
  // Equipos con serie: los del informe + los que registraron los técnicos en sus reportes del día.
  const reportEquipment = report ? filledEquipment(readEquipment(report.equipment)) : [];
  const equipment = filledEquipment(mergeEquipment(reportEquipment, ...daily.map((d) => readEquipment(d.equipment))));
  const serviceType = report?.serviceName ?? project.projectType.name;
  return {
    project,
    report,
    equipment,
    serviceType,
    contact: clientContact(project),
    publicIp: ipFromReport(report?.technicalData),
    gateway: gatewayFromReport(report?.technicalData),
  };
}

/** Fila de "equipo entregado en comodato": "Router MikroTik hAP ax2 · S/N HG1234" (sin repetir la marca). */
export function loanRow(e: EquipmentItem) {
  const base = [e.name, e.brand && !e.name.toLowerCase().includes(e.brand.toLowerCase()) ? e.brand : "", e.model].filter(Boolean).join(" ");
  return { quantity: String(e.quantity ?? 1), description: base + (e.serial ? ` · S/N ${e.serial}` : ""), value: "" };
}

/**
 * "Se llena una sola vez": lo registrado en el informe y los reportes del técnico (equipos con
 * serie, IP pública, puerta de enlace, trabajo realizado…) pasa solo al acta mientras es borrador.
 * Solo completa campos vacíos y agrega equipos faltantes; nunca pisa lo editado a mano.
 */
export async function syncActFromReport<T extends ActRow>(act: T): Promise<T> {
  if (act.status !== "DRAFT") return act;
  const ctx = await projectContext(act.projectId);
  const data: Record<string, unknown> = {};
  const eq = syncEquipment(readEquipment(act.equipment), ctx.equipment);
  if (eq.changed) data.equipment = eq.list;
  if (!act.publicIp && ctx.publicIp) data.publicIp = ctx.publicIp;
  if (!act.gateway && ctx.gateway && act.publicIp !== NO_PUBLIC_IP) data.gateway = ctx.gateway;
  if (!act.worksDone && ctx.report?.worksDone) data.worksDone = ctx.report.worksDone;
  if (!act.serviceType && ctx.serviceType) data.serviceType = ctx.serviceType;
  if (!act.deliveryAddress && ctx.project.locationAddress) data.deliveryAddress = ctx.project.locationAddress;
  if (!act.engineerName && ctx.report?.leaderName) data.engineerName = ctx.report.leaderName;
  if (!Object.keys(data).length) return act;
  return (await prisma.deliveryAct.update({ where: { id: act.id }, data, include: { createdBy: { select: { name: true, email: true } } } })) as T;
}

/** Anexo I sugerido: se llena con el proyecto, el cliente, el presupuesto y los equipos con serie. */
export async function defaultAnnex(projectId: string): Promise<AnnexData> {
  const { project, report, equipment, serviceType, contact } = await projectContext(projectId);
  return {
    date: todayGT().toISOString().slice(0, 10),
    serviceName: report?.title ?? project.name,
    serviceId: report?.serviceId ?? "",
    quoteNumber: project.financial?.quotationNumber ?? "",
    place: "Guatemala",
    client: project.client.legalName ?? project.client.name,
    contactTech: contact?.name ?? "",
    phone: contact?.phone ?? "",
    email: contact?.email ?? "",
    address: project.client.address ?? "",
    product: serviceType,
    installAddress: project.locationAddress ?? "",
    installDetail: installDetailFromReport(report?.technicalData),
    services: [{ quantity: "1", description: serviceType, monthlyFee: "" }],
    duration: "",
    billing: { name: project.client.legalName ?? project.client.name, nit: project.client.taxId ?? "", address: project.client.address ?? "", phone: contact?.phone ?? "" },
    loanEquipment: equipment.map(loanRow),
    clientLegalRep: "",
    plusLegalRep: env.company.legalRep,
  };
}

/** Datos sugeridos para un acta nueva, tomados del proyecto, el cliente y el último informe. */
export async function actDefaults(projectId: string) {
  const ctx = await projectContext(projectId);
  const { project, report, equipment, serviceType, contact } = ctx;
  const responsible = project.assignments.find((a) => a.active && a.role === "RESPONSIBLE")?.user.name ?? null;
  const isStarlink = isStarlinkProject(project);
  // Si el proyecto ya tiene su Anexo I (paso 2), el acta usa ese; si ya está firmado aparte, no se repite.
  const projectAnnex = await prisma.serviceAnnex.findUnique({ where: { projectId } });
  const annex = projectAnnex ? annexWithDate(projectAnnex) : await defaultAnnex(projectId);
  return {
    actDate: todayGT().toISOString().slice(0, 10),
    installationNumber: project.code,
    serviceType,
    deliveryAddress: project.locationAddress ?? "",
    // Se toma del detalle técnico del informe si ya se anotó ahí ("Dirección IP pública").
    publicIp: ctx.publicIp ?? "",
    gateway: ctx.gateway ?? "",
    worksDone: report?.worksDone ?? "",
    equipment,
    clientSignerName: contact?.name ?? "",
    clientSignerPosition: contact?.position ?? "",
    clientSignerEmail: contact?.email ?? "",
    clientItName: "",
    clientItPosition: "",
    technicianName: responsible ?? "",
    technicianPosition: "Técnico instalador",
    engineerName: report?.leaderName ?? "",
    includeAnnex: projectAnnex ? projectAnnex.status !== "SIGNED" : isStarlink,
    annex,
    projectAnnex: projectAnnex ? { status: projectAnnex.status, number: projectAnnex.number } : null,
    clientEmails: project.client.contacts.filter((c) => c.email).map((c) => ({ name: c.name, email: c.email!, position: c.position })),
  };
}

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

export async function createAct(projectId: string, input: z.infer<typeof createActSchema>, userId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { deletedAt: true } });
  if (!project || project.deletedAt) throw HttpError.notFound("Proyecto no encontrado.");
  const act = await prisma.deliveryAct.create({
    data: { ...input, equipment: input.equipment ?? [], annex: input.annex ?? {}, projectId, createdById: userId, token: newToken() },
    include: { createdBy: { select: { name: true, email: true } } },
  });
  return view(act);
}

function assertEditable(act: { status: string }) {
  if (act.status === "SIGNED") throw HttpError.badRequest("El acta ya fue firmada por el cliente y no puede modificarse.");
  if (act.status === "SENT") throw HttpError.badRequest("El acta está enviada al cliente. Cancele el envío para editarla (el enlace anterior dejará de funcionar).");
}

export async function updateAct(projectId: string, actId: string, input: z.infer<typeof updateActSchema>) {
  const current = await getOwned(projectId, actId);
  assertEditable(current);
  const ip = input.publicIp !== undefined ? input.publicIp : current.publicIp;
  const gw = input.gateway !== undefined ? input.gateway : current.gateway;
  if (ip && ip !== NO_PUBLIC_IP && gw) {
    const problem = gatewayProblem(ip, gw);
    if (problem) throw HttpError.badRequest(problem);
  }
  const act = await prisma.deliveryAct.update({ where: { id: actId }, data: input, include: { createdBy: { select: { name: true, email: true } } } });
  return view(act);
}

export async function archiveAct(projectId: string, actId: string) {
  await getOwned(projectId, actId);
  await prisma.deliveryAct.update({ where: { id: actId }, data: { deletedAt: new Date() } });
}

export async function storeSignature(projectId: string, dataUrl: string, prefix: string): Promise<string> {
  const raw = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
  let png: Buffer;
  try {
    png = await sharp(raw).trim({ threshold: 10 }).resize({ width: 900, height: 300, fit: "inside", withoutEnlargement: true }).png().toBuffer();
  } catch {
    throw HttpError.badRequest("La firma no es una imagen válida o está vacía.");
  }
  const dir = projectDir(projectId, "reports");
  const file = path.join(dir, `${prefix}-${Date.now()}-${randomBytes(4).toString("hex")}.png`);
  await fs.writeFile(file, png);
  return toRelative(file);
}

/** Imagen de la firma de Plus Service guardada (para mostrarla en la pantalla del acta). */
export async function plusSignatureFile(projectId: string, actId: string, who: string): Promise<string | null> {
  const act = await getOwned(projectId, actId);
  const p = who === "technician" ? act.technicianSignaturePath : who === "engineer" ? act.engineerSignaturePath : null;
  return p ? absolutePath(p) : null;
}

/** Firma de Plus Service (técnico en sitio o ingeniero): dibujada o subida como imagen en la aplicación. */
export async function setPlusSignature(projectId: string, actId: string, input: z.infer<typeof plusSignatureSchema>) {
  assertEditable(await getOwned(projectId, actId));
  const pathValue = input.dataUrl ? await storeSignature(projectId, input.dataUrl, `firma-${input.who}`) : null;
  const act = await prisma.deliveryAct.update({
    where: { id: actId },
    data: input.who === "technician" ? { technicianSignaturePath: pathValue } : { engineerSignaturePath: pathValue },
    include: { createdBy: { select: { name: true, email: true } } },
  });
  return view(act);
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

export async function signatureUri(p: string | null): Promise<string> {
  if (!p) return "";
  try {
    return `data:image/png;base64,${(await fs.readFile(absolutePath(p))).toString("base64")}`;
  } catch {
    return "";
  }
}

export const longDate = (d: Date) => d.toLocaleDateString("es-GT", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

type ActRow = Awaited<ReturnType<typeof getOwned>>;

async function buildPdf(act: ActRow, evidence: [string, string][] | null, opts: { forPrint?: boolean } = {}): Promise<Buffer> {
  const project = await prisma.project.findUniqueOrThrow({ where: { id: act.projectId }, include: { client: true } });
  // Borrador: el Anexo I vigente del proyecto (paso 2). Enviada o firmada: la instantánea guardada al enviar.
  let includeAnnex = act.includeAnnex;
  let annex = (act.annex ?? {}) as AnnexData;
  if (act.status === "DRAFT") {
    const projectAnnex = await prisma.serviceAnnex.findUnique({ where: { projectId: act.projectId } });
    if (projectAnnex) {
      includeAnnex = projectAnnex.status !== "SIGNED";
      annex = annexWithDate(projectAnnex);
    }
  }
  const data: ActPdfData = {
    docNumber: actNumber(act.number),
    date: dateOnly(act.actDate),
    longDate: longDate(act.actDate),
    clientName: project.client.name,
    installationNumber: act.installationNumber ?? "",
    serviceType: act.serviceType ?? "",
    deliveryAddress: act.deliveryAddress ?? "",
    publicIp: act.publicIp ?? "",
    gateway: act.publicIp === NO_PUBLIC_IP ? "" : act.gateway ?? "",
    worksDone: act.worksDone ?? "",
    equipment: readEquipment(act.equipment),
    conformity: (act.conformity as "SI" | "NO" | null) ?? null,
    clientComments: act.clientComments,
    clientSigner: {
      name: act.signedName ?? act.clientSignerName ?? "",
      position: act.signedPosition ?? act.clientSignerPosition ?? "",
      signature: await signatureUri(act.signaturePath),
    },
    clientIt: { name: act.clientItName ?? "", position: act.clientItPosition ?? "" },
    technician: { name: act.technicianName ?? "", position: act.technicianPosition ?? "", signature: await signatureUri(act.technicianSignaturePath) },
    engineer: { name: act.engineerName ?? "", signature: await signatureUri(act.engineerSignaturePath) },
    includeAnnex,
    annex,
    evidence,
    // Para firma física se imprime limpio: sin la marca de agua "PENDIENTE DE FIRMA".
    draft: !opts.forPrint && act.status !== "SIGNED",
  };
  return finishPdf(await renderHtmlToPdf(actTemplate(data), { cssPageMargins: true, fitPage: ACT_FIT_PAGE }), actNumber(act.number), { cover: false });
}

function fileName(act: { number: number }, signed: boolean, forPrint = false) {
  return `${actNumber(act.number)}-Acta-de-entrega${signed ? "-firmada" : forPrint ? "-para-firma" : ""}.pdf`;
}

/**
 * PDF del acta: el firmado (guardado tal cual se firmó), una vista previa "pendiente de firma" o,
 * con forPrint, el documento limpio para imprimir y firmar a mano.
 */
export async function actPdf(act: ActRow, forPrint = false): Promise<{ buffer: Buffer; fileName: string }> {
  if (act.status === "SIGNED" && act.signedPdfPath) {
    return { buffer: await fs.readFile(absolutePath(act.signedPdfPath)), fileName: fileName(act, true) };
  }
  if (forPrint) await assertReadyForSignature(act);
  return { buffer: await buildPdf(act, null, { forPrint }), fileName: fileName(act, false, forPrint) };
}

export async function actPdfForProject(projectId: string, actId: string, forPrint = false) {
  return actPdf(await syncActFromReport(await getOwned(projectId, actId)), forPrint);
}

/** Lo mismo que se exige para enviar a firma digital, también para imprimir y firmar en físico. */
async function assertReadyForSignature(act: ActRow) {
  assertNetworkData(act);
  const project = await prisma.project.findUniqueOrThrow({ where: { id: act.projectId }, include: { projectType: { select: { code: true } } } });
  const projectAnnex = await prisma.serviceAnnex.findUnique({ where: { projectId: act.projectId }, select: { status: true } });
  if (isStarlinkProject(project) && (!projectAnnex || projectAnnex.status === "DRAFT")) {
    throw HttpError.badRequest("Primero llene el Anexo I del proyecto (pestaña «Anexo I») y márquelo como completo; luego imprima o envíe la hoja de entrega.");
  }
}

/**
 * Firma física: se sube el acta impresa y firmada a mano (PDF o fotos). Queda firmada con ese
 * archivo como documento oficial y el enlace de firma digital, si existía, deja de funcionar.
 */
export async function signActPhysically(projectId: string, actId: string, input: PhysicalSignInput, files: Express.Multer.File[] | undefined, userId: string) {
  const act = await syncActFromReport(await getOwned(projectId, actId));
  if (act.status === "SIGNED") throw HttpError.badRequest("El acta ya está firmada.");
  const signedAt = physicalSignedAt(input.signedDate);
  const pdf = await scanToPdf(files);
  const pdfSha = createHash("sha256").update(pdf).digest("hex");
  const number = actNumber(act.number);
  const pdfFile = path.join(projectDir(act.projectId, "reports"), `${number}-firmada-fisica-${randomBytes(4).toString("hex")}.pdf`);
  await fs.writeFile(pdfFile, pdf);
  const projectAnnex = await prisma.serviceAnnex.findUnique({ where: { projectId } });
  const annexSnapshot = act.status === "DRAFT" && projectAnnex ? { includeAnnex: projectAnnex.status !== "SIGNED", annex: annexWithDate(projectAnnex) as object } : {};
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  const updated = await prisma.deliveryAct.update({
    where: { id: act.id },
    data: {
      status: "SIGNED",
      token: newToken(),
      signedAt,
      signedName: input.signedName,
      signedPosition: input.signedPosition || null,
      conformity: input.conformity ?? "SI",
      clientComments: input.comments || null,
      signaturePath: null,
      signerIp: null,
      signerUserAgent: physicalSignNote(user?.name ?? "Plus Service"),
      signedPdfPath: toRelative(pdfFile),
      signedPdfSha256: pdfSha,
      ...annexSnapshot,
    },
    include: { createdBy: { select: { name: true, email: true } } },
  });
  return view(updated);
}

// ---------------------------------------------------------------------------
// Envío y firma
// ---------------------------------------------------------------------------

const signUrl = (token: string) => `${env.appUrl.replace(/\/+$/, "")}/firma/${token}`;

export function mail(title: string, body: string, cta?: { text: string; url: string }) {
  const c = env.company;
  return `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:'Segoe UI',Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden">
<tr><td style="background:#00b0f0;padding:16px 24px;color:#fff;font-size:16px;font-weight:600">${esc(c.brand)} · ${esc(title)}</td></tr>
<tr><td style="padding:24px 28px;color:#0f172a;font-size:14px;line-height:1.55">${body}</td></tr>
${cta ? `<tr><td style="padding:0 28px 26px"><a href="${cta.url}" style="display:inline-block;background:#588226;color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:8px">${esc(cta.text)}</a></td></tr>` : ""}
<tr><td style="background:#f4f9ec;padding:12px 28px;color:#64748b;font-size:11px">${esc(c.legalName)} · ${esc(c.website.replace(/^https?:\/\//, ""))} · WhatsApp ${esc(c.whatsapp)} · ${esc(c.email)}</td></tr>
</table></td></tr></table></body></html>`;
}

/** Obligatorio para enviar: IP pública con prefijo + puerta de enlace (o "No aplica"). */
function assertNetworkData(act: { publicIp: string | null; gateway: string | null }) {
  if (!act.publicIp) throw HttpError.badRequest("Falta la IP pública con su prefijo (p. ej. 190.56.10.20/30) y la puerta de enlace asignada. Si el servicio no tiene IP pública, marque «No aplica».");
  if (act.publicIp === NO_PUBLIC_IP) return;
  if (!parseCidr(act.publicIp)) {
    throw HttpError.badRequest(`Agregue el prefijo a la IP pública ${act.publicIp} (p. ej. ${act.publicIp.split("/")[0]}/30), tal como la asignó el proveedor.`);
  }
  if (!act.gateway) throw HttpError.badRequest("Falta la puerta de enlace asignada a la IP pública.");
  const problem = gatewayProblem(act.publicIp, act.gateway);
  if (problem) throw HttpError.badRequest(problem);
}

export async function sendAct(projectId: string, actId: string, input: z.infer<typeof sendActSchema>, userId: string) {
  const act = await syncActFromReport(await getOwned(projectId, actId));
  if (act.status === "SIGNED") throw HttpError.badRequest("El acta ya fue firmada.");
  if (!env.emailEnabled || !env.smtpHost) throw HttpError.badRequest("El envío de correos no está configurado en el servidor (SMTP).");
  if (!act.clientSignerName) throw HttpError.badRequest("Indique el nombre del contacto del cliente que firmará.");
  assertNetworkData(act);
  const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId }, include: { client: true, projectType: { select: { code: true } } } });
  // Proceso Starlink: la hoja de entrega (paso 3) va después del Anexo I (paso 2).
  const projectAnnex = await prisma.serviceAnnex.findUnique({ where: { projectId } });
  if (isStarlinkProject(project) && (!projectAnnex || projectAnnex.status === "DRAFT")) {
    throw HttpError.badRequest("Primero llene el Anexo I del proyecto (pestaña «Anexo I») y márquelo como completo; luego envíe la hoja de entrega.");
  }
  // Instantánea del anexo: lo que firma el cliente queda fijo aunque luego se edite el proyecto.
  const annexSnapshot = projectAnnex ? { includeAnnex: projectAnnex.status !== "SIGNED", annex: annexWithDate(projectAnnex) as object } : {};
  const sender = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  // Cada envío genera un enlace nuevo: los enlaces de envíos anteriores dejan de funcionar.
  const token = newToken();
  const sentAt = new Date();
  const updated = await prisma.deliveryAct.update({
    where: { id: actId },
    data: { token, status: "SENT", sentAt, sentTo: [input.to, ...input.cc].join(", "), clientSignerEmail: input.to.toLowerCase(), viewedAt: null, ...annexSnapshot },
    include: { createdBy: { select: { name: true, email: true } } },
  });
  const number = actNumber(act.number);
  const body = `
    <p>Estimado(a) <b>${esc(act.clientSignerName)}</b>:</p>
    <p>${esc(env.company.brand)} le envía el <b>acta de entrega y aceptación ${number}</b>${updated.includeAnnex ? " con su <b>Anexo I</b>" : ""} del servicio
    <b>${esc(act.serviceType ?? project.name)}</b> para <b>${esc(project.client.name)}</b>.</p>
    ${input.message ? `<p style="background:#f8fafc;border-left:3px solid #00b0f0;padding:8px 12px">${esc(input.message).replace(/\n/g, "<br/>")}</p>` : ""}
    <p>Para revisarla y firmarla, abra el siguiente enlace desde su computadora o teléfono. Podrá ver el documento completo, indicar su conformidad y firmar en pantalla.
    Al firmar recibirá en este correo una copia del documento firmado.</p>
    <p style="font-size:12px;color:#64748b">El enlace es personal y vence el ${esc(longDateTime(new Date(sentAt.getTime() + LINK_DAYS * 86400_000)))}. Enviado por ${esc(sender?.name ?? env.company.brand)}.</p>`;
  await sendEmail({ to: input.to, subject: `Firma requerida: acta de entrega ${number} · ${project.client.name}`, html: mail("Acta de entrega y aceptación", body, { text: "Revisar y firmar el acta", url: signUrl(token) }) });
  if (input.cc.length) {
    await sendEmail({
      to: input.cc,
      subject: `Copia: acta de entrega ${number} enviada a firma · ${project.client.name}`,
      html: mail("Acta de entrega y aceptación", `<p>Se envió a <b>${esc(input.to)}</b> el acta de entrega ${number} para su firma. Recibirá una copia cuando esté firmada.</p>`),
    });
  }
  const last = await prisma.notificationLog.findFirst({ where: { channel: "EMAIL", target: input.to }, orderBy: { createdAt: "desc" } });
  if (last && last.status === "FAILED") {
    // El acta queda enviada (el enlace es válido) pero se avisa que el correo no salió.
    throw HttpError.badRequest(`No se pudo enviar el correo a ${input.to}: ${last.error ?? "error SMTP"}. Intente de nuevo.`);
  }
  return view(updated);
}

/** Cancela el envío: vuelve a borrador y el enlace enviado deja de funcionar. */
export async function cancelSend(projectId: string, actId: string) {
  const act = await getOwned(projectId, actId);
  if (act.status !== "SENT") throw HttpError.badRequest("El acta no está pendiente de firma.");
  const updated = await prisma.deliveryAct.update({
    where: { id: actId },
    data: { status: "DRAFT", token: newToken(), sentAt: null, viewedAt: null },
    include: { createdBy: { select: { name: true, email: true } } },
  });
  return view(updated);
}

// --------------------------------------------------------------- Lado del cliente (enlace público)

export async function findByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const act = await prisma.deliveryAct.findUnique({ where: { token }, include: { createdBy: { select: { name: true, email: true } } } });
  if (!act || act.deletedAt || act.status === "DRAFT") return null;
  return act;
}

export function isExpired(act: { sentAt: Date | null; status: string }) {
  return act.status === "SENT" && (!act.sentAt || Date.now() - act.sentAt.getTime() > LINK_DAYS * 86400_000);
}

export async function markViewed(act: ActRow) {
  if (!act.viewedAt) await prisma.deliveryAct.update({ where: { id: act.id }, data: { viewedAt: new Date() } }).catch(() => undefined);
}

export async function publicSummary(act: ActRow) {
  const project = await prisma.project.findUniqueOrThrow({ where: { id: act.projectId }, include: { client: true } });
  return {
    number: actNumber(act.number),
    status: act.status,
    clientName: project.client.name,
    projectName: project.name,
    date: dateOnly(act.actDate),
    installationNumber: act.installationNumber,
    serviceType: act.serviceType,
    deliveryAddress: act.deliveryAddress,
    publicIp: act.publicIp,
    gateway: act.publicIp === NO_PUBLIC_IP ? null : act.gateway,
    worksDone: act.worksDone,
    equipment: readEquipment(act.equipment),
    includeAnnex: act.includeAnnex,
    signerName: act.clientSignerName,
    signerPosition: act.clientSignerPosition,
    itName: act.clientItName,
    itPosition: act.clientItPosition,
    signedAt: act.signedAt,
    signedName: act.signedName,
  };
}

export async function signAct(act: ActRow, input: z.infer<typeof signSchema>, meta: { ip: string; userAgent: string }) {
  if (act.status !== "SENT") throw HttpError.badRequest("Este documento ya no está disponible para firma.");
  if (isExpired(act)) throw HttpError.badRequest("El enlace de firma venció. Solicite a Plus Service un nuevo envío.");

  const signaturePath = await storeSignature(act.projectId, input.signature, "firma-cliente");
  const signedAt = new Date();
  const sigSha = createHash("sha256").update(await fs.readFile(absolutePath(signaturePath))).digest("hex");

  // Se reserva la firma de forma atómica (evita doble firma con dos clics o dos pestañas).
  const claimed = await prisma.deliveryAct.updateMany({
    where: { id: act.id, status: "SENT", token: act.token },
    data: {
      status: "SIGNED",
      signedAt,
      signedName: input.name,
      signedPosition: input.position || null,
      conformity: input.conformity,
      clientComments: input.comments || null,
      clientItName: input.itName || act.clientItName,
      clientItPosition: input.itPosition || act.clientItPosition,
      signaturePath,
      signerIp: meta.ip,
      signerUserAgent: meta.userAgent.slice(0, 300),
    },
  });
  if (claimed.count === 0) throw HttpError.badRequest("Este documento ya fue firmado.");

  const signed = await prisma.deliveryAct.findUniqueOrThrow({ where: { id: act.id }, include: { createdBy: { select: { name: true, email: true } } } });
  const number = actNumber(signed.number);
  const evidence: [string, string][] = [
    ["Firmado por", `${input.name}${input.position ? ` · ${input.position}` : ""}`],
    ["Correo del firmante", signed.clientSignerEmail ?? "—"],
    ["Fecha y hora", longDateTime(signedAt)],
    ["Conformidad", input.conformity === "SI" ? "Conforme con el servicio" : "NO conforme (ver comentarios)"],
    ["Dirección IP", meta.ip || "—"],
    ["Dispositivo", meta.userAgent.slice(0, 160) || "—"],
    ["Huella de la firma", `SHA-256 ${sigSha}`],
    ["Documento", `${number} · firmado mediante enlace personal enviado por correo electrónico (firma electrónica simple)`],
  ];
  const pdf = await buildPdf(signed, evidence);
  const pdfSha = createHash("sha256").update(pdf).digest("hex");
  const dir = projectDir(signed.projectId, "reports");
  const pdfFile = path.join(dir, `${number}-firmada-${randomBytes(4).toString("hex")}.pdf`);
  await fs.writeFile(pdfFile, pdf);
  await prisma.deliveryAct.update({ where: { id: signed.id }, data: { signedPdfPath: toRelative(pdfFile), signedPdfSha256: pdfSha } });

  const project = await prisma.project.findUniqueOrThrow({ where: { id: signed.projectId }, include: { client: true } });
  const attachment = [{ filename: fileName(signed, true), content: pdf }];
  const summary = `<p>Acta <b>${number}</b> · ${esc(project.client.name)} · ${esc(signed.serviceType ?? project.name)}</p>
    <p>Firmada por <b>${esc(input.name)}</b>${input.position ? ` (${esc(input.position)})` : ""} el ${esc(longDateTime(signedAt))}.<br/>
    Conformidad del servicio: <b>${input.conformity === "SI" ? "SÍ" : "NO"}</b>${input.comments ? `<br/>Comentarios: ${esc(input.comments)}` : ""}</p>
    <p style="font-size:12px;color:#64748b">Huella SHA-256 del documento firmado: ${pdfSha}</p>`;

  // Copia al cliente.
  if (signed.clientSignerEmail) {
    await sendEmail({
      to: signed.clientSignerEmail,
      subject: `Acta de entrega ${number} firmada · ${env.company.brand}`,
      html: mail("Acta firmada", `<p>Gracias por su firma. Adjuntamos el documento firmado para su archivo.</p>${summary}`),
      attachments: attachment,
    });
  }
  // Aviso a Plus Service (quien la creó + correo de proyectos).
  const internal = Array.from(new Set([env.company.email, signed.createdBy.email].filter(Boolean).map((e) => e.toLowerCase())));
  if (internal.length) {
    await sendEmail({
      to: internal,
      subject: `${input.conformity === "SI" ? "✔ Firmada" : "⚠ Firmada NO conforme"}: acta ${number} · ${project.client.name}`,
      html: mail("Firma recibida", `<p>El cliente firmó el acta de entrega y aceptación.</p>${summary}`, { text: "Abrir el proyecto", url: `${env.appUrl}/proyectos/${project.id}` }),
      attachments: attachment,
    });
  }
  await notifyUser(
    signed.createdById,
    `Acta ${number} firmada`,
    `${input.name} firmó el acta de entrega de ${project.name} (${input.conformity === "SI" ? "conforme" : "NO conforme"}).`,
    project.id
  ).catch((err) => logger.warn("No se pudo notificar la firma", { error: err?.message }));

  return signed;
}
