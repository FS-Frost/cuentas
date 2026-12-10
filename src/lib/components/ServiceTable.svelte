<script lang="ts" generics="T">
  // Tabla con filtro por columna (selección o texto) y orden al hacer clic en
  // el encabezado. La lógica pura vive en src/lib/table.ts.
  import type { Snippet } from "svelte";
  import {
    applyFilters,
    hasActiveFilters,
    nextSort,
    selectOptions,
    sortRows,
    type Column,
    type Filters,
    type SortState,
  } from "../table";
  import Icon from "./Icon.svelte";

  let {
    rows,
    columns,
    filters = $bindable(),
    sort = $bindable(),
    fallback,
    rowKey,
    onRowClick,
    cell,
    optionLabel = (_key: string, value: string) => value,
    rowClass = () => "",
  }: {
    rows: T[];
    columns: Column<T>[];
    filters: Filters;
    sort: SortState;
    /** Orden por defecto y de desempate. */
    fallback: (a: T, b: T) => number;
    rowKey: (row: T) => string;
    onRowClick: (row: T) => void;
    cell: Snippet<[T, Column<T>]>;
    /** Etiqueta visible de una opción de un filtro de selección. */
    optionLabel?: (key: string, value: string) => string;
    rowClass?: (row: T) => string;
  } = $props();

  const visible = $derived(sortRows(applyFilters(rows, columns, filters), columns, sort, fallback));
  const filtered = $derived(hasActiveFilters(filters));

  function options(col: Column<T>) {
    const opts = selectOptions(rows, col, (v) => optionLabel(col.key, v));
    // Un filtro activo que este conjunto no tiene sigue visible (ej. "Depto"
    // en un mes sin servicios Depto) para que se entienda por qué no hay filas.
    const current = filters[col.key] ?? "";
    if (current && !opts.some((o) => o.value === current)) {
      opts.push({ value: current, label: optionLabel(col.key, current) });
    }
    return opts;
  }

  function setFilter(key: string, value: string) {
    filters = { ...filters, [key]: value };
  }

  export function clearFilters() {
    filters = {};
  }

  const inputClass =
    "w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-normal text-slate-700 dark:text-slate-200";
</script>

<div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
  <table class="w-full text-left text-sm">
    <thead class="border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60">
      <tr>
        {#each columns as col (col.key)}
          {@const active = sort?.key === col.key}
          <th class="px-3 pt-2 pb-1 align-bottom font-semibold text-slate-600 dark:text-slate-300">
            {#if col.sort}
              <button
                class="flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                onclick={() => (sort = nextSort(sort, col.key))}
                aria-label="Ordenar por {col.label}"
                title="Ordenar por {col.label}"
              >
                {col.label}
                {#if active}
                  <Icon name="chevron-down" class="h-3.5 w-3.5 {sort?.dir === 'asc' ? 'rotate-180' : ''}" />
                {/if}
              </button>
            {:else}
              {col.label}
            {/if}
          </th>
        {/each}
      </tr>
      <tr>
        {#each columns as col (col.key)}
          <th class="px-3 pb-2">
            {#if col.filter === "select"}
              <select
                class="{inputClass} {filters[col.key] ? '!border-blue-500 ring-1 ring-blue-500' : ''}"
                value={filters[col.key] ?? ""}
                onchange={(e) => setFilter(col.key, (e.currentTarget as HTMLSelectElement).value)}
                aria-label="Filtrar {col.label}"
              >
                <option value="">Todos</option>
                {#each options(col) as o (o.value)}
                  <option value={o.value}>{o.label}</option>
                {/each}
              </select>
            {:else if col.filter === "text"}
              <input
                class="{inputClass} {filters[col.key] ? '!border-blue-500 ring-1 ring-blue-500' : ''}"
                type="search"
                placeholder="Filtrar…"
                value={filters[col.key] ?? ""}
                oninput={(e) => setFilter(col.key, (e.currentTarget as HTMLInputElement).value)}
                aria-label="Filtrar {col.label}"
              />
            {/if}
          </th>
        {/each}
      </tr>
    </thead>
    <tbody>
      {#each visible as row (rowKey(row))}
        <tr
          class="cursor-pointer border-b border-slate-100 dark:border-slate-800 last:border-b-0 hover:bg-slate-50 dark:hover:bg-slate-800 {rowClass(row)}"
          onclick={() => onRowClick(row)}
          onkeydown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onRowClick(row))}
          tabindex="0"
          role="button"
        >
          {#each columns as col (col.key)}
            <td class="px-3 py-2">{@render cell(row, col)}</td>
          {/each}
        </tr>
      {:else}
        <tr>
          <td colspan={columns.length} class="px-3 py-8 text-center text-slate-500 dark:text-slate-400">
            {#if filtered}
              Ningún servicio coincide con los filtros ·
              <button class="font-medium text-blue-600 dark:text-blue-400 hover:underline" onclick={clearFilters}>Limpiar</button>
            {:else}
              Sin filas.
            {/if}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>
