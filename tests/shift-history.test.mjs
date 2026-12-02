import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

async function loadSource(path) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022 } });
  return import("data:text/javascript;base64," + Buffer.from(outputText).toString("base64"));
}

test("shift date picker handles month and year boundaries", async () => {
  const { validDate, previousDate } = await loadSource("../lib/shift-dates.ts");
  assert.equal(previousDate("2027-01-01"), "2026-12-31");
  assert.equal(validDate("2026-11-31"), false);
});

test("shift labor is counted once across wall types and held back for mixed projects", async () => {
  const { summarizeShift } = await loadSource("../lib/shift-history.ts");
  const station = { id: "night", crew_count: 4, shift_hours: 8 };
  const rows = [
    { station_shift_id: "night", wall_type: "Sheathed", lineal_feet: 80, project_name: "Rohit" },
    { station_shift_id: "night", wall_type: "Interior", lineal_feet: 80, project_name: "Another project" },
  ];
  const all = summarizeShift([station], rows, "");
  const rohit = summarizeShift([station], rows, "rohit");
  assert.equal(all.laborHours, 32);
  assert.equal(all.feet / all.laborHours, 5);
  assert.equal(rohit.feet, 80);
  assert.equal(rohit.laborHours, null);
  assert.equal(summarizeShift([{ ...station, crew_count: null }], rows, "").laborHours, null);
});
