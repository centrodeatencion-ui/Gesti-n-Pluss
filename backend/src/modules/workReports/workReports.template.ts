import fs from "node:fs";
import path from "node:path";
import { esc } from "../pdf/pdf.templates";
import type { EquipmentItem } from "../../lib/equipment";

/** Tabla de equipos (también la usa el acta de entrega). */
export function equipmentTable(list: EquipmentItem[]): string {
  const withLocation = list.some((e) => e.location);
  return `<table class="grid eq"><tr><th>#</th><th>Equipo</th><th>Marca / modelo</th><th>No. de serie</th><th>Cant.</th>${withLocation ? "<th>Ubicación</th>" : ""}</tr>${list
    .map(
      (e, i) =>
        `<tr><td class="n">${i + 1}</td><td>${esc(e.name)}</td><td>${esc([e.brand, e.model].filter(Boolean).join(" ") || "—")}</td><td class="sn">${esc(e.serial || "—")}</td><td class="n">${e.quantity ?? 1}</td>${
          withLocation ? `<td>${esc(e.location || "—")}</td>` : ""
        }</tr>`
    )
    .join("")}</table>`;
}

/**
 * Informe técnico Plusservice. Une el formato de los reportes Word de Plusservice (portada con logo
 * del cliente y franja oscura, encabezado con logo en cada página, fotos en cuadrícula) con la
 * información de un reporte técnico de avance (número de documento, datos generales con avance,
 * avance por fase, bitácora diaria con fotos fechadas y huella SHA-256, conclusiones, trazabilidad
 * y firmas). Sirve para: informe general, informe de avance, informe final e informe del día.
 *
 * Márgenes con @page: la portada (primera página) va a sangre y el resto deja 22 mm abajo para el pie
 * que estampa workReports.pdf.ts. Sin <tfoot> espaciador: era lo que generaba páginas en blanco.
 */

function dataUri(file: string, mime: string): string {
  try {
    return `data:${mime};base64,${fs.readFileSync(file).toString("base64")}`;
  } catch {
    return "";
  }
}
const ASSETS = path.join(__dirname, "../../assets");
export const PLUS_LOGO = dataUri(path.resolve(__dirname, "../../../../PLUSS.jpg"), "image/jpeg") || dataUri(path.join(ASSETS, "logo.jpg"), "image/jpeg");
export const COVER_BAND = dataUri(path.join(ASSETS, "portada.jpg"), "image/jpeg");

export type InformeKind = "INFORME" | "AVANCE" | "FINAL" | "DIARIO";

export interface PdfPhoto {
  url: string;
  caption: string | null;
  category: string;
  takenAt: string;
  sha: string;
  author?: string | null;
}

export interface InformeDay {
  date: string;
  technician: string;
  status: string;
  schedule: string | null;
  progress: string | null;
  works: string[];
  /** Fases (tareas) del proyecto que el técnico marcó como completadas ese día. */
  tasksDone: string[];
  equipment: EquipmentItem[];
  observations: string[];
  photos: PdfPhoto[];
}

export interface InformeData {
  kind: InformeKind;
  docNumber: string;
  issuedAt: string;
  title: string;
  site: string | null;
  serviceName: string | null;
  banner: { tone: "progress" | "final" | "draft"; text: string } | null;
  general: [string, string][];
  /** Detalle técnico de la instalación (parámetro → valor). */
  technical: [string, string][];
  /** Esquema de la solución: niveles de arriba hacia abajo, cada uno con uno o varios bloques. */
  architecture: { title: string; detail: string }[][];
  /** Equipos instalados con marca/modelo y número de serie. */
  equipment: EquipmentItem[];
  /** Fecha de finalización si el informe ya está cerrado: se marca "FINALIZADO" en portada. */
  finishedOn: string | null;
  progressPercent: number | null;
  phases: { name: string; status: string; percent: number }[];
  staff: { name: string; role?: string; days?: number }[];
  referenceTitle: string | null;
  referenceText: string | null;
  worksDone: string[];
  photos: PdfPhoto[];
  days: InformeDay[];
  observations: string[];
  conclusions: string | null;
  trace: [string, string][];
  signatures: { leftName: string; leftRole: string; rightName: string; rightRole: string };
  clientName: string;
  clientLogo: string;
  dates: string;
}

const LIME = "#95c11f";
const GREEN = "#588226";
const INK = "#1f1f1f";

export const KIND_LABEL: Record<InformeKind, string> = {
  INFORME: "Informe técnico",
  AVANCE: "Informe técnico de avance",
  FINAL: "Informe técnico final",
  DIARIO: "Informe técnico del día",
};

export const CATEGORY_LABEL: Record<string, string> = {
  ANTES: "Estado inicial",
  DURANTE: "Trabajo realizado",
  DESPUES: "Resultado final",
  EVIDENCIA: "Evidencia",
  PROBLEMA: "Hallazgo",
  INSTALACION: "Instalación",
  MATERIAL: "Material",
  OTRO: "Registro",
};

export const PHASE_STATUS: Record<string, string> = { PENDING: "Pendiente", IN_PROGRESS: "En progreso", COMPLETED: "Completada", BLOCKED: "Bloqueada" };

const STYLES = `
  @page { size: A4; margin: 0 0 22mm 0; }
  @page :first { margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: Calibri, Carlito, "Segoe UI", Arial, sans-serif; color: ${INK}; font-size: 11pt; line-height: 1.42; }

  /* Portada */
  .cover { width: 210mm; height: 296mm; page-break-after: always; display: flex; flex-direction: column; overflow: hidden; }
  .cover-client { height: 74mm; display: flex; align-items: center; justify-content: center; padding: 12mm 24mm 4mm; }
  .cover-client img { max-width: 150mm; max-height: 50mm; width: auto; height: auto; object-fit: contain; }
  .cover-client .name { font-size: 28pt; font-weight: 700; color: ${GREEN}; text-align: center; }
  .cover-band { width: 210mm; height: 128mm; background: #383838 url('${COVER_BAND}') center / cover no-repeat; }
  .cover-title { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 0 22mm 14mm; text-align: center; }
  .cover-title .kind { font-size: 9.5pt; letter-spacing: 2.5pt; text-transform: uppercase; color: ${GREEN}; font-weight: 700; margin-bottom: 3mm; }
  .cover-title .t { text-transform: uppercase; font-size: 16pt; font-weight: 700; }
  .cover-title .s { text-transform: uppercase; font-size: 12.5pt; margin-top: 2mm; }
  .cover-title .rule { width: 40mm; height: 1.2mm; background: ${LIME}; margin: 5mm 0 4mm; border-radius: 1mm; }
  .cover-title .d { font-size: 10.5pt; color: #555; }
  .cover-title .n { font-size: 10pt; color: #777; margin-top: 1mm; }
  .cover-title .done { display: inline-block; margin: 0 0 3mm; padding: 1.2mm 5mm; border: 0.5mm solid ${GREEN}; border-radius: 1.5mm; color: ${GREEN}; font-weight: 700; font-size: 10pt; letter-spacing: 2pt; }

  /* Esquema de la solución */
  .arch { margin: 1mm 0 2mm; }
  .arch-row { display: flex; justify-content: center; gap: 3mm; }
  .arch-node { flex: 1; max-width: 70mm; border: 0.4mm solid #c9d7a6; border-top: 1.4mm solid ${LIME}; border-radius: 1.6mm; background: #f8faf2; padding: 2mm 2.5mm; text-align: center; }
  .arch-row.single .arch-node { max-width: 95mm; background: #383838; border-color: #383838; border-top-color: ${LIME}; color: #fff; }
  .arch-row.single .arch-node .dt { color: #d9e6b8; }
  .arch-node .tt { font-weight: 700; font-size: 10pt; }
  .arch-node .dt { font-size: 8.4pt; color: #555; margin-top: 0.6mm; line-height: 1.25; }
  .arch-arrow { text-align: center; color: ${GREEN}; font-size: 13pt; line-height: 1; margin: 1mm 0; }

  /* Páginas internas: el encabezado (thead) se repite en cada página */
  table.layout { width: 100%; border-collapse: collapse; }
  table.layout > thead > tr > td { padding: 0; }
  .head { display: flex; align-items: flex-start; justify-content: space-between; padding: 8mm 18mm 3mm 16mm; }
  .head img { height: 18mm; }
  .head .doc { text-align: right; text-transform: uppercase; font-size: 9.5pt; line-height: 1.45; padding-top: 2mm; max-width: 120mm; color: #333; }
  .head .doc b { display: block; font-size: 10.5pt; }
  .head .doc .num { color: ${GREEN}; font-weight: 700; letter-spacing: 0.5pt; }
  .head-rule { height: 1.1mm; background: ${LIME}; margin: 0 18mm 5mm 16mm; border-radius: 1mm; }
  .content { padding: 0 20mm 0 22mm; }

  .banner { border-radius: 2mm; padding: 3mm 4mm; margin: 0 0 6mm; font-size: 10.5pt; }
  .banner.progress { background: #f3f8e6; border-left: 1.4mm solid ${LIME}; }
  .banner.final { background: #e9f3dc; border-left: 1.4mm solid ${GREEN}; }
  .banner.draft { background: #fff4dc; border-left: 1.4mm solid #e0a526; }

  h2.sec { font-size: 9.5pt; letter-spacing: 1.8pt; text-transform: uppercase; color: ${GREEN}; margin: 8mm 0 3mm; padding-bottom: 1.2mm; border-bottom: 0.4mm solid #dfe8c8; }
  h3 { font-size: 11pt; margin: 4mm 0 2mm; }
  p { margin: 0 0 2.6mm; text-align: justify; }
  ol, ul { margin: 0 0 3mm; padding-left: 7mm; }
  li { margin-bottom: 1.4mm; }
  .ref-sub { font-weight: 700; margin: 3mm 0 1.5mm; }

  table.kv { width: 100%; border-collapse: collapse; font-size: 10.5pt; }
  table.kv th, table.kv td { border-bottom: 1px solid #e3e8d6; padding: 2mm 2.5mm; text-align: left; vertical-align: top; }
  table.kv th { width: 46mm; background: #f4f7ec; font-weight: 700; color: #3b4a22; }
  .bar { display: inline-block; vertical-align: middle; width: 42mm; height: 2.2mm; background: #e6e6e6; border-radius: 2mm; overflow: hidden; margin-left: 2mm; }
  .bar > span { display: block; height: 100%; background: ${LIME}; border-radius: 2mm; }

  table.grid { width: 100%; border-collapse: collapse; font-size: 10.2pt; }
  table.grid th { background: #383838; color: #fff; text-align: left; padding: 2mm 2.5mm; font-weight: 600; }
  table.grid td { border-bottom: 1px solid #e3e3e3; padding: 2mm 2.5mm; vertical-align: top; }
  table.grid td.n { width: 9mm; text-align: center; color: #666; }
  table.grid td.pct { width: 52mm; }
  table.grid td.sn { font-family: Consolas, "Courier New", monospace; font-size: 9.6pt; letter-spacing: 0.2pt; }
  table.grid.eq { margin-bottom: 2mm; }
  table.grid tr.done td.ph { text-decoration: line-through; color: #6b7a55; }
  .ok { color: ${GREEN}; font-weight: 700; }

  /* Fotos */
  table.photos { width: 100%; border-collapse: collapse; table-layout: fixed; margin: 0 0 5mm; }
  table.photos.first { margin: 2mm 0 0; }
  table.photos.cont { margin-top: -1px; }
  table.photos tr { page-break-inside: avoid; break-inside: avoid; }
  table.photos th { border: 1px solid #333; padding: 1.4mm; font-size: 9.5pt; text-transform: uppercase; background: #f4f7ec; color: #3b4a22; }
  table.photos td { border: 1px solid #333; width: 50%; height: 76mm; padding: 1.6mm; text-align: center; vertical-align: top; }
  table.photos td .img { height: 58mm; display: flex; align-items: center; justify-content: center; }
  table.photos td img { max-width: 100%; max-height: 58mm; object-fit: contain; }
  table.photos td .cap { font-size: 8.6pt; color: #333; margin-top: 1.4mm; text-align: left; line-height: 1.25; }
  table.photos td .cap b { color: ${GREEN}; }
  table.photos td .meta { font-size: 7.4pt; color: #888; text-align: left; margin-top: 0.6mm; }

  /* Bitácora diaria */
  .day { border-left: 1.2mm solid ${LIME}; padding: 0 0 0 4mm; margin: 0 0 6mm; }
  .day-head { display: flex; justify-content: space-between; align-items: baseline; gap: 4mm; }
  .day-head .d { font-weight: 700; font-size: 11.5pt; }
  .day-head .who { font-size: 9.5pt; color: #555; text-align: right; }
  .pill { display: inline-block; font-size: 8pt; padding: 0.3mm 2mm; border-radius: 3mm; background: #eef4df; color: #3b4a22; margin-left: 2mm; }
  .pill.warn { background: #fff1cf; color: #8a5a00; }
  .label { font-size: 8.8pt; text-transform: uppercase; letter-spacing: 0.8pt; color: #777; margin: 2.5mm 0 1mm; font-weight: 700; }

  /* Conformidad */
  .sign { display: flex; gap: 14mm; margin-top: 20mm; }
  .sign > div { flex: 1; text-align: center; font-size: 10pt; }
  .sign .line { border-top: 1px solid #333; margin-bottom: 1.5mm; }
  .sign .who { font-weight: 700; }
  .sign .org { color: #555; }
  .note { font-size: 8pt; color: #888; margin-top: 7mm; text-align: justify; }
  .avoid { page-break-inside: avoid; break-inside: avoid; }
`;

/** Texto de referencia: párrafos, listas ("- " o "• ") y subtítulos (línea corta que termina en ":"). */
function richText(block: string | null): string {
  if (!block) return "";
  return block
    .split(/\n\s*\n/)
    .map((chunk) => {
      const lines = chunk.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (!lines.length) return "";
      let html = "";
      if (lines[0].endsWith(":") && lines[0].length < 90) {
        html += `<div class="ref-sub">${esc(lines.shift())}</div>`;
      }
      const bullets = lines.filter((l) => /^[-•*]\s+/.test(l));
      if (lines.length && bullets.length === lines.length) {
        html += `<ul>${lines.map((l) => `<li>${esc(l.replace(/^[-•*]\s+/, ""))}</li>`).join("")}</ul>`;
      } else if (lines.length) {
        html += `<p>${lines.map(esc).join("<br/>")}</p>`;
      }
      return html;
    })
    .join("");
}

let photoNumber = 0;

function cell(photo: PdfPhoto | undefined): string {
  if (!photo) return "<td></td>";
  const n = ++photoNumber;
  const label = CATEGORY_LABEL[photo.category] ?? "Registro";
  const cap = `<b>Foto ${n} · ${esc(label)}</b>${photo.caption ? ` — ${esc(photo.caption)}` : ""}`;
  const meta = `Captura · ${esc(photo.takenAt)}${photo.author ? ` · ${esc(photo.author)}` : ""}<br/>SHA-256 ${esc(photo.sha.slice(0, 16))}…`;
  return `<td><div class="img"><img src="${photo.url}"/></div><div class="cap">${cap}</div><div class="meta">${meta}</div></td>`;
}

/** Título + primera fila en un bloque que no se parte (no deja títulos huérfanos al pie). */
function photoTable(title: string, pairs: [PdfPhoto | undefined, PdfPhoto | undefined][], head = "", titleTag = "h3"): string {
  if (!pairs.length) return "";
  const rows = pairs.map(([a, b]) => `<tr>${cell(a)}${cell(b)}</tr>`);
  const heading = title ? `<${titleTag}>${title}</${titleTag}>` : "";
  const first = `<div class="avoid">${heading}<table class="photos first">${head}${rows[0]}</table></div>`;
  const rest = rows.length > 1 ? `<table class="photos cont">${head}${rows.slice(1).join("")}</table>` : "";
  return first + rest;
}

function inPairs(photos: PdfPhoto[]): [PdfPhoto | undefined, PdfPhoto | undefined][] {
  const out: [PdfPhoto | undefined, PdfPhoto | undefined][] = [];
  for (let i = 0; i < photos.length; i += 2) out.push([photos[i], photos[i + 1]]);
  return out;
}

/** Antes y después lado a lado; lo que sobra y lo de "durante" en cuadrícula. */
function photoBlock(photos: PdfPhoto[]): string {
  const before = photos.filter((p) => p.category === "ANTES");
  const after = photos.filter((p) => p.category === "DESPUES");
  const others = photos.filter((p) => p.category !== "ANTES" && p.category !== "DESPUES");
  const n = Math.min(before.length, after.length);
  const paired: [PdfPhoto | undefined, PdfPhoto | undefined][] = [];
  for (let i = 0; i < n; i++) paired.push([before[i], after[i]]);
  return [
    photoTable("Antes y después", paired, `<thead><tr><th>Antes</th><th>Después</th></tr></thead>`),
    photoTable("Estado inicial", inPairs(before.slice(n))),
    photoTable("Trabajo realizado", inPairs(others)),
    photoTable("Resultado final", inPairs(after.slice(n))),
  ].join("");
}

function bar(percent: number): string {
  const p = Math.max(0, Math.min(100, Math.round(percent)));
  return `<span class="bar"><span style="width:${p}%"></span></span>`;
}

export function informeTemplate(d: InformeData): string {
  photoNumber = 0;
  let sec = 0;
  const h2 = (t: string) => `<h2 class="sec">${++sec} · ${esc(t)}</h2>`;

  const generalRows = d.general
    .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v).replace(/\n/g, "<br/>")}</td></tr>`)
    .join("");
  const progressRow = d.progressPercent !== null ? `<tr><th>Avance general</th><td><b>${Math.round(d.progressPercent)} %</b>${bar(d.progressPercent)}</td></tr>` : "";

  const sections: string[] = [];

  sections.push(`<div class="avoid">${h2("Datos generales")}<table class="kv">${generalRows}${progressRow}</table></div>`);

  if (d.technical.length) {
    sections.push(
      `<div class="avoid">${h2("Detalle técnico de la instalación")}<table class="kv">${d.technical
        .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v).replace(/\n/g, "<br/>")}</td></tr>`)
        .join("")}</table></div>`
    );
  }

  if (d.architecture.length) {
    const rows = d.architecture
      .map(
        (level) =>
          `<div class="arch-row${level.length === 1 ? " single" : ""}">${level
            .map((n) => `<div class="arch-node"><div class="tt">${esc(n.title)}</div>${n.detail ? `<div class="dt">${esc(n.detail)}</div>` : ""}</div>`)
            .join("")}</div>`
      )
      .join(`<div class="arch-arrow">▼</div>`);
    sections.push(`<div class="avoid">${h2("Esquema de la solución implementada")}<div class="arch">${rows}</div></div>`);
  }

  if (d.equipment.length) {
    sections.push(`<div class="avoid">${h2("Equipos instalados")}${equipmentTable(d.equipment)}</div>`);
  }

  if (d.phases.length) {
    const doneWeight = d.phases.filter((p) => p.status === "COMPLETED").reduce((s, p) => s + p.percent, 0);
    const totalWeight = d.phases.reduce((s, p) => s + p.percent, 0);
    sections.push(
      `<div class="avoid">${h2("Avance por fase")}<table class="grid"><tr><th></th><th>Fase / tarea</th><th>Peso</th><th>Estado</th></tr>${d.phases
        .map((p) => {
          const done = p.status === "COMPLETED";
          return `<tr class="${done ? "done" : ""}"><td class="n">${done ? `<span class="ok">✔</span>` : "☐"}</td><td class="ph">${esc(p.name)}</td><td>${Math.round(p.percent)} %</td><td>${
            done ? `<span class="ok">${esc(PHASE_STATUS[p.status])}</span>` : esc(PHASE_STATUS[p.status] ?? p.status)
          }</td></tr>`;
        })
        .join("")}<tr><td></td><td><b>Tareas completadas</b></td><td colspan="2"><b>${Math.round(doneWeight)} %</b> de ${Math.round(totalWeight)} %${bar(totalWeight ? (doneWeight / totalWeight) * 100 : 0)}</td></tr></table></div>`
    );
  }

  if (d.staff.length) {
    const withDays = d.staff.some((s) => s.days !== undefined);
    sections.push(
      `<div class="avoid">${h2("Personal que participó")}<table class="grid"><tr><th>#</th><th>Nombre</th><th>Función</th>${withDays ? "<th>Días en sitio</th>" : ""}</tr>${d.staff
        .map((s, i) => `<tr><td class="n">${i + 1}</td><td>${esc(s.name)}</td><td>${esc(s.role || "—")}</td>${withDays ? `<td>${s.days ?? "—"}</td>` : ""}</tr>`)
        .join("")}</table></div>`
    );
  }

  if (d.referenceTitle || d.referenceText) {
    sections.push(`${h2("Referencia técnica y normativa")}${d.referenceTitle ? `<h3>${esc(d.referenceTitle)}</h3>` : ""}${richText(d.referenceText)}`);
  }

  if (d.worksDone.length) {
    sections.push(`<div class="avoid">${h2(d.kind === "DIARIO" ? "Actividades realizadas" : "Trabajos realizados")}<ol>${d.worksDone.map((w) => `<li>${esc(w)}</li>`).join("")}</ol></div>`);
  }

  if (d.photos.length) {
    sections.push(`${h2("Registro fotográfico")}${photoBlock(d.photos)}`);
  }

  if (d.days.length) {
    const daysHtml = d.days
      .map((day) => {
        const pill = day.status === "Borrador" ? `<span class="pill warn">${esc(day.status)}</span>` : `<span class="pill">${esc(day.status)}</span>`;
        const head = `<div class="day-head"><div class="d">${esc(day.date)}${pill}</div><div class="who">Técnico: ${esc(day.technician)}${day.schedule ? `<br/>${esc(day.schedule)}` : ""}${
          day.progress ? `<br/>${esc(day.progress)}` : ""
        }</div></div>`;
        const works = day.works.length ? `<div class="label">Actividades</div><ul>${day.works.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : "";
        const tasks = day.tasksDone.length ? `<div class="label">Tareas completadas</div><ul>${day.tasksDone.map((w) => `<li><span class="ok">✔</span> ${esc(w)}</li>`).join("")}</ul>` : "";
        const eq = day.equipment.length ? `<div class="label">Equipos instalados</div>${equipmentTable(day.equipment)}` : "";
        const obs = day.observations.length ? `<div class="label">Observaciones</div><ul>${day.observations.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : "";
        const photos = day.photos.length ? photoTable("", inPairs(day.photos)) : "";
        return `<div class="day"><div class="avoid">${head}${works}${tasks}</div>${eq ? `<div class="avoid">${eq}</div>` : ""}${obs ? `<div class="avoid">${obs}</div>` : ""}${photos}</div>`;
      })
      .join("");
    sections.push(`${h2(d.kind === "DIARIO" ? "Detalle del día" : "Bitácora de trabajo por día")}${daysHtml}`);
  }

  if (d.observations.length) {
    sections.push(`<div class="avoid">${h2("Observaciones y recomendaciones")}<ul>${d.observations.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></div>`);
  }

  if (d.conclusions?.trim()) {
    sections.push(`<div class="avoid">${h2("Conclusiones")}${richText(d.conclusions)}</div>`);
  }

  sections.push(
    `<div class="avoid">${h2("Trazabilidad")}<table class="kv">${d.trace.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>
      <div class="sign">
        <div><div class="line"></div><div class="who">${esc(d.signatures.leftName)}</div><div class="org">${esc(d.signatures.leftRole)}</div></div>
        <div><div class="line"></div><div class="who">${esc(d.signatures.rightName)}</div><div class="org">${esc(d.signatures.rightRole)}</div></div>
      </div>
      <div class="note">Las normas citadas indican la referencia técnica con que se ejecutó el trabajo; no constituyen por sí mismas una certificación de cumplimiento. Las huellas SHA-256 permiten verificar que las fotografías no fueron alteradas después de su registro en el sistema.</div>
    </div>`
  );

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"/><style>${STYLES}</style></head><body>
  <section class="cover">
    <div class="cover-client">${d.clientLogo ? `<img src="${d.clientLogo}" alt=""/>` : `<div class="name">${esc(d.clientName)}</div>`}</div>
    <div class="cover-band"></div>
    <div class="cover-title">
      ${d.finishedOn ? `<div class="done">FINALIZADO · ${esc(d.finishedOn)}</div>` : ""}
      <div class="kind">${esc(KIND_LABEL[d.kind])}</div>
      <div class="t">${esc(d.title)}</div>
      ${d.site ? `<div class="s">${esc(d.site)}</div>` : ""}
      <div class="rule"></div>
      <div class="d">Fecha de los trabajos: ${esc(d.dates)}</div>
      <div class="n">${esc(d.docNumber)} · Emitido el ${esc(d.issuedAt)}</div>
    </div>
  </section>

  <table class="layout">
    <thead><tr><td>
      <div class="head">
        ${PLUS_LOGO ? `<img src="${PLUS_LOGO}" alt="Plusservice"/>` : "<span></span>"}
        <div class="doc"><b>${esc(KIND_LABEL[d.kind])}</b>${esc(d.title)}${d.site ? `<br/>${esc(d.site)}` : ""}<br/><span class="num">${esc(d.docNumber)}</span></div>
      </div>
      <div class="head-rule"></div>
    </td></tr></thead>
    <tbody><tr><td><div class="content">
      ${d.banner ? `<div class="banner ${d.banner.tone}">${d.banner.text}</div>` : ""}
      ${sections.join("")}
    </div></td></tr></tbody>
  </table>
</body></html>`;
}
