import { draftCloseAction } from "../../scripts/editor-feedback.mjs";

// ---- 视觉设定: 图标线宽 + 详情页正文字号/行距 (data/theme.json) --------------
// 本机专用。三个滑块，拖动即实时预览（改 :root 变量），保存后写回 data/theme.json，
// 线上/别人打开也吃这套值。范围钳制在 THEME_RANGES 内。

// 面板分组：图标线宽 + 详情页 4 类正文（每类 字号/行距/字重）。字重=CSS font-weight。
const THEME_GROUPS = [
  {
    id: "icon",
    tab: "icon",
    title: "图标线宽",
    fields: [
      { key: "iconStroke", label: "线宽", unit: "" },
    ],
  },
  {
    id: "overlay",
    tab: "type",
    title: "信息卡",
    fields: [
      { key: "overlaySize", label: "字号", unit: "px" },
      { key: "overlayLine", label: "行距", unit: "" },
      { key: "overlayWeight", label: "字重", unit: "" },
      { key: "overlayGap", label: "段距", unit: "px" },
    ],
  },
  {
    id: "para",
    tab: "type",
    title: "段落",
    fields: [
      { key: "paraSize", label: "字号", unit: "px" },
      { key: "paraLine", label: "行距", unit: "" },
      { key: "paraWeight", label: "字重", unit: "" },
      { key: "paraGap", label: "段距", unit: "px" },
    ],
  },
  {
    id: "dialogue",
    tab: "type",
    title: "对话",
    fields: [
      { key: "dialogueSize", label: "字号", unit: "px" },
      { key: "dialogueLine", label: "行距", unit: "" },
      { key: "dialogueWeight", label: "字重", unit: "" },
      { key: "dialogueGap", label: "段距", unit: "px" },
    ],
  },
  {
    id: "gesture",
    tab: "gesture",
    // 任务6：手机端详情抽屉手势手感（这里在桌面调，保存进 theme.json，手机打开线上就吃这套）。
    title: "手机详情抽屉手势",
    fields: [
      { key: "sheetFollow", label: "跟手系数", unit: "" },
      { key: "sheetSnapRatio", label: "换档阈值", unit: "" },
      { key: "sheetExitRatio", label: "退出屏高比", unit: "" },
      { key: "sheetSnapMs", label: "吸附时长", unit: "ms" },
      { key: "sheetExitMs", label: "滑出时长", unit: "ms" },
      { key: "sheetInertia", label: "惯性(0=关)", unit: "ms" },
      { key: "sheetExitFade", label: "最低透明度", unit: "" },
    ],
  },
];

export function createThemeEditorController({
  ctx,
  state,
  els,
  editor,
  THEME_DEFAULTS,
  THEME_RANGES,
  EDITOR_ICON_THEME,
  clampThemeValue,
  sanitizeTheme,
  applyTheme,
  selectUmbrella,
  openFocusMode,
  closeFocusMode,
  closeOtherWorkbenchTools,
  confirmSaveEditorDraftOnClose,
  apiPost,
  showEditorToast,
}) {
  const themeEditor = {
    overlay: null,
    sampleMode: "text",
    sampleIndexByMode: { text: 0, dialogue: 0 },
    openedFocus: false,
  };

  function setupThemeEditor() {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "theme-toggle";
    btn.className = "editor-toggle theme-toggle";
    btn.innerHTML = EDITOR_ICON_THEME;
    btn.title = "视觉设定（图标线宽 / 详情正文字号 · 行距）";
    btn.setAttribute("aria-label", "视觉设定");
    btn.addEventListener("click", openThemeEditor);
    (editor.toolbar || document.body).appendChild(btn);
  }

  function themeSampleList(mode = "text", visible = state.umbrellas.filter((u) => !u.hidden)) {
    const blockType = mode === "dialogue" ? "dialogue" : "text";
    const matched = visible.filter((u) => Array.isArray(u.blocks) && u.blocks.some((b) => b.type === blockType));
    return matched.length ? matched : visible;
  }

  function wrapSampleIndex(index, length) {
    return length ? ((index % length) + length) % length : 0;
  }

  function showThemeSample(mode = themeEditor.sampleMode, index = themeEditor.sampleIndexByMode[mode] || 0) {
    const visible = state.umbrellas.filter((u) => !u.hidden);
    const list = themeSampleList(mode, visible);
    if (!list.length) return;
    const safeIndex = wrapSampleIndex(index, list.length);
    themeEditor.sampleMode = mode;
    themeEditor.sampleIndexByMode[mode] = safeIndex;
    const sample = list[safeIndex];
    const prevEditMode = state.editMode;
    state.editMode = false;
    try {
      selectUmbrella(sample.id, { focusMap: false });
      openFocusMode();
    } finally {
      state.editMode = prevEditMode;
    }
    syncThemeSampleBar(visible);
  }

  function syncThemeSampleBar(visible = state.umbrellas.filter((u) => !u.hidden)) {
    const overlay = themeEditor.overlay;
    if (!overlay) return;
    const activeMode = themeEditor.sampleMode || "text";
    overlay.querySelectorAll("[data-theme-card-mode]").forEach((card) => {
      card.classList.toggle("is-sample-active", card.dataset.themeCardMode === activeMode);
    });
    ["text", "dialogue"].forEach((mode) => {
      const list = themeSampleList(mode, visible);
      const idx = wrapSampleIndex(themeEditor.sampleIndexByMode[mode] || 0, list.length);
      const counter = overlay.querySelector(`[data-theme-sample-counter="${mode}"]`);
      if (counter) {
        counter.textContent = list.length ? `${idx + 1} / ${list.length}` : "0 / 0";
      }
    });
  }

  function openThemeEditor() {
    closeOtherWorkbenchTools("theme");
    if (!themeEditor.overlay) {
      buildThemeEditor();
    }
    fillThemeEditor();
    document.body.classList.add("is-theme-editor-open");
    themeEditor.openedFocus = !els.mapView?.classList.contains("is-focus-mode");
    showThemeSample();
    themeEditor.overlay.hidden = false;
  }

  function dismissThemeEditor() {
    if (!themeEditor.overlay) return;
    applyTheme(ctx.THEME);
    themeEditor.overlay.hidden = true;
    document.body.classList.remove("is-theme-editor-open");
    if (themeEditor.openedFocus && els.mapView?.classList.contains("is-focus-mode")) {
      closeFocusMode();
    }
    themeEditor.openedFocus = false;
  }

  function closeThemeEditor() {
    if (!themeEditor.overlay) return;
    const changed = JSON.stringify(sanitizeTheme(readThemeEditor())) !== JSON.stringify(sanitizeTheme(ctx.THEME));
    const action = draftCloseAction(changed, confirmSaveEditorDraftOnClose("视觉设定", changed));
    if (action === "save") {
      saveThemeEditor();
      return;
    }
    dismissThemeEditor();
  }

  function buildThemeEditor() {
    const overlay = document.createElement("div");
    overlay.className = "texts-editor-overlay theme-editor-overlay is-right-docked";
    overlay.hidden = true;

    const renderGroupCard = (g) => {
      const sampleMode = g.id === "para" ? "text" : g.id === "dialogue" ? "dialogue" : "";
      const switcherHtml = sampleMode
        ? `<div class="theme-card-switcher" data-theme-card-switcher="${sampleMode}">
          <button type="button" class="theme-sample-step" data-theme-sample-mode="${sampleMode}" data-theme-sample-step="-1" aria-label="上一条" title="上一条"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
          <span class="theme-sample-counter" data-theme-sample-counter="${sampleMode}">1 / 1</span>
          <button type="button" class="theme-sample-step" data-theme-sample-mode="${sampleMode}" data-theme-sample-step="1" aria-label="下一条" title="下一条"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
        </div>`
        : "";
      const rows = g.fields.map((f) => {
        const r = THEME_RANGES[f.key];
        const unitHtml = `<span class="theme-row-unit">${f.unit || ""}</span>`;
        return `
        <div class="theme-row" data-theme-row="${f.key}">
          <span class="theme-row-name">${f.label}</span>
          <input type="range" data-theme-field="${f.key}" min="${r.min}" max="${r.max}" step="${r.step}" aria-label="${f.label}" />
          <div class="theme-row-num-wrap">
            <input type="number" class="theme-row-num" data-theme-num="${f.key}" min="${r.min}" max="${r.max}" step="${r.step}" aria-label="${f.label}数值" />${unitHtml}
          </div>
          <button type="button" class="theme-row-reset" data-theme-reset="${f.key}" title="恢复默认（${THEME_DEFAULTS[f.key]}${f.unit}）" aria-label="恢复默认"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg></button>
        </div>`;
      }).join("");
      return `<div class="theme-group${sampleMode ? " has-sample-mode" : ""}" data-theme-group="${g.id}"${sampleMode ? ` data-theme-card-mode="${sampleMode}"` : ""}>
        <div class="theme-group-head">
          <div class="theme-group-head-left">
            <span class="theme-group-label">${g.title}</span>
            ${switcherHtml}
          </div>
          <button type="button" class="theme-group-reset" data-group-reset="${g.id}" title="重置本组为默认值">重置本组</button>
        </div>
        <div class="theme-group-rows">${rows}</div>
      </div>`;
    };

    const typeGroupsHtml = THEME_GROUPS.filter((g) => g.tab === "type").map(renderGroupCard).join("");
    const iconGroupsHtml = THEME_GROUPS.filter((g) => g.tab === "icon").map(renderGroupCard).join("");
    const colorPaneHtml = `
    <div class="theme-group" data-theme-group="bgColor">
      <div class="theme-group-head">
        <span class="theme-group-label">主背景颜色</span>
      </div>
      <div class="theme-group-rows">
        <div class="theme-color-item">
          <span class="theme-row-name">浅色模式</span>
          <div class="theme-color-controls">
            <input type="text" class="theme-color-hex" data-theme-hex="lightBg" value="${ctx.THEME.lightBg}" maxlength="7" placeholder="#e6e7dd" />
            <input type="color" class="theme-color-picker" data-theme-field="lightBg" value="${ctx.THEME.lightBg}" aria-label="浅色模式背景色" />
          </div>
        </div>
        <div class="theme-color-item">
          <span class="theme-row-name">深色模式</span>
          <div class="theme-color-controls">
            <input type="text" class="theme-color-hex" data-theme-hex="darkBg" value="${ctx.THEME.darkBg}" maxlength="7" placeholder="#141515" />
            <input type="color" class="theme-color-picker" data-theme-field="darkBg" value="${ctx.THEME.darkBg}" aria-label="深色模式背景色" />
          </div>
        </div>
      </div>
    </div>`;

    const iconPreviewHtml = `
    <div class="theme-live-preview theme-live-icons">
      <div class="theme-live-preview-bar"><span>图标线宽实时预览</span></div>
      <div class="theme-sample-icon-row">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/></svg>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
      </div>
    </div>`;

    overlay.innerHTML = `
    <div class="texts-editor theme-editor" role="dialog" aria-label="视觉设定">
      <header class="texts-editor-head">
        <strong>视觉设定</strong>
        <div style="display:flex;align-items:center;gap:6px">
          <button type="button" class="texts-editor-save theme-editor-save" aria-label="保存" title="保存"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-save preview-icon" aria-hidden="true"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/></svg></button>
          <button type="button" class="texts-editor-reset theme-editor-reset" aria-label="全部恢复默认" title="全部恢复默认"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-undo preview-icon" aria-hidden="true"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg></button>
          <button type="button" class="texts-editor-close" aria-label="关闭" title="关闭"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x preview-icon" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
        </div>
      </header>
      <div class="theme-tabs-bar" role="tablist">
        <button type="button" class="theme-tab is-active" data-theme-tab="type" role="tab" aria-selected="true">排版</button>
        <button type="button" class="theme-tab" data-theme-tab="icon" role="tab" aria-selected="false">图标</button>
        <button type="button" class="theme-tab" data-theme-tab="color" role="tab" aria-selected="false">颜色</button>
      </div>
      <div class="texts-editor-body theme-editor-body">
        <div class="theme-tab-pane is-active" data-theme-pane="type">${typeGroupsHtml}</div>
        <div class="theme-tab-pane" data-theme-pane="icon" hidden>${iconPreviewHtml}${iconGroupsHtml}</div>
        <div class="theme-tab-pane" data-theme-pane="color" hidden>${colorPaneHtml}</div>
      </div>
    </div>`;

    document.body.appendChild(overlay);
    themeEditor.overlay = overlay;

    // 3 分段标签切换
    overlay.querySelectorAll("[data-theme-tab]").forEach((tabBtn) => {
      tabBtn.addEventListener("click", () => {
        const target = tabBtn.dataset.themeTab;
        overlay.querySelectorAll("[data-theme-tab]").forEach((b) => {
          const active = b.dataset.themeTab === target;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-selected", active ? "true" : "false");
        });
        overlay.querySelectorAll("[data-theme-pane]").forEach((pane) => {
          const active = pane.dataset.themePane === target;
          pane.hidden = !active;
          pane.classList.toggle("is-active", active);
        });
      });
    });

    // 点击「段落」或「对话」卡片切换对应样本；点击卡片内 ‹ / › 左右切换标点
    overlay.querySelectorAll("[data-theme-card-mode]").forEach((card) => {
      card.addEventListener("click", (event) => {
        if (event.target.closest("[data-theme-sample-step], [data-group-reset], [data-theme-reset]")) return;
        const mode = card.dataset.themeCardMode;
        if (themeEditor.sampleMode !== mode) {
          showThemeSample(mode);
        }
      });
    });
    overlay.querySelectorAll("[data-theme-sample-step]").forEach((btn) => {
      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        const mode = btn.dataset.themeSampleMode || themeEditor.sampleMode;
        const delta = Number(btn.dataset.themeSampleStep) || 0;
        showThemeSample(mode, (themeEditor.sampleIndexByMode[mode] || 0) + delta);
      });
    });

    // 拖动滑块 / 选择颜色：实时预览 + 同步数字框与 hex 输入框
    overlay.querySelectorAll("[data-theme-field]").forEach((input) => {
      input.addEventListener("input", () => {
        const key = input.dataset.themeField;
        const num = overlay.querySelector(`[data-theme-num="${key}"]`);
        if (num) num.value = input.value;
        const hex = overlay.querySelector(`[data-theme-hex="${key}"]`);
        if (hex) hex.value = input.value;
        applyTheme(readThemeEditor());
        updateThemeOutputs();
      });
    });

    // 直接输入 hex 颜色值：同步取色器 + 实时预览
    overlay.querySelectorAll("[data-theme-hex]").forEach((hexInput) => {
      hexInput.addEventListener("input", () => {
        const key = hexInput.dataset.themeHex;
        const val = hexInput.value.trim();
        if (/^#[0-9a-fA-F]{6}$/.test(val)) {
          const picker = overlay.querySelector(`[data-theme-field="${key}"]`);
          if (picker) picker.value = val.toLowerCase();
          applyTheme(readThemeEditor());
        }
      });
    });

    // 直接编辑数字框：同步滑块 + 实时预览
    overlay.querySelectorAll("[data-theme-num]").forEach((num) => {
      num.addEventListener("input", () => {
        const key = num.dataset.themeNum;
        const range = overlay.querySelector(`[data-theme-field="${key}"]`);
        if (range && num.value !== "") {
          range.value = String(clampThemeValue(key, num.value));
          applyTheme(readThemeEditor());
          updateThemeOutputs();
        }
      });
      num.addEventListener("blur", () => {
        const key = num.dataset.themeNum;
        const clamped = clampThemeValue(key, num.value);
        num.value = String(clamped);
        const range = overlay.querySelector(`[data-theme-field="${key}"]`);
        if (range) range.value = String(clamped);
        applyTheme(readThemeEditor());
        updateThemeOutputs();
      });
    });

    // 单项「恢复默认」小按钮
    overlay.querySelectorAll("[data-theme-reset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.themeReset;
        const val = String(THEME_DEFAULTS[key]);
        const input = overlay.querySelector(`[data-theme-field="${key}"]`);
        const num = overlay.querySelector(`[data-theme-num="${key}"]`);
        if (input) input.value = val;
        if (num) num.value = val;
        applyTheme(readThemeEditor());
        updateThemeOutputs();
      });
    });

    // 按组重置
    overlay.querySelectorAll("[data-group-reset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const group = THEME_GROUPS.find((g) => g.id === btn.dataset.groupReset);
        if (!group) return;
        group.fields.forEach((f) => {
          const val = String(THEME_DEFAULTS[f.key]);
          const input = overlay.querySelector(`[data-theme-field="${f.key}"]`);
          const num = overlay.querySelector(`[data-theme-num="${f.key}"]`);
          if (input) input.value = val;
          if (num) num.value = val;
        });
        applyTheme(readThemeEditor());
        updateThemeOutputs();
      });
    });

    overlay.querySelector(".theme-editor-save").addEventListener("click", saveThemeEditor);
    overlay.querySelector(".theme-editor-reset").addEventListener("click", () => {
      setThemeEditorValues(THEME_DEFAULTS);
      applyTheme(THEME_DEFAULTS);
    });
    overlay.querySelector(".texts-editor-close").addEventListener("click", closeThemeEditor);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) {
        closeThemeEditor();
      }
    });
  }

  function setThemeEditorValues(theme) {
    const t = sanitizeTheme(theme);
    themeEditor.overlay.querySelectorAll("[data-theme-field]").forEach((input) => {
      const key = input.dataset.themeField;
      input.value = String(t[key]);
      const num = themeEditor.overlay.querySelector(`[data-theme-num="${key}"]`);
      if (num) num.value = String(t[key]);
      const hex = themeEditor.overlay.querySelector(`[data-theme-hex="${key}"]`);
      if (hex) hex.value = String(t[key]);
    });
    updateThemeOutputs();
  }

  function fillThemeEditor() {
    setThemeEditorValues(ctx.THEME);
  }

  function readThemeEditor() {
    // 保留未在面板里渲染的已有字段（如 idWeight / sheet*），避免开合即误报未保存或重置字重。
    const out = { ...sanitizeTheme(ctx.THEME) };
    themeEditor.overlay.querySelectorAll("[data-theme-field]").forEach((input) => {
      out[input.dataset.themeField] = clampThemeValue(input.dataset.themeField, input.value);
    });
    return out;
  }

  function updateThemeOutputs() {
    THEME_GROUPS.forEach((g) => {
      let groupModified = false;
      g.fields.forEach((f) => {
        const input = themeEditor.overlay.querySelector(`[data-theme-field="${f.key}"]`);
        const resetBtn = themeEditor.overlay.querySelector(`[data-theme-reset="${f.key}"]`);
        if (!input) return;
        const modified = Number(input.value) !== Number(THEME_DEFAULTS[f.key]);
        if (modified) groupModified = true;
        if (resetBtn) resetBtn.classList.toggle("is-modified", modified);
      });
      const groupReset = themeEditor.overlay.querySelector(`[data-group-reset="${g.id}"]`);
      if (groupReset) groupReset.classList.toggle("is-modified", groupModified);
    });
  }

  async function saveThemeEditor() {
    const payload = readThemeEditor();
    showEditorToast("保存中…");
    try {
      await apiPost("/api/save-theme", payload);
      ctx.THEME = sanitizeTheme(payload);
      applyTheme(ctx.THEME);
      setThemeEditorValues(ctx.THEME);
      closeThemeEditor();
      showEditorToast("视觉设定已保存 ✓");
    } catch (error) {
      showEditorToast(`保存失败：${error.message}`, true);
    }
  }

  return {
    setup: setupThemeEditor,
    open: openThemeEditor,
    close: closeThemeEditor,
    dismiss: dismissThemeEditor,
    isOpen() {
      return Boolean(themeEditor.overlay && !themeEditor.overlay.hidden);
    },
  };
}
