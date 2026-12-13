// 本地编辑器：新建标点弹窗与创建提交流程（仅本机可用）

export function createCreateDialogController({
  state,
  editor,
  DEFAULT_MAP_ZOOM,
  promptNewCategory,
  mediaFormatError,
  readFileAsDataUrl,
  apiPost,
  recordEditHistory,
  loadUmbrellaData,
  toggleEditMode,
  render,
  openEditor,
  switchToMapView,
  centerInEditorGap,
  showEditorToast,
}) {
  function getCreateSource() {
    const checked = Array.from(editor.createSourceRadios || []).find((radio) => radio.checked);
    return checked ? checked.value : "own";
  }

  function closeCreateDialog() {
    if (editor.createDialog) {
      editor.createDialog.hidden = true;
    }
  }

  function openCreateDialog() {
    if (!editor.createDialog) {
      return;
    }
    // Reset to 自己拍的 + first type each time.
    editor.createSourceRadios.forEach((radio) => {
      radio.checked = radio.value === "own";
    });
    editor.createTypeRow.hidden = false;
    editor.createDialog.hidden = false;
  }

  // The "新增" popup: pick 来源 + 类型 first; 投稿 hides the type select (item 12).
  function buildCreateDialog() {
    const dialog = document.createElement("div");
    dialog.className = "editor-create-dialog";
    dialog.hidden = true;
    dialog.innerHTML = `
      <div class="editor-create-card" role="dialog" aria-label="新增标点">
        <div class="editor-create-body">
          <div class="editor-create-section">
            <div class="editor-row">
              <span>来源</span>
              <div class="editor-source">
                <label><span>own</span><input type="radio" name="editor-create-source" value="own" checked /></label>
                <label><span>con</span><input type="radio" name="editor-create-source" value="contributed" /></label>
              </div>
            </div>
            <div class="editor-row editor-create-type-row">
              <span>类型</span>
              <select class="editor-create-type"></select>
            </div>
          </div>
          <div class="editor-create-actions">
            <button type="button" class="editor-create-pick" aria-label="选择照片" title="选择照片"><svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-image-plus preview-icon" aria-hidden="true"><path d="M16 5h6"/><path d="M19 2v6"/><path d="M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/><circle cx="9" cy="9" r="2"/></svg></button>
            <button type="button" class="editor-create-cancel" aria-label="关闭" title="关闭"><svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(dialog);
    editor.createDialog = dialog;
    editor.createSourceRadios = dialog.querySelectorAll('input[name="editor-create-source"]');
    editor.createType = dialog.querySelector(".editor-create-type");
    editor.createTypeRow = dialog.querySelector(".editor-create-type-row");
    editor.createSourceRadios.forEach((radio) => {
      radio.addEventListener("change", () => {
        const contributed = getCreateSource() === "contributed";
        editor.createTypeRow.hidden = contributed;
      });
    });
    // "＋ 新建分类…" prompts for a new type and inserts it (same as the editor select).
    editor.createType.addEventListener("change", (event) => {
      if (event.target.value !== "__new__") {
        return;
      }
      const created = promptNewCategory();
      if (created) {
        const option = document.createElement("option");
        option.value = created;
        option.textContent = created;
        event.target.insertBefore(option, event.target.lastElementChild);
        event.target.value = created;
      } else {
        event.target.value = "unknown";
      }
    });
    dialog.querySelector(".editor-create-cancel").addEventListener("click", closeCreateDialog);
    dialog.querySelector(".editor-create-pick").addEventListener("click", () => {
      editor.pendingCreate = {
        source: getCreateSource(),
        category: getCreateSource() === "contributed" ? "submission(pending)" : editor.createType.value || "unknown",
      };
      closeCreateDialog();
      editor.addInput?.click();
    });
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) {
        closeCreateDialog();
      }
    });
  }

  // Create a new record from a chosen image, placed at the current map center.
  async function onCreateRecord(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    // 新建标点的主图支持常见网页图及 HEIC/HEIF（后端自动转 jpg 并保留 EXIF）。
    const formatErr = mediaFormatError(file, { imageOnly: true });
    if (formatErr) {
      showEditorToast(formatErr, true);
      return;
    }
    // 直接用原文件名（含扩展名）作为主图 / 标点 ID。以前这里会弹窗问是否改名——现在
    // 「显示名 displayId」功能已经能改对外显示的 ID，不必再在这一步动真实文件名了。
    const filename = file.name;
    showEditorToast("新增中…");
    try {
      const dataBase64 = await readFileAsDataUrl(file);
      const center = state.map?.getCenter?.();
      const coordinates = center ? { lat: center.lat(), lng: center.lng() } : null;
      // The 新增 popup (item 12) chose the source + category before the file picker.
      const pending = editor.pendingCreate || { source: "own", category: "unknown" };
      editor.pendingCreate = null;
      const source = pending.source === "contributed" ? "contributed" : "own";
      const category = pending.category || (source === "contributed" ? "submission(pending)" : "unknown");
      // Contributed points usually only have a rough location/time, so default
      // both "approximate" flags on (the editor can untick them).
      const createPayload = { filename, dataBase64, coordinates, category };
      if (source === "contributed") {
        createPayload.submissionType = "contributed";
        createPayload.locationApprox = false;
        createPayload.timeApprox = false;
      }
      const result = await apiPost("/api/create-record", createPayload);
      // 用户「修改记录」: log the new marker (撤回 = delete it).
      recordEditHistory(result.id, "create", { label: result.id });
      state.umbrellas = await loadUmbrellaData();
      if (!state.editMode) {
        toggleEditMode();
      } else {
        render();
      }
      openEditor(result.id);
      // Bring the new marker into the visible map gap between the side panels —
      // both the EXIF-GPS spot and the no-GPS map-center one would otherwise sit
      // dead-centre, hidden behind the editor drawer (item 3).
      if (result.coordinates && state.googleReady && state.map) {
        switchToMapView();
        if (result.fromExif) {
          state.map.setZoom(Math.max(state.map.getZoom(), DEFAULT_MAP_ZOOM));
        }
        centerInEditorGap(result.coordinates);
      }
      const heicTag = result.convertedFromHeic ? "（HEIC 已自动转 jpg）" : "";
      showEditorToast(
        result.fromExif
          ? `已新增标点 ✓${heicTag} 照片自带定位，已落到真实位置`
          : `已新增标点 ✓${heicTag}，请拖动标记到准确位置`,
      );
    } catch (error) {
      showEditorToast(`新增失败：${error.message}`, true);
    }
  }

  return {
    buildCreateDialog,
    openCreateDialog,
    closeCreateDialog,
    onCreateRecord,
  };
}
