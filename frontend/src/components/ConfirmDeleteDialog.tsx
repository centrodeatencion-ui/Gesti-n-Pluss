import { useState } from "react";
import { apiErrorMessage } from "../api/client";

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/**
 * Confirmación fuerte para eliminaciones definitivas: hay que escribir el nombre exacto
 * (sin importar mayúsculas ni tildes) para habilitar el botón. El servidor vuelve a validarlo.
 */
export function ConfirmDeleteDialog({
  kind,
  name,
  details,
  onConfirm,
  onClose,
}: {
  kind: string; // "proyecto" | "informe"
  name: string;
  details?: string;
  onConfirm: (typedName: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = norm(typed) === norm(name) && typed.trim() !== "";

  async function submit() {
    if (!matches || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm(typed);
    } catch (e) {
      setError(apiErrorMessage(e));
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => !busy && onClose()}>
      <div className="w-full max-w-md space-y-3 rounded-xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-bold text-red-700">Eliminar {kind} definitivamente</h2>
        <p className="text-sm text-slate-600">
          Esta acción <strong>no se puede deshacer</strong>.{details ? ` ${details}` : ""}
        </p>
        <p className="text-sm text-slate-700">
          Para confirmar, escriba el nombre del {kind}:
          <br />
          <span className="mt-1 inline-block select-all rounded bg-slate-100 px-2 py-1 font-mono text-sm text-slate-800">{name}</span>
        </p>
        <input
          className="input w-full"
          autoFocus
          value={typed}
          placeholder={name}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          onPaste={(e) => e.preventDefault()}
        />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" disabled={busy} onClick={onClose}>
            Cancelar
          </button>
          <button
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40"
            disabled={!matches || busy}
            onClick={submit}
          >
            {busy ? "Eliminando…" : `Eliminar ${kind}`}
          </button>
        </div>
      </div>
    </div>
  );
}
