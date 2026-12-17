// 本地编辑后台：媒体元数据、图片上传/删除与逐图天气抓取
import fs from "node:fs/promises";
import path from "node:path";
import {
  mergeRecordMediaWithFolder,
  readRecordFile,
  stringifyRecordWithComments,
  isImageFile,
} from "../record-utils.mjs";
import { parseExif } from "../exif.mjs";
import { fetchWeatherData } from "../weather.mjs";
import { removeDerivatives, isDerivativeFile, normalizeUploadedImage } from "../image-derivatives.mjs";
import {
  ApiError,
  makeDerivatives,
  findRecordPathById,
  sanitizeCoordinates,
  sanitizeFilename,
  assertMediaFilename,
  decodeImageData,
  writeFileAtomic,
  rebuildDatabase,
} from "./shared.mjs";

// Crop = { aspect, scale, posX, posY } or null (原图). Numbers are clamped.
const CROP_ASPECTS = new Set(["1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3"]);

export function sanitizeCrop(value) {
  if (!value || typeof value !== "object") {
    return null;
  }
  // "custom" = 自由比例 (user-dragged box ratio, stored in ar). "free" = 原图.
  const aspect = value.aspect === "custom" ? "custom" : CROP_ASPECTS.has(value.aspect) ? value.aspect : "free";
  const scale = Number.isFinite(value.scale) ? Math.min(4, Math.max(1, value.scale)) : 1;
  const posX = Number.isFinite(value.posX) ? Math.min(100, Math.max(0, value.posX)) : 50;
  const posY = Number.isFinite(value.posY) ? Math.min(100, Math.max(0, value.posY)) : 50;
  // No real crop (original aspect, no zoom, centered) → store null to keep records clean.
  if (aspect === "free" && scale === 1 && posX === 50 && posY === 50) {
    return null;
  }
  const out = { aspect, scale, posX, posY };
  if ((aspect === "free" || aspect === "custom") && Number.isFinite(value.ar) && value.ar > 0) {
    out.ar = value.ar;
  }
  return out;
}

// Merge editor-supplied media metadata onto the existing entries, keeping the
// editor's order. Anything missing falls back to the stored value.
export function applyMediaMetadata(existing, incoming) {
  const existingByFile = new Map(
    (Array.isArray(existing) ? existing : []).filter((item) => item?.file).map((item) => [item.file, item]),
  );
  return incoming
    .filter((item) => item && typeof item.file === "string")
    .map((item) => {
      const file = path.basename(item.file);
      const prev = existingByFile.get(file) || {};
      const role = item.role === "primary" ? "primary" : "extra";
      return {
        id: typeof item.id === "string" && item.id ? item.id : prev.id || "",
        file,
        role,
        title: typeof item.title === "string" ? item.title : prev.title || "",
        photoTime: typeof item.photoTime === "string" ? item.photoTime : prev.photoTime || "",
        story: typeof item.story === "string" ? item.story : prev.story || "",
        legacyThumb: prev.legacyThumb || "",
        // 非破坏性裁剪；editor 传 null/对象，缺省沿用旧值。
        crop: Object.prototype.hasOwnProperty.call(item, "crop") ? sanitizeCrop(item.crop) : prev.crop ?? null,
        // 天气：编辑器不回传 weather 本体（由「获取天气」接口写），保存时沿用旧值。
        weather: prev.weather ?? null,
        // 「显示天气」勾选框：editor 回传布尔就用它，否则沿用旧值（新上传默认关闭）。
        showWeather:
          typeof item.showWeather === "boolean"
            ? item.showWeather
            : typeof prev.showWeather === "boolean"
              ? prev.showWeather
              : false,
        ...(typeof item.showTime === "boolean"
          ? { showTime: item.showTime }
          : typeof prev.showTime === "boolean"
            ? { showTime: prev.showTime }
            : {}),
        ...(typeof item.showFileName === "boolean"
          ? { showFileName: item.showFileName }
          : typeof prev.showFileName === "boolean"
            ? { showFileName: prev.showFileName }
            : {}),
        ...(role !== "primary" && typeof item.showBorder === "boolean"
          ? { showBorder: item.showBorder }
          : role !== "primary" && typeof prev.showBorder === "boolean"
            ? { showBorder: prev.showBorder }
            : {}),
      };
    });
}

// Add (or replace) an image file inside an existing record folder.
export async function uploadImage(payload) {
  const id = typeof payload?.id === "string" ? payload.id.trim() : "";
  const recordPath = id ? await findRecordPathById(id) : null;
  if (!recordPath) {
    throw new ApiError(404, `No record found for id "${id}".`);
  }
  const rawFilename = sanitizeFilename(payload.filename);
  assertMediaFilename(rawFilename); // 追加的媒体：图片（含 HEIC 自动转 jpg）或视频，其它一律拒绝
  const rawBuffer = decodeImageData(payload.dataBase64);
  let filename = rawFilename;
  let buffer = rawBuffer;
  let convertedFromHeic = false;
  try {
    const normalized = await normalizeUploadedImage(rawFilename, rawBuffer);
    filename = normalized.filename;
    buffer = normalized.buffer;
    convertedFromHeic = normalized.convertedFromHeic;
  } catch (err) {
    throw new ApiError(400, err.message);
  }
  const savedImagePath = path.join(path.dirname(recordPath), filename);
  await fs.writeFile(savedImagePath, buffer);
  await makeDerivatives(savedImagePath); // 自动生成缩略图 + 网页版

  const exif = parseExif(buffer);
  const record = await readRecordFile(recordPath);
  const media = Array.isArray(record.media) ? record.media : [];
  const existing = media.find((m) => m.file === filename);
  if (existing) {
    if (exif.dateTime && !existing.photoTime) {
      existing.photoTime = exif.dateTime;
    }
  } else {
    media.push({
      id: path.parse(filename).name,
      file: filename,
      role: "extra",
      title: "",
      photoTime: exif.dateTime || "",
      story: "",
      legacyThumb: "",
      showWeather: false,
    });
  }
  record.media = media;
  // 若该记录已有正文/排版块（blocks 非空），把新上传的图片同步追加进 blocks，
  // 避免编辑器预览能看见但公开详情页漏展示。
  if (Array.isArray(record.blocks) && record.blocks.length > 0) {
    const alreadyInBlocks = record.blocks.some((b) => b?.type === "photo" && b.file === filename);
    if (!alreadyInBlocks) {
      record.blocks.push({ type: "photo", file: filename });
    }
  }
  const merged = await mergeRecordMediaWithFolder(recordPath, record);
  await writeFileAtomic(recordPath, stringifyRecordWithComments(merged), "utf8");
  await rebuildDatabase();
  return { ok: true, id, file: filename, convertedFromHeic, media: merged.media };
}

// Remove an image file from a record (refuses to delete the last image).
export async function deleteImage(payload) {
  const id = typeof payload?.id === "string" ? payload.id.trim() : "";
  const recordPath = id ? await findRecordPathById(id) : null;
  if (!recordPath) {
    throw new ApiError(404, `No record found for id "${id}".`);
  }
  const recordDir = path.dirname(recordPath);
  const filename = sanitizeFilename(payload.file);
  if (filename === "record.json" || isDerivativeFile(filename)) {
    throw new ApiError(400, `不允许删除系统文件「${filename}」。`);
  }
  const remaining = (await fs.readdir(recordDir)).filter(
    (name) => name !== "record.json" && name !== filename,
  );
  // 只数真正的原图，别把 .thumb.webp / .web.webp 生成物算进去。
  const stillHasImage = remaining.some((name) => isImageFile(name));
  if (!stillHasImage) {
    throw new ApiError(400, "无法删除最后一张图片：每条记录至少需要保留一张图片。");
  }
  await fs.rm(path.join(recordDir, filename), { force: true });
  await removeDerivatives(path.join(recordDir, filename)); // 连带删掉缩略图 + 网页版
  const record = await readRecordFile(recordPath);
  if (Array.isArray(record.blocks)) {
    record.blocks = record.blocks.filter((b) => !(b?.type === "photo" && b.file === filename));
  }
  const merged = await mergeRecordMediaWithFolder(recordPath, record);
  await writeFileAtomic(recordPath, stringifyRecordWithComments(merged), "utf8");
  await rebuildDatabase();
  return { ok: true, id, media: merged.media };
}

// 尽力给主图抓「拍摄前 24 小时」天气，写进主图 media.weather；任何失败都吞掉（不阻断建卡）。
export async function tryAutoFetchPrimaryWeather(record) {
  try {
    const media = Array.isArray(record.media) ? record.media : [];
    const primary = media.find((m) => m?.role === "primary") || media[0];
    if (!primary) {
      return;
    }
    const coords =
      sanitizeCoordinates(record.locationCoordinates) || sanitizeCoordinates(record.photoCoordinates);
    const refTime = String(primary.photoTime || record.time || record.photoTime || "").trim();
    if (!coords || coords === undefined || !refTime) {
      return;
    }
    primary.weather = await fetchWeatherData(coords.lat, coords.lng, refTime, { hoursBefore: 24 });
  } catch {
    /* 天气抓不到不影响建卡 */
  }
}

// 按「每张图」抓天气：主图抓拍摄前 24 小时逐时，补充/细节图抓拍摄当时 1 点。
export async function fetchWeather(payload) {
  const id = typeof payload?.id === "string" ? payload.id.trim() : "";
  if (!id) {
    throw new ApiError(400, "Missing record id.");
  }
  const recordPath = await findRecordPathById(id);
  if (!recordPath) {
    throw new ApiError(404, `No record found for id "${id}".`);
  }
  const record = await readRecordFile(recordPath);
  const mediaList = Array.isArray(record.media) ? record.media : [];
  const mediaId = typeof payload?.mediaId === "string" ? payload.mediaId.trim() : "";
  const target = mediaId
    ? mediaList.find((m) => m?.id === mediaId || m?.file === mediaId)
    : mediaList.find((m) => m?.role === "primary") || mediaList[0];
  if (!target) {
    throw new ApiError(404, mediaId ? `找不到这张图（${mediaId}）。` : "这条记录没有图片。");
  }

  const persist = async () => {
    const merged = await mergeRecordMediaWithFolder(recordPath, record);
    await fs.writeFile(recordPath, stringifyRecordWithComments(merged), "utf8");
    await rebuildDatabase();
  };

  if (payload?.clear) {
    target.weather = null;
    await persist();
    return { ok: true, id, mediaId: target.id, weather: null };
  }

  const coords =
    sanitizeCoordinates(record.locationCoordinates) || sanitizeCoordinates(record.photoCoordinates);
  if (!coords || coords === undefined) {
    throw new ApiError(400, "这条记录没有坐标，先在地图上给它定个位置再抓天气。");
  }
  const refTime = String(target.photoTime || record.time || record.photoTime || "").trim();
  if (!refTime) {
    throw new ApiError(400, "这张图没有拍摄时间，无法查当时的天气。");
  }
  const hoursBefore = target.role === "primary" ? 24 : 0;

  let weather;
  try {
    weather = await fetchWeatherData(coords.lat, coords.lng, refTime, { hoursBefore });
  } catch (err) {
    throw new ApiError(502, err?.message || "抓取天气失败。");
  }
  target.weather = weather;
  await persist();
  return { ok: true, id, mediaId: target.id, weather };
}
