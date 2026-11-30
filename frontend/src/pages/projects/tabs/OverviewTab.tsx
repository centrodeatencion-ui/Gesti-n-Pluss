import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Project } from "../../../api/types";
import { SemaphoreBadge, StatusBadge } from "../../../components/Semaphore";
import { ProjectsApi } from "../../../api/resources";
import { apiErrorMessage } from "../../../api/client";
import { parseCoordinatesInput } from "../../../utils/mapLinks";
import { DirectionsButtons } from "../../../components/DirectionsButtons";
import { formatDateOnly } from "../../../utils/dates";

export function OverviewTab({ project, canEdit }: { project: Project; canEdit?: boolean }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(() => toFormState(project));
  const [coordsInput, setCoordsInput] = useState(() => formatCoords(project.locationLat, project.locationLng));

  const parsedCoords = coordsInput.trim() ? parseCoordinatesInput(coordsInput) : null;
  const coordsInvalid = !!coordsInput.trim() && !parsedCoords;

  function startEdit() {
    setForm(toFormState(project));
    setCoordsInput(formatCoords(project.locationLat, project.locationLng));
    setError(null);
    setEditing(true);
  }

  async function save() {
    setError(null);
    if (coordsInvalid) {
      setError("No se pudo leer la ubicación pegada. Usa 'latitud, longitud' o un enlace largo de Google Maps.");
      return;
    }
    try {
      await ProjectsApi.update(project.id, {
        name: form.name,
        locationAddress: form.locationAddress || undefined,
        locationLat: parsedCoords ? parsedCoords.lat : null,
        locationLng: parsedCoords ? parsedCoords.lng : null,
        objective: form.objective || undefined,
        description: form.description || undefined,
        scope: form.scope || undefined,
        notes: form.notes || undefined,
        estimatedStartDate: form.estimatedStartDate || undefined,
        estimatedEndDate: form.estimatedEndDate || undefined,
      });
      setEditing(false);
      qc.invalidateQueries({ queryKey: ["project", project.id] });
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="card lg:col-span-2">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase text-slate-500">Datos generales</h3>
          {canEdit && !editing && (
            <button className="text-xs font-medium text-brand-600 hover:underline" onClick={startEdit}>
              Editar
            </button>
          )}
        </div>

        {editing ? (
          <div className="space-y-3">
            <Field label="Nombre del proyecto">
              <input className="input" value={form.name} onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))} />
            </Field>
            <Field label="Ubicación (dirección escrita)">
              <input className="input" value={form.locationAddress} onChange={(e) => setForm((s) => ({ ...s, locationAddress: e.target.value }))} />
            </Field>
            <Field label="Coordenadas del sitio (para navegación)">
              <input
                className="input"
                placeholder="Pega 'lat, lng' o un enlace largo de Google Maps"
                value={coordsInput}
                onChange={(e) => setCoordsInput(e.target.value)}
              />
              <p className="mt-1 text-xs text-slate-400">
                En Google Maps: mantén presionado el punto exacto en el mapa y toca las coordenadas que aparecen para copiarlas, luego pégalas aquí.
              </p>
              {coordsInvalid && <p className="mt-1 text-xs text-red-600">No se reconoce ese formato. Prueba con "14.6349, -90.5069".</p>}
              {parsedCoords && (
                <div className="mt-2">
                  <DirectionsButtons lat={parsedCoords.lat} lng={parsedCoords.lng} />
                </div>
              )}
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Fecha inicio estimada">
                <input type="date" className="input" value={form.estimatedStartDate} onChange={(e) => setForm((s) => ({ ...s, estimatedStartDate: e.target.value }))} />
              </Field>
              <Field label="Fecha fin estimada">
                <input type="date" className="input" value={form.estimatedEndDate} onChange={(e) => setForm((s) => ({ ...s, estimatedEndDate: e.target.value }))} />
              </Field>
            </div>
            <Field label="Objetivo">
              <textarea className="input" rows={2} value={form.objective} onChange={(e) => setForm((s) => ({ ...s, objective: e.target.value }))} />
            </Field>
            <Field label="Alcance / descripción">
              <textarea className="input" rows={2} value={form.scope} onChange={(e) => setForm((s) => ({ ...s, scope: e.target.value }))} />
            </Field>
            <Field label="Notas internas">
              <textarea className="input" rows={2} value={form.notes} onChange={(e) => setForm((s) => ({ ...s, notes: e.target.value }))} />
            </Field>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex gap-2">
              <button className="btn-primary" onClick={save}>
                Guardar cambios
              </button>
              <button className="btn-secondary" onClick={() => setEditing(false)}>
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-y-2 text-sm">
              <dt className="text-slate-500">Cliente</dt>
              <dd>{project.client.name}</dd>
              <dt className="text-slate-500">Razón social</dt>
              <dd>{project.client.legalName ?? "—"}</dd>
              <dt className="text-slate-500">NIT</dt>
              <dd>{project.client.taxId ?? "—"}</dd>
              <dt className="text-slate-500">Dirección del cliente</dt>
              <dd>{project.client.address ?? "—"}</dd>
              <dt className="text-slate-500">Contacto principal</dt>
              <dd>{project.primaryContact ? `${project.primaryContact.name} (${project.primaryContact.phone ?? project.primaryContact.email ?? "—"})` : "—"}</dd>
              <dt className="text-slate-500">Tipo de proyecto</dt>
              <dd>{project.projectType.name}</dd>
              <dt className="text-slate-500">Ubicación del sitio</dt>
              <dd>{project.locationAddress ?? "—"}</dd>
              <dt className="text-slate-500">Fecha inicio estimada</dt>
              <dd>{formatDateOnly(project.estimatedStartDate)}</dd>
              <dt className="text-slate-500">Fecha fin estimada</dt>
              <dd>{formatDateOnly(project.estimatedEndDate)}</dd>
              <dt className="text-slate-500">Inicio real</dt>
              <dd>{formatDate(project.actualStartDate)}</dd>
            </dl>

            <div className="mt-4">
              <h4 className="mb-1 text-sm font-semibold text-slate-500">Cómo llegar</h4>
              {project.locationLat != null && project.locationLng != null ? (
                <DirectionsButtons lat={project.locationLat} lng={project.locationLng} className="max-w-xs" />
              ) : (
                <p className="text-xs text-slate-400">
                  {canEdit ? "Aún no hay coordenadas guardadas. Toca \"Editar\" para agregarlas." : "Aún no hay coordenadas guardadas para este sitio."}
                </p>
              )}
            </div>

            {project.objective && (
              <div className="mt-4">
                <h4 className="mb-1 text-sm font-semibold text-slate-500">Objetivo</h4>
                <p className="text-sm text-slate-700">{project.objective}</p>
              </div>
            )}
            {project.scope && (
              <div className="mt-3">
                <h4 className="mb-1 text-sm font-semibold text-slate-500">Alcance</h4>
                <p className="text-sm text-slate-700">{project.scope}</p>
              </div>
            )}
            {project.notes && (
              <div className="mt-3">
                <h4 className="mb-1 text-sm font-semibold text-slate-500">Notas internas</h4>
                <p className="text-sm text-slate-700">{project.notes}</p>
              </div>
            )}
          </>
        )}
      </div>
      <div className="space-y-4">
        <div className="card">
          <h3 className="mb-2 text-sm font-semibold uppercase text-slate-500">Estado</h3>
          <div className="mb-3 flex items-center gap-2">
            <StatusBadge status={project.status} />
            <SemaphoreBadge color={project.semaphore?.color} />
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full bg-brand-600" style={{ width: `${Number(project.accumulatedProgressPercent)}%` }} />
          </div>
          <div className="mt-1 text-xs text-slate-500">{Number(project.accumulatedProgressPercent)}% acumulado</div>
          {project.semaphore?.reasons && project.semaphore.reasons.length > 0 && (
            <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-slate-500">
              {project.semaphore.reasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <h3 className="mb-2 text-sm font-semibold uppercase text-slate-500">Equipo asignado</h3>
          <ul className="space-y-1 text-sm">
            {project.assignments.map((a) => (
              <li key={a.id} className="flex items-center justify-between">
                <span>{a.user.name}</span>
                <span className="text-xs text-slate-400">{a.role === "RESPONSIBLE" ? "Responsable" : "Apoyo"}</span>
              </li>
            ))}
            {project.assignments.length === 0 && <li className="text-slate-400">Sin técnicos asignados.</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}

function toFormState(project: Project) {
  return {
    name: project.name,
    locationAddress: project.locationAddress ?? "",
    objective: project.objective ?? "",
    scope: project.scope ?? "",
    description: project.description ?? "",
    notes: project.notes ?? "",
    estimatedStartDate: project.estimatedStartDate ? project.estimatedStartDate.slice(0, 10) : "",
    estimatedEndDate: project.estimatedEndDate ? project.estimatedEndDate.slice(0, 10) : "",
  };
}

function formatCoords(lat?: number | null, lng?: number | null): string {
  if (lat == null || lng == null) return "";
  return `${lat}, ${lng}`;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-500">{label}</span>
      {children}
    </label>
  );
}

function formatDate(d?: string | null) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("es-GT");
}
