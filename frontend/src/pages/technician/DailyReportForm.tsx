import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PhasesApi, ProjectsApi, ReportsApi } from "../../api/resources";
import { apiErrorMessage } from "../../api/client";
import type { DailyReport, Equipment } from "../../api/types";
import { EquipmentEditor, cleanEquipment } from "../../components/EquipmentEditor";
import { formatDateOnly, toTimeInput } from "../../utils/dates";
import { resolveTemplate, templateLabel, type PhotoShot } from "../projects/tabs/workReportTemplates";

const REPORT_STATUS_LABEL: Record<string, string> = { DRAFT: "Borrador", SUBMITTED: "Enviado", VALIDATED: "Validado", CLOSED: "Cerrado" };

const PHOTO_CATEGORIES = [
  { value: "ANTES", label: "Antes" },
  { value: "DURANTE", label: "Durante" },
  { value: "DESPUES", label: "Después" },
  { value: "EVIDENCIA", label: "Evidencia" },
  { value: "PROBLEMA", label: "Problema" },
  { value: "INSTALACION", label: "Instalación" },
  { value: "MATERIAL", label: "Material" },
  { value: "OTRO", label: "Otro" },
];

function nowTime() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/**
 * Une una hora "HH:MM" con el día del reporte (hora local). Al corregir un reporte de otro día,
 * las horas deben quedar en ESE día, no en la fecha de hoy.
 */
function combine(timeStr: string, day?: string): string {
  const [h, m] = timeStr.split(":").map(Number);
  const d = new Date();
  if (day) {
    const [y, mo, dd] = day.split("-").map(Number);
    d.setFullYear(y, mo - 1, dd);
  }
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}

export function DailyReportForm() {
  // Con reportId el formulario corrige un reporte concreto (de cualquier fecha) devuelto para corrección.
  const { id, reportId } = useParams<{ id: string; reportId?: string }>();
  const isCorrectionMode = !!reportId;
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: project } = useQuery({ queryKey: ["project", id], queryFn: () => ProjectsApi.get(id!), enabled: !!id });
  const { data: existingReport, refetch } = useQuery({
    queryKey: isCorrectionMode ? ["report", id, reportId] : ["today-report", id],
    queryFn: () => (isCorrectionMode ? ReportsApi.get(id!, reportId!) : ReportsApi.today(id!)),
    enabled: !!id,
  });

  const [report, setReport] = useState<DailyReport | null>(null);
  const [workStartAt, setWorkStartAt] = useState(nowTime());
  const [workEndAt, setWorkEndAt] = useState("");
  const [showMovilization, setShowMovilization] = useState(false);
  const [arrivalAt, setArrivalAt] = useState("");
  const [departureAt, setDepartureAt] = useState("");
  const [dailyProgressPercent, setDailyProgressPercent] = useState(0);
  const [accumulatedProgressPercent, setAccumulatedProgressPercent] = useState(0);
  const [activities, setActivities] = useState("");
  const [notes, setNotes] = useState("");
  const [needsSupport, setNeedsSupport] = useState(false);
  const [obstacleType, setObstacleType] = useState("");
  const [obstacleDescription, setObstacleDescription] = useState("");
  const [obstaclePriority, setObstaclePriority] = useState("MEDIUM");
  const [obstacleArea, setObstacleArea] = useState("");
  const [nextDayObjective, setNextDayObjective] = useState("");
  const [additionalComments, setAdditionalComments] = useState("");
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [completedPhaseIds, setCompletedPhaseIds] = useState<string[]>([]);
  const { data: phases } = useQuery({ queryKey: ["phases", id], queryFn: () => PhasesApi.list(id!), enabled: !!id });
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [photoCategory, setPhotoCategory] = useState("DURANTE");
  const [error, setError] = useState<string | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);

  useEffect(() => {
    if (existingReport) {
      setReport(existingReport);
      // Antes no se restauraban las horas: al volver a guardar el borrador, la hora de inicio
      // se sobrescribía con la hora actual y se perdían fin/llegada/salida.
      setWorkStartAt(toTimeInput(existingReport.workStartAt) || nowTime());
      setWorkEndAt(toTimeInput(existingReport.workEndAt));
      setArrivalAt(toTimeInput(existingReport.arrivalAt));
      setDepartureAt(toTimeInput(existingReport.departureAt));
      if (existingReport.arrivalAt || existingReport.departureAt) setShowMovilization(true);
      const obstacle = existingReport.obstacles?.[0];
      if (obstacle) {
        setObstacleType(obstacle.type);
        setObstacleDescription(obstacle.description);
        setObstaclePriority(obstacle.priority);
        setObstacleArea(obstacle.relatedArea ?? "");
      }
      setDailyProgressPercent(Number(existingReport.dailyProgressPercent));
      setAccumulatedProgressPercent(Number(existingReport.accumulatedProgressPercent));
      setActivities(existingReport.activities);
      setNotes(existingReport.notes ?? "");
      setNeedsSupport(existingReport.needsSupport);
      setNextDayObjective(existingReport.nextDayObjective ?? "");
      setAdditionalComments(existingReport.additionalComments ?? "");
      const saved = Array.isArray(existingReport.equipment) ? existingReport.equipment : [];
      const suggested = project ? resolveTemplate(project.reportTemplateKey, project.reportTemplateOptions)?.equipment ?? [] : [];
      setEquipment(saved.length ? saved : suggested.map((e) => ({ ...e, serial: "" })));
      setCompletedPhaseIds(Array.isArray(existingReport.completedPhaseIds) ? existingReport.completedPhaseIds : []);
    } else if (project) {
      setAccumulatedProgressPercent(Number(project.accumulatedProgressPercent));
      // Primer reporte del proyecto: se proponen los equipos típicos de la plantilla para anotar su serie.
      const suggested = resolveTemplate(project.reportTemplateKey, project.reportTemplateOptions)?.equipment ?? [];
      setEquipment((cur) => (cur.length ? cur : suggested.map((e) => ({ ...e, serial: "" }))));
    }
  }, [existingReport, project]);

  if (!project || (isCorrectionMode && !report)) return <p className="text-slate-400">Cargando…</p>;

  // Día del reporte ("YYYY-MM-DD"): el del reporte que se corrige, o hoy.
  const reportDay = report ? report.reportDate.slice(0, 10) : undefined;
  const dayLabel = report ? formatDateOnly(report.reportDate) : new Date().toLocaleDateString("es-GT");

  if (report && report.status !== "DRAFT") {
    return (
      <div className="mx-auto max-w-lg space-y-3">
        <h1 className="text-xl font-bold text-slate-800">{isCorrectionMode ? "Este reporte no tiene correcciones pendientes" : "Reporte de hoy ya enviado"}</h1>
        <div className="card">
          <p className="text-sm text-slate-600">
            El reporte del {dayLabel} de <b>{project.name}</b> ya fue enviado. Estado: <b>{REPORT_STATUS_LABEL[report.status] ?? report.status}</b>.
          </p>
          {report.correctionRequested && (
            <p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-800">
              Se solicitó una corrección: {report.correctionComment}
            </p>
          )}
        </div>
        <button className="btn-secondary" onClick={() => navigate("/mis-proyectos")}>
          Volver a mis proyectos
        </button>
      </div>
    );
  }

  const suggestedNames = new Set((resolveTemplate(project.reportTemplateKey, project.reportTemplateOptions)?.equipment ?? []).map((e) => e.name.toLowerCase()));

  function buildPayload() {
    return {
      workStartAt: combine(workStartAt, reportDay),
      workEndAt: workEndAt ? combine(workEndAt, reportDay) : undefined,
      arrivalAt: arrivalAt ? combine(arrivalAt, reportDay) : undefined,
      departureAt: departureAt ? combine(departureAt, reportDay) : undefined,
      dailyProgressPercent,
      accumulatedProgressPercent,
      activities,
      notes: notes || undefined,
      needsSupport,
      obstacle: needsSupport
        ? { type: obstacleType, description: obstacleDescription, priority: obstaclePriority, relatedArea: obstacleArea || undefined }
        : undefined,
      nextDayObjective: nextDayObjective || undefined,
      additionalComments: additionalComments || undefined,
      // Las filas sugeridas por la plantilla solo se guardan cuando el técnico anotó su serie.
      equipment: cleanEquipment(equipment).filter((e) => e.serial || !suggestedNames.has(e.name.toLowerCase())),
      completedPhaseIds,
    };
  }

  /**
   * Tacha (o destacha) una tarea del proyecto. El avance acumulado se calcula con el peso de las
   * tareas completadas (nunca por debajo del avance actual) y el avance del día es la diferencia.
   */
  function togglePhase(phaseId: string) {
    const next = completedPhaseIds.includes(phaseId) ? completedPhaseIds.filter((x) => x !== phaseId) : [...completedPhaseIds, phaseId];
    setCompletedPhaseIds(next);
    if (!phases?.length) return;
    const base = Number(project!.accumulatedProgressPercent);
    const done = phases.filter((ph) => ph.status === "COMPLETED" || next.includes(ph.id)).reduce((s, ph) => s + Number(ph.percent), 0);
    const acc = Math.min(100, Math.max(base, Math.round(done)));
    setAccumulatedProgressPercent(acc);
    setDailyProgressPercent(Math.max(0, Math.round((acc - base) * 100) / 100));
  }

  async function saveDraft() {
    setError(null);
    setSavingDraft(true);
    try {
      // Un borrador ya existente se actualiza por id (así se conserva su fecha original).
      const saved = report ? await ReportsApi.updateDraft(id!, report.id, buildPayload()) : await ReportsApi.saveDraft(id!, buildPayload());
      setReport(saved);
      await refetch();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSavingDraft(false);
    }
  }

  /** Foto pedida por la plantilla: guarda el borrador si aún no existe y la sube con su categoría y descripción. */
  async function uploadShot(shot: PhotoShot, files: File[]) {
    if (!files.length) return;
    setError(null);
    setUploadingPhotos(true);
    try {
      const current = report ?? (await ReportsApi.saveDraft(id!, buildPayload()));
      await ReportsApi.uploadPhotos(id!, current.id, files, shot.category, shot.label);
      setReport(await ReportsApi.get(id!, current.id));
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setUploadingPhotos(false);
    }
  }

  /** Marca o desmarca una actividad de la plantilla en "Actividades realizadas" (una por línea). */
  function toggleActivity(line: string) {
    const current = activities.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const has = current.some((l) => l.toLowerCase() === line.toLowerCase());
    setActivities((has ? current.filter((l) => l.toLowerCase() !== line.toLowerCase()) : [...current, line]).join("\n"));
  }

  async function uploadPhotos() {
    if (!report || photoFiles.length === 0) return;
    setUploadingPhotos(true);
    try {
      await ReportsApi.uploadPhotos(id!, report.id, photoFiles, photoCategory);
      setPhotoFiles([]);
      const refreshed = await ReportsApi.get(id!, report.id);
      setReport(refreshed);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setUploadingPhotos(false);
    }
  }

  async function removePhoto(photoId: string) {
    if (!report || !window.confirm("¿Quitar esta foto del reporte?")) return;
    setError(null);
    try {
      await ReportsApi.deletePhoto(id!, report.id, photoId);
      setReport(await ReportsApi.get(id!, report.id));
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  async function submit() {
    setError(null);
    if (!activities || !workEndAt) {
      setError("Completa actividades realizadas y hora de finalización antes de enviar.");
      return;
    }
    if (needsSupport && !obstacleDescription) {
      setError("Describe el obstáculo para solicitar apoyo.");
      return;
    }
    setSubmitting(true);
    try {
      let currentReport = report;
      if (!currentReport) {
        currentReport = await ReportsApi.saveDraft(id!, buildPayload());
        setReport(currentReport);
      }
      await ReportsApi.submit(id!, currentReport.id, buildPayload());
      qc.invalidateQueries({ queryKey: ["my-corrections"] });
      navigate("/mis-proyectos");
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-4 pb-24">
      <div>
        <h1 className="text-xl font-bold text-slate-800">{isCorrectionMode ? "Corregir reporte" : "Registrar avance"}</h1>
        <p className="text-sm text-slate-500">
          {project.name} · {dayLabel}
        </p>
      </div>

      {report?.correctionRequested && report.status === "DRAFT" && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          <b>Corrección solicitada para el reporte del {dayLabel}:</b> {report.correctionComment}
          <p className="mt-1 text-xs">Corrige lo indicado (datos, horas o fotos) y vuelve a enviar el reporte.</p>
        </div>
      )}

      <TemplateGuide
        templateKey={project.reportTemplateKey}
        options={project.reportTemplateOptions}
        activities={activities}
        photos={report?.photos ?? []}
        busy={uploadingPhotos}
        onToggleActivity={toggleActivity}
        onShot={uploadShot}
      />

      <Section title="Horario efectivo de trabajo">
        <p className="mb-2 text-xs text-slate-400">Registra la hora en que iniciaste labores en el sitio, no la hora de salida hacia el proyecto.</p>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Hora de inicio">
            <input type="time" className="input" value={workStartAt} onChange={(e) => setWorkStartAt(e.target.value)} />
          </Field>
          <Field label="Hora de finalización">
            <input type="time" className="input" value={workEndAt} onChange={(e) => setWorkEndAt(e.target.value)} />
          </Field>
        </div>
        <button type="button" className="mt-2 text-xs text-brand-600 underline" onClick={() => setShowMovilization((s) => !s)}>
          {showMovilization ? "Ocultar" : "Agregar"} hora de llegada / salida (opcional)
        </button>
        {showMovilization && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Field label="Hora de llegada">
              <input type="time" className="input" value={arrivalAt} onChange={(e) => setArrivalAt(e.target.value)} />
            </Field>
            <Field label="Hora de salida">
              <input type="time" className="input" value={departureAt} onChange={(e) => setDepartureAt(e.target.value)} />
            </Field>
          </div>
        )}
      </Section>

      <Section title="Avance">
        {!!phases?.length && (
          <div className="mb-2">
            <div className="mb-1 text-xs font-medium text-slate-500">Tareas del proyecto: tache las que terminó hoy (el avance se calcula solo)</div>
            <div className="divide-y rounded-lg border bg-white">
              {phases.map((ph) => {
                const already = ph.status === "COMPLETED";
                const on = already || completedPhaseIds.includes(ph.id);
                return (
                  <label key={ph.id} className={`flex items-center gap-3 px-3 py-2.5 text-sm ${already ? "opacity-60" : "cursor-pointer"}`}>
                    <input type="checkbox" className="h-5 w-5 shrink-0 accent-green-600" checked={on} disabled={already} onChange={() => togglePhase(ph.id)} />
                    <span className={`flex-1 ${on ? "text-slate-400 line-through" : "text-slate-800"}`}>{ph.name}</span>
                    <span className="shrink-0 text-xs text-slate-400">{already ? "✓ ya completada" : `${Number(ph.percent)} %`}</span>
                  </label>
                );
              })}
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
              <div className="h-full rounded-full bg-green-600 transition-all" style={{ width: `${Math.min(100, accumulatedProgressPercent)}%` }} />
            </div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Field label="Avance del día (%)">
            <input type="number" min={0} max={100} className="input" value={dailyProgressPercent} onChange={(e) => setDailyProgressPercent(Number(e.target.value))} />
          </Field>
          <Field label="Avance acumulado (%)">
            <input type="number" min={0} max={100} className="input" value={accumulatedProgressPercent} onChange={(e) => setAccumulatedProgressPercent(Number(e.target.value))} />
          </Field>
        </div>
        <Field label="Actividades realizadas">
          <textarea className="input" rows={3} value={activities} onChange={(e) => setActivities(e.target.value)} />
        </Field>
        <Field label="Notas importantes (opcional)">
          <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </Section>

      <Section title="Equipos instalados (modelo y serie)">
        <p className="mb-1 text-xs text-slate-400">Anote marca, modelo y número de serie según la etiqueta de cada equipo (p. ej. kit Starlink, MikroTik, UniFi Cloud Gateway).</p>
        <EquipmentEditor
          value={equipment}
          onChange={setEquipment}
          compact
          suggestions={resolveTemplate(project.reportTemplateKey, project.reportTemplateOptions)?.equipment ?? []}
        />
      </Section>

      <Section title="Obstáculos">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={needsSupport} onChange={(e) => setNeedsSupport(e.target.checked)} /> Necesito apoyo para continuar
        </label>
        {needsSupport && (
          <div className="mt-2 space-y-2">
            <Field label="Tipo de problema">
              <input className="input" value={obstacleType} onChange={(e) => setObstacleType(e.target.value)} placeholder="Ej. Falta de material" />
            </Field>
            <Field label="Descripción">
              <textarea className="input" rows={2} value={obstacleDescription} onChange={(e) => setObstacleDescription(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Prioridad">
                <select className="input" value={obstaclePriority} onChange={(e) => setObstaclePriority(e.target.value)}>
                  <option value="LOW">Baja</option>
                  <option value="MEDIUM">Media</option>
                  <option value="HIGH">Alta</option>
                  <option value="CRITICAL">Crítica</option>
                </select>
              </Field>
              <Field label="Área relacionada">
                <input className="input" value={obstacleArea} onChange={(e) => setObstacleArea(e.target.value)} />
              </Field>
            </div>
          </div>
        )}
      </Section>

      <Section title="Fotografías">
        {!report && <p className="text-xs text-slate-400">Guarda el borrador primero para poder adjuntar fotografías.</p>}
        {report && (
          <>
            {report.photos.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-2">
                {report.photos.map((p) => (
                  <div key={p.id} className="relative">
                    <img src={ReportsApi.photoUrl(id!, p.id)} className="h-16 w-16 rounded-lg object-cover" alt="" />
                    <button
                      type="button"
                      onClick={() => removePhoto(p.id)}
                      className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-red-600 text-[11px] text-white shadow"
                      aria-label="Quitar foto"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <select className="input w-auto" value={photoCategory} onChange={(e) => setPhotoCategory(e.target.value)}>
                {PHOTO_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                multiple
                onChange={(e) => setPhotoFiles(Array.from(e.target.files ?? []))}
              />
              <button className="btn-secondary" disabled={uploadingPhotos || photoFiles.length === 0} onClick={uploadPhotos}>
                {uploadingPhotos ? "Subiendo…" : "Subir fotos"}
              </button>
            </div>
          </>
        )}
      </Section>

      <Section title="Objetivo del siguiente día">
        <Field label="¿Qué se planea avanzar mañana?">
          <textarea className="input" rows={2} value={nextDayObjective} onChange={(e) => setNextDayObjective(e.target.value)} />
        </Field>
        <Field label="Comentarios adicionales (opcional)">
          <textarea className="input" rows={2} value={additionalComments} onChange={(e) => setAdditionalComments(e.target.value)} />
        </Field>
      </Section>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="fixed inset-x-0 bottom-0 z-10 flex gap-2 border-t bg-white p-3 shadow-lg">
        <button className="btn-secondary flex-1" disabled={savingDraft} onClick={saveDraft}>
          {savingDraft ? "Guardando…" : "Guardar borrador"}
        </button>
        <button className="btn-primary flex-1" disabled={submitting} onClick={submit}>
          {submitting ? "Enviando…" : "Enviar reporte"}
        </button>
      </div>
    </div>
  );
}

const SHOT_LABEL: Record<string, string> = { ANTES: "Antes", DURANTE: "Durante", DESPUES: "Después" };

/**
 * Guía de la plantilla del proyecto: actividades típicas (un toque las agrega a "Actividades
 * realizadas") y fotos que se deben tomar (cada una se sube con su categoría y descripción).
 */
function TemplateGuide({
  templateKey,
  options,
  activities,
  photos,
  busy,
  onToggleActivity,
  onShot,
}: {
  templateKey?: string | null;
  options?: Record<string, boolean> | null;
  activities: string;
  photos: { description?: string | null }[];
  busy: boolean;
  onToggleActivity: (line: string) => void;
  onShot: (shot: PhotoShot, files: File[]) => void;
}) {
  const [open, setOpen] = useState(true);
  const t = resolveTemplate(templateKey, options);
  if (!t || (!t.worksDone && !t.photos.length)) return null;
  const done = new Set(activities.split(/\r?\n/).map((l) => l.trim().toLowerCase()));
  const taken = (label: string) => photos.filter((p) => p.description?.trim().toLowerCase() === label.toLowerCase()).length;
  const pendingData = t.technical.filter((f) => !f.value);

  return (
    <div className="card border-brand-200 bg-brand-50/40">
      <button type="button" className="flex w-full items-center justify-between text-left" onClick={() => setOpen((s) => !s)}>
        <span>
          <span className="block text-sm font-semibold uppercase text-brand-700">Guía del trabajo</span>
          <span className="block text-xs text-slate-500">{templateLabel(templateKey, options)}</span>
        </span>
        <span className="text-slate-400">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="mt-3 space-y-4">
          {!!t.worksDone && (
            <div>
              <div className="mb-1 text-xs font-medium text-slate-500">Toque las actividades que realizó hoy (se agregan a "Actividades realizadas"):</div>
              <div className="flex flex-wrap gap-1.5">
                {t.worksDone.split("\n").map((line) => {
                  const on = done.has(line.toLowerCase());
                  return (
                    <button
                      type="button"
                      key={line}
                      onClick={() => onToggleActivity(line)}
                      className={`rounded-full border px-2.5 py-1 text-left text-xs ${on ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 bg-white text-slate-700"}`}
                    >
                      {on ? "✓ " : "+ "}
                      {line}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {!!t.photos.length && (
            <div>
              <div className="mb-1 text-xs font-medium text-slate-500">Fotos que pide el informe (toque para tomarla; se guarda con su descripción):</div>
              <div className="divide-y rounded-lg border bg-white">
                {t.photos.map((shot) => {
                  const n = taken(shot.label);
                  return (
                    <label key={shot.label} className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm ${busy ? "pointer-events-none opacity-60" : ""}`}>
                      <span className="min-w-0">
                        <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-500">{SHOT_LABEL[shot.category]}</span>
                        <span className={n ? "text-slate-500" : "text-slate-800"}>{shot.label}</span>
                      </span>
                      <span className={`shrink-0 text-xs font-medium ${n ? "text-green-700" : "text-brand-700"}`}>{n ? `✓ ${n} foto(s) · otra` : "📷 Tomar"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          onShot(shot, Array.from(e.target.files ?? []));
                          e.target.value = "";
                        }}
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          )}
          {!!pendingData.length && (
            <p className="text-xs text-slate-500">
              <b>Anote en "Notas importantes"</b> los datos técnicos que apliquen hoy: {pendingData.map((f) => f.label.toLowerCase()).join(", ")}.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card">
      <h2 className="mb-2 text-sm font-semibold uppercase text-slate-500">{title}</h2>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-500">{label}</span>
      {children}
    </label>
  );
}
