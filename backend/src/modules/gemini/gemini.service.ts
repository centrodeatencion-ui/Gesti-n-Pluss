import axios from "axios";
import { env } from "../../config/env";
import { logger } from "../../lib/logger";

export interface ProjectSummaryContext {
  projectName: string;
  clientName: string;
  status: string;
  accumulatedProgress: number;
  expectedProgress: number | null;
  phases: { name: string; status: string; percent: number }[];
  recentReports: { date: string; technician: string; progress: number; activities: string }[];
  openObstacles: { description: string; priority: string; createdAt: string }[];
  periodLabel: string;
}

function buildPrompt(ctx: ProjectSummaryContext): string {
  return `Eres un asistente que redacta resúmenes ejecutivos para una empresa de proyectos tecnológicos (CCTV, redes, fibra óptica, cableado estructurado, sistemas eléctricos e internet satelital Starlink).
Con la siguiente información estructurada del proyecto, redacta en español, en tono profesional y conciso (máximo 250 palabras):
1) Resumen ejecutivo del periodo.
2) Estado del avance frente a lo planificado.
3) Riesgos u obstáculos relevantes.
4) Recomendación de enfoque para las próximas acciones.

No inventes datos que no estén presentes. No incluyas montos financieros a menos que se te proporcionen explícitamente.

Datos del proyecto:
${JSON.stringify(ctx, null, 2)}`;
}

function fallbackSummary(ctx: ProjectSummaryContext): string {
  const gapText =
    ctx.expectedProgress !== null
      ? `Avance real ${ctx.accumulatedProgress}% frente a un esperado de ${ctx.expectedProgress}%.`
      : `Avance acumulado actual: ${ctx.accumulatedProgress}%.`;
  const obstaclesText = ctx.openObstacles.length
    ? `Existen ${ctx.openObstacles.length} obstáculo(s) abierto(s) que requieren atención.`
    : "No hay obstáculos abiertos registrados.";
  return `Resumen ejecutivo (${ctx.periodLabel}) de ${ctx.projectName} para ${ctx.clientName}. ${gapText} ${obstaclesText} Se recomienda dar seguimiento cercano a las fases pendientes y validar los reportes diarios más recientes.`;
}

// ---------------------------------------------------------------------------
// Corrección y mejora de textos de informes (ortografía, redacción técnica)
// ---------------------------------------------------------------------------

export type ImproveKind = "observations" | "worksDone" | "reference" | "captions" | "generic";

const KIND_RULES: Record<ImproveKind, string> = {
  observations:
    "Son observaciones de un informe técnico para el cliente. Conserva UNA observación por línea (mismo número de líneas). Si una línea es solo un código o identificador (p. ej. R3A-V-111, N8-R1-D127), déjala exactamente igual.",
  worksDone:
    "Es la lista de trabajos realizados. Conserva UN trabajo por línea (mismo número de líneas), cada uno como frase nominal breve que empiece con mayúscula y sin punto final (p. ej. 'Ponchado, etiquetado y certificación de puntos').",
  reference: "Es la referencia técnica del informe (párrafos). Conserva los párrafos separados por una línea en blanco.",
  captions: "Son descripciones breves de fotografías de un trabajo técnico. Máximo 15 palabras cada una, sin punto final.",
  generic: "Es un texto de un informe técnico.",
};

/**
 * Llama a Gemini pidiendo un arreglo JSON de N cadenas. Reintenta ante saturación del servicio (503),
 * límite de cuota (429) o tiempo agotado: Gemini responde 503 "high demand" en picos y cada llamada
 * puede tardar más de 20 s porque el modelo razona antes de responder.
 */
async function geminiJsonArray(prompt: string, expected: number, temperature: number): Promise<string[]> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${env.geminiModel}:generateContent`;
  const waits = [2000, 6000, 15000];
  let lastError: any;
  for (let attempt = 0; attempt <= waits.length; attempt++) {
    try {
      const { data } = await axios.post(
        url,
        { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature } },
        { timeout: 90000, headers: { "x-goog-api-key": env.geminiApiKey } }
      );
      const parsed = JSON.parse(data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "");
      if (!Array.isArray(parsed) || parsed.length !== expected || parsed.some((t) => typeof t !== "string")) {
        throw new Error("Respuesta de Gemini con formato inesperado");
      }
      return parsed;
    } catch (err: any) {
      lastError = err;
      const status = err?.response?.status;
      const retryable = status === 503 || status === 429 || status === 500 || err?.code === "ECONNABORTED" || err?.code === "ETIMEDOUT";
      if (!retryable || attempt === waits.length) break;
      logger.warn("Gemini no respondió; se reintenta", { status, attempt: attempt + 1 });
      await new Promise((r) => setTimeout(r, waits[attempt]));
    }
  }
  throw lastError;
}

/** Limpieza mínima cuando la IA no está disponible: espacios, mayúscula inicial. No corrige ortografía. */
function basicCleanup(text: string): string {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .map((l) => (l ? l.charAt(0).toUpperCase() + l.slice(1) : l))
    .join("\n");
}

/**
 * Corrige ortografía, acentos, puntuación y redacción de varios textos a la vez, en español de
 * Guatemala, tono profesional. Devuelve el mismo número de textos en el mismo orden. Nunca agrega
 * datos (cantidades, marcas, ubicaciones) que no estén en el original.
 */
export async function improveTexts(kind: ImproveKind, texts: string[]): Promise<{ texts: string[]; ai: boolean }> {
  if (!env.geminiEnabled || !env.geminiApiKey) return { texts: texts.map(basicCleanup), ai: false };

  const prompt = `Eres corrector de estilo de una empresa guatemalteca de telecomunicaciones (redes, cableado estructurado, CCTV, fibra óptica, sistemas eléctricos).
Corrige ortografía, acentos, mayúsculas, puntuación y gramática de cada texto, y mejora su redacción para que suene profesional y clara para un cliente corporativo.
Reglas:
- ${KIND_RULES[kind]}
- No inventes datos: no agregues cantidades, marcas, modelos, ubicaciones ni resultados que no estén en el original.
- Conserva términos técnicos (patch panel, switch, rack, UTP, Cat6, PoE, etc.) y códigos tal como vienen.
- Si un texto ya está bien, devuélvelo igual. Un texto vacío se devuelve vacío.
Responde SOLO con un arreglo JSON de ${texts.length} cadenas, en el mismo orden.

Textos:
${JSON.stringify(texts)}`;

  try {
    const parsed = await geminiJsonArray(prompt, texts.length, 0.2);
    return { texts: parsed.map((t, i) => (texts[i].trim() ? t.trim() : "")), ai: true };
  } catch (err: any) {
    logger.error("Error corrigiendo textos con Gemini", { error: err?.message, status: err?.response?.status });
    return { texts: texts.map(basicCleanup), ai: false };
  }
}

/**
 * "Mejorar con Gemini": redacta como técnico instalador senior de telecomunicaciones, con lenguaje
 * técnico y nomenclatura normativa (ANSI/TIA, BICSI, NFPA 70), además de corregir ortografía.
 * A diferencia de improveTexts, puede reformular y enriquecer la redacción, pero NUNCA inventa
 * cantidades, marcas, resultados de pruebas ni cumplimiento normativo que no estén en el texto.
 */
export async function enhanceTexts(
  kind: ImproveKind,
  texts: string[],
  context: { title?: string | null; service?: string | null } = {}
): Promise<{ texts: string[]; ai: boolean }> {
  if (!env.geminiEnabled || !env.geminiApiKey) return { texts, ai: false };

  const prompt = `Actúa como técnico instalador senior de telecomunicaciones de Plusservice (Guatemala), certificado en cableado estructurado, fibra óptica, CCTV y sistemas eléctricos de baja tensión, que redacta el informe técnico que se entrega al cliente corporativo.
Trabajo: ${context.title ?? "—"}${context.service ? ` · Servicio: ${context.service}` : ""}

Reescribe cada texto con lenguaje técnico profesional:
- Corrige TODA la ortografía, acentos, mayúsculas y puntuación (p. ej. "eriquetados" → "etiquetados", "bobeda" → "bóveda", "patchacord" → "patch cord", "metaluca" → "metálica", "realizo" → "realizó").
- Usa la terminología correcta del rubro: patch cord, patch panel, jack/keystone RJ45 Cat 6, faceplate, organizador horizontal, gabinete de piso (rack) de NN U, PDU, canaleta metálica, tubería BX/LT (flexible), bandeja, cuarto de telecomunicaciones, canalización, ponchado T568A/T568B, certificación de enlace permanente/canal, etiquetado según ANSI/TIA-606, puesta a tierra según ANSI/TIA-607; en conectividad satelital y redes: antena Starlink, router Starlink, modo bypass, mástil/soporte, análisis de obstrucciones, enlace WAN, UniFi Cloud Gateway (UCG), VLAN, DHCP, firewall, túnel VPN, access point; en seguridad electrónica: cámara IP, NVR, PoE, control de acceso, chapa electromagnética, barrera vehicular, etc.
- ${KIND_RULES[kind]}
- Puedes reordenar la frase y precisar el término técnico, pero NO inventes datos: ninguna cantidad, unidad de medida, marca, modelo, medición, resultado de prueba, fecha ni cumplimiento de norma que no esté en el original. Si el original dice una cantidad, consérvala exacta y sin agregarle unidades (p. ej. "4*4" → "4 x 4", no "4\\" x 4\\"").
- Códigos, identificadores de puntos y números de serie se copian exactamente igual.
- Si un texto está vacío, devuélvelo vacío.
Responde SOLO con un arreglo JSON de ${texts.length} cadenas, en el mismo orden.

Textos:
${JSON.stringify(texts)}`;

  try {
    const parsed = await geminiJsonArray(prompt, texts.length, 0.3);
    return { texts: parsed.map((t, i) => (texts[i].trim() ? t.trim() : "")), ai: true };
  } catch (err: any) {
    logger.error("Error mejorando textos con Gemini", { error: err?.message, status: err?.response?.status });
    return { texts, ai: false };
  }
}

export async function generateExecutiveSummary(ctx: ProjectSummaryContext): Promise<string> {
  if (!env.geminiEnabled || !env.geminiApiKey) {
    return fallbackSummary(ctx);
  }

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${env.geminiModel}:generateContent?key=${env.geminiApiKey}`;
    const { data } = await axios.post(
      url,
      { contents: [{ parts: [{ text: buildPrompt(ctx) }] }] },
      { timeout: 20000 }
    );
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return text?.trim() || fallbackSummary(ctx);
  } catch (err: any) {
    logger.error("Error consultando Gemini", { error: err?.message });
    return fallbackSummary(ctx);
  }
}
