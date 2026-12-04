import { Router, Request, Response } from "express";
import { randomBytes } from "node:crypto";
import { ZodError } from "zod";
import { env } from "../../config/env";
import { logger } from "../../lib/logger";
import { HttpError } from "../../utils/httpError";
import { esc } from "../pdf/pdf.templates";
import { recordAudit } from "../audit/audit.service";
import { PLUS_LOGO } from "./deliveryActs.template";
import * as service from "./deliveryActs.service";
import * as annex from "./annex.service";

/**
 * Página pública de firma del acta: /firma/<token>. No usa la sesión de Cloudflare Access (el
 * cliente no tiene cuenta); el acceso lo da el enlace personal que se envía por correo. En Cloudflare
 * Access esta ruta debe tener una política "Bypass" (ver docs/PUBLICAR_REPORTES.md).
 *
 * Es HTML generado en el servidor con su propio script (con nonce), sin depender del frontend.
 */
const router = Router();

// Límite simple por IP para los intentos de firma (evita abusos del endpoint público).
const attempts = new Map<string, { n: number; until: number }>();
function tooMany(ip: string): boolean {
  const now = Date.now();
  const a = attempts.get(ip);
  if (!a || a.until < now) {
    attempts.set(ip, { n: 1, until: now + 10 * 60_000 });
    return false;
  }
  a.n += 1;
  return a.n > 15;
}

const clientIp = (req: Request) => (req.header("cf-connecting-ip") || req.ip || "").slice(0, 64);

function securityHeaders(res: Response, nonce: string) {
  res.setHeader(
    "Content-Security-Policy",
    `default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`
  );
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
}

const STYLE = `
  * { box-sizing: border-box; }
  body { margin: 0; background: #f1f5f9; font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; }
  .wrap { max-width: 760px; margin: 0 auto; padding: 16px; }
  .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px; margin-bottom: 14px; }
  header { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
  header img { height: 44px; }
  header .t { font-size: 13px; color: #64748b; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .06em; color: #0284c7; margin: 0 0 10px; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  td, th { text-align: left; padding: 6px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
  th { background: #e0f2fe; font-size: 12px; }
  td.k { width: 38%; color: #475569; font-weight: 600; }
  .sn { font-family: Consolas, monospace; }
  .btn { display: inline-block; background: #588226; color: #fff; border: 0; border-radius: 8px; padding: 12px 18px; font-size: 15px; font-weight: 600; cursor: pointer; text-decoration: none; }
  .btn.sec { background: #fff; color: #0369a1; border: 1px solid #7dd3fc; }
  .btn:disabled { opacity: .6; cursor: default; }
  label { display: block; font-size: 13px; font-weight: 600; color: #334155; margin: 10px 0 4px; }
  input[type=text], textarea { width: 100%; padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 15px; font-family: inherit; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; }
  @media (max-width: 560px) { .grid { grid-template-columns: 1fr; } }
  .radio { display: flex; gap: 10px; margin-top: 4px; }
  .radio label { flex: 1; margin: 0; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; font-weight: 600; cursor: pointer; display: flex; gap: 8px; align-items: center; }
  .pad { border: 2px dashed #94a3b8; border-radius: 10px; background: #fff; touch-action: none; width: 100%; height: 190px; display: block; }
  .row { display: flex; justify-content: space-between; align-items: center; margin-top: 6px; font-size: 12px; color: #64748b; }
  .link { color: #0369a1; background: none; border: 0; cursor: pointer; font-size: 13px; text-decoration: underline; padding: 0; }
  .note { font-size: 12px; color: #64748b; line-height: 1.5; }
  .err { background: #fef2f2; color: #b91c1c; border-radius: 8px; padding: 10px; font-size: 14px; display: none; margin-top: 10px; }
  .ok { background: #f0fdf4; border: 1px solid #86efac; color: #166534; border-radius: 10px; padding: 14px; }
  .check { display: flex; gap: 8px; align-items: flex-start; font-weight: 400; }
`;

function page(title: string, body: string, nonce: string, script = ""): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${esc(title)} · ${esc(env.company.brand)}</title><style>${STYLE}</style></head><body><div class="wrap">
<header>${PLUS_LOGO ? `<img src="${PLUS_LOGO}" alt="${esc(env.company.brand)}"/>` : ""}<div><div style="font-weight:700">${esc(env.company.brand)}</div><div class="t">${esc(env.company.legalName)}</div></div></header>
${body}
<p class="note" style="text-align:center">${esc(env.company.website.replace(/^https?:\/\//, ""))} · WhatsApp ${esc(env.company.whatsapp)} · ${esc(env.company.email)}</p>
</div>${script ? `<script nonce="${nonce}">${script}</script>` : ""}</body></html>`;
}

function messagePage(res: Response, title: string, text: string, status = 200) {
  const nonce = randomBytes(16).toString("base64");
  securityHeaders(res, nonce);
  res.status(status).type("html").send(page(title, `<div class="card"><h1>${esc(title)}</h1><p>${text}</p></div>`, nonce));
}

const SIGN_SCRIPT = `
(function(){
  var c = document.getElementById('pad'), ctx = c.getContext('2d'), drawing = false, strokes = 0, last = null;
  function fit(){ var r = c.getBoundingClientRect(), d = window.devicePixelRatio || 1; var img = strokes ? c.toDataURL() : null;
    c.width = r.width * d; c.height = r.height * d; ctx.setTransform(d,0,0,d,0,0); ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0b2a6f';
    if (img) { var im = new Image(); im.onload = function(){ ctx.drawImage(im, 0, 0, r.width, r.height); }; im.src = img; } }
  fit(); window.addEventListener('resize', fit);
  function pos(e){ var r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  c.addEventListener('pointerdown', function(e){ drawing = true; last = pos(e); c.setPointerCapture(e.pointerId); e.preventDefault(); });
  c.addEventListener('pointermove', function(e){ if (!drawing) return; var p = pos(e); ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; strokes++; e.preventDefault(); });
  function up(){ drawing = false; } c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  document.getElementById('clear').addEventListener('click', function(){ ctx.clearRect(0, 0, c.width, c.height); strokes = 0; });
  var form = document.getElementById('f'), err = document.getElementById('err'), btn = document.getElementById('go');
  function fail(m){ err.textContent = m; err.style.display = 'block'; btn.disabled = false; btn.textContent = 'Firmar documento'; }
  form.addEventListener('submit', function(e){
    e.preventDefault(); err.style.display = 'none';
    var hasConf = !!form.querySelector('input[name=conformity]');
    var conf = form.querySelector('input[name=conformity]:checked');
    if (hasConf && !conf) return fail('Indique si está conforme con el servicio.');
    if (strokes < 8) return fail('Dibuje su firma en el recuadro.');
    function v(id){ var el = document.getElementById(id); return el ? el.value : ''; }
    if (v('name').trim().length < 3) return fail('Escriba su nombre completo.');
    if (!document.getElementById('accept').checked) return fail('Confirme que revisó el documento.');
    btn.disabled = true; btn.textContent = 'Firmando…';
    var body = hasConf
      ? { name: v('name'), position: v('position'), conformity: conf.value, comments: v('comments'),
          itName: v('itName'), itPosition: v('itPosition'), accept: true, signature: c.toDataURL('image/png') }
      : { name: v('name'), position: v('position'), accept: true, signature: c.toDataURL('image/png') };
    fetch(location.pathname, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function(r){ return r.json().then(function(j){ return { ok: r.ok, j: j }; }); })
      .then(function(x){ if (x.ok) { location.reload(); } else { fail(x.j.error || 'No se pudo firmar. Intente de nuevo.'); } })
      .catch(function(){ fail('Sin conexión. Intente de nuevo.'); });
  });
})();`;

// ---------------------------------------------------------------------------
// Anexo I: /firma/anexo/<token> (lo firma el representante legal del cliente)
// ---------------------------------------------------------------------------

const fmtDate = (d: Date | null) => (d ? d.toLocaleString("es-GT", { dateStyle: "long", timeStyle: "short", timeZone: "America/Guatemala" }) : "");

router.get("/anexo/:token", async (req: Request, res: Response) => {
  try {
    const a = await annex.findAnnexByToken(req.params.token);
    if (!a) return messagePage(res, "Enlace no válido", "Este enlace de firma no existe o fue reemplazado por un envío más reciente. Revise el último correo recibido o contacte a Plus Service.", 404);
    const s = await annex.annexPublicSummary(a);
    const pdfLink = `${req.params.token}/pdf`;
    if (a.status === "SIGNED") {
      const nonce = randomBytes(16).toString("base64");
      securityHeaders(res, nonce);
      return res.type("html").send(
        page(
          "Anexo I firmado",
          `<div class="card"><div class="ok"><b>✔ Documento firmado.</b><br/>El Anexo I ${esc(s.number)} fue firmado por ${esc(s.signedName ?? "")} (${esc(fmtDate(s.signedAt))}).<br/>
          Se envió una copia del documento firmado a su correo.</div>
          <p style="margin-top:14px"><a class="btn" href="${pdfLink}">Descargar documento firmado (PDF)</a></p></div>`,
          nonce
        )
      );
    }
    if (annex.isAnnexExpired(a)) return messagePage(res, "Enlace vencido", "El enlace de firma venció. Solicite a Plus Service un nuevo envío del Anexo I.", 410);
    await annex.markAnnexViewed(a);
    const d = s.data;
    const kv = (rows: [string, string | null | undefined][]) =>
      `<table>${rows
        .filter(([, v]) => v)
        .map(([k, v]) => `<tr><td class="k">${esc(k)}</td><td>${esc(v!).replace(/\n/g, "<br/>")}</td></tr>`)
        .join("")}</table>`;
    const lines = (head: [string, string, string], rows: { a?: string; b?: string; c?: string }[]) =>
      `<table><tr><th>${head[0]}</th><th>${head[1]}</th><th>${head[2]}</th></tr>${rows
        .filter((r) => r.a || r.b || r.c)
        .map((r) => `<tr><td>${esc(r.a ?? "")}</td><td>${esc(r.b ?? "")}</td><td>${esc(r.c ?? "")}</td></tr>`)
        .join("")}</table>`;
    const nonce = randomBytes(16).toString("base64");
    securityHeaders(res, nonce);
    res.type("html").send(
      page(
        `Anexo I ${s.number}`,
        `<div class="card">
          <h1>Anexo I ${esc(s.number)}</h1>
          <p class="note">${esc(s.clientName)} · ${esc(d.serviceName ?? s.projectName)} · ${esc(d.place || "Guatemala")} ${esc(s.longDate)}</p>
          <h2 style="margin-top:12px">Información del enlace</h2>
          ${kv([
            ["Nombre de servicio", d.serviceName],
            ["ID de servicio", d.serviceId],
            ["No. de presupuesto autorizado", d.quoteNumber],
            ["Cliente", d.client],
            ["Contacto técnico", d.contactTech],
            ["Teléfono", d.phone],
            ["Email", d.email],
            ["Dirección", d.address],
            ["Producto", d.product],
            ["Dirección de instalación", d.installAddress],
            ["Detalle de instalación", d.installDetail],
          ])}
          <h2 style="margin-top:16px">Servicio</h2>
          ${lines(["Cantidad", "Descripción del servicio", "Tarifa mensual"], (d.services ?? []).map((x) => ({ a: x.quantity, b: x.description, c: x.monthlyFee })))}
          ${kv([["Duración del servicio", d.duration]])}
          <h2 style="margin-top:16px">Información de facturación</h2>
          ${kv([
            ["Nombre cliente", d.billing?.name],
            ["NIT", d.billing?.nit],
            ["Dirección de facturación", d.billing?.address],
            ["Teléfono", d.billing?.phone],
          ])}
          <h2 style="margin-top:16px">Equipo entregado en comodato</h2>
          ${lines(["Cantidad", "Descripción del equipo", "Valor del equipo"], (d.loanEquipment ?? []).map((x) => ({ a: x.quantity, b: x.description, c: x.value })))}
          <p style="margin-top:16px"><a class="btn sec" href="${pdfLink}" target="_blank" rel="noopener">Ver el documento completo (PDF)</a></p>
        </div>
        <form class="card" id="f" autocomplete="on">
          <h2>Firma del representante legal</h2>
          <div class="grid">
            <div><label for="name">Nombre completo</label><input type="text" id="name" name="name" required maxlength="160" value="${esc(d.clientLegalRep ?? "")}"/></div>
            <div><label for="position">Cargo</label><input type="text" id="position" name="position" maxlength="160" value="Representante Legal"/></div>
          </div>
          <label>Firme dentro del recuadro (con el dedo o el mouse)</label>
          <canvas id="pad" class="pad"></canvas>
          <div class="row"><span>Firma</span><button type="button" class="link" id="clear">Borrar firma</button></div>
          <label class="check"><input type="checkbox" id="accept" name="accept"/> <span>Revisé el Anexo I (servicio, tarifa, duración, facturación y equipo en comodato) y acepto firmarlo electrónicamente. Entiendo que mi firma, la fecha, la hora y la dirección IP quedan registradas como constancia.</span></label>
          <div class="err" id="err"></div>
          <p style="margin-top:14px"><button class="btn" id="go" type="submit">Firmar documento</button></p>
        </form>`,
        nonce,
        SIGN_SCRIPT
      )
    );
  } catch (err: any) {
    logger.error("Error en página de firma del anexo", { error: err?.message });
    messagePage(res, "Error", "No se pudo cargar el documento. Intente más tarde.", 500);
  }
});

router.get("/anexo/:token/pdf", async (req: Request, res: Response) => {
  try {
    const a = await annex.findAnnexByToken(req.params.token);
    if (!a || annex.isAnnexExpired(a)) return messagePage(res, "Enlace no válido", "El documento no está disponible.", 404);
    const { buffer, fileName } = await annex.annexPdf(a);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${fileName}"`);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.send(buffer);
  } catch (err: any) {
    logger.error("Error al generar PDF público del anexo", { error: err?.message });
    messagePage(res, "Error", "No se pudo generar el documento. Intente más tarde.", 500);
  }
});

router.post("/anexo/:token", async (req: Request, res: Response) => {
  const ip = clientIp(req);
  try {
    if (tooMany(ip)) return res.status(429).json({ error: "Demasiados intentos. Espere unos minutos." });
    const a = await annex.findAnnexByToken(req.params.token);
    if (!a) return res.status(404).json({ error: "Enlace no válido." });
    const body = annex.signAnnexSchema.parse(req.body);
    const signed = await annex.signAnnex(a, body, { ip, userAgent: req.header("user-agent") ?? "" });
    await recordAudit({ userId: null, action: "CLIENT_SIGNED_ANNEX", resourceType: "ServiceAnnex", resourceId: signed.id, ipAddress: ip, metadata: { signer: body.name } });
    res.json({ ok: true });
  } catch (err: any) {
    if (err instanceof ZodError) return res.status(400).json({ error: err.issues[0]?.message ?? "Datos inválidos." });
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    logger.error("Error al firmar anexo", { error: err?.message });
    res.status(500).json({ error: "No se pudo registrar la firma. Intente de nuevo." });
  }
});

// ---------------------------------------------------------------------------
// Acta de entrega: /firma/<token>
// ---------------------------------------------------------------------------

router.get(
  "/:token",
  async (req: Request, res: Response) => {
    try {
      const act = await service.findByToken(req.params.token);
      if (!act) return messagePage(res, "Enlace no válido", "Este enlace de firma no existe o fue reemplazado por un envío más reciente. Revise el último correo recibido o contacte a Plus Service.", 404);
      const s = await service.publicSummary(act);
      const pdfLink = `${req.params.token}/pdf`;

      if (act.status === "SIGNED") {
        const nonce = randomBytes(16).toString("base64");
        securityHeaders(res, nonce);
        return res.type("html").send(
          page(
            "Acta firmada",
            `<div class="card"><div class="ok"><b>✔ Documento firmado.</b><br/>El acta ${esc(s.number)} fue firmada por ${esc(s.signedName ?? "")}
            (${esc(s.signedAt ? s.signedAt.toLocaleString("es-GT", { dateStyle: "long", timeStyle: "short", timeZone: "America/Guatemala" }) : "")}).<br/>
            Se envió una copia del documento firmado a su correo.</div>
            <p style="margin-top:14px"><a class="btn" href="${pdfLink}">Descargar documento firmado (PDF)</a></p></div>`,
            nonce
          )
        );
      }
      if (service.isExpired(act)) return messagePage(res, "Enlace vencido", "El enlace de firma venció. Solicite a Plus Service un nuevo envío del acta.", 410);
      await service.markViewed(act);

      const eqRows = s.equipment.length
        ? `<table><tr><th>Cant.</th><th>Equipo</th><th>Marca / modelo</th><th>No. de serie</th></tr>${s.equipment
            .map((e) => `<tr><td>${e.quantity ?? 1}</td><td>${esc(e.name)}</td><td>${esc([e.brand, e.model].filter(Boolean).join(" ") || "—")}</td><td class="sn">${esc(e.serial || "—")}</td></tr>`)
            .join("")}</table>`
        : `<p class="note">Sin equipos detallados.</p>`;
      const kv = (rows: [string, string | null | undefined][]) =>
        `<table>${rows
          .filter(([, v]) => v)
          .map(([k, v]) => `<tr><td class="k">${esc(k)}</td><td>${esc(v!).replace(/\n/g, "<br/>")}</td></tr>`)
          .join("")}</table>`;

      const nonce = randomBytes(16).toString("base64");
      securityHeaders(res, nonce);
      res.type("html").send(
        page(
          `Acta ${s.number}`,
          `<div class="card">
            <h1>Acta de entrega y aceptación ${esc(s.number)}</h1>
            <p class="note">${esc(s.clientName)} · ${esc(s.projectName)}</p>
            ${kv([
              ["Fecha", s.date],
              ["No. de instalación", s.installationNumber],
              ["Tipo de servicio", s.serviceType],
              ["Dirección de entrega", s.deliveryAddress],
              ["IP pública / prefijo", s.publicIp],
              ["Puerta de enlace", s.gateway],
              ["Trabajo realizado", s.worksDone],
            ])}
            <h2 style="margin-top:16px">Equipos entregados</h2>${eqRows}
            <p style="margin-top:16px"><a class="btn sec" href="${pdfLink}" target="_blank" rel="noopener">Ver el documento completo (PDF)${s.includeAnnex ? " · incluye Anexo I" : ""}</a></p>
            <p class="note">La aceptación del protocolo de pruebas implica que el cliente está conforme con el funcionamiento y calidad del servicio. A partir de la fecha de firma
            tendrá un periodo de 5 días de prueba previos al inicio de la facturación, durante los cuales podrá reportar cualquier inconveniente relacionado con el funcionamiento del enlace.</p>
          </div>
          <form class="card" id="f" autocomplete="on">
            <h2>Firma del cliente</h2>
            <div class="grid">
              <div><label for="name">Nombre completo</label><input type="text" id="name" name="name" required maxlength="160" value="${esc(s.signerName ?? "")}"/></div>
              <div><label for="position">Cargo</label><input type="text" id="position" name="position" maxlength="160" value="${esc(s.signerPosition ?? "")}"/></div>
            </div>
            <label>¿Está conforme con el servicio?</label>
            <div class="radio"><label><input type="radio" name="conformity" value="SI"/> Sí, conforme</label><label><input type="radio" name="conformity" value="NO"/> No conforme</label></div>
            <label for="comments">Comentarios (obligatorio si no está conforme)</label><textarea id="comments" name="comments" rows="2" maxlength="2000"></textarea>
            <div class="grid">
              <div><label for="itName">Contacto IT del cliente (opcional)</label><input type="text" id="itName" name="itName" maxlength="160" value="${esc(s.itName ?? "")}"/></div>
              <div><label for="itPosition">Cargo contacto IT</label><input type="text" id="itPosition" name="itPosition" maxlength="160" value="${esc(s.itPosition ?? "")}"/></div>
            </div>
            <label>Firme dentro del recuadro (con el dedo o el mouse)</label>
            <canvas id="pad" class="pad"></canvas>
            <div class="row"><span>Firma</span><button type="button" class="link" id="clear">Borrar firma</button></div>
            <label class="check"><input type="checkbox" id="accept" name="accept"/> <span>Revisé el acta${s.includeAnnex ? " y su Anexo I" : ""} y acepto firmarla electrónicamente. Entiendo que mi firma, la fecha, la hora y la dirección IP quedan registradas como constancia.</span></label>
            <div class="err" id="err"></div>
            <p style="margin-top:14px"><button class="btn" id="go" type="submit">Firmar documento</button></p>
          </form>`,
          nonce,
          SIGN_SCRIPT
        )
      );
    } catch (err: any) {
      logger.error("Error en página de firma", { error: err?.message });
      messagePage(res, "Error", "No se pudo cargar el documento. Intente más tarde.", 500);
    }
  }
);

router.get("/:token/pdf", async (req: Request, res: Response) => {
  try {
    const act = await service.findByToken(req.params.token);
    if (!act || (act.status === "SENT" && service.isExpired(act))) return messagePage(res, "Enlace no válido", "El documento no está disponible.", 404);
    const { buffer, fileName } = await service.actPdf(act);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${fileName}"`);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.send(buffer);
  } catch (err: any) {
    logger.error("Error al generar PDF público del acta", { error: err?.message });
    messagePage(res, "Error", "No se pudo generar el documento. Intente más tarde.", 500);
  }
});

router.post("/:token", async (req: Request, res: Response) => {
  const ip = clientIp(req);
  try {
    if (tooMany(ip)) return res.status(429).json({ error: "Demasiados intentos. Espere unos minutos." });
    const act = await service.findByToken(req.params.token);
    if (!act) return res.status(404).json({ error: "Enlace no válido." });
    const body = service.signSchema.parse(req.body);
    const signed = await service.signAct(act, body, { ip, userAgent: req.header("user-agent") ?? "" });
    await recordAudit({ userId: null, action: "CLIENT_SIGNED_DELIVERY_ACT", resourceType: "DeliveryAct", resourceId: signed.id, ipAddress: ip, metadata: { signer: body.name, conformity: body.conformity } });
    res.json({ ok: true });
  } catch (err: any) {
    if (err instanceof ZodError) return res.status(400).json({ error: err.issues[0]?.message ?? "Datos inválidos." });
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    logger.error("Error al firmar acta", { error: err?.message });
    res.status(500).json({ error: "No se pudo registrar la firma. Intente de nuevo." });
  }
});

export default router;
