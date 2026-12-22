import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketsFor, isValidRange, presetRange, previousPeriod, rangeLength, todayIn } from "./dates.ts";

test("período anterior equivalente", () => {
  assert.deepEqual(previousPeriod({ since: "2027-01-01", until: "2027-03-31" }), { since: "2026-10-03", until: "2026-12-31" });
  assert.deepEqual(previousPeriod({ since: "2027-03-10", until: "2027-03-16" }), { since: "2027-03-03", until: "2027-03-09" });
  assert.equal(rangeLength({ since: "2027-01-01", until: "2027-03-31" }), 90);
});

test("presets", () => {
  assert.deepEqual(presetRange("last7", "2027-02-10"), { since: "2027-02-03", until: "2027-02-09" });
  assert.deepEqual(presetRange("last30", "2027-02-10"), { since: "2027-01-11", until: "2027-02-09" });
  assert.deepEqual(presetRange("month", "2027-02-10"), { since: "2027-02-01", until: "2027-02-10" });
  assert.deepEqual(presetRange("q1", "2026-12-21"), { since: "2027-01-01", until: "2027-03-31" });
});

test("validación de rangos", () => {
  assert.equal(isValidRange({ since: "2027-01-01", until: "2027-01-01" }), true);
  assert.equal(isValidRange({ since: "2027-01-02", until: "2027-01-01" }), false);
  assert.equal(isValidRange({ since: "2027-02-30", until: "2027-03-01" }), false);
  assert.equal(isValidRange({ since: "2025-01-01", until: "2027-01-01" }), false);
  assert.equal(isValidRange({ since: "x", until: "2027-01-01" }), false);
});

test("buckets mensuales recortados y semanales", () => {
  const months = bucketsFor({ since: "2027-01-15", until: "2027-03-02" }, "month");
  assert.deepEqual(months.map((m) => [m.start, m.end]), [["2027-01-15", "2027-01-31"], ["2027-02-01", "2027-02-28"], ["2027-03-01", "2027-03-02"]]);
  const weeks = bucketsFor({ since: "2027-01-01", until: "2027-03-31" }, "week");
  assert.equal(weeks.length, 13);
  assert.equal(weeks.at(-1)!.end, "2027-03-31");
});

test("hoy en la zona de la cuenta", () => {
  assert.equal(todayIn("America/Puerto_Rico", new Date("2027-01-01T03:00:00Z")), "2026-12-31");
});
