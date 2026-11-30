import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { WorkReportsApi, ClientLogoApi, ProjectsApi } from "../../../api/resources";
import { apiErrorMessage } from "../../../api/client";
import { useAuth } from "../../../auth/AuthContext";
import { formatDateOnly } from "../../../utils/dates";
import type { Project, WorkReport, WorkReportPhoto, WorkPhotoCategory, StaffMember, StaffOption, ImproveKind } from "../../../api/types";
import { resolveTemplate, templateLabel, findTemplate, type ResolvedTemplate } from "./workReportTemplates";
import { ArchitecturePreview, TemplatePickerModal, type TemplateChoice } from "../../../components/TemplatePicker";

/**
 * Informes del proyecto:
 *  - Informes del día: cada técnico genera el suyo (su reporte diario) y administración los ve.
 *  - Informe general: lo arma administración/gerencia; de él salen el informe de avance (une los
 *    informes del día hasta hoy) y el informe final (cierre del proyecto).
 */
export function WorkReportsTab({ project }: { project: Project }) {
  const { user } = useAuth();
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  if (user?.role === "TECHNICIAN") return <DailyInformes project={project} technician />;
  if (openId) return <WorkReportEditor project={project} reportId={openId} onClose={() => setOpenId(null)} />;
  if (creating) return <NewWorkReport project={project} onCancel={() => setCreating(false)} onCreated={(id) => { setCreating(false); setOpenId(id); }} />;
  return <WorkReportList project={project} onOpen={setOpenId} onNew={() => setCreating(true)} />;
}

/** Abre el PDF en una pestaña nueva ("Ver") o lo descarga. */
function pdfLink(url: string, inline: boolean) {
  return inline ? `${url}${url.includes("?") ? "&" : "?"}inline=1` : url;
}

// ---------------------------------------------------------------------------
// Informes del día
// ---------------------------------------------------------------------------

function DailyInformes({ project, technician }: { project: Project; technician?: boolean }) {
  const { data: daily, isLoading } = useQuery({ queryKey: ["daily-informes", project.id], queryFn: () => WorkReportsApi.daily(project.id) });
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Guatemala" });
  const hasToday = daily?.some((d) => d.reportDate.slice(0, 10) === today);

  return (
    <div className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold uppercase text-slate-500">Informes del día</h3>
          <p className="text-xs text-slate-500">
            {technician
              ? "Un informe por día: registre actividades, avance y fotos (antes, durante y después). Al enviarlo, administración lo ve aquí en formato de informe."
              : "Cada técnico genera un informe por día desde su reporte diario. Se unen automáticamente en el informe de avance y en el final."}
          </p>
        </div>
        {technician && (
          <Link className="btn-primary" to={`/mis-proyectos/${project.id}/avance`}>
            {hasToday ? "Continuar informe de hoy" : "+ Generar informe de hoy"}
          </Link>
        )}
      </div>
      {isLoading && <p className="text-slate-400">Cargando…</p>}
      <div className="divide-y rounded-lg border">
        {daily?.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
            <div>
              <div className="font-medium text-slate-800">
                {formatDateOnly(d.reportDate)} · {d.technician.name}
                <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] ${d.status === "DRAFT" ? "bg-amber-100 text-amber-800" : "bg-green-100 text-green-700"}`}>
                  {DAILY_STATUS[d.status] ?? d.status}
                </span>
              </div>
              <div className="text-xs text-slate-500">
                Avance del día {Number(d.dailyProgressPercent)} % · acumulado {Number(d.accumulatedProgressPercent)} % · {d._count.photos} foto(s)
                {d.activities ? ` · ${d.activities.split(/\r?\n/)[0].slice(0, 90)}` : ""}
              </div>
            </div>
            <div className="flex gap-2">
              <a className="btn-secondary" href={pdfLink(WorkReportsApi.dailyPdfUrl(project.id, d.id), true)} target="_blank" rel="noreferrer">
                Ver
              </a>
              <a className="btn-secondary" href={WorkReportsApi.dailyPdfUrl(project.id, d.id)}>
                Descargar
              </a>
            </div>
          </div>
        ))}
        {daily?.length === 0 && <p className="px-3 py-3 text-sm text-slate-400">Aún no hay informes del día en este proyecto.</p>}
      </div>
    </div>
  );
}

const DAILY_STATUS: Record<string, string> = { DRAFT: "Borrador", SUBMITTED: "Enviado", VALIDATED: "Validado", CLOSED: "Cerrado" };

// ---------------------------------------------------------------------------
// Listado (administración / gerencia)
// ---------------------------------------------------------------------------

function WorkReportList({ project, onOpen, onNew }: { project: Project; onOpen: (id: string) => void; onNew: () => void }) {
  const { data: reports, isLoading } = useQuery({ queryKey: ["work-reports", project.id], queryFn: () => WorkReportsApi.list(project.id) });

  return (
    <div className="space-y-4">
      <ProjectTemplateCard project={project} />
      <ClientLogoCard project={project} />
      <DailyInformes project={project} />

      <div className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold uppercase text-slate-500">Informe general del proyecto</h3>
            <p className="text-xs text-slate-500">
              Datos, referencia técnica, personal y fotos antes/después. De aquí salen el <b>informe de avance</b> (une los informes del día hasta hoy) y el{" "}
              <b>informe final</b>.
            </p>
          </div>
          <button className="btn-primary" onClick={onNew}>
            + Nuevo informe
          </button>
        </div>
        {isLoading && <p className="text-slate-400">Cargando informes…</p>}
        <div className="space-y-2">
          {reports?.map((r) => (
            <div key={r.id} className="rounded-lg border p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button className="text-left" onClick={() => onOpen(r.id)}>
                  <div className="font-semibold text-slate-800">
                    <span className="mr-1 text-brand-700">{docNumber(r)}</span> {r.title}
                    <StatusPill status={r.status} />
                  </div>
                  <div className="text-xs text-slate-500">
                    {r.site ?? "—"} · {formatDateOnly(r.startDate)}
                    {r.endDate && r.endDate !== r.startDate ? ` – ${formatDateOnly(r.endDate)}` : ""} · {r._count?.photos ?? 0} foto(s) · {r.createdBy.name}
                  </div>
                </button>
                <button className="btn-secondary" onClick={() => onOpen(r.id)}>
                  Abrir / editar
                </button>
              </div>
              <ReportPdfButtons project={project} report={r} />
            </div>
          ))}
          {reports?.length === 0 && <p className="text-slate-400">Aún no hay informe general. Créelo para poder generar el de avance y el final.</p>}
        </div>
      </div>
    </div>
  );
}

const docNumber = (r: Pick<WorkReport, "number">) => (r.number ? `INF-${String(r.number).padStart(6, "0")}` : "");

/** Botones de PDF: informe, avance (une los diarios hasta hoy) y final (cierra el informe). */
function ReportPdfButtons({ project, report, beforeDownload }: { project: Project; report: WorkReport; beforeDownload?: () => Promise<unknown> }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go(mode: "informe" | "avance" | "final", inline = false) {
    setError(null);
    setBusy(true);
    try {
      if (beforeDownload) await beforeDownload();
      if (mode === "final") {
        if (report.status !== "FINAL" && !confirm("¿Generar el informe FINAL? El informe quedará cerrado con la fecha de hoy (puede reabrirse después).")) return;
        await WorkReportsApi.finalize(project.id, report.id);
        qc.invalidateQueries({ queryKey: ["work-reports", project.id] });
        qc.invalidateQueries({ queryKey: ["work-report", project.id, report.id] });
      }
      const url = pdfLink(WorkReportsApi.pdfUrl(project.id, report.id, mode), inline);
      if (inline) window.open(url, "_blank", "noopener");
      else window.location.href = url;
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 border-t pt-2">
      <button className="btn-secondary" disabled={busy} onClick={() => go("informe")}>
        Descargar informe
      </button>
      <button className="btn-secondary" disabled={busy} onClick={() => go("avance", true)}>
        Ver avance
      </button>
      <button className="btn-primary" disabled={busy} onClick={() => go("avance")}>
        Descargar informe de avance
      </button>
      <button className="btn-primary bg-brand-700" disabled={busy} onClick={() => go("final")}>
        {report.status === "FINAL" ? "Descargar informe final" : "Generar informe final"}
      </button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  );
}

/** Plantilla del proyecto (la elige administración): guía a los técnicos y precarga los informes. */
function ProjectTemplateCard({ project }: { project: Project }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = templateLabel(project.reportTemplateKey, project.reportTemplateOptions);
  const t = findTemplate(project.reportTemplateKey);

  return (
    <div className="card flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold uppercase text-slate-500">Plantilla del proyecto</div>
        <div className="text-sm font-semibold text-slate-800">{label ?? "Sin plantilla"}</div>
        <div className="text-xs text-slate-500">
          {t ? t.summary : "Elija una plantilla para que los técnicos vean qué actividades registrar y qué fotos tomar, y para precargar el informe general."}
        </div>
        {error && <div className="text-xs text-red-600">{error}</div>}
      </div>
      {user?.role === "ADMIN" && (
        <button className="btn-secondary" onClick={() => setOpen(true)}>
          {label ? "Cambiar plantilla" : "Elegir plantilla"}
        </button>
      )}
      {open && (
        <TemplatePickerModal
          title="Plantilla del proyecto"
          confirmLabel="Guardar plantilla"
          initial={{ key: project.reportTemplateKey ?? null, options: project.reportTemplateOptions ?? {} }}
          onClose={() => setOpen(false)}
          onConfirm={async (c) => {
            setError(null);
            try {
              await ProjectsApi.update(project.id, { reportTemplateKey: c.key, reportTemplateOptions: c.options });
              qc.invalidateQueries({ queryKey: ["project", project.id] });
              setOpen(false);
            } catch (err) {
              setError(apiErrorMessage(err));
            }
          }}
        />
      )}
    </div>
  );
}

/** Logo del cliente para la portada, editable aquí mismo (sin ir a Administrativo → Clientes). */
function ClientLogoCard({ project }: { project: Project }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const logo = ClientLogoApi.url(project.client);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    setBusy(true);
    try {
      await action();
      // El logo vive en el cliente; el proyecto lo trae anidado.
      qc.invalidateQueries({ queryKey: ["project", project.id] });
      qc.invalidateQueries({ queryKey: ["clients"] });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="card flex flex-wrap items-center gap-4">
      <div className="flex h-16 w-40 items-center justify-center rounded-lg border bg-white p-1">
        {logo ? <img src={logo} alt={`Logo de ${project.client.name}`} className="max-h-full max-w-full object-contain" /> : <span className="text-center text-[11px] text-slate-400">Sin logo</span>}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-slate-700">Logo de {project.client.name}</div>
        <div className="text-xs text-slate-500">
          {logo ? "Aparece en la portada de todos los informes de este cliente." : "Sin logo, la portada muestra el nombre del cliente. Recomendado: PNG horizontal con fondo transparente."}
        </div>
        {error && <div className="text-xs text-red-600">{error}</div>}
      </div>
      <div className="flex gap-2">
        <label className={`btn-secondary cursor-pointer ${busy ? "pointer-events-none opacity-50" : ""}`}>
          {busy ? "Subiendo…" : logo ? "Cambiar logo" : "Subir logo"}
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) run(() => ClientLogoApi.upload(project.client.id, file));
            }}
          />
        </label>
        {logo && (
          <button className="text-xs text-red-600 hover:underline" disabled={busy} onClick={() => confirm("¿Quitar el logo del cliente?") && run(() => ClientLogoApi.remove(project.client.id))}>
            Quitar
          </button>
        )}
      </div>
    </div>
  );
}

function StatusPill({ status }: { status: WorkReport["status"] }) {
  return status === "FINAL" ? (
    <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-medium text-green-700">Final</span>
  ) : (
    <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">Borrador</span>
  );
}

// ---------------------------------------------------------------------------
// Formulario (crear y editar)
// ---------------------------------------------------------------------------

interface FormState {
  title: string;
  site: string;
  serviceName: string;
  leaderName: string;
  leaderArea: string;
  contractor: string;
  startDate: string;
  endDate: string;
  worksDone: string;
  referenceTitle: string;
  referenceText: string;
  observations: string;
  conclusions: string;
  staff: StaffMember[];
  templateKey: string | null;
  technicalData: TechRow[];
  architecture: { title: string; detail: string }[][];
}

interface TechRow {
  label: string;
  value: string;
  hint?: string;
}

/** Campos del formulario que llena una plantilla. */
function templateFields(t: ResolvedTemplate, key: string): Partial<FormState> {
  return {
    templateKey: key,
    title: t.title,
    serviceName: t.serviceName,
    referenceTitle: t.referenceTitle,
    referenceText: t.referenceText,
    worksDone: t.worksDone,
    conclusions: t.conclusions,
    technicalData: t.technical.map((f) => ({ label: f.label, value: f.value ?? "", hint: f.hint })),
    architecture: t.architecture,
  };
}

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Guatemala" });

function toForm(r: WorkReport): FormState {
  return {
    title: r.title,
    site: r.site ?? "",
    serviceName: r.serviceName ?? "",
    leaderName: r.leaderName ?? "",
    leaderArea: r.leaderArea ?? "",
    contractor: r.contractor,
    startDate: r.startDate.slice(0, 10),
    endDate: r.endDate?.slice(0, 10) ?? "",
    worksDone: r.worksDone,
    referenceTitle: r.referenceTitle ?? "",
    referenceText: r.referenceText ?? "",
    observations: r.observations ?? "",
    conclusions: r.conclusions ?? "",
    staff: Array.isArray(r.staff) ? r.staff : [],
    templateKey: r.templateKey ?? null,
    technicalData: Array.isArray(r.technicalData) ? r.technicalData.map((x) => ({ label: x.label, value: x.value ?? "", hint: x.hint })) : [],
    architecture: Array.isArray(r.architecture) ? r.architecture : [],
  };
}

function toPayload(f: FormState) {
  return {
    ...f,
    endDate: f.endDate || null,
    staff: f.staff.filter((s) => s.name.trim()).map((s) => ({ name: s.name.trim(), role: s.role.trim() })),
    technicalData: f.technicalData
      .filter((r) => r.label.trim())
      .map((r) => ({ label: r.label.trim(), value: r.value.trim(), ...(r.hint ? { hint: r.hint } : {}) })),
  };
}

type TextKey = "title" | "site" | "serviceName" | "leaderName" | "leaderArea" | "contractor" | "startDate" | "endDate" | "worksDone" | "referenceTitle" | "referenceText" | "observations";

function ReportFields({ form, setForm, projectId }: { form: FormState; setForm: React.Dispatch<React.SetStateAction<FormState>>; projectId: string }) {
  const field = (key: TextKey) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((s) => ({ ...s, [key]: e.target.value })),
  });
  const improvable = (key: "worksDone" | "referenceText" | "observations" | "conclusions", kind: ImproveKind) => ({
    value: form[key],
    onChange: (v: string) => setForm((s) => ({ ...s, [key]: v })),
    projectId,
    kind,
  });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Labeled label="Título del informe *" className="sm:col-span-2">
        <input className="input" placeholder="Trabajos de mantenimiento preventivo" {...field("title")} />
      </Labeled>
      <Labeled label="Sitio / agencia">
        <input className="input" placeholder="Agencia C.C. Los Altos Totonicapán" {...field("site")} />
      </Labeled>
      <Labeled label="Servicio">
        <input className="input" placeholder="Mantenimiento de red entorno tecnológico" {...field("serviceName")} />
      </Labeled>
      <Labeled label="Líder del proyecto">
        <input className="input" {...field("leaderName")} />
      </Labeled>
      <Labeled label="Área del líder">
        <input className="input" placeholder="Redes y Telecomunicaciones" {...field("leaderArea")} />
      </Labeled>
      <Labeled label="Fecha de inicio *">
        <input type="date" className="input" {...field("startDate")} />
      </Labeled>
      <Labeled label="Fecha final (si fueron varios días)">
        <input type="date" className="input" {...field("endDate")} />
      </Labeled>
      <div className="sm:col-span-2">
        <TechnicalDataEditor rows={form.technicalData} onChange={(technicalData) => setForm((s) => ({ ...s, technicalData }))} />
      </div>
      {form.architecture.length > 0 && (
        <div className="rounded-xl border p-3 sm:col-span-2">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Esquema de la solución (aparece en el PDF)</span>
            <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => setForm((s) => ({ ...s, architecture: [] }))}>
              Quitar esquema
            </button>
          </div>
          <ArchitecturePreview levels={form.architecture} />
        </div>
      )}
      <Labeled label="Trabajos realizados * (uno por línea)" className="sm:col-span-2">
        <ImprovableTextarea {...improvable("worksDone", "worksDone")} minHeight="min-h-[110px]" />
      </Labeled>
      <Labeled label="Título de la referencia técnica" className="sm:col-span-2">
        <input className="input" {...field("referenceTitle")} />
      </Labeled>
      <Labeled label="Referencia técnica (párrafos separados por una línea en blanco)" className="sm:col-span-2">
        <ImprovableTextarea {...improvable("referenceText", "reference")} minHeight="min-h-[140px]" />
      </Labeled>
      <Labeled label="Observaciones y recomendaciones (una por línea; p. ej. puntos trabajados, materiales)" className="sm:col-span-2">
        <ImprovableTextarea {...improvable("observations", "observations")} minHeight="min-h-[100px]" />
      </Labeled>
      <Labeled label="Conclusiones (aparecen en el informe de avance y en el final)" className="sm:col-span-2">
        <ImprovableTextarea {...improvable("conclusions", "generic")} minHeight="min-h-[90px]" />
      </Labeled>
      <Labeled label="Empresa contratada">
        <input className="input" {...field("contractor")} />
      </Labeled>
      <div className="sm:col-span-2">
        <StaffEditor projectId={projectId} staff={form.staff} onChange={(staff) => setForm((s) => ({ ...s, staff }))} />
      </div>
    </div>
  );
}

/**
 * Textarea con "Corregir y mejorar": la IA propone una versión corregida (ortografía, acentos,
 * redacción) y la persona decide si la usa. Nunca se reemplaza el texto sin confirmación.
 */
function ImprovableTextarea({ value, onChange, projectId, kind, minHeight }: { value: string; onChange: (v: string) => void; projectId: string; kind: ImproveKind; minHeight: string }) {
  const [suggestion, setSuggestion] = useState<{ text: string; ai: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function improve() {
    setError(null);
    setBusy(true);
    try {
      const r = await WorkReportsApi.improveText(projectId, kind, [value]);
      setSuggestion({ text: r.texts[0] ?? value, ai: r.ai });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <textarea className={`input ${minHeight}`} value={value} onChange={(e) => onChange(e.target.value)} />
      <div className="flex items-center gap-2">
        <button type="button" className="text-xs font-medium text-brand-600 hover:underline disabled:opacity-40" disabled={busy || !value.trim()} onClick={improve}>
          {busy ? "Corrigiendo…" : "✨ Corregir ortografía y mejorar redacción"}
        </button>
        {error && <span className="text-xs text-red-600">{error}</span>}
      </div>
      {suggestion && (
        <div className="rounded-lg border border-brand-200 bg-brand-50 p-2 text-sm">
          <div className="mb-1 text-xs font-semibold text-brand-700">
            {suggestion.ai ? "Propuesta corregida (revísela antes de usarla):" : "La IA no está disponible; solo se ajustaron espacios y mayúsculas:"}
          </div>
          <div className="whitespace-pre-wrap text-slate-800">{suggestion.text}</div>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className="btn-primary px-3 py-1 text-xs"
              onClick={() => {
                onChange(suggestion.text);
                setSuggestion(null);
              }}
            >
              Usar esta versión
            </button>
            <button type="button" className="btn-secondary px-3 py-1 text-xs" onClick={() => setSuggestion(null)}>
              Descartar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Detalle técnico de la instalación: parámetro → valor. Las filas vacías no salen en el PDF. */
function TechnicalDataEditor({ rows, onChange }: { rows: TechRow[]; onChange: (rows: TechRow[]) => void }) {
  const update = (i: number, patch: Partial<TechRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const filled = rows.filter((r) => r.value.trim()).length;
  return (
    <div className="rounded-xl border p-3">
      <div className="mb-2 text-xs font-medium text-slate-500">
        Detalle técnico de la instalación {rows.length > 0 && `(${filled} de ${rows.length} llenos; las filas vacías no salen en el PDF)`}
      </div>
      <div className="space-y-1.5">
        {rows.map((r, i) => (
          <div key={i} className="flex flex-wrap gap-2">
            <input className="input min-w-[180px] flex-1 font-medium" placeholder="Parámetro" value={r.label} onChange={(e) => update(i, { label: e.target.value })} />
            <input className="input min-w-[200px] flex-[1.4]" placeholder={r.hint ?? "Valor"} value={r.value} onChange={(e) => update(i, { value: e.target.value })} />
            <button type="button" className="px-2 text-red-600" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label={`Quitar ${r.label || "fila"}`}>
              ✕
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="mt-2 text-xs font-medium text-brand-600 hover:underline" onClick={() => onChange([...rows, { label: "", value: "" }])}>
        + Agregar parámetro
      </button>
    </div>
  );
}

/** Personal que participó: se marca desde los técnicos del proyecto y se puede agregar personal externo. */
function StaffEditor({ projectId, staff, onChange }: { projectId: string; staff: StaffMember[]; onChange: (s: StaffMember[]) => void }) {
  const { data: options } = useQuery({ queryKey: ["work-report-staff", projectId], queryFn: () => WorkReportsApi.staffOptions(projectId) });
  const included = (name: string) => staff.some((s) => s.name.trim().toLowerCase() === name.trim().toLowerCase());

  function toggle(o: StaffOption) {
    onChange(included(o.name) ? staff.filter((s) => s.name.trim().toLowerCase() !== o.name.trim().toLowerCase()) : [...staff, { name: o.name, role: o.role }]);
  }
  const update = (i: number, patch: Partial<StaffMember>) => onChange(staff.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  return (
    <div className="rounded-xl border p-3">
      <div className="mb-2 text-xs font-medium text-slate-500">Personal que participó (aparece en el PDF)</div>
      {!!options?.length && (
        <div className="mb-3 flex flex-wrap gap-2">
          {options.map((o) => (
            <label key={o.userId} className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${included(o.name) ? "border-brand-600 bg-brand-50 text-brand-700" : "text-slate-600"}`}>
              <input type="checkbox" className="h-3 w-3" checked={included(o.name)} onChange={() => toggle(o)} />
              {o.name}
              <span className="text-slate-400">· {o.role}{o.active ? "" : " (anterior)"}</span>
            </label>
          ))}
        </div>
      )}
      {options?.length === 0 && <p className="mb-2 text-xs text-slate-400">Este proyecto aún no tiene técnicos asignados; agréguelos a mano.</p>}
      <div className="space-y-2">
        {staff.map((s, i) => (
          <div key={i} className="flex flex-wrap gap-2">
            <input className="input min-w-[180px] flex-1" placeholder="Nombre" value={s.name} onChange={(e) => update(i, { name: e.target.value })} />
            <input className="input min-w-[160px] flex-1" placeholder="Función (p. ej. Técnico de apoyo)" value={s.role} onChange={(e) => update(i, { role: e.target.value })} />
            <button type="button" className="px-2 text-red-600" onClick={() => onChange(staff.filter((_, j) => j !== i))} aria-label={`Quitar a ${s.name || "esta persona"}`}>
              ✕
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="mt-2 text-xs font-medium text-brand-600 hover:underline" onClick={() => onChange([...staff, { name: "", role: "Técnico" }])}>
        + Agregar persona (p. ej. personal externo)
      </button>
    </div>
  );
}

function Labeled({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block ${className ?? ""}`}>
      <span className="mb-1 block text-xs font-medium text-slate-500">{label}</span>
      {children}
    </label>
  );
}

function NewWorkReport({ project, onCancel, onCreated }: { project: Project; onCancel: () => void; onCreated: (id: string) => void }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  // Se precarga con la plantilla del proyecto (la eligió administración al crearlo).
  const projectTemplate = resolveTemplate(project.reportTemplateKey, project.reportTemplateOptions);
  const [choice, setChoice] = useState<TemplateChoice>({ key: project.reportTemplateKey ?? null, options: project.reportTemplateOptions ?? {} });
  const [picking, setPicking] = useState(false);
  const [form, setForm] = useState<FormState>(() => ({
    title: "",
    site: project.locationAddress ?? "",
    serviceName: "",
    leaderName: user?.name ?? "",
    leaderArea: "Redes y Telecomunicaciones",
    contractor: "PLUS SERVICE",
    startDate: today(),
    endDate: "",
    worksDone: "",
    referenceTitle: "",
    referenceText: "",
    observations: "",
    conclusions: "",
    staff: [],
    templateKey: null,
    technicalData: [],
    architecture: [],
    ...(projectTemplate && project.reportTemplateKey ? templateFields(projectTemplate, project.reportTemplateKey) : {}),
  }));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Propone el personal asignado actualmente al proyecto (se puede quitar o agregar).
  const { data: staffOptions } = useQuery({ queryKey: ["work-report-staff", project.id], queryFn: () => WorkReportsApi.staffOptions(project.id) });
  const staffSeeded = useRef(false);
  useEffect(() => {
    if (staffOptions && !staffSeeded.current) {
      staffSeeded.current = true;
      setForm((s) => ({ ...s, staff: staffOptions.filter((o) => o.active).map(({ name, role }) => ({ name, role })) }));
    }
  }, [staffOptions]);

  function applyTemplate(c: TemplateChoice) {
    const t = resolveTemplate(c.key, c.options);
    if (!t || !c.key) return;
    setChoice(c);
    setForm((s) => ({ ...s, ...templateFields(t, c.key!) }));
    setPicking(false);
  }

  async function create() {
    setError(null);
    setBusy(true);
    try {
      const r = await WorkReportsApi.create(project.id, toPayload(form));
      qc.invalidateQueries({ queryKey: ["work-reports", project.id] });
      onCreated(r.id);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold text-slate-800">Nuevo informe</h3>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-500">
            Plantilla: <b className="text-slate-800">{templateLabel(choice.key, choice.options) ?? "ninguna"}</b>
          </span>
          <button className="btn-secondary" onClick={() => setPicking(true)}>
            {choice.key ? "Cambiar plantilla" : "Usar plantilla…"}
          </button>
        </div>
      </div>
      {picking && (
        <TemplatePickerModal
          title="Plantilla del informe"
          confirmLabel="Aplicar al formulario"
          initial={choice}
          onClose={() => setPicking(false)}
          onConfirm={(c) => {
            if (form.worksDone.trim() && !confirm("La plantilla reemplaza título, servicio, referencia, trabajos, detalle técnico y conclusiones. ¿Continuar?")) return;
            applyTemplate(c);
          }}
        />
      )}
      <ClientLogoCard project={project} />
      <ReportFields form={form} setForm={setForm} projectId={project.id} />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-primary" disabled={busy} onClick={create}>
          Crear y agregar fotos
        </button>
        <button className="btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Editor con fotos
// ---------------------------------------------------------------------------

const CATEGORY_LABEL: Record<WorkPhotoCategory, string> = { ANTES: "Antes", DURANTE: "Trabajo realizado", DESPUES: "Después" };
const ENHANCED_LABEL: Record<string, string> = {
  worksDone: "trabajos realizados",
  observations: "observaciones",
  conclusions: "conclusiones",
  captions: "descripciones de fotos",
};
const CATEGORIES: WorkPhotoCategory[] = ["ANTES", "DURANTE", "DESPUES"];
const UPLOAD_BATCH = 10; // límite del servidor por petición

function WorkReportEditor({ project, reportId, onClose }: { project: Project; reportId: string; onClose: () => void }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const queryKey = ["work-report", project.id, reportId];
  const { data: report } = useQuery({ queryKey, queryFn: () => WorkReportsApi.get(project.id, reportId) });
  const [form, setForm] = useState<FormState | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [improvingCaptions, setImprovingCaptions] = useState(false);

  useEffect(() => {
    if (report && !form) setForm(toForm(report));
  }, [report, form]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey });
    qc.invalidateQueries({ queryKey: ["work-reports", project.id] });
  };

  async function run(action: () => Promise<unknown>, ok?: string) {
    setMessage(null);
    setBusy(true);
    try {
      await action();
      if (ok) setMessage({ kind: "ok", text: ok });
      refresh();
    } catch (err) {
      setMessage({ kind: "error", text: apiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  if (!report || !form) return <p className="text-slate-400">Cargando informe…</p>;

  const photos = report.photos ?? [];
  const save = (extra: Record<string, unknown> = {}, ok = "Cambios guardados.") =>
    run(() => WorkReportsApi.update(project.id, reportId, { ...toPayload(form), ...extra }), ok);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button className="text-sm text-brand-600 hover:underline" onClick={onClose}>
          ← Volver a informes
        </button>
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary" disabled={busy} onClick={() => save()}>
            Guardar
          </button>
          {report.status === "FINAL" && (
            <button className="btn-secondary" disabled={busy} onClick={() => save({ status: "DRAFT" }, "Informe reabierto como borrador.")}>
              Reabrir
            </button>
          )}
          <button
            className="btn-primary"
            disabled={busy}
            title="Reescribe trabajos, observaciones, conclusiones y descripciones de fotos con lenguaje de técnico instalador y lo guarda"
            onClick={async () => {
              // Primero se guarda lo escrito; luego Gemini mejora y guarda; el formulario se recarga con el resultado.
              setMessage(null);
              setBusy(true);
              try {
                await WorkReportsApi.update(project.id, reportId, toPayload(form));
                const r = await WorkReportsApi.enhance(project.id, reportId);
                setForm(toForm(r.workReport));
                refresh();
                setMessage({
                  kind: "ok",
                  text: r.changed.length ? `Gemini mejoró: ${r.changed.map((c) => ENHANCED_LABEL[c] ?? c).join(", ")}. Ya quedó guardado.` : "Gemini no encontró nada que mejorar.",
                });
              } catch (err) {
                setMessage({ kind: "error", text: apiErrorMessage(err) });
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Procesando…" : "✨ Mejorar con Gemini"}
          </button>
          {(report.status !== "FINAL" || project.status !== "FINISHED") && (
            <button
              className="btn-primary bg-brand-700"
              disabled={busy}
              title="Cierra el informe como FINAL y marca el proyecto como Finalizado (avance 100 %)"
              onClick={() => {
                if (!confirm(`¿Finalizar el reporte y concluir el proyecto ${project.code}?\n\nEl informe queda como FINAL con la fecha de hoy y el proyecto pasa a Finalizado con avance 100 %. Se puede reabrir después.`)) return;
                run(async () => {
                  await WorkReportsApi.update(project.id, reportId, toPayload(form));
                  await WorkReportsApi.finalize(project.id, reportId, true);
                  qc.invalidateQueries({ queryKey: ["project", project.id] });
                }, "Reporte finalizado y proyecto concluido. El PDF ya aparece como FINALIZADO.");
              }}
            >
              ✔ Finalizar reporte
            </button>
          )}
          {user?.role === "ADMIN" && (
            <button
              className="btn-secondary text-red-600"
              disabled={busy}
              onClick={() => confirm("¿Archivar este informe? Dejará de aparecer en la lista.") && run(() => WorkReportsApi.archive(project.id, reportId)).then(onClose)}
            >
              Archivar
            </button>
          )}
        </div>
      </div>
      {message?.text && <p className={`text-sm ${message.kind === "ok" ? "text-green-700" : "text-red-600"}`}>{message.text}</p>}

      <div className="card">
        <div className="text-sm font-semibold text-slate-700">
          {docNumber(report)} · Documentos PDF
        </div>
        <p className="text-xs text-slate-500">Se guardan los cambios antes de generar. El de avance une los informes del día enviados desde la fecha de inicio.</p>
        <ReportPdfButtons project={project} report={report} beforeDownload={() => WorkReportsApi.update(project.id, reportId, toPayload(form))} />
      </div>

      <ClientLogoCard project={project} />

      <div className="card">
        <h3 className="mb-3 text-sm font-semibold uppercase text-slate-500">
          Datos del informe <StatusPill status={report.status} />
        </h3>
        <ReportFields form={form} setForm={setForm as React.Dispatch<React.SetStateAction<FormState>>} projectId={project.id} />
      </div>

      <div className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold uppercase text-slate-500">Fotografías ({photos.length})</h3>
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary" disabled={busy || !photos.some((p) => p.caption?.trim())} onClick={() => setImprovingCaptions(true)}>
              ✨ Corregir descripciones
            </button>
            <button className="btn-secondary" onClick={() => setImporting(true)}>
              Agregar fotos de los técnicos
            </button>
          </div>
        </div>
        <p className="text-xs text-slate-500">
          En el PDF, las fotos de <b>Antes</b> y <b>Después</b> se muestran lado a lado en el orden en que se subieron; las de
          <b> Trabajo realizado</b> van en cuadrícula de dos columnas.
        </p>
        {CATEGORIES.map((cat) => (
          <PhotoSection
            key={cat}
            category={cat}
            photos={photos.filter((p) => p.category === cat)}
            project={project}
            reportId={reportId}
            busy={busy}
            run={run}
          />
        ))}
      </div>

      {importing && <ImportDailyPhotos project={project} reportId={reportId} onClose={() => setImporting(false)} onDone={refresh} />}
      {improvingCaptions && (
        <ImproveCaptions project={project} reportId={reportId} photos={photos.filter((p) => p.caption?.trim())} onClose={() => setImprovingCaptions(false)} onDone={refresh} />
      )}
    </div>
  );
}

/** Corrige todas las descripciones de fotos de una vez, mostrando antes → después para aprobar. */
function ImproveCaptions({ project, reportId, photos, onClose, onDone }: { project: Project; reportId: string; photos: WorkReportPhoto[]; onClose: () => void; onDone: () => void }) {
  const [result, setResult] = useState<{ texts: string[]; ai: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    WorkReportsApi.improveText(project.id, "captions", photos.map((p) => p.caption ?? ""))
      .then(setResult)
      .catch((err) => setError(apiErrorMessage(err)))
      .finally(() => setBusy(false));
    // Solo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function apply() {
    if (!result) return;
    setBusy(true);
    try {
      for (let i = 0; i < photos.length; i++) {
        const next = result.texts[i]?.trim();
        if (next && next !== photos[i].caption) await WorkReportsApi.updatePhoto(project.id, reportId, photos[i].id, { caption: next });
      }
      onDone();
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err));
      setBusy(false);
    }
  }

  const changed = result ? photos.filter((p, i) => (result.texts[i] ?? "").trim() !== (p.caption ?? "").trim()).length : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-800">Corregir descripciones de fotos</h3>
          <button className="text-slate-500" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>
        {busy && !result && <p className="text-slate-400">Corrigiendo {photos.length} descripción(es)…</p>}
        {result && !result.ai && <p className="mb-2 text-xs text-amber-700">La IA no está disponible: solo se ajustaron espacios y mayúsculas.</p>}
        {result && (
          <div className="space-y-2">
            {photos.map((p, i) => {
              const next = result.texts[i] ?? "";
              const same = next.trim() === (p.caption ?? "").trim();
              return (
                <div key={p.id} className="flex gap-3 rounded-lg border p-2">
                  <img src={WorkReportsApi.photoUrl(project.id, reportId, p.id)} alt="" className="h-14 w-20 shrink-0 rounded object-cover" />
                  <div className="text-sm">
                    <div className={same ? "text-slate-700" : "text-slate-400 line-through"}>{p.caption}</div>
                    {!same && <div className="font-medium text-brand-700">{next}</div>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
        <div className="mt-3 flex gap-2">
          <button className="btn-primary" disabled={busy || !changed} onClick={apply}>
            Aplicar {changed} corrección(es)
          </button>
          <button className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}

function PhotoSection({
  category,
  photos,
  project,
  reportId,
  busy,
  run,
}: {
  category: WorkPhotoCategory;
  photos: WorkReportPhoto[];
  project: Project;
  reportId: string;
  busy: boolean;
  run: (action: () => Promise<unknown>, ok?: string) => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files);
    await run(async () => {
      for (let i = 0; i < list.length; i += UPLOAD_BATCH) {
        await WorkReportsApi.uploadPhotos(project.id, reportId, list.slice(i, i + UPLOAD_BATCH), category);
      }
    }, `${list.length} foto(s) agregada(s) a "${CATEGORY_LABEL[category]}".`);
    if (input.current) input.current.value = "";
  }

  function move(photo: WorkReportPhoto, delta: number) {
    const idx = photos.findIndex((p) => p.id === photo.id);
    const other = photos[idx + delta];
    if (!other) return;
    run(async () => {
      await WorkReportsApi.updatePhoto(project.id, reportId, photo.id, { sortOrder: other.sortOrder });
      await WorkReportsApi.updatePhoto(project.id, reportId, other.id, { sortOrder: photo.sortOrder });
    });
  }

  return (
    <div className="rounded-xl border p-3">
      <div className="mb-2 flex items-center justify-between">
        <h4 className="font-semibold text-slate-700">
          {CATEGORY_LABEL[category]} <span className="text-xs font-normal text-slate-400">({photos.length})</span>
        </h4>
        <label className={`btn-secondary cursor-pointer ${busy ? "pointer-events-none opacity-50" : ""}`}>
          + Subir fotos
          <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {photos.map((p, i) => (
          <div key={p.id} className="space-y-1 rounded-lg border bg-slate-50 p-1.5">
            <img src={WorkReportsApi.photoUrl(project.id, reportId, p.id)} alt={p.caption ?? p.fileName} className="h-32 w-full rounded object-cover" loading="lazy" />
            <input
              className="input py-1 text-xs"
              placeholder="Descripción (opcional)"
              defaultValue={p.caption ?? ""}
              onBlur={(e) => e.target.value !== (p.caption ?? "") && run(() => WorkReportsApi.updatePhoto(project.id, reportId, p.id, { caption: e.target.value || null }))}
            />
            <div className="flex items-center justify-between gap-1 text-xs">
              <select
                className="rounded border px-1 py-0.5"
                value={p.category}
                onChange={(e) => run(() => WorkReportsApi.updatePhoto(project.id, reportId, p.id, { category: e.target.value as WorkPhotoCategory }))}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABEL[c]}
                  </option>
                ))}
              </select>
              <span className="flex gap-1">
                <button className="px-1 text-slate-500 disabled:opacity-30" disabled={i === 0} onClick={() => move(p, -1)} aria-label="Mover antes">
                  ◀
                </button>
                <button className="px-1 text-slate-500 disabled:opacity-30" disabled={i === photos.length - 1} onClick={() => move(p, 1)} aria-label="Mover después">
                  ▶
                </button>
                <button
                  className="px-1 text-red-600"
                  onClick={() => confirm("¿Quitar esta foto del informe?") && run(() => WorkReportsApi.deletePhoto(project.id, reportId, p.id))}
                  aria-label="Quitar foto"
                >
                  ✕
                </button>
              </span>
            </div>
          </div>
        ))}
        {photos.length === 0 && <p className="col-span-full text-xs text-slate-400">Sin fotos.</p>}
      </div>
    </div>
  );
}

function ImportDailyPhotos({ project, reportId, onClose, onDone }: { project: Project; reportId: string; onClose: () => void; onDone: () => void }) {
  const { data: photos, isLoading } = useQuery({ queryKey: ["daily-photos", project.id], queryFn: () => WorkReportsApi.dailyPhotos(project.id) });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [category, setCategory] = useState<WorkPhotoCategory>("DURANTE");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function toggle(id: string) {
    setSelected((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  }

  async function importSelected() {
    setError(null);
    setBusy(true);
    try {
      await WorkReportsApi.importDailyPhotos(project.id, reportId, Array.from(selected), category);
      onDone();
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-semibold text-slate-800">Fotos de los reportes diarios</h3>
          <button className="text-slate-500" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>
        {isLoading && <p className="text-slate-400">Cargando…</p>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {photos?.map((p) => (
            <button
              key={p.id}
              onClick={() => toggle(p.id)}
              className={`overflow-hidden rounded-lg border-2 text-left ${selected.has(p.id) ? "border-brand-600" : "border-transparent"}`}
            >
              <img src={WorkReportsApi.dailyPhotoUrl(project.id, p.id)} alt="" className="h-28 w-full object-cover" loading="lazy" />
              <div className="p-1 text-[11px] text-slate-500">
                {formatDateOnly(p.dailyReport.reportDate)} · {p.dailyReport.technician.name}
                {p.description ? ` · ${p.description}` : ""}
              </div>
            </button>
          ))}
          {photos?.length === 0 && <p className="col-span-full text-sm text-slate-400">Los técnicos aún no han enviado fotos en este proyecto.</p>}
        </div>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-600">Agregar {selected.size} foto(s) como</span>
          <select className="input w-auto" value={category} onChange={(e) => setCategory(e.target.value as WorkPhotoCategory)}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
          <button className="btn-primary" disabled={!selected.size || busy} onClick={importSelected}>
            Agregar al informe
          </button>
        </div>
      </div>
    </div>
  );
}
