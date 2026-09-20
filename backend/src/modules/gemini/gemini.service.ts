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
