import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { mergeRecordMediaWithFolder, readRecordFile } from "./record-utils.mjs";
import { derivativeNames, isDerivableImage, isDerivativeFile } from "./image-derivatives.mjs";
import { exportTables } from "./export-tables.mjs";

const rootDir = process.cwd();
const recordsRoot = path.join(rootDir, "filebox", "records");
const outputPath = path.join(rootDir, "data", "umbrellas.json");

function toPosix(value) {
  return value.split(path.sep).join("/");
}

async function fileExists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

// 一张媒体对应三种前端路径：
//   thumb    —— 400px 缩略图（列表/地图小图）
//   src      —— 1280px 网页版（详情页展示 + 放大时先显示的图）
//   original —— 原图（放大后后台渐进式下载，下完淡入替换 src）
// 生成物缺失（还没 build 过图 / 视频）时优雅回退到原图。
async function resolveMediaPaths(recordDir, file, legacyThumb) {
  const originalRel = toPosix(path.relative(rootDir, path.join(recordDir, file)));
  if (!isDerivableImage(file) || isDerivativeFile(file)) {
    return { src: originalRel, thumb: legacyThumb || originalRel, original: originalRel };
  }
  const names = derivativeNames(file);
  const webAbs = path.join(recordDir, names.web);
  const thumbAbs = path.join(recordDir, names.thumb);
  const [hasWeb, hasThumb] = await Promise.all([fileExists(webAbs), fileExists(thumbAbs)]);
  return {
    src: hasWeb ? toPosix(path.relative(rootDir, webAbs)) : originalRel,
    thumb: hasThumb ? toPosix(path.relative(rootDir, thumbAbs)) : legacyThumb || originalRel,
    original: originalRel,
  };
}

async function getRecordFiles(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = await Promise.all(entries.map(async (entry) => {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return getRecordFiles(fullPath);
    }
    return entry.name === "record.json" ? [fullPath] : [];
  }));
  return files.flat();
}

function parseCategoryFolder(folderName) {
  if (folderName === "unknown") {
    return { category: "unknown", categoryGroup: "" };
  }
  const match = folderName.match(/^(.*)\((.*)\)$/);
  if (!match) {
    return { category: folderName || "unknown", categoryGroup: "" };
  }
  return {
    category: match[1] || "unknown",
    categoryGroup: match[2] || ""
  };
}

function normalizeLevels(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === "string") : [];
}

function normalizeCoordinates(value) {
  if (!value || typeof value !== "object") {
    return null;
  }
  const { lat, lng } = value;
  if (typeof lat !== "number" || typeof lng !== "number") {
    return null;
  }
  return { lat, lng };
}

async function buildUmbrellaItem(recordPath, record) {
  const recordDir = path.dirname(recordPath);
  const recordId = path.basename(recordDir);
  const categoryDir = path.basename(path.dirname(recordDir));
  const { category, categoryGroup } = parseCategoryFolder(categoryDir);
  const primary = Array.isArray(record.media)
    ? record.media.find((item) => item?.role === "primary") || record.media[0]
    : null;

  if (!primary?.file) {
    // 半成品投稿（还没放进能显示的主图，或图片是浏览器不支持的 HEIC 等）不该拖垮整站构建。
    // 跳过它、只打印警告——record.json 原样保留，等补齐主图后重建即可。
    console.warn(`⚠️  跳过（没有可显示的主图）：${toPosix(path.relative(rootDir, recordPath))}`);
    return null;
  }

  const fallbackRecordWeather =
    record.weather && typeof record.weather === "object" ? record.weather : null;

  // 精简打包给前端的天气数据：前端 weather.mjs 渲染只用到 hourly[].time 和 hourly[].code，
  // 去掉 source/fetchedAt/lat/lon/referenceTime/temp 等冗余元数据可显著减小 umbrellas.json 体积。
  // 真源 record.json 保持完整不变，不影响编辑器。
  const compactWeatherForFrontend = (w) => {
    if (!w || typeof w !== "object" || !Array.isArray(w.hourly)) return null;
    const hourly = w.hourly
      .filter((h) => h && typeof h === "object")
      .map((h) => ({ time: h.time, code: h.code }));
    return hourly.length ? { hourly } : null;
  };

  const media = await Promise.all(record.media.map(async (entry) => {
    const paths = await resolveMediaPaths(recordDir, entry.file, entry.legacyThumb);
    const isPrimary = entry.role === "primary";
    const showWeather = typeof entry.showWeather === "boolean" ? entry.showWeather : false;
    const rawWeather =
      (entry.weather && typeof entry.weather === "object" ? entry.weather : null) ||
      (isPrimary ? fallbackRecordWeather : null);
    return {
      id: entry.id || path.parse(entry.file).name,
      file: entry.file,
      src: paths.src,
      thumb: paths.thumb,
      original: paths.original,
      role: isPrimary ? "primary" : "extra",
      title: entry.title || "",
      photoTime: entry.photoTime || "",
      story: entry.story || "",
      // 非破坏性裁剪（不改本地文件，只影响网站显示）。null = 原图。
      crop: entry.crop || null,
      // 仅当该图开启显示天气时才把精简后的天气打包进前端数据；不显示的图省去体积。
      weather: showWeather ? compactWeatherForFrontend(rawWeather) : null,
      showWeather,
      ...(typeof entry.showFileName === "boolean" ? { showFileName: entry.showFileName } : {}),
      ...(typeof entry.showTime === "boolean" ? { showTime: entry.showTime } : {}),
      ...(typeof entry.showBorder === "boolean" ? { showBorder: entry.showBorder } : {}),
    };
  }));

  // 主图（封面）也用网页版展示 + 缩略图，原图留给放大渐进式加载。
  const primaryPaths = media.find((m) => m.file === primary.file) || media[0];

  return {
    sourceIndex: Number.isInteger(record.sourceIndex) ? record.sourceIndex : Number.MAX_SAFE_INTEGER,
    item: {
      id: recordId,
      sourceIndex: Number.isInteger(record.sourceIndex) ? record.sourceIndex : null,
      image: primaryPaths.src,
      imageOriginal: primaryPaths.original,
      photoTime: record.photoTime || primary.photoTime || "",
      time: record.time || "",
      photoCoordinates: normalizeCoordinates(record.photoCoordinates),
      locationCoordinates: normalizeCoordinates(record.locationCoordinates),
      locationText: record.locationText || "",
      title: record.title || "",
      displayId: record.displayId || "",
      umbrellaType: record.umbrellaType || "",
      umbrellaColor: record.umbrellaColor || "",
      umbrellaCount: record.umbrellaCount || "",
      umbrellaUnits: Array.isArray(record.umbrellaUnits) ? record.umbrellaUnits : [],
      story: record.story || "",
      blocks: Array.isArray(record.blocks) ? record.blocks : [],
      editFlag: record.editFlag || "",
      linkedId: record.linkedId || "",
      markerGroupId: typeof record.markerGroupId === "string" ? record.markerGroupId : "",
      markerGroupName: typeof record.markerGroupName === "string" ? record.markerGroupName : "",
      submissionType: record.submissionType === "contributed" ? "contributed" : "own",
      submitter: record.submitter || "",
      submissionChannel: record.submissionChannel || "",
      submissionTime: record.submissionTime || "",
      submitterNote: record.submitterNote || "",
      remarks: record.remarks || "",
      locationApprox: Boolean(record.locationApprox),
      timeApprox: Boolean(record.timeApprox),
      // T7: contributed umbrellas with a deliberately fuzzy location — use a
      // special white-blur focus and an optional per-point zoom.
      blurApprox: Boolean(record.blurApprox),
      approxZoom:
        record.approxZoom !== null && record.approxZoom !== undefined && record.approxZoom !== "" && Number.isFinite(Number(record.approxZoom))
          ? Number(record.approxZoom)
          : null,
      // T7: optional text shown under the pin in the blurred focus view (defaults
      // to the display address when blank).
      blurLabel: record.blurLabel || "",
      categoryGroup,
      category,
      thumb: primaryPaths.thumb || primary.legacyThumb || "",
      media,
      locationLevels: normalizeLevels(record.locationLevels)
    }
  };
}

const recordFiles = await getRecordFiles(recordsRoot);
const builtItems = [];

for (const recordFile of recordFiles) {
  const rawRecord = await readRecordFile(recordFile);
  const record = await mergeRecordMediaWithFolder(recordFile, rawRecord);
  const built = await buildUmbrellaItem(recordFile, record);
  if (built) {
    builtItems.push(built);
  }
}

builtItems.sort((a, b) => {
  if (a.sourceIndex !== b.sourceIndex) {
    return a.sourceIndex - b.sourceIndex;
  }
  return a.item.id.localeCompare(b.item.id);
});

const outputItems = builtItems.map(({ item }) => item);
const pendingOutput = `${outputPath}.${randomUUID()}.tmp`;
try {
  await fs.writeFile(pendingOutput, `${JSON.stringify(outputItems)}\n`, { flag: "wx" });
  await fs.rename(pendingOutput, outputPath);
} catch (error) {
  await fs.rm(pendingOutput, { force: true });
  throw error;
}

// 顺带重生成两张总览表格（导出表格/*.csv），随记录内容自动同步。失败不影响主构建。
let tableStats = null;
try {
  tableStats = await exportTables();
} catch (error) {
  console.warn("导出表格失败（不影响 umbrellas.json）：", error?.message || error);
}

console.log(JSON.stringify({ recordCount: outputItems.length, outputPath: toPosix(path.relative(rootDir, outputPath)), tables: tableStats }, null, 2));
