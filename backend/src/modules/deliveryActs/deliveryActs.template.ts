import fs from "node:fs";
import path from "node:path";
import { esc } from "../pdf/pdf.templates";
import type { EquipmentItem } from "../../lib/equipment";

/**
 * Acta de entrega y aceptación + Anexo I, con el mismo formato de las hojas de Plusservice
 * (franjas celestes, recuadro de datos a la derecha del logo y recuadros de firma).
 */

function dataUri(file: string, mime: string): string {
  try {
    return `data:${mime};base64,${fs.readFileSync(file).toString("base64")}`;
  } catch {
    return "";
  }
}
const PLUS_LOGO =
  dataUri(path.resolve(__dirname, "../../../../PLUSS.jpg"), "image/jpeg") || dataUri(path.join(__dirname, "../../assets/logo.jpg"), "image/jpeg");

const BLUE = "#00b0f0";

export interface AnnexData {
  /** Fecha del anexo (AAAA-MM-DD). Si falta se usa la fecha del acta. */
  date?: string;
  serviceName?: string;
  serviceId?: string;
  quoteNumber?: string;
  place?: string;
  client?: string;
  contactTech?: string;
  phone?: string;
  email?: string;
  address?: string;
  product?: string;
  installAddress?: string;
  installDetail?: string;
  services?: { quantity?: string; description?: string; monthlyFee?: string }[];
  duration?: string;
  billing?: { name?: string; nit?: string; address?: string; phone?: string };
  loanEquipment?: { quantity?: string; description?: string; value?: string }[];
  clientLegalRep?: string;
  plusLegalRep?: string;
}

export interface ActPdfData {
  docNumber: string;
  date: string;
  longDate: string;
  clientName: string;
  installationNumber: string;
  serviceType: string;
  deliveryAddress: string;
  /** "190.56.10.20/30" o "No aplica". */
  publicIp: string;
  gateway: string;
  worksDone: string;
  equipment: EquipmentItem[];
  conformity: "SI" | "NO" | null;
  clientComments: string | null;
  clientSigner: { name: string; position: string; signature: string };
  clientIt: { name: string; position: string };
  technician: { name: string; position: string; signature: string };
  engineer: { name: string; signature: string };
  includeAnnex: boolean;
  annex: AnnexData;
  /** Evidencia de la firma electrónica (solo en el documento firmado). */
  evidence: [string, string][] | null;
  draft: boolean;
  /** Texto de la marca de agua cuando draft = true (por defecto "PENDIENTE DE FIRMA"). */
  draftLabel?: string;
}

/** Área útil de la hoja según @page (A4 menos márgenes): cada hoja del acta/anexo se ajusta a ella. */
export const ACT_FIT_PAGE = { widthMm: 210 - 28, heightMm: 297 - 9 - 22 };

const STYLES = `
  @page { size: A4; margin: 9mm 14mm 22mm 14mm; }
  * { box-sizing: border-box; }
  body { font-family: Calibri, "Segoe UI", Arial, sans-serif; color: #111; font-size: 10pt; margin: 0; }
  .page { page-break-after: always; break-after: page; }
  .page:last-child { page-break-after: auto; break-after: auto; }
  .top { display: flex; align-items: center; gap: 8mm; margin-bottom: 3mm; }
  .top img { width: 44mm; }
  table { width: 100%; border-collapse: collapse; }
  td, th { border: 1px solid #000; padding: 0.8mm 2mm; vertical-align: middle; }
  .hdr td { font-size: 9.6pt; }
  .hdr .t { text-align: center; font-weight: 700; font-size: 11pt; }
  .hdr .k { width: 40mm; text-align: center; font-weight: 700; }
  .hdr .ip { font-family: Consolas, "Courier New", monospace; font-weight: 700; font-size: 10.4pt; }
  .bar td, .bar th { background: ${BLUE}; text-align: center; font-weight: 700; padding: 1mm; }
  .k2 { width: 52mm; font-weight: 700; text-align: center; }
  .eq th { background: #e6f7fd; font-size: 9pt; }
  .eq td { font-size: 9.4pt; }
  .eq td.n { text-align: center; width: 12mm; }
  .eq td.sn { font-family: Consolas, "Courier New", monospace; }
  .x { display: inline-block; width: 6mm; height: 5mm; border: 1px solid #000; text-align: center; line-height: 5mm; font-weight: 700; }
  .notice td { text-align: center; font-weight: 700; font-size: 9.6pt; padding: 1.6mm 6mm; }
  .bar td { height: 4.5mm; }
  .sig td { height: 13mm; text-align: center; vertical-align: middle; width: 50%; }
  .sig td img { max-height: 12mm; max-width: 70mm; }
  .sig .lbl td { height: auto; font-size: 8.4pt; font-weight: 700; padding: 1mm; }
  .sig .name { font-size: 10pt; font-weight: 400; }
  .gap { height: 4mm; }
  .comments { font-size: 9.4pt; }
  .evidence { margin-top: 3mm; border: 1px solid #9bd; background: #f3fbff; padding: 1.6mm 2.5mm; font-size: 6.9pt; line-height: 1.25; page-break-inside: avoid; break-inside: avoid; }
  .evidence b { color: #035; }
  .evidence .ev { display: grid; grid-template-columns: 1fr 1fr; gap: 0.3mm 5mm; margin-top: 0.8mm; }
  .evidence .ev div { overflow-wrap: anywhere; }
  .evidence .ev span { font-weight: 700; color: #234; }
  .evidence .ev .wide { grid-column: 1 / -1; }
  .draft { position: fixed; top: 110mm; left: 0; right: 0; text-align: center; font-size: 60pt; color: rgba(200, 0, 0, 0.08); transform: rotate(-24deg); font-weight: 700; }
  /* Anexo */
  .ax-top { display: flex; align-items: flex-start; gap: 6mm; margin-bottom: 4mm; }
  .ax-top img { width: 44mm; }
  .ax-top .title { flex: 1; text-align: center; }
  .ax-top h1 { font-size: 16pt; margin: 2mm 0 3mm; }
  .ax-top .row { display: flex; gap: 3mm; text-align: left; font-size: 10pt; }
  .ax-top .row b { width: 38mm; text-align: right; }
  .meta { display: flex; justify-content: space-between; font-size: 9.6pt; margin: 2mm 0 4mm; }
  .kv td { border: none; padding: 0.8mm 2mm; font-size: 9.4pt; }
  .kv td.k { width: 46mm; text-align: right; font-weight: 700; }
  .box { border: 1px solid #000; border-top: none; padding: 2mm 0; }
  .lines th { background: ${BLUE}; font-size: 9pt; }
  .lines td { height: 6mm; font-size: 9.4pt; }
  .lines td.c { text-align: center; width: 30mm; }
  .lines td.r { text-align: right; width: 38mm; }
  .legal { display: flex; justify-content: space-between; gap: 20mm; margin-top: 16mm; }
  .legal { margin-top: 9mm !important; break-inside: avoid; page-break-inside: avoid; }
  .legal.tight { margin-top: 5mm !important; }
  .compact .gap { height: 2.5mm; }
  .compact .ax-top { margin-bottom: 2mm; }
  .compact .meta { margin: 1mm 0 2.5mm; }
  .compact .box { padding: 1.2mm 0; }
  .compact .legal { margin-top: 6mm !important; }
  .compact .legal.tight { margin-top: 4mm !important; }
  .kv td.small { font-size: 8.4pt; line-height: 1.3; }
  .legal > div { flex: 1; text-align: center; font-size: 10pt; }
  .legal .img { height: 16mm; display: flex; align-items: flex-end; justify-content: center; }
  .legal .img img { max-height: 16mm; max-width: 60mm; }
  .legal .line { border-top: 1px solid #000; margin-top: 1mm; padding-top: 1mm; }
`;

const val = (s: string | null | undefined) => esc(s?.trim() || "");
const multiline = (s: string | null | undefined) => val(s).replace(/\n/g, "<br/>");
const img = (src: string) => (src ? `<img src="${src}" alt=""/>` : "");

function equipmentRows(list: EquipmentItem[]): string {
  if (!list.length) return `<tr><td colspan="4" style="height:8mm"></td></tr>`;
  return list
    .map(
      (e) =>
        `<tr><td class="n">${e.quantity ?? 1}</td><td>${esc(e.name)}</td><td>${esc([e.brand, e.model].filter(Boolean).join(" ") || "—")}</td><td class="sn">${esc(e.serial || "—")}</td></tr>`
    )
    .join("");
}

function actPage(d: ActPdfData): string {
  const yes = d.conformity === "SI" ? "X" : "";
  const no = d.conformity === "NO" ? "X" : "";
  return `<section class="page" data-fit>
  ${d.draft ? `<div class="draft">PENDIENTE DE FIRMA</div>` : ""}
  <div class="top">
    ${PLUS_LOGO ? `<img src="${PLUS_LOGO}" alt="Plusservice"/>` : ""}
    <table class="hdr">
      <tr><td colspan="2" class="t">Procedimiento de Entrega y Aceptación</td></tr>
      <tr><td class="k">Fecha:</td><td>${val(d.date)}</td></tr>
      <tr><td class="k">Cliente:</td><td>${val(d.clientName)}</td></tr>
      <tr><td class="k">No. de instalación</td><td>${val(d.installationNumber)}</td></tr>
      <tr><td class="k">Tipo de servicio:</td><td>${val(d.serviceType)}</td></tr>
      <tr><td class="k">Dirección física de entrega</td><td>${multiline(d.deliveryAddress)}</td></tr>
      <tr><td class="k">IP pública / prefijo</td><td class="ip">${val(d.publicIp)}</td></tr>
      <tr><td class="k">Puerta de enlace</td><td class="ip">${val(d.gateway) || (d.publicIp === "No aplica" ? "No aplica" : "")}</td></tr>
    </table>
  </div>

  <table>
    <tr class="bar"><td colspan="2">INFORMACIÓN DE LA ORDEN</td></tr>
    <tr><td class="k2">TRABAJO REALIZADO:</td><td>${multiline(d.worksDone)}</td></tr>
    <tr><td class="k2" style="vertical-align:top">EQUIPOS UTILIZADOS Y NO. DE SERIE:</td><td style="padding:0">
      <table class="eq" style="border:none">
        <tr><th style="border-top:none;border-left:none">Cant.</th><th style="border-top:none">Equipo</th><th style="border-top:none">Marca / modelo</th><th style="border-top:none;border-right:none">No. de serie</th></tr>
        ${equipmentRows(d.equipment).replace(/<tr><td/g, '<tr><td style="border-left:none"')}
      </table>
    </td></tr>
    <tr><td class="k2">CONFORMIDAD DEL SERVICIO</td><td>SI <span class="x">${yes}</span> &nbsp;&nbsp;&nbsp; NO <span class="x">${no}</span>${
      d.clientComments ? `<div class="comments"><b>Comentarios del cliente:</b> ${multiline(d.clientComments)}</div>` : ""
    }</td></tr>
    <tr class="bar"><td colspan="2">&nbsp;</td></tr>
    <tr class="notice"><td colspan="2">LA ACEPTACIÓN DEL PROTOCOLO DE PRUEBAS IMPLICA QUE EL CLIENTE ESTÁ CONFORME CON EL FUNCIONAMIENTO Y CALIDAD DEL SERVICIO</td></tr>
    <tr class="bar"><td colspan="2">&nbsp;</td></tr>
    <tr class="notice"><td colspan="2">A PARTIR DE LA FECHA DE FIRMA DEL PRESENTE DOCUMENTO TENDRÁ UN PERIODO DE 5 DÍAS DE PRUEBA PREVIOS AL INICIO DE LA FACTURACIÓN DURANTE LOS CUALES PODRÁ REPORTAR CUALQUIER INCONVENIENTE RELACIONADO CON EL FUNCIONAMIENTO DEL ENLACE</td></tr>
    <tr class="bar"><td colspan="2">RECEPCIÓN</td></tr>
  </table>
  <table class="sig">
    <tr><td><div class="name">${val(d.clientSigner.name)}${d.clientSigner.position ? `<br/>${val(d.clientSigner.position)}` : ""}</div></td><td><div class="name">${val(d.technician.name)}${
      d.technician.position ? `<br/>${val(d.technician.position)}` : ""
    }</div></td></tr>
    <tr class="lbl"><td>NOMBRE Y CARGO CONTACTO LOCAL CLIENTE</td><td>NOMBRE Y CARGO TÉCNICO EN SITIO PLUS SERVICE</td></tr>
    <tr><td>${img(d.clientSigner.signature)}</td><td>${img(d.technician.signature)}</td></tr>
    <tr class="lbl"><td>FIRMA Y SELLO</td><td>FIRMA Y SELLO</td></tr>
    <tr class="bar"><td colspan="2" style="height:auto;padding:1mm">&nbsp;</td></tr>
    <tr><td><div class="name">${val(d.clientIt.name)}${d.clientIt.position ? `<br/>${val(d.clientIt.position)}` : ""}</div></td><td><div class="name">${val(d.engineer.name)}</div></td></tr>
    <tr class="lbl"><td>NOMBRE Y CARGO CONTACTO IT CLIENTE</td><td>NOMBRE CONTACTO INGENIERO CONFIGURACIÓN PLUS SERVICE</td></tr>
    <tr><td></td><td>${img(d.engineer.signature)}</td></tr>
    <tr class="lbl"><td>FIRMA Y SELLO</td><td>FIRMA Y SELLO</td></tr>
  </table>
  ${evidenceBlock(d)}
</section>`;
}

/** Constancia de la firma electrónica: completa en el acta; en el anexo, una línea que remite a ella. */
function evidenceBlock(d: ActPdfData, short = false): string {
  if (!d.evidence) return "";
  if (short) {
    const get = (k: string) => d.evidence!.find(([key]) => key === k)?.[1] ?? "";
    return `<div class="evidence"><b>Firma electrónica del cliente:</b> ${esc(get("Firmado por"))} · ${esc(get("Fecha y hora"))} · ${esc(d.docNumber)} (ver constancia completa en la hoja de entrega y aceptación).</div>`;
  }
  const wide = new Set(["Dispositivo", "Huella de la firma", "Documento"]);
  return `<div class="evidence"><b>Constancia de firma electrónica del cliente</b><div class="ev">${d.evidence
    .map(([k, v]) => `<div class="${wide.has(k) ? "wide" : ""}"><span>${esc(k)}:</span> ${esc(v)}</div>`)
    .join("")}</div></div>`;
}

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** "2026-11-17" → "17 de noviembre de 2026" (como en la hoja de papel). */
function longFromIso(iso: string | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  return m ? `${Number(m[3])} de ${MONTHS[Number(m[2]) - 1]} de ${m[1]}` : null;
}

function annexPage(d: ActPdfData, standalone = false): string {
  const a = d.annex;
  const services = a.services?.length ? a.services : [{}];
  // Firmado por separado lleva la constancia completa abajo: se compacta para que quepa en una hoja.
  const tight = standalone && !!d.evidence;
  // Con el detalle de instalación largo (copiado del informe) la hoja se compacta para que las
  // firmas no queden solas en una segunda página (importante al imprimir para firmar a mano).
  const compact = tight || (a.installDetail ?? "").length > 160;
  const filled = (a.loanEquipment ?? []).filter((r) => r.description?.trim()).length;
  const minRows = compact ? (filled >= 3 ? 0 : 2) : 4;
  const loan = [...(a.loanEquipment ?? []), ...Array(Math.max(0, minRows - (a.loanEquipment?.length ?? 0))).fill({})];
  const ipRow = (k: string) => k.startsWith("IP pública") || k.startsWith("Puerta de enlace");
  const kv = (rows: [string, string | undefined][]) =>
    `<table class="kv">${rows
      // Las filas de IP solo aparecen cuando ya se conoce la IP (acta de entrega).
      .filter(([k, v]) => !ipRow(k) || (v ?? "").trim())
      // Textos largos (p. ej. el detalle de instalación copiado del informe) en letra un poco menor.
      .map(([k, v]) => `<tr><td class="k">${esc(k)}</td><td${(v ?? "").length > 160 ? ' class="small"' : ""}>${multiline(v)}</td></tr>`)
      .join("")}</table>`;
  return `<section class="page${compact ? " compact" : ""}" data-fit>
  ${d.draft ? `<div class="draft">${esc(d.draftLabel ?? "PENDIENTE DE FIRMA")}</div>` : ""}
  <div class="ax-top">
    ${PLUS_LOGO ? `<img src="${PLUS_LOGO}" alt="Plusservice"/>` : ""}
    <div class="title">
      <h1>ANEXO I</h1>
      <div class="row"><b>Nombre de servicio:</b><span>${val(a.serviceName)}</span></div>
      <div class="row"><b>ID de servicio:</b><span>${val(a.serviceId)}</span></div>
    </div>
  </div>
  <div class="meta"><span><b>FECHA:</b> &nbsp; ${val(a.place || "Guatemala")} ${val(longFromIso(a.date) ?? d.longDate)}</span><span><b>No. de presupuesto autorizado:</b> ${val(a.quoteNumber)}</span></div>

  <table><tr class="bar"><td>INFORMACIÓN DEL ENLACE</td></tr></table>
  <div class="box">${kv([
    ["Cliente:", a.client],
    ["Contacto técnico:", a.contactTech],
    ["Teléfono:", a.phone],
    ["Email:", a.email],
    ["Dirección:", a.address],
    ["Producto:", a.product],
    ["Dirección de instalación:", a.installAddress],
    ["IP pública / prefijo:", d.publicIp],
    ["Puerta de enlace:", d.gateway || (d.publicIp === "No aplica" ? "No aplica" : "")],
    ["Detalle de instalación:", a.installDetail],
  ])}</div>

  <div class="gap"></div>
  <table class="lines"><tr><th>CANTIDAD</th><th>DESCRIPCIÓN DEL SERVICIO</th><th>TARIFA MENSUAL</th></tr>
    ${services.map((s) => `<tr><td class="c">${val(s.quantity)}</td><td>${val(s.description)}</td><td class="r">${val(s.monthlyFee)}</td></tr>`).join("")}
  </table>

  <div class="gap"></div>
  <table><tr class="bar"><td>DURACIÓN DEL SERVICIO</td></tr><tr><td style="height:7mm">${val(a.duration)}</td></tr></table>

  <div class="gap"></div>
  <table><tr class="bar"><td>INFORMACIÓN DE FACTURACIÓN</td></tr></table>
  <div class="box">${kv([
    ["Nombre cliente:", a.billing?.name],
    ["NIT:", a.billing?.nit],
    ["Dirección de facturación:", a.billing?.address],
    ["Teléfono:", a.billing?.phone],
  ])}</div>

  <div class="gap"></div>
  <table class="lines"><tr class="bar"><td colspan="3">EQUIPO ENTREGADO EN COMODATO</td></tr>
    <tr><th>CANTIDAD</th><th>DESCRIPCIÓN DEL EQUIPO</th><th>VALOR DEL EQUIPO</th></tr>
    ${loan.map((s) => `<tr><td class="c">${val(s.quantity)}</td><td>${val(s.description)}</td><td class="r">${val(s.value)}</td></tr>`).join("")}
  </table>

  <div class="legal${tight ? " tight" : ""}">
    <div><div class="img">${img(d.clientSigner.signature)}</div><div class="line">${val(a.clientLegalRep || d.clientSigner.name)}<br/>Representante Legal${
      d.clientSigner.signature && a.clientLegalRep && a.clientLegalRep.trim().toLowerCase() !== d.clientSigner.name.trim().toLowerCase()
        ? `<br/><span style="font-size:8pt">Firmado por ${val(d.clientSigner.name)}</span>`
        : ""
    }</div></div>
    <div><div class="img"></div><div class="line">${val(a.plusLegalRep)}<br/>Representante Legal Plus Service</div></div>
  </div>
  ${evidenceBlock(d, !standalone)}
</section>`;
}

export function actTemplate(d: ActPdfData): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"/><style>${STYLES}</style></head><body>${actPage(d)}${d.includeAnnex ? annexPage(d) : ""}</body></html>`;
}

/** Solo el Anexo I (paso 2 del proceso Starlink), con el mismo formato que dentro del acta. */
export function annexOnlyTemplate(d: ActPdfData): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"/><style>${STYLES}</style></head><body>${annexPage(d, true)}</body></html>`;
}

export { PLUS_LOGO };
