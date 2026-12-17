// Local-only editing backend router for the admin editor.
//
// Loaded on demand by server.js to handle /api/* requests (localhost only).
// Implementations are grouped by responsibility under scripts/editor-api/.

import { ApiError } from "./editor-api/shared.mjs";
import {
  saveRecord,
  saveMarkerGroups,
  createRecord,
  deleteRecord,
  restoreRecordData,
  restoreTrashed,
  hideRecord,
  hiddenList,
  unhideRecord,
  moveRecord,
} from "./editor-api/records.mjs";
import {
  uploadImage,
  deleteImage,
  fetchWeather,
} from "./editor-api/media-weather.mjs";
import {
  saveTexts,
  saveTheme,
  saveMarkerSettings,
  getEditHistory,
  saveEditHistory,
  saveSiteSettings,
} from "./editor-api/settings.mjs";
import {
  submissionsList,
  submissionsPhoto,
  submissionsImport,
  translateItems,
} from "./editor-api/submissions.mjs";

// Record writers share one queue so they cannot interleave with a collection
// batch while it reads, replaces, rebuilds, or restores records.
const recordWriteRoutes = new Set([
  "/api/save-record", "/api/save-marker-groups", "/api/upload-image",
  "/api/delete-image", "/api/create-record", "/api/delete-record",
  "/api/restore-record-data", "/api/restore-trashed", "/api/move-record",
  "/api/hide-record", "/api/unhide-record", "/api/fetch-weather",
  "/api/submissions/import", "/api/submissions/list",
]);
const settingsWriteRoutes = new Set([
  "/api/save-texts", "/api/save-theme", "/api/save-marker-settings",
  "/api/save-site-settings", "/api/edit-history/save",
]);
let recordWrites = Promise.resolve();
let settingsWrites = Promise.resolve();

export async function handleEditorApi(pathname, payload) {
  if (recordWriteRoutes.has(pathname)) {
    const result = recordWrites.then(() => dispatchEditorApi(pathname, payload));
    recordWrites = result.catch(() => {});
    return result;
  }
  if (settingsWriteRoutes.has(pathname)) {
    const result = settingsWrites.then(() => dispatchEditorApi(pathname, payload));
    settingsWrites = result.catch(() => {});
    return result;
  }
  return dispatchEditorApi(pathname, payload);
}

function dispatchEditorApi(pathname, payload) {
  switch (pathname) {
    case "/api/save-record":
      return saveRecord(payload);
    case "/api/save-texts":
      return saveTexts(payload);
    case "/api/save-theme":
      return saveTheme(payload);
    case "/api/save-marker-settings":
      return saveMarkerSettings(payload);
    case "/api/save-marker-groups":
      return saveMarkerGroups(payload);
    case "/api/save-site-settings":
      return saveSiteSettings(payload);
    case "/api/edit-history/get":
      return getEditHistory();
    case "/api/edit-history/save":
      return saveEditHistory(payload);
    case "/api/upload-image":
      return uploadImage(payload);
    case "/api/delete-image":
      return deleteImage(payload);
    case "/api/create-record":
      return createRecord(payload);
    case "/api/delete-record":
      return deleteRecord(payload);
    case "/api/restore-record-data":
      return restoreRecordData(payload);
    case "/api/restore-trashed":
      return restoreTrashed(payload);
    case "/api/move-record":
      return moveRecord(payload);
    case "/api/hide-record":
      return hideRecord(payload);
    case "/api/hidden-list":
      return hiddenList(payload);
    case "/api/unhide-record":
      return unhideRecord(payload);
    case "/api/fetch-weather":
      return fetchWeather(payload);
    case "/api/translate":
      return translateItems(payload);
    case "/api/submissions/list":
      return submissionsList(payload);
    case "/api/submissions/photo":
      return submissionsPhoto(payload);
    case "/api/submissions/import":
      return submissionsImport(payload);
    default:
      throw new ApiError(404, `Unknown editor endpoint: ${pathname}`);
  }
}

export {
  ApiError,
  saveRecord,
  saveMarkerGroups,
  uploadImage,
  deleteImage,
  createRecord,
  deleteRecord,
  restoreRecordData,
  restoreTrashed,
  hideRecord,
  hiddenList,
  unhideRecord,
  moveRecord,
  fetchWeather,
  saveTexts,
  saveTheme,
  saveMarkerSettings,
  getEditHistory,
  saveEditHistory,
  saveSiteSettings,
};
