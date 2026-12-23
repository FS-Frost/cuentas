import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

import * as accounts from "../src/lib/domain/accounts";
import { readMetadata } from "../src/lib/domain/metadata";
import {
  daysBetween,
  dueDateFor,
  isPastOrCurrentMonth,
  lateLabel,
  notificationText,
  overdueFrom,
  type DueItem,
} from "../src/lib/reminders";
import type { Fs } from "../src/lib/fs/port";
import { nodeFs } from "./support/nodeFs";

describe("cálculo puro", () => {
  test("dueDateFor ajusta los días que el mes no tiene", () => {
    expect(dueDateFor("2026", "12", 15)).toBe("2026-12-15");
    expect(dueDateFor("2027", "02", 31)).toBe("2027-02-28");
    expect(dueDateFor("2028", "02", 30)).toBe("2028-02-29"); // bisiesto
    expect(dueDateFor("2026", "04", 31)).toBe("2026-04-30");
  });

  test("isPastOrCurrentMonth: mes actual y anteriores, nunca futuros", () => {
    const now = new Date(2026, 11, 23); // 23-12-2026
    expect(isPastOrCurrentMonth("2026", "12", now)).toBe(true);
    expect(isPastOrCurrentMonth("2026", "01", now)).toBe(true);
    expect(isPastOrCurrentMonth("2025", "12", now)).toBe(true);
    expect(isPastOrCurrentMonth("2027", "01", now)).toBe(false);
    const nov = new Date(2026, 10, 5);
    expect(isPastOrCurrentMonth("2026", "12", nov)).toBe(false);
  });

  test("daysBetween cruza meses y años", () => {
    expect(daysBetween("2026-12-23", "2026-12-23")).toBe(0);
    expect(daysBetween("2026-11-10", "2026-12-23")).toBe(43);
    expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3);
    expect(daysBetween("2026-12-24", "2026-12-23")).toBe(-1);
  });

  const item = (nombre: string, due: string): DueItem => ({
    period: due.slice(0, 4),
    monthNN: due.slice(5, 7),
    folder: nombre,
    nombre,
    categoria: null,
    due,
  });

  test("overdueFrom: hoy cuenta, el futuro no, más atrasada primero", () => {
    const list = overdueFrom(
      [item("Luz", "2026-11-10"), item("Agua", "2026-12-23"), item("Gas", "2026-12-24")],
      "2026-12-23",
    );
    expect(list.map((i) => [i.nombre, i.daysLate])).toEqual([
      ["Luz", 43],
      ["Agua", 0],
    ]);
  });

  test("lateLabel y notificationText", () => {
    expect(lateLabel(0)).toBe("vence hoy");
    expect(lateLabel(1)).toBe("hace 1 día");
    expect(lateLabel(5)).toBe("hace 5 días");
    const list = overdueFrom(
      ["A", "B", "C", "D", "E", "F"].map((n) => item(n, "2026-12-20")),
      "2026-12-23",
    );
    const { title, body } = notificationText(list, { fromSnapshot: true });
    expect(title).toBe("6 cuentas vencidas");
    expect(body).toStartWith("A (hace 3 días), B (hace 3 días), C (hace 3 días), D (hace 3 días), y 2 más");
    expect(body).toContain("¿Ya pagaste? Abre Cuentas para actualizar.");
    expect(notificationText(overdueFrom([item("Agua", "2026-12-23")], "2026-12-23")).body).toBe("Agua (hoy)");
  });
});

describe("día de pago en .cuentas.json", () => {
  let root: string;
  let fsx: Fs;
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "cuentas-due-"));
    fsx = nodeFs(root);
  });
  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  test("setDueDay valida, guarda y borra", async () => {
    await accounts.setDueDay(fsx, "Luz", 10);
    expect(await accounts.getDueDays(fsx)).toEqual({ Luz: 10 });
    await expect(accounts.setDueDay(fsx, "Luz", 32)).rejects.toThrow("entre 1 y 31");
    await accounts.setDueDay(fsx, "Luz", null);
    expect(await accounts.getDueDays(fsx)).toEqual({});
  });

  test("readMetadata descarta días inválidos", async () => {
    await fs.writeFile(
      path.join(root, ".cuentas.json"),
      JSON.stringify({ version: 1, dueDays: { Luz: 10, Gas: 0, Agua: "5", Net: 40 } }),
    );
    expect((await readMetadata(fsx)).dueDays).toEqual({ Luz: 10 });
  });

  test("snapshot: todos los años, sin pagados ni sin día, incluye futuros", async () => {
    await accounts.createPeriod(fsx, "2026");
    await accounts.createPeriod(fsx, "2027");
    await accounts.createService(fsx, "2026", "11", null, "Luz");
    await accounts.createService(fsx, "2026", "12", null, "Luz");
    await accounts.createService(fsx, "2026", "12", null, "Gas"); // sin día
    await accounts.createService(fsx, "2027", "01", null, "Luz"); // futuro
    await accounts.importFiles(fsx, "2026", "12", "Luz", [{ name: "c.pdf", data: new Blob(["x"]) }]);
    await accounts.setDueDay(fsx, "Luz", 10);

    const snap = await accounts.listDueSnapshot(fsx);
    expect(snap.map((i) => `${i.period}-${i.monthNN} ${i.folder} ${i.due}`).sort()).toEqual([
      "2026-11 Luz 2026-11-10",
      "2027-01 Luz 2027-01-10",
    ]);
    // Al 23-12-2026 solo noviembre está vencida (diciembre está pagada, enero es futuro).
    expect(overdueFrom(snap, "2026-12-23").map((i) => [i.monthNN, i.daysLate])).toEqual([["11", 43]]);
  });

  test("renombrar un servicio copia el día al nombre nuevo", async () => {
    await accounts.createPeriod(fsx, "2026");
    await accounts.createService(fsx, "2026", "11", null, "Luz");
    await accounts.createService(fsx, "2026", "12", null, "Luz");
    await accounts.setDueDay(fsx, "Luz", 10);
    await accounts.renameEntry(fsx, { kind: "service", period: "2026", monthNN: "12", service: "Luz" }, "Electricidad");
    // Noviembre sigue llamándose "Luz": conserva su día; "Electricidad" lo hereda.
    expect(await accounts.getDueDays(fsx)).toEqual({ Luz: 10, Electricidad: 10 });
  });
});
