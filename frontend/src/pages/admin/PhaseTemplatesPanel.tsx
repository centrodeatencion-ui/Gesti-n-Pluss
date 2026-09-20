import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PhasesApi } from "../../api/resources";

interface ItemDraft {
  name: string;
  order: number;
  defaultPercent: number;
}

export function PhaseTemplatesPanel() {
  const qc = useQueryClient();
  const { data: templates } = useQuery({ queryKey: ["phase-templates"], queryFn: PhasesApi.templates });
  const [name, setName] = useState("");
  const [items, setItems] = useState<ItemDraft[]>([{ name: "", order: 1, defaultPercent: 0 }]);

  function updateItem(idx: number, patch: Partial<ItemDraft>) {
    setItems((arr) => arr.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  }

  async function create() {
    if (!name || items.some((i) => !i.name)) return;
    await PhasesApi.createTemplate({ name, items });
    setName("");
    setItems([{ name: "", order: 1, defaultPercent: 0 }]);
    qc.invalidateQueries({ queryKey: ["phase-templates"] });
  }

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <h3 className="text-sm font-semibold uppercase text-slate-500">Nueva plantilla de fases</h3>
        <input className="input" placeholder="Nombre de la plantilla (ej. CCTV estándar)" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="space-y-2">
          {items.map((it, idx) => (
            <div key={idx} className="flex gap-2">
              <input className="input" placeholder={`Fase ${idx + 1}`} value={it.name} onChange={(e) => updateItem(idx, { name: e.target.value })} />
              <input type="number" className="input w-24" placeholder="%" value={it.defaultPercent} onChange={(e) => updateItem(idx, { defaultPercent: Number(e.target.value) })} />
            </div>
          ))}
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => setItems((arr) => [...arr, { name: "", order: arr.length + 1, defaultPercent: 0 }])}>
            + Agregar fase
          </button>
          <button className="btn-primary" onClick={create}>
            Guardar plantilla
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {templates?.map((t) => (
          <div key={t.id} className="card">
            <div className="font-medium text-slate-800">{t.name}</div>
            <ol className="mt-2 list-decimal pl-5 text-sm text-slate-600">
              {t.items.map((i) => (
                <li key={i.id}>
                  {i.name} — {Number(i.defaultPercent)}%
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </div>
  );
}
