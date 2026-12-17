// 本地编辑后台共享路径、错误类、校验与数据库重建辅助函数
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  mergeRecordMediaWithFolder,
  readRecordFile,
  stringifyRecordWithComments,
  isImageFile,
  isVideoFile,
} from "../record-utils.mjs";
import { generateDerivatives, isDerivableImage, isHeicFile } from "../image-derivatives.mjs";

const execFileAsync = promisify(execFile);

export const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const recordsRoot = path.join(rootDir, "filebox", "records");
// 用户「修改记录」撤回功能：删除的标点先移到这里（软删除），需要时可原位恢复；图片一并保留，不进仓库。
export const trashRoot = path.join(rootDir, "filebox", ".trash");
// 用户「隐藏标点」功能：隐藏 = 搬到这里保留分类子路径，可在「已隐藏」面板里原位恢复；进仓库但不被 umbrellas.json 引用。
export const hiddenRoot = path.join(rootDir, "filebox", "hidden");
export const buildScript = path.join(rootDir, "scripts", "build-umbrellas.mjs");
export const textsPath = path.join(rootDir, "data", "texts.json");
export const siteSettingsPath = path.join(rootDir, "data", "site-settings.json");
export const themePath = path.join(rootDir, "data", "theme.json");
export const markerSettingsPath = path.join(rootDir, "data", "marker-settings.json");
export const editHistoryPath = path.join(path.dirname(siteSettingsPath), ".edit-history.json");

export class ApiError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

// 新增/替换图片后，就地生成缩略图 + 网页版 webp（失败不阻断保存，只记日志）。
export async function makeDerivatives(absImagePath) {
  if (!isDerivableImage(absImagePath)) {
    return;
  }
  try {
    await generateDerivatives(absImagePath, { force: true });
  } catch (err) {
    console.error(`[derivatives] 生成失败 ${absImagePath}: ${err.message}`);
  }
}

// A bilingual field: accepts { ja, en } or a legacy plain string (-> ja slot).
export function sanitizeBilingual(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return { ja: String(value.ja ?? "").trim(), en: String(value.en ?? "").trim() };
  }
  return { ja: String(value ?? "").trim(), en: "" };
}

export function sanitizeCoordinates(value) {
  if (value === null) {
    return null;
  }
  if (!value || typeof value !== "object") {
    return undefined; // leave the field untouched
  }
  const lat = Number(value.lat);
  const lng = Number(value.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  return { lat, lng };
}

export function sanitizeLevels(value) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean)
    .slice(0, 3);
}

export function sanitizeFilename(name) {
  const base = path.basename(String(name || "")).replace(/[^A-Za-z0-9._-]/g, "_");
  if (!base || base === "." || base === ".." || base.startsWith(".")) {
    throw new ApiError(400, "Invalid filename.");
  }
  return base;
}

// 后端最终把关：允许网页原生图片与 HEIC/HEIF（后端会自动转成 jpg 并保留 EXIF）。
const ALLOWED_IMAGE_HINT = "jpg / jpeg / png / webp / gif / avif / heic";
const ALLOWED_VIDEO_HINT = "mp4 / mov / webm / m4v";

export function assertImageFilename(filename) {
  if (!isImageFile(filename) && !isHeicFile(filename)) {
    throw new ApiError(400, `不支持的图片格式「${filename}」。主图只能是：${ALLOWED_IMAGE_HINT}。`);
  }
}

export function assertMediaFilename(filename) {
  if (!isImageFile(filename) && !isHeicFile(filename) && !isVideoFile(filename)) {
    throw new ApiError(400, `不支持的文件格式「${filename}」。图片：${ALLOWED_IMAGE_HINT}；视频：${ALLOWED_VIDEO_HINT}。`);
  }
}

// A category is the whole folder name, e.g. "hookable(affordance)" or "unknown".
export function sanitizeCategory(name) {
  const raw = String(name || "unknown").trim();
  if (!/^[A-Za-z0-9 _()-]+$/.test(raw) || raw.includes("..")) {
    return "unknown";
  }
  return raw;
}

export function decodeImageData(dataBase64) {
  if (typeof dataBase64 !== "string" || !dataBase64) {
    throw new ApiError(400, "Missing image data.");
  }
  const comma = dataBase64.indexOf(",");
  const raw = dataBase64.startsWith("data:") && comma >= 0 ? dataBase64.slice(comma + 1) : dataBase64;
  const buffer = Buffer.from(raw, "base64");
  if (!buffer.length) {
    throw new ApiError(400, "Image data could not be decoded.");
  }
  return buffer;
}

export function isPathStrictlyInside(targetPath, rootPath) {
  const resolvedTarget = path.resolve(targetPath);
  const resolvedRoot = path.resolve(rootPath);
  return resolvedTarget.startsWith(resolvedRoot + path.sep);
}

export async function writeFileAtomic(filePath, content, encoding = "utf8") {
  const dir = path.dirname(filePath);
  const tmpPath = path.join(dir, `.${path.basename(filePath)}.${randomUUID()}.tmp`);
  try {
    await fs.writeFile(tmpPath, content, encoding);
    await fs.rename(tmpPath, filePath);
  } catch (error) {
    await fs.rm(tmpPath, { force: true }).catch(() => {});
    throw error;
  }
}

export async function pathExists(target) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

export async function getRecordFiles(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        return getRecordFiles(fullPath);
      }
      return entry.name === "record.json" ? [fullPath] : [];
    }),
  );
  return files.flat();
}

// Resolve a record id (= its folder name) to its record.json path, making sure
// the result stays safely inside filebox/records.
export async function findRecordPathById(id) {
  const files = await getRecordFiles(recordsRoot);
  const match = files.find((file) => path.basename(path.dirname(file)) === id);
  if (!match) {
    return null;
  }
  const resolved = path.resolve(match);
  if (!isPathStrictlyInside(resolved, recordsRoot)) {
    throw new ApiError(400, "Resolved path escaped the records folder.");
  }
  return resolved;
}

// 恢复后把 filebox/hidden 下变空的分类子文件夹逐级删掉（删到 stopRoot 为止），不留空壳。
export async function removeEmptyDirsUpTo(startDir, stopRoot) {
  let dir = path.resolve(startDir);
  const stop = path.resolve(stopRoot);
  while (isPathStrictlyInside(dir, stop)) {
    try {
      const entries = await fs.readdir(dir);
      if (entries.length > 0) {
        break;
      }
      await fs.rmdir(dir);
    } catch {
      break;
    }
    dir = path.dirname(dir);
  }
}

export async function rebuildDatabase() {
  await execFileAsync(process.execPath, [buildScript], { cwd: rootDir });
}

export async function rewriteAndRebuild(recordPath) {
  const record = await readRecordFile(recordPath);
  const merged = await mergeRecordMediaWithFolder(recordPath, record);
  await writeFileAtomic(recordPath, stringifyRecordWithComments(merged), "utf8");
  await rebuildDatabase();
  return merged;
}
