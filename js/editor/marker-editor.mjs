import { showLeftPanelOverlay } from "../editor-panel-utils.js?v=510";
import { draftCloseAction } from "../../scripts/editor-feedback.mjs";
import { sanitizeMarkerGroupStyle } from "../marker-groups.mjs";
import { escapeHtml } from "../record-format.mjs";

const MARKER_EDITOR_CAT_LABELS = ["own", "o-t", "con", "c-t", "c-b"];

function colorInputValue(value) {
  const raw = String(value || "").trim();
  if (/^#[0-9a-f]{6}$/i.test(raw)) {
    return raw;
  }
  const rgb = raw.match(/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i);
  if (rgb) {
    return `#${rgb.slice(1, 4).map((n) => Math.min(Math.max(Number(n), 0), 255).toString(16).padStart(2, "0")).join("")}`;
  }
  return "#000000";
}

function setMarkerObjectPath(root, path, value) {
  const keys = String(path || "").split(".").filter(Boolean);
  if (!keys.length) {
    return;
  }
  let target = root;
  for (const key of keys.slice(0, -1)) {
    if (!target[key] || typeof target[key] !== "object") {
      target[key] = {};
    }
    target = target[key];
  }
  target[keys[keys.length - 1]] = value;
}

export function createMarkerEditorController({
  ctx,
  editor,
  markerIconCache,
  MARKER_CATEGORIES,
  MARKER_COLORS,
  MARKER_STATE_KEYS,
  MARKER_STATE_SHORT_LABELS,
  EDITOR_ICON_MARKER,
  sanitizeMarkerSettings,
  markerLabel,
  markerSvgMarkup,
  updateMarkerIcons,
  renderMapMarkers,
  filteredUmbrellas,
  syncMarkerFilter,
  closeOtherWorkbenchTools,
  confirmSaveEditorDraftOnClose,
  apiPost,
  showEditorToast,
}) {
  const markerEditor = { overlay: null, draft: null, original: null };

  function setupMarkerEditor() {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "marker-settings-toggle";
    btn.className = "editor-toggle marker-settings-toggle";
    btn.innerHTML = EDITOR_ICON_MARKER;
    btn.title = "标点设定";
    btn.setAttribute("aria-label", "标点设定");
    btn.addEventListener("click", openMarkerEditor);
    (editor.toolbar || document.body).appendChild(btn);
  }

  function openMarkerEditor() {
    closeOtherWorkbenchTools("marker");
    if (!markerEditor.overlay) {
      buildMarkerEditor();
    }
    markerEditor.original = sanitizeMarkerSettings(ctx.MARKER_SETTINGS);
    markerEditor.draft = sanitizeMarkerSettings(markerEditor.original);
    renderMarkerEditorBody();
    showLeftPanelOverlay(markerEditor.overlay);
  }

  function discardAndHideMarkerEditor() {
    if (!markerEditor.overlay) return;
    markerEditor.draft = sanitizeMarkerSettings(markerEditor.original || ctx.MARKER_SETTINGS);
    applyMarkerDraft();
    markerEditor.overlay.hidden = true;
  }

  function closeMarkerEditor() {
    if (markerEditor.overlay) {
      const changed = JSON.stringify(sanitizeMarkerSettings(markerDraft())) !== JSON.stringify(markerEditor.original || ctx.MARKER_SETTINGS);
      const action = draftCloseAction(changed, confirmSaveEditorDraftOnClose("标点设定", changed));
      if (action === "save") {
        saveMarkerEditor();
        return;
      }
      discardAndHideMarkerEditor();
    }
  }

  function buildMarkerEditor() {
    const overlay = document.createElement("div");
    overlay.className = "texts-editor-overlay marker-editor-overlay";
    overlay.hidden = true;
    overlay.innerHTML = `
    <header class="marker-panel-head">
      <strong>标点设定</strong>
      <div class="marker-panel-actions">
        <button type="button" class="marker-editor-save" aria-label="保存" title="保存"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/></svg></button>
        <button type="button" class="marker-panel-close" aria-label="关闭" title="关闭"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
      </div>
    </header>
    <section class="marker-preview-window" role="dialog" aria-label="标点样式实时预览">
      <div class="marker-preview-table-wrap" data-marker-preview></div>
    </section>
    <div class="texts-editor marker-editor" role="dialog" aria-label="标点设定">
      <div class="texts-editor-body marker-editor-body"></div>
    </div>`;
    document.body.appendChild(overlay);
    markerEditor.overlay = overlay;
    markerEditor.previewWindow = overlay.querySelector(".marker-preview-window");
    overlay.querySelector(".marker-panel-close").addEventListener("click", closeMarkerEditor);
    overlay.querySelector(".marker-editor-save").addEventListener("click", saveMarkerEditor);
    overlay.addEventListener("input", handleMarkerEditorInput);
    overlay.addEventListener("change", handleMarkerEditorChange);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) closeMarkerEditor();
    });
  }

  function markerDraft() {
    if (!markerEditor.draft) {
      markerEditor.draft = sanitizeMarkerSettings(ctx.MARKER_SETTINGS);
    }
    return markerEditor.draft;
  }

  function markerEditorCategoryLabel(cat) {
    const idx = MARKER_CATEGORIES.indexOf(cat);
    return MARKER_EDITOR_CAT_LABELS[idx] || markerLabel(cat);
  }

  function renderMarkerEditorBody() {
    const draft = markerDraft();
    const body = markerEditor.overlay.querySelector(".marker-editor-body");
    const activeTab = markerEditor.activeTab === "state" ? "state" : "type";
    const activeType = markerEditor.activeType || MARKER_CATEGORIES[0];

    body.innerHTML = `
    <div class="marker-tabs marker-tabs-2" role="tablist" aria-label="标点设定分类">
      <button type="button" class="marker-tab${activeTab === "type" ? " is-active" : ""}" data-marker-tab="type" role="tab" aria-selected="${activeTab === "type"}">普通</button>
      <button type="button" class="marker-tab${activeTab === "state" ? " is-active" : ""}" data-marker-tab="state" role="tab" aria-selected="${activeTab === "state"}">聚焦</button>
    </div>

    <div class="marker-tab-panel"${activeTab === "type" ? "" : " hidden"}>
      <div class="marker-stroke-card">
        <div class="marker-editor-grid">
          <label class="marker-range-row"><span>整体线宽</span><input type="range" min="0.5" max="8" step="0.1" value="${draft.strokeWidth}" data-marker-field="strokeWidth" /><output>${draft.strokeWidth}</output></label>
        </div>
      </div>
      <p class="marker-type-hint">点击上方预览表标题切换需要修改的标点样式</p>
      <div class="marker-category-stack">
        ${MARKER_CATEGORIES.map((cat) => `<div class="marker-subpanel"${activeType === cat ? "" : " hidden"}>${markerCategoryEditor(cat, draft)}</div>`).join("")}
        <div class="marker-subpanel"${activeType === "group" ? "" : " hidden"}>${markerGroupStyleEditor(draft, "markerGroupStyle", "group", "手动集合共用样式")}</div>
        <div class="marker-subpanel"${activeType === "auto" ? "" : " hidden"}>${markerGroupStyleEditor(draft, "autoClusterStyle", "auto", "自动聚合标点样式")}</div>
      </div>
    </div>

    <div class="marker-tab-panel"${activeTab === "state" ? "" : " hidden"}>
      <div class="marker-state-stack">
        ${MARKER_STATE_KEYS.map((stateKey) => `<div class="marker-subpanel">${markerStateEditor(stateKey, draft)}</div>`).join("")}
      </div>
    </div>`;

    body.querySelectorAll("details.marker-category-editor, details.marker-state-editor").forEach((el) => {
      el.open = true;
    });

    body.querySelectorAll("[data-marker-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        markerEditor.activeTab = btn.dataset.markerTab;
        renderMarkerEditorBody();
      });
    });
    body.querySelectorAll("[data-marker-type-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        markerEditor.activeType = btn.dataset.markerTypeTab;
        renderMarkerEditorBody();
      });
    });
    body.querySelectorAll("[data-marker-state-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        markerEditor.activeState = btn.dataset.markerStateTab;
        renderMarkerEditorBody();
      });
    });
    updateMarkerPreview();
  }

  function markerGroupStyleEditor(draft, targetKey = "markerGroupStyle", title = "group", subtitle = "所有集合共用样式") {
    const styleObj = draft[targetKey] || {};
    const bodyColor =
      styleObj.regionColors?.region1 ||
      styleObj.lineColors?.line2 ||
      draft.categories.own.regionColors?.region1 ||
      MARKER_COLORS.own;
    return `<details class="marker-category-editor marker-group-category-editor">
    <summary><strong>${escapeHtml(title)}</strong><span>${escapeHtml(subtitle)}</span></summary>
    <div class="marker-color-grid">
      ${markerGroupPartColorControl(draft, targetKey, "lineColors", "line1", "外部线段")}
      <label class="marker-color-row">
        <span>主体颜色</span>
        <input type="color" value="${colorInputValue(bodyColor)}" data-marker-group-target="${targetKey}" data-marker-group-color="body" data-marker-group-color-key="body" />
        <input type="text" value="${escapeHtml(bodyColor)}" data-marker-group-target="${targetKey}" data-marker-group-color-text="body" data-marker-group-color-key="body" />
      </label>
    </div>
  </details>`;
  }

  function markerGroupPartColorControl(draft, targetKey, group, key, label) {
    const fallback = group === "lineColors"
      ? draft.categories.own.lineColors?.[key] || MARKER_COLORS.own
      : draft.categories.own.regionColors?.[key] || MARKER_COLORS.own;
    const value = draft[targetKey]?.[group]?.[key] || fallback;
    return `<label class="marker-color-row">
    <span>${label}</span>
    <input type="color" value="${colorInputValue(value)}" data-marker-group-target="${targetKey}" data-marker-group-color="${group}" data-marker-group-color-key="${key}" />
    <input type="text" value="${escapeHtml(value)}" data-marker-group-target="${targetKey}" data-marker-group-color-text="${group}" data-marker-group-color-key="${key}" />
  </label>`;
  }

  function renderMarkerPreviewItems() {
    const rows = [
      { key: "normal", label: "普通" },
      ...MARKER_STATE_KEYS.map((key) => ({ key, label: MARKER_STATE_SHORT_LABELS[key] })),
    ];
    const activeType = markerEditor.activeType || MARKER_CATEGORIES[0];
    const isDark = Boolean(markerEditor.previewDark);
    const toggleBtn = `<button type="button" class="marker-preview-bg-toggle${isDark ? " is-dark" : ""}" data-marker-preview-bg-toggle aria-label="切换预览背景黑白" title="${isDark ? "切换为白色背景" : "切换为黑色背景"}"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 18a6 6 0 0 0 0-12v12z" fill="currentColor"/></svg></button>`;
    return `<table class="marker-preview-table${isDark ? " is-dark-bg" : ""}">
    <thead><tr>
      <th scope="col">${toggleBtn}</th>
      ${MARKER_CATEGORIES.map((cat) => `<th scope="col" class="marker-preview-col-th${activeType === cat ? " is-selected" : ""}"><button type="button" class="marker-preview-col-btn${activeType === cat ? " is-selected" : ""}" data-marker-preview-type="${cat}">${escapeHtml(markerEditorCategoryLabel(cat))}</button></th>`).join("")}
      <th scope="col" class="marker-preview-col-th${activeType === "group" ? " is-selected" : ""}"><button type="button" class="marker-preview-col-btn${activeType === "group" ? " is-selected" : ""}" data-marker-preview-type="group">group</button></th>
      <th scope="col" class="marker-preview-col-th${activeType === "auto" ? " is-selected" : ""}"><button type="button" class="marker-preview-col-btn${activeType === "auto" ? " is-selected" : ""}" data-marker-preview-type="auto">auto</button></th>
    </tr></thead>
    <tbody>${rows.map((row) => `<tr>
      <th scope="row">${escapeHtml(row.label)}</th>
      ${MARKER_CATEGORIES.map((cat) => `<td><span class="marker-preview-icon">${markerSvgMarkup(cat, { inline: true, stateKey: row.key })}</span></td>`).join("")}
      ${row.key === "normal"
        ? `<td><span class="marker-preview-icon marker-preview-group-icon">${markerSvgMarkup("own", { inline: true, stateKey: "normal", partColors: markerDraft().markerGroupStyle })}<span class="marker-preview-group-count">2</span></span></td>`
        : `<td class="marker-preview-na">—</td>`}
      ${row.key === "normal"
        ? `<td><span class="marker-preview-icon marker-preview-group-icon">${markerSvgMarkup("own", { inline: true, stateKey: "normal", partColors: markerDraft().autoClusterStyle })}<span class="marker-preview-group-count">2</span></span></td>`
        : `<td class="marker-preview-na">—</td>`}
    </tr>`).join("")}</tbody>
  </table>`;
  }

  function updateMarkerPreview() {
    const preview = markerEditor.previewWindow?.querySelector("[data-marker-preview]");
    if (!preview) return;
    preview.innerHTML = renderMarkerPreviewItems();
    preview.querySelector("[data-marker-preview-bg-toggle]")?.addEventListener("click", () => {
      markerEditor.previewDark = !markerEditor.previewDark;
      updateMarkerPreview();
    });
    preview.querySelectorAll("[data-marker-preview-type]").forEach((btn) => {
      btn.addEventListener("click", () => {
        markerEditor.activeType = btn.dataset.markerPreviewType;
        markerEditor.activeTab = "type";
        renderMarkerEditorBody();
      });
    });
  }

  function markerCategoryEditor(cat, draft) {
    const config = draft.categories[cat];
    const outerLineColor = config.lineColors?.line1 || "#ffffff";
    const bodyColor = config.regionColors?.region1 || config.lineColors?.line2 || MARKER_COLORS[cat];
    return `<details class="marker-category-editor" data-marker-cat-panel="${cat}">
    <summary><strong>${escapeHtml(markerLabel(cat))}</strong></summary>
    <div class="marker-color-grid">
      ${markerColorControl(cat, "lineColors", "line1", "外部线段", outerLineColor)}
      ${markerColorControl(cat, "body", "body", "主体颜色", bodyColor)}
    </div>
  </details>`;
  }

  function markerColorControl(cat, group, key, label, value) {
    const colorValue = colorInputValue(value);
    return `<label class="marker-color-row">
    <span>${label}</span>
    <input type="color" value="${colorValue}" data-marker-color="${cat}" data-marker-color-group="${group}" data-marker-color-key="${key}" />
    <input type="text" value="${escapeHtml(value)}" data-marker-color-text="${cat}" data-marker-color-group="${group}" data-marker-color-key="${key}" />
  </label>`;
  }

  function markerStateEditor(stateKey, draft) {
    const config = draft.states[stateKey];
    return `<fieldset class="marker-state-editor" data-marker-state-panel="${stateKey}">
    <div class="marker-editor-grid">
      ${markerStateRange(stateKey, "scale", "整体缩放", config.scale, 0.6, 2, 0.01, "x")}
      ${markerStateRange(stateKey, "strokeMultiplier", "聚焦线宽", config.strokeMultiplier ?? 1, 0.5, 3, 0.05, "x")}
      ${markerStateRange(stateKey, "centerDot.size", "中心点大小", config.centerDot.size, 0, 12, 0.1, "")}
      ${markerStateColorControl(stateKey, "centerDot.color", "中心点颜色", config.centerDot.color, "#ffffff", false)}
    </div>
  </fieldset>`;
  }

  function markerStateRange(stateKey, path, label, value, min, max, step, suffix) {
    const display = `${Number(value).toFixed(step < 0.05 ? 2 : 1).replace(/\.0$/, "")}${suffix}`;
    return `<label class="marker-range-row"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-marker-state-range="${stateKey}" data-marker-state-path="${path}" data-marker-state-suffix="${suffix}" /><output>${display}</output></label>`;
  }

  function markerStateColorControl(stateKey, path, label, value, fallback = "#000000", allowBlank = true) {
    return `<label class="marker-color-row marker-state-color-row">
    <span>${label}</span>
    <input type="color" value="${colorInputValue(value || fallback)}" data-marker-state-color="${stateKey}" data-marker-state-path="${path}" />
    <input type="text" value="${escapeHtml(value || "")}" placeholder="${allowBlank ? "跟随基础" : ""}" data-marker-state-color-text="${stateKey}" data-marker-state-path="${path}" />
  </label>`;
  }

  function syncMarkerStateColorInputs(input, value) {
    const stateKey = input.dataset.markerStateColor || input.dataset.markerStateColorText;
    const path = input.dataset.markerStatePath;
    const panel = input.closest(".marker-state-editor");
    panel.querySelectorAll("[data-marker-state-color]").forEach((el) => {
      if (el.dataset.markerStateColor === stateKey && el.dataset.markerStatePath === path) {
        el.value = colorInputValue(value || el.value);
      }
    });
    panel.querySelectorAll("[data-marker-state-color-text]").forEach((el) => {
      if (el !== input && el.dataset.markerStateColorText === stateKey && el.dataset.markerStatePath === path) {
        el.value = value.trim();
      }
    });
  }

  function handleMarkerEditorInput(event) {
    const draft = markerDraft();
    const groupColor = event.target.closest?.("[data-marker-group-color], [data-marker-group-color-text]");
    if (groupColor) {
      if (groupColor.matches("[data-marker-group-color-text]")) return;
      const targetKey = groupColor.dataset.markerGroupTarget || "markerGroupStyle";
      const colorGroup = groupColor.dataset.markerGroupColor;
      const key = groupColor.dataset.markerGroupColorKey;
      if (colorGroup === "body") {
        draft[targetKey].lineColors.line2 = groupColor.value;
        draft[targetKey].regionColors.region1 = groupColor.value;
        draft[targetKey].regionColors.region2 = groupColor.value;
      } else {
        draft[targetKey][colorGroup][key] = groupColor.value;
      }
      syncMarkerGroupColorInputs(targetKey, colorGroup, key, groupColor.value);
      applyMarkerDraft();
      return;
    }
    const field = event.target.closest?.("[data-marker-field]");
    if (field) {
      draft[field.dataset.markerField] = Number(field.value);
      field.parentElement.querySelector("output").textContent = field.value;
      applyMarkerDraft();
      return;
    }
    const opacity = event.target.closest?.("[data-marker-opacity]");
    if (opacity) {
      draft.regionOpacity[opacity.dataset.markerOpacity] = Number(opacity.value) / 100;
      opacity.parentElement.querySelector("output").textContent = `${opacity.value}%`;
      applyMarkerDraft();
      return;
    }
    const stateRange = event.target.closest?.("[data-marker-state-range]");
    if (stateRange) {
      const stateKey = stateRange.dataset.markerStateRange;
      setMarkerObjectPath(draft.states[stateKey], stateRange.dataset.markerStatePath, Number(stateRange.value));
      const suffix = stateRange.dataset.markerStateSuffix || "";
      const step = Number(stateRange.step);
      const display = `${Number(stateRange.value).toFixed(step < 0.05 ? 2 : 1).replace(/\.0$/, "")}${suffix}`;
      stateRange.parentElement.querySelector("output").textContent = display;
      applyMarkerDraft();
      return;
    }
    const stateColor = event.target.closest?.("[data-marker-state-color], [data-marker-state-color-text]");
    if (stateColor) {
      const stateKey = stateColor.dataset.markerStateColor || stateColor.dataset.markerStateColorText;
      const value = stateColor.value.trim();
      setMarkerObjectPath(draft.states[stateKey], stateColor.dataset.markerStatePath, value);
      syncMarkerStateColorInputs(stateColor, value);
      applyMarkerDraft();
      return;
    }
    const color = event.target.closest?.("[data-marker-color], [data-marker-color-text]");
    if (color) {
      const cat = color.dataset.markerColor || color.dataset.markerColorText;
      const group = color.dataset.markerColorGroup;
      const key = color.dataset.markerColorKey;
      const value = color.value.trim();
      if (group === "body") {
        draft.categories[cat].lineColors.line2 = value;
        draft.categories[cat].lineColors.line3 = value;
        draft.categories[cat].regionColors.region1 = value;
        draft.categories[cat].regionColors.region2 = value;
        draft.categories[cat].regionColors.region3 = value;
      } else {
        draft.categories[cat][group][key] = value;
      }
      const panel = color.closest(".marker-category-editor");
      panel.querySelectorAll(`[data-marker-color="${cat}"][data-marker-color-group="${group}"][data-marker-color-key="${key}"]`).forEach((input) => {
        input.value = colorInputValue(value);
      });
      panel.querySelectorAll(`[data-marker-color-text="${cat}"][data-marker-color-group="${group}"][data-marker-color-key="${key}"]`).forEach((input) => {
        if (input !== color) input.value = value;
      });
      applyMarkerDraft();
    }
  }

  async function handleMarkerEditorChange(event) {
    const groupColor = event.target.closest?.("[data-marker-group-color-text]");
    if (groupColor) {
      const targetKey = groupColor.dataset.markerGroupTarget || "markerGroupStyle";
      const colorGroup = groupColor.dataset.markerGroupColorText;
      const key = groupColor.dataset.markerGroupColorKey;
      const draft = markerDraft();
      const trimmed = groupColor.value.trim();
      if (colorGroup === "body") {
        draft[targetKey] = sanitizeMarkerGroupStyle({
          ...draft[targetKey],
          lineColors: { ...draft[targetKey].lineColors, line2: trimmed },
          regionColors: { ...draft[targetKey].regionColors, region1: trimmed, region2: trimmed },
        });
        const fallback = draft.categories.own.regionColors?.region1 || MARKER_COLORS.own;
        const value = draft[targetKey].regionColors?.region1 || fallback;
        syncMarkerGroupColorInputs(targetKey, "body", "body", value);
      } else {
        draft[targetKey] = sanitizeMarkerGroupStyle({
          ...draft[targetKey],
          [colorGroup]: { ...draft[targetKey][colorGroup], [key]: trimmed },
        });
        const fallback = colorGroup === "lineColors"
          ? draft.categories.own.lineColors?.[key] || MARKER_COLORS.own
          : draft.categories.own.regionColors?.[key] || MARKER_COLORS.own;
        const value = draft[targetKey][colorGroup][key] || fallback;
        syncMarkerGroupColorInputs(targetKey, colorGroup, key, value);
      }
      applyMarkerDraft();
      return;
    }
    const toggle = event.target.closest?.("[data-marker-state-toggle]");
    if (toggle) {
      const draft = markerDraft();
      setMarkerObjectPath(draft.states[toggle.dataset.markerStateToggle], toggle.dataset.markerStatePath, toggle.checked);
      applyMarkerDraft();
      return;
    }
  }

  function syncMarkerGroupColorInputs(targetKey, group, key, value) {
    markerEditor.overlay.querySelectorAll(`[data-marker-group-target="${targetKey}"][data-marker-group-color="${group}"][data-marker-group-color-key="${key}"]`).forEach((input) => {
      input.value = colorInputValue(value);
    });
    markerEditor.overlay.querySelectorAll(`[data-marker-group-target="${targetKey}"][data-marker-group-color-text="${group}"][data-marker-group-color-key="${key}"]`).forEach((input) => {
      input.value = value;
    });
  }

  function applyMarkerDraft() {
    ctx.MARKER_SETTINGS = sanitizeMarkerSettings(markerDraft());
    markerIconCache.clear();
    updateMarkerIcons({ force: true });
    renderMapMarkers(filteredUmbrellas());
    syncMarkerFilter();
    updateMarkerPreview();
  }

  async function saveMarkerEditor() {
    const payload = sanitizeMarkerSettings(markerDraft());
    showEditorToast("保存中…");
    try {
      await apiPost("/api/save-marker-settings", payload);
      ctx.MARKER_SETTINGS = payload;
      markerEditor.original = sanitizeMarkerSettings(payload);
      markerEditor.draft = sanitizeMarkerSettings(payload);
      applyMarkerDraft();
      closeMarkerEditor();
      showEditorToast("标点设定已保存 ✓");
    } catch (error) {
      showEditorToast(`保存失败：${error.message}`, true);
    }
  }

  return {
    setup: setupMarkerEditor,
    open: openMarkerEditor,
    close: closeMarkerEditor,
    discardAndHide: discardAndHideMarkerEditor,
    isOpen() {
      return Boolean(markerEditor.overlay && !markerEditor.overlay.hidden);
    },
  };
}
