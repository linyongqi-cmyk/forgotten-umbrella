// 独立的本地选书与精简导出后端接口（仅本机 127.0.0.1 可调用，不参与线上发布）。
// 数据存储：data/.book-selection.json（绝不修改任何 record.json 或原始照片）。
// 导出目录：默认写入 iCloud 排版工程的 book-export/selected/<日期_vN>/，图片复用共享 images/ 与 thumbs/。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile, execFileSync } from "node:child_process";
import sharp from "sharp";
import {
  buildOriginIndex,
  buildOriginMediaItems,
  getOriginDir,
} from "./book-origin.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SELECTION_FILE = path.join(ROOT, "data", ".book-selection.json");
const EXPORT_MANIFEST_FILE = path.join(ROOT, "data", ".book-export-manifest.json");
const THEME_FILE = path.join(ROOT, "data", "theme.json");
const UMBRELLAS_FILE = path.join(ROOT, "data", "umbrellas.json");
const HIDDEN_ROOT = path.join(ROOT, "filebox", "hidden");

const ICLOUD_OUT =
  "/Users/eiki/Library/Mobile Documents/com~apple~CloudDocs/iGHONE Works/2025.3.15-忘れられた傘/010-bookbinding/book-export";

const VIDEO_EXT = new Set([".mov", ".mp4", ".m4v", ".avi", ".webm", ".mkv"]);
const CONVERT_EXT = new Set([".webp", ".heic", ".heif"]);
const NUM_WORD = { 1: "", 2: "two", 3: "three", 4: "four", 5: "five" };

class BookApiError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

let writeQueue = Promise.resolve();

function getExportRoot() {
  if (process.env.BOOK_EXPORT_DIR) {
    return path.resolve(process.env.BOOK_EXPORT_DIR);
  }
  return fs.existsSync(path.dirname(ICLOUD_OUT))
    ? ICLOUD_OUT
    : path.join(ROOT, "book-export");
}

function toPosix(p) {
  return p.split(path.sep).join("/");
}

function toWebUrl(relPath) {
  if (!relPath) return "";
  return "/" + toPosix(relPath).split("/").map(encodeURIComponent).join("/");
}

function pickLang(value, lang) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object") return String(value[lang] ?? "");
  return String(value);
}

function idOf(rec) {
  return String(rec.displayId || "").trim() || String(rec.id || "").trim();
}

function typeOf(rec) {
  if (rec.categoryGroup) return `${rec.category}(${rec.categoryGroup})`;
  return rec.category || "";
}

function safeFolderName(rec) {
  return idOf(rec).replace(/[/\\]/g, "_").replace(/[. ]+$/g, "_") || "unnamed";
}

function rawTimeOf(rec) {
  return rec.time || rec.photoTime || rec.submissionTime || "";
}

function parseDate(raw) {
  if (!raw) return { full: "", ym: "", ts: null };
  const m = String(raw).match(
    /(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?(?:[T ,]\s*(\d{1,2}):(\d{2}))?/
  );
  if (!m) return { full: String(raw), ym: "", ts: null };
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

function buildObject(rec) {
  const units = Array.isArray(rec.umbrellaUnits) ? rec.umbrellaUnits : [];
  if (!units.length) return rec.umbrellaCount === "unknown" ? "unknown" : "";
  const groups = new Map();
  for (const u of units) {
    const color = String(
      u.colorDetail || (u.color === "transparent" ? "transparent" : u.color) || ""
    ).trim();
    const kind = String(u.kind || "").trim();
    const key = `${color}|${kind}`;
    groups.set(key, (groups.get(key) || 0) + 1);
  }
  const parts = [];
  for (const [key, n] of groups) {
    const [color, kind] = key.split("|");
    const words = [NUM_WORD[n] ?? String(n), color, kind].filter(Boolean);
    if (words.length) parts.push(words.join(" "));
  }
  return parts.join("; ");
}

function buildState(rec) {
  const set = new Set();
  for (const u of rec.umbrellaUnits || []) {
    (u.status || []).forEach((s) => s && set.add(s));
    if (u.statusOther) set.add(u.statusOther);
  }
  return [...set].join(", ");
}

function extractTextBlocks(rec, blockType, lang, fallbackJaOnly = false) {
  const parts = [];
  for (const b of rec.blocks || []) {
    if (b && b.type === blockType) {
      const t = pickLang(b.text, lang).trim();
      if (t) parts.push(t);
    }
  }
  if (parts.length) return parts.join("\n\n");
  if (fallbackJaOnly) {
    return lang === "ja" ? pickLang(rec.story, "ja").trim() : "";
  }
  return pickLang(rec.story, lang).trim();
}

function readRecordWithComments(filePath) {
  try {
    const txt = fs.readFileSync(filePath, "utf8").replace(/^\s*\/\/.*$/gm, "");
    return JSON.parse(txt);
  } catch {
    return null;
  }
}

function parseCategoryFolder(name) {
  const m = name.match(/^(.*)\((.*)\)$/);
  return m
    ? { category: m[1] || "unknown", categoryGroup: m[2] || "" }
    : { category: name || "unknown", categoryGroup: "" };
}

function resolveMediaItem(m, dirRel, fallbackPrimaryRel) {
  if (!m || !m.file) return null;
  const origRel = m.original
    ? toPosix(m.original)
    : dirRel
      ? toPosix(path.posix.join(dirRel, m.file))
      : fallbackPrimaryRel;
  if (!origRel) return null;
  const origAbs = path.join(ROOT, origRel);
  if (!fs.existsSync(origAbs)) return null;

  const ext = path.extname(m.file).toLowerCase();
  const isVideo = VIDEO_EXT.has(ext);

  let srcRel = m.src ? toPosix(m.src) : "";
  let thumbRel = m.thumb ? toPosix(m.thumb) : "";

  if (!srcRel && !isVideo) {
    const base = m.file.slice(0, m.file.length - ext.length);
    const webCandidate = dirRel ? path.posix.join(dirRel, `${base}.web.webp`) : "";
    srcRel = webCandidate && fs.existsSync(path.join(ROOT, webCandidate)) ? webCandidate : origRel;
  }
  if (!thumbRel && !isVideo) {
    const base = m.file.slice(0, m.file.length - ext.length);
    const thumbCandidate = dirRel ? path.posix.join(dirRel, `${base}.thumb.webp`) : "";
    thumbRel =
      thumbCandidate && fs.existsSync(path.join(ROOT, thumbCandidate))
        ? thumbCandidate
        : srcRel || origRel;
  }
  if (isVideo) {
    srcRel = origRel;
    thumbRel = origRel;
  }

  return {
    file: m.file,
    source: "site",
    isOrigin: false,
    role: m.role === "primary" ? "primary" : "extra",
    title: String(m.title || "").trim(),
    photoTime: String(m.photoTime || "").trim(),
    isVideo,
    isIllustration: m.showBorder === false,
    srcUrl: toWebUrl(srcRel || origRel),
    thumbUrl: toWebUrl(thumbRel || srcRel || origRel),
    originalRel: origRel,
  };
}

function normalizeRecord(raw, node, dirRel = "") {
  const isContributed = raw.submissionType === "contributed";
  const parsedDate = parseDate(rawTimeOf(raw));
  const rawMedia = Array.isArray(raw.media) ? raw.media : [];
  const primaryRaw = rawMedia.find((m) => m?.role === "primary") || rawMedia[0];
  const orderedRaw = primaryRaw
    ? [primaryRaw, ...rawMedia.filter((m) => m !== primaryRaw)]
    : [];

  const primaryRel = raw.imageOriginal || raw.image || "";
  const resolvedDirRel = dirRel || (primaryRel ? path.posix.dirname(toPosix(primaryRel)) : "");

  const media = [];
  for (const m of orderedRaw) {
    const item = resolveMediaItem(m, resolvedDirRel, primaryRel);
    if (item) media.push(item);
  }
  if (!media.length && primaryRel && fs.existsSync(path.join(ROOT, primaryRel))) {
    const fallbackFile = path.basename(primaryRel);
    const item = resolveMediaItem(
      { file: fallbackFile, role: "primary", original: primaryRel, src: raw.image, thumb: raw.thumb },
      resolvedDirRel,
      primaryRel
    );
    if (item) media.push(item);
  }

  const levels = Array.isArray(raw.locationLevels) ? raw.locationLevels.filter(Boolean) : [];
  const storyJa = isContributed
    ? extractTextBlocks(raw, "dialogue", "ja", false)
    : extractTextBlocks(raw, "text", "ja", true);
  const storyEn = isContributed
    ? extractTextBlocks(raw, "dialogue", "en", false)
    : extractTextBlocks(raw, "text", "en", true);

  return {
    key: `${node}:${raw.id}`,
    node,
    id: raw.id,
    displayId: String(raw.displayId || "").trim(),
    labelId: idOf(raw),
    submissionType: isContributed ? "contributed" : "own",
    hidden: node === "hidden",
    sourceIndex: Number.isInteger(raw.sourceIndex) ? raw.sourceIndex : Number.MAX_SAFE_INTEGER,
    titleJa: pickLang(raw.title, "ja").trim(),
    titleEn: pickLang(raw.title, "en").trim(),
    category: raw.category || "",
    categoryGroup: raw.categoryGroup || "",
    typeLabel: typeOf(raw),
    dateDisplay: parsedDate.full,
    dateYm: parsedDate.ym,
    timestamp: parsedDate.ts,
    locationText: String(raw.locationText || "").trim(),
    locationLevels: levels,
    prefecture: levels[0] || "",
    objectText: buildObject(raw),
    stateText: buildState(raw),
    submitter: String(raw.submitter || "").trim(),
    markerGroupName: String(raw.markerGroupName || "").trim(),
    storyJa,
    storyEn,
    media,
    siteMediaCount: media.length,
    originMediaCount: 0,
    _raw: raw,
  };
}

function loadHiddenRecords() {
  if (!fs.existsSync(HIDDEN_ROOT)) return [];
  const list = [];
  for (const catDir of fs.readdirSync(HIDDEN_ROOT, { withFileTypes: true })) {
    if (!catDir.isDirectory()) continue;
    const { category, categoryGroup } = parseCategoryFolder(catDir.name);
    const catAbs = path.join(HIDDEN_ROOT, catDir.name);
    for (const recDir of fs.readdirSync(catAbs, { withFileTypes: true })) {
      if (!recDir.isDirectory()) continue;
      const recPath = path.join(catAbs, recDir.name, "record.json");
      if (!fs.existsSync(recPath)) continue;
      const raw = readRecordWithComments(recPath);
      if (!raw) continue;
      const dirRel = toPosix(path.relative(ROOT, path.join(catAbs, recDir.name)));
      const media = Array.isArray(raw.media) ? raw.media : [];
      const primary = media.find((m) => m?.role === "primary") || media[0];
      const original = primary?.file ? `${dirRel}/${primary.file}` : "";
      list.push(
        normalizeRecord(
          {
            ...raw,
            id: recDir.name,
            category,
            categoryGroup,
            image: original,
            imageOriginal: original,
          },
          "hidden",
          dirRel
        )
      );
    }
  }
  return list;
}

function loadAllNodes({ includeOrigin = true, forceRefreshOrigin = false } = {}) {
  const rawVisible = fs.existsSync(UMBRELLAS_FILE)
    ? JSON.parse(fs.readFileSync(UMBRELLAS_FILE, "utf8"))
    : [];

  const own = [];
  const contributed = [];
  for (const r of rawVisible) {
    if (r.submissionType === "contributed") {
      contributed.push(normalizeRecord(r, "contributed"));
    } else {
      own.push(normalizeRecord(r, "own"));
    }
  }
  const hidden = loadHiddenRecords();

  let originStats = null;
  if (includeOrigin) {
    const ownCandidates = [...own, ...hidden.filter((r) => r.submissionType !== "contributed")];
    const originIdx = buildOriginIndex(ownCandidates, { forceRefresh: forceRefreshOrigin });
    originStats = originIdx.stats || null;
    if (originIdx.available && originIdx.byRecord) {
      for (const rec of ownCandidates) {
        const extraEntries = originIdx.byRecord[rec.key];
        if (!extraEntries?.length) continue;
        const originMedia = buildOriginMediaItems(extraEntries);
        rec.media = [...rec.media, ...originMedia];
        rec.originMediaCount = originMedia.length;
      }
    }
  }

  return { own, contributed, hidden, originStats };
}

function stripRaw(rec) {
  const { _raw, ...pub } = rec;
  return pub;
}

function loadSelection() {
  const empty = { version: 1, updatedAt: "", items: {}, lastExport: null };
  if (!fs.existsSync(SELECTION_FILE)) return empty;
  try {
    const parsed = JSON.parse(fs.readFileSync(SELECTION_FILE, "utf8"));
    return {
      version: 1,
      updatedAt: String(parsed?.updatedAt || ""),
      items: parsed?.items && typeof parsed.items === "object" ? parsed.items : {},
      lastExport: parsed?.lastExport || null,
    };
  } catch {
    return empty;
  }
}

function writeSelectionAtomic(data) {
  const dir = path.dirname(SELECTION_FILE);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${SELECTION_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, SELECTION_FILE);
}

function loadTheme() {
  try {
    const raw = JSON.parse(fs.readFileSync(THEME_FILE, "utf8"));
    return {
      iconStroke: Number(raw.iconStroke) || 1.2,
      lightBg: raw.lightBg || "#fafafa",
      darkBg: raw.darkBg || "#141515",
    };
  } catch {
    return { iconStroke: 1.2, lightBg: "#fafafa", darkBg: "#141515" };
  }
}

// ---------- 排序与 CSV 工具 ----------
function isUnknownValue(v) {
  const s = String(v || "").trim().toLowerCase();
  return !s || s === "unknown" || s === "(unknown)";
}

function compareText(a, b) {
  return String(a || "").localeCompare(String(b || ""), undefined, { numeric: true });
}

function sortRecords(list, sortBy, sortDir, starsByKey) {
  const dir = sortDir === "desc" ? -1 : 1;
  return list.toSorted((a, b) => {
    let cmp = 0;
    if (sortBy === "stars") {
      const sa = starsByKey(a.key);
      const sb = starsByKey(b.key);
      // 星级排序默认高星在前（asc: 3→1，desc: 1→3）
      cmp = (sb - sa) * dir;
    } else if (sortBy === "location") {
      const la = isUnknownValue(a.prefecture) ? "\uffff" : a.prefecture;
      const lb = isUnknownValue(b.prefecture) ? "\uffff" : b.prefecture;
      cmp = compareText(la, lb) * dir;
    } else if (sortBy === "type") {
      const ta = isUnknownValue(a.typeLabel) ? "\uffff" : a.typeLabel;
      const tb = isUnknownValue(b.typeLabel) ? "\uffff" : b.typeLabel;
      cmp = compareText(ta, tb) * dir;
    } else {
      const tA = a.timestamp ?? Number.POSITIVE_INFINITY;
      const tB = b.timestamp ?? Number.POSITIVE_INFINITY;
      cmp = (tA - tB) * dir;
    }
    if (cmp !== 0) return cmp;
    const tA = a.timestamp ?? Number.POSITIVE_INFINITY;
    const tB = b.timestamp ?? Number.POSITIVE_INFINITY;
    if (tA !== tB) return tA - tB;
    if (a.sourceIndex !== b.sourceIndex) return a.sourceIndex - b.sourceIndex;
    return compareText(a.labelId, b.labelId);
  });
}

function formatCsv(rows) {
  return rows
    .map((row) =>
      row
        .map((v) => {
          const s = v == null ? "" : String(v);
          return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(",")
    )
    .join("\r\n");
}

function writeUtf16Csv(filePath, rows) {
  fs.writeFileSync(filePath, Buffer.from("\uFEFF" + formatCsv(rows), "utf16le"));
}

function oneLine(s) {
  return String(s || "")
    .replace(/\r?\n/g, " ")
    .replace(/ {2,}/g, " ")
    .trim();
}

function titleField(rec) {
  if (!rec.titleJa && !rec.titleEn) return "";
  return rec.titleJa && rec.titleEn
    ? `(${rec.titleJa}/${rec.titleEn})`
    : `(${rec.titleJa || rec.titleEn})`;
}

function starsDisplay(n) {
  return n > 0 ? "★".repeat(Math.min(3, Math.max(0, n))) : "";
}

function likeDisplay(liked) {
  return liked ? "♥" : "";
}

function winPath(p) {
  return p.replace(/\//g, "\\");
}

function loadExportManifest() {
  if (!fs.existsSync(EXPORT_MANIFEST_FILE)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(EXPORT_MANIFEST_FILE, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveExportManifestAtomic(manifest) {
  const dir = path.dirname(EXPORT_MANIFEST_FILE);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${EXPORT_MANIFEST_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, EXPORT_MANIFEST_FILE);
}

async function materializeImage(srcAbs, destAbs, ext, { verifyExisting = false, manifest = null } = {}) {
  const srcStat = fs.statSync(srcAbs);
  const srcKey = path.resolve(srcAbs);
  const destKey = path.resolve(destAbs);
  const ownManifest = manifest == null;
  const activeManifest = manifest || loadExportManifest();
  let manifestDirty = false;

  const destExists = fs.existsSync(destAbs);
  if (destExists) {
    const destStat = fs.statSync(destAbs);
    const prev = activeManifest[destKey];
    const manifestMatches =
      prev &&
      prev.srcAbs === srcKey &&
      prev.srcSize === srcStat.size &&
      Math.abs((prev.srcMtimeMs || 0) - srcStat.mtimeMs) < 1000 &&
      prev.destSize === destStat.size;
    if (manifestMatches) return false;

    const sourceChanged =
      (prev && prev.srcAbs !== srcKey) ||
      srcStat.mtimeMs > destStat.mtimeMs + 1000;

    if (!sourceChanged && !verifyExisting) {
      activeManifest[destKey] = {
        srcAbs: srcKey,
        srcSize: srcStat.size,
        srcMtimeMs: srcStat.mtimeMs,
        destSize: destStat.size,
      };
      if (ownManifest) saveExportManifestAtomic(activeManifest);
      return false;
    }
  }

  const tempAbs = path.join(
    "/private/tmp",
    `fu-book-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}${path.extname(destAbs)}`
  );
  let wroteFile = false;
  try {
    try {
      await sharp(srcAbs).rotate().toFile(tempAbs);
    } catch (error) {
      if (!CONVERT_EXT.has(ext)) throw error;
      execFileSync("sips", ["-s", "format", "jpeg", srcAbs, "--out", tempAbs], {
        stdio: "ignore",
      });
    }

    let sameBytes = false;
    if (destExists) {
      const tempStat = fs.statSync(tempAbs);
      const destStat = fs.statSync(destAbs);
      if (tempStat.size === destStat.size) {
        sameBytes = Buffer.compare(fs.readFileSync(tempAbs), fs.readFileSync(destAbs)) === 0;
      }
    }

    if (!sameBytes) {
      fs.copyFileSync(tempAbs, destAbs);
      wroteFile = true;
    }

    const finalDestStat = fs.statSync(destAbs);
    activeManifest[destKey] = {
      srcAbs: srcKey,
      srcSize: srcStat.size,
      srcMtimeMs: srcStat.mtimeMs,
      destSize: finalDestStat.size,
    };
    manifestDirty = true;
  } finally {
    fs.rmSync(tempAbs, { force: true });
  }

  if (ownManifest && manifestDirty) {
    saveExportManifestAtomic(activeManifest);
  }
  return wroteFile;
}

async function ensureExportAssets(selectedRecords, outRoot) {
  const imgOut = path.join(outRoot, "images");
  const thumbOut = path.join(outRoot, "thumbs");
  const videoOut = path.join(outRoot, "videos");
  fs.mkdirSync(imgOut, { recursive: true });
  fs.mkdirSync(thumbOut, { recursive: true });
  fs.mkdirSync(videoOut, { recursive: true });

  const manifest = loadExportManifest();
  const imgRel = {};
  const thumbRel = {};
  const usedNames = new Set();
  let madeImg = 0;
  let madeThumb = 0;

  for (const rec of selectedRecords) {
    const baseNm = safeFolderName(rec);
    let nm = baseNm;
    if (usedNames.has(nm)) {
      let k = 2;
      while (usedNames.has(`${baseNm}__${k}`)) k++;
      nm = `${baseNm}__${k}`;
    }
    usedNames.add(nm);

    const siteMedia = rec.media.filter((m) => !m.isOrigin);
    const primaryMedia =
      siteMedia.find((m) => !m.isVideo && m.role === "primary") || siteMedia.find((m) => !m.isVideo);
    if (!primaryMedia) continue;

    const destDir = path.join(imgOut, nm);
    fs.mkdirSync(destDir, { recursive: true });

    // 与 scripts/export-book.mjs 保持完全一致：主图 <ID>.<ext>，补充图从 _1 开始（<ID>_1, <ID>_2...）
    let extraK = 1;
    let vidK = 0;
    for (const m of siteMedia) {
      const mAbs = path.join(ROOT, m.originalRel);
      if (!fs.existsSync(mAbs)) continue;
      const ext = path.extname(mAbs).toLowerCase();
      if (m.isVideo) {
        vidK++;
        const vAbs = path.join(videoOut, `${nm}_v${vidK}${ext}`);
        if (!fs.existsSync(vAbs)) fs.copyFileSync(mAbs, vAbs);
        continue;
      }
      const outExt = CONVERT_EXT.has(ext) ? ".jpg" : ext;
      const isPrimary = m === primaryMedia;
      const destName = isPrimary ? `${nm}${outExt}` : `${nm}_${extraK++}${outExt}`;
      const destAbs = path.join(destDir, destName);
      if (await materializeImage(mAbs, destAbs, ext, { manifest })) madeImg++;
      if (isPrimary) imgRel[rec.key] = `images/${nm}/${destName}`;
    }

    const primaryAbs = path.join(ROOT, primaryMedia.originalRel);
    const tName = `${nm}.jpg`;
    const tAbs = path.join(thumbOut, tName);
    if (!fs.existsSync(tAbs) && fs.existsSync(primaryAbs)) {
      const tTemp = path.join(
        "/private/tmp",
        `fu-thumb-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`
      );
      try {
        await sharp(primaryAbs)
          .rotate()
          .resize({ width: 600, height: 600, fit: "inside", withoutEnlargement: true })
          .jpeg()
          .toFile(tTemp);
        fs.copyFileSync(tTemp, tAbs);
        madeThumb++;
      } finally {
        fs.rmSync(tTemp, { force: true });
      }
    }
    if (fs.existsSync(tAbs)) thumbRel[rec.key] = `thumbs/${tName}`;
  }

  saveExportManifestAtomic(manifest);
  return { imgRel, thumbRel, madeImg, madeThumb };
}

function nextSelectedVersionDir(selectedRoot) {
  fs.mkdirSync(selectedRoot, { recursive: true });
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  let maxVer = -1;
  for (const entry of fs.readdirSync(selectedRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const m = entry.name.match(new RegExp(`^${dateStr}_v(\\d+)$`));
    if (m) maxVer = Math.max(maxVer, Number(m[1]));
  }
  const folderName = `${dateStr}_v${maxVer + 1}`;
  const fullPath = path.join(selectedRoot, folderName);
  fs.mkdirSync(fullPath, { recursive: true });
  return { folderName, fullPath };
}

async function runSelectedExport(payload) {
  const validNodes = new Set(["own", "contributed", "hidden"]);
  const requestedNodes = Array.isArray(payload?.nodes)
    ? payload.nodes.filter((n) => validNodes.has(n))
    : ["own"];
  if (!requestedNodes.length) {
    throw new BookApiError(400, "请至少选择一个要导出的节点。");
  }

  const minStars = Math.min(3, Math.max(1, Number(payload?.minStars) || 1));
  const onlyLiked = Boolean(payload?.onlyLiked);
  const sortBy = ["time", "location", "type", "stars"].includes(payload?.sortBy)
    ? payload.sortBy
    : "time";
  const sortDir = payload?.sortDir === "desc" ? "desc" : "asc";
  const includeAllIndexes = Boolean(payload?.includeAllIndexes);

  const allNodes = loadAllNodes();
  const selection = loadSelection();
  const starsOf = (key) => Number(selection.items[key]?.stars) || 0;
  const likedOf = (key) => Boolean(selection.items[key]?.liked);
  const noteOf = (key) => String(selection.items[key]?.note || "").trim();

  const pickedByNode = {};
  const allPicked = [];
  for (const node of requestedNodes) {
    const matched = allNodes[node].filter((r) =>
      onlyLiked ? likedOf(r.key) : starsOf(r.key) >= minStars
    );
    const sorted = sortRecords(matched, sortBy, sortDir, starsOf);
    pickedByNode[node] = sorted;
    allPicked.push(...sorted);
  }

  if (!allPicked.length) {
    throw new BookApiError(
      400,
      onlyLiked
        ? "当前节点下没有标记 ♥ 喜欢的记录，请先按 L 标记后再导出。"
        : `当前条件下没有达到 ${minStars} 星及以上的记录，请先标星再导出。`
    );
  }

  const outRoot = getExportRoot();
  const selectedRoot = path.join(outRoot, "selected");
  const { imgRel, thumbRel, madeImg, madeThumb } = await ensureExportAssets(allPicked, outRoot);
  const { folderName, fullPath: outDir } = nextSelectedVersionDir(selectedRoot);

  const UP = "../../";
  const folderLink = (key, label) => {
    if (!imgRel[key]) return "";
    const folderWin = winPath(UP + path.posix.dirname(imgRel[key]) + "/");
    return `=HYPERLINK("${folderWin}","${label}")`;
  };
  const imgCell = (key) => (imgRel[key] ? winPath(UP + imgRel[key]) : "");
  const thumbCell = (key) => (thumbRel[key] ? winPath(UP + thumbRel[key]) : "");

  const createdFiles = [];
  const counts = {};

  if (pickedByNode.own?.length) {
    const head = [
      "@Image", "Folder", "ID", "Stars", "Like", "Title", "Type", "Date",
      "Object", "State", "Location", "Story_JP", "Story_EN", "BookNote",
    ];
    const rows = [
      head,
      ...pickedByNode.own.map((r) => [
        imgCell(r.key),
        folderLink(r.key, r.labelId),
        r.labelId,
        starsDisplay(starsOf(r.key)),
        likeDisplay(likedOf(r.key)),
        titleField(r),
        r.typeLabel,
        r.dateDisplay,
        r.objectText,
        r.stateText,
        r.locationText,
        oneLine(r.storyJa),
        oneLine(r.storyEn),
        oneLine(noteOf(r.key)),
      ]),
    ];
    writeUtf16Csv(path.join(outDir, "book-own.csv"), rows);
    createdFiles.push("book-own.csv");
    counts.own = pickedByNode.own.length;
  }

  if (pickedByNode.contributed?.length) {
    const head = [
      "@Image", "Folder", "ID", "Stars", "Like", "Date",
      "Location", "PhotoBy", "Note_JP", "Note_EN", "BookNote",
    ];
    const rows = [
      head,
      ...pickedByNode.contributed.map((r) => [
        imgCell(r.key),
        folderLink(r.key, r.labelId),
        r.labelId,
        starsDisplay(starsOf(r.key)),
        likeDisplay(likedOf(r.key)),
        r.dateDisplay,
        r.locationText,
        r.submitter,
        oneLine(r.storyJa),
        oneLine(r.storyEn),
        oneLine(noteOf(r.key)),
      ]),
    ];
    writeUtf16Csv(path.join(outDir, "book-contributed.csv"), rows);
    createdFiles.push("book-contributed.csv");
    counts.contributed = pickedByNode.contributed.length;
  }

  if (pickedByNode.hidden?.length) {
    const head = [
      "@Image", "Folder", "ID", "Stars", "Like", "Source", "Title", "Type", "Date",
      "Object", "State", "Location", "Story_JP", "Story_EN", "PhotoBy", "BookNote",
    ];
    const rows = [
      head,
      ...pickedByNode.hidden.map((r) => [
        imgCell(r.key),
        folderLink(r.key, r.labelId),
        r.labelId,
        starsDisplay(starsOf(r.key)),
        likeDisplay(likedOf(r.key)),
        r.submissionType,
        titleField(r),
        r.typeLabel,
        r.dateDisplay,
        r.objectText,
        r.stateText,
        r.locationText,
        oneLine(r.storyJa),
        oneLine(r.storyEn),
        r.submitter,
        oneLine(noteOf(r.key)),
      ]),
    ];
    writeUtf16Csv(path.join(outDir, "book-hidden.csv"), rows);
    createdFiles.push("book-hidden.csv");
    counts.hidden = pickedByNode.hidden.length;
  }

  const idxHead = [
    "Group", "Source", "Stars", "Like", "ID", "Title_JP", "Title_EN",
    "Location", "Date", "@Thumb", "PageRef",
  ];
  const groupFor = (rec, mode) => {
    if (mode === "location") return isUnknownValue(rec.prefecture) ? "(unknown)" : rec.prefecture;
    if (mode === "type") return isUnknownValue(rec.typeLabel) ? "(unknown)" : rec.typeLabel;
    if (mode === "stars") return starsDisplay(starsOf(rec.key));
    return rec.dateYm || "(no date)";
  };
  const buildIdxRows = (list, mode) => [
    idxHead,
    ...list.map((r) => [
      groupFor(r, mode),
      r.hidden ? `hidden-${r.submissionType}` : r.submissionType,
      starsDisplay(starsOf(r.key)),
      likeDisplay(likedOf(r.key)),
      r.labelId,
      r.titleJa,
      r.titleEn,
      r.locationText,
      r.dateDisplay,
      thumbCell(r.key),
      `{{PAGE:${r.labelId}}}`,
    ]),
  ];

  if (includeAllIndexes) {
    const byTime = sortRecords(allPicked, "time", "asc", starsOf);
    const byLoc = sortRecords(allPicked, "location", "asc", starsOf);
    const byType = sortRecords(allPicked, "type", "asc", starsOf);
    writeUtf16Csv(path.join(outDir, "index-by-time.csv"), buildIdxRows(byTime, "time"));
    writeUtf16Csv(path.join(outDir, "index-by-location.csv"), buildIdxRows(byLoc, "location"));
    writeUtf16Csv(path.join(outDir, "index-by-type.csv"), buildIdxRows(byType, "type"));
    createdFiles.push("index-by-time.csv", "index-by-location.csv", "index-by-type.csv");
  } else {
    const orderedAll = sortRecords(allPicked, sortBy, sortDir, starsOf);
    writeUtf16Csv(path.join(outDir, "index.csv"), buildIdxRows(orderedAll, sortBy));
    createdFiles.push("index.csv");
  }

  const lastExport = {
    timestamp: new Date().toISOString(),
    folderName,
    outputDir: outDir,
    files: createdFiles,
    counts,
    total: allPicked.length,
    minStars,
    onlyLiked,
    sortBy,
    generatedImages: madeImg,
    generatedThumbs: madeThumb,
  };

  await enqueueWrite(() => {
    const cur = loadSelection();
    cur.lastExport = lastExport;
    cur.updatedAt = new Date().toISOString();
    writeSelectionAtomic(cur);
  });

  return { ok: true, ...lastExport };
}

function enqueueWrite(task) {
  const next = writeQueue.then(task);
  writeQueue = next.catch(() => {});
  return next;
}

function openExportFolder(payload) {
  const target = String(payload?.dir || "").trim();
  const selectedRoot = path.resolve(getExportRoot(), "selected");
  const resolved = path.resolve(target || selectedRoot);
  if (
    resolved !== selectedRoot &&
    !resolved.startsWith(selectedRoot + path.sep)
  ) {
    throw new BookApiError(403, "仅允许打开书籍导出目录。");
  }
  if (!fs.existsSync(resolved)) {
    throw new BookApiError(404, "导出目录不存在。");
  }
  return new Promise((resolve, reject) => {
    execFile("open", [resolved], (error) => {
      if (error) reject(new BookApiError(500, `打开目录失败：${error.message}`));
      else resolve({ ok: true });
    });
  });
}

function detectRunningInDesignApp() {
  return new Promise((resolve) => {
    execFile("pgrep", ["-lf", "Adobe InDesign"], (error, stdout) => {
      if (error || !stdout) {
        resolve(null);
        return;
      }
      const matches = stdout.match(/Adobe InDesign \d{4}/g);
      if (matches && matches.length) {
        // 优先取版本号最新的运行中 InDesign
        matches.sort((a, b) => b.localeCompare(a));
        resolve(matches[0]);
        return;
      }
      if (/Adobe InDesign\.app/i.test(stdout)) {
        resolve("Adobe InDesign");
        return;
      }
      resolve(null);
    });
  });
}

async function prepareMediaForInDesign(rec, mediaIndex, { mediaSource = "", mediaFile = "" } = {}) {
  const mediaList = Array.isArray(rec.media) ? rec.media : [];
  let targetMedia = null;
  if (mediaFile) {
    targetMedia =
      mediaList.find((m) => {
        if (mediaSource === "origin") return m.isOrigin && m.originFile === mediaFile;
        if (mediaSource === "site") return !m.isOrigin && m.file === mediaFile;
        return (m.isOrigin ? m.originFile : m.file) === mediaFile;
      }) || null;
  }
  if (!targetMedia) {
    const idx = Number.isInteger(mediaIndex) && mediaIndex >= 0 ? mediaIndex : 0;
    targetMedia = mediaList[idx] || mediaList[0];
  }
  if (!targetMedia) {
    throw new BookApiError(404, "该记录没有可置入的图片。");
  }
  if (targetMedia.isVideo) {
    throw new BookApiError(400, "当前选中的是视频附件，无法直接置入 InDesign 印刷页面。");
  }

  const imgRoot = path.join(getExportRoot(), "images");
  const folderName = safeFolderName(rec);
  const destDir = path.join(imgRoot, folderName);
  fs.mkdirSync(destDir, { recursive: true });

  if (targetMedia.isOrigin) {
    const srcAbs = path.join(getOriginDir(), targetMedia.originFile);
    if (!fs.existsSync(srcAbs)) {
      throw new BookApiError(404, "找不到原片文件，请检查 010-Photos/origin 目录。");
    }
    const srcExt = path.extname(srcAbs).toLowerCase();
    const outExt = CONVERT_EXT.has(srcExt) ? ".jpg" : srcExt || ".jpg";
    const origStem = path.basename(targetMedia.originFile, srcExt).replace(/[/\\]/g, "_");
    // 防止极端情况下与主图文件重名
    const primaryStem = folderName.toLowerCase();
    const safeStem = origStem.toLowerCase() === primaryStem ? `${origStem}_origin` : origStem;
    const destName = `${safeStem}${outExt}`;
    const destAbs = path.join(destDir, destName);
    const converted = await materializeImage(srcAbs, destAbs, srcExt, { verifyExisting: true });
    return { destAbs, fileName: destName, converted };
  }

  const srcAbs = path.join(ROOT, targetMedia.originalRel);
  if (!fs.existsSync(srcAbs)) {
    throw new BookApiError(404, "找不到原始图片文件，请检查本地素材目录。");
  }

  const siteMedia = mediaList.filter((m) => !m.isOrigin);
  const primaryMedia =
    siteMedia.find((m) => !m.isVideo && m.role === "primary") ||
    siteMedia.find((m) => !m.isVideo);

  // 与 scripts/export-book.mjs 和 ensureExportAssets 保持完全一致：主图 <ID>.<ext>，补充图从 _1 开始（_1, _2...）
  let destName = "";
  let extraK = 1;
  for (const m of siteMedia) {
    if (m.isVideo) continue;
    const ext = path.extname(m.originalRel).toLowerCase();
    const outExt = CONVERT_EXT.has(ext) ? ".jpg" : ext || ".jpg";
    const isPrimary = m === primaryMedia;
    const candidateName = isPrimary ? `${folderName}${outExt}` : `${folderName}_${extraK++}${outExt}`;
    if (m === targetMedia) {
      destName = candidateName;
      break;
    }
  }
  if (!destName) {
    const ext = path.extname(srcAbs).toLowerCase();
    const outExt = CONVERT_EXT.has(ext) ? ".jpg" : ext || ".jpg";
    destName = `${folderName}${outExt}`;
  }

  const srcExt = path.extname(srcAbs).toLowerCase();
  const destAbs = path.join(destDir, destName);
  const converted = await materializeImage(srcAbs, destAbs, srcExt, { verifyExisting: true });
  return { destAbs, fileName: destName, converted };
}

const INDESIGN_PLACE_JSX = `
(function (imgPath, fitMode) {
  fitMode = fitMode || 'fill';

  if (app.documents.length === 0) {
    return 'ERR|请先在 InDesign 里打开书籍文档。';
  }
  var doc = app.activeDocument;
  if (!app.selection || app.selection.length === 0) {
    return 'ERR|请先在 InDesign 里点击选中 1 个图片框。';
  }
  if (app.selection.length > 1) {
    return 'ERR|当前选中了多个对象，请只选中 1 个图片框。';
  }

  var sel = app.selection[0];
  var cn = sel && sel.constructor ? sel.constructor.name : '';
  if (
    cn === 'TextFrame' || cn === 'Text' || cn === 'InsertionPoint' ||
    cn === 'Character' || cn === 'Word' || cn === 'Line' || cn === 'Paragraph' ||
    cn === 'TextColumn' || cn === 'Story' || cn === 'Table' || cn === 'Cell'
  ) {
    return 'ERR|当前选中的是文本框，请改选一个图片框。';
  }
  if (cn === 'Group') {
    return 'ERR|当前选中的是一个编组，请双击进入或用白箭头选中里面的图片框。';
  }

  var frame = sel;
  if (
    cn === 'Image' || cn === 'PDF' || cn === 'EPS' ||
    cn === 'ImportedPage' || cn === 'Graphic' || cn === 'PICT' || cn === 'WMF' || cn === 'SVG'
  ) {
    frame = sel.parent;
  }

  if (!frame || typeof frame.place !== 'function') {
    return 'ERR|当前选中的对象（' + (cn || '未知') + '）不支持置入图片，请选中一个图片框。';
  }
  try {
    if (frame.locked || (frame.itemLayer && frame.itemLayer.locked)) {
      return 'ERR|这个图片框（或所在图层）已锁定，请先解锁后再置入。';
    }
  } catch (e) {}

  var imgFile = new File(imgPath);
  if (!imgFile.exists) {
    return 'ERR|找不到准备好的图片文件。';
  }

  var outcome = '';
  try {
    app.doScript(
      function () {
        var origFit = null;
        try {
          origFit = frame.frameFittingOptions.fittingOnEmptyFrame;
        } catch (e) {}

        frame.place(imgFile);

        if (fitMode === 'fill') {
          frame.fit(FitOptions.FILL_PROPORTIONALLY);
          frame.fit(FitOptions.CENTER_CONTENT);
        } else if (fitMode === 'fit') {
          frame.fit(FitOptions.PROPORTIONALLY);
          frame.fit(FitOptions.CENTER_CONTENT);
        } else if (fitMode === 'frame') {
          frame.fit(FitOptions.PROPORTIONALLY);
          frame.fit(FitOptions.CENTER_CONTENT);
          frame.fit(FitOptions.FRAME_TO_CONTENT);
        } else if (fitMode === 'keep') {
          if (origFit && origFit !== EmptyFrameFittingOptions.NONE) {
            if (origFit === EmptyFrameFittingOptions.FILL_PROPORTIONALLY) {
              frame.fit(FitOptions.FILL_PROPORTIONALLY);
              frame.fit(FitOptions.CENTER_CONTENT);
            } else if (origFit === EmptyFrameFittingOptions.PROPORTIONALLY) {
              frame.fit(FitOptions.PROPORTIONALLY);
              frame.fit(FitOptions.CENTER_CONTENT);
            } else if (origFit === EmptyFrameFittingOptions.CONTENT_TO_FRAME) {
              frame.fit(FitOptions.CONTENT_TO_FRAME);
            }
          }
        }
        try {
          app.select(frame);
        } catch (e) {}
      },
      ScriptLanguage.JAVASCRIPT,
      undefined,
      UndoModes.ENTIRE_SCRIPT,
      '从选片台置入图片'
    );

    var pgName = '';
    try {
      pgName = frame.parentPage ? String(frame.parentPage.name) : '画板外';
    } catch (e) {
      pgName = '未知页';
    }
    outcome = 'OK|' + doc.name + '|' + pgName;
  } catch (err) {
    outcome = 'ERR|置入失败：' + String(err && err.message ? err.message : err);
  }
  return outcome;
})(arguments[0], arguments[1]);
`;

function buildPlaceAppleScript(appName) {
  if (!/^Adobe InDesign(?: \d{4})?$/.test(appName)) {
    throw new BookApiError(400, "检测到不受支持的 InDesign 应用名称。");
  }
  return `
on run argv
  set jsCode to item 1 of argv
  set imgPath to item 2 of argv
  set fitMode to item 3 of argv
  set shouldActivate to item 4 of argv
  tell application "${appName}"
    set res to do script jsCode language javascript with arguments {imgPath, fitMode}
    if shouldActivate is "1" and res starts with "OK|" then
      activate
    end if
  end tell
  return res
end run
`;
}

function sendMacNotification(title, subtitle, message) {
  const script = `
on run argv
  display notification (item 3 of argv) with title (item 1 of argv) subtitle (item 2 of argv)
end run
`;
  execFile("osascript", ["-e", script, "--", title, subtitle, message], () => {
    // 通知属于附加反馈，失败时静默忽略
  });
}

async function placeImageInInDesign(payload) {
  if (process.platform !== "darwin") {
    throw new BookApiError(400, "一键置入 InDesign 目前仅支持 macOS。");
  }

  const key = String(payload?.key || "").trim();
  if (!key) {
    throw new BookApiError(400, "缺少记录标识。");
  }
  const mediaIndex = Number.isFinite(Number(payload?.mediaIndex))
    ? Math.max(0, Math.floor(Number(payload.mediaIndex)))
    : 0;
  const mediaSource =
    payload?.mediaSource === "origin"
      ? "origin"
      : payload?.mediaSource === "site"
        ? "site"
        : "";
  const mediaFile = typeof payload?.mediaFile === "string" ? payload.mediaFile.trim() : "";
  const validFitModes = new Set(["fill", "fit", "keep", "frame"]);
  const fitMode = validFitModes.has(payload?.fitMode) ? payload.fitMode : "fill";
  const activateApp = payload?.activateApp !== false;

  const allNodes = loadAllNodes();
  const allRecs = [...allNodes.own, ...allNodes.contributed, ...allNodes.hidden];
  const rec = allRecs.find((r) => r.key === key);
  if (!rec) {
    throw new BookApiError(404, "找不到该条记录，请先刷新选片台数据。");
  }

  const appName = await detectRunningInDesignApp();
  if (!appName) {
    throw new BookApiError(400, "未检测到正在运行的 Adobe InDesign，请先打开 InDesign 和书籍文档。");
  }

  const { destAbs, fileName, converted } = await prepareMediaForInDesign(rec, mediaIndex, {
    mediaSource,
    mediaFile,
  });

  const appleScript = buildPlaceAppleScript(appName);
  const rawResult = await new Promise((resolve, reject) => {
    execFile(
      "osascript",
      [
        "-e",
        appleScript,
        "--",
        INDESIGN_PLACE_JSX,
        destAbs,
        fitMode,
        activateApp ? "1" : "0",
      ],
      { timeout: 20000 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || error.message || "").trim();
          reject(new BookApiError(500, `无法与 ${appName} 通信：${detail}`));
          return;
        }
        resolve(String(stdout || "").trim());
      }
    );
  });

  if (!rawResult.startsWith("OK|")) {
    const msg = rawResult.startsWith("ERR|")
      ? rawResult.slice(4)
      : `InDesign 返回异常：${rawResult || "无响应"}`;
    throw new BookApiError(400, msg);
  }

  const [, docName = "", pageName = ""] = rawResult.split("|");
  const pageLabel = pageName === "画板外" || pageName === "未知页" ? pageName : `第 ${pageName} 页`;

  if (activateApp) {
    sendMacNotification(
      "已置入 InDesign",
      docName || appName,
      `${pageLabel} · ${fileName}`
    );
  }

  return {
    ok: true,
    appName,
    docName,
    pageName,
    pageLabel,
    fileName,
    destPath: destAbs,
    converted,
    fitMode,
  };
}

export async function handleBookApi(pathname, payload) {
  switch (pathname) {
    case "/api/book/state": {
      const nodes = loadAllNodes({
        includeOrigin: true,
        forceRefreshOrigin: Boolean(payload?.refreshOrigin),
      });
      const selection = loadSelection();
      return {
        theme: loadTheme(),
        exportBaseDir: path.join(getExportRoot(), "selected"),
        originStats: nodes.originStats,
        selection,
        nodes: {
          own: nodes.own.map(stripRaw),
          contributed: nodes.contributed.map(stripRaw),
          hidden: nodes.hidden.map(stripRaw),
        },
      };
    }

    case "/api/book/save-selection": {
      return enqueueWrite(() => {
        const cur = loadSelection();
        if (typeof payload?.key === "string" && payload.key) {
          const prev = cur.items[payload.key] || {};
          const stars =
            payload.stars === undefined
              ? Math.min(3, Math.max(0, Math.round(Number(prev.stars) || 0)))
              : Math.min(3, Math.max(0, Math.round(Number(payload.stars) || 0)));
          const liked =
            payload.liked === undefined ? Boolean(prev.liked) : Boolean(payload.liked);
          const note = String(payload.note ?? prev.note ?? "").slice(0, 300);
          if (stars === 0 && !liked && !note.trim()) {
            delete cur.items[payload.key];
          } else {
            cur.items[payload.key] = { stars, liked, note };
          }
        } else if (payload?.items && typeof payload.items === "object") {
          const nextItems = {};
          for (const [k, v] of Object.entries(payload.items)) {
            if (!v || typeof v !== "object") continue;
            const stars = Math.min(3, Math.max(0, Math.round(Number(v.stars) || 0)));
            const liked = Boolean(v.liked);
            const note = String(v.note || "").slice(0, 300);
            if (stars > 0 || liked || note.trim()) nextItems[k] = { stars, liked, note };
          }
          cur.items = nextItems;
        } else {
          throw new BookApiError(400, "无效的选片保存数据。");
        }
        cur.updatedAt = new Date().toISOString();
        writeSelectionAtomic(cur);
        return { ok: true, updatedAt: cur.updatedAt };
      });
    }

    case "/api/book/export":
      return runSelectedExport(payload);

    case "/api/book/open-folder":
      return openExportFolder(payload);

    case "/api/book/place-in-indesign":
      return placeImageInInDesign(payload);

    default:
      throw new BookApiError(404, `Unknown book endpoint: ${pathname}`);
  }
}
