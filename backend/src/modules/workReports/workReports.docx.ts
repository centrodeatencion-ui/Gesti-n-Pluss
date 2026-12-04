import sharp from "sharp";
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from "docx";
import type { EquipmentItem } from "../../lib/equipment";
import { CATEGORY_LABEL, COVER_BAND, KIND_LABEL, PHASE_STATUS, PLUS_LOGO, type InformeData, type PdfPhoto } from "./workReports.template";

/**
 * Versión Word (.docx) editable del informe técnico. Usa exactamente los mismos datos que el PDF
 * (InformeData) para que ambos digan lo mismo: portada con logo del cliente y franja, encabezado
 * con logo Plusservice en cada página, numeración, tablas, fotos con pie y huella SHA-256, firmas.
 */

const GREEN = "588226";
const LIME = "95C11F";
const GREY = "F2F4EF";
const BORDER = { style: BorderStyle.SINGLE, size: 4, color: "C9CFC0" };
const BORDERS = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER, insideHorizontal: BORDER, insideVertical: BORDER };
const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
};

// A4 con márgenes de 2 cm: 17 cm útiles ≈ 642 px (docx mide imágenes en px a 96 ppp).
const CONTENT_PX = 642;
const MM = 56.7; // twips por milímetro

type Img = { data: Buffer; type: "jpg" | "png"; width: number; height: number };

/** Data URL → imagen escalada para caber en maxW × maxH (px), conservando proporción. */
async function image(dataUrl: string, maxW: number, maxH: number): Promise<Img | null> {
  const m = /^data:image\/(png|jpe?g);base64,(.+)$/.exec(dataUrl || "");
  if (!m) return null;
  const data = Buffer.from(m[2], "base64");
  try {
    const meta = await sharp(data).metadata();
    const w = meta.width ?? maxW;
    const h = meta.height ?? maxH;
    const scale = Math.min(maxW / w, maxH / h, 1.5);
    return { data, type: m[1] === "png" ? "png" : "jpg", width: Math.round(w * scale), height: Math.round(h * scale) };
  } catch {
    return null;
  }
}

const imageRun = (img: Img) => new ImageRun({ type: img.type, data: img.data, transformation: { width: img.width, height: img.height } });

const p = (text: string, opts: { bold?: boolean; size?: number; color?: string; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; after?: number; italics?: boolean } = {}) =>
  new Paragraph({
    alignment: opts.align,
    spacing: { after: opts.after ?? 80 },
    children: text.split("\n").map((line, i) => new TextRun({ text: line, bold: opts.bold, size: opts.size, color: opts.color, italics: opts.italics, break: i ? 1 : 0 })),
  });

/** Texto del aviso del PDF (HTML con <b> y entidades) → corridas con negrita. */
function htmlRuns(html: string): TextRun[] {
  const unescape = (s: string) =>
    s
      .replace(/<[^>]+>/g, "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&");
  return html
    .split(/(<b>.*?<\/b>)/g)
    .filter(Boolean)
    .map((part) => new TextRun({ text: unescape(part), bold: part.startsWith("<b>") }));
}

/** Texto libre con saltos de línea; las líneas que empiezan con "-", "•" o "1." se vuelven viñetas. */
function richParagraphs(text: string | null): Paragraph[] {
  return (text ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const bullet = /^([-•*]|\d+[.)])\s+/.exec(l);
      return bullet ? new Paragraph({ text: l.slice(bullet[0].length), bullet: { level: 0 } }) : new Paragraph({ text: l, spacing: { after: 100 } });
    });
}

function cell(children: Paragraph[] | string, opts: { header?: boolean; fill?: string; width?: number; span?: number } = {}): TableCell {
  return new TableCell({
    children: typeof children === "string" ? [p(children, { bold: opts.header, color: opts.header ? "FFFFFF" : undefined, after: 0 })] : children,
    shading: opts.header ? { type: ShadingType.CLEAR, color: "auto", fill: GREEN } : opts.fill ? { type: ShadingType.CLEAR, color: "auto", fill: opts.fill } : undefined,
    width: opts.width ? { size: opts.width, type: WidthType.PERCENTAGE } : undefined,
    columnSpan: opts.span,
    margins: { top: 50, bottom: 50, left: 90, right: 90 },
    verticalAlign: VerticalAlign.CENTER,
  });
}

const table = (rows: TableRow[]) => new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders: BORDERS, rows });

/** Tabla clave → valor (Datos generales, detalle técnico, trazabilidad). */
function kvTable(rows: [string, string][], extra: TableRow[] = []): Table {
  return table([...rows.map(([k, v]) => new TableRow({ children: [cell([p(k, { bold: true, after: 0 })], { fill: GREY, width: 30 }), cell(v, { width: 70 })] })), ...extra]);
}

function gridTable(head: string[], rows: string[][], widths?: number[]): Table {
  return table([
    new TableRow({ tableHeader: true, children: head.map((h, i) => cell(h, { header: true, width: widths?.[i] })) }),
    ...rows.map((r) => new TableRow({ children: r.map((v, i) => cell(v, { width: widths?.[i] })) })),
  ]);
}

function equipmentTable(list: EquipmentItem[]): Table {
  const withLocation = list.some((e) => e.location);
  return gridTable(
    ["#", "Equipo", "Marca / modelo", "No. de serie", "Cant.", ...(withLocation ? ["Ubicación"] : [])],
    list.map((e, i) => [
      String(i + 1),
      e.name,
      [e.brand, e.model].filter(Boolean).join(" ") || "—",
      e.serial || "—",
      String(e.quantity ?? 1),
      ...(withLocation ? [e.location || "—"] : []),
    ]),
    withLocation ? [5, 27, 22, 22, 8, 16] : [6, 32, 26, 26, 10]
  );
}

const bar = (percent: number) => {
  const n = Math.max(0, Math.min(20, Math.round(percent / 5)));
  return [new TextRun({ text: "█".repeat(n), color: LIME }), new TextRun({ text: "█".repeat(20 - n), color: "E3E7DC" })];
};

// --- Fotografías ---------------------------------------------------------------------------

let photoNumber = 0;

async function photoCell(photo: PdfPhoto | undefined): Promise<TableCell> {
  if (!photo) return cell([p("", { after: 0 })], { width: 50 });
  const n = ++photoNumber;
  const img = await image(photo.url, 300, 225);
  const label = CATEGORY_LABEL[photo.category] ?? "Registro";
  return cell(
    [
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: img ? [imageRun(img)] : [new TextRun({ text: "(imagen no disponible)", italics: true })] }),
      new Paragraph({
        spacing: { after: 20 },
        children: [new TextRun({ text: `Foto ${n} · ${label}`, bold: true, size: 18 }), ...(photo.caption ? [new TextRun({ text: ` — ${photo.caption}`, size: 18 })] : [])],
      }),
      p(`Captura · ${photo.takenAt}${photo.author ? ` · ${photo.author}` : ""} · SHA-256 ${photo.sha.slice(0, 16)}…`, { size: 14, color: "777777", after: 0 }),
    ],
    { width: 50 }
  );
}

async function photoGrid(pairs: [PdfPhoto | undefined, PdfPhoto | undefined][], head?: [string, string]): Promise<Table | null> {
  if (!pairs.length) return null;
  const rows: TableRow[] = [];
  if (head) rows.push(new TableRow({ tableHeader: true, children: [cell(head[0], { header: true, width: 50 }), cell(head[1], { header: true, width: 50 })] }));
  for (const [a, b] of pairs) rows.push(new TableRow({ cantSplit: true, children: [await photoCell(a), await photoCell(b)] }));
  return table(rows);
}

const inPairs = (photos: PdfPhoto[]) => {
  const out: [PdfPhoto | undefined, PdfPhoto | undefined][] = [];
  for (let i = 0; i < photos.length; i += 2) out.push([photos[i], photos[i + 1]]);
  return out;
};

async function photoBlock(photos: PdfPhoto[]): Promise<(Paragraph | Table)[]> {
  const before = photos.filter((x) => x.category === "ANTES");
  const after = photos.filter((x) => x.category === "DESPUES");
  const others = photos.filter((x) => x.category !== "ANTES" && x.category !== "DESPUES");
  const n = Math.min(before.length, after.length);
  const paired: [PdfPhoto | undefined, PdfPhoto | undefined][] = [];
  for (let i = 0; i < n; i++) paired.push([before[i], after[i]]);
  const out: (Paragraph | Table)[] = [];
  const groups: [string, [PdfPhoto | undefined, PdfPhoto | undefined][], [string, string]?][] = [
    ["Antes y después", paired, ["Antes", "Después"]],
    ["Estado inicial", inPairs(before.slice(n))],
    ["Trabajo realizado", inPairs(others)],
    ["Resultado final", inPairs(after.slice(n))],
  ];
  for (const [title, pairs, head] of groups) {
    const t = await photoGrid(pairs, head);
    if (t) out.push(new Paragraph({ heading: HeadingLevel.HEADING_3, text: title, keepNext: true }), t, p("", { after: 60 }));
  }
  return out;
}

// --- Documento -----------------------------------------------------------------------------

export async function informeDocx(d: InformeData): Promise<Buffer> {
  photoNumber = 0;
  let sec = 0;
  const h2 = (t: string) =>
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      keepNext: true,
      spacing: { before: 280, after: 120 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: LIME, space: 2 } },
      children: [new TextRun({ text: `${++sec} · ${t}` })],
    });
  const label = (t: string) => p(t, { bold: true, color: GREEN, after: 40 });
  const bullets = (items: string[], numbered = false) =>
    items.map((t) => new Paragraph({ text: t, ...(numbered ? { numbering: { reference: "nums", level: 0 } } : { bullet: { level: 0 } }) }));

  const body: (Paragraph | Table)[] = [];

  if (d.banner) {
    body.push(
      new Paragraph({
        spacing: { after: 200 },
        shading: { type: ShadingType.CLEAR, color: "auto", fill: d.banner.tone === "draft" ? "FFF4D6" : "EEF6DD" },
        border: { left: { style: BorderStyle.SINGLE, size: 24, color: d.banner.tone === "draft" ? "E0A800" : LIME, space: 6 } },
        children: htmlRuns(d.banner.text),
      })
    );
  }

  body.push(h2("Datos generales"));
  body.push(
    kvTable(
      d.general,
      d.progressPercent !== null
        ? [
            new TableRow({
              children: [
                cell([p("Avance general", { bold: true, after: 0 })], { fill: GREY, width: 30 }),
                cell([new Paragraph({ children: [new TextRun({ text: `${Math.round(d.progressPercent)} %   `, bold: true }), ...bar(d.progressPercent)] })], { width: 70 }),
              ],
            }),
          ]
        : []
    )
  );

  if (d.technical.length) body.push(h2("Detalle técnico de la instalación"), kvTable(d.technical));

  if (d.architecture.length) {
    body.push(h2("Esquema de la solución implementada"));
    d.architecture.forEach((level, i) => {
      if (i) body.push(p("▼", { align: AlignmentType.CENTER, color: GREEN, after: 40 }));
      body.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: BORDERS,
          rows: [
            new TableRow({
              children: level.map((n) =>
                cell([p(n.title, { bold: true, align: AlignmentType.CENTER, after: 20 }), ...(n.detail ? [p(n.detail, { size: 18, align: AlignmentType.CENTER, after: 0 })] : [])], {
                  fill: "F7FAF1",
                  width: Math.floor(100 / level.length),
                })
              ),
            }),
          ],
        })
      );
    });
  }

  if (d.equipment.length) body.push(h2("Equipos instalados"), equipmentTable(d.equipment));

  if (d.phases.length) {
    const doneWeight = d.phases.filter((x) => x.status === "COMPLETED").reduce((s, x) => s + x.percent, 0);
    const totalWeight = d.phases.reduce((s, x) => s + x.percent, 0);
    body.push(h2("Avance por fase"));
    body.push(
      table([
        new TableRow({ tableHeader: true, children: [cell("", { header: true, width: 6 }), cell("Fase / tarea", { header: true, width: 54 }), cell("Peso", { header: true, width: 14 }), cell("Estado", { header: true, width: 26 })] }),
        ...d.phases.map((ph) => {
          const done = ph.status === "COMPLETED";
          return new TableRow({
            children: [
              cell([p(done ? "✔" : "☐", { color: done ? GREEN : undefined, bold: done, align: AlignmentType.CENTER, after: 0 })]),
              cell([new Paragraph({ children: [new TextRun({ text: ph.name, strike: done, color: done ? "777777" : undefined })] })]),
              cell(`${Math.round(ph.percent)} %`),
              cell([p(PHASE_STATUS[ph.status] ?? ph.status, { color: done ? GREEN : undefined, bold: done, after: 0 })]),
            ],
          });
        }),
        new TableRow({
          children: [
            cell(""),
            cell([p("Tareas completadas", { bold: true, after: 0 })]),
            cell([new Paragraph({ children: [new TextRun({ text: `${Math.round(doneWeight)} % de ${Math.round(totalWeight)} %   `, bold: true }), ...bar(totalWeight ? (doneWeight / totalWeight) * 100 : 0)] })], { span: 2 }),
          ],
        }),
      ])
    );
  }

  if (d.staff.length) {
    const withDays = d.staff.some((s) => s.days !== undefined);
    body.push(h2("Personal que participó"));
    body.push(
      gridTable(
        ["#", "Nombre", "Función", ...(withDays ? ["Días en sitio"] : [])],
        d.staff.map((s, i) => [String(i + 1), s.name, s.role || "—", ...(withDays ? [s.days !== undefined ? String(s.days) : "—"] : [])]),
        withDays ? [6, 44, 32, 18] : [6, 50, 44]
      )
    );
  }

  if (d.referenceTitle || d.referenceText) {
    body.push(h2("Referencia técnica y normativa"));
    if (d.referenceTitle) body.push(new Paragraph({ heading: HeadingLevel.HEADING_3, text: d.referenceTitle }));
    body.push(...richParagraphs(d.referenceText));
  }

  if (d.worksDone.length) body.push(h2(d.kind === "DIARIO" ? "Actividades realizadas" : "Trabajos realizados"), ...bullets(d.worksDone, true));

  if (d.photos.length) body.push(h2("Registro fotográfico"), ...(await photoBlock(d.photos)));

  if (d.days.length) {
    body.push(h2(d.kind === "DIARIO" ? "Detalle del día" : "Bitácora de trabajo por día"));
    for (const day of d.days) {
      body.push(
        new Paragraph({
          keepNext: true,
          spacing: { before: 200, after: 60 },
          shading: { type: ShadingType.CLEAR, color: "auto", fill: GREY },
          children: [new TextRun({ text: day.date, bold: true, size: 24 }), new TextRun({ text: `   ${day.status}`, color: day.status === "Borrador" ? "B07800" : GREEN, bold: true })],
        }),
        p([`Técnico: ${day.technician}`, day.schedule, day.progress].filter(Boolean).join("\n"), { size: 20, color: "444444" })
      );
      if (day.works.length) body.push(label("Actividades"), ...bullets(day.works));
      if (day.tasksDone.length) body.push(label("Tareas completadas"), ...day.tasksDone.map((t) => new Paragraph({ children: [new TextRun({ text: "✔ ", color: GREEN, bold: true }), new TextRun(t)] })));
      if (day.equipment.length) body.push(label("Equipos instalados"), equipmentTable(day.equipment));
      if (day.observations.length) body.push(label("Observaciones"), ...bullets(day.observations));
      const photos = await photoGrid(inPairs(day.photos));
      if (photos) body.push(p("", { after: 40 }), photos);
    }
  }

  if (d.observations.length) body.push(h2("Observaciones y recomendaciones"), ...bullets(d.observations));
  if (d.conclusions?.trim()) body.push(h2("Conclusiones"), ...richParagraphs(d.conclusions));

  body.push(h2("Trazabilidad"), kvTable(d.trace), p("", { after: 600 }));
  const sign = (name: string, role: string) =>
    cell(
      [
        new Paragraph({ border: { top: { style: BorderStyle.SINGLE, size: 6, color: "333333", space: 4 } }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: name, bold: true })] }),
        p(role, { size: 18, color: "555555", align: AlignmentType.CENTER, after: 0 }),
      ],
      { width: 50 }
    );
  body.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: NO_BORDERS,
      rows: [new TableRow({ cantSplit: true, children: [sign(d.signatures.leftName, d.signatures.leftRole), sign(d.signatures.rightName, d.signatures.rightRole)] })],
    }),
    p(
      "Las normas citadas indican la referencia técnica con que se ejecutó el trabajo; no constituyen por sí mismas una certificación de cumplimiento. Las huellas SHA-256 permiten verificar que las fotografías no fueron alteradas después de su registro en el sistema.",
      { size: 16, color: "777777", italics: true }
    )
  );

  // --- Portada ---
  const clientLogo = d.clientLogo ? await image(d.clientLogo, 520, 180) : null;
  const band = COVER_BAND ? await image(COVER_BAND, CONTENT_PX, 420) : null;
  const plus = PLUS_LOGO ? await image(PLUS_LOGO, 150, 48) : null;
  const cover: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 500, after: 400 },
      children: clientLogo ? [imageRun(clientLogo)] : [new TextRun({ text: d.clientName, bold: true, size: 56, color: GREEN })],
    }),
    ...(band ? [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 400 }, children: [imageRun(band)] })] : []),
    ...(d.finishedOn ? [p(`FINALIZADO · ${d.finishedOn}`, { bold: true, color: GREEN, align: AlignmentType.CENTER, size: 24 })] : []),
    p(KIND_LABEL[d.kind].toUpperCase(), { bold: true, color: GREEN, align: AlignmentType.CENTER, size: 19 }),
    p(d.title.toUpperCase(), { bold: true, align: AlignmentType.CENTER, size: 32 }),
    ...(d.site ? [p(d.site.toUpperCase(), { align: AlignmentType.CENTER, size: 25 })] : []),
    p(`Fecha de los trabajos: ${d.dates}`, { align: AlignmentType.CENTER, size: 21, after: 40 }),
    p(`${d.docNumber} · Emitido el ${d.issuedAt}`, { align: AlignmentType.CENTER, size: 18, color: "666666" }),
    new Paragraph({ children: [new PageBreak()] }),
  ];

  const header = new Header({
    children: [
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: { ...NO_BORDERS, bottom: { style: BorderStyle.SINGLE, size: 12, color: LIME } },
        rows: [
          new TableRow({
            children: [
              new TableCell({ borders: NO_BORDERS, width: { size: 35, type: WidthType.PERCENTAGE }, verticalAlign: VerticalAlign.CENTER, children: [new Paragraph({ children: plus ? [imageRun(plus)] : [new TextRun({ text: "PLUS SERVICE", bold: true, color: GREEN })] })] }),
              new TableCell({
                borders: NO_BORDERS,
                width: { size: 65, type: WidthType.PERCENTAGE },
                verticalAlign: VerticalAlign.CENTER,
                children: [
                  new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: KIND_LABEL[d.kind], bold: true, size: 16, color: GREEN })] }),
                  new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `${d.title}${d.site ? ` · ${d.site}` : ""}`, size: 15 })] }),
                  new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 60 }, children: [new TextRun({ text: d.docNumber, size: 15, color: "666666" })] }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
  const footer = new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ size: 16, color: "777777", children: [`${d.docNumber} · Página `, PageNumber.CURRENT, " de ", PageNumber.TOTAL_PAGES] })],
      }),
    ],
  });

  const doc = new Document({
    creator: "Plus Service",
    title: `${d.docNumber} ${d.title}`,
    description: KIND_LABEL[d.kind],
    styles: {
      default: { document: { run: { font: "Calibri", size: 22 } } },
      paragraphStyles: [
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 28, bold: true, color: GREEN } },
        { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 23, bold: true, color: "333333" }, paragraph: { spacing: { before: 160, after: 80 } } },
      ],
    },
    numbering: { config: [{ reference: "nums", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.START, style: { paragraph: { indent: { left: 400, hanging: 300 } } } }] }] },
    sections: [
      {
        properties: { titlePage: true, page: { size: { width: 210 * MM, height: 297 * MM }, margin: { top: 15 * MM, bottom: 18 * MM, left: 20 * MM, right: 20 * MM, header: 8 * MM, footer: 8 * MM } } },
        headers: { default: header, first: new Header({ children: [] }) },
        footers: { default: footer, first: new Footer({ children: [] }) },
        children: [...cover, ...body],
      },
    ],
  });
  return Packer.toBuffer(doc);
}
