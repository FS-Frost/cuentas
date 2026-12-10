import { describe, expect, test } from "bun:test";
import {
  applyFilters,
  hasActiveFilters,
  nextSort,
  NONE,
  normalize,
  selectOptions,
  sortRows,
  type Column,
} from "../src/lib/table";

interface Row {
  nombre: string;
  categoria: string | null;
  paid: boolean;
  fileCount: number;
}

const rows: Row[] = [
  { nombre: "Aguas Andinas", categoria: "Depto", paid: false, fileCount: 0 },
  { nombre: "Eléctrica", categoria: "Casa", paid: true, fileCount: 2 },
  { nombre: "Internet", categoria: null, paid: false, fileCount: 0 },
  { nombre: "Luz", categoria: "Depto", paid: true, fileCount: 1 },
];

const columns: Column<Row>[] = [
  { key: "estado", label: "Estado", filter: "select", value: (r) => (r.paid ? "paid" : "pending"), sort: (r) => Number(r.paid) },
  { key: "tipo", label: "Tipo", filter: "select", value: (r) => r.categoria ?? NONE, sort: (r) => r.categoria ?? "" },
  { key: "servicio", label: "Servicio", filter: "text", text: (r) => `${r.categoria ?? ""} ${r.nombre}`, sort: (r) => r.nombre },
  { key: "comprobantes", label: "Comprobantes", sort: (r) => r.fileCount },
];

const names = (rs: Row[]) => rs.map((r) => r.nombre);
const byName = (a: Row, b: Row) => a.nombre.localeCompare(b.nombre);

describe("normalize", () => {
  test("minúsculas y sin tildes", () => {
    expect(normalize("  ELÉCTRICA ")).toBe("electrica");
  });
});

describe("applyFilters", () => {
  test("sin filtros devuelve todo", () => {
    expect(applyFilters(rows, columns, {})).toHaveLength(4);
    expect(applyFilters(rows, columns, { tipo: "", servicio: "" })).toHaveLength(4);
  });

  test("texto: sin mayúsculas ni tildes, en nombre y categoría", () => {
    expect(names(applyFilters(rows, columns, { servicio: "AGU" }))).toEqual(["Aguas Andinas"]);
    expect(names(applyFilters(rows, columns, { servicio: "electrica" }))).toEqual(["Eléctrica"]);
    expect(names(applyFilters(rows, columns, { servicio: "depto" }))).toEqual(["Aguas Andinas", "Luz"]);
  });

  test("selección: categoría, sin categoría y estado", () => {
    expect(names(applyFilters(rows, columns, { tipo: "Depto" }))).toEqual(["Aguas Andinas", "Luz"]);
    expect(names(applyFilters(rows, columns, { tipo: NONE }))).toEqual(["Internet"]);
    expect(names(applyFilters(rows, columns, { estado: "paid" }))).toEqual(["Eléctrica", "Luz"]);
  });

  test("filtros combinados", () => {
    expect(names(applyFilters(rows, columns, { tipo: "Depto", estado: "pending" }))).toEqual(["Aguas Andinas"]);
    expect(applyFilters(rows, columns, { tipo: "Depto", servicio: "internet" })).toEqual([]);
  });

  test("hasActiveFilters", () => {
    expect(hasActiveFilters({ tipo: "", servicio: "" })).toBe(false);
    expect(hasActiveFilters({ tipo: "Depto" })).toBe(true);
  });
});

describe("sortRows", () => {
  test("asc/desc por columna, fallback en empates y sin mutar", () => {
    const copy = [...rows];
    expect(names(sortRows(rows, columns, { key: "comprobantes", dir: "desc" }, byName))).toEqual([
      "Eléctrica",
      "Luz",
      "Aguas Andinas",
      "Internet",
    ]);
    expect(names(sortRows(rows, columns, { key: "servicio", dir: "desc" }, byName))).toEqual([
      "Luz",
      "Internet",
      "Eléctrica",
      "Aguas Andinas",
    ]);
    expect(rows).toEqual(copy);
  });

  test("sin orden activo usa el fallback", () => {
    const pendingFirst = (a: Row, b: Row) => Number(a.paid) - Number(b.paid) || byName(a, b);
    expect(names(sortRows(rows, columns, null, pendingFirst))).toEqual([
      "Aguas Andinas",
      "Internet",
      "Eléctrica",
      "Luz",
    ]);
  });

  test("nextSort: asc → desc → sin orden; otra columna vuelve a asc", () => {
    expect(nextSort(null, "servicio")).toEqual({ key: "servicio", dir: "asc" });
    expect(nextSort({ key: "servicio", dir: "asc" }, "servicio")).toEqual({ key: "servicio", dir: "desc" });
    expect(nextSort({ key: "servicio", dir: "desc" }, "servicio")).toBeNull();
    expect(nextSort({ key: "servicio", dir: "desc" }, "tipo")).toEqual({ key: "tipo", dir: "asc" });
  });
});

describe("selectOptions", () => {
  test("distintas, ordenadas y 'vacío' al final", () => {
    const tipo = columns[1];
    expect(selectOptions(rows, tipo, (v) => (v === NONE ? "Sin categoría" : v))).toEqual([
      { value: "Casa", label: "Casa" },
      { value: "Depto", label: "Depto" },
      { value: NONE, label: "Sin categoría" },
    ]);
  });
});
