// Aviso diario de vencidas: contador en el ícono + notificación de Windows,
// como mucho una vez por día. Lo comparten la página y el service worker.

import { KV, kvGet, kvSet } from "./kv";
import {
  isoDay,
  NOTIFICATION_TAG,
  notificationText,
  overdueFrom,
  type DueItem,
  type OverdueItem,
} from "./reminders";

export interface Snapshot {
  items: DueItem[];
  /** "YYYY-MM-DD" en que la app leyó la carpeta por última vez. */
  savedAt: string;
}

type BadgeNavigator = {
  setAppBadge?: (n?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

/** Contador de vencidas en el ícono de la barra de tareas (PWA instalada). */
export async function setBadge(nav: BadgeNavigator, n: number): Promise<void> {
  try {
    if (n > 0) await nav.setAppBadge?.(n);
    else await nav.clearAppBadge?.();
  } catch {
    /* sin soporte o sin permiso: el contador es opcional */
  }
}

/**
 * Calcula las vencidas desde la copia, actualiza el contador y, si corresponde,
 * muestra la notificación del día. Devuelve las vencidas.
 */
export async function notifyDaily(opts: {
  registration: ServiceWorkerRegistration;
  nav: BadgeNavigator;
  snapshot: Snapshot;
  /** true cuando la llama el worker con la app cerrada (datos posiblemente viejos). */
  fromSnapshot: boolean;
  now?: Date;
}): Promise<OverdueItem[]> {
  const today = isoDay(opts.now ?? new Date());
  const overdue = overdueFrom(opts.snapshot.items, today);
  await setBadge(opts.nav, overdue.length);

  if (overdue.length === 0) return overdue;
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return overdue;
  if ((await kvGet<boolean>(KV.enabled)) === false) return overdue;
  if ((await kvGet<string>(KV.lastNotified)) === today) return overdue;

  const { title, body } = notificationText(overdue, { fromSnapshot: opts.fromSnapshot });
  await opts.registration.showNotification(title, {
    body,
    tag: NOTIFICATION_TAG,
    icon: "icon-192.png",
    badge: "icon-192.png",
    data: { view: "overdue" },
  });
  await kvSet(KV.lastNotified, today);
  return overdue;
}
