import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { env } from "../../config/env";
import { logger } from "../../lib/logger";
import { HttpError } from "../../utils/httpError";
import { absolutePath, projectDir, toRelative } from "../../lib/storage";
import { renderHtmlToPdf } from "../../lib/pdfRenderer";
import { esc } from "../pdf/pdf.templates";
import { sendEmail, notifyUser } from "../notifications/notifications.service";
import { finishPdf, longDateTime } from "../workReports/workReports.pdf";
import { ACT_FIT_PAGE, annexOnlyTemplate, ActPdfData, AnnexData } from "./deliveryActs.template";
import {
  annexSchema,
  annexWithDate,
  defaultAnnex,
  LINK_DAYS,
  loanRow,
  longDate,
  mail,
  newToken,
  NO_PUBLIC_IP,
  signatureUri,
  storeSignature,
  todayGT,
} from "./deliveryActs.service";
import { filledEquipment, mergeEquipment, readEquipment } from "../../lib/equipment";
import { physicalSignedAt, physicalSignNote, scanToPdf, type PhysicalSignInput } from "./physicalSign";

/**
 * Anexo I (paso 2 del proceso Starlink): lo llena un administrador con el formato de papel, se
 * descarga en PDF y se envía al cliente para que su representante legal lo firme en línea
 * (/firma/anexo/<token>), igual que la hoja de entrega.
 */

export const annexNumber = (n: number) => `ANX-${String(n).padStart(6, "0")}`;

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (AAAA-MM-DD).")
  .transform((v) => new Date(`${v}T00:00:00.000Z`));

export const saveAnnexSchema = z.object({ annexDate: dateOnly.optional(), data: annexSchema }).strict();

const emailList = z.array(z.string().trim().email("Correo inválido.").max(200)).max(10);
export const sendAnnexSchema = z
  .object({ to: z.string().trim().email("Correo del cliente inválido.").max(200), cc: emailList.optional().default([]), message: z.string().trim().max(2000).optional() })
  .strict();

export const signAnnexSchema = z
  .object({
    name: z.string().trim().min(3, "Escriba su nombre completo.").max(160),
    position: z.string().trim().max(160).optional().default(""),
    accept: z.literal(true, { errorMap: () => ({ message: "Debe confirmar que revisó el documento." }) }),
    signature: z
      .string()
      .max(2_000_000, "La firma es demasiado grande.")
      .regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, "Firma inválida."),
  })
  .strict();

type AnnexRow = NonNullable<Awaited<ReturnType<typeof findRow>>>;

const INCLUDE = { createdBy: { select: { name: true, email: true } }, completedBy: { select: { name: true } } } as const;

function findRow(projectId: string) {
  return prisma.serviceAnnex.findUnique({ where: { projectId }, include: INCLUDE });
}

/** Lo que ve la administración: sin el token (el enlace solo viaja por correo). */
function view(a: AnnexRow) {
  const { token: _t, ...rest } = a;
  return { ...rest, docNumber: annexNumber(a.number), linkExpiresAt: a.sentAt ? new Date(a.sentAt.getTime() + LINK_DAYS * 86400_000) : null };
}

async function getOwned(projectId: string) {
  const a = await findRow(projectId);
  if (!a) throw HttpError.notFound("El proyecto aún no tiene Anexo I.");
  return a;
}

// ---------------------------------------------------------------------------
// "Se llena una sola vez": datos del informe y de los técnicos → anexo
// ---------------------------------------------------------------------------

const norm = (s?: string) => (s ?? "").trim().toLowerCase();

/**
 * Mientras el anexo no se haya enviado, completa los campos vacíos con lo que ya está en el
 * proyecto / informe y agrega al comodato los equipos con serie que registraron los técnicos.
 * Nunca pisa lo que el administrador escribió.
 */
async function syncFromReport(a: AnnexRow): Promise<AnnexRow> {
  if (a.status === "SENT" || a.status === "SIGNED") return a;
  const def = await defaultAnnex(a.projectId);
  const cur = { ...((a.data ?? {}) as AnnexData) };
  let changed = false;
  const textKeys = ["serviceName", "serviceId", "quoteNumber", "place", "client", "contactTech", "phone", "email", "address", "product", "installAddress", "installDetail", "plusLegalRep"] as const;
  for (const k of textKeys) {
    if (!cur[k]?.trim() && def[k]?.trim()) {
      cur[k] = def[k];
      changed = true;
    }
  }
  const billing = { ...(cur.billing ?? {}) };
  for (const k of ["name", "nit", "address", "phone"] as const) {
    if (!billing[k]?.trim() && def.billing?.[k]?.trim()) {
      billing[k] = def.billing[k];
      changed = true;
    }
  }
  cur.billing = billing;
  if (!cur.services?.some((s) => s.description?.trim()) && def.services?.length) {
    cur.services = def.services;
    changed = true;
  }
  // Equipos en comodato desde los equipos con serie del informe / reportes del día.
  const project = await prisma.project.findUniqueOrThrow({ where: { id: a.projectId }, select: { id: true } });
  const report = await prisma.workReport.findFirst({ where: { projectId: project.id, deletedAt: null }, orderBy: { createdAt: "desc" }, select: { equipment: true } });
  const daily = await prisma.dailyReport.findMany({ where: { projectId: project.id }, select: { equipment: true } });
  const source = filledEquipment(mergeEquipment(report ? readEquipment(report.equipment) : [], ...daily.map((d) => readEquipment(d.equipment))));
  const loan = [...(cur.loanEquipment ?? [])].filter((r) => r.description?.trim() || r.quantity?.trim() || r.value?.trim());
  for (const e of source) {
    const row = loanRow(e);
    const base = norm(row.description.split(" · S/N ")[0]);
    if (e.serial && loan.some((r) => norm(r.description).includes(norm(e.serial)))) continue;
    const slot = loan.find((r) => norm(r.description) === base || norm(r.description) === norm(e.name));
    if (slot) {
      if (e.serial && !norm(slot.description).includes("s/n")) {
        slot.description = row.description;
        changed = true;
      }
      continue;
    }
    loan.push(row);
    changed = true;
  }
  cur.loanEquipment = loan;
  if (!changed) return a;
  return prisma.serviceAnnex.update({ where: { id: a.id }, data: { data: cur as object }, include: INCLUDE });
}

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

export async function getAnnex(projectId: string) {
  const a = await findRow(projectId);
  if (!a) return { annex: null, defaults: await defaultAnnex(projectId) };
  return { annex: view(await syncFromReport(a)), defaults: null };
}

export async function createAnnex(projectId: string, input: z.infer<typeof saveAnnexSchema>, userId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { deletedAt: true } });
  if (!project || project.deletedAt) throw HttpError.notFound("Proyecto no encontrado.");
  if (await findRow(projectId)) throw HttpError.conflict("El proyecto ya tiene su Anexo I.");
  const { date: _d, ...data } = input.data;
  const a = await prisma.serviceAnnex.create({
    data: { projectId, annexDate: input.annexDate ?? todayGT(), data: data as object, createdById: userId },
    include: INCLUDE,
  });
  return view(await syncFromReport(a));
}

/** Campos obligatorios para marcar el anexo como completo (los mismos recuadros de la hoja de papel). */
function missingFields(d: AnnexData): string[] {
  const miss: string[] = [];
  const need = (v: string | undefined, label: string) => !v?.trim() && miss.push(label);
  need(d.serviceName, "Nombre de servicio");
  need(d.client, "Cliente");
  need(d.contactTech, "Contacto técnico");
  need(d.phone, "Teléfono");
  need(d.product, "Producto");
  need(d.installAddress, "Dirección de instalación");
  if (!d.services?.some((s) => s.description?.trim() && s.monthlyFee?.trim())) miss.push("Servicio con su tarifa mensual");
  need(d.duration, "Duración del servicio");
  need(d.billing?.name, "Nombre cliente (facturación)");
  need(d.billing?.nit, "NIT");
  need(d.billing?.address, "Dirección de facturación");
  if (!d.loanEquipment?.some((r) => r.description?.trim())) miss.push("Equipo entregado en comodato");
  need(d.clientLegalRep, "Representante legal del cliente");
  need(d.plusLegalRep, "Representante legal Plus Service");
  return miss;
}

function assertEditable(a: { status: string }) {
  if (a.status === "SIGNED") throw HttpError.badRequest("El Anexo I ya fue firmado por el cliente y no puede modificarse.");
  if (a.status === "SENT") throw HttpError.badRequest("El Anexo I está enviado al cliente. Cancele el envío para editarlo (el enlace anterior dejará de funcionar).");
}

export async function updateAnnex(projectId: string, input: z.infer<typeof saveAnnexSchema>) {
  const a = await getOwned(projectId);
  assertEditable(a);
  const { date: _d, ...data } = input.data;
  if (a.status === "COMPLETED") {
    const miss = missingFields(data);
    if (miss.length) throw HttpError.badRequest(`El anexo está marcado como completo; faltan: ${miss.join(", ")}. Complete los datos o márquelo como borrador.`);
  }
  const updated = await prisma.serviceAnnex.update({ where: { id: a.id }, data: { data: data as object, ...(input.annexDate ? { annexDate: input.annexDate } : {}) }, include: INCLUDE });
  return view(updated);
}

export async function completeAnnex(projectId: string, userId: string) {
  const a = await syncFromReport(await getOwned(projectId));
  assertEditable(a);
  const miss = missingFields(a.data as AnnexData);
  if (miss.length) throw HttpError.badRequest(`Para marcar el Anexo I como completo faltan: ${miss.join(", ")}.`);
  return view(await prisma.serviceAnnex.update({ where: { id: a.id }, data: { status: "COMPLETED", completedAt: new Date(), completedById: userId }, include: INCLUDE }));
}

export async function reopenAnnex(projectId: string) {
  const a = await getOwned(projectId);
  assertEditable(a);
  return view(await prisma.serviceAnnex.update({ where: { id: a.id }, data: { status: "DRAFT", completedAt: null, completedById: null }, include: INCLUDE }));
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

async function buildPdf(a: AnnexRow, evidence: [string, string][] | null, opts: { forPrint?: boolean } = {}): Promise<Buffer> {
  const project = await prisma.project.findUniqueOrThrow({ where: { id: a.projectId }, include: { client: true } });
  // IP pública / puerta de enlace: las de la hoja de entrega si ya se registraron.
  const act = await prisma.deliveryAct.findFirst({ where: { projectId: a.projectId, deletedAt: null, publicIp: { not: null } }, orderBy: { createdAt: "desc" } });
  const annex = annexWithDate(a);
  const docNumber = annexNumber(a.number);
  const data: ActPdfData = {
    docNumber,
    date: annex.date ?? "",
    longDate: longDate(a.annexDate),
    clientName: project.client.name,
    installationNumber: "",
    serviceType: "",
    deliveryAddress: "",
    publicIp: act?.publicIp ?? "",
    gateway: act?.publicIp === NO_PUBLIC_IP ? "" : act?.gateway ?? "",
    worksDone: "",
    equipment: [],
    conformity: null,
    clientComments: null,
    clientSigner: { name: a.signedName ?? annex.clientLegalRep ?? "", position: a.signedPosition ?? "", signature: await signatureUri(a.signaturePath) },
    clientIt: { name: "", position: "" },
    technician: { name: "", position: "", signature: "" },
    engineer: { name: "", signature: "" },
    includeAnnex: true,
    annex,
    evidence,
    // Para firma física (anexo ya completo) se imprime limpio, sin marca de agua.
    draft: !opts.forPrint && a.status !== "SIGNED",
    draftLabel: a.status === "DRAFT" ? "BORRADOR" : "PENDIENTE DE FIRMA",
  };
  return finishPdf(await renderHtmlToPdf(annexOnlyTemplate(data), { cssPageMargins: true, fitPage: ACT_FIT_PAGE }), docNumber, { cover: false });
}

const fileName = (a: { number: number }, signed: boolean, forPrint = false) => `${annexNumber(a.number)}-Anexo-I${signed ? "-firmado" : forPrint ? "-para-firma" : ""}.pdf`;

export async function annexPdf(a: AnnexRow, forPrint = false): Promise<{ buffer: Buffer; fileName: string }> {
  if (a.status === "SIGNED" && a.signedPdfPath) return { buffer: await fs.readFile(absolutePath(a.signedPdfPath)), fileName: fileName(a, true) };
  if (forPrint && a.status === "DRAFT") {
    throw HttpError.badRequest("El Anexo I está en borrador: márquelo como completo para descargarlo listo para firmar.");
  }
  return { buffer: await buildPdf(a, null, { forPrint }), fileName: fileName(a, false, forPrint) };
}

export async function annexPdfForProject(projectId: string, forPrint = false) {
  return annexPdf(await syncFromReport(await getOwned(projectId)), forPrint);
}

/** Firma física del anexo: se sube el documento impreso y firmado a mano (PDF o fotos). */
export async function signAnnexPhysically(projectId: string, input: PhysicalSignInput, files: Express.Multer.File[] | undefined, userId: string) {
  const a = await syncFromReport(await getOwned(projectId));
  if (a.status === "SIGNED") throw HttpError.badRequest("El Anexo I ya está firmado.");
  if (a.status === "DRAFT") throw HttpError.badRequest("Marque el Anexo I como completo antes de registrar la firma.");
  const signedAt = physicalSignedAt(input.signedDate);
  const pdf = await scanToPdf(files);
  const pdfSha = createHash("sha256").update(pdf).digest("hex");
  const pdfFile = path.join(projectDir(a.projectId, "reports"), `${annexNumber(a.number)}-firmado-fisico-${randomBytes(4).toString("hex")}.pdf`);
  await fs.writeFile(pdfFile, pdf);
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  const updated = await prisma.serviceAnnex.update({
    where: { id: a.id },
    data: {
      status: "SIGNED",
      token: null,
      signedAt,
      signedName: input.signedName,
      signedPosition: input.signedPosition || null,
      signaturePath: null,
      signerIp: null,
      signerUserAgent: physicalSignNote(user?.name ?? "Plus Service"),
      signedPdfPath: toRelative(pdfFile),
      signedPdfSha256: pdfSha,
    },
    include: INCLUDE,
  });
  return view(updated);
}

// ---------------------------------------------------------------------------
// Envío digital y firma del cliente
// ---------------------------------------------------------------------------

const signUrl = (token: string) => `${env.appUrl.replace(/\/+$/, "")}/firma/anexo/${token}`;

export async function sendAnnex(projectId: string, input: z.infer<typeof sendAnnexSchema>, userId: string) {
  const a = await syncFromReport(await getOwned(projectId));
  if (a.status === "SIGNED") throw HttpError.badRequest("El Anexo I ya fue firmado.");
  if (a.status === "DRAFT") throw HttpError.badRequest("Marque el Anexo I como completo antes de enviarlo al cliente.");
  if (!env.emailEnabled || !env.smtpHost) throw HttpError.badRequest("El envío de correos no está configurado en el servidor (SMTP).");
  const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId }, include: { client: true } });
  const sender = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  const d = a.data as AnnexData;
  const token = newToken();
  const sentAt = new Date();
  const updated = await prisma.serviceAnnex.update({
    where: { id: a.id },
    data: { token, status: "SENT", sentAt, sentTo: [input.to, ...input.cc].join(", "), signerEmail: input.to.toLowerCase(), viewedAt: null },
    include: INCLUDE,
  });
  const number = annexNumber(a.number);
  const body = `
    <p>Estimado(a) <b>${esc(d.clientLegalRep || d.contactTech || project.client.name)}</b>:</p>
    <p>${esc(env.company.brand)} le envía el <b>Anexo I ${number}</b> del servicio <b>${esc(d.serviceName ?? project.name)}</b> para <b>${esc(project.client.name)}</b>:
    información del enlace, tarifa mensual, duración del servicio, datos de facturación y equipo entregado en comodato.</p>
    ${input.message ? `<p style="background:#f8fafc;border-left:3px solid #00b0f0;padding:8px 12px">${esc(input.message).replace(/\n/g, "<br/>")}</p>` : ""}
    <p>Para revisarlo y firmarlo, abra el siguiente enlace desde su computadora o teléfono. Al firmar recibirá en este correo una copia del documento firmado.</p>
    <p style="font-size:12px;color:#64748b">El enlace es personal y vence el ${esc(longDateTime(new Date(sentAt.getTime() + LINK_DAYS * 86400_000)))}. Enviado por ${esc(sender?.name ?? env.company.brand)}.</p>`;
  await sendEmail({ to: input.to, subject: `Firma requerida: Anexo I ${number} · ${project.client.name}`, html: mail("Anexo I del servicio", body, { text: "Revisar y firmar el Anexo I", url: signUrl(token) }) });
  if (input.cc.length) {
    await sendEmail({
      to: input.cc,
      subject: `Copia: Anexo I ${number} enviado a firma · ${project.client.name}`,
      html: mail("Anexo I del servicio", `<p>Se envió a <b>${esc(input.to)}</b> el Anexo I ${number} para su firma. Recibirá una copia cuando esté firmado.</p>`),
    });
  }
  const last = await prisma.notificationLog.findFirst({ where: { channel: "EMAIL", target: input.to }, orderBy: { createdAt: "desc" } });
  if (last && last.status === "FAILED") throw HttpError.badRequest(`No se pudo enviar el correo a ${input.to}: ${last.error ?? "error SMTP"}. Intente de nuevo.`);
  return view(updated);
}

export async function cancelAnnexSend(projectId: string) {
  const a = await getOwned(projectId);
  if (a.status !== "SENT") throw HttpError.badRequest("El Anexo I no está pendiente de firma.");
  return view(await prisma.serviceAnnex.update({ where: { id: a.id }, data: { status: "COMPLETED", token: null, sentAt: null, viewedAt: null }, include: INCLUDE }));
}

// --------------------------------------------------------------- Lado del cliente (enlace público)

export async function findAnnexByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const a = await prisma.serviceAnnex.findUnique({ where: { token }, include: INCLUDE });
  if (!a || (a.status !== "SENT" && a.status !== "SIGNED")) return null;
  return a;
}

export function isAnnexExpired(a: { sentAt: Date | null; status: string }) {
  return a.status === "SENT" && (!a.sentAt || Date.now() - a.sentAt.getTime() > LINK_DAYS * 86400_000);
}

export async function markAnnexViewed(a: AnnexRow) {
  if (!a.viewedAt) await prisma.serviceAnnex.update({ where: { id: a.id }, data: { viewedAt: new Date() } }).catch(() => undefined);
}

export async function annexPublicSummary(a: AnnexRow) {
  const project = await prisma.project.findUniqueOrThrow({ where: { id: a.projectId }, include: { client: true } });
  const d = annexWithDate(a);
  return { number: annexNumber(a.number), status: a.status, clientName: project.client.name, projectName: project.name, longDate: longDate(a.annexDate), data: d, signedAt: a.signedAt, signedName: a.signedName };
}

export async function signAnnex(a: AnnexRow, input: z.infer<typeof signAnnexSchema>, meta: { ip: string; userAgent: string }) {
  if (a.status !== "SENT") throw HttpError.badRequest("Este documento ya no está disponible para firma.");
  if (isAnnexExpired(a)) throw HttpError.badRequest("El enlace de firma venció. Solicite a Plus Service un nuevo envío.");
  const signaturePath = await storeSignature(a.projectId, input.signature, "firma-anexo");
  const signedAt = new Date();
  const sigSha = createHash("sha256").update(await fs.readFile(absolutePath(signaturePath))).digest("hex");
  const claimed = await prisma.serviceAnnex.updateMany({
    where: { id: a.id, status: "SENT", token: a.token },
    data: { status: "SIGNED", signedAt, signedName: input.name, signedPosition: input.position || null, signaturePath, signerIp: meta.ip, signerUserAgent: meta.userAgent.slice(0, 300) },
  });
  if (claimed.count === 0) throw HttpError.badRequest("Este documento ya fue firmado.");

  const signed = await prisma.serviceAnnex.findUniqueOrThrow({ where: { id: a.id }, include: INCLUDE });
  const number = annexNumber(signed.number);
  const evidence: [string, string][] = [
    ["Firmado por", `${input.name}${input.position ? ` · ${input.position}` : ""}`],
    ["Correo del firmante", signed.signerEmail ?? "—"],
    ["Fecha y hora", longDateTime(signedAt)],
    ["Dirección IP", meta.ip || "—"],
    ["Dispositivo", meta.userAgent.slice(0, 160) || "—"],
    ["Huella de la firma", `SHA-256 ${sigSha}`],
    ["Documento", `${number} · firmado mediante enlace personal enviado por correo electrónico (firma electrónica simple)`],
  ];
  const pdf = await buildPdf(signed, evidence);
  const pdfSha = createHash("sha256").update(pdf).digest("hex");
  const pdfFile = path.join(projectDir(signed.projectId, "reports"), `${number}-firmado-${randomBytes(4).toString("hex")}.pdf`);
  await fs.writeFile(pdfFile, pdf);
  await prisma.serviceAnnex.update({ where: { id: signed.id }, data: { signedPdfPath: toRelative(pdfFile), signedPdfSha256: pdfSha } });

  const project = await prisma.project.findUniqueOrThrow({ where: { id: signed.projectId }, include: { client: true } });
  const attachment = [{ filename: fileName(signed, true), content: pdf }];
  const summary = `<p>Anexo I <b>${number}</b> · ${esc(project.client.name)} · ${esc((signed.data as AnnexData).serviceName ?? project.name)}</p>
    <p>Firmado por <b>${esc(input.name)}</b>${input.position ? ` (${esc(input.position)})` : ""} el ${esc(longDateTime(signedAt))}.</p>
    <p style="font-size:12px;color:#64748b">Huella SHA-256 del documento firmado: ${pdfSha}</p>`;
  if (signed.signerEmail) {
    await sendEmail({
      to: signed.signerEmail,
      subject: `Anexo I ${number} firmado · ${env.company.brand}`,
      html: mail("Anexo I firmado", `<p>Gracias por su firma. Adjuntamos el documento firmado para su archivo.</p>${summary}`),
      attachments: attachment,
    });
  }
  const internal = Array.from(new Set([env.company.email, signed.createdBy.email].filter(Boolean).map((e) => e.toLowerCase())));
  if (internal.length) {
    await sendEmail({
      to: internal,
      subject: `✔ Firmado: Anexo I ${number} · ${project.client.name}`,
      html: mail("Firma recibida", `<p>El cliente firmó el Anexo I. Ya puede enviarse la hoja de entrega.</p>${summary}`, { text: "Abrir el proyecto", url: `${env.appUrl}/proyectos/${project.id}` }),
      attachments: attachment,
    });
  }
  await notifyUser(signed.createdById, `Anexo I ${number} firmado`, `${input.name} firmó el Anexo I de ${project.name}.`, project.id).catch((err) =>
    logger.warn("No se pudo notificar la firma del anexo", { error: err?.message })
  );
  return signed;
}
