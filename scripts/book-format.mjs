// 书籍选片台、全量书稿导出、本地目录导出共用的字段格式化与排序规则。
// 直接复用前台唯一真源 js/record-format.mjs，确保网站与印刷 CSV 口径完全一致。
import { buildObjectGroups, statusTextFromUnits } from "../js/record-format.mjs";

export function pickLang(value, lang) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object") return String(value[lang] ?? "");
  return String(value);
}

export function idOf(rec) {
  return String(rec?.displayId || "").trim() || String(rec?.id || "").trim();
}

export function typeOf(rec) {
  if (rec?.categoryGroup) return `${rec.category}(${rec.categoryGroup})`;
  return rec?.category || "";
}

// Windows、macOS 和 iCloud 都不接受文件夹名以句号/空格结尾，且内部斜杠会破坏路径。
export function safeFolderName(rec) {
  return idOf(rec).replace(/[/\\]/g, "_").replace(/[. ]+$/g, "_") || "unnamed";
}

// 按与 export-book.mjs 相同的全量去重规则，为每条记录分配唯一导出目录名，
// 防止部分导出或 InDesign 置入在两条记录撞 displayId 时互相覆盖共享文件夹。
export function buildUniqueFolderMap(allRecords) {
  const ordered = [...allRecords].sort(
    (a, b) =>
      (b._hidden || b.hidden ? 1 : 0) - (a._hidden || a.hidden ? 1 : 0) ||
      (a.sourceIndex ?? Number.MAX_SAFE_INTEGER) - (b.sourceIndex ?? Number.MAX_SAFE_INTEGER) ||
      String(a.id || "").localeCompare(String(b.id || ""), undefined, { numeric: true })
  );
  const used = new Set();
  const byKey = new Map();
  const byId = new Map();
  const collisions = [];
  for (const rec of ordered) {
    const baseNm = safeFolderName(rec);
    let nm = baseNm;
    if (used.has(nm)) {
      let k = 2;
      while (used.has(`${baseNm}__${k}`)) k += 1;
      nm = `${baseNm}__${k}`;
      collisions.push({ display: baseNm, folder: nm, id: rec.id });
    }
    used.add(nm);
    if (rec.key) byKey.set(rec.key, nm);
    if (rec.id && !byId.has(rec.id)) byId.set(rec.id, nm);
  }
  return { byKey, byId, collisions };
}

// 统一复用网站 buildObjectGroups：支持多把伞继承（如 IMG_8317/8476/8508），不泄露 unknown 颜色。
export function buildBookObject(rec) {
  const units = Array.isArray(rec?.umbrellaUnits) ? rec.umbrellaUnits : [];
  if (rec?.umbrellaCount === "unknown") return "unknown";
  if (!units.length) return "";
  const count = rec?.umbrellaCount || String(units.length);
  return buildObjectGroups(count, units).join("; ");
}

// 统一复用网站 statusTextFromUnits：当 status 含 "other" 且填了 statusOther 时不重复输出 "other, ..."。
export function buildBookState(rec) {
  return statusTextFromUnits(rec?.umbrellaUnits);
}

// 统一正文/对话提取：
// - 投稿伞同时支持 dialogue 与 text 块（修复 aaa(1) 丢英文、把日文填进英文栏的问题）；
// - 旧字段 rec.story 仅作为日文兜底，绝不把日文塞进英文栏。
export function extractBookNarrative(
  rec,
  lang,
  { includeDialogue = true, includeText = true, joiner = "\n\n" } = {}
) {
  const parts = [];
  for (const b of rec?.blocks || []) {
    if (!b) continue;
    if (b.type === "dialogue" && !includeDialogue) continue;
    if (b.type === "text" && !includeText) continue;
    if (b.type !== "dialogue" && b.type !== "text") continue;
    let t = "";
    if (b.text && typeof b.text === "object") {
      t = String(b.text[lang] ?? "").trim();
    } else if (typeof b.text === "string" && lang === "ja") {
      t = b.text.trim();
    }
    if (t) parts.push(t);
  }
  if (parts.length) return parts.join(joiner);
  if (lang === "ja") {
    return (typeof rec?.story === "string" ? rec.story : pickLang(rec?.story, "ja")).trim();
  }
  return "";
}

export function rawTimeOf(rec) {
  return rec?.time || rec?.photoTime || rec?.submissionTime || "";
}

// 兼容 ISO、"2026.05.02, 19:56" 与 "2026.04.23, around 18:00" 等宽松写法。
export function parseBookDate(raw) {
  if (!raw) return { full: "", ym: "", ts: null };
  const s = String(raw).trim();
  if (!s) return { full: "", ym: "", ts: null };
  const m = s.match(/(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?(?:[^\d]+(\d{1,2}):(\d{2}))?/);
  if (!m) return { full: s, ym: "", ts: null };
  const [, y, mo, d, h, mi] = m;
  const M = mo.padStart(2, "0");
  const D = d ? d.padStart(2, "0") : "";
  let full;
  if (D && h != null) full = `${y}.${M}.${D}, ${h}:${mi}`;
  else if (D) full = `${y}.${M}.${D}`;
  else full = `${y}.${M}`;
  const H = h != null ? h.padStart(2, "0") : "00";
  const parsed = new Date(`${y}-${M}-${D || "01"}T${H}:${mi ?? "00"}:00`).getTime();
  return {
    full,
    ym: `${y}.${M}`,
    ts: Number.isFinite(parsed) ? parsed : null,
  };
}

export function isUnknownSortValue(v) {
  const s = String(v || "").trim().toLowerCase();
  return !s || s === "unknown" || s === "(unknown)";
}

export function compareTextNumeric(a, b) {
  return String(a || "").localeCompare(String(b || ""), undefined, { numeric: true });
}

// 无日期记录无论升序还是降序都排在末尾，且两条无日期相比返回 0（绝不产生 NaN）。
export function compareBookTimestamps(aTs, bTs, dir = 1) {
  const aValid = Number.isFinite(aTs);
  const bValid = Number.isFinite(bTs);
  if (!aValid && !bValid) return 0;
  if (!aValid) return 1;
  if (!bValid) return -1;
  if (aTs === bTs) return 0;
  return (aTs - bTs) * dir;
}

// 未知地点/类型无论升序还是降序都排在末尾。
export function compareBookOptionalText(aVal, bVal, dir = 1) {
  const aUnk = isUnknownSortValue(aVal);
  const bUnk = isUnknownSortValue(bVal);
  if (aUnk && bUnk) return 0;
  if (aUnk) return 1;
  if (bUnk) return -1;
  return compareTextNumeric(aVal, bVal) * dir;
}
