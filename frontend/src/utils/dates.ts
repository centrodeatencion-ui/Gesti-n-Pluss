/**
 * Formatea una fecha "de solo día" (reportDate, feriados, fechas estimadas de un proyecto).
 * El backend las guarda como medianoche UTC; formateadas en la hora local de Guatemala (UTC-6)
 * se mostraban como el día anterior. Por eso se formatean en UTC.
 */
export function formatDateOnly(value?: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("es-GT", { timeZone: "UTC" });
}

/** "HH:MM" en hora local a partir de un timestamp ISO (para rellenar <input type="time">). */
export function toTimeInput(value?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
