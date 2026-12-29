// 本地编辑器：单条记录编辑会话（打开/填表/脏状态/保存/关闭）与地图坐标拖动联动（仅本机可用）
import { flowTextLike } from "./dialogue-modal.mjs";
import { categoryFolderOf } from "./record-actions.mjs";

// Plain single-line/textarea fields keyed by record field name.
const PLAIN_FIELD_KEYS = ["time", "locationText"];

export function createRecordSessionController({
  state,
  editor,
  localize,
  displayUmbrellaId,
  escapeHtml,
  formatDateOnly,
  formatLocationLevels,
  hasCoordinates,
  switchToMapView,
  loadUmbrellaData,
  render,
  setMarkerVisual,
  stopMarkerGroupFocus,
  syncTopbarCollapse,
  getRawById,
  hydrateLevels,
  collectLevelsForSave,
  buildFlow,
  getEditorCountValue,
  syncUnitsToCount,
  renderEditorUnits,
  collectUnitsForSave,
  renderEditorPreview,
  closeOtherWorkbenchTools,
  syncEditHistory,
  recordEditHistory,
  historyLabelFor,
  refreshArchiveForEditFilter,
  groupEditorCtl,
  recordActionsCtl,
  recordSwitcherCtl,
  apiPost,
  showEditorToast,
}) {
  function getEditorSource() {
    const checked = Array.from(editor.sourceRadios || []).find((radio) => radio.checked);
    return checked ? checked.value : "own";
  }

  // Show/hide the contributed-only block and the type row based on 来源 (item 3/6).
  function syncSourceVisibility() {
    const contributed = getEditorSource() === "contributed";
    if (editor.contribRow) {
      editor.contribRow.hidden = !contributed;
    }
    if (editor.typeRow) {
      editor.typeRow.hidden = contributed;
    }
  }

  // 放弃未保存编辑时，清理该标点的草稿坐标并还原内存中被「放到地图上」修改过的坐标，让标点弹回原位。
  function discardPendingCoords(id) {
    if (!id || !state.pendingCoords?.[id]) {
      return;
    }
    delete state.pendingCoords[id];
    const raw = getRawById(id);
    const item = state.umbrellas.find((entry) => entry.id === id);
    if (item && raw) {
      item.locationCoordinates = raw.locationCoordinates || null;
      item.coordinates = raw.locationCoordinates || raw.photoCoordinates || null;
    }
    render();
  }

  // Fill the "linked point" dropdown with every other record (id + title),
  // preselecting the saved one.
  function populateLinkedSelect(currentId, selectedLinkedId) {
    if (!editor.linkedId) {
      return;
    }
    const options = [`<option value="">（无 None）</option>`];
    [...state.umbrellas]
      .filter((entry) => entry.id !== currentId)
      .sort((a, b) => a.id.localeCompare(b.id))
      .forEach((entry) => {
        const t = localize(entry.title);
        const dispId = displayUmbrellaId(entry);
        const label = t ? `${dispId}（${t}）` : dispId;
        options.push(`<option value="${escapeHtml(entry.id)}">${escapeHtml(label)}</option>`);
      });
    editor.linkedId.innerHTML = options.join("");
    editor.linkedId.value = selectedLinkedId || "";
  }

  function openEditor(id, { skipDirtyCheck = false, centerMap = false, scrollArchiveCard = false } = {}) {
    const raw = getRawById(id);
    if (!raw) {
      return;
    }
    const wasRecordOpen = Boolean(state.editingId);
    if (!skipDirtyCheck && state.editingId && state.editingId !== id && editor.dirty) {
      const save = window.confirm("当前记录有尚未保存的修改。\n点「确定」保存后切换，点「取消」放弃修改并切换。");
      if (save) {
        saveEditor().then((ok) => {
          if (ok) openEditor(id, { skipDirtyCheck: true, centerMap, scrollArchiveCard });
        });
        return;
      }
      discardPendingCoords(state.editingId);
      editor.dirty = false;
    }
    editor.inlineEditIdx = null;
    if (editor.sortPopover) editor.sortPopover.hidden = true;
    state.editingId = id;
    editor.groupEditorId = null;
    editor.root?.classList.remove("is-group-editor");
    document.body.classList.remove("is-group-editor-open");
    const deleteBtn = editor.root?.querySelector(".editor-delete-record");
    if (deleteBtn) {
      deleteBtn.title = "删除此标点";
      deleteBtn.setAttribute("aria-label", "删除此标点");
    }
    if (editor.groupEditorPanel) editor.groupEditorPanel.hidden = true;
    if (editor.body) editor.body.hidden = false;
    if (editor.headChecks) editor.headChecks.hidden = false;
    if (editor.hideRecordButton) editor.hideRecordButton.hidden = false;
    if (editor.root) editor.root.querySelector(".editor-actions").hidden = false;
    editor.draftCoords = state.pendingCoords[id] || raw.locationCoordinates || null;
    if (editor.titleEl) {
      editor.titleEl.textContent = id;
    }
    groupEditorCtl.populateChoices(raw);
    recordActionsCtl.populateCategorySelects();
    editor.category.value = categoryFolderOf(raw);
    recordActionsCtl.syncFlagCheckbox(raw.editFlag || "");
    PLAIN_FIELD_KEYS.forEach((key) => {
      editor.fields[key].value = raw[key] || "";
    });
    // Bilingual title: existing single-language titles land in the 日本語 box. The
    // 标题 row is gated by the header checkbox — ticked when a title already exists.
    const rawTitle = raw.title;
    const titleJa = rawTitle && typeof rawTitle === "object" ? rawTitle.ja || "" : rawTitle || "";
    const titleEn = rawTitle && typeof rawTitle === "object" ? rawTitle.en || "" : "";
    editor.titleJa.value = titleJa;
    editor.titleEn.value = titleEn;
    editor.titleToggle.checked = Boolean(titleJa || titleEn);
    editor.titleRow.hidden = !editor.titleToggle.checked;
    // 显示名：填了就在页面替换 ID；原文件名（真实 id）作为提醒始终显示在行内。
    const displayId = (raw.displayId || "").trim();
    if (editor.displayIdInput) {
      editor.displayIdInput.value = raw.displayId || "";
      editor.displayIdToggle.checked = Boolean(displayId);
      editor.displayIdRow.hidden = !editor.displayIdToggle.checked;
      if (editor.displayIdHint) {
        editor.displayIdHint.textContent = id;
      }
    }
    // Submission origin + contributed-only fields.
    const submissionType = raw.submissionType === "contributed" ? "contributed" : "own";
    editor.sourceRadios.forEach((radio) => {
      radio.checked = radio.value === submissionType;
    });
    syncSourceVisibility();
    editor.submitter.value = raw.submitter || "";
    editor.submissionTime.value = formatDateOnly(raw.submissionTime) || "";
    // T7 模糊地址 + per-point focus zoom + under-pin label.
    if (editor.blurApprox) {
      editor.blurApprox.checked = Boolean(raw.blurApprox);
    }
    if (editor.approxZoom) {
      editor.approxZoom.value = raw.approxZoom === 0 || raw.approxZoom ? String(raw.approxZoom) : "";
    }
    if (editor.blurLabel) {
      editor.blurLabel.value = raw.blurLabel || "";
      // Placeholder = the display address, so the user sees the default fallback.
      editor.blurLabel.placeholder = raw.locationText || raw.location || "显示地址";
    }
    if (editor.blurExtra) {
      editor.blurExtra.hidden = !Boolean(raw.blurApprox);
    }
    if (editor.remarks) {
      editor.remarks.value = raw.remarks || "";
    }
    editor.locApprox.checked = Boolean(raw.locationApprox);
    editor.timeApprox.checked = Boolean(raw.timeApprox);
    // Linked-point row is gated by the 关联 header checkbox — ticked when set.
    editor.linkedToggle.checked = Boolean(raw.linkedId);
    editor.linkedRow.hidden = !editor.linkedToggle.checked;
    populateLinkedSelect(id, raw.linkedId || "");
    // Smart-default placeholders (what the public site falls back to when blank).
    editor.fields.time.placeholder = raw.photoTime || "默认用照片时间";
    editor.fields.locationText.placeholder = formatLocationLevels(raw.locationLevels) || "默认用下面的地址层级";

    hydrateLevels(raw);

    // Count + per-umbrella units (colour/kind + status), default 1 when not set.
    const rawCount = String(raw.umbrellaCount || "1");
    const isCustomCount = /^\d+$/.test(rawCount) && Number(rawCount) >= 3;
    editor.count.value = isCustomCount ? "more" : rawCount;
    if (editor.countCustom) {
      editor.countCustom.hidden = !isCustomCount;
      editor.countCustom.value = isCustomCount ? rawCount : "";
    }
    editor.unitsDraft = (Array.isArray(raw.umbrellaUnits) ? raw.umbrellaUnits : []).map((unit) => ({
      color: unit.color || "",
      colorDetail: unit.colorDetail || "",
      kind: unit.kind || "",
      status: Array.isArray(unit.status) ? unit.status.slice() : [],
      statusOther: unit.statusOther || "",
    }));
    syncUnitsToCount();
    renderEditorUnits();
    // Umbrella-details section: own → on+open by default; contributed → off+closed,
    // unless the record already carries umbrella data (then keep it on).
    const hasUmbrellaData = Boolean(raw.umbrellaCount) || (Array.isArray(raw.umbrellaUnits) && raw.umbrellaUnits.length > 0);
    const showUmbrella = hasUmbrellaData || submissionType !== "contributed";
    editor.umbrellaCheck.checked = showUmbrella;
    editor.umbrellaBody.hidden = !showUmbrella;
    buildFlow(raw);
    updateCoordReadout(raw);
    renderEditorPreview();
    if (editor.preview) editor.preview.scrollTop = 0;
    if (editor.previewInner) editor.previewInner.scrollTop = 0;
    if (editor.body) editor.body.scrollTop = 0;
    let rememberPreviewOpen = false;
    try { rememberPreviewOpen = localStorage.getItem("fu-editor-preview-open") === "1"; } catch { /* 隐私模式等场景下忽略本地存储读取失败 */ }
    if (rememberPreviewOpen) {
      closeOtherWorkbenchTools("preview");
    }
    editor.preview?.classList.toggle("is-open", rememberPreviewOpen);
    document.body.classList.toggle("editor-preview-open", rememberPreviewOpen);
    editor.previewToggle?.classList.toggle("is-active", rememberPreviewOpen);
    editor.root.classList.add("is-open");
    // Lets the Archive page reserve space for the side panels (see #15) so cards
    // stay visible and clickable instead of being hidden under them.
    document.body.classList.add("editor-open");
    syncMarkerDraggables();
    syncEditHistory(); // 用户 T4: history panel appears with the drawer + preview
    // Freshly opened = no unsaved edits yet (item 13).
    editor.dirty = false;
    syncEditorDirtyState();
    recordSwitcherCtl.syncBar();
    syncTopbarCollapse?.();
    if (!wasRecordOpen && recordSwitcherCtl.hasActiveFilters()) {
      refreshArchiveForEditFilter();
    }
    if (centerMap && document.body.classList.contains("view-map")) {
      const coords = state.pendingCoords[id] || raw.locationCoordinates || raw.photoCoordinates || raw.coordinates;
      if (hasCoordinates({ coordinates: coords })) {
        centerInEditorGap(coords);
      }
    }
    if (scrollArchiveCard && document.body.classList.contains("view-archive")) {
      recordSwitcherCtl.syncActiveArchiveCard({ scroll: true });
    }
  }

  function syncEditorDirtyState() {
    const dirty = Boolean(editor.dirty && state.editingId);
    editor.root?.classList.toggle("is-dirty", dirty);
    const saveButton = editor.root?.querySelector(".editor-save");
    if (saveButton && !saveButton.disabled) {
      saveButton.title = dirty ? "保存更改 (⌘S / Ctrl+S)" : "保存 (⌘S / Ctrl+S)";
      saveButton.setAttribute("aria-label", dirty ? "保存更改" : "保存");
    }
  }

  // Mark the open editor as having unsaved changes (item 13) and refresh the live
  // left-side preview (item 10).
  function markEditorDirty() {
    editor.dirty = true;
    syncEditorDirtyState();
  }

  function onEditorInput(event) {
    if (!state.editingId) {
      return;
    }
    // 待改开关（#editor-flag-toggle）已即时保存到后端，不重复标脏。
    if (event?.target?.id === "editor-flag-toggle") {
      return;
    }
    editor.dirty = true;
    syncEditorDirtyState();
    renderEditorPreview();
  }

  // closeEditor({ force }) — when there are unsaved edits, ask whether to save
  // first (item 13). force skips the prompt (used after a successful save).
  function closeEditor({ force = false } = {}) {
    if (state.markerGroupFocusPreview) {
      stopMarkerGroupFocus();
    }
    if (!force && state.editingId && editor.dirty) {
      const save = window.confirm("这条记录有尚未保存的修改。\n点「确定」保存并退出，点「取消」放弃修改并退出。");
      if (save) {
        // Save, then close only if saving actually succeeded.
        saveEditor().then((ok) => {
          if (ok) closeEditor({ force: true });
        });
        return;
      }
      discardPendingCoords(state.editingId);
    }
    const wasRecordOpen = Boolean(state.editingId);
    const hadActiveFilters = recordSwitcherCtl.hasActiveFilters();
    editor.inlineEditIdx = null;
    if (editor.sortPopover) editor.sortPopover.hidden = true;
    state.editingId = null;
    editor.groupEditorId = null;
    editor.dirty = false;
    syncEditorDirtyState();
    editor.groupEditorPanel && (editor.groupEditorPanel.hidden = true);
    editor.body && (editor.body.hidden = false);
    editor.headChecks && (editor.headChecks.hidden = false);
    editor.hideRecordButton && (editor.hideRecordButton.hidden = false);
    editor.root?.classList.remove("is-group-editor");
    if (editor.root) editor.root.querySelector(".editor-actions").hidden = false;
    editor.root?.classList.remove("is-open");
    editor.preview?.classList.remove("is-open");
    editor.previewToggle?.classList.remove("is-active");
    document.body.classList.remove("editor-open", "editor-preview-open", "is-group-editor-open");
    recordSwitcherCtl.syncBar();
    syncTopbarCollapse?.();
    if (wasRecordOpen && hadActiveFilters) {
      refreshArchiveForEditFilter();
    }
    syncMarkerDraggables();
    syncEditHistory(); // 用户 T4: history panel disappears with the drawer + preview
  }

  function setOtherMarkersDimmedForDrag(activeId, dimmed) {
    state.markers.forEach((m, mid) => {
      if (mid === activeId) return;
      m.setOpacity(dimmed ? 0.25 : 1);
      m.setClickable(!dimmed);
    });
  }

  function syncMarkerDraggables() {
    state.markers.forEach((m, mid) => {
      const canDrag = Boolean(state.editMode && state.editingId === mid);
      const draggableChanged = m.getDraggable() !== canDrag;
      if (draggableChanged) {
        m.setDraggable(canDrag);
      }
      const it = state.umbrellas.find((entry) => entry.id === mid);
      if (it) {
        setMarkerVisual(m, it, { animate: !draggableChanged, force: draggableChanged });
      }
    });
  }

  function updateCoordReadout(raw) {
    if (!editor.coordReadout) {
      return;
    }
    const coords = editor.draftCoords || raw?.photoCoordinates || null;
    const source = editor.draftCoords ? "手动" : "照片";
    editor.coordReadout.textContent = coords
      ? `${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}（${source}）`
      : "—";
    if (editor.coordResetBtn && editor.coordResetText) {
      const pc = raw?.photoCoordinates;
      const hasPhotoGps = Boolean(pc && Number.isFinite(pc.lat) && Number.isFinite(pc.lng));
      editor.coordResetText.textContent = hasPhotoGps
        ? `${pc.lat.toFixed(6)}, ${pc.lng.toFixed(6)}`
        : "No GPS Information in EXIF";
      editor.coordResetBtn.disabled = !hasPhotoGps;
    }
  }

  function onMarkerDragged(id, coords) {
    // Store the dragged position durably so any re-open of the editor (e.g. a
    // trailing click) can't lose it. openEditor reads this back.
    state.pendingCoords[id] = coords;
    if (state.editingId !== id) {
      openEditor(id);
    }
    editor.draftCoords = coords;
    updateCoordReadout(getRawById(id));
    markEditorDirty();
    showEditorToast(`坐标已更新（${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}），记得点保存`);
  }

  // Put a record that has no coordinates onto the map at the current map center,
  // so a draggable marker appears. The position is a draft until you click 保存.
  // Centre a coordinate in the *visible* map area between the side panels, not the
  // physical screen centre (which the editor drawer covers). Used after creating /
  // placing a point so its marker is actually visible (item 3).
  function centerInEditorGap(coords) {
    if (!state.map || !coords) {
      return;
    }
    state.map.setCenter(coords);
    if (!document.body.classList.contains("editor-open")) {
      return;
    }
    const vw = window.innerWidth;
    const pw = document.querySelector(".editor-preview")?.getBoundingClientRect().width || 0;
    const dw = document.querySelector(".editor-drawer")?.getBoundingClientRect().width || 0;
    const gapCenter = pw + (vw - pw - dw) / 2;
    const dx = vw / 2 - gapCenter; // shift east so the centred point lands in the gap
    if (Math.abs(dx) > 4) {
      state.map.panBy(dx, 0);
    }
  }

  function placeOnMapCenter() {
    const id = state.editingId;
    if (!id) {
      return;
    }
    if (!state.googleReady || !state.map?.getCenter) {
      showEditorToast("地图还没准备好，请稍候", true);
      return;
    }
    switchToMapView();
    // Use the centre of the *visible* gap (not screen centre) so the new marker
    // isn't dropped behind the editor drawer (item 3).
    const center = state.map.getCenter();
    const coords = { lat: center.lat(), lng: center.lng() };
    editor.draftCoords = coords;
    state.pendingCoords[id] = coords;
    // Reflect on the in-memory item right away so the marker shows up before save.
    const item = state.umbrellas.find((entry) => entry.id === id);
    if (item) {
      item.coordinates = coords;
      item.locationCoordinates = coords;
    }
    updateCoordReadout(getRawById(id));
    markEditorDirty();
    render();
    centerInEditorGap(coords);
    showEditorToast("已放到可见地图区，请拖动标记到准确位置后点保存");
  }

  async function saveEditor() {
    const id = state.editingId;
    if (!id) {
      return false;
    }
    const payload = { id, locationCoordinates: editor.draftCoords };
    const resolvedGroup = groupEditorCtl.resolveGroupForSave();
    if (!resolvedGroup.ok) {
      return false;
    }
    payload.markerGroupId = resolvedGroup.markerGroupId;
    payload.markerGroupName = resolvedGroup.markerGroupName;
    const createdMarkerGroupId = resolvedGroup.createdMarkerGroupId;
    PLAIN_FIELD_KEYS.forEach((key) => {
      payload[key] = editor.fields[key].value;
    });
    // Title/linked rows are gated by their header checkboxes — unchecked = cleared.
    payload.title = editor.titleToggle?.checked
      ? { ja: editor.titleJa.value.trim(), en: editor.titleEn.value.trim() }
      : { ja: "", en: "" };
    payload.linkedId = editor.linkedToggle?.checked && editor.linkedId ? editor.linkedId.value : "";
    payload.displayId = editor.displayIdToggle?.checked ? editor.displayIdInput.value.trim() : "";
    payload.submissionType = getEditorSource();
    payload.submitter = editor.submitter.value;
    // Submission time is stored date-only (年月日), no hour/minute (item 8).
    payload.submissionTime = formatDateOnly(editor.submissionTime.value);
    payload.remarks = editor.remarks ? editor.remarks.value : "";
    // submitterNote is no longer edited here (item 14) — the words live in 内容;
    // don't send it so the stored value is preserved untouched.
    payload.locationApprox = editor.locApprox.checked;
    payload.timeApprox = editor.timeApprox.checked;
    // T7 模糊地址 + per-point focus zoom + under-pin label.
    payload.blurApprox = editor.blurApprox ? editor.blurApprox.checked : false;
    payload.approxZoom = editor.approxZoom && editor.approxZoom.value.trim() !== "" ? Number(editor.approxZoom.value) : "";
    payload.blurLabel = editor.blurLabel ? editor.blurLabel.value.trim() : "";
    payload.locationLevels = collectLevelsForSave();
    // Umbrella details only saved when the section is enabled; otherwise cleared
    // (so contributed umbrellas without details don't show object/state).
    if (editor.umbrellaCheck.checked) {
      payload.umbrellaCount = getEditorCountValue();
      payload.umbrellaUnits = collectUnitsForSave();
    } else {
      payload.umbrellaCount = "";
      payload.umbrellaUnits = [];
    }
    const photos = (editor.flow || []).filter((i) => i.kind === "photo");
    payload.media = photos.map((p) => ({
      file: p.file,
      id: p.id,
      role: p.role,
      title: p.title,
      // Blank time box keeps the stored/EXIF time; a typed override replaces it (item 15).
      photoTime: p.timeOverride && p.timeOverride.trim() ? p.timeOverride.trim() : p.photoTime,
      crop: p.crop || null, // 用户 #8: non-destructive crop.
      showWeather: Boolean(p.showWeather),
      ...(typeof p.showFileName === "boolean" ? { showFileName: p.showFileName } : {}),
      ...(typeof p.showTime === "boolean" ? { showTime: p.showTime } : {}),
      ...(typeof p.showBorder === "boolean" ? { showBorder: p.showBorder } : {}),
    }));
    const isTextLike = (i) => i.kind === "text" || i.kind === "dialogue";
    payload.blocks = (editor.flow || [])
      .filter((i) => isTextLike(i) || (i.kind === "photo" && i.role !== "primary"))
      .map((i) =>
        isTextLike(i)
          ? { type: i.kind, text: flowTextLike(i) }
          : { type: "photo", file: i.file },
      )
      .filter((b) => b.type === "photo" || b.text.ja || b.text.en);
    // story is the card-preview fallback; keep it as the Japanese paragraphs joined.
    payload.story = (editor.flow || [])
      .filter(isTextLike)
      .map((i) => flowTextLike(i).ja)
      .filter(Boolean)
      .join("\n");

    const saveButton = editor.root.querySelector(".editor-save");
    saveButton.disabled = true;
    saveButton.classList.add("is-saving");
    saveButton.title = "保存中…";
    try {
      await recordActionsCtl.ensureRecordFolderForSource(id, payload.submissionType);
      const result = await apiPost("/api/save-record", payload);
      groupEditorCtl.persistCreatedGroupSettings(createdMarkerGroupId);
      // The dragged position is now persisted; drop the pending copy.
      delete state.pendingCoords[id];
      // 用户「修改记录」: log this edit (keeps the pre-edit snapshot for 撤回).
      recordEditHistory(id, "modify", { previous: result.previous, label: historyLabelFor(id, result.previous) });
      // Reload the freshly-rebuilt database and re-render with edit mode intact.
      state.umbrellas = await loadUmbrellaData();
      groupEditorCtl.pruneEmptySettings();
      render();
      showEditorToast("已保存 ✓");
      openEditor(id, { skipDirtyCheck: true });
      return true;
    } catch (error) {
      showEditorToast(`保存失败：${error.message}`, true);
      return false;
    } finally {
      saveButton.disabled = false;
      saveButton.classList.remove("is-saving");
      syncEditorDirtyState();
    }
  }

  function handleSaveShortcut() {
    // 若光标正停留在为展示 datalist 临时清空的 lvl2/lvl3/lvl4 输入框内且未修改，
    // 先恢复旧值再保存，防止 ⌘S 将原有地址层级静默清空写盘。
    const active = document.activeElement;
    if (
      active &&
      (active === editor.lvl2 || active === editor.lvl3 || active === editor.lvl4) &&
      !active.value &&
      !active.dataset.edited &&
      active.dataset.prev
    ) {
      active.value = active.dataset.prev;
    }
    if (editor.dirty) {
      saveEditor();
    } else {
      showEditorToast("当前没有未保存的修改");
    }
  }

  return {
    getEditorSource,
    syncSourceVisibility,
    discardPendingCoords,
    openEditor,
    markEditorDirty,
    onEditorInput,
    closeEditor,
    setOtherMarkersDimmedForDrag,
    updateCoordReadout,
    onMarkerDragged,
    centerInEditorGap,
    placeOnMapCenter,
    saveEditor,
    handleSaveShortcut,
  };
}
