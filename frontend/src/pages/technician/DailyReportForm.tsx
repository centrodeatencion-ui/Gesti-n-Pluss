import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ProjectsApi, ReportsApi } from "../../api/resources";
import { apiErrorMessage } from "../../api/client";
import type { DailyReport } from "../../api/types";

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

function combine(timeStr: string): string {
  const [h, m] = timeStr.split(":").map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}

export function DailyReportForm() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: project } = useQuery({ queryKey: ["project", id], queryFn: () => ProjectsApi.get(id!), enabled: !!id });
  const { data: existingReport, refetch } = useQuery({ queryKey: ["today-report", id], queryFn: () => ReportsApi.today(id!), enabled: !!id });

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
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [photoCategory, setPhotoCategory] = useState("DURANTE");
  const [error, setError] = useState<string | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);

  useEffect(() => {
    if (existingReport) {
      setReport(existingReport);
      setDailyProgressPercent(Number(existingReport.dailyProgressPercent));
      setAccumulatedProgressPercent(Number(existingReport.accumulatedProgressPercent));
      setActivities(existingReport.activities);
      setNotes(existingReport.notes ?? "");
      setNeedsSupport(existingReport.needsSupport);
      setNextDayObjective(existingReport.nextDayObjective ?? "");
      setAdditionalComments(existingReport.additionalComments ?? "");
    } else if (project) {
      setAccumulatedProgressPercent(Number(project.accumulatedProgressPercent));
    }
  }, [existingReport, project]);

  if (!project) return <p className="text-slate-400">Cargando…</p>;

  if (report && report.status !== "DRAFT") {
    return (
      <div className="mx-auto max-w-lg space-y-3">
        <h1 className="text-xl font-bold text-slate-800">Reporte de hoy ya enviado</h1>
        <div className="card">
          <p className="text-sm text-slate-600">
            Ya enviaste el reporte de hoy para <b>{project.name}</b>. Estado: <b>{report.status}</b>.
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

  function buildPayload() {
    return {
      workStartAt: combine(workStartAt),
      workEndAt: workEndAt ? combine(workEndAt) : undefined,
      arrivalAt: arrivalAt ? combine(arrivalAt) : undefined,
      departureAt: departureAt ? combine(departureAt) : undefined,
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
    };
  }

  async function saveDraft() {
    setError(null);
    setSavingDraft(true);
    try {
      const saved = await ReportsApi.saveDraft(id!, buildPayload());
      setReport(saved);
      await refetch();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSavingDraft(false);
    }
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
        <h1 className="text-xl font-bold text-slate-800">Registrar avance</h1>
        <p className="text-sm text-slate-500">
          {project.name} · {new Date().toLocaleDateString("es-GT")}
        </p>
      </div>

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
                  <img key={p.id} src={ReportsApi.photoUrl(id!, p.id)} className="h-16 w-16 rounded-lg object-cover" alt="" />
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
