// Estado de los recordatorios en la página: permiso de notificaciones,
// interruptor de Configuración (SettingsModal), notificación de prueba y registro de Periodic Background Sync.

import { KV, kvGet, kvSet } from "./kv";
import { PERIODIC_SYNC_TAG } from "./reminders";

/** El navegador decide cuándo despertar al worker; 12 h es el mínimo que pedimos. */
const PERIODIC_MIN_INTERVAL_MS = 12 * 60 * 60 * 1000;

type PeriodicSyncManager = {
  register(tag: string, opts: { minInterval: number }): Promise<void>;
  unregister(tag: string): Promise<void>;
  getTags(): Promise<string[]>;
};

export type NotifyStatus = "unsupported" | "default" | "denied" | "on" | "off";
/** "periodic": avisa con la app cerrada; "open-only": solo con la app abierta. */
export type Background = "periodic" | "open-only";

// serviceWorker.ready no resuelve nunca si no hay worker (ej. registro fallido):
// regla del repo, ninguna espera del arranque sin límite.
const SW_READY_TIMEOUT_MS = 3000;

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((r) => setTimeout(() => r(null), SW_READY_TIMEOUT_MS)),
    ]);
  } catch {
    return null;
  }
}

/**
 * Permiso de notificaciones combinando Notification.permission y la Permissions
 * API: en la PWA instalada de Edge pueden no coincidir. Si cualquiera dice
 * `denied` es denied; `granted` solo si ninguna lo contradice.
 */
async function effectivePermission(): Promise<NotificationPermission> {
  const a = Notification.permission;
  let b: PermissionState | null = null;
  try {
    b = (await navigator.permissions.query({ name: "notifications" })).state;
  } catch {
    /* sin Permissions API: se usa solo Notification.permission */
  }
  if (a === "denied" || b === "denied") return "denied";
  if (a === "granted" && (b === null || b === "granted")) return "granted";
  return "default";
}

/** "Notification=granted, permissions=denied" (las dos vías del navegador), para diagnóstico. */
async function describePermission(): Promise<string> {
  const viaNotification = typeof Notification === "undefined" ? "n/d" : Notification.permission;
  let viaPermissions = "n/d";
  try {
    viaPermissions = (await navigator.permissions.query({ name: "notifications" })).state;
  } catch {
    /* sin Permissions API */
  }
  return `Notification=${viaNotification}, permissions=${viaPermissions}`;
}

class NotificationsStore {
  status = $state<NotifyStatus>("unsupported");
  background = $state<Background>("open-only");

  async init(): Promise<void> {
    if (typeof Notification === "undefined") {
      this.status = "unsupported";
      return;
    }
    const enabled = (await kvGet<boolean>(KV.enabled)) !== false;
    const perm = await effectivePermission();
    if (perm === "granted") this.status = enabled ? "on" : "off";
    else this.status = perm; // "default" | "denied"
    if (this.status === "on") await this.registerPeriodic();
  }

  /** Pide permiso y activa. Llamar desde un click (gesto del usuario). */
  async enable(): Promise<void> {
    if (typeof Notification === "undefined") return;
    const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (perm !== "granted") {
      this.status = perm === "denied" ? "denied" : "default";
      return;
    }
    await kvSet(KV.enabled, true);
    // Que el aviso de hoy salga aunque ya se haya "consumido" el día sin permiso.
    await kvSet(KV.lastNotified, "");
    this.status = "on";
    await this.registerPeriodic();
  }

  async disable(): Promise<void> {
    await kvSet(KV.enabled, false);
    this.status = "off";
    const reg = await registration();
    const ps = (reg as unknown as { periodicSync?: PeriodicSyncManager } | null)?.periodicSync;
    await ps?.unregister(PERIODIC_SYNC_TAG).catch(() => {});
    this.background = "open-only";
  }

  /**
   * Notificación de prueba para confirmar permiso + configuración de Windows.
   * Tag propio: no reemplaza ni cuenta como el aviso diario (reminders.lastNotified).
   * Devuelve un mensaje de error o null.
   */
  async sendTest(): Promise<string | null> {
    if (typeof Notification === "undefined") return "Este navegador no tiene notificaciones.";
    const reg = await registration();
    if (!reg) return "No se encontró el service worker de la app. Recarga la página.";
    // No se valida Notification.permission antes: en la PWA instalada de Edge se
    // vio que puede contradecir al estado real. Se intenta y se informa el error
    // que da el navegador.
    try {
      await reg.showNotification("Notificación de prueba", {
        body: "Si ves esto, los recordatorios funcionan.",
        tag: "cuentas-prueba",
        icon: "icon-192.png",
        badge: "icon-192.png",
      });
      return null;
    } catch (e) {
      const reason = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
      const perms = await describePermission();
      // Releer el permiso para que el interruptor no siga diciendo «Activadas».
      await this.init();
      // Con el sitio permitido, este error suele venir de Windows: el interruptor
      // general de notificaciones apagado hace que Edge niegue el permiso.
      const windowsHint =
        perms.includes("Notification=granted") && perms.includes("permissions=granted")
          ? " Revisa Windows → Configuración → Sistema → Notificaciones: el interruptor general «Notificaciones» y Microsoft Edge deben estar activados; luego reinicia Edge."
          : "";
      return `No se pudo mostrar la notificación (${reason}). Permiso según el navegador: ${perms}.${windowsHint}`;
    }
  }

  /** Registra el aviso en segundo plano si el navegador lo permite (PWA instalada). */
  private async registerPeriodic(): Promise<void> {
    const reg = await registration();
    const ps = (reg as unknown as { periodicSync?: PeriodicSyncManager } | null)?.periodicSync;
    if (!ps) {
      this.background = "open-only";
      return;
    }
    try {
      const perm = await navigator.permissions.query({
        name: "periodic-background-sync" as PermissionName,
      });
      if (perm.state !== "granted") {
        this.background = "open-only";
        return;
      }
      await ps.register(PERIODIC_SYNC_TAG, { minInterval: PERIODIC_MIN_INTERVAL_MS });
      this.background = "periodic";
    } catch {
      this.background = "open-only";
    }
  }
}

export const notifications = new NotificationsStore();

export { registration as swRegistration };
