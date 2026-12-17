// 本地编辑后台：单条/批量记录保存、新建、删除/撤回、隐藏/恢复与分类移动
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  mergeRecordMediaWithFolder,
  readRecordFile,
  stringifyRecordWithComments,
} from "../record-utils.mjs";
import { parseExif } from "../exif.mjs";
import { normalizeUploadedImage } from "../image-derivatives.mjs";
import {
  ApiError,
  recordsRoot,
  trashRoot,
  hiddenRoot,
  makeDerivatives,
  sanitizeBilingual,
  sanitizeCoordinates,
  sanitizeLevels,
  sanitizeFilename,
  assertImageFilename,
  sanitizeCategory,
  decodeImageData,
  pathExists,
  isPathStrictlyInside,
  writeFileAtomic,
  getRecordFiles,
  findRecordPathById,
  removeEmptyDirsUpTo,
  rebuildDatabase,
} from "./shared.mjs";
import { applyMediaMetadata, tryAutoFetchPrimaryWeather } from "./media-weather.mjs";

const TEXT_FIELDS = ["locationText", "time", "umbrellaType", "story"];
const COUNT_VALUES = new Set(["1", "2", "3", "4", "5", "unknown", ""]);
const COLOR_VALUES = new Set(["transparent", "translucent", "colored", "patterned", "other", "unknown", ""]);
const KIND_VALUES = new Set(["folding", "long umbrella", "unknown", ""]);
const STATUS_VALUES = new Set(["fastened", "unfastened", "broken", "worn", "deteriorated", "unknown", "other"]);

function sanitizeCount(value) {
  const text = String(value ?? "").trim();
  if (COUNT_VALUES.has(text)) return text;
  if (/^\d+$/.test(text)) {
    const n = Number(text);
    if (n >= 1 && n <= 99) return String(n);
  }
  return "";
}

function sanitizeStatus(value) {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set();
  return value.filter((item) => STATUS_VALUES.has(item) && !seen.has(item) && seen.add(item));
}

function sanitizeUnits(value) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.slice(0, 99).map((unit) => ({
    color: COLOR_VALUES.has(unit?.color) ? unit.color : "",
    colorDetail: typeof unit?.colorDetail === "string" ? unit.colorDetail : "",
    kind: KIND_VALUES.has(unit?.kind) ? unit.kind : "",
    status: sanitizeStatus(unit?.status),
    statusOther: typeof unit?.statusOther === "string" ? unit.statusOther : "",
  }));
}

function sanitizeBlocks(value) {
  if (!Array.isArray(value)) {
    return [];
  }
  const blocks = [];
  for (const block of value) {
    if (block?.type === "text" || block?.type === "dialogue") {
      const text = sanitizeBilingual(block.text);
      if (text.ja || text.en) {
        blocks.push({ type: block.type, text });
      }
    } else if (block?.type === "photo" && typeof block.file === "string" && block.file) {
      blocks.push({ type: "photo", file: path.basename(block.file) });
    }
  }
  return blocks;
}

function sanitizeTrashId(id) {
  return String(id).replace(/[^A-Za-z0-9._()-]/g, "_") || "record";
}

async function nextSourceIndex() {
  const files = await getRecordFiles(recordsRoot);
  let max = -1;
  for (const file of files) {
    const record = await readRecordFile(file);
    if (Number.isInteger(record.sourceIndex) && record.sourceIndex > max) {
      max = record.sourceIndex;
    }
  }
  return max + 1;
}

// Save edited fields for a single record, then rebuild data/umbrellas.json.
export async function saveRecord(payload) {
  const id = typeof payload?.id === "string" ? payload.id.trim() : "";
  if (!id) {
    throw new ApiError(400, "Missing record id.");
  }

  const recordPath = await findRecordPathById(id);
  if (!recordPath) {
    throw new ApiError(404, `No record found for id "${id}".`);
  }

  const record = await readRecordFile(recordPath);
  const previous = structuredClone(record);

  for (const field of TEXT_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(payload, field)) {
      record[field] = String(payload[field] ?? "");
    }
  }

  if (Object.prototype.hasOwnProperty.call(payload, "title")) {
    record.title = sanitizeBilingual(payload.title);
  }
  if (Object.prototype.hasOwnProperty.call(payload, "locationLevels")) {
    record.locationLevels = sanitizeLevels(payload.locationLevels);
  }
  if (Object.prototype.hasOwnProperty.call(payload, "umbrellaCount")) {
    record.umbrellaCount = sanitizeCount(payload.umbrellaCount);
  }
  if (Object.prototype.hasOwnProperty.call(payload, "umbrellaUnits")) {
    record.umbrellaUnits = sanitizeUnits(payload.umbrellaUnits);
  }
  if (Object.prototype.hasOwnProperty.call(payload, "blocks")) {
    record.blocks = sanitizeBlocks(payload.blocks);
  }
  if (Object.prototype.hasOwnProperty.call(payload, "editFlag")) {
    record.editFlag = ["yellow", "black", "white"].includes(payload.editFlag) ? payload.editFlag : "";
  }
  if (Object.prototype.hasOwnProperty.call(payload, "linkedId")) {
    record.linkedId = typeof payload.linkedId === "string" ? payload.linkedId.trim() : "";
  }
  if (Object.prototype.hasOwnProperty.call(payload, "markerGroupId")) {
    record.markerGroupId = typeof payload.markerGroupId === "string" ? payload.markerGroupId.trim().slice(0, 120) : "";
  }
  if (Object.prototype.hasOwnProperty.call(payload, "markerGroupName")) {
    record.markerGroupName = typeof payload.markerGroupName === "string" ? payload.markerGroupName.trim().slice(0, 80) : "";
  }
  if (Object.prototype.hasOwnProperty.call(payload, "displayId")) {
    record.displayId = typeof payload.displayId === "string" ? payload.displayId.trim() : "";
  }
  if (Object.prototype.hasOwnProperty.call(payload, "submissionType")) {
    record.submissionType = payload.submissionType === "contributed" ? "contributed" : "own";
  }
  for (const field of ["submitter", "submissionChannel", "submissionTime", "submitterNote", "remarks"]) {
    if (Object.prototype.hasOwnProperty.call(payload, field)) {
      record[field] = String(payload[field] ?? "").trim();
    }
  }
  for (const field of ["locationApprox", "timeApprox", "blurApprox"]) {
    if (Object.prototype.hasOwnProperty.call(payload, field)) {
      record[field] = Boolean(payload[field]);
    }
  }
  if (Object.prototype.hasOwnProperty.call(payload, "approxZoom")) {
    const rawZoom = payload.approxZoom;
    const z = rawZoom === null || rawZoom === undefined || rawZoom === "" ? NaN : Number(rawZoom);
    record.approxZoom = Number.isFinite(z) ? z : "";
  }
  if (Object.prototype.hasOwnProperty.call(payload, "blurLabel")) {
    record.blurLabel = String(payload.blurLabel ?? "").trim();
  }
  if (Object.prototype.hasOwnProperty.call(payload, "locationCoordinates")) {
    const coords = sanitizeCoordinates(payload.locationCoordinates);
    if (coords !== undefined) {
      record.locationCoordinates = coords;
    }
  }
  if (Array.isArray(payload.media)) {
    record.media = applyMediaMetadata(record.media, payload.media);
  }

  const merged = await mergeRecordMediaWithFolder(recordPath, record);
  await writeFileAtomic(recordPath, stringifyRecordWithComments(merged), "utf8");
  await rebuildDatabase();

  return { ok: true, id, media: merged.media, previous };
}

// Save manual map-group membership for several records with one database rebuild.
export async function saveMarkerGroups(payload) {
  const assignments = Array.isArray(payload?.assignments) ? payload.assignments : [];
  if (!assignments.length || assignments.length > 500) {
    throw new ApiError(400, "Invalid marker group assignments.");
  }
  const cleaned = new Map();
  for (const entry of assignments) {
    const id = typeof entry?.id === "string" ? entry.id.trim() : "";
    if (!id) continue;
    const markerGroupId = typeof entry.markerGroupId === "string" ? entry.markerGroupId.trim().slice(0, 120) : "";
    cleaned.set(id, markerGroupId);
  }
  if (!cleaned.size) {
    throw new ApiError(400, "No valid marker group assignments.");
  }
  const pathsById = new Map();
  for (const file of await getRecordFiles(recordsRoot)) {
    const id = path.basename(path.dirname(file));
    if (!pathsById.has(id)) pathsById.set(id, file);
  }
  const batchId = randomUUID();
  const updates = [];
  for (const [id, markerGroupId] of cleaned) {
    const file = pathsById.get(id);
    if (!file) throw new ApiError(404, `No record found for id "${id}".`);
    const record = await readRecordFile(file);
    record.markerGroupId = markerGroupId;
    updates.push({
      file,
      backup: `${file}.${batchId}.backup`,
      pending: `${file}.${batchId}.pending`,
      content: stringifyRecordWithComments(record),
    });
  }

  const applied = [];
  const recoveryFiles = new Set();
  try {
    // Stage every replacement and original before touching any live record.
    for (const { file, backup, pending, content } of updates) {
      const { mode } = await fs.stat(file);
      await fs.copyFile(file, backup);
      await fs.writeFile(pending, content, { flag: "wx", mode });
    }
    for (const update of updates) {
      await fs.rename(update.pending, update.file);
      applied.push(update);
    }
    await rebuildDatabase();
  } catch (error) {
    for (const { backup, file } of applied.reverse()) {
      try {
        await fs.rename(backup, file);
      } catch {
        recoveryFiles.add(backup);
      }
    }
    if (recoveryFiles.size) {
      throw new Error(`Collection rollback failed; original copies retained at: ${[...recoveryFiles].join(", ")}`, { cause: error });
    }
    throw error;
  } finally {
    const tempFiles = updates.flatMap(({ backup, pending }) => recoveryFiles.has(backup) ? [pending] : [pending, backup]);
    await Promise.allSettled(tempFiles.map((file) => fs.rm(file, { force: true })));
  }
  return { ok: true, updated: cleaned.size };
}

// Create a brand new record folder seeded with one primary image.
export async function createRecord(payload) {
  const rawFilename = sanitizeFilename(payload.filename);
  assertImageFilename(rawFilename);
  const id = path.parse(rawFilename).name;
  const category = sanitizeCategory(payload.category);
  const recordDir = path.join(recordsRoot, category, id);
  const recordPath = path.join(recordDir, "record.json");
  if (!isPathStrictlyInside(recordDir, recordsRoot)) {
    throw new ApiError(400, "Resolved path escaped the records folder.");
  }
  if ((await pathExists(recordDir)) || (await findRecordPathById(id))) {
    throw new ApiError(409, `已存在同名记录 "${id}"。请用不同文件名。`);
  }

  const rawBuffer = decodeImageData(payload.dataBase64);
  let filename = rawFilename;
  let imageBuffer = rawBuffer;
  let convertedFromHeic = false;
  try {
    const normalized = await normalizeUploadedImage(rawFilename, rawBuffer);
    filename = normalized.filename;
    imageBuffer = normalized.buffer;
    convertedFromHeic = normalized.convertedFromHeic;
  } catch (err) {
    throw new ApiError(400, err.message);
  }

  await fs.mkdir(recordDir, { recursive: true });
  try {
    const createdImagePath = path.join(recordDir, filename);
    await fs.writeFile(createdImagePath, imageBuffer);
    await makeDerivatives(createdImagePath);

    const exif = parseExif(imageBuffer);
    const sentCoords = sanitizeCoordinates(payload.coordinates);
    const fallbackCoords = sentCoords && sentCoords !== undefined ? sentCoords : null;
    const record = {
      schemaVersion: 1,
      sourceIndex: await nextSourceIndex(),
      locationText: "",
      locationLevels: [],
      photoCoordinates: exif.coordinates || null,
      locationCoordinates: exif.coordinates || fallbackCoords,
      photoTime: exif.dateTime || "",
      time: "",
      title: { ja: "", en: "" },
      umbrellaType: "",
      umbrellaColor: "",
      submissionType: payload.submissionType === "contributed" ? "contributed" : "own",
      submitter: typeof payload.submitter === "string" ? payload.submitter.trim() : "",
      submissionChannel: typeof payload.submissionChannel === "string" ? payload.submissionChannel.trim() : "",
      submitterNote: typeof payload.submitterNote === "string" ? payload.submitterNote.trim() : "",
      locationApprox: Boolean(payload.locationApprox),
      timeApprox: Boolean(payload.timeApprox),
      blurApprox: Boolean(payload.blurApprox),
      approxZoom: "",
      blurLabel: "",
      story: "",
      media: [{ id, file: filename, role: "primary", title: "", photoTime: "", story: "", legacyThumb: "" }],
    };
    const merged = await mergeRecordMediaWithFolder(recordPath, record);
    await tryAutoFetchPrimaryWeather(merged);
    await writeFileAtomic(recordPath, stringifyRecordWithComments(merged), "utf8");
    await rebuildDatabase();
    return {
      ok: true,
      id,
      file: filename,
      coordinates: record.locationCoordinates,
      fromExif: Boolean(exif.coordinates),
      convertedFromHeic,
    };
  } catch (error) {
    await fs.rm(recordDir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

// Soft-delete an entire record folder into filebox/.trash so edit-history can undo it.
export async function deleteRecord(payload) {
  const id = typeof payload?.id === "string" ? payload.id.trim() : "";
  const recordPath = id ? await findRecordPathById(id) : null;
  if (!recordPath) {
    throw new ApiError(404, `No record found for id "${id}".`);
  }
  const recordDir = path.resolve(path.dirname(recordPath));
  if (!isPathStrictlyInside(recordDir, recordsRoot)) {
    throw new ApiError(400, "Refusing to delete outside the records folder.");
  }
  const record = await readRecordFile(recordPath).catch(() => null);
  const relDir = path.relative(recordsRoot, recordDir);
  await fs.mkdir(trashRoot, { recursive: true });
  const trashKey = `${sanitizeTrashId(id)}__${Date.now()}`;
  const trashDir = path.join(trashRoot, trashKey);
  await fs.rename(recordDir, trashDir);
  await writeFileAtomic(path.join(trashRoot, `${trashKey}.meta.json`), JSON.stringify({ relDir }), "utf8");
  await rebuildDatabase();
  return { ok: true, id, trashKey, record };
}

// Undo a MODIFY: overwrite record.json with the pre-edit snapshot.
export async function restoreRecordData(payload) {
  const id = typeof payload?.id === "string" ? payload.id.trim() : "";
  const record = payload?.record;
  if (!id || !record || typeof record !== "object") {
    throw new ApiError(400, "缺少要恢复的记录数据。");
  }
  const recordPath = await findRecordPathById(id);
  if (!recordPath) {
    throw new ApiError(404, `找不到记录「${id}」，可能已被删除。`);
  }
  const merged = await mergeRecordMediaWithFolder(recordPath, record);
  await writeFileAtomic(recordPath, stringifyRecordWithComments(merged), "utf8");
  await rebuildDatabase();
  return { ok: true, id };
}

// Undo a DELETE: move the trashed folder back to its original category/id location.
export async function restoreTrashed(payload) {
  const trashKey = typeof payload?.trashKey === "string" ? payload.trashKey.trim() : "";
  if (!/^[A-Za-z0-9._()-]+__\d+$/.test(trashKey)) {
    throw new ApiError(400, "非法的回收站标识。");
  }
  const trashDir = path.join(trashRoot, trashKey);
  const metaPath = path.join(trashRoot, `${trashKey}.meta.json`);
  if (!(await pathExists(trashDir))) {
    throw new ApiError(404, "回收站里找不到它（可能已恢复或被清空）。");
  }
  let relDir = "";
  try {
    relDir = JSON.parse(await fs.readFile(metaPath, "utf8"))?.relDir || "";
  } catch {
    /* meta missing */
  }
  if (!relDir) {
    throw new ApiError(500, "缺少恢复位置信息，无法自动恢复。");
  }
  const targetDir = path.resolve(path.join(recordsRoot, relDir));
  if (!isPathStrictlyInside(targetDir, recordsRoot)) {
    throw new ApiError(400, "恢复路径非法。");
  }
  const restoredId = path.basename(targetDir);
  if ((await pathExists(targetDir)) || (await findRecordPathById(restoredId))) {
    throw new ApiError(409, "已存在同名记录，无法恢复。");
  }
  await fs.mkdir(path.dirname(targetDir), { recursive: true });
  await fs.rename(trashDir, targetDir);
  await fs.rm(metaPath, { force: true });
  await rebuildDatabase();
  return { ok: true };
}

// 隐藏一条标点：把整条记录文件夹搬进 filebox/hidden/<原分类>/<id>/。
export async function hideRecord(payload) {
  const id = typeof payload?.id === "string" ? payload.id.trim() : "";
  const recordPath = id ? await findRecordPathById(id) : null;
  if (!recordPath) {
    throw new ApiError(404, `No record found for id "${id}".`);
  }
  const recordDir = path.resolve(path.dirname(recordPath));
  if (!isPathStrictlyInside(recordDir, recordsRoot)) {
    throw new ApiError(400, "Refusing to hide outside the records folder.");
  }
  const relDir = path.relative(recordsRoot, recordDir);
  const targetDir = path.resolve(path.join(hiddenRoot, relDir));
  if (!isPathStrictlyInside(targetDir, hiddenRoot)) {
    throw new ApiError(400, "Resolved path escaped the hidden folder.");
  }
  if (await pathExists(targetDir)) {
    throw new ApiError(409, "隐藏区里已存在同名记录。");
  }
  await fs.mkdir(path.dirname(targetDir), { recursive: true });
  await fs.rename(recordDir, targetDir);
  await rebuildDatabase();
  return { ok: true, id };
}

// 列出所有已隐藏的记录（供「已隐藏」面板）。
export async function hiddenList() {
  if (!(await pathExists(hiddenRoot))) {
    return { ok: true, items: [] };
  }
  const files = await getRecordFiles(hiddenRoot);
  const items = [];
  for (const file of files) {
    const record = await readRecordFile(file).catch(() => null);
    if (!record) {
      continue;
    }
    const dir = path.dirname(file);
    const relDir = path.relative(hiddenRoot, dir).split(path.sep).join("/");
    const id = path.basename(dir);
    const category = relDir.includes("/") ? relDir.slice(0, relDir.lastIndexOf("/")) : "";
    const media = Array.isArray(record.media) ? record.media : [];
    const primary = media.find((m) => m?.role === "primary") || media[0] || null;
    let photo = "";
    if (primary?.legacyThumb) {
      photo = `/${primary.legacyThumb}`;
    } else if (primary?.file) {
      const thumbName = primary.file.replace(/\.[^.]+$/, ".thumb.webp");
      const hasThumb = await pathExists(path.join(dir, thumbName));
      photo = `/filebox/hidden/${relDir}/${hasThumb ? thumbName : primary.file}`;
    }
    const title = record.title && typeof record.title === "object"
      ? (record.title.ja || record.title.en || "")
      : (record.title || "");
    items.push({ id, relDir, category, title, locationText: record.locationText || "", photo });
  }
  items.sort((a, b) => (a.category + a.id).localeCompare(b.category + b.id));
  return { ok: true, items };
}

// 恢复一条隐藏记录：从 filebox/hidden/<relDir> 搬回 filebox/records/<relDir>。
export async function unhideRecord(payload) {
  const relDir = typeof payload?.relDir === "string" ? payload.relDir.trim() : "";
  if (!relDir || relDir.includes("..") || path.isAbsolute(relDir)) {
    throw new ApiError(400, "非法的隐藏记录标识。");
  }
  const sourceDir = path.resolve(path.join(hiddenRoot, relDir));
  if (!isPathStrictlyInside(sourceDir, hiddenRoot) || !(await pathExists(path.join(sourceDir, "record.json")))) {
    throw new ApiError(404, "隐藏区里找不到它（可能已恢复）。");
  }
  const targetDir = path.resolve(path.join(recordsRoot, relDir));
  if (!isPathStrictlyInside(targetDir, recordsRoot)) {
    throw new ApiError(400, "恢复路径非法。");
  }
  const unhideId = path.basename(targetDir);
  if ((await pathExists(targetDir)) || (await findRecordPathById(unhideId))) {
    throw new ApiError(409, "records 里已存在同名记录，无法恢复。");
  }
  await fs.mkdir(path.dirname(targetDir), { recursive: true });
  await fs.rename(sourceDir, targetDir);
  await removeEmptyDirsUpTo(path.dirname(sourceDir), hiddenRoot);
  await rebuildDatabase();
  return { ok: true };
}

// Move a record into a different category folder (keeps the same id).
export async function moveRecord(payload) {
  const id = typeof payload?.id === "string" ? payload.id.trim() : "";
  const recordPath = id ? await findRecordPathById(id) : null;
  if (!recordPath) {
    throw new ApiError(404, `No record found for id "${id}".`);
  }
  const category = sanitizeCategory(payload.category);
  const currentDir = path.resolve(path.dirname(recordPath));
  const targetDir = path.resolve(path.join(recordsRoot, category, id));
  if (!isPathStrictlyInside(targetDir, recordsRoot)) {
    throw new ApiError(400, "Resolved path escaped the records folder.");
  }
  if (targetDir === currentDir) {
    return { ok: true, id, category };
  }
  if (await pathExists(targetDir)) {
    throw new ApiError(409, `分类 "${category}" 下已存在同名记录 "${id}"。`);
  }
  await fs.mkdir(path.dirname(targetDir), { recursive: true });
  await fs.rename(currentDir, targetDir);
  await rebuildDatabase();
  return { ok: true, id, category };
}
