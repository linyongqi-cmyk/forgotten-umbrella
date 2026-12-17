// 选书工作台专属：只读扫描 iCloud 010-Photos/origin 多角度原片，按「编号 + EXIF 拍摄时间」
// 关联到现有自己拍（含隐藏）标点。绝不修改任何原片或网站 record.json / umbrellas.json。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const INDEX_CACHE_FILE = path.join(ROOT, "data", ".book-origin-index.json");
const MEDIA_CACHE_DIR = path.join(os.tmpdir(), "fu-book-origin-cache");

const DEFAULT_ORIGIN_DIR =
  "/Users/eiki/Library/Mobile Documents/com~apple~CloudDocs/iGHONE Works/2025.3.15-忘れられた傘/010-Photos/origin";

const IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"]);
const CONVERT_EXT = new Set([".webp", ".heic", ".heif"]);
const INDEX_SCHEMA_VERSION = 1;

export function getOriginDir() {
  if (process.env.BOOK_ORIGIN_DIR) {
    return path.resolve(process.env.BOOK_ORIGIN_DIR);
  }
  return DEFAULT_ORIGIN_DIR;
}

function readExifDateFast(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(65536);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    const str = buf.subarray(0, n).toString("latin1");
    const matches = str.match(/20\d{2}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}/g);
    if (!matches || !matches.length) return null;
    // EXIF 通常第 1 个是 ModifyDate，第 2 个是 DateTimeOriginal
    const raw = matches[matches.length > 1 ? 1 : 0];
    const iso = raw.replace(/^(\d{4}):(\d{2}):(\d{2}) /, "$1-$2-$3T");
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts)) return null;
    const display = raw.replace(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}:\d{2}).*$/, "$1.$2.$3, $4");
    return { raw, display, ts };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        // 忽略关闭句柄异常
      }
    }
  }
}

function parseExifRawTs(raw) {
  const m = String(raw || "").match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}:\d{2}:\d{2})$/);
  if (!m) return null;
  const ts = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}`);
  return Number.isFinite(ts) ? ts : null;
}

function parseExifDisplayTs(display) {
  const m = String(display || "").match(/^(\d{4})\.(\d{2})\.(\d{2}),\s*(\d{2}):(\d{2})$/);
  if (!m) return null;
  const ts = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00`);
  return Number.isFinite(ts) ? ts : null;
}

// 检测 macOS iCloud 已释放到本地外（dataless）的文件，绝不在同步索引阶段 open/read 它们，
// 否则内核同步回拉 iCloud 文件会整站卡死 server.js 主线程数分钟。
function listDatalessFileNames(originDir) {
  const set = new Set();
  if (process.platform !== "darwin") return set;
  try {
    const out = execFileSync(
      "find",
      [originDir, "-maxdepth", "1", "-type", "f", "-flags", "+dataless", "-print0"],
      { encoding: "utf8", maxBuffer: 4 * 1024 * 1024, timeout: 5000 }
    );
    for (const full of out.split("\0")) {
      if (full) set.add(path.basename(full));
    }
  } catch {
    // 非 macOS 或目录不支持标志查询时优雅退回空集合
  }
  return set;
}

// 即使网站记录变动触发重匹配，也复用此前已提取过的逐文件 EXIF（含旧缓存兼容回填），
// 既避免每次改记录都重扫几百张图，也能保留已被 iCloud 自动释放（dataless）照片的 EXIF。
function loadPreviousFileExifCache(originDir) {
  const map = new Map();
  if (!fs.existsSync(INDEX_CACHE_FILE)) return map;
  try {
    const parsed = JSON.parse(fs.readFileSync(INDEX_CACHE_FILE, "utf8"));
    if (!parsed || (parsed.originDir && parsed.originDir !== originDir)) return map;
    if (parsed.fileExifCache && typeof parsed.fileExifCache === "object") {
      for (const [file, info] of Object.entries(parsed.fileExifCache)) {
        if (info === null) {
          map.set(file, null);
        } else if (info && typeof info === "object" && Number.isFinite(info.ts)) {
          map.set(file, { raw: info.raw || "", display: info.display || "", ts: info.ts });
        }
      }
    }
    if (Array.isArray(parsed.unmatched)) {
      for (const u of parsed.unmatched) {
        if (!u?.file || map.has(u.file)) continue;
        const ts = parseExifRawTs(u.exifRaw) ?? parseExifDisplayTs(u.exifDisplay);
        if (ts != null) {
          map.set(u.file, { raw: u.exifRaw || "", display: u.exifDisplay || "", ts });
        } else if (u.hasExif === false) {
          map.set(u.file, null);
        }
      }
    }
    if (parsed.byRecord && typeof parsed.byRecord === "object") {
      for (const list of Object.values(parsed.byRecord)) {
        if (!Array.isArray(list)) continue;
        for (const entry of list) {
          if (!entry?.file || map.has(entry.file)) continue;
          const ts = parseExifDisplayTs(entry.exifDisplay);
          if (ts != null) {
            map.set(entry.file, { raw: "", display: entry.exifDisplay || "", ts });
          }
        }
      }
    }
  } catch {
    return map;
  }
  return map;
}

function listOriginImageNames(originDir) {
  if (!fs.existsSync(originDir)) return [];
  return fs
    .readdirSync(originDir, { withFileTypes: true })
    .filter((e) => {
      if (!e.isFile() || e.name.startsWith(".")) return false;
      const ext = path.extname(e.name).toLowerCase();
      return IMAGE_EXT.has(ext);
    })
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function computeDirSignature(originDir, fileNames) {
  let dirMtimeMs = 0;
  try {
    dirMtimeMs = Math.round(fs.statSync(originDir).mtimeMs);
  } catch {
    dirMtimeMs = 0;
  }
  return `${INDEX_SCHEMA_VERSION}|${originDir}|${dirMtimeMs}|${fileNames.length}`;
}

function loadCachedIndex(signature, recordSig) {
  if (!fs.existsSync(INDEX_CACHE_FILE)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(INDEX_CACHE_FILE, "utf8"));
    if (
      parsed &&
      parsed.signature === signature &&
      parsed.recordSignature === recordSig &&
      parsed.byRecord &&
      typeof parsed.byRecord === "object"
    ) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

function saveCachedIndex(data) {
  try {
    const tmp = `${INDEX_CACHE_FILE}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
    fs.renameSync(tmp, INDEX_CACHE_FILE);
  } catch {
    // 缓存写入失败不影响选书台运行
  }
}

function buildRecordSignature(records) {
  return records
    .map((r) => {
      const files = (r.media || []).filter((m) => !m.isOrigin).map((m) => m.file || "").sort().join(",");
      return `${r.key}:${r.labelId || ""}:${r.timestamp ?? ""}:${files}`;
    })
    .sort()
    .join("|");
}

function extractRecordStems(rec) {
  const stems = new Set();
  const label = String(rec.labelId || "").trim().toUpperCase();
  if (label) stems.add(label);
  for (const m of rec.media || []) {
    if (!m || m.isOrigin) continue;
    const base = path.basename(m.file || "").replace(/\.[^.]+$/, "").toUpperCase();
    if (base) stems.add(base);
  }
  return stems;
}

function extractRecordStemTimestamps(rec) {
  const map = new Map();
  for (const m of rec.media || []) {
    if (!m || m.isOrigin || !m.photoTime) continue;
    const base = path.basename(m.file || "").replace(/\.[^.]+$/, "").toUpperCase();
    if (!base) continue;
    const raw = String(m.photoTime).trim();
    const parsed = Date.parse(raw);
    const ts = Number.isFinite(parsed)
      ? parsed
      : parseExifRawTs(raw) ?? parseExifDisplayTs(raw);
    if (ts != null) map.set(base, ts);
  }
  return map;
}

export function buildOriginIndex(allOwnRecords, { forceRefresh = false } = {}) {
  const originDir = getOriginDir();
  if (!fs.existsSync(originDir)) {
    return {
      available: false,
      originDir,
      byRecord: {},
      unmatched: [],
      stats: { totalFiles: 0, deduplicated: 0, matchedExtra: 0, matchedRecords: 0, unmatched: 0 },
    };
  }

  const fileNames = listOriginImageNames(originDir);
  const signature = computeDirSignature(originDir, fileNames);
  const recordSig = buildRecordSignature(allOwnRecords);

  if (!forceRefresh) {
    const cached = loadCachedIndex(signature, recordSig);
    if (cached) return { available: true, ...cached };
  }

  const recEntries = allOwnRecords.map((r) => ({
    rec: r,
    key: r.key,
    ts: r.timestamp ?? null,
    stems: extractRecordStems(r),
    stemTimestamps: extractRecordStemTimestamps(r),
    anchors: [],
    extras: [],
  }));

  const prevExifCache = loadPreviousFileExifCache(originDir);
  const datalessFiles = listDatalessFileNames(originDir);
  const nextExifCache = {};
  let skippedDataless = 0;

  const items = fileNames.map((file) => {
    const stem = file.replace(/\.[^.]+$/, "").toUpperCase();
    const numMatch = stem.match(/^IMG_(\d+)/);
    const isDataless = datalessFiles.has(file);
    let exif = null;
    if (isDataless) {
      // iCloud 云端占位文件：有旧缓存直接复用，绝不同步 open/read 触发阻塞下载
      if (prevExifCache.has(file)) {
        exif = prevExifCache.get(file);
      } else {
        skippedDataless++;
      }
    } else if (!forceRefresh && prevExifCache.has(file)) {
      exif = prevExifCache.get(file);
    } else {
      exif = readExifDateFast(path.join(originDir, file));
    }
    if (exif) {
      nextExifCache[file] = { raw: exif.raw || "", display: exif.display || "", ts: exif.ts };
    } else if (!isDataless) {
      nextExifCache[file] = null;
    }
    return {
      file,
      stem,
      num: numMatch ? Number(numMatch[1]) : null,
      isExactImg: /^IMG_\d+$/.test(stem),
      exifRaw: exif?.raw || "",
      exifDisplay: exif?.display || "",
      exifTs: exif?.ts ?? null,
      assigned: null,
      kind: null,
    };
  });

  // 统计同一 IMG_XXXX 编号在 origin 里出现的次数（识别 9999 绕回造成的 _副本 重号）
  const numCounts = new Map();
  for (const it of items) {
    if (it.num !== null) numCounts.set(it.num, (numCounts.get(it.num) || 0) + 1);
  }

  // Pass 1：精确匹配网站已有图片（去重，同时记录每把伞的真实 EXIF 时间锚点）
  for (const it of items) {
    const matches = recEntries.filter((e) => e.stems.has(it.stem));
    if (!matches.length) continue;
    let chosen = matches[0];
    if (matches.length > 1 && it.exifTs != null) {
      matches.sort((a, b) => Math.abs((a.ts ?? 0) - it.exifTs) - Math.abs((b.ts ?? 0) - it.exifTs));
      chosen = matches[0];
    }
    // 防绕回重号：若存在 _副本 兄弟图且时间与记录相差 >15 天，交给 Pass 3 按真实拍摄时间匹配
    if (
      numCounts.get(it.num) > 1 &&
      it.exifTs != null &&
      chosen.ts != null &&
      Math.abs(it.exifTs - chosen.ts) > 15 * 86400 * 1000
    ) {
      continue;
    }
    it.assigned = chosen.key;
    it.kind = "already_in_site";
    const anchorTs = it.exifTs ?? chosen.stemTimestamps.get(it.stem) ?? chosen.ts;
    if (it.num !== null && anchorTs != null) {
      chosen.anchors.push({ num: it.num, ts: anchorTs });
    }
  }

  // Pass 2：带特殊后缀的衍生图（IMG_6667(6780)、IMG_6888_post1、IMG_8465_post、IMG_8697_post、IMG_8684_aipost、_副本 等）
  for (const it of items) {
    if (it.assigned || it.num === null || it.isExactImg) continue;
    const baseStem = `IMG_${String(it.num).padStart(4, "0")}`;
    let cands = recEntries.filter((e) => e.stems.has(baseStem));

    // 若未精确命中标点且属于 _post/_aipost 特殊图（如 IMG_8684_aipost），允许按最近编号（差 <= 5）检查是否有唯一相邻标点；
    // 若无精确标点则保持未匹配进未匹配文件夹由用户核对。
    if (!cands.length) continue;

    let chosen = cands[0];
    if (cands.length > 1 && it.exifTs != null) {
      cands.sort((a, b) => Math.abs((a.ts ?? 0) - it.exifTs) - Math.abs((b.ts ?? 0) - it.exifTs));
      chosen = cands[0];
    }
    if (
      /副本/.test(it.file) &&
      it.exifTs != null &&
      chosen.ts != null &&
      Math.abs(it.exifTs - chosen.ts) > 15 * 86400 * 1000
    ) {
      continue;
    }

    it.assigned = chosen.key;
    it.kind = "named_variant";
    chosen.extras.push(it);
    if (it.exifTs != null) chosen.anchors.push({ num: it.num, ts: it.exifTs });
  }

  // Pass 3：按 EXIF 拍摄时间（<= 3 分钟）+ 编号邻近（差 <= 15，兼容 9999→0001 绕回）归并多角度连拍原片
  const cyclicImgDistance = (a, b) => {
    const raw = Math.abs(a - b);
    return Math.min(raw, Math.abs(10000 - raw));
  };
  for (const it of items) {
    if (it.assigned || it.exifTs == null) continue;
    const cands = [];
    for (const entry of recEntries) {
      let bestDt = Infinity;
      let bestDn = Infinity;
      for (const anchor of entry.anchors) {
        const dt = Math.abs(it.exifTs - anchor.ts);
        const dn = it.num !== null ? cyclicImgDistance(it.num, anchor.num) : 0;
        if (dt <= 180 * 1000 && dn <= 15 && (dt < bestDt || (dt === bestDt && dn < bestDn))) {
          bestDt = dt;
          bestDn = dn;
        }
      }
      if (Number.isFinite(bestDt)) {
        cands.push({ entry, minDt: bestDt, minDn: bestDn });
      }
    }
    if (!cands.length) continue;
    cands.sort((a, b) => a.minDt - b.minDt || a.minDn - b.minDn);
    const winner = cands[0].entry;
    it.assigned = winner.key;
    it.kind = "exif_cluster";
    winner.extras.push(it);
  }

  const byRecord = {};
  let matchedExtra = 0;
  let matchedRecords = 0;
  for (const entry of recEntries) {
    if (!entry.extras.length) continue;
    entry.extras.sort((a, b) => {
      if (a.exifTs != null && b.exifTs != null && a.exifTs !== b.exifTs) {
        return a.exifTs - b.exifTs;
      }
      return a.file.localeCompare(b.file, undefined, { numeric: true });
    });
    byRecord[entry.key] = entry.extras.map((x) => ({
      file: x.file,
      exifDisplay: x.exifDisplay,
      kind: x.kind,
    }));
    matchedExtra += entry.extras.length;
    matchedRecords++;
  }

  const unmatched = items
    .filter((it) => !it.assigned)
    .map((it) => ({
      file: it.file,
      exifRaw: it.exifRaw,
      exifDisplay: it.exifDisplay,
      hasExif: it.exifTs != null,
    }));

  const deduplicated = items.filter((it) => it.kind === "already_in_site").length;
  const payload = {
    signature,
    recordSignature: recordSig,
    originDir,
    updatedAt: new Date().toISOString(),
    stats: {
      totalFiles: items.length,
      deduplicated,
      matchedExtra,
      matchedRecords,
      unmatched: unmatched.length,
      skippedDataless,
    },
    fileExifCache: nextExifCache,
    byRecord,
    unmatched,
  };

  saveCachedIndex(payload);
  return { available: true, ...payload };
}

export function buildOriginMediaItems(originEntries) {
  if (!Array.isArray(originEntries) || !originEntries.length) return [];
  return originEntries.map((item) => {
    const encoded = encodeURIComponent(item.file);
    return {
      file: item.file,
      originFile: item.file,
      source: "origin",
      isOrigin: true,
      role: "origin",
      title: item.exifDisplay ? `${item.file} (${item.exifDisplay})` : item.file,
      exifDisplay: item.exifDisplay || "",
      isVideo: false,
      isIllustration: false,
      srcUrl: `/api/book/origin-media?file=${encoded}&size=web`,
      thumbUrl: `/api/book/origin-media?file=${encoded}&size=thumb`,
    };
  });
}

// 供仅本机 GET /api/book/origin-media?file=...&size=thumb|web 调用
export async function resolveOriginMediaBuffer(fileName, size = "web") {
  const clean = String(fileName || "").trim();
  if (!clean || path.basename(clean) !== clean || clean.startsWith(".")) {
    const err = new Error("无效的图片文件名。");
    err.statusCode = 400;
    throw err;
  }
  const ext = path.extname(clean).toLowerCase();
  if (!IMAGE_EXT.has(ext)) {
    const err = new Error("不支持的图片格式。");
    err.statusCode = 400;
    throw err;
  }

  const originDir = getOriginDir();
  const srcAbs = path.join(originDir, clean);
  if (!fs.existsSync(srcAbs)) {
    const err = new Error("找不到原片文件。");
    err.statusCode = 404;
    throw err;
  }

  const stat = fs.statSync(srcAbs);
  const mode = size === "thumb" ? "thumb" : "web";
  fs.mkdirSync(MEDIA_CACHE_DIR, { recursive: true });
  const nameHash = crypto.createHash("sha1").update(clean).digest("hex").slice(0, 12);
  const cacheKey = `${clean.replace(/[^a-zA-Z0-9._-]/g, "_")}_${nameHash}_${Math.round(stat.mtimeMs)}_${mode}.webp`;
  const cachePath = path.join(MEDIA_CACHE_DIR, cacheKey);

  if (fs.existsSync(cachePath)) {
    return { buffer: fs.readFileSync(cachePath), contentType: "image/webp" };
  }

  try {
    const pipeline = sharp(srcAbs).rotate();
    if (mode === "thumb") {
      pipeline.resize({ width: 260, height: 260, fit: "cover" }).webp({ quality: 78 });
    } else {
      pipeline
        .resize({ width: 1800, height: 1800, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 86 });
    }
    const buffer = await pipeline.toBuffer();
    const tmpCache = `${cachePath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    try {
      fs.writeFileSync(tmpCache, buffer);
      fs.renameSync(tmpCache, cachePath);
    } catch {
      fs.rmSync(tmpCache, { force: true });
    }
    return { buffer, contentType: "image/webp" };
  } catch {
    // 兜底直接返回原图（例如特殊编码 PNG/HEIC）
    if (CONVERT_EXT.has(ext)) {
      const tmpJpg = path.join(MEDIA_CACHE_DIR, `tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.jpg`);
      try {
        execFileSync("sips", ["-s", "format", "jpeg", srcAbs, "--out", tmpJpg], { stdio: "ignore" });
        const buf = fs.readFileSync(tmpJpg);
        return { buffer: buf, contentType: "image/jpeg" };
      } finally {
        fs.rmSync(tmpJpg, { force: true });
      }
    }
    const contentType = ext === ".png" ? "image/png" : "image/jpeg";
    return { buffer: fs.readFileSync(srcAbs), contentType };
  }
}
