// 本地编辑器：记录的媒体上传/删除、天气抓取、分类移动、待改标记及删除/隐藏操作（仅本机可用）

// 允许上传的格式（和后端 editor-api 保持一致）。HEIC/HEIF 传给本机后端后会自动转成 jpg 并保留 EXIF。
export const ALLOWED_IMAGE_EXTS = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".heic", ".heif"];
export const ALLOWED_VIDEO_EXTS = [".mp4", ".mov", ".webm", ".m4v"];
// <input accept> 用的字符串：明确列扩展名。
export const CREATE_ACCEPT = ALLOWED_IMAGE_EXTS.join(",");
export const UPLOAD_ACCEPT = [...ALLOWED_IMAGE_EXTS, ...ALLOWED_VIDEO_EXTS].join(",");

export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error("读取文件失败"));
    reader.readAsDataURL(file);
  });
}

export function fileExt(name) {
  const m = /\.[a-z0-9]+$/i.exec(String(name || ""));
  return m ? m[0].toLowerCase() : "";
}

// 返回 null 表示可以传；否则返回一段中文错误提示。imageOnly=true 时只允许图片（新建主图用）。
export function mediaFormatError(file, { imageOnly } = {}) {
  const ext = fileExt(file?.name);
  const ok = imageOnly
    ? ALLOWED_IMAGE_EXTS.includes(ext)
    : ALLOWED_IMAGE_EXTS.includes(ext) || ALLOWED_VIDEO_EXTS.includes(ext);
  if (ok) {
    return null;
  }
  const imgHint = "jpg / png / webp / gif / avif / heic";
  return imageOnly
    ? `不支持的图片格式「${file?.name || ""}」，只能用 ${imgHint}。`
    : `不支持的格式「${file?.name || ""}」，图片用 ${imgHint}、视频用 mp4/mov/webm/m4v。`;
}

// ---- Categories (the whole folder name = the type tag) ---------------------

export function categoryFolderOf(item) {
  if (!item) {
    return "unknown";
  }
  return item.categoryGroup ? `${item.category}(${item.categoryGroup})` : item.category || "unknown";
}

export function promptNewCategory() {
  const value = window.prompt("输入新分类（整串作为一个类型），例如 hookable(affordance) 或 unknown：");
  return value ? value.trim() : "";
}

export function createRecordActionsController({
  state,
  editor,
  escapeHtml,
  formatCategoryType,
  isContributedItem,
  getRawById,
  saveEditor,
  openEditor,
  closeEditor,
  loadUmbrellaData,
  render,
  renderArchive,
  renderMapMarkers,
  filteredUmbrellas,
  historyLabelFor,
  recordEditHistory,
  onRecordFlagChanged,
  pruneEmptyMarkerGroupSettings,
  dissolveCurrentMarkerGroup,
  apiPost,
  showEditorToast,
}) {
  async function ensureRecordFolderForSource(id, source) {
    const raw = getRawById(id);
    if (!raw) {
      return;
    }
    const currentCategory = categoryFolderOf(raw);
    const selectedCategory = editor.category?.value && editor.category.value !== "__new__" ? editor.category.value : "unknown";
    const targetCategory =
      source === "contributed"
        ? "submission(pending)"
        : selectedCategory.startsWith("submission")
          ? "unknown"
          : selectedCategory;
    if (currentCategory === targetCategory) {
      return;
    }
    await apiPost("/api/move-record", { id, category: targetCategory });
  }

  // 用户 2.2/2.4: 某张图的「获取天气」按钮。先保存（把当前 media/时间/showWeather 落盘），
  // 再按后端接口用「记录坐标 + 这张图时间」抓天气（主图 24h 逐时、补充/细节 只拍摄当时1点）
  // 写回该 media.weather；抓完重载并重开编辑器。
  async function fetchWeatherForMedia(mediaId) {
    const id = state.editingId;
    if (!id || !mediaId) {
      return;
    }
    // 先保存：这样后端读盘拿到最新时间/图片，且不会把用户刚勾的「显示天气」冲掉。
    const saved = await saveEditor();
    if (!saved || state.editingId !== id) {
      return; // 保存失败或编辑器已关，别继续。
    }
    try {
      const result = await apiPost("/api/fetch-weather", { id, mediaId });
      state.umbrellas = await loadUmbrellaData();
      render();
      openEditor(id, { skipDirtyCheck: true });
      const n = result?.weather?.hourly?.filter((h) => h.code !== null).length || 0;
      showEditorToast(`已获取天气 ✓（${n} 点）`);
    } catch (error) {
      showEditorToast(`获取天气失败：${error.message}`, true);
    }
  }

  // Upload one or more images into the currently-open record's folder.
  async function onUploadImages(event) {
    const id = state.editingId;
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!id || !files.length) {
      return;
    }
    // 传之前先逐个把关，有一个不合格就整批不传，直接告诉用户是哪个文件。
    for (const file of files) {
      const err = mediaFormatError(file);
      if (err) {
        showEditorToast(err, true);
        return;
      }
    }
    if (editor.dirty) {
      const saved = await saveEditor();
      if (!saved || state.editingId !== id) {
        return;
      }
    }
    showEditorToast("上传中…");
    try {
      let convertedHeic = 0;
      for (const file of files) {
        const dataBase64 = await readFileAsDataUrl(file);
        const res = await apiPost("/api/upload-image", { id, filename: file.name, dataBase64 });
        if (res?.convertedFromHeic) {
          convertedHeic += 1;
        }
      }
      state.umbrellas = await loadUmbrellaData();
      render();
      openEditor(id, { skipDirtyCheck: true });
      showEditorToast(convertedHeic ? `已上传 ✓（${convertedHeic} 张 HEIC 已自动转 jpg）` : "已上传 ✓");
    } catch (error) {
      showEditorToast(`上传失败：${error.message}`, true);
    }
  }

  async function deleteMediaFile(file) {
    const id = state.editingId;
    if (!id || !file) {
      return;
    }
    if (!window.confirm(`确定永久删除「${file}」？原图与缩略图将一并从硬盘删除。`)) {
      return;
    }
    if (editor.dirty) {
      const saved = await saveEditor();
      if (!saved || state.editingId !== id) {
        return;
      }
    }
    try {
      await apiPost("/api/delete-image", { id, file });
      state.umbrellas = await loadUmbrellaData();
      render();
      openEditor(id, { skipDirtyCheck: true });
      showEditorToast("已永久删除图片 ✓");
    } catch (error) {
      showEditorToast(`删除失败：${error.message}`, true);
    }
  }

  function listCategories() {
    const set = new Set(["unknown"]);
    (state.umbrellas || []).forEach((item) => set.add(categoryFolderOf(item)));
    return [...set].sort();
  }

  // Type selects exclude the "submission" folder — contributed umbrellas don't
  // take part in the type classification (item 6).
  function listTypeCategories() {
    return listCategories().filter((c) => !c.startsWith("submission"));
  }

  function populateCategorySelects() {
    const options =
      listTypeCategories()
        .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
        .join("") + `<option value="__new__">＋ 新建分类…</option>`;
    if (editor.category) {
      editor.category.innerHTML = options;
    }
    if (editor.createType) {
      const prev = editor.createType.value;
      editor.createType.innerHTML = options;
      if (prev && [...editor.createType.options].some((o) => o.value === prev)) {
        editor.createType.value = prev;
      }
    }
  }

  async function onCategoryChange(event) {
    const id = state.editingId;
    if (!id) {
      return;
    }
    let category = event.target.value;
    if (category === "__new__") {
      category = promptNewCategory();
      if (!category) {
        editor.category.value = categoryFolderOf(getRawById(id));
        return;
      }
    }
    if (editor.dirty) {
      const saved = await saveEditor();
      if (!saved || state.editingId !== id) {
        editor.category.value = categoryFolderOf(getRawById(id));
        return;
      }
    }
    try {
      await apiPost("/api/move-record", { id, category });
      state.umbrellas = await loadUmbrellaData();
      render();
      openEditor(id, { skipDirtyCheck: true });
      showEditorToast("已移动分类 ✓");
    } catch (error) {
      showEditorToast(`移动失败：${error.message}`, true);
      editor.category.value = categoryFolderOf(getRawById(id));
    }
  }

  function syncFlagCheckbox(active) {
    if (editor.flagToggle) {
      editor.flagToggle.checked = Boolean(active);
    }
    // 备注 only shows once a point is flagged 待改 (item 13).
    if (editor.remarksRow) {
      editor.remarksRow.hidden = !Boolean(active);
    }
  }

  // The "待改" checkbox saves immediately and recolours the map without a full
  // reload. Checked recolours the pin (用户 #4): 自拍伞 → BLACK, 投稿伞 → WHITE;
  // unchecked = no flag.
  async function onFlagToggle() {
    const id = state.editingId;
    if (!id) {
      return;
    }
    const item = state.umbrellas.find((entry) => entry.id === id);
    const color = editor.flagToggle?.checked ? (isContributedItem(item) ? "white" : "black") : "";
    if (editor.remarksRow) {
      editor.remarksRow.hidden = !editor.flagToggle?.checked;
    }
    try {
      await apiPost("/api/save-record", { id, editFlag: color });
      const raw = getRawById(id);
      if (raw) {
        raw.editFlag = color;
      }
      if (item) {
        item.editFlag = color;
      }
      renderMapMarkers(filteredUmbrellas());
      onRecordFlagChanged(id, Boolean(color));
      if (document.body.classList.contains("view-archive")) {
        renderArchive?.();
      } else {
        state.archiveDirty = true;
      }
      showEditorToast(color ? "已标记待改 ✓" : "已清除标记");
    } catch (error) {
      showEditorToast(`标记失败：${error.message}`, true);
    }
  }

  async function deleteCurrentRecord() {
    if (editor.groupEditorId) {
      return dissolveCurrentMarkerGroup();
    }
    const id = state.editingId;
    if (!id) {
      return;
    }
    if (!window.confirm(`确定删除整条标点「${id}」？\n（可在左下角「修改记录」里点「撤回」把它恢复回来。）`)) {
      return;
    }
    try {
      const label = historyLabelFor(id, getRawById(id));
      const result = await apiPost("/api/delete-record", { id });
      // 用户「修改记录」: log the deletion (撤回 = restore from trash via trashKey).
      recordEditHistory(id, "delete", { record: result.record, trashKey: result.trashKey, label });
      closeEditor({ force: true });
      state.umbrellas = await loadUmbrellaData();
      pruneEmptyMarkerGroupSettings();
      render();
      showEditorToast("已删除标点 ✓（可在「修改记录」撤回）");
    } catch (error) {
      showEditorToast(`删除失败：${error.message}`, true);
    }
  }

  // 隐藏当前标点：后端把整条记录搬进 filebox/hidden，rebuild 后它从地图/档案/统计/
  // 列表全部消失，但数据保留，可在「已隐藏」面板恢复。
  async function hideCurrentRecord() {
    const id = state.editingId;
    if (!id) {
      return;
    }
    if (!window.confirm(`确定隐藏标点「${id}」？\n\n隐藏后会从地图、档案图片卡、统计表、展开列表、about 数据里全部移除，但数据完整保留，可在工具栏「已隐藏」面板里随时恢复。`)) {
      return;
    }
    const raw = getRawById(id);
    const label = historyLabelFor(id, raw);
    const relDir = raw && formatCategoryType(raw) ? `${formatCategoryType(raw)}/${id}` : "";
    try {
      await apiPost("/api/hide-record", { id });
      recordEditHistory(id, "hide", { label, relDir });
      closeEditor({ force: true });
      state.umbrellas = await loadUmbrellaData();
      render();
      showEditorToast("已隐藏标点 ✓（可在「已隐藏」面板恢复）");
    } catch (error) {
      showEditorToast(`隐藏失败：${error.message}`, true);
    }
  }

  return {
    ensureRecordFolderForSource,
    fetchWeatherForMedia,
    onUploadImages,
    deleteMediaFile,
    listCategories,
    listTypeCategories,
    populateCategorySelects,
    onCategoryChange,
    syncFlagCheckbox,
    onFlagToggle,
    deleteCurrentRecord,
    hideCurrentRecord,
  };
}
