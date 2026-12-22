import { test } from "node:test";
import assert from "node:assert/strict";
import { csvCell, toCsv } from "./csv.ts";

test("escapa comillas, comas y saltos de línea", () => {
  assert.equal(csvCell('Anuncio "VSL", 60s'), '"Anuncio ""VSL"", 60s"');
  assert.equal(csvCell("línea\nnueva"), '"línea\nnueva"');
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(1.23456), "1.2346");
});

test("neutraliza fórmulas en celdas de texto", () => {
  assert.equal(csvCell("=HYPERLINK(\"x\")"), "\"'=HYPERLINK(\"\"x\"\")\"");
  assert.equal(csvCell("+1"), "'+1");
  assert.equal(csvCell(-5), "-5");
});

test("BOM y CRLF para Excel", () => {
  const csv = toCsv([["a", 1], ["b", 2]]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.equal(csv.slice(1), "a,1\r\nb,2");
});
