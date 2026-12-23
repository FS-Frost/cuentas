// Recordatorios de pago: cálculo puro (sin Svelte, navegador ni filesystem).
// Lo usan la página (store) y el service worker (Periodic Background Sync), y
// se testea en tests/reminders.test.ts.

/** Instancia año/mes/servicio sin pagar que tiene día de pago. */
export interface DueItem {
  period: string; // "2026"
  monthNN: string; // "11"
  folder: string; // "[Depto] Luz"
  nombre: string;
  categoria: string | null;
  /** Fecha de vencimiento "YYYY-MM-DD" (local). */
  due: string;
}

export interface OverdueItem extends DueItem {
  /** 0 = vence hoy; n = hace n días. */
  daysLate: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** "YYYY-MM-DD" de una fecha en hora local. */
export function isoDay(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * Fecha de pago de un servicio en un mes. Días que el mes no tiene (29-31) se
 * ajustan a su último día: día 31 en febrero 2027 → 2027-02-28.
 */
export function dueDateFor(period: string, monthNN: string, day: number): string {
  const year = Number(period);
  const month = Number(monthNN);
  const last = new Date(year, month, 0).getDate();
  return `${period}-${pad2(month)}-${pad2(Math.min(day, last))}`;
}

/**
 * true si el mes ya llegó (no es futuro respecto a `now`): mes actual y anteriores.
 * Regla única de «pendientes»: la usan la insignia de la barra y la vista Pendientes.
 */
export function isPastOrCurrentMonth(period: string, monthNN: string, now: Date = new Date()): boolean {
  const year = Number(period);
  if (year !== now.getFullYear()) return year < now.getFullYear();
  return Number(monthNN) <= now.getMonth() + 1;
}

/** Días entre `due` y `today` (ambos "YYYY-MM-DD"); negativo si aún no vence. */
export function daysBetween(due: string, today: string): number {
  const [ay, am, ad] = due.split("-").map(Number);
  const [by, bm, bd] = today.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/** Vencidas a la fecha `today` (incluye las que vencen hoy), la más atrasada primero. */
export function overdueFrom(items: DueItem[], today: string): OverdueItem[] {
  return items
    .map((it) => ({ ...it, daysLate: daysBetween(it.due, today) }))
    .filter((it) => it.daysLate >= 0)
    .sort(
      (a, b) =>
        b.daysLate - a.daysLate || a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }),
    );
}

/** "vence hoy" / "hace 1 día" / "hace 3 días". */
export function lateLabel(daysLate: number): string {
  if (daysLate <= 0) return "vence hoy";
  return daysLate === 1 ? "hace 1 día" : `hace ${daysLate} días`;
}

const MAX_NAMES = 4;

/** Título y cuerpo de la notificación agrupada del día. */
export function notificationText(
  overdue: OverdueItem[],
  opts: { fromSnapshot?: boolean } = {},
): { title: string; body: string } {
  const n = overdue.length;
  const title = n === 1 ? "1 cuenta vencida" : `${n} cuentas vencidas`;
  const names = overdue
    .slice(0, MAX_NAMES)
    .map((it) => `${it.nombre} (${it.daysLate === 0 ? "hoy" : lateLabel(it.daysLate)})`);
  if (n > MAX_NAMES) names.push(`y ${n - MAX_NAMES} más`);
  let body = names.join(", ");
  if (opts.fromSnapshot) body += "\n¿Ya pagaste? Abre Cuentas para actualizar.";
  return { title, body };
}

/** Etiqueta fija: la notificación de cada día reemplaza a la anterior. */
export const NOTIFICATION_TAG = "cuentas-vencidas";
/** Nombre del registro de Periodic Background Sync. */
export const PERIODIC_SYNC_TAG = "cuentas-vencidas";
