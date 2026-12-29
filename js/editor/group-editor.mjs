// 本地编辑器：集合选择、集合设置面板、聚焦预览与解散集合（仅本机可用）
import {
  listMarkerGroups,
  markerGroupPositionFor,
  newMarkerGroupSettingsDraft,
  updateMarkerGroupSettings,
} from "../marker-groups.mjs";

export function createGroupEditorController({
  ctx,
  state,
  editor,
  escapeHtml,
  defaultSiteMarkerGroupSettings,
  siteMarkerGroupSettingsFor,
  siteMarkerGroupName,
  updateSiteMarkerGroupSettings,
  persistSiteSettings,
  startMarkerGroupFocus,
  stopMarkerGroupFocus,
  animateMarkerToFocus,
  getMapCenterScreenPoint,
  syncTopbarCollapse,
  syncSwitcherBar,
  syncEditHistory,
  discardPendingCoords,
  closeEditor,
  saveEditor,
  loadUmbrellaData,
  render,
  apiPost,
  showEditorToast,
}) {
  function setup() {
    editor.groupSettingsPanel = document.createElement("div");
    editor.groupSettingsPanel.className = "editor-group-settings";
    editor.groupSettingsPanel.id = "editor-group-settings";
    editor.groupSettingsPanel.innerHTML = `
      <div class="editor-group-card">
        <div class="editor-group-card-title">集合名称</div>
        <label class="editor-group-name-row"><span>日本語</span><input type="text" data-group-name="ja" maxlength="80" placeholder="日文名称" /></label>
        <label class="editor-group-name-row"><span>English</span><input type="text" data-group-name="en" maxlength="80" placeholder="英文名称" /></label>
      </div>
      <div class="editor-group-card">
        <div class="editor-group-card-title">聚焦与模糊</div>
        <label class="editor-group-zoom-row"><span>聚焦缩放</span><input type="number" data-group-setting="focusZoom" min="3" max="21" step="0.1" aria-label="集合聚焦缩放" /></label>
        <label class="editor-group-range-row"><span>模糊强度</span><input type="range" data-group-setting="blur" min="0" max="16" step="0.5" /><output data-group-setting-out="blur"></output></label>
        <label class="editor-group-range-row"><span>清晰圈半径</span><input type="range" data-group-setting="radius" min="40" max="420" step="2" /><output data-group-setting-out="radius"></output></label>
        <label class="editor-group-range-row"><span>边缘羽化</span><input type="range" data-group-setting="feather" min="0" max="180" step="2" /><output data-group-setting-out="feather"></output></label>
        <label class="editor-group-range-row"><span>中心白雾</span><input type="range" data-group-setting="veil" min="0" max="0.8" step="0.02" /><output data-group-setting-out="veil"></output></label>
      </div>
      <div class="editor-group-card">
        <div class="editor-group-card-title">环绕文字</div>
        <label class="editor-group-range-row"><span>文字距离中心</span><input type="range" data-group-setting="labelDistance" min="-600" max="600" step="5" /><output data-group-setting-out="labelDistance"></output></label>
        <label class="editor-group-range-row"><span>文字旋转角度</span><input type="range" data-group-setting="labelRotate" min="-180" max="180" step="1" /><output data-group-setting-out="labelRotate"></output></label>
      </div>
      <div class="editor-group-preview-wrap">
        <button type="button" class="editor-group-preview" data-group-preview>
          <svg class="lucide lucide-eye" xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>
          <span data-group-preview-label>预览聚焦</span>
        </button>
        <div class="editor-group-settings-hint">仅影响当前集合</div>
      </div>`;
    editor.groupEditorPanel.appendChild(editor.groupSettingsPanel);
    editor.groupEditorId = null;
    editor.groupPickerCollapsed = false;
    editor.groupPickerToggle.addEventListener("click", () => {
      editor.groupPickerCollapsed = !editor.groupPickerCollapsed;
      syncEditorMarkerGroupControl();
    });
    editor.groupToggle.addEventListener("change", () => {
      if (editor.groupToggle.checked) editor.groupPickerCollapsed = false;
      syncEditorMarkerGroupControl();
    });
    editor.groupSelect.addEventListener("change", () => {
      if (state.markerGroupFocusPreview && state.markerGroupFocusId !== editor.groupSelect.value) {
        stopMarkerGroupFocus();
      }
      syncEditorMarkerGroupControl();
    });
    editor.groupSettingsPanel.addEventListener("input", handleEditorMarkerGroupSettingsInput);
    editor.groupSettingsPanel.addEventListener("change", handleEditorMarkerGroupSettingsInput);
    editor.groupSettingsPanel.addEventListener("click", handleEditorMarkerGroupSettingsClick);
  }

  function populateEditorMarkerGroupChoices(raw) {
    const groups = listMarkerGroups(state.umbrellas, editor.draftCoords);
    const currentGroupId = raw.markerGroupId || "";
    const groupOptions = groups.map((group, index) => {
      const distance = Number.isFinite(group.distanceMeters)
        ? group.distanceMeters >= 1000 ? `${(group.distanceMeters / 1000).toFixed(1)} km` : `${Math.round(group.distanceMeters)} m`
        : "";
      const nearPrefix = index === 0 && distance ? "最近 · " : "";
      const suffix = distance ? ` · ${distance}` : "";
      const displayName = siteMarkerGroupName(group.id, group.name);
      return `<option value="${escapeHtml(group.id)}">${escapeHtml(`${nearPrefix}${displayName} · ${group.count} 条${suffix}`)}</option>`;
    }).join("");
    editor.groupSelect.innerHTML = `<option value="">选择集合…</option>${groupOptions}<option value="__create__">＋ 新建集合…</option>`;
    editor.groupToggle.checked = Boolean(currentGroupId);
    editor.groupPickerCollapsed = false;
    editor.groupSelect.value = currentGroupId || groups[0]?.id || "__create__";
    const currentGroup = groups.find((group) => group.id === currentGroupId);
    editor.groupName.value = currentGroup?.name || raw.markerGroupName || "";
    editor.groupSettingsDraft = newMarkerGroupSettingsDraft(defaultSiteMarkerGroupSettings());
    syncEditorMarkerGroupControl();
  }

  function syncEditorMarkerGroupControl() {
    if (!editor.groupPicker || !editor.groupToggle || !editor.groupSelect) return;
    if (!editor.groupToggle.checked && state.markerGroupFocusPreview) {
      stopMarkerGroupFocus();
    }
    editor.groupPicker.hidden = !editor.groupToggle.checked || editor.groupPickerCollapsed;
    editor.groupPickerToggle.hidden = !editor.groupToggle.checked;
    editor.groupPickerToggle.textContent = editor.groupPickerCollapsed ? "选择集合" : "收起选项";
    editor.groupPickerToggle?.setAttribute("aria-expanded", String(editor.groupToggle.checked && !editor.groupPickerCollapsed));
    editor.groupName.hidden = !editor.groupToggle.checked || editor.groupSelect.value !== "__create__";
    renderMarkerGroupSettingsControl();
  }

  function selectedEditorMarkerGroupSettings() {
    const groupId = editor.groupEditorId || editor.groupSelect?.value || "";
    if (groupId === "__create__") {
      return editor.groupSettingsDraft || newMarkerGroupSettingsDraft(defaultSiteMarkerGroupSettings());
    }
    return siteMarkerGroupSettingsFor(groupId);
  }

  function renderMarkerGroupSettingsControl() {
    if (!editor.groupSettingsPanel) return;
    const groupId = editor.groupEditorId || "";
    const visible = Boolean(groupId);
    editor.groupSettingsPanel.hidden = !visible;
    if (!visible) return;
    const settings = selectedEditorMarkerGroupSettings();
    const group = listMarkerGroups(state.umbrellas).find((entry) => entry.id === groupId);
    const fallbackName = group?.name || (groupId === "__create__" ? editor.groupName?.value : "") || "";
    editor.groupSettingsPanel.querySelectorAll("[data-group-name]").forEach((input) => {
      const language = input.dataset.groupName;
      input.value = settings.name?.[language] || (language === "ja" ? fallbackName : "");
    });
    editor.groupSettingsPanel.querySelectorAll("[data-group-setting]").forEach((input) => {
      const key = input.dataset.groupSetting;
      input.value = String(settings[key]);
      const output = editor.groupSettingsPanel.querySelector(`[data-group-setting-out="${key}"]`);
      if (output) {
        output.textContent = key === "veil"
          ? `${Math.round(settings[key] * 100)}%`
          : key === "labelRotate" ? `${settings[key]}°` : `${settings[key]} px`;
      }
    });
    const previewButton = editor.groupSettingsPanel.querySelector("[data-group-preview]");
    if (previewButton) {
      const isPreviewing = state.markerGroupFocusPreview && state.markerGroupFocusId === groupId;
      const label = previewButton.querySelector("[data-group-preview-label]");
      if (label) label.textContent = isPreviewing ? "结束预览" : "预览聚焦";
      previewButton.classList.toggle("is-active", isPreviewing);
    }
  }

  function handleEditorMarkerGroupSettingsInput(event) {
    const input = event.target.closest?.("[data-group-setting], [data-group-name]");
    if (!input) return;
    event.stopPropagation();
    const groupId = editor.groupEditorId || editor.groupSelect?.value || "";
    if (input.dataset.groupName) {
      const language = input.dataset.groupName;
      const current = selectedEditorMarkerGroupSettings();
      const name = { ...(current.name || { ja: "", en: "" }), [language]: input.value.trim() };
      if (groupId === "__create__") {
        editor.groupSettingsDraft = updateMarkerGroupSettings(
          { draft: editor.groupSettingsDraft || newMarkerGroupSettingsDraft(defaultSiteMarkerGroupSettings()) }, "draft", { name },
        ).draft;
      } else if (groupId) {
        updateSiteMarkerGroupSettings(groupId, { name });
        persistSiteSettings();
      }
      const fallbackName = listMarkerGroups(state.umbrellas).find((entry) => entry.id === groupId)?.name || editor.groupName?.value || groupId;
      editor.groupEditorName.textContent = siteMarkerGroupName(groupId, fallbackName, { ...current, name });
      if (state.markerGroupFocusId === groupId) {
        startMarkerGroupFocus(groupId, state.markerGroupFocusCenter, { ...current, name }, { preview: state.markerGroupFocusPreview });
      }
      state.markerGroupMarkers.get(groupId)?.setTitle(`${siteMarkerGroupName(groupId, fallbackName, { ...current, name }, "en")} · ${listMarkerGroups(state.umbrellas).find((entry) => entry.id === groupId)?.count || 0}`);
      return;
    }
    if (input?.dataset.groupSetting === "focusZoom" && event.type === "input") return;
    if (input.value.trim() === "") return;
    const key = input.dataset.groupSetting;
    const value = Number(input.value);
    if (groupId === "__create__") {
      editor.groupSettingsDraft = updateMarkerGroupSettings(
        { draft: editor.groupSettingsDraft || newMarkerGroupSettingsDraft(defaultSiteMarkerGroupSettings()) },
        "draft",
        { [key]: value },
      ).draft;
    } else if (groupId) {
      updateSiteMarkerGroupSettings(groupId, { [key]: value });
      persistSiteSettings();
    } else {
      return;
    }
    const settings = selectedEditorMarkerGroupSettings();
    if (event.type === "change" || key !== "focusZoom") input.value = String(settings[key]);
    const output = editor.groupSettingsPanel.querySelector(`[data-group-setting-out="${key}"]`);
    if (output) output.textContent = key === "veil"
      ? `${Math.round(settings[key] * 100)}%`
      : key === "labelRotate" ? `${settings[key]}°` : `${settings[key]} px`;
    if (state.markerGroupFocusId === groupId) {
      if (state.markerGroupFocusCenter) {
        startMarkerGroupFocus(groupId, state.markerGroupFocusCenter, settings, { preview: state.markerGroupFocusPreview });
      }
    }
  }

  function handleEditorMarkerGroupSettingsClick(event) {
    const button = event.target.closest?.("[data-group-preview]");
    if (!button) return;
    event.preventDefault();
    const groupId = editor.groupEditorId || "";
    if (!groupId) return;
    if (state.markerGroupFocusPreview && state.markerGroupFocusId === groupId) {
      stopMarkerGroupFocus();
      return;
    }
    const isNew = groupId === "__create__";
    const group = isNew ? null : listMarkerGroups(state.umbrellas).find((entry) => entry.id === groupId);
    const center = group
      ? markerGroupPositionFor(group.members, siteMarkerGroupSettingsFor(groupId))
      : editor.draftCoords || state.umbrellas.find((item) => item.id === state.editingId)?.coordinates;
    if (!center) return;
    const settings = selectedEditorMarkerGroupSettings();
    startMarkerGroupFocus(groupId, center, settings, { preview: true });
    animateMarkerToFocus({ coordinates: center }, {
      targetScreenPoint: getMapCenterScreenPoint(),
      targetZoom: settings.focusZoom,
      revealFocusUI: false,
      onComplete: () => {
        state.markerGroupCameraAnimating = false;
      },
    });
  }

  function openMarkerGroupEditor(groupId) {
    const open = () => {
      const group = listMarkerGroups(state.umbrellas).find((entry) => entry.id === groupId);
      if (!group) return;
      if (state.markerGroupFocusPreview) stopMarkerGroupFocus();
      state.editingId = null;
      editor.dirty = false;
      editor.groupEditorId = groupId;
      const displayGroupName = siteMarkerGroupName(groupId, group.name);
      editor.groupEditorName.textContent = displayGroupName;
      editor.titleEl.textContent = displayGroupName ? `编辑集合 · ${displayGroupName}` : "编辑集合";
      const deleteBtn = editor.root?.querySelector(".editor-delete-record");
      if (deleteBtn) {
        deleteBtn.title = "解散此集合（不删除里面的伞）";
        deleteBtn.setAttribute("aria-label", "解散此集合");
      }
      editor.groupPicker.hidden = true;
      editor.headChecks.hidden = true;
      editor.hideRecordButton.hidden = true;
      editor.body.hidden = true;
      editor.groupEditorPanel.hidden = false;
      editor.root.querySelector(".editor-actions").hidden = true;
      editor.root.classList.add("is-group-editor", "is-open");
      editor.preview?.classList.remove("is-open");
      editor.previewToggle?.classList.remove("is-active");
      if (state.historyOpen) {
        state.historyOpen = false;
        syncEditHistory();
      }
      document.body.classList.remove("editor-preview-open");
      document.body.classList.add("editor-open", "is-group-editor-open");
      syncSwitcherBar();
      syncTopbarCollapse?.();
      renderMarkerGroupSettingsControl();
    };

    if (state.editingId && editor.dirty) {
      const save = window.confirm("这条记录有尚未保存的修改。\n点「确定」保存后切换，点「取消」放弃修改并切换。");
      if (!save) {
        discardPendingCoords(state.editingId);
        editor.dirty = false;
        closeEditor({ force: true });
        open();
        return;
      }
      const recordId = state.editingId;
      saveEditor().then((ok) => {
        if (ok && !editor.dirty && state.editingId === recordId) {
          closeEditor({ force: true });
          open();
        }
      });
      return;
    }
    if (state.editingId) closeEditor({ force: true });
    open();
  }

  function resolveGroupForSave() {
    if (!editor.groupToggle?.checked) {
      return { ok: true, markerGroupId: "", markerGroupName: "", createdMarkerGroupId: "" };
    }
    const selectedGroupId = editor.groupSelect?.value || "";
    if (selectedGroupId === "__create__") {
      const name = editor.groupName?.value.trim() || "";
      if (!name) {
        showEditorToast("先给新集合起个名字。", true);
        editor.groupName?.focus();
        return { ok: false };
      }
      const markerGroupId = `group-${window.crypto?.randomUUID?.() || Date.now().toString(36)}`;
      return {
        ok: true,
        markerGroupId,
        markerGroupName: name,
        createdMarkerGroupId: markerGroupId,
      };
    }
    if (selectedGroupId) {
      const group = listMarkerGroups(state.umbrellas).find((entry) => entry.id === selectedGroupId);
      return {
        ok: true,
        markerGroupId: selectedGroupId,
        markerGroupName: group?.name || "",
        createdMarkerGroupId: "",
      };
    }
    showEditorToast("请选择一个集合，或新建集合。", true);
    editor.groupSelect?.focus();
    return { ok: false };
  }

  function persistCreatedGroupSettings(createdMarkerGroupId) {
    if (!createdMarkerGroupId) return;
    updateSiteMarkerGroupSettings(createdMarkerGroupId, {
      ...(editor.groupSettingsDraft || {}),
      name: { ja: editor.groupName?.value.trim() || "", en: "" },
    });
    persistSiteSettings();
  }

  function pruneEmptyMarkerGroupSettings() {
    if (!ctx.SITE_SETTINGS?.markerGroups) return;
    const activeIds = new Set(listMarkerGroups(state.umbrellas).map((entry) => entry.id));
    let removed = false;
    for (const key of Object.keys(ctx.SITE_SETTINGS.markerGroups)) {
      if (!activeIds.has(key)) {
        delete ctx.SITE_SETTINGS.markerGroups[key];
        removed = true;
      }
    }
    if (removed) {
      persistSiteSettings();
    }
  }

  async function dissolveCurrentMarkerGroup() {
    const groupId = editor.groupEditorId;
    if (!groupId) return;
    const group = listMarkerGroups(state.umbrellas).find((entry) => entry.id === groupId);
    const displayName = siteMarkerGroupName(groupId, group?.name || groupId) || groupId;
    const members = group?.members || [];
    const countText = members.length
      ? `里面的 ${members.length} 把伞不会被删除，会恢复为普通独立标点。`
      : "该集合内已没有标点，将直接移除集合设置。";
    if (!window.confirm(`确定解散集合「${displayName}」吗？\n\n${countText}`)) {
      return;
    }
    try {
      if (members.length) {
        await apiPost("/api/save-marker-groups", {
          assignments: members.map((item) => ({ id: item.id, markerGroupId: "" })),
        });
      }
      if (state.markerGroupFocusPreview) stopMarkerGroupFocus();
      if (ctx.SITE_SETTINGS?.markerGroups && Object.prototype.hasOwnProperty.call(ctx.SITE_SETTINGS.markerGroups, groupId)) {
        delete ctx.SITE_SETTINGS.markerGroups[groupId];
        persistSiteSettings();
      }
      closeEditor({ force: true });
      state.umbrellas = await loadUmbrellaData();
      pruneEmptyMarkerGroupSettings();
      render();
      showEditorToast(
        members.length
          ? `已解散集合「${displayName}」（${members.length} 把伞已恢复独立标点）`
          : `已移除空集合「${displayName}」`
      );
    } catch (error) {
      showEditorToast(`解散集合失败：${error.message}`, true);
    }
  }

  function collapsePicker() {
    editor.groupPickerCollapsed = true;
    syncEditorMarkerGroupControl();
  }

  return {
    setup,
    populateChoices: populateEditorMarkerGroupChoices,
    syncControl: syncEditorMarkerGroupControl,
    renderSettings: renderMarkerGroupSettingsControl,
    open: openMarkerGroupEditor,
    resolveGroupForSave,
    persistCreatedGroupSettings,
    pruneEmptySettings: pruneEmptyMarkerGroupSettings,
    dissolveCurrent: dissolveCurrentMarkerGroup,
    collapsePicker,
  };
}
