import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

function moduleUrl(path, dependency) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022 } });
  const linked = dependency ? outputText.replace('"./shared-labor"', JSON.stringify(dependency)) : outputText;
  return "data:text/javascript;base64," + Buffer.from(linked).toString("base64");
}

const sharedModule = moduleUrl("../lib/shared-labor.ts");
const loadSource = (path) => import(moduleUrl(path, sharedModule));

test("shift date picker handles month and year boundaries", async () => {
  const { validDate, previousDate } = await loadSource("../lib/shift-dates.ts");
  assert.equal(previousDate("2027-01-01"), "2026-12-31");
  assert.equal(validDate("2026-11-31"), false);
});

test("shared labor splits by distinct types within each shift and does not duplicate across lines", async () => {
  const { allocateSharedLabor } = await import(sharedModule);
  const date = "2026-12-04";
  const hours = allocateSharedLabor([
    { date, shift: "Day", wallType: "Sheathed" },
    { date, shift: "Day", wallType: "Sheathed" },
    { date, shift: "Day", wallType: "Interior" },
    { date, shift: "Night", wallType: "Blocked Sheathed" },
    { date, shift: null, wallType: "Blocked Interior" },
  ], [
    { shift_date: date, shift_name: "Day", crew_count: 2, shift_hours: 8 },
    { shift_date: date, shift_name: "Night", crew_count: 1, shift_hours: 6 },
  ]);
  assert.deepEqual([...hours.get(date + "|Day")], [["Sheathed", 8], ["Interior", 8]]);
  assert.deepEqual([...hours.get(date + "|Night")], [["Blocked Sheathed", 6]]);
  assert.equal(hours.get(date + "|"), undefined);
});

test("shift history counts a shared entry once across two stations", async () => {
  const { summarizeShift } = await loadSource("../lib/shift-history.ts");
  const date = "2026-12-04";
  const station = { work_date: date, shift_name: "Day", crew_count: 4, shift_hours: 8 };
  const shifts = [{ ...station, id: "one" }, { ...station, id: "two" }];
  const rows = [
    { station_shift_id: "one", wall_type: "Sheathed", lineal_feet: 80, project_name: "Rohit" },
    { station_shift_id: "two", wall_type: "Interior", lineal_feet: 80, project_name: "Another project" },
  ];
  const shared = [{ shift_date: date, shift_name: "Day", crew_count: 2, shift_hours: 8 }];
  assert.equal(summarizeShift(shifts, rows, "", shared).laborHours, 80);
  assert.equal(summarizeShift(shifts, rows, "Rohit", shared).laborHours, null);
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
