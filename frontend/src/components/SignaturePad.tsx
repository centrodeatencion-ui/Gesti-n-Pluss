import { useEffect, useRef, useState } from "react";

/**
 * Firma de Plus Service: se dibuja (lápiz con color, grosor, deshacer y borrar; con lápiz táctil
 * respeta la presión) o se sube una imagen (PNG/JPG, p. ej. la firma escaneada). Siempre devuelve
 * un PNG (data URL) con fondo transparente, listo para estamparse en el documento.
 */
type Point = { x: number; y: number; p: number };
type Stroke = { color: string; width: number; points: Point[] };

const COLORS = [
  { value: "#0b2a6f", label: "Azul" },
  { value: "#111827", label: "Negro" },
];
const WIDTHS = [
  { value: 1.6, label: "Fino" },
  { value: 2.6, label: "Medio" },
  { value: 3.8, label: "Grueso" },
];
const MAX_W = 900;
const MAX_H = 320;

export function SignaturePad({ onSave, onCancel, saving }: { onSave: (dataUrl: string) => void; onCancel: () => void; saving?: boolean }) {
  const [mode, setMode] = useState<"draw" | "upload">("draw");
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
      <div className="flex gap-1 rounded-lg border bg-white p-1 text-sm">
        {(
          [
            ["draw", "✍️ Dibujar firma"],
            ["upload", "⤒ Subir imagen de firma"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setMode(k)}
            className={`flex-1 rounded-md px-3 py-1.5 font-medium ${mode === k ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === "draw" ? <DrawPad onSave={onSave} onCancel={onCancel} saving={saving} /> : <UploadPad onSave={onSave} onCancel={onCancel} saving={saving} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dibujar
// ---------------------------------------------------------------------------

function DrawPad({ onSave, onCancel, saving }: { onSave: (dataUrl: string) => void; onCancel: () => void; saving?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const current = useRef<Stroke | null>(null);
  const [color, setColor] = useState(COLORS[0].value);
  const [width, setWidth] = useState(WIDTHS[1].value);

  // Tamaño real del lienzo (nitidez en pantallas de alta densidad).
  useEffect(() => {
    const c = ref.current!;
    const fit = () => {
      const r = c.getBoundingClientRect();
      const d = window.devicePixelRatio || 1;
      c.width = r.width * d;
      c.height = r.height * d;
      c.getContext("2d")!.setTransform(d, 0, 0, d, 0, 0);
      redraw(strokes);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke) {
    ctx.strokeStyle = s.color;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const pts = s.points;
    if (pts.length === 1) {
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, s.width / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    // Curvas suaves entre puntos medios; el grosor sigue la presión del lápiz (si la hay).
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      ctx.lineWidth = s.width * (0.6 + 0.8 * ((a.p + b.p) / 2));
      ctx.beginPath();
      const prev = i > 1 ? { x: (pts[i - 2].x + a.x) / 2, y: (pts[i - 2].y + a.y) / 2 } : a;
      ctx.moveTo(prev.x, prev.y);
      ctx.quadraticCurveTo(a.x, a.y, m.x, m.y);
      ctx.stroke();
    }
  }

  function redraw(list: Stroke[]) {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.restore();
    for (const s of list) drawStroke(ctx, s);
  }

  const pos = (e: React.PointerEvent): Point => {
    const r = ref.current!.getBoundingClientRect();
    // El mouse reporta presión 0.5; el lápiz, la real.
    const p = e.pointerType === "pen" ? Math.max(0.15, e.pressure || 0.5) : 0.5;
    return { x: e.clientX - r.left, y: e.clientY - r.top, p };
  };

  const pointCount = strokes.reduce((n, s) => n + s.points.length, 0);

  function exportPng(): string {
    // Se recorta al área firmada para que la firma llene su recuadro en el PDF.
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    const { data, width: w, height: h } = ctx.getImageData(0, 0, c.width, c.height);
    let minX = w, minY = h, maxX = 0, maxY = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (data[(y * w + x) * 4 + 3] > 10) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
    if (maxX <= minX || maxY <= minY) return c.toDataURL("image/png");
    const pad = 8;
    const out = document.createElement("canvas");
    out.width = Math.min(w, maxX - minX + pad * 2);
    out.height = Math.min(h, maxY - minY + pad * 2);
    out.getContext("2d")!.drawImage(c, Math.max(0, minX - pad), Math.max(0, minY - pad), out.width, out.height, 0, 0, out.width, out.height);
    return out.toDataURL("image/png");
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
        <span className="font-medium">Lápiz:</span>
        {COLORS.map((c) => (
          <button
            key={c.value}
            type="button"
            title={c.label}
            onClick={() => setColor(c.value)}
            className={`flex items-center gap-1 rounded-md border px-2 py-1 ${color === c.value ? "border-brand-500 bg-white ring-1 ring-brand-400" : "bg-white"}`}
          >
            <span className="h-3.5 w-3.5 rounded-full" style={{ background: c.value }} /> {c.label}
          </button>
        ))}
        <span className="ml-2 font-medium">Grosor:</span>
        {WIDTHS.map((w) => (
          <button
            key={w.value}
            type="button"
            onClick={() => setWidth(w.value)}
            className={`flex items-center gap-1 rounded-md border px-2 py-1 ${width === w.value ? "border-brand-500 bg-white ring-1 ring-brand-400" : "bg-white"}`}
          >
            <span className="inline-block w-5 rounded-full bg-slate-700" style={{ height: w.value + 0.6 }} /> {w.label}
          </button>
        ))}
      </div>
      <div className="relative">
        <canvas
          ref={ref}
          className="block h-48 w-full touch-none rounded-lg border-2 border-dashed border-slate-400 bg-white"
          style={{ cursor: "crosshair" }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            current.current = { color, width, points: [pos(e)] };
            drawStroke(ref.current!.getContext("2d")!, current.current);
          }}
          onPointerMove={(e) => {
            if (!current.current) return;
            current.current.points.push(pos(e));
            const s = current.current;
            // Solo se pinta el último tramo (rápido); al soltar queda guardado el trazo completo.
            drawStroke(ref.current!.getContext("2d")!, { ...s, points: s.points.slice(-3) });
          }}
          onPointerUp={() => {
            // Se copia el trazo antes de soltarlo: el actualizador de estado corre después.
            const done = current.current;
            current.current = null;
            if (done) setStrokes((list) => [...list, done]);
          }}
          onPointerCancel={() => (current.current = null)}
        />
        <div className="pointer-events-none absolute bottom-6 left-6 right-6 border-b border-slate-300" />
        {pointCount === 0 && <span className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-slate-300">Firme aquí con el mouse, el dedo o el lápiz</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary" disabled={pointCount < 8 || saving} onClick={() => onSave(exportPng())}>
          {saving ? "Guardando…" : "Guardar firma"}
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={!strokes.length}
          onClick={() => {
            const next = strokes.slice(0, -1);
            setStrokes(next);
            redraw(next);
          }}
        >
          ↶ Deshacer trazo
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={!strokes.length}
          onClick={() => {
            setStrokes([]);
            redraw([]);
          }}
        >
          Borrar todo
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Subir imagen
// ---------------------------------------------------------------------------

function UploadPad({ onSave, onCancel, saving }: { onSave: (dataUrl: string) => void; onCancel: () => void; saving?: boolean }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [removeBg, setRemoveBg] = useState(true);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Escala, quita el fondo claro (papel) y recorta los márgenes vacíos.
  useEffect(() => {
    if (!img) return setPreview(null);
    const scale = Math.min(1, MAX_W / img.naturalWidth, MAX_H / img.naturalHeight);
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * scale));
    c.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const id = ctx.getImageData(0, 0, c.width, c.height);
    const d = id.data;
    let minX = c.width, minY = c.height, maxX = 0, maxY = 0;
    for (let i = 0; i < d.length; i += 4) {
      const light = (d[i] + d[i + 1] + d[i + 2]) / 3;
      if (removeBg) {
        // Blanco/gris claro → transparente, con borde suave para que no quede "recortado".
        if (light > 225) d[i + 3] = 0;
        else if (light > 180) d[i + 3] = Math.min(d[i + 3], Math.round(((225 - light) / 45) * 255));
      }
      if (d[i + 3] > 20) {
        const px = (i / 4) % c.width;
        const py = Math.floor(i / 4 / c.width);
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
      }
    }
    ctx.putImageData(id, 0, 0);
    if (maxX <= minX || maxY <= minY) {
      setError("La imagen parece vacía o muy clara. Pruebe sin quitar el fondo o con otra foto.");
      return setPreview(null);
    }
    setError(null);
    const pad = 6;
    const out = document.createElement("canvas");
    out.width = Math.min(c.width, maxX - minX + pad * 2);
    out.height = Math.min(c.height, maxY - minY + pad * 2);
    out.getContext("2d")!.drawImage(c, Math.max(0, minX - pad), Math.max(0, minY - pad), out.width, out.height, 0, 0, out.width, out.height);
    setPreview(out.toDataURL("image/png"));
  }, [img, removeBg]);

  function onFile(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) return setError("Suba una imagen PNG o JPG.");
    if (file.size > 8 * 1024 * 1024) return setError("La imagen es muy grande (máximo 8 MB).");
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      setImg(im);
      URL.revokeObjectURL(url);
    };
    im.onerror = () => setError("No se pudo leer la imagen.");
    im.src = url;
  }

  return (
    <div className="space-y-2">
      <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-400 bg-white p-4 text-center text-sm text-slate-500 hover:border-brand-400">
        <span className="text-2xl">🖊️</span>
        <span>
          <b className="text-brand-700">Elegir imagen de la firma</b> (PNG o JPG: foto o escaneo de la firma sobre papel blanco)
        </span>
        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      </label>
      {preview && (
        <div className="space-y-1">
          <div className="text-xs font-medium text-slate-500">Así se verá en el documento:</div>
          <div
            className="grid h-36 place-items-center rounded-lg border bg-white p-2"
            style={{ backgroundImage: "linear-gradient(45deg,#f1f5f9 25%,transparent 25%),linear-gradient(-45deg,#f1f5f9 25%,transparent 25%)", backgroundSize: "16px 16px" }}
          >
            <img src={preview} alt="Vista previa de la firma" className="max-h-32 max-w-full object-contain" />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={removeBg} onChange={(e) => setRemoveBg(e.target.checked)} /> Quitar el fondo blanco del papel
          </label>
        </div>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary" disabled={!preview || saving} onClick={() => preview && onSave(preview)}>
          {saving ? "Guardando…" : "Usar esta firma"}
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
