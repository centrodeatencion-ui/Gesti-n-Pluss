import { useEffect, useMemo, useState } from "react";
import {
  WORK_REPORT_TEMPLATES,
  findTemplate,
  searchTemplates,
  templateOptions,
  type PhotoShotCategory,
  type TemplateOptions,
  type WorkReportTemplate,
} from "../pages/projects/tabs/workReportTemplates";

export interface TemplateChoice {
  key: string | null;
  options: TemplateOptions;
}

const SHOT_LABEL: Record<PhotoShotCategory, string> = { ANTES: "Antes", DURANTE: "Durante", DESPUES: "Después" };

/**
 * Selector de plantilla con búsqueda (sin acentos, por nombre, categoría y palabras clave) y
 * previsualización de lo que trae: para qué sirve, opciones, fases, fotos que pide, detalle técnico,
 * trabajos, esquema y referencia técnica.
 */
export function TemplatePicker({ value, onChange }: { value: TemplateChoice; onChange: (v: TemplateChoice) => void }) {
  const [query, setQuery] = useState("");
  const [previewKey, setPreviewKey] = useState<string | null>(value.key ?? WORK_REPORT_TEMPLATES[0].key);
  const results = useMemo(() => searchTemplates(query), [query]);

  // Al buscar, la previsualización sigue al primer resultado si la actual quedó fuera.
  useEffect(() => {
    if (results.length && !results.some((t) => t.key === previewKey)) setPreviewKey(results[0].key);
  }, [results, previewKey]);

  const preview = findTemplate(previewKey);
  const categories = [...new Set(results.map((t) => t.category))];

  function choose(t: WorkReportTemplate) {
    onChange({ key: t.key, options: templateOptions(t, value.key === t.key ? value.options : null) });
    setPreviewKey(t.key);
  }

  return (
    <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="space-y-2">
        <input
          className="input"
          placeholder="Buscar plantilla: starlink, cámaras, fibra, barrera, wifi…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          // Dentro de un formulario, Enter no debe enviarlo.
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          aria-label="Buscar plantilla"
        />
        <div className="max-h-[420px] space-y-3 overflow-y-auto rounded-lg border p-2">
          {categories.map((cat) => (
            <div key={cat}>
              <div className="px-1 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{cat}</div>
              <div className="space-y-1">
                {results
                  .filter((t) => t.category === cat)
                  .map((t) => {
                    const selected = value.key === t.key;
                    return (
                      <button
                        type="button"
                        key={t.key}
                        onMouseEnter={() => setPreviewKey(t.key)}
                        onFocus={() => setPreviewKey(t.key)}
                        onClick={() => choose(t)}
                        className={`block w-full rounded-lg border px-2.5 py-2 text-left text-sm ${
                          selected ? "border-brand-600 bg-brand-50" : previewKey === t.key ? "border-slate-300 bg-slate-50" : "border-transparent hover:bg-slate-50"
                        }`}
                      >
                        <div className="font-medium text-slate-800">
                          {selected && <span className="mr-1 text-brand-700">✓</span>}
                          {t.label}
                        </div>
                        <div className="line-clamp-2 text-xs text-slate-500">{t.summary}</div>
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
          {results.length === 0 && <p className="p-2 text-sm text-slate-400">Ninguna plantilla coincide con “{query}”.</p>}
        </div>
      </div>

      {preview ? <TemplatePreview template={preview} value={value} onChoose={choose} onOptions={(options) => onChange({ key: preview.key, options })} /> : <div />}
    </div>
  );
}

function TemplatePreview({
  template,
  value,
  onChoose,
  onOptions,
}: {
  template: WorkReportTemplate;
  value: TemplateChoice;
  onChoose: (t: WorkReportTemplate) => void;
  onOptions: (o: TemplateOptions) => void;
}) {
  const selected = value.key === template.key;
  const opts = selected ? value.options : templateOptions(template);
  const r = template.build(opts);
  const [showRef, setShowRef] = useState(false);
  const shotsBy = (c: PhotoShotCategory) => r.photos.filter((p) => p.category === c);

  return (
    <div className="max-h-[470px] space-y-3 overflow-y-auto rounded-lg border bg-white p-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-brand-700">{template.category}</div>
          <div className="text-base font-semibold text-slate-800">{template.label}</div>
        </div>
        {selected ? (
          <span className="rounded-full bg-brand-100 px-2.5 py-1 text-xs font-medium text-brand-700">Seleccionada</span>
        ) : (
          <button type="button" className="btn-primary px-3 py-1 text-xs" onClick={() => onChoose(template)}>
            Usar esta plantilla
          </button>
        )}
      </div>
      <p className="text-slate-600">{template.summary}</p>

      {!!template.options?.length && (
        <div className="space-y-1.5 rounded-lg border border-brand-200 bg-brand-50 p-2">
          {template.options.map((o) => (
            <label key={o.key} className="flex cursor-pointer items-start gap-2">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={!!opts[o.key]}
                onChange={(e) => {
                  if (!selected) onChoose(template);
                  onOptions({ ...opts, [o.key]: e.target.checked });
                }}
              />
              <span>
                <span className="font-medium text-slate-800">{o.label}</span>
                <span className="block text-xs text-slate-500">{o.description}</span>
              </span>
            </label>
          ))}
        </div>
      )}

      {r.title && (
        <Block title="Título y servicio">
          <div className="text-slate-800">{r.title}</div>
          <div className="text-xs text-slate-500">{r.serviceName}</div>
        </Block>
      )}

      {!!r.phases.length && (
        <Block title="Fases sugeridas del proyecto">
          <div className="flex flex-wrap gap-1.5">
            {r.phases.map((p) => (
              <span key={p.name} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                {p.name} · {p.percent} %
              </span>
            ))}
          </div>
        </Block>
      )}

      {!!r.photos.length && (
        <Block title="Fotos que se piden a los técnicos">
          <div className="grid gap-2 sm:grid-cols-3">
            {(["ANTES", "DURANTE", "DESPUES"] as PhotoShotCategory[]).map((c) =>
              shotsBy(c).length ? (
                <div key={c}>
                  <div className="text-xs font-semibold text-slate-500">{SHOT_LABEL[c]}</div>
                  <ul className="list-disc pl-4 text-xs text-slate-700">
                    {shotsBy(c).map((s) => (
                      <li key={s.label}>{s.label}</li>
                    ))}
                  </ul>
                </div>
              ) : null
            )}
          </div>
        </Block>
      )}

      {!!r.worksDone && (
        <Block title="Trabajos realizados (lista de chequeo del técnico)">
          <ol className="list-decimal pl-5 text-xs text-slate-700">
            {r.worksDone.split("\n").map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ol>
        </Block>
      )}

      {!!r.technical.length && (
        <Block title="Detalle técnico de la instalación">
          <table className="w-full text-xs">
            <tbody>
              {r.technical.map((f) => (
                <tr key={f.label} className="border-b last:border-0">
                  <td className="py-0.5 pr-2 font-medium text-slate-600">{f.label}</td>
                  <td className="py-0.5 text-slate-800">{f.value || <span className="italic text-slate-400">{f.hint ?? "A llenar"}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Block>
      )}

      {!!r.architecture.length && (
        <Block title="Esquema de la solución">
          <ArchitecturePreview levels={r.architecture} />
        </Block>
      )}

      {!!r.referenceText && (
        <Block title="Referencia técnica y normativa">
          <div className="font-medium text-slate-800">{r.referenceTitle}</div>
          <div className={`whitespace-pre-wrap text-xs text-slate-600 ${showRef ? "" : "line-clamp-4"}`}>{r.referenceText}</div>
          <button type="button" className="text-xs font-medium text-brand-600 hover:underline" onClick={() => setShowRef((s) => !s)}>
            {showRef ? "Ver menos" : "Ver referencia completa"}
          </button>
        </Block>
      )}
    </div>
  );
}

export function ArchitecturePreview({ levels }: { levels: { title: string; detail: string }[][] }) {
  return (
    <div className="space-y-1">
      {levels.map((level, i) => (
        <div key={i}>
          {i > 0 && <div className="text-center text-xs leading-none text-brand-600">▼</div>}
          <div className="flex justify-center gap-1.5">
            {level.map((n) => (
              <div
                key={n.title}
                className={`min-w-0 flex-1 rounded-md border-t-4 border-t-brand-500 px-2 py-1 text-center ${level.length === 1 ? "max-w-[260px] bg-slate-800 text-white" : "max-w-[180px] border bg-slate-50"}`}
              >
                <div className="text-xs font-semibold">{n.title}</div>
                {n.detail && <div className={`text-[10px] ${level.length === 1 ? "text-slate-300" : "text-slate-500"}`}>{n.detail}</div>}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">{title}</div>
      {children}
    </div>
  );
}

/** El selector dentro de una ventana, con botón de aplicar. */
export function TemplatePickerModal({
  initial,
  title,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  initial: TemplateChoice;
  title: string;
  confirmLabel: string;
  onConfirm: (v: TemplateChoice) => void | Promise<void>;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState<TemplateChoice>(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="max-h-[95vh] w-full max-w-5xl overflow-y-auto rounded-xl bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-800">{title}</h3>
          <button className="text-slate-500" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>
        <TemplatePicker value={choice} onChange={setChoice} />
        <div className="mt-3 flex gap-2">
          <button
            className="btn-primary"
            disabled={!choice.key || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm(choice);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Aplicando…" : confirmLabel}
          </button>
          <button className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}
