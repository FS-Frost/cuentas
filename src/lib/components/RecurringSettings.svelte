<script lang="ts">
  import { app } from "../store.svelte";
  import type { RecurringService } from "../domain/types";
  import Icon from "./Icon.svelte";
  import { composeService } from "../domain/naming";
  import { pushToast } from "../toast.svelte";

  // Copia editable local; el día de pago vive en app.dueDays (por carpeta).
  type Row = RecurringService & { dueDay: string };
  const toRow = (r: RecurringService): Row => ({
    ...r,
    dueDay: String(app.dueDays[composeService(r.categoria, r.nombre)] ?? ""),
  });
  let rows = $state<Row[]>(app.recurring.map(toRow));

  function addRow() {
    rows.push({ categoria: null, nombre: "", dueDay: "" });
  }

  function removeRow(i: number) {
    rows.splice(i, 1);
  }

  async function save() {
    const cleaned = rows
      .map((r) => ({
        categoria: r.categoria?.trim() ? r.categoria.trim() : null,
        nombre: r.nombre.trim(),
        dueDay: r.dueDay.trim(),
      }))
      .filter((r) => r.nombre.length > 0);
    const bad = cleaned.find((r) => r.dueDay !== "" && !/^(?:[1-9]|[12]\d|3[01])$/.test(r.dueDay));
    if (bad) {
      pushToast(`Día de pago de «${bad.nombre}»: debe ser un número entre 1 y 31.`, "error");
      return;
    }
    await app.saveRecurring(cleaned.map(({ categoria, nombre }) => ({ categoria, nombre })));
    for (const r of cleaned) {
      const folder = composeService(r.categoria, r.nombre);
      const day = r.dueDay === "" ? null : Number(r.dueDay);
      if ((app.dueDays[folder] ?? null) !== day) await app.setDueDay(folder, day);
    }
    rows = cleaned.map((r) => ({ ...r }));
  }
</script>

<div class="mx-auto max-w-2xl p-5">
  <h2 class="mb-1 text-xl font-semibold text-slate-800 dark:text-slate-100">Servicios recurrentes</h2>
  <p class="mb-4 text-sm text-slate-500 dark:text-slate-400">
    Tus cuentas habituales. Con el botón “Aplicar plantilla” de cada mes se crean
    las carpetas de estos servicios que falten.
  </p>

  <div class="flex flex-col gap-2">
    {#each rows as row, i (i)}
      <div class="flex items-center gap-2">
        <input
          class="w-40 rounded-md border border-slate-300 dark:border-slate-600 px-2 py-1.5 text-sm"
          placeholder="Categoría (opcional)"
          value={row.categoria ?? ""}
          oninput={(e) => (rows[i].categoria = (e.currentTarget as HTMLInputElement).value)}
        />
        <input
          class="flex-1 rounded-md border border-slate-300 dark:border-slate-600 px-2 py-1.5 text-sm"
          placeholder="Nombre del servicio"
          bind:value={rows[i].nombre}
        />
        <input
          class="w-24 rounded-md border border-slate-300 dark:border-slate-600 px-2 py-1.5 text-sm"
          type="number"
          min="1"
          max="31"
          placeholder="Día pago"
          title="Día de pago (1-31) de cada mes; vacío = sin recordatorio"
          aria-label="Día de pago"
          value={rows[i].dueDay}
          oninput={(e) => (rows[i].dueDay = (e.currentTarget as HTMLInputElement).value)}
        />
        <button
          class="rounded-md px-2 py-1.5 text-slate-400 dark:text-slate-500 hover:bg-rose-100 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400"
          onclick={() => removeRow(i)}
          aria-label="Quitar"
        ><Icon name="trash" class="h-4 w-4" /></button>
      </div>
    {/each}
  </div>

  <div class="mt-4 flex gap-2">
    <button
      class="rounded-md border border-slate-300 dark:border-slate-600 px-3 py-1.5 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
      onclick={addRow}
    >+ Agregar fila</button>
    <button
      class="rounded-md bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700"
      onclick={save}
    >Guardar</button>
  </div>

  {#if rows.length === 0}
    <p class="mt-4 text-sm text-slate-400 dark:text-slate-500">
      Aún no defines servicios recurrentes. Agrega tus cuentas habituales (luz, agua, gas…).
    </p>
  {/if}
</div>
