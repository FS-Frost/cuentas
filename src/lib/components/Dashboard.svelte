<script lang="ts">
  import { app } from "../store.svelte";
  import type { ServiceInfo } from "../domain/types";
  import ServiceTable from "./ServiceTable.svelte";
  import Icon from "./Icon.svelte";
  import ConfirmModal from "./ConfirmModal.svelte";
  import { applyFilters, hasActiveFilters, NONE, type Column } from "../table";
  import { daysBetween, dueDateFor, isoDay, lateLabel } from "../reminders";

  /** Atraso (días) de un servicio sin pagar con día de pago; null si no aplica. */
  function lateness(s: ServiceInfo): number | null {
    const day = app.dueDays[s.folder];
    if (day === undefined || s.paid) return null;
    return daysBetween(dueDateFor(app.period, app.monthNN, day), isoDay(new Date()));
  }

  let {
    onOpenService,
    onNewService,
  }: {
    onOpenService: (s: ServiceInfo) => void;
    onNewService: () => void;
  } = $props();

  const columns: Column<ServiceInfo>[] = [
    {
      key: "estado",
      label: "Estado",
      filter: "select",
      value: (s) => (s.paid ? "paid" : "pending"),
      sort: (s) => Number(s.paid),
    },
    {
      key: "tipo",
      label: "Tipo",
      filter: "select",
      value: (s) => s.categoria ?? NONE,
      sort: (s) => s.categoria ?? "",
    },
    {
      key: "servicio",
      label: "Servicio",
      filter: "text",
      text: (s) => `${s.categoria ?? ""} ${s.nombre}`,
      sort: (s) => s.nombre,
    },
    {
      key: "vence",
      label: "Vence",
      // Sin día de pago al final del orden.
      sort: (s) => app.dueDays[s.folder] ?? 99,
    },
    { key: "comprobantes", label: "Comprobantes", sort: (s) => s.fileCount },
  ];

  // Orden por defecto: pendientes primero, luego por nombre.
  const byPendingThenName = (a: ServiceInfo, b: ServiceInfo) =>
    Number(a.paid) - Number(b.paid) ||
    a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" });

  function optionLabel(key: string, value: string): string {
    if (key === "estado") return value === "paid" ? "Pagado" : "Pendiente";
    return value === NONE ? "Sin categoría" : value;
  }

  const filtered = $derived(hasActiveFilters(app.monthFilters));
  const shown = $derived(applyFilters(app.services, columns, app.monthFilters).length);

  let pendingAction = $state<"applyTemplate" | "copyPreviousMonth" | null>(null);

  function onApplyTemplateClick() {
    if (app.recurring.length === 0) {
      app.applyTemplate();
      return;
    }
    pendingAction = "applyTemplate";
  }
</script>

<div class="flex flex-col gap-4 p-5">
  <!-- Encabezado del mes -->
  <div class="flex flex-wrap items-center justify-between gap-3">
    <div>
      <h2 class="text-xl font-semibold text-slate-800 dark:text-slate-100">
        {app.monthName}
        <span class="text-slate-400 dark:text-slate-500">{app.period}</span>
      </h2>
      <p class="text-sm text-slate-500 dark:text-slate-400">
        {app.summary.pagados} pagados · {app.summary.pendientes} pendientes ·
        {#if filtered}
          <span class="font-medium text-blue-600 dark:text-blue-400">mostrando {shown} de {app.summary.total} servicios</span>
          · <button class="text-blue-600 dark:text-blue-400 hover:underline" onclick={() => (app.monthFilters = {})}>Limpiar filtros</button>
        {:else}
          {app.summary.total} servicios
        {/if}
      </p>
    </div>
    <div class="flex flex-wrap gap-2">
      <button
        class="rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
        onclick={onNewService}
      >+ Servicio</button>
      <button
        class="rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        onclick={onApplyTemplateClick}
        title="Crea las carpetas de tus servicios recurrentes que falten"
      >Aplicar plantilla</button>
      <button
        class="rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        onclick={() => (pendingAction = "copyPreviousMonth")}
        title="Copia las carpetas de servicio del mes anterior"
      >Copiar mes anterior</button>
    </div>
  </div>

  <!-- Tabla de servicios -->
  {#if app.services.length === 0}
    <div
      class="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 bg-white/50 p-10 text-center text-slate-400 dark:text-slate-500"
    >
      <Icon name="folder" class="h-8 w-8" />
      <p>No hay servicios en este mes.</p>
      <p class="text-sm">
        Crea uno, aplica tu plantilla de recurrentes o copia el mes anterior.
      </p>
    </div>
  {:else}
    <ServiceTable
      rows={app.services}
      {columns}
      bind:filters={app.monthFilters}
      bind:sort={app.monthSort}
      fallback={byPendingThenName}
      rowKey={(s) => s.folder}
      onRowClick={onOpenService}
      {optionLabel}
    >
      {#snippet cell(s, col)}
        {#if col.key === "estado"}
          <span
            class="inline-block rounded-full px-2 py-0.5 text-xs font-semibold {s.paid
              ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
              : 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'}"
          >{s.paid ? "Pagado" : "Pendiente"}</span>
        {:else if col.key === "tipo"}
          {#if s.categoria}
            <span class="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">{s.categoria}</span>
          {:else}
            <span class="text-slate-400 dark:text-slate-500">—</span>
          {/if}
        {:else if col.key === "servicio"}
          <span class="font-medium text-slate-800 dark:text-slate-100">{s.nombre}</span>
        {:else if col.key === "vence"}
          {@const late = lateness(s)}
          {#if app.dueDays[s.folder] === undefined}
            <span class="text-slate-400 dark:text-slate-500">—</span>
          {:else if late !== null && late >= 0}
            <span class="font-semibold text-red-700 dark:text-red-300">{lateLabel(late)}</span>
          {:else}
            <span class="text-slate-500 dark:text-slate-400">día {app.dueDays[s.folder]}</span>
          {/if}
        {:else}
          <span class="tabular-nums text-slate-500 dark:text-slate-400">{s.fileCount}</span>
        {/if}
      {/snippet}
    </ServiceTable>
  {/if}
</div>

{#if pendingAction === "applyTemplate"}
  <ConfirmModal
    title="Aplicar plantilla"
    message="¿Aplicar la plantilla de servicios recurrentes a este mes? Se crearán las carpetas de los servicios que falten; los servicios que ya existan no se modificarán."
    confirmLabel="Aplicar"
    onConfirm={async () => {
      if (await app.applyTemplate()) pendingAction = null;
    }}
    onCancel={() => (pendingAction = null)}
  />
{:else if pendingAction === "copyPreviousMonth"}
  <ConfirmModal
    title="Copiar mes anterior"
    message="¿Copiar los servicios del mes anterior a este mes? Se crearán las carpetas que falten a partir del mes previo; los servicios que ya existan no se modificarán."
    confirmLabel="Copiar"
    onConfirm={async () => {
      if (await app.copyPreviousMonth()) pendingAction = null;
    }}
    onCancel={() => (pendingAction = null)}
  />
{/if}
