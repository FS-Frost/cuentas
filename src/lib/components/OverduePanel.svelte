<script lang="ts">
  // Vencidas de todos los años: servicios sin pagar cuyo día de pago ya llegó.
  import { app, MONTH_NAMES } from "../store.svelte";
  import { lateLabel, type OverdueItem } from "../reminders";
  import { NONE, type Column } from "../table";
  import ServiceTable from "./ServiceTable.svelte";
  import Icon from "./Icon.svelte";

  let { onGoto }: { onGoto: (period: string, monthNN: string, folder: string) => void } = $props();

  const columns: Column<OverdueItem>[] = [
    { key: "anio", label: "Año", filter: "select", value: (it) => it.period, sort: (it) => Number(it.period) },
    { key: "mes", label: "Mes", filter: "select", value: (it) => it.monthNN, sort: (it) => Number(it.monthNN) },
    { key: "tipo", label: "Tipo", filter: "select", value: (it) => it.categoria ?? NONE, sort: (it) => it.categoria ?? "" },
    {
      key: "servicio",
      label: "Servicio",
      filter: "text",
      text: (it) => `${it.categoria ?? ""} ${it.nombre}`,
      sort: (it) => it.nombre,
    },
    { key: "vencio", label: "Venció", sort: (it) => it.daysLate },
  ];

  // Orden por defecto: la más atrasada primero.
  const byLate = (a: OverdueItem, b: OverdueItem) =>
    b.daysLate - a.daysLate || a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" });

  function optionLabel(key: string, value: string): string {
    if (key === "mes") return `${value} · ${MONTH_NAMES[Number(value) - 1] ?? ""}`;
    return value === NONE ? "Sin categoría" : value;
  }
</script>

<div class="flex flex-col gap-4 p-5">
  <div>
    <h2 class="mb-1 text-xl font-semibold text-slate-800 dark:text-slate-100">Vencidas</h2>
    <p class="text-sm text-slate-500 dark:text-slate-400">
      Servicios sin comprobante cuyo día de pago ya llegó, de cualquier año. Sube el comprobante para quitarlos.
    </p>
  </div>

  {#if app.overdue.length === 0}
    <div class="flex flex-col items-center gap-2 rounded-xl border border-dashed border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 p-8 text-center text-emerald-600 dark:text-emerald-400">
      <Icon name="check-circle" class="h-8 w-8" />
      No hay cuentas vencidas.
    </div>
  {:else}
    <ServiceTable
      rows={app.overdue}
      {columns}
      bind:filters={app.overdueFilters}
      bind:sort={app.overdueSort}
      fallback={byLate}
      rowKey={(it) => `${it.period}/${it.monthNN}/${it.folder}`}
      onRowClick={(it) => onGoto(it.period, it.monthNN, it.folder)}
      {optionLabel}
    >
      {#snippet cell(it, col)}
        {#if col.key === "anio"}
          <span class="tabular-nums text-slate-600 dark:text-slate-300">{it.period}</span>
        {:else if col.key === "mes"}
          <span class="tabular-nums text-slate-600 dark:text-slate-300">{it.monthNN} · {MONTH_NAMES[Number(it.monthNN) - 1]}</span>
        {:else if col.key === "tipo"}
          {#if it.categoria}
            <span class="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">{it.categoria}</span>
          {:else}
            <span class="text-slate-400 dark:text-slate-500">—</span>
          {/if}
        {:else if col.key === "servicio"}
          <span class="font-medium text-slate-800 dark:text-slate-100">{it.nombre}</span>
        {:else}
          <span class="font-semibold text-red-700 dark:text-red-300">{lateLabel(it.daysLate)}</span>
        {/if}
      {/snippet}
    </ServiceTable>
  {/if}
</div>
