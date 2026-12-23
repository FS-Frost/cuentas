<script lang="ts">
  // Plantilla de servicios recurrentes como tabla. Agregar/editar en un modal
  // (guarda al confirmar); quitar pide confirmación y no toca carpetas,
  // comprobantes ni el día de pago.
  import { app } from "../store.svelte";
  import type { RecurringService } from "../domain/types";
  import { composeService } from "../domain/naming";
  import { NONE, type Column, type Filters, type SortState } from "../table";
  import ServiceTable from "./ServiceTable.svelte";
  import Modal from "./Modal.svelte";
  import ConfirmModal from "./ConfirmModal.svelte";
  import Icon from "./Icon.svelte";

  /** Fila de la tabla: el recurrente + su posición en la plantilla. */
  type Row = RecurringService & { index: number; folder: string };

  const rows = $derived<Row[]>(
    app.recurring.map((r, index) => ({ ...r, index, folder: composeService(r.categoria, r.nombre) })),
  );

  const columns: Column<Row>[] = [
    { key: "tipo", label: "Tipo", filter: "select", value: (r) => r.categoria ?? NONE, sort: (r) => r.categoria ?? "" },
    { key: "servicio", label: "Servicio", filter: "text", text: (r) => `${r.categoria ?? ""} ${r.nombre}`, sort: (r) => r.nombre },
    { key: "dia", label: "Día de pago", sort: (r) => app.dueDays[r.folder] ?? 99 },
    { key: "acciones", label: "" },
  ];

  const byName = (a: Row, b: Row) =>
    (a.categoria ?? "").localeCompare(b.categoria ?? "", "es", { sensitivity: "base" }) ||
    a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" });

  const optionLabel = (_key: string, value: string) => (value === NONE ? "Sin categoría" : value);

  // ---- Modal agregar/editar ----
  let editing = $state<{ index: number | null; categoria: string; nombre: string; dueDay: string } | null>(null);
  let saving = $state(false);

  function openNew() {
    editing = { index: null, categoria: "", nombre: "", dueDay: "" };
  }

  function openEdit(r: Row) {
    editing = {
      index: r.index,
      categoria: r.categoria ?? "",
      nombre: r.nombre,
      dueDay: String(app.dueDays[r.folder] ?? ""),
    };
  }

  const dayValid = $derived(!editing || editing.dueDay.trim() === "" || /^(?:[1-9]|[12]\d|3[01])$/.test(editing.dueDay.trim()));
  const canSave = $derived(!!editing && editing.nombre.trim() !== "" && dayValid && !saving);

  async function submit() {
    if (!editing || !canSave) return;
    saving = true;
    try {
      const day = editing.dueDay.trim() === "" ? null : Number(editing.dueDay.trim());
      const ok = await app.upsertRecurring(
        editing.index,
        { categoria: editing.categoria, nombre: editing.nombre },
        day,
      );
      if (ok) editing = null;
    } finally {
      saving = false;
    }
  }

  // ---- Quitar ----
  let removing = $state<Row | null>(null);
  /** ¿Alguna carpeta usa ese nombre? null mientras se revisa. Decide si se borra el día de pago. */
  let removingUsed = $state<boolean | null>(null);

  function askRemove(r: Row) {
    removing = r;
    removingUsed = null;
    const folder = r.folder;
    void app.isServiceFolderUsed(folder).then((used) => {
      // Comparar por carpeta: `removing` es un proxy de $state, nunca === r.
      if (removing?.folder === folder) removingUsed = used;
    });
  }

  const removeMessage = $derived.by(() => {
    if (!removing) return "";
    const base = `¿Quitar «${removing.folder}» de la plantilla? No borra carpetas ni comprobantes; solo deja de crearse con «Aplicar plantilla».`;
    const day = app.dueDays[removing.folder];
    if (day === undefined) return base;
    if (removingUsed === null) return `${base} Revisando si alguna carpeta usa «${removing.folder}»…`;
    return removingUsed
      ? `${base} Su día de pago (día ${day}) se conserva porque hay carpetas «${removing.folder}» en tus meses.`
      : `${base} Ninguna carpeta usa «${removing.folder}», así que también se borra su día de pago (día ${day}).`;
  });

  let filters = $state<Filters>({});
  let sort = $state<SortState>(null);

  const inputClass = "w-full rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm";
</script>

<div class="mx-auto flex max-w-3xl flex-col gap-4 p-5">
  <div class="flex flex-wrap items-start justify-between gap-3">
    <div>
      <h2 class="mb-1 text-xl font-semibold text-slate-800 dark:text-slate-100">Servicios recurrentes</h2>
      <p class="text-sm text-slate-500 dark:text-slate-400">
        Tus cuentas habituales. Con «Aplicar plantilla» de cada mes se crean las carpetas que falten.
      </p>
    </div>
    <button class="rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700" onclick={openNew}>
      + Recurrente
    </button>
  </div>

  {#if rows.length === 0}
    <div class="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 p-8 text-center text-slate-500 dark:text-slate-400">
      <Icon name="calendar" class="h-8 w-8" />
      Aún no hay servicios recurrentes. Agrégalos con «+ Recurrente» o desde el panel de un servicio («+ Agregar a recurrentes»).
    </div>
  {:else}
    <ServiceTable
      {rows}
      {columns}
      bind:filters
      bind:sort
      fallback={byName}
      rowKey={(r) => r.folder}
      onRowClick={openEdit}
      {optionLabel}
    >
      {#snippet cell(r, col)}
        {#if col.key === "tipo"}
          {#if r.categoria}
            <span class="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">{r.categoria}</span>
          {:else}
            <span class="text-slate-400 dark:text-slate-500">—</span>
          {/if}
        {:else if col.key === "servicio"}
          <span class="font-medium text-slate-800 dark:text-slate-100">{r.nombre}</span>
        {:else if col.key === "dia"}
          {#if app.dueDays[r.folder] !== undefined}
            <span class="text-slate-600 dark:text-slate-300">día {app.dueDays[r.folder]}</span>
          {:else}
            <span class="text-slate-400 dark:text-slate-500">—</span>
          {/if}
        {:else}
          <div class="flex justify-end">
            <button
              class="rounded-md p-1.5 text-slate-400 dark:text-slate-500 hover:bg-rose-100 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400"
              onclick={(e) => {
                e.stopPropagation(); // no abrir el modal de edición
                askRemove(r);
              }}
              aria-label="Quitar {r.folder} de recurrentes"
              title="Quitar de recurrentes"
            ><Icon name="trash" class="h-4 w-4" /></button>
          </div>
        {/if}
      {/snippet}
    </ServiceTable>
  {/if}
</div>

{#if editing}
  <Modal title={editing.index === null ? "Nuevo servicio recurrente" : "Editar servicio recurrente"} onClose={() => (editing = null)}>
    <label class="mb-1 block text-sm text-slate-500 dark:text-slate-400" for="rec-cat">Categoría (opcional)</label>
    <input id="rec-cat" class="{inputClass} mb-3" placeholder="ej. Depto, Casa" bind:value={editing.categoria} />
    <label class="mb-1 block text-sm text-slate-500 dark:text-slate-400" for="rec-nom">Nombre</label>
    <input id="rec-nom" class="{inputClass} mb-3" placeholder="ej. Aguas Andinas" bind:value={editing.nombre} />
    <label class="mb-1 block text-sm text-slate-500 dark:text-slate-400" for="rec-dia">Día de pago (1-31, opcional)</label>
    <input
      id="rec-dia"
      class="{inputClass} {dayValid ? '' : '!border-rose-500'}"
      inputmode="numeric"
      placeholder="—"
      value={editing.dueDay}
      oninput={(e) => editing && (editing.dueDay = (e.currentTarget as HTMLInputElement).value)}
      onkeydown={(e) => e.key === "Enter" && submit()}
    />
    {#if !dayValid}
      <p class="mt-1 text-xs text-rose-600 dark:text-rose-400">Debe ser un número entre 1 y 31.</p>
    {/if}
    {#snippet footer()}
      <button class="rounded-md px-3 py-1.5 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800" onclick={() => (editing = null)}>Cancelar</button>
      <button class="rounded-md bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700 disabled:opacity-50" onclick={submit} disabled={!canSave}>
        {editing?.index === null ? "Agregar" : "Guardar"}
      </button>
    {/snippet}
  </Modal>
{/if}

{#if removing}
  <ConfirmModal
    title="Quitar de recurrentes"
    message={removeMessage}
    confirmLabel="Quitar"
    danger
    onConfirm={async () => {
      if (removing && (await app.removeRecurring(removing.index))) removing = null;
    }}
    onCancel={() => (removing = null)}
  />
{/if}
