/**
 * Utilidades para fechas "de solo día" (columnas @db.Date en Postgres).
 *
 * Prisma siempre representa las columnas @db.Date como medianoche UTC del día
 * calendario correspondiente, sin importar la zona horaria del servidor. Mezclar
 * getters locales (getDate/getDay/setDate) con estos valores desplaza el día en
 * cualquier zona horaria con offset negativo respecto a UTC. Por eso TODA fecha
 * de este tipo se construye y se lee exclusivamente con métodos *UTC*.
 */

/**
 * Convierte una fecha/hora "de pared" (zona horaria local del servidor) en el
 * marcador de solo-fecha equivalente, listo para comparar o guardar en una
 * columna @db.Date. Úsese con valores frescos (new Date(), fechas de formularios,
 * o timestamps reales como actualStartDate) — nunca con un valor ya leído desde
 * una columna @db.Date (ese ya es el marcador; úsese tal cual, sin transformar).
 */
export function toBusinessDate(d: Date): Date {
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

/** Suma (o resta, con un valor negativo) días completos a un marcador de solo-fecha. */
export function addBusinessDays(d: Date, days: number): Date {
  const copy = new Date(d.getTime());
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

/** Día de la semana (0=domingo..6=sábado) de un marcador de solo-fecha. */
export function businessWeekday(d: Date): number {
  return d.getUTCDay();
}

/** Fecha legible (es-GT) de un marcador de solo-fecha: se formatea en UTC para no correr el día. */
export function formatBusinessDate(d: Date): string {
  return d.toLocaleDateString("es-GT", { timeZone: "UTC" });
}

/** Representación "YYYY-MM-DD" de un marcador de solo-fecha. */
export function businessDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}
