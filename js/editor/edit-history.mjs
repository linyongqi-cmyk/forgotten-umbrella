import { escapeHtml } from "../record-format.mjs";

// ---- 修改记录 / edit history (local-only) -----------------------------------
// Records the last 50 markers the user created / modified / deleted, one entry per
// marker (newest first). Each entry keeps enough to fully UNDO that marker's
// changes: a modify keeps the raw pre-edit record (baseline) to write back; a
// create is undone by deleting the marker; a delete is undone by restoring the
// soft-deleted folder from filebox/.trash (trashKey). Stored in localStorage so it
// survives reloads. 全部只在本机编辑模式出现。
const EDIT_HISTORY_KEY = "fu-edit-history";
const EDIT_HISTORY_MAX = 50;
const HISTORY_ACTION_LABELS = { create: "新增", modify: "修改", delete: "删除", hide: "隐藏", unhide: "恢复" };

export function historyLabelFor(id, rawOrRecord) {
  const t = rawOrRecord?.title;
  const title = t && typeof t === "object" ? t.ja || t.en : t;
  const dispId = (rawOrRecord?.displayId || "").trim() || id;
  return title ? `${dispId}（${title}）` : dispId;
}

function formatHistoryTime(ts) {
  const diff = Date.now() - ts;
  if (diff < 60000) return "刚刚";
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function createEditHistoryController({
  state,
  editor,
  IS_LOCAL,
  getRawById,
  hasCoordinates,
  closeFocusMode,
  openEditor,
  closeEditor,
  switchToMapView,
  centerInEditorGap,
  loadUmbrellaData,
  render,
  apiPost,
  showEditorToast,
}) {
  function loadEditHistory() {
    try {
      const raw = JSON.parse(localStorage.getItem(EDIT_HISTORY_KEY) || "[]");
      return Array.isArray(raw) ? raw.filter((e) => e && e.id && e.action) : [];
    } catch {
      return [];
    }
  }

  function persistEditHistory() {
    const list = state.editHistory || [];
    try {
      localStorage.setItem(EDIT_HISTORY_KEY, JSON.stringify(list));
    } catch {
      /* ignore storage failure */
    }
    if (IS_LOCAL) {
      apiPost("/api/edit-history/save", { items: list }).catch(() => {});
    }
  }

  function hydrateEditHistoryFromServer() {
    if (!IS_LOCAL) return;
    apiPost("/api/edit-history/get", {}).then((res) => {
      if (Array.isArray(res?.items) && res.items.length) {
        state.editHistory = res.items.filter((e) => e && e.id && e.action);
        try {
          localStorage.setItem(EDIT_HISTORY_KEY, JSON.stringify(state.editHistory));
        } catch {
          /* ignore */
        }
        syncEditHistory();
      }
    }).catch(() => {});
  }

  function moveHistoryEntryToTop(id) {
    const list = state.editHistory || [];
    const idx = list.findIndex((e) => e.id === id);
    if (idx > 0) {
      const [entry] = list.splice(idx, 1);
      list.unshift(entry);
    }
  }

  function removeHistoryEntry(id, { silent = false } = {}) {
    if (!Array.isArray(state.editHistory)) {
      return;
    }
    const idx = state.editHistory.findIndex((e) => e.id === id);
    if (idx >= 0) {
      state.editHistory.splice(idx, 1);
      if (!silent) {
        persistEditHistory();
        syncEditHistory();
      }
    }
  }

  // Push (or update) a marker's history entry. action: "create" | "modify" | "delete".
  // extra: { previous } for modify baseline, { record, trashKey } for delete, { label }.
  function recordEditHistory(id, action, extra = {}) {
    if (!id) {
      return;
    }
    if (!Array.isArray(state.editHistory)) {
      state.editHistory = loadEditHistory();
    }
    const list = state.editHistory;
    const existing = list.find((e) => e.id === id);
    const label = extra.label || historyLabelFor(id, extra.record || extra.previous) || id;
    const ts = Date.now();

    if (action === "modify") {
      if (existing) {
        // Keep the ORIGINAL pre-modification baseline (so 撤回 reverts every change),
        // and keep a "create" action as create (undo = delete). If the prior record
        // was "unhide", upgrade it to "modify" with the pre-edit baseline so 撤回
        // reverts the edit instead of re-hiding the marker.
        existing.ts = ts;
        existing.label = label;
        if (existing.action === "unhide") {
          existing.action = "modify";
          existing.baseline = extra.previous || null;
        } else if (existing.action === "modify" && !existing.baseline && extra.previous) {
          existing.baseline = extra.previous;
        }
        moveHistoryEntryToTop(id);
      } else {
        list.unshift({ id, action: "modify", baseline: extra.previous || null, ts, label });
      }
    } else if (action === "create") {
      removeHistoryEntry(id, { silent: true });
      list.unshift({ id, action: "create", baseline: null, ts, label });
    } else if (action === "delete") {
      removeHistoryEntry(id, { silent: true });
      list.unshift({ id, action: "delete", baseline: extra.record || null, trashKey: extra.trashKey || "", ts, label });
    } else if (action === "hide") {
      removeHistoryEntry(id, { silent: true });
      list.unshift({ id, action: "hide", baseline: null, relDir: extra.relDir || "", ts, label });
    } else if (action === "unhide") {
      removeHistoryEntry(id, { silent: true });
      list.unshift({ id, action: "unhide", baseline: null, ts, label });
    }

    if (list.length > EDIT_HISTORY_MAX) {
      list.length = EDIT_HISTORY_MAX;
    }
    persistEditHistory();
    syncEditHistory();
  }

  function clearEditHistory() {
    if (!(state.editHistory || []).length) {
      return;
    }
    if (!window.confirm("清空「修改记录」列表？\n（只是清掉这个列表，不会改动或删除任何已保存的标点数据。）")) {
      return;
    }
    state.editHistory = [];
    persistEditHistory();
    syncEditHistory();
  }

  // Show/hide (edit mode only) + re-render the history list.
  function syncEditHistory() {
    if (!editor.history) {
      return;
    }
    if (!Array.isArray(state.editHistory)) {
      state.editHistory = loadEditHistory();
    }
    // 用户 v122 T4: the 修改记录 panel is bound to the editor drawer + preview — it only
    // shows while a record is open (editingId), and hides the moment the drawer closes,
    // so the three appear/disappear as one unit (no more orphaned history panel).
    const show = Boolean(state.editMode && state.editingId && state.historyOpen);
    editor.history.classList.toggle("is-open", show);
    document.body.classList.toggle("editor-history-open", show);
    editor.historyToggle?.classList.toggle("is-active", show);
    if (!show) {
      return;
    }
    renderEditHistory();
  }

  function renderEditHistory() {
    if (!editor.historyList) {
      return;
    }
    const list = state.editHistory || [];
    if (!list.length) {
      editor.historyList.innerHTML = `<p class="editor-history-empty">还没有修改记录。<br>新增 / 修改 / 删除标点后会出现在这里。</p>`;
      return;
    }
    editor.historyList.innerHTML = list
      .map((e) => {
        const actionCls = `is-${e.action}`;
        const actionLabel = HISTORY_ACTION_LABELS[e.action] || e.action;
        const deleted = e.action === "delete";
        // A modify entry can only be undone if we captured its baseline.
        const canUndo = e.action !== "modify" || e.baseline;
        const rowHint = deleted ? "点击恢复这个被删除的标点" : "点击重新编辑这个标点";
        return `<div class="editor-history-row ${actionCls}" data-history-id="${escapeHtml(e.id)}" title="${rowHint}">
          <span class="editor-history-badge ${actionCls}">${actionLabel}</span>
          <span class="editor-history-label">${escapeHtml(e.label || e.id)}</span>
          <span class="editor-history-time">${formatHistoryTime(e.ts)}</span>
          <button type="button" class="editor-history-undo" data-history-undo="${escapeHtml(e.id)}"${canUndo ? "" : " disabled"}>撤回</button>
        </div>`;
      })
      .join("");
  }

  function onEditHistoryClick(event) {
    const undoBtn = event.target.closest?.("[data-history-undo]");
    if (undoBtn) {
      event.stopPropagation();
      undoHistoryEntry(undoBtn.dataset.historyUndo);
      return;
    }
    const row = event.target.closest?.("[data-history-id]");
    if (row) {
      reeditHistoryEntry(row.dataset.historyId);
    }
  }

  // Re-open a marker from its history entry. Deleted markers must be restored first.
  async function reeditHistoryEntry(id) {
    const entry = (state.editHistory || []).find((e) => e.id === id);
    if (!entry) {
      return;
    }
    if (entry.action === "delete" || entry.action === "hide") {
      await undoHistoryEntry(id); // restore, then it's editable again
      return;
    }
    if (!getRawById(id)) {
      showEditorToast(`标点「${id}」已不存在，无法编辑`, true);
      return;
    }
    closeFocusMode();
    openEditor(id);
    const raw = getRawById(id);
    const coords = state.pendingCoords?.[id] || raw?.locationCoordinates || raw?.photoCoordinates || raw?.coordinates;
    if (coords && hasCoordinates({ coordinates: coords }) && state.googleReady) {
      switchToMapView();
      centerInEditorGap(coords);
    }
  }

  // 撤回 = undo ALL of a marker's recorded changes, then drop the history entry.
  async function undoHistoryEntry(id) {
    const entry = (state.editHistory || []).find((e) => e.id === id);
    if (!entry) {
      return;
    }
    const kind = HISTORY_ACTION_LABELS[entry.action] || entry.action;
    const confirmDesc =
      entry.action === "delete" || entry.action === "hide"
        ? "会把它恢复回地图。"
        : entry.action === "create"
          ? "会删除这个新增的标点。"
          : entry.action === "unhide"
            ? "会重新隐藏这个标点。"
            : "会把它还原到修改前的样子。";
    if (!window.confirm(`撤回「${entry.label || id}」的${kind}？\n${confirmDesc}`)) {
      return;
    }
    try {
      if (entry.action === "modify") {
        if (!entry.baseline) {
          throw new Error("缺少还原基线，无法撤回");
        }
        await apiPost("/api/restore-record-data", { id, record: entry.baseline });
      } else if (entry.action === "create") {
        // Undo a create = delete it (soft-delete; its own trash entry isn't tracked).
        await apiPost("/api/delete-record", { id });
      } else if (entry.action === "delete") {
        if (!entry.trashKey) {
          throw new Error("缺少回收站标识，无法恢复");
        }
        await apiPost("/api/restore-trashed", { trashKey: entry.trashKey });
      } else if (entry.action === "hide") {
        let relDir = entry.relDir || "";
        if (!relDir) {
          const data = await apiPost("/api/hidden-list", {});
          relDir = (data.items || []).find((it) => it.id === id)?.relDir || "";
        }
        if (!relDir) {
          throw new Error("在已隐藏列表中未找到该标点");
        }
        await apiPost("/api/unhide-record", { relDir });
      } else if (entry.action === "unhide") {
        await apiPost("/api/hide-record", { id });
      }
      // If the editor is open on this marker, close it (its data just changed underfoot).
      if (state.editingId === id) {
        closeEditor({ force: true });
      }
      removeHistoryEntry(id);
      state.umbrellas = await loadUmbrellaData();
      render();
      showEditorToast(`已撤回：${entry.label || id}`);
    } catch (error) {
      showEditorToast(`撤回失败：${error.message}`, true);
    }
  }

  function setupHistoryPanel() {
    // 用户「修改记录」: a per-marker edit-history panel BELOW the preview. Visible in
    // edit mode; lists the last 50 markers you created / modified / deleted, each with
    // a 撤回 (undo all of that marker's changes) button; clicking a row re-opens that
    // marker for editing (or restores it if it was deleted).
    const history = document.createElement("aside");
    history.className = "editor-history";
    history.setAttribute("aria-label", "edit history");
    history.innerHTML = `
      <div class="editor-history-head">
        <span class="editor-history-title">修改记录</span>
        <button type="button" class="editor-history-clear" title="清空修改记录列表（不影响已保存的数据）">清空</button>
      </div>
      <div class="editor-history-list"></div>`;
    document.body.appendChild(history);
    editor.history = history;
    editor.historyList = history.querySelector(".editor-history-list");
    history.querySelector(".editor-history-clear").addEventListener("click", clearEditHistory);
    editor.historyList.addEventListener("click", onEditHistoryClick);
    syncEditHistory();
  }

  return {
    setup: setupHistoryPanel,
    hydrate: hydrateEditHistoryFromServer,
    record: recordEditHistory,
    historyLabelFor,
    sync: syncEditHistory,
    clear: clearEditHistory,
    onListClick: onEditHistoryClick,
  };
}
