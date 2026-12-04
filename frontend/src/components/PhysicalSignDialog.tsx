import { useState } from "react";
import type { PhysicalSignInput } from "../api/resources";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Guatemala" });

/**
 * Registrar una firma física: el documento se imprimió, se firmó a mano y aquí se sube escaneado
 * (PDF) o en fotos de cada página. Queda como el documento firmado oficial.
 */
export default function PhysicalSignDialog({
  title,
  defaultName,
  defaultPosition,
  askConformity,
  busy,
  error,
  onClose,
  onSave,
}: {
  title: string;
  defaultName?: string | null;
  defaultPosition?: string | null;
  askConformity?: boolean;
  busy: boolean;
  error?: string | null;
  onClose: () => void;
  onSave: (input: PhysicalSignInput, files: File[]) => void;
}) {
  const [name, setName] = useState(defaultName ?? "");
  const [position, setPosition] = useState(defaultPosition ?? "");
  const [date, setDate] = useState(today());
  const [conformity, setConformity] = useState<"SI" | "NO">("SI");
  const [comments, setComments] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const ready = name.trim().length >= 3 && !!date && files.length > 0;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="max-h-[92vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-xl bg-white p-4 shadow-xl">
        <h3 className="text-base font-semibold text-slate-800">{title}</h3>
        <p className="text-xs text-slate-500">
          Suba el documento impreso y firmado a mano: escaneado en PDF o fotos de cada página (en orden). Quedará como el documento firmado y el proceso se marca como
          firmado. Si se había enviado un enlace de firma digital, deja de funcionar.
        </p>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Documento firmado (PDF o fotos) *</span>
          <input
            className="block w-full text-sm"
            type="file"
            multiple
            accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp"
            onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
          />
          {files.length > 0 && (
            <span className="mt-1 block text-xs text-slate-500">
              {files.length} archivo{files.length > 1 ? "s" : ""}: {files.map((f) => f.name).join(", ")}
            </span>
          )}
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Firmó (nombre) *</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Puesto</span>
            <input className="input" value={position} onChange={(e) => setPosition(e.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Fecha de firma *</span>
            <input className="input" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          {askConformity && (
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Conformidad marcada</span>
              <select className="input" value={conformity} onChange={(e) => setConformity(e.target.value as "SI" | "NO")}>
                <option value="SI">Sí, conforme</option>
                <option value="NO">No conforme</option>
              </select>
            </label>
          )}
        </div>
        {askConformity && (
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Comentarios del cliente (si escribió alguno)</span>
            <textarea className="input" rows={2} value={comments} onChange={(e) => setComments(e.target.value)} />
          </label>
        )}
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">No se guardó: {error}</p>}
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button
            className="btn-primary"
            disabled={busy || !ready}
            onClick={() =>
              onSave(
                { signedName: name.trim(), signedPosition: position.trim(), signedDate: date, ...(askConformity ? { conformity, comments: comments.trim() } : {}) },
                files
              )
            }
          >
            {busy ? "Subiendo…" : "Guardar como firmado"}
          </button>
        </div>
      </div>
    </div>
  );
}
