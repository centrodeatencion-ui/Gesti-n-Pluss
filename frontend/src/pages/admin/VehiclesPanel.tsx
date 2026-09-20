import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { VehiclesApi, UsersApi } from "../../api/resources";
import { apiErrorMessage } from "../../api/client";
import type { Vehicle } from "../../api/types";

const STATUS_LABEL: Record<string, string> = { ACTIVE: "Activo", MAINTENANCE: "Mantenimiento", INACTIVE: "Inactivo" };
const STATUS_CLASSES: Record<string, string> = {
  ACTIVE: "bg-green-100 text-green-700",
  MAINTENANCE: "bg-yellow-100 text-yellow-700",
  INACTIVE: "bg-slate-200 text-slate-600",
};

export function VehiclesPanel() {
  const qc = useQueryClient();
  const [showArchived, setShowArchived] = useState(false);
  const { data: vehicles } = useQuery({ queryKey: ["vehicles", showArchived], queryFn: () => VehiclesApi.list(showArchived) });
  const { data: summary } = useQuery({ queryKey: ["vehicles-summary"], queryFn: VehiclesApi.summary });
  const { data: technicians } = useQuery({ queryKey: ["technicians"], queryFn: () => UsersApi.list({ role: "TECHNICIAN", active: "true" }) });

  const [form, setForm] = useState({ plate: "", brand: "", status: "ACTIVE" });
  const [error, setError] = useState<string | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [selectedTech, setSelectedTech] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ plate: "", brand: "", notes: "" });

  function invalidate() {
    qc.invalidateQueries({ queryKey: ["vehicles"] });
    qc.invalidateQueries({ queryKey: ["vehicles-summary"] });
  }

  async function createVehicle() {
    setError(null);
    if (!form.plate || !form.brand) return;
    try {
      await VehiclesApi.create(form);
      setForm({ plate: "", brand: "", status: "ACTIVE" });
      invalidate();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  async function changeStatus(id: string, status: string) {
    await VehiclesApi.update(id, { status });
    invalidate();
  }

  function startEdit(v: Vehicle) {
    setEditingId(v.id);
    setEditForm({ plate: v.plate, brand: v.brand, notes: v.notes ?? "" });
  }

  async function saveEdit(id: string) {
    setError(null);
    try {
      await VehiclesApi.update(id, editForm);
      setEditingId(null);
      invalidate();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  async function archive(id: string) {
    if (!confirm("¿Archivar este vehículo? Dejará de aparecer en la lista activa. Se puede restaurar después.")) return;
    try {
      await VehiclesApi.archive(id);
      invalidate();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  async function unarchive(id: string) {
    await VehiclesApi.unarchive(id);
    invalidate();
  }

  async function assign(vehicleId: string) {
    if (!selectedTech) return;
    setError(null);
    try {
      await VehiclesApi.assign(vehicleId, selectedTech);
      setAssigningId(null);
      setSelectedTech("");
      invalidate();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  async function unassign(vehicleId: string, assignmentId: string) {
    await VehiclesApi.unassign(vehicleId, assignmentId);
    invalidate();
  }

  return (
    <div className="space-y-4">
      {summary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <SummaryTile label="Total" value={summary.total} />
          <SummaryTile label="Activos" value={summary.activeCount} accent="green" />
          <SummaryTile label="Asignados" value={summary.assigned} accent="blue" />
          <SummaryTile label="Disponibles" value={summary.available} accent={summary.available === 0 ? "red" : "slate"} />
          <SummaryTile label="Mantenimiento" value={summary.maintenance} accent="yellow" />
        </div>
      )}

      {summary?.needsRentalAlert && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          🚨 <b>No hay vehículos disponibles.</b> Todos los vehículos activos ya están asignados. Considere{" "}
          <b>alquilar un vehículo adicional</b> antes de asignar un nuevo proyecto o técnico que lo requiera.
        </div>
      )}

      <div className="card space-y-2">
        <h3 className="text-sm font-semibold uppercase text-slate-500">Nuevo vehículo</h3>
        <div className="grid gap-2 sm:grid-cols-3">
          <input className="input" placeholder="Placa (ej. P 697FGR)" value={form.plate} onChange={(e) => setForm((s) => ({ ...s, plate: e.target.value }))} />
          <input className="input" placeholder="Marca / modelo (ej. Toyota Yaris)" value={form.brand} onChange={(e) => setForm((s) => ({ ...s, brand: e.target.value }))} />
          <select className="input" value={form.status} onChange={(e) => setForm((s) => ({ ...s, status: e.target.value }))}>
            <option value="ACTIVE">Activo</option>
            <option value="MAINTENANCE">Mantenimiento</option>
            <option value="INACTIVE">Inactivo</option>
          </select>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary" onClick={createVehicle}>
          Agregar vehículo
        </button>
      </div>

      <label className="flex items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
        Mostrar vehículos archivados
      </label>

      <div className="space-y-2">
        {vehicles?.map((v) => {
          const current = v.assignments[0];
          const isArchived = !!v.deletedAt;
          return (
            <div key={v.id} className={`card ${isArchived ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800">
                    {v.plate} {isArchived && <span className="ml-1 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] text-slate-600">Archivado</span>}
                  </div>
                  <div className="text-xs text-slate-400">{v.brand}</div>
                </div>
                <div className="flex items-center gap-2">
                  {!isArchived && (
                    <select
                      className={`rounded-full border-none px-2.5 py-1 text-xs font-medium ${STATUS_CLASSES[v.status]}`}
                      value={v.status}
                      onChange={(e) => changeStatus(v.id, e.target.value)}
                    >
                      {Object.entries(STATUS_LABEL).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  )}
                  {!isArchived && (
                    <button className="text-xs font-medium text-slate-600 hover:underline" onClick={() => startEdit(v)}>
                      Editar
                    </button>
                  )}
                  {isArchived ? (
                    <button className="text-xs font-medium text-brand-600 hover:underline" onClick={() => unarchive(v.id)}>
                      Restaurar
                    </button>
                  ) : (
                    <button className="text-xs font-medium text-red-600 hover:underline" onClick={() => archive(v.id)}>
                      Archivar
                    </button>
                  )}
                </div>
              </div>

              {editingId === v.id && (
                <div className="mt-2 space-y-2 border-t pt-2">
                  <div className="grid gap-2 sm:grid-cols-3">
                    <input className="input" placeholder="Placa" value={editForm.plate} onChange={(e) => setEditForm((s) => ({ ...s, plate: e.target.value }))} />
                    <input className="input" placeholder="Marca / modelo" value={editForm.brand} onChange={(e) => setEditForm((s) => ({ ...s, brand: e.target.value }))} />
                    <input className="input" placeholder="Notas" value={editForm.notes} onChange={(e) => setEditForm((s) => ({ ...s, notes: e.target.value }))} />
                  </div>
                  <div className="flex gap-2">
                    <button className="btn-primary" onClick={() => saveEdit(v.id)}>
                      Guardar
                    </button>
                    <button className="btn-secondary" onClick={() => setEditingId(null)}>
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              {!isArchived && (
                <div className="mt-2 text-sm">
                  {current ? (
                    <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                      <span>
                        Asignado a <b>{current.user.name}</b>
                      </span>
                      <button className="text-xs text-red-600 hover:underline" onClick={() => unassign(v.id, current.id)}>
                        Desasignar
                      </button>
                    </div>
                  ) : v.status === "ACTIVE" ? (
                    assigningId === v.id ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <select className="input w-auto" value={selectedTech} onChange={(e) => setSelectedTech(e.target.value)}>
                          <option value="">Seleccione técnico…</option>
                          {technicians?.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                        <button className="btn-primary" onClick={() => assign(v.id)}>
                          Asignar
                        </button>
                        <button className="btn-secondary" onClick={() => setAssigningId(null)}>
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button className="text-xs font-medium text-brand-600 hover:underline" onClick={() => setAssigningId(v.id)}>
                        + Asignar a técnico
                      </button>
                    )
                  ) : (
                    <span className="text-xs text-slate-400">No disponible para asignar ({STATUS_LABEL[v.status].toLowerCase()}).</span>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {vehicles?.length === 0 && <p className="text-slate-400">No hay vehículos para mostrar.</p>}
      </div>
    </div>
  );
}

function SummaryTile({ label, value, accent }: { label: string; value: number; accent?: "green" | "blue" | "red" | "yellow" | "slate" }) {
  const classes: Record<string, string> = {
    green: "border-green-200 bg-green-50 text-green-700",
    blue: "border-blue-200 bg-blue-50 text-blue-700",
    red: "border-red-200 bg-red-50 text-red-700",
    yellow: "border-yellow-200 bg-yellow-50 text-yellow-700",
    slate: "border-slate-200 bg-slate-50 text-slate-700",
  };
  return (
    <div className={`rounded-xl border p-3 text-center ${classes[accent ?? "slate"]}`}>
      <div className="text-xl font-bold">{value}</div>
      <div className="text-[11px] uppercase tracking-wide opacity-80">{label}</div>
    </div>
  );
}
