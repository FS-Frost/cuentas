// Estado global de la UI (runes) y acciones sobre la carpeta raíz.

import { api, setFs } from "./api";
import { browserFs } from "./fs/browser";
import { createPeriod, defaultPeriod, inspectRoot, previousMonth, sameService } from "./domain/accounts";
import { composeService, validateName } from "./domain/naming";
import * as rootStore from "./root";
import { pushToast } from "./toast.svelte";
import { SvelteSet } from "svelte/reactivity";
import type { Filters, SortState } from "./table";
import { isoDay, isPastOrCurrentMonth, overdueFrom, type DueItem, type OverdueItem } from "./reminders";
import { KV, kvSet } from "./kv";
import { notifyDaily, setBadge, type Snapshot } from "./notifyDaily";
import { notifications, swRegistration } from "./notifications.svelte";
import type {
  MonthInfo,
  MonthSummary,
  RecurringService,
  ServiceInfo,
} from "./domain/types";

/** Estado de acceso a la carpeta raíz (ver Onboarding.svelte). */
export type RootStatus = "unsupported" | "none" | "needs-permission" | "ready";

/** Cómo se eligió la carpeta en el inicio. */
export type StartMode = "existing" | "new";

export const GITHUB_URL = "https://github.com/FS-Frost/cuentas";

// Mínimo entre refrescos disparados por foco/visibilidad (evita dobles disparos).
const FOCUS_REFRESH_MIN_MS = 1000;
// Al volver el foco, los pendientes del año (12 meses) se recalculan como mucho
// cada 5 min; el mes visible se relee siempre.
const PENDING_REFRESH_MIN_MS = 5 * 60_000;

export type ViewMode = "dashboard" | "pending" | "overdue" | "recurring";

// Cada cuánto se revisa, con la app abierta, si cambió el día (para el aviso diario).
const DAY_CHECK_MS = 10 * 60_000;

const MONTH_NAMES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

class AppStore {
  loading = $state(true);
  /** Paso actual que muestra la pantalla de carga (ver +page.svelte). */
  loadingStep = $state("Iniciando…");
  rootStatus = $state<RootStatus>("none");
  /** Nombre de la carpeta raíz (el navegador no expone la ruta completa). */
  rootName = $state<string | null>(null);
  /** Se incrementa en cada refresco externo (foco, botón Recargar) para que los paneles recarguen. */
  refreshTick = $state(0);
  /** Se incrementa cuando se recalculan los pendientes del año por un refresco externo (PendingPanel). */
  pendingTick = $state(0);
  /** Aviso a mostrar en el inicio tras elegir una carpeta inválida. */
  rootWarning = $state<string | null>(null);
  /** Navegación ‹ › hacia un año que no existe: espera confirmación para crearlo. */
  pendingYear = $state<{ year: string; monthNN: string } | null>(null);
  /** "Empezar desde cero" con una carpeta no vacía: espera confirmación. */
  pendingStart = $state<{ handle: FileSystemDirectoryHandle; otherEntries: number } | null>(null);
  private pendingHandle: FileSystemDirectoryHandle | null = null;
  private lastFocusRefresh = 0;
  private lastPendingAt = 0;

  periods = $state<string[]>([]);
  period = $state<string>("");
  monthNN = $state<string>(pad2(new Date().getMonth() + 1));
  months = $state<MonthInfo[]>([]);

  services = $state<ServiceInfo[]>([]);
  summary = $state<MonthSummary>({ total: 0, pagados: 0, pendientes: 0 });
  /** Cantidad de servicios pendientes del periodo seleccionado hasta el mes actual (sin contar meses futuros). */
  pendingCount = $state(0);

  view = $state<ViewMode>("dashboard");
  recurring = $state<RecurringService[]>([]);

  /** Filtros/orden de la tabla del mes: se mantienen al cambiar de mes o año. */
  monthFilters = $state<Filters>({});
  monthSort = $state<SortState>(null);
  /** Filtros/orden de la tabla de Pendientes del año (independientes del mes). */
  pendingFilters = $state<Filters>({});
  pendingSort = $state<SortState>(null);
  /** Filtros/orden de la tabla de Vencidas. */
  overdueFilters = $state<Filters>({});
  overdueSort = $state<SortState>(null);

  /** Día de pago por carpeta de servicio (de .cuentas.json). */
  dueDays = $state<Record<string, number>>({});
  /** Instancias sin pagar con día de pago (todos los años); base de las vencidas. */
  dueItems = $state<DueItem[]>([]);
  /** Vencidas a hoy (incluye las que vencen hoy), la más atrasada primero. */
  overdue = $state<OverdueItem[]>([]);
  /** Mostrar la invitación a activar recordatorios (tras el primer día de pago). */
  offerNotifications = $state(false);
  private lastDayChecked = isoDay(new Date());

  get monthName(): string {
    return MONTH_NAMES[parseInt(this.monthNN, 10) - 1] ?? "";
  }

  get categorias(): string[] {
    const set = new SvelteSet<string>();
    for (const s of this.services) if (s.categoria) set.add(s.categoria);
    return Array.from(set).sort();
  }

  async init(): Promise<void> {
    this.loading = true;
    void notifications.init();
    try {
      const state = await rootStore.loadRoot((step) => (this.loadingStep = step));
      this.rootStatus = state.status;
      if (state.status === "needs-permission") {
        this.pendingHandle = state.handle;
        this.rootName = state.handle.name;
      } else if (state.status === "ready") {
        await this.useRoot(state.handle);
      }
    } finally {
      this.loading = false;
    }

    // Sin watcher en el navegador: se refresca al volver a la ventana/pestaña,
    // para recoger cambios hechos desde el Explorador o la nube.
    const onFocus = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - this.lastFocusRefresh < FOCUS_REFRESH_MIN_MS) return;
      this.lastFocusRefresh = now;
      // Si desbloqueó las notificaciones en la configuración, se refleja al volver.
      void notifications.init();
      void this.refreshOnFocus();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);

    // Con la app abierta, al cambiar el día se recalculan las vencidas y se avisa.
    setInterval(() => {
      const today = isoDay(new Date());
      if (today === this.lastDayChecked) return;
      this.lastDayChecked = today;
      void this.publishReminders(false);
    }, DAY_CHECK_MS);

    // Clic en la notificación con la app ya abierta (ver service-worker.ts).
    navigator.serviceWorker?.addEventListener("message", (e) => {
      if ((e.data as { type?: string } | null)?.type === "open-overdue") this.view = "overdue";
    });
    // Clic en la notificación con la app cerrada: se abre con ?view=overdue.
    if (new URLSearchParams(location.search).get("view") === "overdue" && this.overdue.length) {
      this.view = "overdue";
    }
  }

  private async useRoot(handle: FileSystemDirectoryHandle): Promise<void> {
    setFs(browserFs(handle));
    this.rootName = handle.name;
    this.rootStatus = "ready";
    this.pendingHandle = null;
    // Pantalla de carga con pasos también al reconectar o elegir carpeta.
    this.loading = true;
    try {
      await this.loadAll(true);
    } finally {
      this.loading = false;
    }
  }

  /**
   * Elegir la carpeta raíz. Llamar desde un click.
   * - "existing": el usuario ya tiene su carpeta de cuentas.
   * - "new": empezar desde cero; se crea el año actual con sus 12 meses.
   * La carpeta se valida antes de guardarse (ver accounts.inspectRoot).
   */
  async pickRoot(mode: StartMode = "existing"): Promise<boolean> {
    this.rootWarning = null;
    try {
      const handle = await rootStore.chooseFolder();
      if (!handle) return false;
      const info = await inspectRoot(browserFs(handle), handle.name);

      if (info.looksLikeYear) {
        const msg = `«${handle.name}» parece la carpeta de un año, no la carpeta raíz. Elige la carpeta que contiene los años (ej. la que tiene «2025», «2026»…).`;
        this.rootWarning = msg;
        if (this.rootStatus === "ready") pushToast(msg, "error");
        return false;
      }

      if (mode === "new" && info.periods.length === 0 && info.otherEntries > 0) {
        // Onboarding muestra la confirmación (ver confirmStart / cancelStart).
        this.pendingStart = { handle, otherEntries: info.otherEntries };
        return false;
      }

      await this.commitRoot(handle, mode === "new" && info.periods.length === 0);
      if (mode === "new" && info.periods.length > 0) {
        pushToast("Esta carpeta ya tenía periodos; se abrió tal cual.", "info");
      }
      return true;
    } catch (e) {
      pushToast(e instanceof Error ? e.message : "No se pudo abrir la carpeta.", "error");
      return false;
    }
  }

  /** Confirmó usar una carpeta no vacía para empezar desde cero. */
  async confirmStart(): Promise<void> {
    const pending = this.pendingStart;
    if (!pending) return;
    try {
      await this.commitRoot(pending.handle, true);
    } catch (e) {
      pushToast(e instanceof Error ? e.message : "No se pudo preparar la carpeta.", "error");
    } finally {
      this.pendingStart = null;
    }
  }

  cancelStart(): void {
    this.pendingStart = null;
  }

  /** Guarda la carpeta como raíz y, si corresponde, crea el año actual. */
  private async commitRoot(handle: FileSystemDirectoryHandle, createBase: boolean): Promise<void> {
    await rootStore.saveRoot(handle);
    if (createBase) {
      const year = String(new Date().getFullYear());
      await createPeriod(browserFs(handle), year);
      this.period = year;
      this.monthNN = pad2(new Date().getMonth() + 1);
      this.view = "dashboard";
    }
    await this.useRoot(handle);
    pushToast(
      createBase
        ? `Carpeta lista: se creó ${this.period} con sus 12 meses. Agrega tus cuentas con «+ Servicio».`
        : "Carpeta configurada.",
      "success",
    );
  }

  /**
   * Recuperar el acceso a la carpeta guardada. Llamar desde un click.
   * No usa requestPermission: en la PWA instalada de Edge puede no responder
   * nunca (igual que queryPermission). Abre el selector, que el navegador
   * posiciona en la última carpeta elegida (id "cuentas-root"), y la nueva
   * elección reemplaza al handle guardado.
   */
  async reconnect(): Promise<void> {
    await this.pickRoot("existing");
  }

  /** Relee todo desde disco (periodos, recurrentes, mes actual y paneles abiertos). */
  async reload(): Promise<void> {
    if (this.rootStatus !== "ready") return;
    try {
      await this.loadAll();
      this.refreshTick += 1;
      this.pendingTick += 1;
    } catch (e) {
      pushToast(e instanceof Error ? e.message : "No se pudo leer la carpeta.", "error");
    }
  }

  private async loadAll(showProgress = false): Promise<void> {
    if (showProgress) this.loadingStep = "Leyendo periodos…";
    const [{ periods }, { services: recurring }] = await Promise.all([
      api.listPeriods(),
      api.getRecurring(),
    ]);
    this.periods = periods;
    this.recurring = recurring;
    if (periods.length && !periods.includes(this.period)) {
      // Al abrir (o si el año elegido desapareció): el año en curso, no el más
      // reciente; con 2027 ya creado, abrir en Dic 2027 estando en Dic 2026 confunde.
      this.period = defaultPeriod(periods, String(new Date().getFullYear())) ?? periods[0];
    }
    if (this.period) {
      const { months } = await api.listMonths({ period: this.period });
      this.months = months;
    }
    await this.refresh(showProgress);
  }

  /** Recarga el mes visible y los pendientes del año. */
  async refresh(showProgress = false): Promise<void> {
    if (!this.period) {
      this.services = [];
      this.summary = { total: 0, pagados: 0, pendientes: 0 };
      this.pendingCount = 0;
      return;
    }
    await Promise.all([this.refreshMonth(), this.refreshPending(showProgress)]);
    await this.refreshReminders(showProgress);
  }

  /**
   * Relee días de pago y vencidas de todos los años, guarda la copia para el
   * worker y publica contador + notificación del día.
   */
  private async refreshReminders(showProgress = false): Promise<void> {
    const { dueDays } = await api.getDueDays();
    this.dueDays = dueDays;
    const { items } = await api.listDueSnapshot({
      onPeriod: showProgress ? (p) => (this.loadingStep = `Revisando vencimientos de ${p}…`) : undefined,
    });
    this.dueItems = items;
    const snapshot: Snapshot = { items: $state.snapshot(items), savedAt: isoDay(new Date()) };
    await kvSet(KV.snapshot, snapshot).catch(() => {});
    await this.publishReminders(false);
  }

  /** Vencidas a hoy desde `dueItems` + contador del ícono + notificación diaria. */
  private async publishReminders(fromSnapshot: boolean): Promise<void> {
    this.overdue = overdueFrom(this.dueItems, isoDay(new Date()));
    const reg = await swRegistration();
    if (!reg) {
      await setBadge(navigator, this.overdue.length);
      return;
    }
    await notifyDaily({
      registration: reg,
      nav: navigator,
      snapshot: { items: $state.snapshot(this.dueItems), savedAt: isoDay(new Date()) },
      fromSnapshot,
    }).catch(() => {});
  }

  /** Fija o quita el día de pago de un servicio (todas sus instancias). */
  async setDueDay(folder: string, day: number | null): Promise<boolean> {
    const hadAny = Object.keys(this.dueDays).length > 0;
    const res = await api.setDueDay({ folder, day });
    if (!res.ok) {
      pushToast(res.error ?? "No se pudo guardar el día de pago.", "error");
      return false;
    }
    await this.refreshReminders();
    if (!hadAny && day !== null && notifications.status === "default") this.offerNotifications = true;
    return true;
  }

  /** Solo el mes visible (una carpeta): servicios y resumen. */
  private async refreshMonth(): Promise<void> {
    const { services } = await api.listServices({ period: this.period, monthNN: this.monthNN });
    this.services = services;
    // El resumen se deriva de los servicios ya leídos (sin releer la carpeta).
    const pagados = services.filter((s) => s.paid).length;
    this.summary = { total: services.length, pagados, pendientes: services.length - pagados };
  }

  /** Pendientes del año (recorre los 12 meses): badge de la barra superior. */
  private async refreshPending(showProgress = false): Promise<void> {
    const period = this.period;
    const { items } = await api.listPending({
      period,
      onMonth: showProgress
        ? (n) => (this.loadingStep = `Leyendo ${period} (mes ${n} de 12)…`)
        : undefined,
    });
    this.lastPendingAt = Date.now();
    if (period !== this.period) return; // cambió de año mientras leía
    this.pendingCount = items.filter((it) => isPastOrCurrentMonth(period, it.monthNN)).length;
  }

  /**
   * Refresco al volver el foco (cambios hechos desde el Explorador o la nube).
   * Liviano: relee solo el mes visible; los pendientes del año, solo si
   * pasaron PENDING_REFRESH_MIN_MS. Recargar (reload) relee todo.
   */
  private async refreshOnFocus(): Promise<void> {
    if (this.rootStatus !== "ready" || !this.period) return;
    try {
      await this.refreshMonth();
      this.refreshTick += 1;
      if (Date.now() - this.lastPendingAt >= PENDING_REFRESH_MIN_MS) {
        await this.refreshPending();
        await this.refreshReminders();
        this.pendingTick += 1;
      }
    } catch (e) {
      pushToast(e instanceof Error ? e.message : "No se pudo leer la carpeta.", "error");
    }
  }

  /** Cambia al mes/periodo actual (calendario), creando el cambio de vista necesario. */
  async goToCurrentMonth(): Promise<void> {
    const year = String(new Date().getFullYear());
    const monthNN = pad2(new Date().getMonth() + 1);
    if (!this.periods.includes(year)) {
      pushToast(`No existe el periodo ${year}. Créalo primero.`, "info");
      return;
    }
    await this.goTo(year, monthNN);
  }

  async setPeriod(p: string): Promise<void> {
    this.period = p;
    const { months } = await api.listMonths({ period: p });
    this.months = months;
    await this.refresh();
  }

  async setMonth(nn: string): Promise<void> {
    this.monthNN = nn;
    this.view = "dashboard";
    await this.refresh();
  }

  /**
   * Va a un año y mes a la vez, con un solo refresco. Cambiar primero el año y
   * después el mes mostraba un instante el mes equivocado (ej. Dic 2027 al pasar
   * de Dic 2026 a Ene 2027).
   */
  async goTo(period: string, monthNN: string): Promise<void> {
    const yearChanged = period !== this.period;
    this.period = period;
    this.monthNN = monthNN;
    this.view = "dashboard";
    if (yearChanged) this.months = (await api.listMonths({ period })).months;
    await this.refresh();
  }

  /**
   * Mes anterior/siguiente (‹ ›), cruzando de año. Si el año destino no
   * existe, deja pendingYear para que la UI ofrezca crearlo.
   */
  async stepMonth(delta: 1 | -1): Promise<void> {
    if (!this.period) return;
    let year = parseInt(this.period, 10);
    let month = parseInt(this.monthNN, 10) + delta;
    if (month < 1) { month = 12; year -= 1; }
    if (month > 12) { month = 1; year += 1; }
    const period = String(year);
    const monthNN = pad2(month);
    if (period !== this.period && !this.periods.includes(period)) {
      this.pendingYear = { year: period, monthNN };
      return;
    }
    await this.goTo(period, monthNN);
  }

  /** Confirmó crear el año al que se quería navegar. */
  async confirmPendingYear(withTemplate = false): Promise<void> {
    const pending = this.pendingYear;
    this.pendingYear = null;
    if (!pending) return;
    await this.createPeriod(pending.year, pending.monthNN, withTemplate);
  }

  /**
   * Crea un año con sus 12 meses y va a él: al mes indicado o, si no se indica,
   * al mes actual si es el año en curso y a Enero si no (para empezar a llenarlo).
   * Con `withTemplate` (y plantilla no vacía) crea también los recurrentes en los 12 meses.
   */
  async createPeriod(year: string, monthNN?: string, withTemplate = false): Promise<boolean> {
    const res = await api.createPeriod({ year });
    if (!res.ok) {
      pushToast(res.error ?? "No se pudo crear el periodo.", "error");
      return false;
    }
    let created = 0;
    if (withTemplate && this.recurring.length > 0) {
      const tpl = await api.applyTemplateToYear({ period: year });
      if (tpl.error) pushToast(`Año creado, pero no se pudo aplicar la plantilla: ${tpl.error}`, "error");
      created = tpl.created;
    }
    const { periods } = await api.listPeriods();
    this.periods = periods;
    const now = new Date();
    const target = monthNN ?? (year === String(now.getFullYear()) ? pad2(now.getMonth() + 1) : "01");
    await this.goTo(year, target);
    pushToast(
      created
        ? `Periodo ${year} creado con sus 12 meses y ${created} servicio(s) de la plantilla.`
        : `Periodo ${year} creado con sus 12 meses.`,
      "success",
    );
    return true;
  }

  /** Aplica la plantilla a los 12 meses del año seleccionado (solo crea lo que falte). */
  async applyTemplateToYear(): Promise<boolean> {
    const year = this.period;
    if (!year) return false;
    const { created, error } = await api.applyTemplateToYear({ period: year });
    if (error) {
      pushToast(error, "error");
      return false;
    }
    await this.refresh();
    pushToast(
      created ? `${created} servicio(s) creados en los 12 meses de ${year}.` : `Nada que crear: ${year} ya tenía la plantilla completa.`,
      "success",
    );
    return true;
  }
  /**
   * Renombra el año seleccionado. En Edge no hay move() para carpetas, así que
   * copia todo y borra la original: puede tardar; se muestra la pantalla de carga.
   */
  async renamePeriod(newYear: string): Promise<boolean> {
    const from = this.period;
    const to = newYear.trim();
    if (!from || to === from) return true;
    this.loadingStep = `Renombrando ${from} a ${to}…`;
    this.loading = true;
    try {
      const res = await api.renameEntry({ target: { kind: "period", period: from }, newName: to });
      if (!res.ok) {
        pushToast(res.error ?? "No se pudo renombrar el año.", "error");
        return false;
      }
      this.period = to;
      await this.loadAll();
      this.pendingTick += 1;
      pushToast(`Año ${from} renombrado a ${to}.`, "success");
      return true;
    } finally {
      this.loading = false;
    }
  }

  /** Elimina el año seleccionado con todos sus comprobantes (definitivo). */
  async deletePeriod(): Promise<boolean> {
    const year = this.period;
    if (!year) return false;
    this.loadingStep = `Eliminando ${year}…`;
    this.loading = true;
    try {
      const res = await api.deleteEntry({ target: { kind: "period", period: year } });
      if (!res.ok) {
        pushToast(res.error ?? "No se pudo eliminar el año.", "error");
        return false;
      }
      // loadAll elige el año más reciente que quede; si no queda ninguno, ninguno.
      this.period = "";
      this.months = [];
      this.view = "dashboard";
      await this.loadAll();
      this.pendingTick += 1;
      pushToast(`Año ${year} eliminado.`, "success");
      return true;
    } finally {
      this.loading = false;
    }
  }

  async createService(categoria: string | null, nombre: string): Promise<boolean> {
    const res = await api.createService({
      period: this.period,
      monthNN: this.monthNN,
      categoria,
      nombre,
    });
    if (!res.ok) {
      pushToast(res.error ?? "No se pudo crear el servicio.", "error");
      return false;
    }
    await this.refresh();
    pushToast("Servicio creado.", "success");
    return true;
  }

  async applyTemplate(): Promise<boolean> {
    if (this.recurring.length === 0) {
      pushToast("No hay servicios recurrentes definidos.", "info");
      return true;
    }
    const { created, error } = await api.applyTemplate({
      period: this.period,
      monthNN: this.monthNN,
    });
    if (error) {
      pushToast(error, "error");
      return false;
    }
    await this.refresh();
    pushToast(created ? `${created} servicio(s) creado(s).` : "Nada que crear (ya existían).",
      "success");
    return true;
  }

  async copyPreviousMonth(): Promise<boolean> {
    const { created, from, error } = await api.copyPreviousMonth({
      period: this.period,
      monthNN: this.monthNN,
    });
    if (error) {
      pushToast(error, "error");
      return false;
    }
    if (!from) {
      const prev = previousMonth(this.period, this.monthNN);
      pushToast(`${MONTH_NAMES[Number(prev.monthNN) - 1]} ${prev.period} no tiene servicios para copiar.`, "info");
      return true;
    }
    await this.refresh();
    pushToast(
      created ? `${created} servicio(s) copiados desde ${from}.` : `Nada nuevo desde ${from}.`,
      "success",
    );
    return true;
  }

  async saveRecurring(services: RecurringService[]): Promise<void> {
    const res = await api.setRecurring({ services });
    if (!res.ok) return pushToast(res.error ?? "No se pudo guardar.", "error");
    this.recurring = services;
    pushToast("Servicios recurrentes guardados.", "success");
  }

  /** true si (categoría, nombre) ya está en la plantilla (sin distinguir mayúsculas). */
  isRecurring(s: { categoria: string | null; nombre: string }): boolean {
    return this.recurring.some((r) => sameService(r, s));
  }

  /**
   * Agrega (index = null) o edita un recurrente y su día de pago. El día se guarda
   * en la carpeta del nombre resultante; si se renombró, el nombre viejo conserva
   * el suyo (las carpetas existentes siguen usándolo). Devuelve false si falló.
   */
  async upsertRecurring(
    index: number | null,
    entry: RecurringService,
    dueDay: number | null,
  ): Promise<boolean> {
    const clean: RecurringService = {
      categoria: entry.categoria?.trim() ? entry.categoria.trim() : null,
      nombre: entry.nombre.trim(),
    };
    const nameError = validateName(clean.nombre);
    if (nameError) return pushToast(nameError, "error"), false;
    if (clean.categoria) {
      const catError = validateName(clean.categoria);
      if (catError) return pushToast(`Categoría: ${catError}`, "error"), false;
    }
    if (this.recurring.some((r, i) => i !== index && sameService(r, clean))) {
      return pushToast(`«${composeService(clean.categoria, clean.nombre)}» ya está en la plantilla.`, "error"), false;
    }
    const list = [...this.recurring];
    if (index === null) list.push(clean);
    else list[index] = clean;
    const res = await api.setRecurring({ services: list });
    if (!res.ok) return pushToast(res.error ?? "No se pudo guardar.", "error"), false;
    this.recurring = list;
    const folder = composeService(clean.categoria, clean.nombre);
    if ((this.dueDays[folder] ?? null) !== dueDay) await this.setDueDay(folder, dueDay);
    pushToast(index === null ? `«${folder}» agregado a recurrentes.` : `«${folder}» actualizado.`, "success");
    return true;
  }

  /** ¿Alguna carpeta de algún mes usa este nombre de servicio? (decide si se conserva su día de pago). */
  async isServiceFolderUsed(folder: string): Promise<boolean> {
    return (await api.isServiceFolderUsed({ folder })).used;
  }

  /**
   * Quita un recurrente de la plantilla. No toca carpetas ni comprobantes. Su día
   * de pago se conserva si alguna carpeta lo usa; si no, se borra (quedaría sin efecto).
   */
  async removeRecurring(index: number): Promise<boolean> {
    const entry = this.recurring[index];
    if (!entry) return false;
    const folder = composeService(entry.categoria, entry.nombre);
    const list = this.recurring.filter((_, i) => i !== index);
    const res = await api.setRecurring({ services: list });
    if (!res.ok) return pushToast(res.error ?? "No se pudo guardar.", "error"), false;
    this.recurring = list;
    let dayRemoved = false;
    if (this.dueDays[folder] !== undefined && !(await this.isServiceFolderUsed(folder))) {
      dayRemoved = await this.setDueDay(folder, null);
    }
    pushToast(`«${folder}» quitado de recurrentes${dayRemoved ? " y su día de pago" : ""}.`, "success");
    return true;
  }

  /** «+ Agregar a recurrentes» desde un servicio del mes (conserva su día de pago). */
  async promoteToRecurring(s: ServiceInfo): Promise<boolean> {
    if (this.isRecurring(s)) return true;
    return this.upsertRecurring(null, { categoria: s.categoria, nombre: s.nombre }, this.dueDays[s.folder] ?? null);
  }
}

export const app = new AppStore();
export { MONTH_NAMES, pad2 };
