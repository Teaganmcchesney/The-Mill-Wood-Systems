import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../lib/drawing-gestures.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022 } }).outputText;
const { moveDrawing } = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));

const bounds = { left: 30, top: 100, width: 600, height: 400 };
const home = { scale: 1, x: 0, y: 0 };

test("pinching keeps the drawing point beneath the midpoint", () => {
  assert.deepEqual(moveDrawing(home, bounds, 2, { x: 430, y: 350 }, { x: 450, y: 360 }),
    { scale: 2, x: -80, y: -40 });
});

test("dragging pans in both directions within the sheet and reset clears translation", () => {
  const zoomed = { scale: 2, x: 0, y: 0 };
  const start = { x: 330, y: 300 };
  assert.deepEqual(moveDrawing(zoomed, bounds, 1, start, { x: 480, y: 200 }),
    { scale: 2, x: 150, y: -100 });
  assert.deepEqual(moveDrawing(zoomed, bounds, 1, start, { x: 1000, y: -1000 }),
    { scale: 2, x: 300, y: -200 });
  assert.deepEqual(moveDrawing({ scale: 4, x: 100, y: -90 }, bounds, 0, start, start), home);
});
