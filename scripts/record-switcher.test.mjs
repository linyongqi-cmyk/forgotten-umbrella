import assert from "node:assert/strict";
import test from "node:test";
import {
  filterAndSortEditRecords,
  matchesEditFilters,
  recordFeatureFlags,
  sortRecordsNewestFirst,
  stepRecordQueueId,
} from "../js/editor/record-switcher.mjs";

const SAMPLE = [
  {
    id: "A_old_text_multi",
    time: "2024-05-01T10:00:00+09:00",
    editFlag: "black",
    blocks: [{ type: "text", text: { ja: "本文あり", en: "" } }],
    media: [
      { file: "cover.jpg", role: "primary" },
      { file: "extra.jpg", role: "extra", showBorder: true },
    ],
  },
  {
    id: "B_mid_illust_text",
    time: "2025/09/12",
    editFlag: "",
    blocks: [{ type: "dialogue", text: { ja: "", en: "Hello" } }],
    media: [
      { file: "cover.jpg", role: "primary" },
      { file: "sketch.png", role: "extra", showBorder: false },
    ],
  },
  {
    id: "C_new_video",
    time: "2026-11-06T10:28:16+09:00",
    editFlag: "white",
    blocks: [],
    media: [
      { file: "cover.jpg", role: "primary" },
      { file: "clip.mp4", role: "extra" },
    ],
  },
  {
    id: "D_no_time_plain",
    time: "",
    editFlag: "",
    blocks: [],
    media: [{ file: "cover.jpg", role: "primary" }],
  },
];

test("recordFeatureFlags matches archive corner badges and editFlag", () => {
  assert.deepEqual(recordFeatureFlags(SAMPLE[0]), {
    text: true,
    multi: true,
    illustration: false,
    video: false,
    flag: true,
  });
  assert.deepEqual(recordFeatureFlags(SAMPLE[1]), {
    text: true,
    multi: false,
    illustration: true,
    video: false,
    flag: false,
  });
  assert.deepEqual(recordFeatureFlags(SAMPLE[2]), {
    text: false,
    multi: false,
    illustration: false,
    video: true,
    flag: true,
  });
  assert.deepEqual(recordFeatureFlags(SAMPLE[3]), {
    text: false,
    multi: false,
    illustration: false,
    video: false,
    flag: false,
  });
});

test("matchesEditFilters stacks multiple tags with AND and retains unflagged items during current pass", () => {
  assert.equal(matchesEditFilters(SAMPLE[0], new Set(["text", "multi"])), true);
  assert.equal(matchesEditFilters(SAMPLE[0], new Set(["text", "flag"])), true);
  assert.equal(matchesEditFilters(SAMPLE[1], new Set(["text", "flag"])), false);
  assert.equal(matchesEditFilters(SAMPLE[1], new Set(["text", "flag"]), undefined, new Set(["B_mid_illust_text"])), true);
  assert.equal(matchesEditFilters(SAMPLE[3], new Set()), true);
});

test("sortRecordsNewestFirst sorts newest to oldest with unknown dates last", () => {
  const ordered = sortRecordsNewestFirst(SAMPLE).map((r) => r.id);
  assert.deepEqual(ordered, ["C_new_video", "B_mid_illust_text", "A_old_text_multi", "D_no_time_plain"]);
});

test("filterAndSortEditRecords filters and preserves newest-first order", () => {
  const onlyText = filterAndSortEditRecords(SAMPLE, new Set(["text"])).map((r) => r.id);
  assert.deepEqual(onlyText, ["B_mid_illust_text", "A_old_text_multi"]);
});

test("stepRecordQueueId steps cleanly and stops at queue boundaries", () => {
  const ids = ["C", "B", "A"];
  assert.deepEqual(stepRecordQueueId(ids, "B", -1), { targetId: "C", atBoundary: false });
  assert.deepEqual(stepRecordQueueId(ids, "B", 1), { targetId: "A", atBoundary: false });
  assert.deepEqual(stepRecordQueueId(ids, "C", -1), { targetId: null, atBoundary: true });
  assert.deepEqual(stepRecordQueueId(ids, "A", 1), { targetId: null, atBoundary: true });
  assert.deepEqual(stepRecordQueueId(ids, "OUTSIDE", 1), { targetId: "C", atBoundary: false });
  assert.deepEqual(stepRecordQueueId(ids, "OUTSIDE", -1), { targetId: "A", atBoundary: false });
});
