// 本地编辑后台：投稿收件箱（列表/照片预览/导入）与 Gemini 一键翻译转发
import path from "node:path";
import { parseExif } from "../exif.mjs";
import { convertHeicBufferToJpg, isHeicFile } from "../image-derivatives.mjs";
import { translateWithGemini } from "../translate-gemini.mjs";
import {
  loadConfig as loadSubmissionsConfig,
  loadState as loadSubmissionsState,
  saveState as saveSubmissionsState,
  getClients as getSubmissionClients,
  listSubmissions,
  fetchDrivePhoto,
  importSubmission,
  markImported,
  nextFolderId,
  yyyymmdd,
  PENDING_CATEGORY,
} from "../submissions-core.mjs";
import {
  ApiError,
  rootDir,
  recordsRoot,
  hiddenRoot,
  pathExists,
  getRecordFiles,
  rebuildDatabase,
} from "./shared.mjs";

function importedIdForKey(state, rowKey) {
  const log = Array.isArray(state.log) ? state.log : [];
  for (let i = log.length - 1; i >= 0; i -= 1) {
    if (log[i] && log[i].key === rowKey && log[i].id) {
      return log[i].id;
    }
  }
  return "";
}

// 对账：已标记「已导入」但对应 record 文件夹已彻底删除（不在任何分类也不在隐藏区）的，撤销标记让它能重新导入。
async function reconcileImportedState(state) {
  const keys = Array.isArray(state.importedKeys) ? state.importedKeys : [];
  const existingIds = new Set();
  for (const dir of [recordsRoot, hiddenRoot]) {
    if (!(await pathExists(dir))) continue;
    const files = await getRecordFiles(dir);
    for (const file of files) {
      existingIds.add(path.basename(path.dirname(file)));
    }
  }
  const kept = [];
  let changed = false;
  for (const key of keys) {
    const id = importedIdForKey(state, key);
    if (!id || existingIds.has(id)) {
      kept.push(key);
    } else {
      changed = true;
    }
  }
  if (changed) {
    state.importedKeys = kept;
    await saveSubmissionsState(state);
  }
  return changed;
}

export async function submissionsList() {
  const config = await loadSubmissionsConfig();
  const state = await loadSubmissionsState();
  const clients = await getSubmissionClients();
  await reconcileImportedState(state);
  const { submissions, cols } = await listSubmissions(clients, config, state);
  const usedThisRun = new Set();
  for (const s of submissions) {
    if (s.imported) {
      s.folderId = importedIdForKey(state, s.rowKey) || "";
    } else {
      s.folderId = await nextFolderId(yyyymmdd(s.timestamp), usedThisRun);
    }
  }
  const recognized = Object.fromEntries(Object.entries(cols).map(([k, v]) => [k, v >= 0]));
  return { ok: true, submissions, recognized };
}

function guessImageMime(ext) {
  const m = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".avif": "image/avif",
  };
  return m[String(ext || "").toLowerCase()] || "image/jpeg";
}

export async function submissionsPhoto(payload) {
  const fileId = String(payload?.fileId || "").trim();
  if (!fileId) {
    throw new ApiError(400, "缺少 fileId。");
  }
  const clients = await getSubmissionClients();
  const { buffer, mime, name, ext } = await fetchDrivePhoto(clients, fileId);
  let viewBuffer = buffer;
  let viewExt = ext;
  let viewMime = mime && mime.startsWith("image/") ? mime : guessImageMime(ext);
  let convertedFromHeic = false;
  if (isHeicFile(ext)) {
    try {
      viewBuffer = await convertHeicBufferToJpg(buffer);
      viewExt = ".jpg";
      viewMime = "image/jpeg";
      convertedFromHeic = true;
    } catch {
      return { ok: true, heic: true, name, ext };
    }
  }
  const exif = parseExif(viewBuffer);
  return {
    ok: true,
    heic: false,
    convertedFromHeic,
    name,
    ext: viewExt,
    dataUrl: `data:${viewMime};base64,${viewBuffer.toString("base64")}`,
    exif: { dateTime: exif.dateTime || "", coordinates: exif.coordinates || null },
  };
}

export async function submissionsImport(payload) {
  const rowKey = String(payload?.rowKey || "").trim();
  if (!rowKey) {
    throw new ApiError(400, "缺少 rowKey。");
  }
  const config = await loadSubmissionsConfig();
  const state = await loadSubmissionsState();
  const clients = await getSubmissionClients();
  const { submissions } = await listSubmissions(clients, config, state);
  const sub = submissions.find((s) => s.rowKey === rowKey);
  if (!sub) {
    throw new ApiError(404, "找不到这条投稿（表格可能变过了）。");
  }
  if (sub.imported) {
    throw new ApiError(409, "这条投稿已经导入过了。");
  }
  const c = payload?.coords;
  const overrides = {
    coords: c && typeof c.lat === "number" && typeof c.lng === "number" ? { lat: c.lat, lng: c.lng } : null,
    submitter: typeof payload?.submitter === "string" ? payload.submitter : undefined,
    time: typeof payload?.time === "string" ? payload.time : undefined,
    locationText: typeof payload?.locationText === "string" ? payload.locationText : undefined,
    blocksText: typeof payload?.blocksText === "string" ? payload.blocksText : undefined,
  };
  const meta = await importSubmission(clients, sub, overrides);
  markImported(state, sub, meta);
  await saveSubmissionsState(state);
  await rebuildDatabase();
  return {
    ok: true,
    id: meta.id,
    heicCount: meta.heicCount,
    convertedHeicCount: meta.convertedHeicCount || 0,
    coordinates: meta.coordinates || null,
  };
}

export async function translateItems(payload) {
  const items = Array.isArray(payload?.items) ? payload.items : [];
  const context = payload?.context && typeof payload.context === "object" ? payload.context : {};
  try {
    return await translateWithGemini({ rootDir, items, context });
  } catch (err) {
    throw new ApiError(err?.status || 500, err?.message || "翻译失败");
  }
}
