import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DocumentsApi } from "../../../api/resources";
import { useAuth } from "../../../auth/AuthContext";

const DOC_TYPES = [
  { value: "PLANO", label: "Plano" },
  { value: "COTIZACION", label: "Cotización" },
  { value: "ORDEN_COMPRA", label: "Orden de compra" },
  { value: "CONTRATO", label: "Contrato" },
  { value: "ESPECIFICACION", label: "Especificación" },
  { value: "MANUAL", label: "Manual" },
  { value: "ACTA", label: "Acta" },
  { value: "OTRO", label: "Otro" },
];

export function DocumentsTab({ projectId, onlyPlanos }: { projectId: string; onlyPlanos?: boolean }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const canManage = user?.role === "ADMIN" || user?.role === "MANAGER";
  const { data: documents } = useQuery({ queryKey: ["documents", projectId], queryFn: () => DocumentsApi.list(projectId) });
  const [form, setForm] = useState({ type: onlyPlanos ? "PLANO" : "OTRO", name: "", description: "" });
  const [file, setFile] = useState<File | null>(null);

  const visible = documents?.filter((d) => (onlyPlanos ? d.type === "PLANO" : d.type !== "PLANO"));

  async function upload() {
    if (!file || !form.name) return;
    await DocumentsApi.create(projectId, form.type, form.name, form.description, file);
    setForm({ type: onlyPlanos ? "PLANO" : "OTRO", name: "", description: "" });
    setFile(null);
    qc.invalidateQueries({ queryKey: ["documents", projectId] });
  }

  async function uploadVersion(documentId: string, newFile: File) {
    await DocumentsApi.addVersion(projectId, documentId, newFile);
    qc.invalidateQueries({ queryKey: ["documents", projectId] });
  }

  async function markApproved(versionId: string) {
    await DocumentsApi.updateVersionStatus(projectId, versionId, "APROBADO");
    qc.invalidateQueries({ queryKey: ["documents", projectId] });
  }

  return (
    <div className="space-y-4">
      {canManage && (
        <div className="card space-y-2">
          <h3 className="text-sm font-semibold uppercase text-slate-500">{onlyPlanos ? "Subir plano" : "Subir documento"}</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {!onlyPlanos && (
              <select className="input" value={form.type} onChange={(e) => setForm((s) => ({ ...s, type: e.target.value }))}>
                {DOC_TYPES.filter((t) => t.value !== "PLANO").map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            )}
            <input className="input" placeholder="Nombre" value={form.name} onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))} />
            <input className="input sm:col-span-2" placeholder="Descripción (opcional)" value={form.description} onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))} />
            <input type="file" className="input sm:col-span-2" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </div>
          <button className="btn-primary" onClick={upload}>
            Subir
          </button>
        </div>
      )}

      <div className="space-y-2">
        {visible?.map((d) => (
          <div key={d.id} className="card">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium text-slate-800">{d.name}</div>
                <div className="text-xs text-slate-400">
                  Subido por {d.uploadedBy.name} · versión actual v{d.currentVersion?.version}{" "}
                  {d.currentVersion && <VersionBadge status={d.currentVersion.status} />}
                </div>
              </div>
              <div className="flex gap-2">
                {d.currentVersion && (
                  <a className="btn-secondary" href={DocumentsApi.downloadUrl(projectId, d.currentVersion.id)} target="_blank" rel="noreferrer">
                    Descargar
                  </a>
                )}
              </div>
            </div>
            {canManage && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <label className="btn-secondary cursor-pointer">
                  Subir nueva versión
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadVersion(d.id, f);
                    }}
                  />
                </label>
                {d.currentVersion && d.currentVersion.status !== "APROBADO" && (
                  <button className="btn-secondary" onClick={() => markApproved(d.currentVersion!.id)}>
                    Marcar como aprobado
                  </button>
                )}
              </div>
            )}
            {d.versions.length > 1 && (
              <details className="mt-2 text-xs text-slate-500">
                <summary className="cursor-pointer">Ver historial de versiones ({d.versions.length})</summary>
                <ul className="mt-1 space-y-1">
                  {d.versions.map((v) => (
                    <li key={v.id} className="flex items-center justify-between">
                      <span>
                        v{v.version} — {new Date(v.createdAt).toLocaleDateString("es-GT")}
                      </span>
                      <a className="text-brand-600 underline" href={DocumentsApi.downloadUrl(projectId, v.id)} target="_blank" rel="noreferrer">
                        Descargar
                      </a>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        ))}
        {visible?.length === 0 && <p className="text-slate-400">No hay {onlyPlanos ? "planos" : "documentos"} cargados.</p>}
      </div>
    </div>
  );
}

function VersionBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    BORRADOR: "bg-slate-100 text-slate-600",
    EN_REVISION: "bg-yellow-100 text-yellow-700",
    APROBADO: "bg-green-100 text-green-700",
    OBSOLETO: "bg-red-100 text-red-700",
  };
  const labels: Record<string, string> = { BORRADOR: "Borrador", EN_REVISION: "En revisión", APROBADO: "Aprobado", OBSOLETO: "Obsoleto" };
  return <span className={`ml-1 rounded-full px-2 py-0.5 ${map[status]}`}>{labels[status]}</span>;
}
