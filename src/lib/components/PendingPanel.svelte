<script lang="ts">
  import { app, MONTH_NAMES } from "../store.svelte";
  import { api } from "../api";
  import type { PendingItem } from "../domain/types";
  import { NONE, type Column } from "../table";
  import { daysBetween, dueDateFor, isoDay, isPastOrCurrentMonth, lateLabel } from "../reminders";
  import ServiceTable from "./ServiceTable.svelte";
  import Icon from "./Icon.svelte";

  let { onGoto }: { onGoto: (monthNN: string, folder: string) => void } = $props();

  let items = $state<PendingItem[]>([]);
  let loading = $state(true);

  async function load() {
    loading = true;
    const res = await api.listPending({ period: app.period });
    // Solo el mes actual y los anteriores (misma regla que la insignia de la barra).
    items = res.items.filter((it) => isPastOrCurrentMonth(app.period, it.monthNN));
    loading = false;
  }

  $effect(() => {
    // Reacciona al periodo seleccionado y a refrescos externos (foco, Recargar).
    void app.period;
    void app.pendingTick;
    void load();
  });

  const columns: Column<PendingItem>[] = [
    {
      key: "mes",
      label: "Mes",
      filter: "select",
      value: (it) => it.monthNN,
      sort: (it) => Number(it.monthNN),
    },
    {
      key: "tipo",
      label: "Tipo",
      filter: "select",
      value: (it) => it.categoria ?? NONE,
      sort: (it) => it.categoria ?? "",
    },
    {
      key: "servicio",
      label: "Servicio",
      filter: "text",
      text: (it) => `${it.categoria ?? ""} ${it.nombre}`,
      sort: (it) => it.nombre,
    },
    {
      key: "vence",
      label: "Vence",
      // Por días de atraso: descendente = más atrasada primero (sin día de pago, al final).
      sort: (it) => lateness(it) ?? -9999,
    },
  ];

  /** Días de atraso (negativo si aún no vence); null sin día de pago. */
  function lateness(it: PendingItem): number | null {
    const day = app.dueDays[it.folder];
    if (day === undefined) return null;
    return daysBetween(dueDateFor(app.period, it.monthNN, day), isoDay(new Date()));
  }

  const futureYear = $derived(Number(app.period) > new Date().getFullYear());

  // Orden por defecto: por mes y luego por nombre.
  const byMonthThenName = (a: PendingItem, b: PendingItem) =>
    a.monthNN.localeCompare(b.monthNN) ||
    a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" });

  function optionLabel(key: string, value: string): string {
    if (key === "mes") return `${value} · ${MONTH_NAMES[Number(value) - 1] ?? ""}`;
    return value === NONE ? "Sin categoría" : value;
  }
</script>

<div class="flex flex-col gap-4 p-5">
  <div>
    <h2 class="mb-1 text-xl font-semibold text-slate-800 dark:text-slate-100">
      Pendientes <span class="text-slate-400 dark:text-slate-500">{app.period}</span>
    </h2>
    <p class="text-sm text-slate-500 dark:text-slate-400">Servicios sin comprobante, del mes actual hacia atrás.</p>
  </div>

  {#if loading}
    <p class="text-slate-400 dark:text-slate-500">Cargando…</p>
  {:else if futureYear}
    <div class="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 p-8 text-center text-slate-500 dark:text-slate-400">
      <Icon name="calendar" class="h-8 w-8" />
      {app.period} aún no empieza: no hay pendientes.
    </div>
  {:else if items.length === 0}
    <div class="flex flex-col items-center gap-2 rounded-xl border border-dashed border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 p-8 text-center text-emerald-600 dark:text-emerald-400">
      <Icon name="check-circle" class="h-8 w-8" />
      No hay servicios pendientes en {app.period}.
    </div>
  {:else}
    <ServiceTable
      rows={items}
      {columns}
      bind:filters={app.pendingFilters}
      bind:sort={app.pendingSort}
      fallback={byMonthThenName}
      rowKey={(it) => it.monthNN + "/" + it.folder}
      onRowClick={(it) => onGoto(it.monthNN, it.folder)}
      {optionLabel}
    >
      {#snippet cell(it, col)}
        {#if col.key === "mes"}
          <span class="tabular-nums text-slate-600 dark:text-slate-300">{it.monthNN} · {it.monthName}</span>
        {:else if col.key === "tipo"}
          {#if it.categoria}
            <span class="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">{it.categoria}</span>
          {:else}
            <span class="text-slate-400 dark:text-slate-500">—</span>
          {/if}
        {:else if col.key === "servicio"}
          <span class="font-medium text-slate-800 dark:text-slate-100">{it.nombre}</span>
        {:else}
          {@const late = lateness(it)}
          {#if late === null}
            <span class="text-slate-400 dark:text-slate-500">—</span>
          {:else if late >= 0}
            <span class="font-semibold text-red-700 dark:text-red-300">{lateLabel(late)}</span>
          {:else}
            <span class="text-slate-500 dark:text-slate-400">día {app.dueDays[it.folder]}</span>
          {/if}
        {/if}
      {/snippet}
    </ServiceTable>
  {/if}
</div>
