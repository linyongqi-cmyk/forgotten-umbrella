import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildBookObject,
  buildBookState,
  extractBookNarrative,
  parseBookDate,
  compareBookTimestamps,
  compareBookOptionalText,
  buildUniqueFolderMap,
} from "./book-format.mjs";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const umbrellas = JSON.parse(fs.readFileSync(path.join(rootDir, "data/umbrellas.json"), "utf8"));
const byId = new Map(umbrellas.map((u) => [u.id, u]));

test("buildBookObject inherits blank units and suppresses unknown color on real records", () => {
  for (const id of ["IMG_8317", "IMG_8476", "IMG_8508"]) {
    const rec = byId.get(id);
    assert.ok(rec, `${id} should exist`);
    assert.equal(buildBookObject(rec), "two transparent long umbrellas", `${id} should count two umbrellas`);
  }
  assert.equal(
    buildBookObject({
      umbrellaCount: "1",
      umbrellaUnits: [{ color: "colored", colorDetail: "blue", kind: "folding" }],
    }),
    "blue folding umbrella",
    "folding kind must expand to folding umbrella",
  );
  assert.equal(
    buildBookObject({
      umbrellaCount: "2",
      umbrellaUnits: [{ color: "colored", colorDetail: "black", kind: "folding" }],
    }),
    "two black folding umbrellas",
    "multiple folding umbrellas must pluralize",
  );
  const img8056 = byId.get("IMG_8056");
  assert.ok(img8056);
  assert.equal(
    buildBookObject(img8056).includes("unknown"),
    false,
    "IMG_8056 must not leak unknown color",
  );
  assert.equal(buildBookObject({ umbrellaCount: "unknown", umbrellaUnits: [] }), "unknown");
});

test("buildBookState expands 'other' using statusOther without duplicating 'other'", () => {
  const img8729 = byId.get("IMG_8729");
  assert.ok(img8729);
  assert.equal(buildBookState(img8729), "in umbrella sleeve");
});

test("extractBookNarrative reads English text blocks on contributed records without leaking Japanese story", () => {
  const aaa1 = byId.get("aaa(1)");
  assert.ok(aaa1);
  const en = extractBookNarrative(aaa1, "en", { includeDialogue: true, includeText: true });
  const ja = extractBookNarrative(aaa1, "ja", { includeDialogue: true, includeText: true });
  assert.ok(en.includes("The sender submitted"), "aaa(1) English text block must be extracted");
  assert.equal(/[\u3040-\u30ff\u4e00-\u9fff]/.test(en), false, "aaa(1) English must not fall back to Japanese");
  assert.ok(ja.length > 0);
  // Missing English never falls back to Japanese rec.story
  assert.equal(extractBookNarrative({ story: "日本語のみ", blocks: [] }, "en"), "");
});

test("parseBookDate preserves HH:MM after loose words like 'around'", () => {
  const parsed = parseBookDate("2026.04.23, around 18:00");
  assert.equal(parsed.full, "2026.04.23, 18:00");
  assert.equal(parsed.ym, "2026.04");
  assert.ok(Number.isFinite(parsed.ts));
});

test("compareBookTimestamps and compareBookOptionalText never return NaN and keep missing values last", () => {
  assert.equal(compareBookTimestamps(null, null, 1), 0);
  assert.equal(compareBookTimestamps(null, null, -1), 0);
  assert.ok(compareBookTimestamps(1000, null, 1) < 0);
  assert.ok(compareBookTimestamps(1000, null, -1) < 0, "missing timestamp stays last on descending sort");
  assert.ok(compareBookTimestamps(2000, 1000, -1) < 0);

  assert.equal(compareBookOptionalText("unknown", "", -1), 0);
  assert.ok(compareBookOptionalText("Tokyo", "unknown", 1) < 0);
  assert.ok(compareBookOptionalText("Tokyo", "unknown", -1) < 0, "unknown text stays last on descending sort");
});

test("buildUniqueFolderMap deterministically deduplicates colliding displayIds", () => {
  const map = buildUniqueFolderMap([
    { key: "own:A", id: "A", displayId: "same", sourceIndex: 1 },
    { key: "own:B", id: "B", displayId: "same", sourceIndex: 2 },
  ]);
  assert.equal(map.byKey.get("own:A"), "same");
  assert.equal(map.byKey.get("own:B"), "same__2");
  assert.equal(map.collisions.length, 1);
});
