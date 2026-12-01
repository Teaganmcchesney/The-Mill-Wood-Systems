import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../lib/drawing-pages.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022 },
}).outputText;
const { isMaterialPage } = await import("data:text/javascript;base64," + Buffer.from(compiled).toString("base64"));

function page(page_number, file) {
  return { page_number, image_url: "https://storage.example/drawings/" + file };
}

test("shows adjacent pages from the same joint or legacy upload", () => {
  assert.equal(isMaterialPage(page(1, "joint/production-1.jpg"), page(2, "joint/production-2.jpg"), false), true);
  assert.equal(isMaterialPage(page(1, "project/page-1-123.jpg"), page(2, "project/page-2-123.jpg"), false), true);
});

test("rejects another wall, another upload, and non-adjacent pages", () => {
  const drawing = page(1, "joint/production-1.jpg");
  assert.equal(isMaterialPage(drawing, page(2, "joint/production-2.jpg"), true), false);
  assert.equal(isMaterialPage(drawing, page(2, "revision/production-2.jpg"), false), false);
  assert.equal(isMaterialPage(drawing, page(3, "joint/production-3.jpg"), false), false);
  assert.equal(isMaterialPage(page(1, "project/page-1-123.jpg"), page(2, "project/page-2-999.jpg"), false), false);
});
