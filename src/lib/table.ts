// Filtro y orden de tablas (ServiceTable). Puro: sin Svelte ni navegador,
// testeado en tests/table.test.ts.

/** Valor de una fila sin categoría en filtros de selección ("Sin categoría"). */
export const NONE = "__none__";

export interface Column<T> {
  key: string;
  label: string;
  /** "select": opciones exactas; "text": contiene (sin mayúsculas ni tildes); sin filtro si se omite. */
  filter?: "select" | "text";
  /** Valor para el filtro de selección (usar NONE para "vacío"). */
  value?: (row: T) => string;
  /** Texto donde busca el filtro de texto. */
  text?: (row: T) => string;
  /** Clave de orden; si falta, la columna no se ordena. */
  sort?: (row: T) => string | number;
}

/** Filtros activos por clave de columna; "" = sin filtro. */
export type Filters = Record<string, string>;

export type SortState = { key: string; dir: "asc" | "desc" } | null;

/** Minúsculas y sin tildes: "Eléctrica" → "electrica". */
export function normalize(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

export function hasActiveFilters(filters: Filters): boolean {
  return Object.values(filters).some((v) => v !== "");
}

export function applyFilters<T>(rows: T[], columns: Column<T>[], filters: Filters): T[] {
  const active = columns.filter((c) => c.filter && (filters[c.key] ?? "") !== "");
  if (active.length === 0) return rows;
  return rows.filter((row) =>
    active.every((c) => {
      const f = filters[c.key];
      if (c.filter === "select") return c.value?.(row) === f;
      return normalize(c.text?.(row) ?? "").includes(normalize(f));
    }),
  );
}

const collator = new Intl.Collator("es", { sensitivity: "base", numeric: true });

function compare(a: string | number, b: string | number): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return collator.compare(String(a), String(b));
}

/**
 * Ordena por la columna activa; empates (o sin orden activo) por `fallback`.
 * No muta `rows`.
 */
export function sortRows<T>(
  rows: T[],
  columns: Column<T>[],
  sort: SortState,
  fallback: (a: T, b: T) => number,
): T[] {
  const col = sort ? columns.find((c) => c.key === sort.key && c.sort) : undefined;
  const out = [...rows];
  out.sort((a, b) => {
    if (col && sort) {
      const r = compare(col.sort!(a), col.sort!(b));
      if (r !== 0) return sort.dir === "asc" ? r : -r;
    }
    return fallback(a, b);
  });
  return out;
}

/** Ciclo de orden al hacer clic en un encabezado: asc → desc → sin orden. */
export function nextSort(current: SortState, key: string): SortState {
  if (!current || current.key !== key) return { key, dir: "asc" };
  if (current.dir === "asc") return { key, dir: "desc" };
  return null;
}

/** Opciones distintas de un filtro de selección, ordenadas, con "vacío" al final. */
export function selectOptions<T>(
  rows: T[],
  column: Column<T>,
  label: (value: string) => string = (v) => v,
): { value: string; label: string }[] {
  const values = new Set(rows.map((r) => column.value?.(r) ?? ""));
  const sorted = [...values].filter((v) => v !== NONE).sort((a, b) => collator.compare(a, b));
  if (values.has(NONE)) sorted.push(NONE);
  return sorted.map((v) => ({ value: v, label: label(v) }));
}
