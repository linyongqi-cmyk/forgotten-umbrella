import { createWorkbenchDrawer, showLeftPanelOverlay } from "./js/editor-panel-utils.js?v=510";
import { attachBubbleShape } from "./js/popover-bubble.js?v=517";
import {
  autoSaveStatusMessage,
  draftCloseAction,
  editorEscapeAction,
  submissionReadErrorMessage,
} from "./scripts/editor-feedback.mjs";
import {
  listMarkerGroups,
  markerGroupPositionFor,
  newMarkerGroupSettingsDraft,
  sanitizeMarkerGroupStyle,
  updateMarkerGroupSettings,
} from "./js/marker-groups.mjs";
import {
  EDITOR_ICON_TRANSLATE,
  triggerEditorTranslate,
} from "./js/editor-translate.mjs";

// 本机专用管理后台模块（仅当 IS_LOCAL 为 true 时由 app.js 动态 import 加载）。
// 注意：TEXTS、MARKER_SETTINGS、THEME、SITE_SETTINGS 这 4 个顶层 let 变量严禁在此解构，
// 全部通过 ctx.TEXTS / ctx.MARKER_SETTINGS / ctx.THEME / ctx.SITE_SETTINGS 读写以保持真源同步。
export function initLocalEditor(ctx) {
  const {
    // 共享可变容器与配置常量
    state,
    els,
    IS_LOCAL,
    markerIconCache,
    DEFAULT_MAP_ZOOM,
    UMBRELLA_COUNT_OPTIONS,
    UMBRELLA_COLOR_OPTIONS,
    UMBRELLA_KIND_OPTIONS,
    UMBRELLA_STATUS_OPTIONS,
    COLOR_NEEDS_DETAIL,
    THEME_DEFAULTS,
    THEME_RANGES,
    MARKER_STATE_KEYS,
    MARKER_STATE_SHORT_LABELS,
    MARKER_COLORS,
    MARKER_CATEGORIES,
    STATS_TYPE_ORDER,
    // 公共工具与前台渲染函数
    localize,
    renderAbout,
    sanitizeMarkerSettings,
    clampThemeValue,
    sanitizeTheme,
    applyTheme,
    loadUmbrellaData,
    syncMarkerFilter,
    syncMapLayers,
    persistSiteSettings,
    resetBlurSettings,
    stopBlurPreview,
    syncBlurAdjust,
    resetWelcomeBlurSettings,
    syncWelcomeBlurAdjust,
    filteredUmbrellas,
    render,
    renderMapMarkers,
    startMarkerGroupFocus,
    stopMarkerGroupFocus,
    defaultSiteMarkerGroupSettings,
    siteMarkerGroupSettingsFor,
    siteMarkerGroupName,
    updateSiteMarkerGroupSettings,
    isVideoFile,
    displayUmbrellaId,
    renderFocusHeader,
    renderFocusInfo,
    renderFocusArticle,
    formatDateOnly,
    renderChevronIcon,
    hasCoordinates,
    formatCategoryType,
    formatLocationLevels,
    escapeHtml,
    switchToMapView,
    selectUmbrella,
    openFocusMode,
    currentFocusedItem,
    focusMapShouldLock,
    closeFocusMode,
    animateMarkerToFocus,
    getMapCenterScreenPoint,
    isContributedItem,
    markerLabel,
    updateMarkerIcons,
    setMarkerVisual,
    markerSvgMarkup,
  } = ctx;

  let siteSettingsSaveTimer = null;

/* ----------------------------------------------------------------------------
 * Local-only admin editor
 *
 * Everything below runs only when IS_LOCAL is true (see init). It lets you edit
 * a record's text fields and drag its map marker to adjust coordinates, then
 * saves back to filebox/records via the local /api/save-record endpoint.
 * ------------------------------------------------------------------------- */

// Plain single-line/textarea fields keyed by record field name.
const PLAIN_FIELD_KEYS = ["time", "locationText"];

const editor = {
  root: null,
  fields: {},
  levels: [],
  coordReadout: null,
  draftCoords: null,
  unitsDraft: [],
  groupSettingsDraft: null,
};

// Icon-only logos for the bottom-right toolbar buttons (item 11).
const EDITOR_ICON_EDIT =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-square-pen preview-icon" aria-hidden="true"><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"/></svg>';
const EDITOR_ICON_TEXTS =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6h14M5 10h14M5 14h9M5 18h9"/></svg>';
const EDITOR_ICON_ADD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
// 视觉设定面板按钮图标（Lucide sliders-horizontal）。
const EDITOR_ICON_THEME =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/></svg>';
const EDITOR_ICON_MARKER =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>';
const EDITOR_ICON_WORKBENCH =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="8" height="7" rx="1.5"/><rect x="13" y="4" width="8" height="7" rx="1.5"/><rect x="3" y="13" width="8" height="7" rx="1.5"/><rect x="13" y="13" width="8" height="7" rx="1.5"/></svg>';
// 收件箱（信封）图标 —— 投稿收件箱按钮。
const EDITOR_ICON_INBOX =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>';
// 隐藏标点（Lucide eye-off）图标 —— 编辑面板右上角「隐藏」按钮 + 工具栏「已隐藏」面板按钮。
const EDITOR_ICON_HIDE =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg>';
// 书籍选片（Lucide book-open）图标 —— 本地工作台快捷跳转独立选书工作台。
const EDITOR_ICON_BOOK_STUDIO =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-book-open" aria-hidden="true"><path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/></svg>';

function setupEditor() {
  // The three local-only buttons (edit / 文案 / 新增) live in one fixed toolbar
  // stacked at the bottom-right, just above the globe button (item 11). Icons
  // only — no text. 文案 + 新增 only appear once edit mode is on (CSS).
  const toolbar = document.createElement("div");
  toolbar.className = "editor-toolbar";
  document.body.classList.add("is-local");
  document.body.appendChild(toolbar);
  editor.toolbar = toolbar;

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.id = "editor-toggle";
  toggle.className = "editor-toggle";
  toggle.innerHTML = EDITOR_ICON_EDIT;
  toggle.title = "编辑模式";
  toggle.setAttribute("aria-label", "编辑模式");
  toggle.addEventListener("click", toggleEditMode);
  toolbar.appendChild(toggle);
  editor.toggle = toggle;

  const previewToggle = document.createElement("button");
  previewToggle.type = "button";
  previewToggle.className = "editor-preview-toggle";
  previewToggle.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;
  previewToggle.title = "预览";
  previewToggle.setAttribute("aria-label", "预览");
  previewToggle.addEventListener("click", () => {
    const open = !editor.preview?.classList.contains("is-open");
    if (open) closeOtherWorkbenchTools("preview");
    editor.preview?.classList.toggle("is-open", open);
    document.body.classList.toggle("editor-preview-open", open);
    previewToggle.classList.toggle("is-active", open);
    try { localStorage.setItem("fu-editor-preview-open", open ? "1" : "0"); } catch { /* 隐私模式等场景下忽略本地存储写入失败 */ }
  });
  toolbar.appendChild(previewToggle);
  editor.previewToggle = previewToggle;

  const historyToggle = document.createElement("button");
  historyToggle.type = "button";
  historyToggle.className = "editor-history-toggle";
  historyToggle.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>`;
  historyToggle.title = "修改记录";
  historyToggle.setAttribute("aria-label", "修改记录");
  historyToggle.addEventListener("click", () => {
    state.historyOpen = !state.historyOpen;
    if (state.historyOpen) closeOtherWorkbenchTools("history");
    syncEditHistory();
  });
  toolbar.appendChild(historyToggle);
  editor.historyToggle = historyToggle;

  const workbenchToggle = document.createElement("button");
  workbenchToggle.type = "button";
  workbenchToggle.className = "editor-workbench-toggle";
  workbenchToggle.innerHTML = EDITOR_ICON_WORKBENCH;
  workbenchToggle.title = "本地工作台";
  workbenchToggle.setAttribute("aria-label", "本地工作台");
  workbenchToggle.setAttribute("aria-expanded", "false");
  workbenchToggle.addEventListener("click", () => {
    state.workbenchOpen = !state.workbenchOpen;
    syncEditorWorkbench();
  });
  toolbar.appendChild(workbenchToggle);
  editor.workbenchToggle = workbenchToggle;
  const workbench = document.createElement("div");
  workbench.className = "editor-workbench";
  workbench.hidden = true;
  workbench.setAttribute("aria-label", "本地编辑工具");
  document.body.appendChild(workbench);
  editor.workbench = workbench;

  setupTextsEditor();
  setupThemeEditor();
  setupMarkerEditor();

  const drawer = document.createElement("aside");
  drawer.className = "editor-drawer";
  drawer.setAttribute("aria-label", "record editor");
  drawer.innerHTML = `
    <header class="editor-head">
      <strong id="editor-title">编辑记录</strong>
      <div class="editor-head-actions">
        <label class="editor-icon-btn editor-flag-btn" title="标记此点后续需要修改（仅编辑模式地图显示）" aria-label="标记待改"><input type="checkbox" id="editor-flag-toggle" /><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/></svg></label>
        <button type="button" class="editor-icon-btn editor-hide-record" title="隐藏此标点（从地图/档案/统计/列表移除，数据保留，可在「已隐藏」面板恢复）" aria-label="隐藏此标点">${EDITOR_ICON_HIDE}</button>
        <button type="button" class="editor-icon-btn editor-delete-record" title="删除此标点" aria-label="删除此标点"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
        <button type="button" class="editor-icon-btn editor-translate-btn" title="通过 Gemini 翻译未完成的字段" aria-label="翻译">${EDITOR_ICON_TRANSLATE}</button>
        <button type="button" class="editor-icon-btn editor-save" aria-label="保存" title="保存"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-save preview-icon" aria-hidden="true"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/></svg></button>
        <button type="button" class="editor-icon-btn editor-close" aria-label="关闭" title="关闭"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x preview-icon" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
      </div>
    </header>
    <div class="editor-body">
      <div class="editor-col editor-col-left">
        <div class="editor-head-checks editor-optional-pills">
          <span class="editor-pill-bubble-wrap" data-pill-wrap="title">
            <label class="editor-head-check" title="开启后悬停填写标题"><span>标题</span><input type="checkbox" id="editor-title-toggle" /></label>
            <div class="editor-pill-bubble" data-pill-bubble="title"></div>
          </span>
          <span class="editor-pill-bubble-wrap" data-pill-wrap="displayid">
            <label class="editor-head-check" title="开启后悬停填写对外显示名"><span>显示名</span><input type="checkbox" id="editor-displayid-toggle" /></label>
            <div class="editor-pill-bubble" data-pill-bubble="displayid"></div>
          </span>
          <span class="editor-pill-bubble-wrap" data-pill-wrap="linked">
            <label class="editor-head-check" title="开启后悬停选择关联标点"><span>关联</span><input type="checkbox" id="editor-linked-toggle" /></label>
            <div class="editor-pill-bubble" data-pill-bubble="linked"></div>
          </span>
          <button type="button" class="editor-head-check editor-collection-check editor-group-picker-toggle" id="editor-group-picker-toggle" aria-expanded="false" hidden>集合设置</button>
          <span class="editor-pill-bubble-wrap" data-pill-wrap="group">
            <label class="editor-head-check editor-collection-check editor-group-join-check" title="开启后悬停选择集合"><span>加入集合</span><input type="checkbox" id="editor-group-toggle" aria-label="加入集合" /></label>
            <div class="editor-pill-bubble" data-pill-bubble="group">
              <div class="editor-group-picker" id="editor-group-picker" hidden>
                <select id="editor-group-select" aria-label="选择集合"></select>
                <input id="editor-group-name" type="text" maxlength="80" placeholder="给新集合起名" aria-label="新集合名称" hidden />
              </div>
            </div>
          </span>
        </div>
      </div>
      <div class="editor-col editor-col-right"></div>
    </div>
    <section class="editor-group-editor" id="editor-group-editor" hidden>
      <h2 class="editor-group-editor-name" hidden></h2>
      <p class="editor-group-editor-note">拖动地图标点可调位置，参数与位置均自动保存。</p>
    </section>
    <footer class="editor-actions" hidden>
      <button type="button" class="editor-cancel" aria-label="关闭" title="关闭"></button>
    </footer>`;
  document.body.appendChild(drawer);
  editor.root = drawer;
  editor.titleEl = drawer.querySelector("#editor-title");
  editor.groupToggle = drawer.querySelector("#editor-group-toggle");
  editor.groupPickerToggle = drawer.querySelector("#editor-group-picker-toggle");
  editor.groupPicker = drawer.querySelector("#editor-group-picker");
  editor.groupSelect = drawer.querySelector("#editor-group-select");
  editor.groupName = drawer.querySelector("#editor-group-name");
  editor.groupEditorPanel = drawer.querySelector("#editor-group-editor");
  editor.groupEditorName = drawer.querySelector(".editor-group-editor-name");
  editor.body = drawer.querySelector(".editor-body");
  editor.headChecks = drawer.querySelector(".editor-head-checks");
  editor.hideRecordButton = drawer.querySelector(".editor-hide-record");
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

  const body = drawer.querySelector(".editor-col-left");
  const rightCol = drawer.querySelector(".editor-col-right");

  const addField = (key, label, { textarea = false, parent = body } = {}) => {
    const row = document.createElement("label");
    row.className = "editor-row";
    const control = textarea ? document.createElement("textarea") : document.createElement("input");
    if (textarea) {
      control.rows = 3;
    }
    row.innerHTML = `<span>${label}</span>`;
    row.appendChild(control);
    parent.appendChild(row);
    editor.fields[key] = control;
    return { row, control };
  };

  // ① 来源 Source: 自己拍的 (own) vs 投稿的伞 (contributed).
  const sourceRow = document.createElement("div");
  sourceRow.className = "editor-row";
  sourceRow.innerHTML = `
    <span>来源</span>
    <div class="editor-source">
      <label><span>own</span><input type="radio" name="editor-source" value="own" checked /></label>
      <label><span>con</span><input type="radio" name="editor-source" value="contributed" /></label>
    </div>`;
  const cardBasic = document.createElement("div");
  cardBasic.className = "editor-card-group";
  body.appendChild(cardBasic);
  cardBasic.appendChild(sourceRow);
  editor.sourceRadios = sourceRow.querySelectorAll('input[name="editor-source"]');

  // ② 类型 / type (the whole folder name) — only shown for 自己拍的; contributed
  // umbrellas don't take part in the type classification (item 6).
  const catRow = document.createElement("label");
  catRow.className = "editor-row editor-type-row";
  catRow.innerHTML = `<span>类型</span>`;
  editor.category = document.createElement("select");
  catRow.appendChild(editor.category);
  cardBasic.appendChild(catRow);
  editor.typeRow = catRow;
  editor.category.addEventListener("change", onCategoryChange);

  // ③ 标题 Title — bilingual; gated by the 标题 checkbox in the header (item 8).
  const titleRow = document.createElement("div");
  titleRow.className = "editor-row editor-title-row";
  titleRow.hidden = true;
  titleRow.innerHTML = `
    <span>标题（日本語 / English）</span>
    <input class="editor-title-ja" placeholder="日本語タイトル（默认空白）" />
    <input class="editor-title-en" placeholder="English title（可留空，英文系统会回退日文）" />`;
  drawer.querySelector('[data-pill-bubble="title"]').appendChild(titleRow);
  editor.titleRow = titleRow;
  editor.titleJa = titleRow.querySelector(".editor-title-ja");
  editor.titleEn = titleRow.querySelector(".editor-title-en");

  // ③b 显示名 Display name — 替换页面上显示的 ID，但不改文件夹/文件名。
  // 行内始终显示「原文件：真实 ID」作为提醒，避免忘了底层文件叫什么。
  const displayIdRow = document.createElement("div");
  displayIdRow.className = "editor-row editor-displayid-row";
  displayIdRow.hidden = true;
  displayIdRow.innerHTML = `
    <span>显示名（替换对外显示的 ID）</span>
    <input class="editor-displayid-input" placeholder="留空则显示原文件名" />
    <small class="editor-displayid-hint">原文件：<code>—</code></small>`;
  drawer.querySelector('[data-pill-bubble="displayid"]').appendChild(displayIdRow);
  editor.displayIdRow = displayIdRow;
  editor.displayIdInput = displayIdRow.querySelector(".editor-displayid-input");
  editor.displayIdHint = displayIdRow.querySelector(".editor-displayid-hint code");

  // ④ 关联标点 Linked point — gated by the 关联 checkbox in the header (item 7).
  const linkRow = document.createElement("label");
  linkRow.className = "editor-row editor-linked-row";
  linkRow.hidden = true;
  linkRow.innerHTML = `<span>关联标点</span>`;
  editor.linkedId = document.createElement("select");
  linkRow.appendChild(editor.linkedId);
  drawer.querySelector('[data-pill-bubble="linked"]').appendChild(linkRow);
  editor.linkedRow = linkRow;

  // Header checkboxes: 待改 flag (saves immediately), 关联/标题 reveal their rows.
  editor.flagToggle = drawer.querySelector("#editor-flag-toggle");
  editor.flagToggle.addEventListener("change", onFlagToggle);
  editor.linkedToggle = drawer.querySelector("#editor-linked-toggle");
  editor.titleToggle = drawer.querySelector("#editor-title-toggle");
  editor.linkedToggle.addEventListener("change", () => {
    linkRow.hidden = !editor.linkedToggle.checked;
  });
  editor.titleToggle.addEventListener("change", () => {
    titleRow.hidden = !editor.titleToggle.checked;
  });
  editor.displayIdToggle = drawer.querySelector("#editor-displayid-toggle");
  editor.displayIdToggle.addEventListener("change", () => {
    displayIdRow.hidden = !editor.displayIdToggle.checked;
  });

  drawer.querySelectorAll(".editor-pill-bubble").forEach((bubble) => {
    attachBubbleShape(bubble, { radius: 12, anchor: bubble.previousElementSibling });
  });

  const cardPlace = document.createElement("div");
  cardPlace.className = "editor-card-group";
  body.appendChild(cardPlace);

  // ⑤ Coordinates (用户要求：放在显示地址前面).
  const coordRow = document.createElement("div");
  coordRow.className = "editor-row";
  coordRow.innerHTML = `
    <div class="editor-coord-head"><span>坐标：</span><code class="editor-coord-readout">—</code></div>
    <div class="editor-coord">
      <div class="editor-coord-actions">
        <button type="button" class="editor-coord-place" aria-label="放到地图上" title="放到地图上"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-map-pin-plus-inside preview-icon" aria-hidden="true"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><path d="M12 7v6"/><path d="M9 10h6"/></svg></button>
        <button type="button" class="editor-coord-reset" title="恢复用照片原始坐标"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-undo preview-icon" aria-hidden="true"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg><span class="editor-coord-reset-text">No GPS Information in EXIF</span></button>
      </div>
    </div>`;
  cardPlace.appendChild(coordRow);
  editor.coordReadout = coordRow.querySelector(".editor-coord-readout");
  editor.coordResetBtn = coordRow.querySelector(".editor-coord-reset");
  editor.coordResetText = coordRow.querySelector(".editor-coord-reset-text");
  coordRow.querySelector(".editor-coord-place").addEventListener("click", placeOnMapCenter);

  // ⑥ Display address + 「大概」checkbox in the label row so the input spans full width.
  const locRow = document.createElement("div");
  locRow.className = "editor-row";
  locRow.innerHTML = `
    <div class="editor-label-row">
      <span>显示地址</span>
      <span class="editor-label-pills">
        <label class="editor-mini-check editor-blur-pill" title="聚焦时用白色模糊、清晰圈更大，让位置更含糊"><span>模糊地址</span><input type="checkbox" class="editor-blur-approx" /></label>
        <label class="editor-mini-check" title="地点只是大概（详情页地点前加「约」）"><span>大概</span><input type="checkbox" class="editor-loc-approx" /></label>
      </span>
    </div>
    <textarea class="editor-loc-input" rows="2"></textarea>
    <div class="editor-blur-extra" hidden>
      <div class="editor-contrib-grid">
        <label class="editor-contrib-field"><span>聚焦缩放</span><input class="editor-approx-zoom" type="number" min="3" max="21" step="1" placeholder="留空=18" /></label>
        <label class="editor-contrib-field"><span>标点下文字</span><input class="editor-blur-label" type="text" placeholder="留空用显示地址" /></label>
      </div>
    </div>`;
  cardPlace.appendChild(locRow);
  editor.fields.locationText = locRow.querySelector(".editor-loc-input");
  editor.locApprox = locRow.querySelector(".editor-loc-approx");
  editor.blurApprox = locRow.querySelector(".editor-blur-approx");
  editor.approxZoom = locRow.querySelector(".editor-approx-zoom");
  editor.blurLabel = locRow.querySelector(".editor-blur-label");
  editor.blurExtra = locRow.querySelector(".editor-blur-extra");
  editor.blurApprox.addEventListener("change", () => {
    editor.blurExtra.hidden = !editor.blurApprox.checked;
  });

  // ⑦ Location levels — cascading dropdowns built from data/japan-areas.json.
  const levelsRow = document.createElement("div");
  levelsRow.className = "editor-row editor-levels-row";
  levelsRow.innerHTML = `
    <span>地址层级</span>
    <select class="lvl1">
      <option value="japan">日本 Japan</option>
      <option value="other">其他 Other（手填）</option>
      <option value="unknown">未知 Unknown</option>
    </select>
    <input class="lvl-other" placeholder="手动填写地址" hidden />
    <input class="lvl2" list="dl-lvl2" placeholder="都道府县 Prefecture（可输入筛选）" hidden />
    <input class="lvl3" list="dl-lvl3" placeholder="市 / 区 City" hidden />
    <input class="lvl4" list="dl-lvl4" placeholder="区 Ward" hidden />
    <datalist id="dl-lvl2"></datalist>
    <datalist id="dl-lvl3"></datalist>
    <datalist id="dl-lvl4"></datalist>`;
  cardPlace.appendChild(levelsRow);
  editor.lvl1 = levelsRow.querySelector(".lvl1");
  editor.lvlOther = levelsRow.querySelector(".lvl-other");
  editor.lvl2 = levelsRow.querySelector(".lvl2");
  editor.lvl3 = levelsRow.querySelector(".lvl3");
  editor.lvl4 = levelsRow.querySelector(".lvl4");
  editor.dl2 = levelsRow.querySelector("#dl-lvl2");
  editor.dl3 = levelsRow.querySelector("#dl-lvl3");
  editor.dl4 = levelsRow.querySelector("#dl-lvl4");
  editor.lvl1.addEventListener("change", onLevel1Change);
  editor.lvl2.addEventListener("change", onLevel2Change);
  editor.lvl3.addEventListener("change", onLevel3Change);
  // A datalist input filters its options by the current text, so a previous
  // selection would hide every other option. Clear on focus to show the full
  // list again, and restore the prior pick if nothing new is chosen.
  [editor.lvl2, editor.lvl3, editor.lvl4].forEach((input) => {
    input.addEventListener("focus", () => {
      input.dataset.prev = input.value;
      input.value = "";
    });
    input.addEventListener("blur", () => {
      if (!input.value) {
        input.value = input.dataset.prev || "";
      }
    });
  });
  loadAreas();

  // ⑧ 拍摄时间 Time + 「大概」checkbox in the label row.
  const timeRow = document.createElement("div");
  timeRow.className = "editor-row";
  timeRow.innerHTML = `
    <div class="editor-label-row">
      <span>拍摄时间</span>
      <label class="editor-mini-check" title="时间只是大概（详情页时间前加「约」）"><span>大概</span><input type="checkbox" class="editor-time-approx" /></label>
    </div>
    <input class="editor-time-input" />`;
  cardPlace.appendChild(timeRow);
  editor.fields.time = timeRow.querySelector(".editor-time-input");
  editor.timeApprox = timeRow.querySelector(".editor-time-approx");

  // ⑨ 投稿信息 Submission — standalone white card, only shown for 投稿的伞.
  const contribRow = document.createElement("div");
  contribRow.className = "editor-card editor-contrib-card";
  contribRow.hidden = true;
  contribRow.innerHTML = `
    <div class="editor-contrib-grid">
      <label class="editor-contrib-field"><span>投稿人</span><input class="editor-submitter" placeholder="署名（可留空）" /></label>
      <label class="editor-contrib-field"><span class="editor-contrib-label-row"><span>投稿日期</span><button type="button" class="editor-sync-date-btn" title="同步上方拍摄时间的日期（只取年月日）">同拍摄</button></span><input class="editor-submission-time" placeholder="如 2026/05/03" /></label>
    </div>`;
  body.appendChild(contribRow);
  editor.contribRow = contribRow;
  editor.submitter = contribRow.querySelector(".editor-submitter");
  editor.submissionTime = contribRow.querySelector(".editor-submission-time");
  contribRow.querySelector(".editor-sync-date-btn")?.addEventListener("click", (e) => {
    e.preventDefault();
    const rawTime = String(editor.fields?.time?.value || "").trim();
    const m = rawTime.match(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
    if (!m) {
      showEditorToast("拍摄时间里没有可提取的日期", true);
      return;
    }
    const formatted = `${m[1]}/${m[2].padStart(2, "0")}/${m[3].padStart(2, "0")}`;
    editor.submissionTime.value = formatted;
    editor.submissionTime.dispatchEvent(new Event("input", { bubbles: true }));
  });
  // Source toggle reveals/hides 投稿信息 and the 类型 row (contributed = no type).
  editor.sourceRadios.forEach((radio) => {
    radio.addEventListener("change", syncSourceVisibility);
  });

  // ⑩ Umbrella attributes (count + colour/kind + status), one collapsible block.
  const umbSection = document.createElement("div");
  umbSection.className = "editor-row editor-umbrella-section";
  umbSection.innerHTML = `
    <label class="editor-umbrella-toggle"><span class="editor-umbrella-title-wrap"><span>伞的属性</span><span class="editor-umbrella-help" aria-label="中英对照">?<span class="editor-umbrella-tooltip" role="tooltip"><b>颜色</b>：transparent 透明 / translucent 半透明 / colored 彩色 / patterned 花纹 / other 其他 / unknown 未知<br><b>种类</b>：long umbrella 长柄伞 / folding 折叠伞 / unknown 未知<br><b>状态</b>：fastened 收拢 / unfastened 张开 / broken 损坏 / worn 磨损 / deteriorated 老化 / unknown 未知 / other 其他</span></span></span><input type="checkbox" class="editor-umbrella-check" /></label>
    <div class="editor-umbrella-body"></div>`;
  body.appendChild(umbSection);
  editor.umbrellaCheck = umbSection.querySelector(".editor-umbrella-check");
  const umbBody = umbSection.querySelector(".editor-umbrella-body");
  editor.umbrellaBody = umbBody;
  editor.umbrellaCheck.addEventListener("change", () => {
    umbBody.hidden = !editor.umbrellaCheck.checked;
  });

  const countRow = document.createElement("label");
  countRow.className = "editor-row";
  countRow.innerHTML = `<span>数量</span>`;
  editor.count = document.createElement("select");
  editor.count.innerHTML = UMBRELLA_COUNT_OPTIONS.map(
    (value) => `<option value="${value}">${value}</option>`,
  ).join("");
  editor.countCustom = document.createElement("input");
  editor.countCustom.type = "number";
  editor.countCustom.className = "editor-count-custom";
  editor.countCustom.min = "3";
  editor.countCustom.max = "99";
  editor.countCustom.step = "1";
  editor.countCustom.placeholder = "输入数量";
  editor.countCustom.hidden = true;
  const onCountChanged = () => {
    const isMore = editor.count.value === "more";
    editor.countCustom.hidden = !isMore;
    if (isMore && (!editor.countCustom.value || Number(editor.countCustom.value) < 3)) {
      editor.countCustom.value = "3";
    }
    syncUnitsToCount();
    renderEditorUnits();
    renderEditorStatuses();
  };
  editor.count.addEventListener("change", onCountChanged);
  editor.countCustom.addEventListener("input", onCountChanged);
  const countControlWrap = document.createElement("div");
  countControlWrap.className = "editor-count-wrap";
  countControlWrap.append(editor.count, editor.countCustom);
  countRow.appendChild(countControlWrap);
  umbBody.appendChild(countRow);

  const unitsRow = document.createElement("div");
  unitsRow.className = "editor-row";
  unitsRow.innerHTML = `<span>每把伞属性</span><div class="editor-units"></div>`;
  editor.unitsWrap = unitsRow.querySelector(".editor-units");
  umbBody.appendChild(unitsRow);

  const statusRow = document.createElement("div");
  statusRow.className = "editor-row";
  statusRow.innerHTML = `<span>状态</span><div class="editor-statuses"></div>`;
  editor.statusesWrap = statusRow.querySelector(".editor-statuses");
  umbBody.appendChild(statusRow);

  // 备注 Remarks — internal note, sits in the single-column drawer when 待改 is checked.
  const remarksRow = document.createElement("label");
  remarksRow.className = "editor-row";
  remarksRow.innerHTML = `<span>备注（仅内部）</span><textarea class="editor-remarks" rows="2" placeholder="内部备注，可留空"></textarea>`;
  remarksRow.hidden = true; // only shown when 待改 is checked (item 13)
  body.appendChild(remarksRow);
  editor.remarksRow = remarksRow;
  editor.remarks = remarksRow.querySelector(".editor-remarks");

  // 内容 Content — moved into the left preview panel so left=preview+content, right=metadata.
  const contentRow = document.createElement("div");
  contentRow.className = "editor-row editor-content-row editor-preview-content-row";
  contentRow.innerHTML = `
    <div class="editor-preview-content-head"><span>内容编辑</span></div>
    <div class="editor-flow"></div>
    <div class="editor-flow-actions">
      <button type="button" class="editor-add-para">＋ 加段落</button>
      <button type="button" class="editor-add-dialogue">＋ 对话</button>
      <label class="editor-upload"><span>＋ 上传图片/视频</span><input type="file" accept="${UPLOAD_ACCEPT}" multiple hidden /></label>
    </div>`;
  editor.contentRow = contentRow;
  editor.flowList = contentRow.querySelector(".editor-flow");
  contentRow.querySelector(".editor-add-para").addEventListener("click", () => {
    editor.flow.push({ kind: "text", textJa: "", textEn: "" });
    editor.inlineEditIdx = editor.flow.length - 1;
    editor.inlineEditLang = state.lang === "en" ? "en" : "ja";
    renderFlow();
    renderEditorPreview();
    markEditorDirty();
    editor.previewInner?.querySelector(".editor-inline-editor textarea")?.focus();
  });
  contentRow.querySelector(".editor-add-dialogue").addEventListener("click", () => {
    // A new dialogue starts with one line defaulting to 投稿者 (item 9).
    editor.flow.push({ kind: "dialogue", lines: [{ speaker: "sender", ja: "", en: "" }] });
    editor.inlineEditIdx = editor.flow.length - 1;
    editor.inlineEditLang = state.lang === "en" ? "en" : "ja";
    renderFlow();
    renderEditorPreview();
    markEditorDirty();
    editor.previewInner?.querySelector(".editor-inline-editor input")?.focus();
  });
  contentRow.querySelector(".editor-upload input").addEventListener("change", onUploadImages);

  drawer.querySelector(".editor-close").addEventListener("click", () => closeEditor());
  drawer.querySelector(".editor-cancel").addEventListener("click", () => closeEditor());
  drawer.querySelector(".editor-save").addEventListener("click", saveEditor);
  const translateBtn = drawer.querySelector(".editor-translate-btn");
  translateBtn.addEventListener("click", () => {
    triggerEditorTranslate({
      button: translateBtn,
      editor,
      state,
      apiPost,
      showEditorToast,
      collectLevelsForSave,
      getEditorCountValue,
      renderFlow,
      renderEditorUnits,
      markDirty: () => {
        markEditorDirty();
        renderEditorPreview();
      },
    });
  });
  drawer.querySelector(".editor-delete-record").addEventListener("click", deleteCurrentRecord);
  drawer.querySelector(".editor-hide-record").addEventListener("click", hideCurrentRecord);
  coordRow.querySelector(".editor-coord-reset").addEventListener("click", () => {
    editor.draftCoords = null;
    if (state.editingId) {
      delete state.pendingCoords[state.editingId];
      renderMapMarkers(filteredUmbrellas());
    }
    updateCoordReadout(getRawById(state.editingId));
  });

  // Any input/change inside the drawer marks it dirty (item 13) and live-updates
  // the left preview (item 10).
  drawer.addEventListener("input", onEditorInput);
  drawer.addEventListener("change", onEditorInput);

  // 新增 button → opens a small popup to pick 来源 + 类型 before choosing a photo
  // (item 12).
  const addButton = document.createElement("button");
  addButton.type = "button";
  addButton.id = "editor-add";
  addButton.className = "editor-add";
  addButton.innerHTML = EDITOR_ICON_ADD;
  addButton.title = "新增标点";
  addButton.setAttribute("aria-label", "新增标点");
  addButton.addEventListener("click", openCreateDialog);
  toolbar.appendChild(addButton);
  editor.addButton = addButton;

  const addInput = document.createElement("input");
  addInput.type = "file";
  addInput.accept = CREATE_ACCEPT;
  addInput.hidden = true;
  addInput.addEventListener("change", onCreateRecord);
  document.body.appendChild(addInput);
  editor.addInput = addInput;

  // 收件箱按钮：投稿收件箱（拉 Google 表单投稿 → 审核/定坐标 → 增加为标点）。
  // 放在「新增」正下方（column-reverse 里 DOM 排在 add 之前 = 视觉在其下）。仅编辑模式显示。
  const inboxButton = document.createElement("button");
  inboxButton.type = "button";
  inboxButton.id = "editor-inbox-btn";
  inboxButton.className = "editor-inbox-btn";
  inboxButton.innerHTML = EDITOR_ICON_INBOX;
  inboxButton.title = "投稿收件箱";
  inboxButton.setAttribute("aria-label", "投稿收件箱");
  inboxButton.addEventListener("click", openInbox);
  toolbar.insertBefore(inboxButton, addButton);
  editor.inboxButton = inboxButton;

  // 「已隐藏」面板按钮：列出所有被隐藏的标点，可原位恢复。仅编辑模式显示。
  const hiddenButton = document.createElement("button");
  hiddenButton.type = "button";
  hiddenButton.id = "editor-hidden-btn";
  hiddenButton.className = "editor-hidden-btn";
  hiddenButton.innerHTML = EDITOR_ICON_HIDE;
  hiddenButton.title = "已隐藏的标点";
  hiddenButton.setAttribute("aria-label", "已隐藏的标点");
  hiddenButton.addEventListener("click", openHiddenPanel);
  toolbar.insertBefore(hiddenButton, addButton);
  editor.hiddenButton = hiddenButton;

  // 独立选书工作台快捷入口（仅本地工作台显示，点击新标签打开 /book-studio/）。
  const bookStudioButton = document.createElement("button");
  bookStudioButton.type = "button";
  bookStudioButton.id = "book-studio-btn";
  bookStudioButton.className = "editor-toggle book-studio-toggle";
  bookStudioButton.innerHTML = EDITOR_ICON_BOOK_STUDIO;
  bookStudioButton.title = "书籍选片（独立本地工作台）";
  bookStudioButton.setAttribute("aria-label", "书籍选片");
  bookStudioButton.addEventListener("click", () => {
    window.open("/book-studio/", "_blank", "noopener");
  });
  toolbar.appendChild(bookStudioButton);
  editor.bookStudioButton = bookStudioButton;

  setupEditorWorkbench();

  buildCreateDialog();
  populateCategorySelects();

  // Live detail-page preview shown on the left while editing. Its height was
  // reduced to ~40vh (用户) so the 修改记录 (edit-history) panel can sit below it.
  const PLUS_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-plus preview-icon" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg>`;
  const preview = document.createElement("aside");
  preview.className = "editor-preview";
  preview.setAttribute("aria-label", "detail preview");
  preview.innerHTML = `
    <div class="editor-preview-inner"></div>
    <div class="editor-sort-popover" hidden>
      <div class="editor-sort-popover-head">
        <strong>调整顺序</strong>
        <button type="button" class="editor-sort-popover-close editor-icon-btn" aria-label="关闭"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
      </div>
      <div class="editor-sort-popover-list"></div>
    </div>
    <div class="editor-preview-dock">
      <button type="button" class="editor-dock-btn editor-add-para">${PLUS_ICON_SVG}<span>段落</span></button>
      <button type="button" class="editor-dock-btn editor-add-dialogue">${PLUS_ICON_SVG}<span>对话</span></button>
      <label class="editor-dock-btn editor-upload">${PLUS_ICON_SVG}<span>媒体</span><input type="file" accept="${UPLOAD_ACCEPT}" multiple hidden /></label>
      <button type="button" class="editor-dock-btn editor-preview-sort-btn" aria-expanded="false" title="调整图文顺序">
        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/></svg>
        <span>排序</span>
      </button>
    </div>`;
  if (editor.contentRow) {
    editor.contentRow.hidden = true;
    preview.appendChild(editor.contentRow);
  }
  document.body.appendChild(preview);
  editor.preview = preview;
  editor.previewInner = preview.querySelector(".editor-preview-inner");
  editor.sortPopover = preview.querySelector(".editor-sort-popover");
  editor.sortPopoverList = preview.querySelector(".editor-sort-popover-list");
  editor.sortBtn = preview.querySelector(".editor-preview-sort-btn");
  preview.querySelector(".editor-preview-dock .editor-add-para").addEventListener("click", () => {
    editor.flow.push({ kind: "text", textJa: "", textEn: "" });
    editor.inlineEditIdx = editor.flow.length - 1;
    editor.inlineEditLang = state.lang === "en" ? "en" : "ja";
    renderFlow();
    renderEditorPreview();
    markEditorDirty();
    editor.previewInner.scrollTop = editor.previewInner.scrollHeight;
    editor.previewInner?.querySelector(".editor-inline-editor textarea")?.focus();
  });
  preview.querySelector(".editor-preview-dock .editor-add-dialogue").addEventListener("click", () => {
    editor.flow.push({ kind: "dialogue", lines: [{ speaker: "sender", ja: "", en: "" }] });
    editor.inlineEditIdx = editor.flow.length - 1;
    editor.inlineEditLang = state.lang === "en" ? "en" : "ja";
    renderFlow();
    renderEditorPreview();
    markEditorDirty();
    editor.previewInner.scrollTop = editor.previewInner.scrollHeight;
    editor.previewInner?.querySelector(".editor-inline-editor input")?.focus();
  });
  preview.querySelector(".editor-preview-dock .editor-upload input").addEventListener("change", onUploadImages);
  editor.sortBtn.addEventListener("click", () => {
    const next = editor.sortPopover.hidden;
    editor.sortPopover.hidden = !next;
    editor.sortBtn.setAttribute("aria-expanded", String(next));
    editor.sortBtn.classList.toggle("is-active", next);
    if (next) renderSortPopover();
  });
  preview.querySelector(".editor-sort-popover-close").addEventListener("click", () => {
    editor.sortPopover.hidden = true;
    editor.sortBtn.setAttribute("aria-expanded", "false");
    editor.sortBtn.classList.remove("is-active");
  });
  editor.previewInner.addEventListener("input", (event) => {
    const inp = event.target.closest?.("[data-bubble-field]");
    if (!inp) return;
    const idx = Number(inp.dataset.flowIndex);
    const block = editor.flow[idx];
    if (!block || block.kind !== "photo") return;
    if (inp.dataset.bubbleField === "title") {
      block.title = inp.value;
    } else if (inp.dataset.bubbleField === "time") {
      block.time = inp.value;
    }
    renderFlow();
    markEditorDirty();
  });
  editor.previewInner.addEventListener("change", (event) => {
    if (event.target.closest?.("[data-bubble-field]")) {
      renderEditorPreview();
    }
  });
  editor.previewInner.addEventListener("click", (event) => {
    const btn = event.target.closest?.("[data-preview-action]");
    if (btn) {
      event.preventDefault();
      event.stopPropagation();
      const action = btn.dataset.previewAction;
      const idx = Number(btn.dataset.flowIndex);
      const block = editor.flow[idx];
      if (!block || block.kind !== "photo") return;
      if (action === "cover") {
        editor.flow.forEach((b) => {
          if (b.kind === "photo" && b.role === "primary") b.role = "extra";
        });
        block.role = "primary";
        delete block.showBorder;
        renderFlow();
        renderEditorPreview();
        markEditorDirty();
      } else if (action === "weather") {
        block.showWeather = !block.showWeather;
        if (block.showWeather && !block.weather && block.id) {
          fetchWeatherForMedia(block.id);
        }
        renderFlow();
        renderEditorPreview();
        markEditorDirty();
      } else if (action === "toggle-file") {
        block.showFileName = block.showFileName !== true;
        renderFlow();
        renderEditorPreview();
        markEditorDirty();
      } else if (action === "toggle-time") {
        block.showTime = block.showTime !== true;
        renderFlow();
        renderEditorPreview();
        markEditorDirty();
      } else if (action === "toggle-border") {
        if (block.role === "primary") return;
        block.showBorder = block.showBorder === false ? true : false;
        renderFlow();
        renderEditorPreview();
        markEditorDirty();
      } else if (action === "toggle-title") {
        const cur = typeof block._showTitle === "boolean" ? block._showTitle : Boolean((block.title || "").trim());
        block._showTitle = !cur;
        if (!block._showTitle) {
          block.title = "";
        }
        renderFlow();
        renderEditorPreview();
        markEditorDirty();
      } else if (action === "crop") {
        openCropModal(idx);
      } else if (action === "delete") {
        if (!window.confirm(`确定从内容中移除「${block.file || "此图片"}」？`)) return;
        editor.flow.splice(idx, 1);
        renderFlow();
        renderEditorPreview();
        markEditorDirty();
      }
      return;
    }

    const editable = event.target.closest?.("[data-preview-flow-idx]");
    if (editable && !event.target.closest(".editor-inline-editor")) {
      const idx = Number(editable.dataset.previewFlowIdx);
      if (Number.isInteger(idx) && editor.flow[idx]) {
        editor.inlineEditIdx = idx;
        editor.inlineEditLang = editor.inlineEditLang || (state.lang === "en" ? "en" : "ja");
        renderEditorPreview();
        editor.previewInner?.querySelector(".editor-inline-editor textarea, .editor-inline-editor input")?.focus();
      }
    }
  });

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


  // Local-only zoom readout, top-right edge (item 6) — never on the live site
  // since setupEditor only runs when IS_LOCAL.
  const scale = document.createElement("div");
  scale.className = "map-scale-readout";
  scale.id = "scale-readout";
  scale.setAttribute("role", "button");
  scale.tabIndex = 0;
  scale.title = "点击退出编辑模式并隐藏编辑入口（再点恢复）";
  scale.addEventListener("click", () => {
    if (document.body.classList.contains("editor-ui-hidden")) {
      document.body.classList.remove("editor-ui-hidden");
      return;
    }
    if (state.editMode) {
      toggleEditMode();
    }
    document.body.classList.add("editor-ui-hidden");
  });
  document.body.appendChild(scale);
  editor.scaleReadout = scale;
  editor.updateScale = () => {
    if (state.map && editor.scaleReadout) {
      const z = state.map.getZoom();
      const zText = Number.isFinite(z)
        ? Math.abs(z - Math.round(z)) < 0.05
          ? String(Math.round(z))
          : z.toFixed(1)
        : "";
      editor.scaleReadout.textContent = zText ? `z ${zText}` : "";
    }
  };
  if (state.map && window.google?.maps) {
    editor.updateScale();
    google.maps.event.addListener(state.map, "zoom_changed", editor.updateScale);
    google.maps.event.addListener(state.map, "idle", editor.updateScale);
  }
}

function wrapPanelAsWorkbenchDrawer(panelEl, title, onClose, extraActions = []) {
  return createWorkbenchDrawer(panelEl, escapeHtml(title), onClose, extraActions);
}

function closeOtherWorkbenchTools(keep) {
  if (keep !== "preview" && editor.preview?.classList.contains("is-open")) {
    editor.preview.classList.remove("is-open");
    document.body.classList.remove("editor-preview-open");
    editor.previewToggle?.classList.remove("is-active");
  }
  if (keep !== "history" && state.historyOpen) {
    state.historyOpen = false;
    syncEditHistory();
  }
  state.workbenchOpen = false;
  syncEditorWorkbench();
  if (keep !== "map-layers" && state.mapLayersOpen) {
    state.mapLayersOpen = false;
    syncMapLayers();
  }
  if (keep !== "blur-adjust" && state.blurAdjustOpen) {
    state.blurAdjustOpen = false;
    stopBlurPreview();
    syncBlurAdjust();
  }
  if (keep !== "welcome-blur" && state.welcomeBlurOpen) {
    state.welcomeBlurOpen = false;
    syncWelcomeBlurAdjust();
  }
  if (keep !== "inbox" && inboxState.modal && !inboxState.modal.hidden) {
    closeInbox();
  }
  if (keep !== "hidden" && hiddenState.modal && !hiddenState.modal.hidden) {
    closeHiddenPanel();
  }
  if (keep !== "texts" && textsEditor.overlay && !textsEditor.overlay.hidden) {
    textsEditor.overlay.hidden = true;
  }
  if (keep !== "theme" && themeEditor.overlay && !themeEditor.overlay.hidden) {
    dismissThemeEditor();
  }
  if (keep !== "marker" && markerEditor.overlay && !markerEditor.overlay.hidden) {
    markerEditor.draft = sanitizeMarkerSettings(markerEditor.original || ctx.MARKER_SETTINGS);
    applyMarkerDraft();
    markerEditor.overlay.hidden = true;
  }
}

function setupEditorWorkbench() {
  const controls = [
    ["#editor-inbox-btn", "投稿收件箱"],
    ["#editor-hidden-btn", "已隐藏标点"],
    ["#book-studio-btn", "书籍选片"],
    ["#map-layers", "地图图层"],
    ["#blur-adjust", "聚焦模糊度"],
    ["#welcome-blur-adjust", "氛围设定"],
    ["#marker-settings-toggle", "标点样式"],
    ["#theme-toggle", "视觉设定"],
    ["#texts-toggle", "文案编辑"],
  ];

  editor.mapLayersDrawer = wrapPanelAsWorkbenchDrawer(els.mapLayersPanel, "默认卫星地图图层", () => {
    state.mapLayersOpen = false;
    syncMapLayers();
  });
  editor.blurAdjustDrawer = wrapPanelAsWorkbenchDrawer(
    els.blurAdjustPanel,
    "聚焦模糊度",
    () => {
      state.blurAdjustOpen = false;
      stopBlurPreview();
      syncBlurAdjust();
    },
    [
      {
        className: "blur-adjust-btn2",
        label: "恢复默认",
        iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-undo preview-icon" aria-hidden="true"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>`,
        onClick: resetBlurSettings,
      },
      {
        className: "blur-adjust-save-header-btn",
        label: "保存设置",
        iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-save preview-icon" aria-hidden="true"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/></svg>`,
        onClick: () => persistSiteSettings(),
      },
    ],
  );
  editor.welcomeBlurDrawer = wrapPanelAsWorkbenchDrawer(
    els.welcomeBlurPanel,
    "氛围设定",
    () => {
      state.welcomeBlurOpen = false;
      syncWelcomeBlurAdjust();
    },
    [
      {
        className: "blur-adjust-btn2",
        label: "恢复默认",
        iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-undo preview-icon" aria-hidden="true"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>`,
        onClick: resetWelcomeBlurSettings,
      },
      {
        className: "blur-adjust-save-header-btn",
        label: "保存设置",
        iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-save preview-icon" aria-hidden="true"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/></svg>`,
        onClick: () => persistSiteSettings(),
      },
    ],
  );

  editor.workbench.innerHTML = `<div class="editor-workbench-grid editor-workbench-flat"></div>`;
  attachBubbleShape(editor.workbench, { side: "bottom", radius: 18 });
  const grid = editor.workbench.querySelector(".editor-workbench-grid");
  controls.forEach(([selector, labelText]) => {
    const control = document.querySelector(selector);
    if (!control) return;
    const action = document.createElement("div");
    action.className = "editor-workbench-action";
    const btn = control.matches("#map-layers, #blur-adjust, #welcome-blur-adjust")
      ? control.querySelector("button") || control
      : control;
    action.appendChild(btn);
    const info = document.createElement("span");
    info.className = "editor-workbench-action-info";
    const label = document.createElement("span");
    label.textContent = labelText;
    info.appendChild(label);
    action.appendChild(info);
    action.addEventListener("click", (event) => {
      if (!event.target.closest("button")) {
        btn.click();
      }
    });
    grid.appendChild(action);
  });
  syncMapLayers();
  syncBlurAdjust();
  syncEditorWorkbench();
}

function syncEditorWorkbench() {
  if (!editor.workbench) return;
  editor.workbench.hidden = !state.editMode || !state.workbenchOpen;
  editor.workbenchToggle?.setAttribute("aria-expanded", String(state.workbenchOpen));
  editor.workbenchToggle?.classList.toggle("is-active", state.workbenchOpen);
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

function getCreateSource() {
  const checked = Array.from(editor.createSourceRadios || []).find((radio) => radio.checked);
  return checked ? checked.value : "own";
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

function closeCreateDialog() {
  if (editor.createDialog) {
    editor.createDialog.hidden = true;
  }
}

// Render the (last saved) detail page of the record being edited, as a
// reference preview on the left.
// Build a draft item from the editor's CURRENT (unsaved) field values so the
// preview reflects edits live (item 10). Overlays the editable fields onto the
// last-saved record; object/state info lines stay as last saved (they only
// recompute on save).
function buildPreviewDraft() {
  const id = state.editingId;
  const saved = state.umbrellas.find((entry) => entry.id === id) || {};
  const flow = editor.flow || [];
  const photos = flow.filter((i) => i.kind === "photo");
  const media = photos.map((p) => ({
    file: p.file,
    id: p.id,
    role: p.role,
    title: p.title,
    photoTime: p.timeOverride && p.timeOverride.trim() ? p.timeOverride.trim() : p.photoTime,
    src: p.src || p.thumb || "",
    crop: p.crop || null, // 用户 #8: live-preview the crop.
    showWeather: Boolean(p.showWeather),
    ...(typeof p.showFileName === "boolean" ? { showFileName: p.showFileName } : {}),
    ...(typeof p.showTime === "boolean" ? { showTime: p.showTime } : {}),
    ...(typeof p.showBorder === "boolean" ? { showBorder: p.showBorder } : {}),
    weather: p.weather || null,
  }));
  const isTextLike = (i) => i.kind === "text" || i.kind === "dialogue";
  const blocks = flow
    .filter((i) => isTextLike(i) || (i.kind === "photo" && i.role !== "primary"))
    .map((i) =>
      isTextLike(i)
        ? { type: i.kind, text: flowTextLike(i) }
        : { type: "photo", file: i.file },
    );
  const submissionType = getEditorSource();
  const title = editor.titleToggle?.checked
    ? { ja: editor.titleJa.value.trim(), en: editor.titleEn.value.trim() }
    : { ja: "", en: "" };
  const location =
    editor.fields.locationText.value.trim() ||
    formatLocationLevels(collectLevelsForSave()) ||
    saved.location ||
    "";
  return {
    ...saved,
    id,
    title,
    location,
    time: editor.fields.time.value.trim() || saved.time || "",
    submissionType,
    submitter: editor.submitter.value.trim(),
    submitterNote: "",
    locationApprox: editor.locApprox.checked,
    timeApprox: editor.timeApprox.checked,
    media,
    blocks,
  };
}

function previewMediaToolbarHtml(flowIndex) {
  const block = editor.flow[flowIndex];
  if (!block || block.kind !== "photo") return "";
  const isCover = block.role === "primary";
  const isVideo = /\.(mp4|mov|webm|m4v)$/i.test(block.file || block.src || "");
  const weatherOn = Boolean(block.showWeather);
  const fileOn = block.showFileName === true;
  const timeOn = block.showTime === true;
  const borderOn = isCover ? true : block.showBorder !== false;
  const titleOn = typeof block._showTitle === "boolean" ? block._showTitle : Boolean((block.title || "").trim());
  return `<div class="editor-preview-img-bar">
    <div class="editor-preview-img-row">
      ${isCover
        ? `<span class="editor-preview-img-pill is-cover">封面</span>`
        : `<button type="button" class="editor-preview-img-btn" data-preview-action="cover" data-flow-index="${flowIndex}" title="设为封面">设为封面</button>`}
      ${isVideo ? "" : `<button type="button" class="editor-preview-img-btn" data-preview-action="crop" data-flow-index="${flowIndex}" title="裁剪图片"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/></svg></button>`}
      <button type="button" class="editor-preview-img-btn is-danger" data-preview-action="delete" data-flow-index="${flowIndex}" title="移除"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg></button>
    </div>
    <div class="editor-preview-img-row">
      ${isCover ? "" : `
      <span class="editor-img-bubble-wrap${titleOn ? " is-enabled" : ""}">
        <button type="button" class="editor-preview-img-btn${titleOn ? " is-on" : ""}" data-preview-action="toggle-title" data-flow-index="${flowIndex}" title="显示/隐藏小标题（开启后悬停可修改）"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg></button>
        ${titleOn ? `<div class="editor-img-bubble"><input type="text" data-bubble-field="title" data-flow-index="${flowIndex}" value="${escapeHtml(block.title || "")}" placeholder="输入英文小标题…" /></div>` : ""}
      </span>
      <span class="editor-img-bubble-wrap${timeOn ? " is-enabled" : ""}">
        <button type="button" class="editor-preview-img-btn${timeOn ? " is-on" : ""}" data-preview-action="toggle-time" data-flow-index="${flowIndex}" title="显示/隐藏时间（开启后悬停可修改）"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg></button>
        ${timeOn ? `<div class="editor-img-bubble"><input type="text" data-bubble-field="time" data-flow-index="${flowIndex}" value="${escapeHtml(block.time || "")}" placeholder="如 2026-04-24T18:14:04+09:00" /></div>` : ""}
      </span>
      <button type="button" class="editor-preview-img-btn${fileOn ? " is-on" : ""}" data-preview-action="toggle-file" data-flow-index="${flowIndex}" title="显示/隐藏文件名"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 7 4 4 20 4 20 7"/><line x1="9" x2="15" y1="20" y2="20"/><line x1="12" x2="12" y1="4" y2="20"/></svg></button>`}
      <button type="button" class="editor-preview-img-btn${weatherOn ? " is-on" : ""}" data-preview-action="weather" data-flow-index="${flowIndex}" title="显示/隐藏天气"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg></button>
      ${isCover || isVideo ? "" : `<button type="button" class="editor-preview-img-btn${borderOn ? " is-on" : ""}" data-preview-action="toggle-border" data-flow-index="${flowIndex}" title="显示/隐藏描边与阴影"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="3"/></svg></button>`}
    </div>
  </div>`;
}

function renderInlineMediaFieldEditor(flowIdx, field) {
  const block = editor.flow[flowIdx];
  if (!block || block.kind !== "photo") return null;
  const isTitle = field === "title";
  const wrap = document.createElement("div");
  wrap.className = "editor-inline-editor editor-preview-media-meta";
  wrap.innerHTML = `
    <div class="editor-meta-inline-row">
      <span class="editor-meta-title">${isTitle ? "小标题" : "时间"}</span>
      <input type="text" value="${escapeHtml(isTitle ? (block.title || "") : (block.time || ""))}" placeholder="${isTitle ? "填了即显示，留空不显示" : "如 2026-04-24T18:14:04+09:00"}" />
      <button type="button" class="editor-inline-btn is-done" data-meta-done>完成</button>
    </div>`;
  const inp = wrap.querySelector("input");
  inp.addEventListener("input", () => {
    if (isTitle) block.title = inp.value;
    else block.time = inp.value;
    renderFlow();
    markEditorDirty();
  });
  wrap.querySelector("[data-meta-done]").addEventListener("click", () => {
    editor.inlineMediaField = null;
    renderEditorPreview();
  });
  return wrap;
}

function renderSortPopover() {
  if (!editor.sortPopoverList) return;
  if (!editor.flow.length) {
    editor.sortPopoverList.innerHTML = `<p class="editor-sort-empty">暂无内容块</p>`;
    return;
  }
  editor.sortPopoverList.innerHTML = editor.flow.map((block, idx) => {
    let thumbHtml = "";
    let label = "";
    if (block.kind === "photo") {
      const src = block.thumb || block.src || "";
      const isPng = block.showBorder === false;
      thumbHtml = src
        ? `<img class="editor-sort-thumb${isPng ? " is-png-preview" : ""}" src="${escapeHtml(src)}" alt="" />`
        : `<span class="editor-sort-badge">图</span>`;
      label = `${block.role === "primary" ? "[封面] " : ""}${block.file || "媒体"}`;
    } else if (block.kind === "dialogue") {
      thumbHtml = `<span class="editor-sort-badge">对话</span>`;
      const firstLine = (block.lines || []).find((l) => l.ja || l.en);
      label = firstLine ? (firstLine.ja || firstLine.en) : `对话（${(block.lines || []).length} 句）`;
    } else {
      thumbHtml = `<span class="editor-sort-badge">段落</span>`;
      label = (block.textJa || block.textEn || "空段落").replace(/\s+/g, " ").trim();
    }
    return `<div class="editor-sort-row">
      ${thumbHtml}
      <span class="editor-sort-label" title="${escapeHtml(label)}">${escapeHtml(label)}</span>
      <div class="editor-sort-btns">
        <button type="button" class="editor-icon-btn" data-sort-move="-1" data-sort-idx="${idx}" ${idx === 0 ? "disabled" : ""} aria-label="上移" title="上移"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-up preview-icon" aria-hidden="true"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg></button>
        <button type="button" class="editor-icon-btn" data-sort-move="1" data-sort-idx="${idx}" ${idx === editor.flow.length - 1 ? "disabled" : ""} aria-label="下移" title="下移"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-down preview-icon" aria-hidden="true"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg></button>
      </div>
    </div>`;
  }).join("");
  editor.sortPopoverList.querySelectorAll("[data-sort-move]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.sortIdx);
      const delta = Number(btn.dataset.sortMove);
      const target = idx + delta;
      if (target < 0 || target >= editor.flow.length) return;
      const [moved] = editor.flow.splice(idx, 1);
      editor.flow.splice(target, 0, moved);
      renderFlow();
      renderEditorPreview();
      renderSortPopover();
      markEditorDirty();
    });
  });
}

function renderInlineBlockEditor(flowIdx) {
  const block = editor.flow[flowIdx];
  if (!block) return null;
  const lang = editor.inlineEditLang === "en" ? "en" : "ja";
  const wrap = document.createElement("div");
  wrap.className = "editor-inline-editor";

  const head = `
    <div class="editor-inline-head">
      <div class="editor-inline-langs">
        <button type="button" class="editor-inline-lang${lang === "ja" ? " is-active" : ""}" data-inline-lang="ja">Ja</button>
        <button type="button" class="editor-inline-lang${lang === "en" ? " is-active" : ""}" data-inline-lang="en">En</button>
      </div>
      <div class="editor-inline-ops">
        ${block.kind === "dialogue" ? `<button type="button" class="editor-inline-btn" data-inline-add-line><svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-plus preview-icon" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg><span>加一句</span></button>` : ""}
        <button type="button" class="editor-inline-btn is-danger" data-inline-delete>删除</button>
        <button type="button" class="editor-inline-btn is-done" data-inline-done>完成</button>
      </div>
    </div>`;

  if (block.kind === "text") {
    const val = lang === "en" ? (block.textEn || "") : (block.textJa || "");
    wrap.innerHTML = `${head}<textarea class="editor-inline-textarea" rows="4" placeholder="${lang === "en" ? "输入英文段落…" : "输入日文段落…"}">${escapeHtml(val)}</textarea>`;
    const ta = wrap.querySelector("textarea");
    ta.addEventListener("input", () => {
      if (lang === "en") block.textEn = ta.value;
      else block.textJa = ta.value;
      renderFlow();
      markEditorDirty();
    });
  } else if (block.kind === "dialogue") {
    const lines = block.lines || [];
    wrap.innerHTML = `${head}<div class="editor-inline-lines">${lines.map((line, li) => `
      <div class="editor-inline-line">
        <select class="editor-inline-speaker" data-line-idx="${li}">
          <option value="sender"${line.speaker === "sender" ? " selected" : ""}>投稿者</option>
          <option value="editor"${line.speaker === "editor" ? " selected" : ""}>编者</option>
          <option value="none"${line.speaker === "none" ? " selected" : ""}>无</option>
        </select>
        <input type="text" class="editor-inline-input" data-line-idx="${li}" value="${escapeHtml(lang === "en" ? (line.en || "") : (line.ja || ""))}" placeholder="${lang === "en" ? "English…" : "日本語…"}" />
        <button type="button" class="editor-inline-del-line" data-del-line="${li}" aria-label="删除此句">×</button>
      </div>`).join("")}</div>`;
    wrap.querySelectorAll(".editor-inline-speaker").forEach((sel) => {
      sel.addEventListener("change", () => {
        lines[Number(sel.dataset.lineIdx)].speaker = sel.value;
        renderFlow();
        markEditorDirty();
      });
    });
    wrap.querySelectorAll(".editor-inline-input").forEach((inp) => {
      inp.addEventListener("input", () => {
        const li = Number(inp.dataset.lineIdx);
        if (lang === "en") lines[li].en = inp.value;
        else lines[li].ja = inp.value;
        renderFlow();
        markEditorDirty();
      });
    });
    wrap.querySelectorAll("[data-del-line]").forEach((btn) => {
      btn.addEventListener("click", () => {
        lines.splice(Number(btn.dataset.delLine), 1);
        renderFlow();
        renderEditorPreview();
        markEditorDirty();
      });
    });
  }

  wrap.querySelectorAll("[data-inline-lang]").forEach((btn) => {
    btn.addEventListener("click", () => {
      editor.inlineEditLang = btn.dataset.inlineLang;
      renderEditorPreview();
    });
  });
  wrap.querySelector("[data-inline-add-line]")?.addEventListener("click", () => {
    block.lines = block.lines || [];
    block.lines.push({ speaker: "sender", ja: "", en: "" });
    renderFlow();
    renderEditorPreview();
    markEditorDirty();
  });
  wrap.querySelector("[data-inline-delete]")?.addEventListener("click", () => {
    editor.flow.splice(flowIdx, 1);
    editor.inlineEditIdx = null;
    renderFlow();
    renderEditorPreview();
    markEditorDirty();
  });
  wrap.querySelector("[data-inline-done]")?.addEventListener("click", () => {
    editor.inlineEditIdx = null;
    renderEditorPreview();
  });
  return wrap;
}

function renderEditorPreview() {
  if (!state.editingId || !editor.previewInner) {
    return;
  }
  const item = buildPreviewDraft();
  const cover = (item.media || []).find((m) => m.role === "primary") || item.media?.[0];
  const coverFlowIdx = cover
    ? editor.flow.findIndex((b) => b.kind === "photo" && (b.file === cover.file || b.src === cover.src))
    : -1;
  editor.previewInner.innerHTML = `
    <header class="focus-header">${renderFocusHeader(item)}</header>
    ${cover
      ? `<div class="editor-preview-cover editor-preview-media-wrap"><img src="${escapeHtml(cover.src || item.image || "")}" alt="" /><div class="editor-preview-cover-overlay">${renderFocusInfo(item)}</div>${coverFlowIdx >= 0 ? previewMediaToolbarHtml(coverFlowIdx) : ""}</div>`
      : renderFocusInfo(item)}
    ${renderFocusArticle(item)}`;

  // 如果封面图对应的天气条渲染在正文开头，把它一并移到封面图左下角叠加层里（与真实详情页一致）
  const coverOverlay = editor.previewInner.querySelector(".editor-preview-cover-overlay");
  const firstWeather = editor.previewInner.querySelector(".focus-caption-inner > .weather-strip, .focus-caption-inner > .weather-timeline, .editor-preview-inner > .weather-strip, .editor-preview-inner > .weather-timeline");
  if (coverOverlay && firstWeather) {
    coverOverlay.appendChild(firstWeather);
  }

  // 给正文里的每张补充图片也挂上悬停工具条
  const nonCoverMediaIndices = editor.flow
    .map((b, i) => (b.kind === "photo" && i !== coverFlowIdx ? i : -1))
    .filter((i) => i >= 0);
  const inlineFigures = editor.previewInner.querySelectorAll("figure.focus-photo, .focus-inline-figure, .focus-media-block");
  if (coverFlowIdx >= 0 && editor.inlineMediaField?.idx === coverFlowIdx) {
    const coverWrap = editor.previewInner.querySelector(".editor-preview-cover");
    const metaBox = renderInlineMediaFieldEditor(coverFlowIdx, editor.inlineMediaField.field);
    if (coverWrap && metaBox) coverWrap.after(metaBox);
  }

  inlineFigures.forEach((fig, i) => {
    const fIdx = nonCoverMediaIndices[i];
    if (fIdx == null) return;
    const block = editor.flow[fIdx];
    fig.classList.add("editor-preview-media-wrap");
    if (block && block.showBorder === false) {
      fig.classList.add("is-png-preview");
    }
    fig.insertAdjacentHTML("beforeend", previewMediaToolbarHtml(fIdx));
    if (editor.inlineMediaField?.idx === fIdx) {
      const metaBox = renderInlineMediaFieldEditor(fIdx, editor.inlineMediaField.field);
      if (metaBox) fig.after(metaBox);
    }
  });

  // 给正文里的所有段落（含单块内多自然段）和对话挂上「点击原地编辑」能力
  const textFlowBlocks = editor.flow
    .map((b, i) => ({ block: b, idx: i }))
    .filter(({ block }) => block.kind === "text" || block.kind === "dialogue");
  const textNodes = Array.from(editor.previewInner.querySelectorAll(".item-story, .focus-dialogue"));
  let nodeCursor = 0;
  let renderedInline = false;
  for (const { block, idx: fIdx } of textFlowBlocks) {
    let expectedCount = 1;
    if (block.kind === "text") {
      const text = state.lang === "en" ? (block.textEn || block.textJa || "") : (block.textJa || block.textEn || "");
      const paras = String(text).split(/\n+/).map((s) => s.trim()).filter(Boolean);
      expectedCount = paras.length;
    } else if (block.kind === "dialogue") {
      const hasLines = (block.lines || []).some((l) => (l.ja || l.en || "").trim());
      expectedCount = hasLines ? 1 : 0;
    }
    if (expectedCount === 0) continue;
    const matchedNodes = textNodes.slice(nodeCursor, nodeCursor + expectedCount);
    nodeCursor += expectedCount;
    if (!matchedNodes.length) continue;
    if (editor.inlineEditIdx === fIdx) {
      const box = renderInlineBlockEditor(fIdx);
      if (box) {
        matchedNodes[0].replaceWith(box);
        for (let k = 1; k < matchedNodes.length; k += 1) {
          matchedNodes[k].remove();
        }
        renderedInline = true;
      }
    } else if (matchedNodes.length === 1) {
      matchedNodes[0].classList.add("editor-preview-editable");
      matchedNodes[0].dataset.previewFlowIdx = String(fIdx);
      matchedNodes[0].title = "点击原地编辑";
    } else {
      const groupWrap = document.createElement("div");
      groupWrap.className = "editor-preview-editable editor-preview-text-group";
      groupWrap.dataset.previewFlowIdx = String(fIdx);
      groupWrap.title = "点击原地编辑";
      matchedNodes[0].before(groupWrap);
      matchedNodes.forEach((node) => groupWrap.appendChild(node));
    }
  }
  // 如果是刚新增的空段落/空对话（预览里尚未渲染出节点），直接把原地编辑框追加到预览底部
  if (
    !renderedInline &&
    Number.isInteger(editor.inlineEditIdx) &&
    editor.flow[editor.inlineEditIdx] &&
    (editor.flow[editor.inlineEditIdx].kind === "text" || editor.flow[editor.inlineEditIdx].kind === "dialogue")
  ) {
    const box = renderInlineBlockEditor(editor.inlineEditIdx);
    if (box) {
      editor.previewInner.appendChild(box);
    }
  }

  if (editor.sortPopover && !editor.sortPopover.hidden) {
    renderSortPopover();
  }
}

const MEDIA_ROLE_LABELS = {
  supplement: "补充",
  detail: "细节",
  illustration: "插图",
};

// ---- Dialogue blocks (item 9 / T10) -----------------------------------------
// In the editor a dialogue is edited as a list of lines, each with a speaker
// (投稿者 / 編者, plus a "none" marker line like a date divider) and a bilingual
// ja/en body. On disk it stays the SAME text format as before — ja/en multiline
// strings with "投稿者：…" / "Sender: …" prefixes — so the detail page renderer
// (renderDialogueLines) and the build/api code don't change. We only parse on
// load and re-serialize on save.
const DIALOGUE_SPEAKERS = {
  sender: { ja: "投稿者", en: "Sender" },
  editor: { ja: "編者", en: "Editor" },
};

function dialogueSpeakerFromLabel(label) {
  const s = String(label || "").trim();
  if (/編|编|editor/i.test(s)) return "editor";
  if (/投稿|sender/i.test(s)) return "sender";
  return null;
}

// Split one language's multiline text into classified lines: speaker-prefixed
// lines become {speaker, body}; everything else (e.g. a "[2026.04.24]" marker)
// becomes a {speaker:"none", body} line.
function splitDialogueRaw(text) {
  return String(text || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^([^：:]{1,12})[：:]\s*(.*)$/);
      if (m) {
        const sp = dialogueSpeakerFromLabel(m[1]);
        if (sp) return { speaker: sp, body: m[2] };
      }
      return { speaker: "none", body: line };
    });
}

// Pair the ja and en lines into structured {speaker, ja, en} entries. They are
// normally 1:1 in order, but one language can carry an extra marker line (the
// ja-only "[date]" divider) — a "none" line consumes only its own language so
// the rest stays aligned.
function parseDialogueLines(textJa, textEn) {
  const ja = splitDialogueRaw(textJa);
  const en = splitDialogueRaw(textEn);
  const lines = [];
  let i = 0;
  let j = 0;
  while (i < ja.length || j < en.length) {
    const a = ja[i];
    const b = en[j];
    if (a && a.speaker === "none" && (!b || b.speaker !== "none")) {
      lines.push({ speaker: "none", ja: a.body, en: "" });
      i += 1;
    } else if (b && b.speaker === "none" && (!a || a.speaker !== "none")) {
      lines.push({ speaker: "none", ja: "", en: b.body });
      j += 1;
    } else if (a && b) {
      lines.push({ speaker: a.speaker !== "none" ? a.speaker : b.speaker, ja: a.body, en: b.body });
      i += 1;
      j += 1;
    } else if (a) {
      lines.push({ speaker: a.speaker, ja: a.body, en: "" });
      i += 1;
    } else {
      lines.push({ speaker: b.speaker, ja: "", en: b.body });
      j += 1;
    }
  }
  if (!lines.length) {
    lines.push({ speaker: "sender", ja: "", en: "" });
  }
  return lines;
}

// Structured lines → the on-disk {ja, en} text (with speaker prefixes).
function serializeDialogueLines(lines) {
  const jaParts = [];
  const enParts = [];
  (lines || []).forEach((ln) => {
    const ja = (ln.ja || "").trim();
    const en = (ln.en || "").trim();
    if (ln.speaker === "none") {
      if (ja) jaParts.push(ja);
      if (en) enParts.push(en);
    } else {
      const lbl = DIALOGUE_SPEAKERS[ln.speaker] || DIALOGUE_SPEAKERS.sender;
      if (ja) jaParts.push(`${lbl.ja}：${ja}`);
      if (en) enParts.push(`${lbl.en}: ${en}`);
    }
  });
  return { ja: jaParts.join("\n"), en: enParts.join("\n") };
}

// The {ja, en} text for any text-like flow item (paragraph or dialogue).
function flowTextLike(item) {
  if (item.kind === "dialogue") {
    return serializeDialogueLines(item.lines);
  }
  return { ja: (item.textJa || "").trim(), en: (item.textEn || "").trim() };
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error("读取文件失败"));
    reader.readAsDataURL(file);
  });
}

// ---- Unified content flow: photos (cover + others) + text paragraphs --------

function photoItem(media) {
  return {
    kind: "photo",
    file: media.file || (media.src || "").split("/").pop() || "",
    id: media.id || "",
    role: media.role || "detail",
    title: media.title || "",
    // photoTime = the stored/EXIF time (shown as placeholder); timeOverride is
    // what the user types to replace it (item 15). Blank override keeps photoTime.
    photoTime: media.photoTime || "",
    timeOverride: "",
    thumb: media.thumb || media.src || "",
    src: media.src || "",
    crop: media.crop || null, // 用户 #8: non-destructive crop.
    // 每张图自己的天气 + 是否显示（主图默认显示，补充/细节默认不显示）。
    weather: media.weather || null,
    showWeather:
      typeof media.showWeather === "boolean" ? media.showWeather : (media.role || "detail") === "primary",
    ...(typeof media.showFileName === "boolean" ? { showFileName: media.showFileName } : {}),
    ...(typeof media.showTime === "boolean" ? { showTime: media.showTime } : {}),
  };
}

// Build the single ordered flow from a record's media + blocks: cover photo
// first, then the saved block order (text + non-cover photos), then any photos
// not yet placed.
function buildFlow(raw) {
  const media = Array.isArray(raw.media) ? raw.media : [];
  const mediaByFile = {};
  media.forEach((m) => {
    mediaByFile[m.file] = m;
  });
  const flow = [];
  const used = new Set();
  const primary = media.find((m) => m.role === "primary");
  if (primary) {
    flow.push(photoItem(primary));
    used.add(primary.file);
  }
  const blocks = Array.isArray(raw.blocks) ? raw.blocks : [];
  if (blocks.length) {
    blocks.forEach((b) => {
      if (b.type === "dialogue") {
        const t = b.text;
        const ja = t && typeof t === "object" ? t.ja || "" : t || "";
        const en = t && typeof t === "object" ? t.en || "" : "";
        flow.push({ kind: "dialogue", lines: parseDialogueLines(ja, en) });
      } else if (b.type === "text") {
        const t = b.text;
        flow.push({
          kind: "text",
          textJa: t && typeof t === "object" ? t.ja || "" : t || "",
          textEn: t && typeof t === "object" ? t.en || "" : "",
        });
      } else if (b.type === "photo" && mediaByFile[b.file] && !used.has(b.file)) {
        flow.push(photoItem(mediaByFile[b.file]));
        used.add(b.file);
      }
    });
  } else if (raw.story && raw.story.trim()) {
    raw.story
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((text) => flow.push({ kind: "text", textJa: text, textEn: "" }));
  }
  media.forEach((m) => {
    if (!used.has(m.file)) {
      flow.push(photoItem(m));
      used.add(m.file);
    }
  });
  editor.flow = flow;
}

function renderFlowTextBlock(item, row, moveButtons) {
  if (item.collapsed === undefined) {
    item.collapsed = true;
  }
  const collapsed = item.collapsed ? " is-collapsed" : "";
  const foldGlyph = item.collapsed ? "▸" : "▾";
  const readonlyAttr = item.collapsed ? " readonly" : "";
  const moreLabel = item.collapsed ? "more" : "收起";
  row.innerHTML = `
    <div class="editor-block-langs">
      <textarea class="editor-block-text-ja${collapsed}" placeholder="段落（日本語）"${readonlyAttr}>${escapeHtml(item.textJa || "")}</textarea>
      <textarea class="editor-block-text-en${collapsed}" placeholder="Paragraph (English)"${readonlyAttr}>${escapeHtml(item.textEn || "")}</textarea>
      <button type="button" class="editor-text-more-btn" data-fact="fold-text">${moreLabel}</button>
    </div>
    <div class="editor-block-buttons editor-block-buttons-vertical">
      <button type="button" data-fact="fold-text" title="折叠/展开">${foldGlyph}</button>
      ${moveButtons}
      <button type="button" data-fact="del-text" title="删除">✕</button>
    </div>`;
  row.querySelector(".editor-block-text-ja").addEventListener("input", (event) => {
    item.textJa = event.target.value;
  });
  row.querySelector(".editor-block-text-en").addEventListener("input", (event) => {
    item.textEn = event.target.value;
  });
}

function openDialogueModal(item, afterFlowEdit) {
  const overlay = document.createElement("div");
  overlay.className = "dlg-modal";
  const renderLines = () => {
    const body = overlay.querySelector(".dlg-modal-body");
    if (!body) return;
    body.innerHTML = item.lines
      .map(
        (ln, li) => `
      <div class="dlg-modal-line" data-li="${li}">
        <div class="dlg-modal-line-head">
          <select class="editor-dlg-speaker">
            <option value="sender" ${ln.speaker === "sender" ? "selected" : ""}>投稿者</option>
            <option value="editor" ${ln.speaker === "editor" ? "selected" : ""}>編者</option>
            <option value="none" ${ln.speaker === "none" ? "selected" : ""}>—（旁白）</option>
          </select>
          <div class="dlg-modal-line-actions">
            <button type="button" class="dlg-line-up" title="上移" ${li === 0 ? "disabled" : ""}>↑</button>
            <button type="button" class="dlg-line-down" title="下移" ${li === item.lines.length - 1 ? "disabled" : ""}>↓</button>
            ${item.lines.length > 1 ? `<button type="button" class="dlg-line-del" title="删除">✕</button>` : ""}
          </div>
        </div>
        <div class="dlg-modal-line-inputs">
          <textarea class="editor-dlg-ja" placeholder="日本語">${escapeHtml(ln.ja || "")}</textarea>
          <textarea class="editor-dlg-en" placeholder="English">${escapeHtml(ln.en || "")}</textarea>
        </div>
      </div>`,
      )
      .join("");
    body.querySelectorAll(".dlg-modal-line").forEach((lineEl, li) => {
      const ln = item.lines[li];
      lineEl.querySelector(".editor-dlg-speaker").addEventListener("change", (e) => {
        ln.speaker = e.target.value;
      });
      lineEl.querySelector(".editor-dlg-ja").addEventListener("input", (e) => {
        ln.ja = e.target.value;
      });
      lineEl.querySelector(".editor-dlg-en").addEventListener("input", (e) => {
        ln.en = e.target.value;
      });
      lineEl.querySelector(".dlg-line-up")?.addEventListener("click", () => {
        if (li > 0) {
          [item.lines[li - 1], item.lines[li]] = [item.lines[li], item.lines[li - 1]];
          renderLines();
        }
      });
      lineEl.querySelector(".dlg-line-down")?.addEventListener("click", () => {
        if (li < item.lines.length - 1) {
          [item.lines[li + 1], item.lines[li]] = [item.lines[li], item.lines[li + 1]];
          renderLines();
        }
      });
      lineEl.querySelector(".dlg-line-del")?.addEventListener("click", () => {
        if (item.lines.length > 1) {
          item.lines.splice(li, 1);
          renderLines();
        }
      });
    });
  };
  overlay.innerHTML = `
    <div class="dlg-modal-card" role="dialog" aria-label="编辑对话">
      <div class="dlg-modal-head">
        <span>编辑对话（共 ${item.lines.length} 句）</span>
        <div class="dlg-modal-head-actions">
          <button type="button" class="dlg-modal-add">＋ 添加一句</button>
          <button type="button" class="dlg-modal-done">完成</button>
        </div>
      </div>
      <div class="dlg-modal-body"></div>
    </div>`;
  document.body.appendChild(overlay);
  renderLines();
  const close = () => {
    overlay.remove();
    afterFlowEdit();
  };
  overlay.querySelector(".dlg-modal-add").addEventListener("click", () => {
    const lastReal = item.lines.findLast((l) => l.speaker !== "none");
    const next = lastReal && lastReal.speaker === "sender" ? "editor" : "sender";
    item.lines.push({ speaker: next, ja: "", en: "" });
    overlay.querySelector(".dlg-modal-head span").textContent = `编辑对话（共 ${item.lines.length} 句）`;
    renderLines();
  });
  overlay.querySelector(".dlg-modal-done").addEventListener("click", close);
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });
}

function renderFlowDialogueBlock(item, row, moveButtons, afterFlowEdit) {
  if (!Array.isArray(item.lines) || !item.lines.length) {
    item.lines = [{ speaker: "sender", ja: "", en: "" }];
  }
  const preview = item.lines
    .slice(0, 2)
    .map((ln) => `${ln.speaker === "editor" ? "編者" : ln.speaker === "sender" ? "投稿者" : "旁白"}: ${(ln.ja || ln.en || "（空白）").slice(0, 28)}`)
    .join(" / ");
  row.innerHTML = `
    <div class="editor-dlg-summary-card">
      <div class="editor-dlg-summary-head">
        <span class="editor-block-tag">对话 · ${item.lines.length} 句</span>
        <button type="button" class="editor-dlg-open-btn">编辑对话</button>
      </div>
      <div class="editor-dlg-summary-preview">${escapeHtml(preview)}</div>
    </div>
    <div class="editor-block-buttons editor-block-buttons-vertical">
      ${moveButtons}
      <button type="button" data-fact="del-text" title="删除整段">✕</button>
    </div>`;
  row.querySelector(".editor-dlg-open-btn").addEventListener("click", () => {
    openDialogueModal(item, afterFlowEdit);
  });
}

function renderFlowMediaBlock(item, row, moveButtons) {
  const isPrimary = item.role === "primary";
  const showFile = true;
  const showTitle = !isPrimary;
  const showTime = !isPrimary;
  const isImg = !isVideoFile(item.file);
  const hasWeather = Boolean(item.weather && item.weather.hourly && item.weather.hourly.length);
  const weatherControls = isVideoFile(item.file)
    ? ""
    : `<div class="editor-media-weather">
        <label class="editor-media-weather-show">
          <input type="checkbox" class="editor-media-weather-toggle"${item.showWeather ? " checked" : ""} />
          <span>显示天气</span>
          ${hasWeather ? `<span class="editor-weather-done">已获取</span>` : ""}
        </label>
      </div>`;
  const c = item.crop;
  const thumbCropStyle = isImg && c
    ? `object-position:${c.posX ?? 50}% ${c.posY ?? 50}%;transform:scale(${c.scale ?? 1});transform-origin:${c.posX ?? 50}% ${c.posY ?? 50}%;`
    : "";
  const mediaPreview = isVideoFile(item.file)
    ? `<video src="${escapeHtml(item.src || "")}" muted preload="metadata" playsinline disablepictureinpicture disableremoteplayback></video>`
    : `<img src="${escapeHtml(item.thumb || item.src || "")}" alt="" loading="lazy" style="${thumbCropStyle}" />`;
  const cropBtn = isImg
    ? `<button type="button" class="editor-media-crop editor-media-action-btn${c ? " is-active" : ""}" data-fact="crop" title="裁剪（不改原文件）"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/></svg><span>裁剪</span></button>`
    : "";
  const settingsOpen = Boolean(item._settingsOpen);
  const settingsBtn = `<button type="button" class="editor-media-settings-btn${settingsOpen ? " is-active" : ""}" data-fact="toggle-settings" title="图片设置" aria-expanded="${settingsOpen}"><svg viewBox="0 0 24 24" aria-hidden="true"><line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/></svg></button>`;

  if (isPrimary) {
    row.innerHTML = `
      <div class="editor-media-thumb">${mediaPreview}</div>
      <div class="editor-media-controls">
        <div class="editor-media-top">
          <span class="editor-media-badge">封面</span>
          <span class="editor-media-file" title="${escapeHtml(item.file || "")}">${escapeHtml(item.file || "")}</span>
          ${cropBtn ? `<div class="editor-media-toolbar">${settingsBtn}</div>` : ""}
        </div>
        ${cropBtn ? `<div class="editor-media-settings-bar"${settingsOpen ? "" : " hidden"}>${cropBtn}</div>` : ""}
        ${weatherControls}
      </div>`;
    return;
  }

  row.innerHTML = `
    <div class="editor-media-thumb">${mediaPreview}</div>
    <div class="editor-media-controls">
      <div class="editor-media-top">
        ${showFile ? `<span class="editor-media-file" title="${escapeHtml(item.file || "")}">${escapeHtml(item.file || "")}</span>` : ""}
        <div class="editor-media-toolbar">
          ${settingsBtn}
          ${moveButtons}
          <button type="button" class="editor-media-del" data-fact="del-photo" title="删除图片">✕</button>
        </div>
      </div>
      <div class="editor-media-settings-bar"${settingsOpen ? "" : " hidden"}>
        <button type="button" class="editor-media-action-btn" data-fact="primary" title="设为封面">★ 设为封面</button>
        ${cropBtn}
      </div>
      ${showTitle ? `<label class="editor-media-field">标题<input class="editor-flow-title" value="${escapeHtml(item.title || "")}" placeholder="默认则空白" /></label>` : ""}
      ${showTime ? `<label class="editor-media-field">时间<input class="editor-flow-time" value="${escapeHtml(item.timeOverride || "")}" placeholder="${escapeHtml(item.photoTime || "默认用照片EXIF")}" /></label>` : ""}
      ${weatherControls}
    </div>`;
  row.querySelector(".editor-flow-role")?.addEventListener("change", (event) => {
    item.role = event.target.value;
    renderFlow();
  });
  row.querySelector(".editor-flow-title")?.addEventListener("input", (event) => {
    item.title = event.target.value;
  });
  row.querySelector(".editor-flow-time")?.addEventListener("input", (event) => {
    item.timeOverride = event.target.value;
  });
}

function renderFlow() {
  const wrap = editor.flowList;
  if (!wrap) {
    return;
  }
  const flow = editor.flow || [];
  wrap.replaceChildren();
  if (!flow.length) {
    wrap.innerHTML = `<p class="editor-hint">还没有内容。点「＋ 上传图片」或「＋ 加段落」。</p>`;
    return;
  }
  flow.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = `editor-block editor-block-${item.kind}`;
    const moveButtons = `
      <button type="button" data-fact="up" title="上移" ${index === 0 ? "disabled" : ""}>↑</button>
      <button type="button" data-fact="down" title="下移" ${index === flow.length - 1 ? "disabled" : ""}>↓</button>`;

    if (item.kind === "text") {
      renderFlowTextBlock(item, row, moveButtons);
    } else if (item.kind === "dialogue") {
      renderFlowDialogueBlock(item, row, moveButtons, afterFlowEdit);
    } else {
      renderFlowMediaBlock(item, row, moveButtons);
    }

    // 「显示天气」勾选框（每张图各自一个）——勾选时若尚未获取天气，自动触发抓取。
    row.querySelector(".editor-media-weather-toggle")?.addEventListener("change", (event) => {
      item.showWeather = event.target.checked;
      markEditorDirty();
      renderEditorPreview();
      if (item.showWeather && !(item.weather && item.weather.hourly && item.weather.hourly.length)) {
        fetchWeatherForMedia(item.id);
      }
    });

    row.querySelectorAll("[data-fact]").forEach((btn) => {
      btn.addEventListener("click", () => onFlowAction(btn.dataset.fact, index));
    });
    wrap.appendChild(row);
  });
}

function onFlowAction(action, index) {
  const flow = editor.flow || [];
  const item = flow[index];
  if (!item) {
    return;
  }
  if (action === "up" && index > 0) {
    flow.splice(index - 1, 0, flow.splice(index, 1)[0]);
    afterFlowEdit();
  } else if (action === "down" && index < flow.length - 1) {
    flow.splice(index + 1, 0, flow.splice(index, 1)[0]);
    afterFlowEdit();
  } else if (action === "del-text") {
    flow.splice(index, 1);
    afterFlowEdit();
  } else if (action === "fold-text") {
    item.collapsed = !item.collapsed;
    renderFlow(); // local-only fold state; no need to mark dirty / re-preview
  } else if (action === "primary") {
    flow.forEach((entry) => {
      if (entry.kind === "photo" && entry.role === "primary") {
        entry.role = "detail";
      }
    });
    item.role = "primary";
    afterFlowEdit();
  } else if (action === "del-photo") {
    deleteMediaFile(item.file);
  } else if (action === "toggle-settings") {
    item._settingsOpen = !item._settingsOpen;
    renderFlow();
  } else if (action === "crop") {
    openCropModal(index);
  } else if (action === "weather") {
    fetchWeatherForMedia(item.id);
  }
}

// 用户 #8: non-destructive crop editor. Pick an aspect (原图/free + standard ratios),
// drag to pan, slider to zoom. Saves { aspect, scale, posX, posY, (ar for free) } onto
// the flow item — the original file is never touched; only the site display changes.
const CROP_ASPECT_OPTIONS = [
  ["free", "原图"],
  ["custom", "自由"],
  ["1:1", "1:1"],
  ["4:3", "4:3"],
  ["3:4", "3:4"],
  ["16:9", "16:9"],
  ["9:16", "9:16"],
];
function openCropModal(index) {
  const item = (editor.flow || [])[index];
  if (!item || isVideoFile(item.file)) {
    return;
  }
  const draft = item.crop
    ? { aspect: item.crop.aspect || "free", scale: item.crop.scale || 1, posX: item.crop.posX ?? 50, posY: item.crop.posY ?? 50 }
    : { aspect: "free", scale: 1, posX: 50, posY: 50 };
  // 用户 T4: 自由比例 remembers its chosen box ratio (w/h) across re-opens.
  let customAR = item.crop && item.crop.aspect === "custom" && Number.isFinite(item.crop.ar) ? item.crop.ar : null;
  const overlay = document.createElement("div");
  overlay.className = "crop-modal";
  overlay.innerHTML = `
    <div class="crop-modal-inner">
      <div class="crop-stage" id="crop-stage">
        <img class="crop-img" id="crop-img" src="${escapeHtml(item.src || item.thumb || "")}" alt="" draggable="false" />
        <span class="crop-resize-handle" id="crop-resize" aria-hidden="true" hidden></span>
      </div>
      <div class="crop-ratios">${CROP_ASPECT_OPTIONS.map(([v, l]) => `<button type="button" data-aspect="${v}">${l}</button>`).join("")}</div>
      <label class="crop-zoom-row">缩放<input type="range" class="crop-zoom" min="1" max="4" step="0.01" value="${draft.scale}"></label>
      <div class="crop-actions">
        <button type="button" class="crop-reset" aria-label="还原原图" title="还原原图"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-undo preview-icon" aria-hidden="true"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg></button>
        <button type="button" class="crop-cancel" aria-label="取消" title="取消"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x preview-icon" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
        <button type="button" class="crop-save" aria-label="保存" title="保存"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-save preview-icon" aria-hidden="true"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/></svg></button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const stage = overlay.querySelector("#crop-stage");
  const img = overlay.querySelector("#crop-img");
  const resizeHandle = overlay.querySelector("#crop-resize");
  let naturalAR = 1;
  let lastMax = { maxW: 360, maxH: 300 }; // remembered for the free-resize handle
  const apply = () => {
    const isCustom = draft.aspect === "custom";
    let arNum;
    if (isCustom) {
      arNum = customAR || naturalAR;
    } else if (draft.aspect !== "free") {
      const [w, h] = draft.aspect.split(":");
      arNum = Number(w) / Number(h);
    } else {
      arNum = naturalAR;
    }
    // Explicit px dims (not aspect-ratio) so a tall/wide crop always fits the box.
    const inner = overlay.querySelector(".crop-modal-inner");
    const maxW = Math.min((inner?.clientWidth || 360) - 32, 360);
    const maxH = window.innerHeight * 0.52;
    lastMax = { maxW, maxH };
    let W = maxW;
    let H = W / arNum;
    if (H > maxH) {
      H = maxH;
      W = H * arNum;
    }
    stage.style.width = `${Math.round(W)}px`;
    stage.style.height = `${Math.round(H)}px`;
    img.style.cssText = `width:100%;height:100%;object-fit:cover;object-position:${draft.posX}% ${draft.posY}%;transform:scale(${draft.scale});transform-origin:${draft.posX}% ${draft.posY}%;`;
    overlay.querySelectorAll("[data-aspect]").forEach((b) => b.classList.toggle("is-active", b.dataset.aspect === draft.aspect));
    // The free-resize corner handle only appears in 自由 mode.
    if (resizeHandle) {
      resizeHandle.hidden = !isCustom;
    }
    stage.classList.toggle("is-custom", isCustom);
  };
  const onReady = () => {
    naturalAR = (img.naturalWidth || 1) / (img.naturalHeight || 1);
    if (!customAR) {
      customAR = naturalAR; // 自由 starts from the image's own ratio
    }
    apply();
  };
  if (img.complete && img.naturalWidth) {
    onReady();
  } else {
    img.onload = onReady;
  }
  overlay.querySelectorAll("[data-aspect]").forEach((b) => b.addEventListener("click", () => {
    draft.aspect = b.dataset.aspect;
    apply();
  }));
  overlay.querySelector(".crop-zoom").addEventListener("input", (e) => {
    draft.scale = parseFloat(e.target.value);
    apply();
  });
  // 用户 T4: 自由 mode — drag the bottom-right handle to set an arbitrary crop-box
  // ratio. The box always refits the available area, so only the SHAPE follows the
  // drag (width vs height), keeping it on-screen.
  let resizing = null;
  resizeHandle?.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    e.preventDefault();
    const rect = stage.getBoundingClientRect();
    resizing = { left: rect.left, top: rect.top };
    resizeHandle.setPointerCapture(e.pointerId);
  });
  resizeHandle?.addEventListener("pointermove", (e) => {
    if (!resizing) {
      return;
    }
    const W = Math.max(60, Math.min(lastMax.maxW, e.clientX - resizing.left));
    const H = Math.max(60, Math.min(lastMax.maxH, e.clientY - resizing.top));
    customAR = W / H;
    draft.aspect = "custom";
    apply();
  });
  const endResize = (e) => {
    if (resizing) {
      resizing = null;
      resizeHandle.releasePointerCapture?.(e.pointerId);
    }
  };
  resizeHandle?.addEventListener("pointerup", endResize);
  resizeHandle?.addEventListener("pointercancel", endResize);
  let dragging = null;
  stage.addEventListener("pointerdown", (e) => {
    if (e.target === resizeHandle) {
      return; // the resize handle manages its own drag
    }
    dragging = { x: e.clientX, y: e.clientY, px: draft.posX, py: draft.posY };
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener("pointermove", (e) => {
    if (!dragging) {
      return;
    }
    const r = stage.getBoundingClientRect();
    const dx = ((e.clientX - dragging.x) / r.width) * 100;
    const dy = ((e.clientY - dragging.y) / r.height) * 100;
    draft.posX = Math.min(100, Math.max(0, dragging.px - dx));
    draft.posY = Math.min(100, Math.max(0, dragging.py - dy));
    apply();
  });
  const endDrag = () => {
    dragging = null;
  };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);
  const close = () => overlay.remove();
  overlay.querySelector(".crop-cancel").addEventListener("click", close);
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) {
      close();
    }
  });
  overlay.querySelector(".crop-reset").addEventListener("click", () => {
    item.crop = null;
    afterFlowEdit();
    close();
  });
  overlay.querySelector(".crop-save").addEventListener("click", () => {
    if (draft.aspect === "free" && draft.scale === 1 && draft.posX === 50 && draft.posY === 50) {
      item.crop = null;
    } else {
      const out = { aspect: draft.aspect, scale: draft.scale, posX: draft.posX, posY: draft.posY };
      if (draft.aspect === "free") {
        out.ar = naturalAR;
      } else if (draft.aspect === "custom") {
        out.ar = customAR || naturalAR; // 用户 T4: remember the free-form box ratio
      }
      item.crop = out;
    }
    afterFlowEdit();
    close();
  });
}

// Re-render the content list, mark unsaved (item 13) + refresh preview (item 10).
function afterFlowEdit() {
  renderFlow();
  markEditorDirty();
  renderEditorPreview();
}

function getEditorCountValue() {
  const value = editor.count?.value || "";
  if (value === "more") {
    const n = parseInt(editor.countCustom?.value, 10);
    return String(Number.isFinite(n) && n >= 3 ? Math.min(n, 99) : 3);
  }
  return value;
}

// Make the units draft length match the chosen count (1-99). Blank/"unknown"
// leaves it untouched (rendering handles the disabled state).
function syncUnitsToCount() {
  const n = Number(getEditorCountValue());
  if (!Number.isInteger(n) || n < 1) {
    return;
  }
  const draft = editor.unitsDraft;
  while (draft.length < n) {
    // New umbrellas default to a transparent long umbrella (the common case).
    draft.push({ color: "transparent", colorDetail: "", kind: "long umbrella", status: [], statusOther: "" });
  }
  draft.length = n;
  draft.forEach((unit) => {
    if (!Array.isArray(unit.status)) {
      unit.status = [];
    }
    if (typeof unit.statusOther !== "string") {
      unit.statusOther = "";
    }
  });
}

function formatUnitSummary(unit, index) {
  const parts = [`${index + 1}`];
  if (unit.color) parts.push(unit.color);
  if (unit.kind) parts.push(unit.kind);
  if (Array.isArray(unit.status) && unit.status.length) {
    parts.push(unit.status.join(", "));
  }
  return parts.join(" · ");
}

function renderEditorUnits() {
  const wrap = editor.unitsWrap;
  if (!wrap) {
    return;
  }
  wrap.replaceChildren();
  const value = getEditorCountValue();
  if (value === "") {
    wrap.innerHTML = `<p class="editor-hint">先选择数量</p>`;
    return;
  }
  if (value === "unknown") {
    wrap.innerHTML = `<p class="editor-hint">数量未知，暂不可填写属性</p>`;
    return;
  }
  editor.unitsDraft.forEach((unit, index) => {
    if (!Array.isArray(unit.status)) {
      unit.status = [];
    }
    const card = document.createElement("details");
    card.className = "editor-unit-card";
    const needDetail = COLOR_NEEDS_DETAIL.has(unit.color);
    const otherOn = unit.status.includes("other");
    card.innerHTML = `
      <summary class="editor-unit-summary">
        <span class="editor-unit-summary-text">${escapeHtml(formatUnitSummary(unit, index))}</span>
      </summary>
      <div class="editor-unit-body">
        <div class="editor-unit">
          <select class="unit-color">
            <option value="">颜色（未填）</option>
            ${UMBRELLA_COLOR_OPTIONS.map((o) => `<option value="${o.value}" ${unit.color === o.value ? "selected" : ""}>${o.value}</option>`).join("")}
          </select>
          <select class="unit-kind">
            <option value="">种类（未填）</option>
            ${UMBRELLA_KIND_OPTIONS.map((o) => `<option value="${o.value}" ${unit.kind === o.value ? "selected" : ""}>${o.value}</option>`).join("")}
          </select>
          <input class="unit-detail" placeholder="颜色说明（如 blue）" value="${escapeHtml(unit.colorDetail || "")}" ${needDetail ? "" : "hidden"} />
        </div>
        <div class="editor-unit-status-block">
          <div class="editor-unit-sublabel">状态</div>
          <div class="editor-status">
            ${UMBRELLA_STATUS_OPTIONS.map(
              (o) =>
                `<label class="editor-status-item"><span>${o.value}</span><input type="checkbox" value="${o.value}" ${unit.status.includes(o.value) ? "checked" : ""} ${otherOn && o.value !== "other" ? "disabled" : ""} /></label>`,
            ).join("")}
          </div>
          <input class="editor-status-other" placeholder="other 的说明" value="${escapeHtml(unit.statusOther || "")}" ${otherOn ? "" : "hidden"} />
        </div>
      </div>`;
    const summaryText = card.querySelector(".editor-unit-summary-text");
    const updateSummary = () => {
      summaryText.textContent = formatUnitSummary(unit, index);
    };
    const detailInput = card.querySelector(".unit-detail");
    card.querySelector(".unit-color").addEventListener("change", (event) => {
      unit.color = event.target.value;
      detailInput.hidden = !COLOR_NEEDS_DETAIL.has(unit.color);
      updateSummary();
    });
    card.querySelector(".unit-kind").addEventListener("change", (event) => {
      unit.kind = event.target.value;
      updateSummary();
    });
    detailInput.addEventListener("input", (event) => {
      unit.colorDetail = event.target.value;
    });
    const statusWrap = card.querySelector(".editor-status");
    const otherInput = card.querySelector(".editor-status-other");
    statusWrap.addEventListener("change", (event) => {
      onUnitStatusChange(unit, event, statusWrap, otherInput);
      updateSummary();
    });
    otherInput.addEventListener("input", (event) => {
      unit.statusOther = event.target.value;
    });
    wrap.appendChild(card);
  });
}

function collectUnitsForSave() {
  const n = Number(getEditorCountValue());
  if (!Number.isInteger(n) || n < 1) {
    return [];
  }
  return editor.unitsDraft.slice(0, n).map((unit) => ({
    color: unit.color || "",
    colorDetail: unit.colorDetail || "",
    kind: unit.kind || "",
    status: Array.isArray(unit.status) ? unit.status : [],
    statusOther: unit.statusOther || "",
  }));
}

// 状态已合并进每把伞的折叠卡片（renderEditorUnits），此处保留空函数兼容既有调用。
function renderEditorStatuses() {
  if (editor.statusesWrap) {
    const row = editor.statusesWrap.closest(".editor-row");
    if (row) row.hidden = true;
    editor.statusesWrap.replaceChildren();
  }
}

function onUnitStatusChange(unit, event, statusWrap, otherInput) {
  const box = event.target;
  if (box?.value === "other" && box.checked) {
    statusWrap.querySelectorAll('input[type="checkbox"]').forEach((b) => {
      if (b.value !== "other") {
        b.checked = false;
      }
    });
  } else if (box?.checked && box.value !== "other") {
    const otherBox = statusWrap.querySelector('input[value="other"]');
    if (otherBox) {
      otherBox.checked = false;
    }
  }
  const otherOn = !!statusWrap.querySelector('input[value="other"]')?.checked;
  statusWrap.querySelectorAll('input[type="checkbox"]').forEach((b) => {
    if (b.value !== "other") {
      b.disabled = otherOn;
    }
  });
  otherInput.hidden = !otherOn;
  unit.status = Array.from(statusWrap.querySelectorAll('input[type="checkbox"]:checked')).map((b) => b.value);
}

// ---- Cascading Japan address levels ----------------------------------------

function levelLabel(item) {
  return `${item.jp} ${item.en}`;
}

function fillDatalist(datalist, items) {
  // 用户 #2/#3: an "unknown" pick at every level (some contributed umbrellas can't
  // give an exact prefecture/city/ward), listed LAST at the bottom of the dropdown.
  // Picking it just stores "unknown" for that level; it matches no child, so deeper
  // levels stay hidden.
  datalist.innerHTML =
    items.map((item) => `<option value="${escapeHtml(levelLabel(item))}"></option>`).join("") +
    `<option value="unknown"></option>`;
}

async function loadAreas() {
  try {
    const response = await fetch("data/japan-areas.json", { cache: "force-cache" });
    const data = await response.json();
    const all = Array.isArray(data.prefectures) ? data.prefectures : [];
    // Float the most-used prefectures to the top, keep the rest in order.
    const priorityNames = ["Kyoto", "Tokyo", "Chiba", "Osaka"];
    const priority = priorityNames.map((en) => all.find((p) => p.en === en)).filter(Boolean);
    const rest = all.filter((p) => !priorityNames.includes(p.en));
    editor.areas = [...priority, ...rest];
    editor.prefByLabel = {};
    editor.areas.forEach((pref) => {
      editor.prefByLabel[levelLabel(pref)] = pref;
    });
    fillDatalist(editor.dl2, editor.areas);
  } catch (error) {
    console.error("加载日本地址数据失败", error);
    editor.areas = [];
    editor.prefByLabel = {};
  }
}

function onLevel1Change() {
  const mode = editor.lvl1.value;
  editor.lvlOther.hidden = mode !== "other";
  const japan = mode === "japan";
  editor.lvl2.hidden = !japan;
  if (!japan) {
    editor.lvl3.hidden = true;
    editor.lvl4.hidden = true;
    return;
  }
  // Re-show child levels that already have a valid selection.
  const pref = editor.prefByLabel?.[editor.lvl2.value];
  editor.lvl3.hidden = !pref;
  const city = editor.cityByLabel?.[editor.lvl3.value];
  editor.lvl4.hidden = !(city && city.wards.length);
}

function populateCities(pref) {
  editor.cityByLabel = {};
  if (pref) {
    pref.cities.forEach((city) => {
      editor.cityByLabel[levelLabel(city)] = city;
    });
    fillDatalist(editor.dl3, pref.cities);
    editor.lvl3.hidden = false;
  } else {
    editor.dl3.replaceChildren();
    editor.lvl3.hidden = true;
  }
}

function populateWards(city) {
  editor.wardByLabel = {};
  if (city && city.wards.length) {
    city.wards.forEach((ward) => {
      editor.wardByLabel[levelLabel(ward)] = ward;
    });
    fillDatalist(editor.dl4, city.wards);
    editor.lvl4.hidden = false;
  } else {
    editor.dl4.replaceChildren();
    editor.lvl4.hidden = true;
  }
}

// Picking a prefecture opens the city dropdown (empty) for the user to choose — it
// does NOT auto-pick a city. Auto-picking the first one silently fabricated a wrong
// value (e.g. Tokyo → "Chiyoda Ward" the user never chose), which looked like the
// next level was "stuck" and got saved as a wrong city (用户 bug).
function onLevel2Change() {
  const pref = editor.prefByLabel?.[editor.lvl2.value];
  editor.lvl3.value = "";
  editor.lvl4.value = "";
  populateCities(pref); // shows the (empty) city dropdown when a prefecture is set
  populateWards(null); // ward stays hidden until a city that has wards is picked
}

// Picking a city opens the ward dropdown (empty) only if that city has wards — it
// does NOT auto-pick a ward.
function onLevel3Change() {
  const city = editor.cityByLabel?.[editor.lvl3.value];
  editor.lvl4.value = "";
  populateWards(city);
}

// Populate the level controls from a record's stored locationLevels (romaji).
function hydrateLevels(raw) {
  const levels = Array.isArray(raw.locationLevels) ? raw.locationLevels : [];
  editor.lvl2.value = "";
  editor.lvl3.value = "";
  editor.lvl4.value = "";
  editor.lvlOther.value = "";

  const pref = (editor.areas || []).find((p) => p.en === levels[0]);
  if (levels.length === 1 && String(levels[0]).toLowerCase() === "unknown") {
    editor.lvl1.value = "unknown";
  } else if (pref) {
    editor.lvl1.value = "japan";
    editor.lvl2.value = levelLabel(pref);
    onLevel2Change();
    // A stored "unknown" at the city level (Tokyo → unknown) reloads as the literal
    // "unknown" pick; otherwise match the real city/ward.
    if (String(levels[1] || "").toLowerCase() === "unknown") {
      editor.lvl3.value = "unknown";
    } else {
      const city = pref.cities.find((c) => c.en === levels[1]);
      if (city) {
        editor.lvl3.value = levelLabel(city);
        onLevel3Change();
        if (String(levels[2] || "").toLowerCase() === "unknown") {
          editor.lvl4.value = "unknown";
        } else {
          const ward = city.wards.find((w) => w.en === levels[2]);
          if (ward) {
            editor.lvl4.value = levelLabel(ward);
          }
        }
      }
    }
  } else if (levels.length) {
    // Old / unmatched data → keep it as free "other" text.
    editor.lvl1.value = "other";
    editor.lvlOther.value = levels.join(", ");
  } else {
    editor.lvl1.value = "japan";
  }
  onLevel1Change();
}

// A level input reading literally "unknown" (the last option in every dropdown) is a
// real, saved value meaning "known this far, unsure below" — NOT dropped (用户: unknown
// 要能正常保存). A blank sub-level is simply omitted.
function isUnknownLevel(value) {
  return String(value || "").trim().toLowerCase() === "unknown";
}

function collectLevelsForSave() {
  const mode = editor.lvl1.value;
  if (mode === "unknown") {
    return ["unknown"];
  }
  if (mode === "other") {
    const text = editor.lvlOther.value.trim();
    return text ? [text] : [];
  }
  const out = [];
  const v2 = editor.lvl2.value.trim();
  const pref = editor.prefByLabel?.[v2];
  if (pref) {
    out.push(pref.en);
    const v3 = editor.lvl3.value.trim();
    const city = editor.cityByLabel?.[v3];
    if (city) {
      out.push(city.en);
      const v4 = editor.lvl4.value.trim();
      const ward = editor.wardByLabel?.[v4];
      if (ward) {
        out.push(ward.en);
      } else if (!editor.lvl4.hidden && isUnknownLevel(v4)) {
        out.push("unknown"); // ward explicitly unknown
      }
    } else if (isUnknownLevel(v3)) {
      out.push("unknown"); // city explicitly unknown
    }
  } else if (isUnknownLevel(v2)) {
    out.push("unknown"); // prefecture explicitly unknown (same as lvl1 = Unknown)
  }
  return out;
}

function toggleEditMode() {
  state.editMode = !state.editMode;
  state.markerGroupExpanded.clear();
  stopMarkerGroupFocus();
  document.body.classList.toggle("edit-mode", state.editMode);
  editor.toggle.classList.toggle("is-active", state.editMode);
  editor.toggle.title = state.editMode ? "退出编辑" : "编辑模式";
  if (!state.editMode) state.workbenchOpen = false;
  syncEditorWorkbench();
  // The T8 map-style tuning panel only exists in edit mode.
  syncMapLayers();
  syncBlurAdjust(); // 模糊度 adjuster (edit mode only)
  syncWelcomeBlurAdjust(); // 欢迎页模糊 adjuster (edit mode only)
  syncEditHistory(); // 用户「修改记录」面板也只在编辑模式显示
  if (!state.editMode) {
    closeEditor();
  }
  render();
  // Entering edit mode while a point is open jumps straight into editing it.
  if (state.editMode) {
    const openId = state.selectedId || state.focusMarkerId;
    if (openId) {
      closeFocusMode();
      openEditor(openId);
    }
  }
}

// ---- 文案編集: edit the bilingual UI copy in data/texts.json (item 12) -------
// Local-only. Edits existing copy only (no "add paragraph" — paragraphs are kept
// in sync with what's already there, separated by a blank line in the textareas).

const textsEditor = { overlay: null, savedSnapshot: "" };

function snapshotEditorFields(overlay) {
  if (!overlay) return "";
  return JSON.stringify(Array.from(overlay.querySelectorAll("input:not([type=file]), textarea, select"), (input) => ({
    value: input.value,
    checked: input.type === "checkbox" || input.type === "radio" ? input.checked : undefined,
  })));
}

function confirmSaveEditorDraftOnClose(label, hasChanges) {
  return !hasChanges || window.confirm(`${label}有尚未保存的修改。\n点「确定」保存并关闭，点「取消」放弃修改并关闭。`);
}

function handleCopyParagraphEnter(event) {
  const field = event.target;
  if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229 ||
      event.altKey || event.ctrlKey || event.metaKey || !field.matches("textarea[data-texts-field]")) return;

  event.preventDefault();
  // Native insertion preserves the textarea's undo history where supported.
  if (document.execCommand?.("insertText", false, "\n\n")) return;
  field.setRangeText("\n\n", field.selectionStart, field.selectionEnd, "end");
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

function setupTextsEditor() {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "texts-toggle";
  // Reuse .editor-toggle so it's the exact same size/style as the 编辑模式 button
  // (icon-only, item 11).
  btn.className = "editor-toggle texts-toggle";
  btn.innerHTML = EDITOR_ICON_TEXTS;
  btn.title = "文案編集（类型说明文 / 统计页说明文，日英双语）";
  btn.setAttribute("aria-label", "文案編集");
  btn.addEventListener("click", openTextsEditor);
  (editor.toolbar || document.body).appendChild(btn);
}

// Paragraph array <-> textarea: paragraphs are separated by a blank line.
function parasToText(value) {
  return (Array.isArray(value) ? value : []).join("\n\n");
}
function textToParas(text) {
  return String(text || "")
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function openTextsEditor() {
  closeOtherWorkbenchTools("texts");
  if (!textsEditor.overlay) {
    buildTextsEditor();
  }
  fillTextsEditor();
  textsEditor.overlay.querySelectorAll("[data-texts-section-toggle]").forEach((button) => {
    const section = button.closest(".texts-section");
    section.classList.add("is-collapsed");
    button.setAttribute("aria-expanded", "false");
    button.innerHTML = `${renderChevronIcon(false)}<span>${button.textContent}</span>`;
  });
  textsEditor.savedSnapshot = snapshotEditorFields(textsEditor.overlay);
  showLeftPanelOverlay(textsEditor.overlay);
}

function closeTextsEditor() {
  if (textsEditor.overlay) {
    const action = draftCloseAction(
      snapshotEditorFields(textsEditor.overlay) !== textsEditor.savedSnapshot,
      confirmSaveEditorDraftOnClose("文案", snapshotEditorFields(textsEditor.overlay) !== textsEditor.savedSnapshot),
    );
    if (action === "save") {
      saveTextsEditor();
      return;
    }
    textsEditor.overlay.hidden = true;
  }
}

function buildTextsEditor() {
  const overlay = document.createElement("div");
  overlay.className = "texts-editor-overlay";
  overlay.hidden = true;

  // The type sections, in the same order as the stats cross-tab.
  const typeSections = STATS_TYPE_ORDER.map(
    (key) => `
      <fieldset class="texts-section is-collapsed" data-texts-type="${escapeHtml(key)}">
        <legend><button type="button" class="texts-section-toggle" data-texts-section-toggle aria-expanded="false">${renderChevronIcon(false)}<span>${escapeHtml(key)}</span></button></legend>
        <div class="texts-section-body">
          <label data-texts-lang="ja"><span>日本語</span><textarea data-texts-field="type-ja" rows="4"></textarea></label>
          <label data-texts-lang="en"><span>English</span><textarea data-texts-field="type-en" rows="4"></textarea></label>
        </div>
      </fieldset>`,
  ).join("");

  const langCycleOrder = [
    {
      mode: "both",
      title: "当前：双语（点击切换日语）",
      icon: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-languages preview-icon" aria-hidden="true"><path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></svg>`,
    },
    {
      mode: "ja",
      title: "当前：仅日语（点击切换英语）",
      icon: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-letter-j preview-icon" aria-hidden="true"><path d="M17 4v11a5 5 0 01-10 0"/></svg>`,
    },
    {
      mode: "en",
      title: "当前：仅英语（点击切换双语）",
      icon: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-letter-e preview-icon" aria-hidden="true"><path d="M18 4H7a1 1 0 00-1 1v14a1 1 0 001 1h11"/><path d="M6 12h8"/></svg>`,
    },
  ];

  overlay.innerHTML = `
    <div class="texts-editor texts-copy-editor" role="dialog" aria-label="文案編集" data-lang-mode="both">
      <header class="texts-editor-head marker-panel-head">
        <strong>文案</strong>
        <div class="marker-panel-actions"><button type="button" class="texts-lang-cycle" data-texts-lang-cycle title="${langCycleOrder[0].title}" aria-label="切换语言视图">${langCycleOrder[0].icon}</button><button type="button" class="texts-editor-save" aria-label="保存" title="保存"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-save preview-icon" aria-hidden="true"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/></svg></button><button type="button" class="texts-editor-close" aria-label="关闭" title="关闭"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x preview-icon" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></div>
      </header>
      <div class="texts-controls-wrap">
        <p class="texts-editor-hint">回车分段，Shift + 回车只换行。</p>
        <div class="texts-page-filter" role="tablist" aria-label="页面筛选">
          <button type="button" class="texts-page-tab is-active" data-texts-filter="welcome">Welcome</button>
          <button type="button" class="texts-page-tab" data-texts-filter="stats">Archive</button>
          <button type="button" class="texts-page-tab" data-texts-filter="type">Type</button>
          <button type="button" class="texts-page-tab" data-texts-filter="about">About</button>
        </div>
      </div>
      <div class="texts-editor-body">
        <section class="texts-page-group" data-texts-page="welcome">
          <fieldset class="texts-section" data-texts-welcome>
            <legend><button type="button" class="texts-section-toggle" data-texts-section-toggle aria-expanded="true">${renderChevronIcon(true)}<span>欢迎页简介</span></button></legend>
            <div class="texts-section-body">
              <label data-texts-lang="ja"><span>日本語</span><textarea data-texts-field="welcome-ja" rows="6"></textarea></label>
              <label data-texts-lang="en"><span>English</span><textarea data-texts-field="welcome-en" rows="6"></textarea></label>
            </div>
          </fieldset>
        </section>
        <section class="texts-page-group" data-texts-page="stats" hidden>
          <fieldset class="texts-section" data-texts-stats>
            <legend><button type="button" class="texts-section-toggle" data-texts-section-toggle aria-expanded="true">${renderChevronIcon(true)}<span>state own</span></button></legend>
            <div class="texts-section-body">
              <label data-texts-lang="ja"><span>日本語</span><textarea data-texts-field="stats-ja" rows="4"></textarea></label>
              <label data-texts-lang="en"><span>English</span><textarea data-texts-field="stats-en" rows="4"></textarea></label>
            </div>
          </fieldset>
        </section>
        <section class="texts-page-group" data-texts-page="type" hidden>
          <fieldset class="texts-section is-collapsed" data-texts-typeall>
            <legend><button type="button" class="texts-section-toggle" data-texts-section-toggle aria-expanded="false">${renderChevronIcon(false)}<span>type intro</span></button></legend>
            <div class="texts-section-body">
              <label data-texts-lang="ja"><span>日本語</span><textarea data-texts-field="typeall-ja" rows="4"></textarea></label>
              <label data-texts-lang="en"><span>English</span><textarea data-texts-field="typeall-en" rows="4"></textarea></label>
            </div>
          </fieldset>
          ${typeSections}
        </section>
        <section class="texts-page-group" data-texts-page="about" hidden>
          <fieldset class="texts-section is-collapsed" data-texts-about="section1">
            <legend><button type="button" class="texts-section-toggle" data-texts-section-toggle aria-expanded="false">${renderChevronIcon(false)}<span>観察のきっかけ</span></button></legend>
            <div class="texts-section-body">
              <label data-texts-lang="ja"><span>標題 日本語</span><input type="text" data-texts-field="about-title-ja" /></label>
              <label data-texts-lang="en"><span>Title English</span><input type="text" data-texts-field="about-title-en" /></label>
              <label data-texts-lang="ja"><span>本文 日本語</span><textarea data-texts-field="about-body-ja" rows="6"></textarea></label>
              <label data-texts-lang="en"><span>Body English</span><textarea data-texts-field="about-body-en" rows="6"></textarea></label>
            </div>
          </fieldset>
          <fieldset class="texts-section is-collapsed" data-texts-about="section2">
            <legend><button type="button" class="texts-section-toggle" data-texts-section-toggle aria-expanded="false">${renderChevronIcon(false)}<span>記録の作法</span></button></legend>
            <div class="texts-section-body">
              <label data-texts-lang="ja"><span>標題 日本語</span><input type="text" data-texts-field="about-title-ja" /></label>
              <label data-texts-lang="en"><span>Title English</span><input type="text" data-texts-field="about-title-en" /></label>
              <label data-texts-lang="ja"><span>本文 日本語</span><textarea data-texts-field="about-body-ja" rows="6"></textarea></label>
              <label data-texts-lang="en"><span>Body English</span><textarea data-texts-field="about-body-en" rows="6"></textarea></label>
            </div>
          </fieldset>
        </section>
      </div>
      
    </div>`;

  document.body.appendChild(overlay);
  textsEditor.overlay = overlay;
  overlay.addEventListener("keydown", handleCopyParagraphEnter);
  let langCycleIdx = 0;
  overlay.querySelector("[data-texts-lang-cycle]")?.addEventListener("click", (event) => {
    langCycleIdx = (langCycleIdx + 1) % langCycleOrder.length;
    const next = langCycleOrder[langCycleIdx];
    const dialog = overlay.querySelector(".texts-copy-editor");
    if (dialog) dialog.setAttribute("data-lang-mode", next.mode);
    event.currentTarget.innerHTML = next.icon;
    event.currentTarget.title = next.title;
  });
  overlay.querySelectorAll("[data-texts-filter]").forEach((tab) => {
    tab.addEventListener("click", () => {
      const filter = tab.getAttribute("data-texts-filter") || "all";
      overlay.querySelectorAll("[data-texts-filter]").forEach((t) => {
        t.classList.toggle("is-active", t === tab);
      });
      overlay.querySelectorAll(".texts-page-group").forEach((group) => {
        group.hidden = filter !== "all" && group.getAttribute("data-texts-page") !== filter;
      });
    });
  });

  overlay.querySelector(".texts-editor-close").addEventListener("click", closeTextsEditor);
  overlay.querySelector(".texts-editor-save").addEventListener("click", saveTextsEditor);
  overlay.querySelectorAll("[data-texts-section-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      const section = button.closest(".texts-section");
      const collapsed = section.classList.toggle("is-collapsed");
      if (!collapsed) {
        overlay.querySelectorAll(".texts-section:not(.is-collapsed)").forEach((other) => {
          if (other === section) return;
          other.classList.add("is-collapsed");
          const otherBtn = other.querySelector("[data-texts-section-toggle]");
          if (otherBtn) {
            otherBtn.setAttribute("aria-expanded", "false");
            otherBtn.innerHTML = `${renderChevronIcon(false)}<span>${otherBtn.textContent}</span>`;
          }
        });
      }
      button.setAttribute("aria-expanded", collapsed ? "false" : "true");
      button.innerHTML = `${renderChevronIcon(!collapsed)}<span>${button.textContent}</span>`;
    });
  });
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) {
      closeTextsEditor();
    }
  });
}

function fillTextsEditor() {
  const overlay = textsEditor.overlay;
  overlay.querySelector('[data-texts-field="welcome-ja"]').value = parasToText(ctx.TEXTS.welcomeIntro?.ja);
  overlay.querySelector('[data-texts-field="welcome-en"]').value = parasToText(ctx.TEXTS.welcomeIntro?.en);
  overlay.querySelector('[data-texts-field="stats-ja"]').value = ctx.TEXTS.statsIntro.ja || "";
  overlay.querySelector('[data-texts-field="stats-en"]').value = ctx.TEXTS.statsIntro.en || "";
  overlay.querySelector('[data-texts-field="typeall-ja"]').value = parasToText(ctx.TEXTS.typeAllIntro?.ja);
  overlay.querySelector('[data-texts-field="typeall-en"]').value = parasToText(ctx.TEXTS.typeAllIntro?.en);
  overlay.querySelectorAll("[data-texts-about]").forEach((section) => {
    const sec = (ctx.TEXTS.about || {})[section.dataset.textsAbout] || {};
    section.querySelector('[data-texts-field="about-title-ja"]').value = sec.titleJa || "";
    section.querySelector('[data-texts-field="about-title-en"]').value = sec.titleEn || "";
    section.querySelector('[data-texts-field="about-body-ja"]').value = parasToText(sec.bodyJa);
    section.querySelector('[data-texts-field="about-body-en"]').value = parasToText(sec.bodyEn);
  });
  overlay.querySelectorAll("[data-texts-type]").forEach((section) => {
    const key = section.dataset.textsType;
    const desc = ctx.TEXTS.typeDescriptions[key] || {};
    section.querySelector('[data-texts-field="type-ja"]').value = parasToText(desc.ja);
    section.querySelector('[data-texts-field="type-en"]').value = parasToText(desc.en);
  });
}

async function saveTextsEditor() {
  const overlay = textsEditor.overlay;
  const payload = {
    welcomeIntro: {
      ja: textToParas(overlay.querySelector('[data-texts-field="welcome-ja"]').value),
      en: textToParas(overlay.querySelector('[data-texts-field="welcome-en"]').value),
    },
    statsIntro: {
      ja: overlay.querySelector('[data-texts-field="stats-ja"]').value.trim(),
      en: overlay.querySelector('[data-texts-field="stats-en"]').value.trim(),
    },
    typeAllIntro: {
      ja: textToParas(overlay.querySelector('[data-texts-field="typeall-ja"]').value),
      en: textToParas(overlay.querySelector('[data-texts-field="typeall-en"]').value),
    },
    about: {},
    typeDescriptions: {},
  };
  overlay.querySelectorAll("[data-texts-about]").forEach((section) => {
    payload.about[section.dataset.textsAbout] = {
      titleJa: section.querySelector('[data-texts-field="about-title-ja"]').value.trim(),
      titleEn: section.querySelector('[data-texts-field="about-title-en"]').value.trim(),
      bodyJa: textToParas(section.querySelector('[data-texts-field="about-body-ja"]').value),
      bodyEn: textToParas(section.querySelector('[data-texts-field="about-body-en"]').value),
    };
  });
  overlay.querySelectorAll("[data-texts-type]").forEach((section) => {
    const key = section.dataset.textsType;
    payload.typeDescriptions[key] = {
      ja: textToParas(section.querySelector('[data-texts-field="type-ja"]').value),
      en: textToParas(section.querySelector('[data-texts-field="type-en"]').value),
    };
  });

  showEditorToast("保存中…");
  try {
    const result = await apiPost("/api/save-texts", payload);
    ctx.TEXTS = result.texts ?? { ...ctx.TEXTS, ...payload };
    textsEditor.savedSnapshot = snapshotEditorFields(overlay);
    renderAbout();
    render();
    closeTextsEditor();
    showEditorToast("文案已保存 ✓");
  } catch (error) {
    showEditorToast(`保存失败：${error.message}`, true);
  }
}

// ---- 视觉设定: 图标线宽 + 详情页正文字号/行距 (data/theme.json) --------------
// 本机专用。三个滑块，拖动即实时预览（改 :root 变量），保存后写回 data/theme.json，
// 线上/别人打开也吃这套值。范围钳制在 THEME_RANGES 内。
const themeEditor = {
  overlay: null,
  sampleMode: "text",
  sampleIndexByMode: { text: 0, dialogue: 0 },
  openedFocus: false,
};
const markerEditor = { overlay: null, draft: null, original: null };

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
const THEME_FIELDS = THEME_GROUPS.flatMap((g) => g.fields);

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
  const out = {};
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

function closeMarkerEditor() {
  if (markerEditor.overlay) {
    const changed = JSON.stringify(sanitizeMarkerSettings(markerDraft())) !== JSON.stringify(markerEditor.original || ctx.MARKER_SETTINGS);
    const action = draftCloseAction(changed, confirmSaveEditorDraftOnClose("标点设定", changed));
    if (action === "save") {
      saveMarkerEditor();
      return;
    }
    markerEditor.draft = sanitizeMarkerSettings(markerEditor.original || ctx.MARKER_SETTINGS);
    applyMarkerDraft();
    markerEditor.overlay.hidden = true;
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

const MARKER_EDITOR_CAT_LABELS = ["own", "o-t", "con", "c-t", "c-b"];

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

function getRawById(id) {
  return state.rawById?.get(id) || null;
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

function getEditorSource() {
  const checked = Array.from(editor.sourceRadios || []).find((radio) => radio.checked);
  return checked ? checked.value : "own";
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
    document.body.classList.add("editor-open");
    renderMarkerGroupSettingsControl();
  };

  if (editor.editingId && editor.dirty) {
    const save = window.confirm("这条记录有尚未保存的修改。\n点「确定」保存后切换，点「取消」放弃修改并切换。");
    if (!save) {
      editor.dirty = false;
      closeEditor({ force: true });
      open();
      return;
    }
    const recordId = editor.editingId;
    saveEditor().then(() => {
      if (!editor.dirty && editor.editingId === recordId) open();
    });
    return;
  }
  if (editor.editingId) closeEditor({ force: true });
  open();
}

function openEditor(id) {
  const raw = getRawById(id);
  if (!raw) {
    return;
  }
  state.editingId = id;
  editor.groupEditorId = null;
  editor.root?.classList.remove("is-group-editor");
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
  populateEditorMarkerGroupChoices(raw);
  populateCategorySelects();
  editor.category.value = categoryFolderOf(raw);
  syncFlagCheckbox(raw.editFlag || "");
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
  renderEditorStatuses();
  // Umbrella-details section: own → on+open by default; contributed → off+closed,
  // unless the record already carries umbrella data (then keep it on).
  const hasUmbrellaData = Boolean(raw.umbrellaCount) || (Array.isArray(raw.umbrellaUnits) && raw.umbrellaUnits.length > 0);
  const showUmbrella = hasUmbrellaData || submissionType !== "contributed";
  editor.umbrellaCheck.checked = showUmbrella;
  editor.umbrellaBody.hidden = !showUmbrella;
  buildFlow(raw);
  renderFlow();
  updateCoordReadout(raw);
  renderEditorPreview();
  if (editor.preview) editor.preview.scrollTop = 0;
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

function onEditorInput() {
  if (!state.editingId) {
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
      // Save, then close once it finishes.
      saveEditor().then(() => closeEditor({ force: true }));
      return;
    }
  }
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
  document.body.classList.remove("editor-open");
  syncMarkerDraggables();
  syncEditHistory(); // 用户 T4: history panel disappears with the drawer + preview
}

function syncEditingBadgeMarker() {
  if (editor.editingBadgeMarker) {
    editor.editingBadgeMarker.setMap(null);
    editor.editingBadgeMarker = null;
  }
}

function setOtherMarkersDimmedForDrag(activeId, dimmed) {
  state.markers.forEach((m, mid) => {
    if (mid === activeId) return;
    m.setOpacity(dimmed ? 0.25 : 1);
    m.setClickable(!dimmed);
  });
}

function syncMarkerDraggables() {
  syncEditingBadgeMarker();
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
  render();
  centerInEditorGap(coords);
  showEditorToast("已放到可见地图区，请拖动标记到准确位置后点保存");
}

async function saveEditor() {
  const id = state.editingId;
  if (!id) {
    return;
  }
  const payload = { id, locationCoordinates: editor.draftCoords };
  let createdMarkerGroupId = "";
  if (editor.groupToggle?.checked) {
    const selectedGroupId = editor.groupSelect?.value || "";
    if (selectedGroupId === "__create__") {
      const name = editor.groupName?.value.trim() || "";
      if (!name) {
        showEditorToast("先给新集合起个名字。", true);
        editor.groupName?.focus();
        return;
      }
      payload.markerGroupId = `group-${window.crypto?.randomUUID?.() || Date.now().toString(36)}`;
      payload.markerGroupName = name;
      createdMarkerGroupId = payload.markerGroupId;
    } else if (selectedGroupId) {
      const group = listMarkerGroups(state.umbrellas).find((entry) => entry.id === selectedGroupId);
      payload.markerGroupId = selectedGroupId;
      payload.markerGroupName = group?.name || "";
    } else {
      showEditorToast("请选择一个集合，或新建集合。", true);
      editor.groupSelect?.focus();
      return;
    }
  } else {
    payload.markerGroupId = "";
    payload.markerGroupName = "";
  }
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
    await ensureEditorRecordFolderForSource(id, payload.submissionType);
    const response = await fetch("/api/save-record", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) {
      throw new Error(result.error || `保存失败（${response.status}）`);
    }
    if (createdMarkerGroupId) {
      updateSiteMarkerGroupSettings(createdMarkerGroupId, {
        ...(editor.groupSettingsDraft || {}),
        name: { ja: editor.groupName?.value.trim() || "", en: "" },
      });
      persistSiteSettings();
    }
    // The dragged position is now persisted; drop the pending copy.
    delete state.pendingCoords[id];
    // 用户「修改记录」: log this edit (keeps the pre-edit snapshot for 撤回).
    recordEditHistory(id, "modify", { previous: result.previous, label: historyLabelFor(id, result.previous) });
    // Reload the freshly-rebuilt database and re-render with edit mode intact.
    state.umbrellas = await loadUmbrellaData();
    pruneEmptyMarkerGroupSettings();
    render();
    showEditorToast("已保存 ✓");
    openEditor(id);
  } catch (error) {
    showEditorToast(`保存失败：${error.message}`, true);
  } finally {
    saveButton.disabled = false;
    saveButton.classList.remove("is-saving");
    syncEditorDirtyState();
  }
}

async function ensureEditorRecordFolderForSource(id, source) {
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
  await saveEditor();
  if (state.editingId !== id) {
    return; // 保存失败或编辑器已关，别继续。
  }
  try {
    const result = await apiPost("/api/fetch-weather", { id, mediaId });
    state.umbrellas = await loadUmbrellaData();
    render();
    openEditor(id);
    const n = result?.weather?.hourly?.filter((h) => h.code !== null).length || 0;
    showEditorToast(`已获取天气 ✓（${n} 点）`);
  } catch (error) {
    showEditorToast(`获取天气失败：${error.message}`, true);
  }
}

async function apiPost(pathname, payload) {
  const response = await fetch(pathname, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) {
    throw new Error(result.error || `请求失败（${response.status}）`);
  }
  return result;
}

// 允许上传的格式（和后端 record-utils / editor-api 保持一致）。HEIC 等浏览器打不开的
// 一律拦下：前端先给友好提示，后端还会再兜底一次。
const ALLOWED_IMAGE_EXTS = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"];
const ALLOWED_VIDEO_EXTS = [".mp4", ".mov", ".webm", ".m4v"];
// <input accept> 用的字符串：明确列扩展名，别用 image/*（image/* 会放进 HEIC）。
const CREATE_ACCEPT = ALLOWED_IMAGE_EXTS.join(",");
const UPLOAD_ACCEPT = [...ALLOWED_IMAGE_EXTS, ...ALLOWED_VIDEO_EXTS].join(",");

function fileExt(name) {
  const m = /\.[a-z0-9]+$/i.exec(String(name || ""));
  return m ? m[0].toLowerCase() : "";
}
// 返回 null 表示可以传；否则返回一段中文错误提示。imageOnly=true 时只允许图片（新建主图用）。
function mediaFormatError(file, { imageOnly } = {}) {
  const ext = fileExt(file?.name);
  const ok = imageOnly
    ? ALLOWED_IMAGE_EXTS.includes(ext)
    : ALLOWED_IMAGE_EXTS.includes(ext) || ALLOWED_VIDEO_EXTS.includes(ext);
  if (ok) {
    return null;
  }
  const imgHint = "jpg / png / webp / gif / avif";
  return imageOnly
    ? `不支持的图片格式「${file?.name || ""}」，只能用 ${imgHint}（HEIC 等请先转成 jpg）。`
    : `不支持的格式「${file?.name || ""}」，图片用 ${imgHint}、视频用 mp4/mov/webm/m4v（HEIC 等请先转成 jpg）。`;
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
  showEditorToast("上传中…");
  try {
    for (const file of files) {
      const dataBase64 = await readFileAsDataUrl(file);
      await apiPost("/api/upload-image", { id, filename: file.name, dataBase64 });
    }
    state.umbrellas = await loadUmbrellaData();
    render();
    openEditor(id);
    showEditorToast("已上传 ✓");
  } catch (error) {
    showEditorToast(`上传失败：${error.message}`, true);
  }
}

async function deleteMediaFile(file) {
  const id = state.editingId;
  if (!id || !file) {
    return;
  }
  if (!window.confirm(`确定删除图片 ${file}？`)) {
    return;
  }
  try {
    await apiPost("/api/delete-image", { id, file });
    state.umbrellas = await loadUmbrellaData();
    render();
    openEditor(id);
    showEditorToast("已删除图片 ✓");
  } catch (error) {
    showEditorToast(`删除失败：${error.message}`, true);
  }
}

// Create a new record from a chosen image, placed at the current map center.
async function onCreateRecord(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) {
    return;
  }
  // 新建标点的主图必须能在网页显示，先拦下 HEIC 等格式（后端还会再兜底）。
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
    showEditorToast(
      result.fromExif
        ? "已新增标点 ✓ 照片自带定位，已落到真实位置"
        : "已新增标点 ✓，请拖动标记到准确位置",
    );
  } catch (error) {
    showEditorToast(`新增失败：${error.message}`, true);
  }
}

// ---- 投稿收件箱（仅本机）：拉 Google 表单投稿 → 审核/改信息/定坐标 → 增加为正式标点 ----

const inboxState = { modal: null, listEl: null, detailEl: null, submissions: [], currentKey: null, collapsed: new Set(), thumbCache: new Map() };

function buildInboxModal() {
  const modal = document.createElement("div");
  modal.className = "editor-inbox-modal";
  modal.hidden = true;
  modal.innerHTML = `
    <div class="editor-inbox-card" role="dialog" aria-label="投稿收件箱">
      <header class="editor-inbox-head">
        <div class="editor-inbox-head-left">
          <button type="button" class="editor-inbox-back editor-icon-btn" aria-label="返回列表" title="返回列表" hidden><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg></button>
          <strong class="editor-inbox-title">投稿收件箱</strong>
        </div>
        <div class="editor-inbox-head-actions">
          <button type="button" class="editor-inbox-refresh editor-icon-btn" aria-label="刷新" title="刷新"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M3 21v-5h5"/></svg></button>
          <button type="button" class="editor-inbox-close" aria-label="关闭"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x preview-icon" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
        </div>
      </header>
      <div class="editor-inbox-body">
        <div class="editor-inbox-list"></div>
        <div class="editor-inbox-detail"></div>
      </div>
    </div>`;
  document.body.appendChild(modal);
  inboxState.modal = modal;
  inboxState.cardEl = modal.querySelector(".editor-inbox-card");
  inboxState.backBtn = modal.querySelector(".editor-inbox-back");
  inboxState.titleEl = modal.querySelector(".editor-inbox-title");
  inboxState.listEl = modal.querySelector(".editor-inbox-list");
  inboxState.detailEl = modal.querySelector(".editor-inbox-detail");
  inboxState.backBtn.addEventListener("click", () => setInboxView("list"));
  modal.querySelector(".editor-inbox-close").addEventListener("click", closeInbox);
  modal.querySelector(".editor-inbox-refresh").addEventListener("click", loadInbox);
  modal.addEventListener("click", (event) => {
    if (event.target === modal) {
      closeInbox();
    }
  });
}

function openInbox() {
  closeOtherWorkbenchTools("inbox");
  if (!inboxState.modal) {
    buildInboxModal();
  }
  showLeftPanelOverlay(inboxState.modal);
  loadInbox();
}

function closeInbox() {
  if (inboxState.modal) {
    inboxState.modal.hidden = true;
  }
}

// ---- 已隐藏面板 / hidden-records panel (local-only) --------------------------
// 列出 filebox/hidden 里所有被隐藏的标点，每条一个「恢复显示」按钮：点了搬回原
// 分类 + rebuild，标点重新出现在地图/档案/统计/列表里。
const hiddenState = { modal: null, listEl: null, items: [] };

function buildHiddenModal() {
  const modal = document.createElement("div");
  modal.className = "editor-inbox-modal editor-hidden-modal";
  modal.hidden = true;
  modal.innerHTML = `
    <div class="editor-inbox-card editor-hidden-card" role="dialog" aria-label="已隐藏的标点">
      <header class="editor-inbox-head">
        <strong>已隐藏的标点</strong>
        <div class="editor-inbox-head-actions">
          <button type="button" class="editor-hidden-refresh editor-icon-btn" aria-label="刷新" title="刷新"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M3 21v-5h5"/></svg></button>
          <button type="button" class="editor-hidden-close" aria-label="关闭"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x preview-icon" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
        </div>
      </header>
      <div class="editor-hidden-body">
        <div class="editor-hidden-list"></div>
      </div>
    </div>`;
  document.body.appendChild(modal);
  hiddenState.modal = modal;
  hiddenState.listEl = modal.querySelector(".editor-hidden-list");
  modal.querySelector(".editor-hidden-close").addEventListener("click", closeHiddenPanel);
  modal.querySelector(".editor-hidden-refresh").addEventListener("click", loadHiddenList);
  modal.addEventListener("click", (event) => {
    if (event.target === modal) {
      closeHiddenPanel();
    }
  });
  hiddenState.listEl.addEventListener("click", (event) => {
    const img = event.target.closest?.("[data-hidden-photo]");
    if (img) {
      const src = img.getAttribute("data-hidden-photo");
      if (src) {
        const box = document.createElement("div");
        box.style.cssText =
          "position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,0.82);display:flex;align-items:center;justify-content:center;padding:24px;cursor:zoom-out;";
        box.innerHTML = `<img src="${escapeHtml(src)}" alt="" style="max-width:100%;max-height:100%;object-fit:contain;border-radius:6px;box-shadow:0 8px 32px rgba(0,0,0,0.4);" />`;
        box.addEventListener("click", () => box.remove());
        document.body.appendChild(box);
      }
      return;
    }
    const btn = event.target.closest(".editor-hidden-restore");
    if (btn) {
      unhideFromPanel(btn.dataset.rel);
    }
  });
}

function openHiddenPanel() {
  closeOtherWorkbenchTools("hidden");
  if (!hiddenState.modal) {
    buildHiddenModal();
  }
  showLeftPanelOverlay(hiddenState.modal);
  loadHiddenList();
}

function closeHiddenPanel() {
  if (hiddenState.modal) {
    hiddenState.modal.hidden = true;
  }
}

async function loadHiddenList() {
  hiddenState.listEl.innerHTML = `<p class="editor-inbox-empty">读取中…</p>`;
  try {
    const res = await apiPost("/api/hidden-list", {});
    hiddenState.items = res.items || [];
    renderHiddenList();
  } catch (error) {
    hiddenState.listEl.innerHTML = `<p class="editor-inbox-empty">读取失败：${escapeHtml(error.message)}</p>`;
  }
}

function renderHiddenList() {
  const items = hiddenState.items;
  if (!items.length) {
    hiddenState.listEl.innerHTML = `<p class="editor-inbox-empty">还没有隐藏任何标点。</p>`;
    return;
  }
  hiddenState.listEl.innerHTML = items
    .map((it) => {
      const label = it.title ? `${escapeHtml(it.id)}（${escapeHtml(it.title)}）` : escapeHtml(it.id);
      const sub = [it.category, it.time || it.date, it.locationText].filter(Boolean).map(escapeHtml).join(" · ");
      const thumb = it.photo
        ? `<img class="editor-hidden-thumb" src="${escapeHtml(it.photo)}" data-hidden-photo="${escapeHtml(it.photo)}" title="点击查看大图" alt="" loading="lazy" style="cursor:zoom-in" />`
        : `<span class="editor-hidden-thumb is-empty"></span>`;
      return `<div class="editor-hidden-item">
          ${thumb}
          <span class="editor-hidden-meta">
            <span class="editor-hidden-item-title">${label}</span>
            <span class="editor-hidden-item-sub">${sub || "&nbsp;"}</span>
          </span>
          <button type="button" class="editor-hidden-restore editor-icon-btn" data-rel="${escapeHtml(it.relDir)}" aria-label="恢复显示" title="恢复显示"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-folder-sync preview-icon" aria-hidden="true"><path d="M9 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v.5"/><path d="M12 10v4h4"/><path d="m12 14 1.535-1.605a5 5 0 0 1 8 1.5"/><path d="M22 22v-4h-4"/><path d="m22 18-1.535 1.605a5 5 0 0 1-8-1.5"/></svg></button>
        </div>`;
    })
    .join("");
}

async function unhideFromPanel(relDir) {
  if (!relDir) {
    return;
  }
  const target = hiddenState.items.find((it) => it.relDir === relDir);
  try {
    await apiPost("/api/unhide-record", { relDir });
    hiddenState.items = hiddenState.items.filter((it) => it.relDir !== relDir);
    renderHiddenList();
    state.umbrellas = await loadUmbrellaData();
    if (target?.id) {
      recordEditHistory(target.id, "unhide", {
        label: target.title ? `${target.id}（${target.title}）` : target.id,
      });
    }
    render();
    showEditorToast("已恢复显示 ✓");
  } catch (error) {
    showEditorToast(`恢复失败：${error.message}`, true);
  }
}

function setInboxView(mode, titleText) {
  const isDetail = mode === "detail";
  inboxState.cardEl?.classList.toggle("is-detail-view", isDetail);
  if (inboxState.backBtn) inboxState.backBtn.hidden = !isDetail;
  if (inboxState.titleEl) inboxState.titleEl.textContent = isDetail ? (titleText || "投稿详情") : "投稿收件箱";
}

async function loadInbox() {
  setInboxView("list");
  inboxState.listEl.innerHTML = `<p class="editor-inbox-empty">读取中…</p>`;
  inboxState.detailEl.replaceChildren();
  inboxState.currentKey = null;
  try {
    const res = await apiPost("/api/submissions/list", {});
    inboxState.submissions = res.submissions || [];
    renderInboxList();
  } catch (error) {
    inboxState.listEl.innerHTML = `<p class="editor-inbox-empty">读取失败：${escapeHtml(submissionReadErrorMessage(error.message))}</p>`;
  }
}

// 投稿时间戳 → 年月（分组用）/ 年月日（显示用）。Google 时间戳含「下午」等本地化词，
// new Date 认不了，所以直接正则抽前面的「四位年 + 月 + 日」。都抽不到就回退原文。
function inboxSubmissionDate(sub) {
  const raw = String(sub.timestamp || "").trim();
  const m = raw.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  if (m) {
    const mo = String(m[2]).padStart(2, "0");
    const day = String(m[3]).padStart(2, "0");
    return { month: `${m[1]}-${mo}`, ymd: `${m[1]}-${mo}-${day}` };
  }
  return { month: raw || "未知时间", ymd: raw || "?" };
}

function inboxSubmitterName(sub) {
  const s = (sub.submitter || "").trim();
  return s || "Anonymous";
}

function inboxItemHtml(s) {
  const badge = s.imported ? `<span class="editor-inbox-badge">已导入</span>` : "";
  const done = s.imported ? " is-imported" : "";
  const subParts = [inboxSubmitterName(s), inboxSubmissionDate(s).ymd, (s.location || "").trim()].filter(Boolean);
  const firstPhotoId = s.mainPhotoIds?.[0] || s.additionalPhotoIds?.[0] || "";
  const cachedSrc = firstPhotoId ? inboxState.thumbCache.get(firstPhotoId) : "";
  const thumbInner = cachedSrc
    ? `<img src="${escapeHtml(cachedSrc)}" alt="" />`
    : firstPhotoId
      ? `<span class="editor-inbox-thumb-ph"></span>`
      : `<span class="editor-inbox-thumb-ph">无图</span>`;
  return `<button type="button" class="editor-inbox-item${done}" data-key="${escapeHtml(s.rowKey)}">
      <span class="editor-inbox-item-thumb" data-inbox-thumb="${escapeHtml(firstPhotoId)}">${thumbInner}</span>
      <div class="editor-inbox-item-main">
        <span class="editor-inbox-item-title">${escapeHtml(s.folderId || "(待定 id)")}${badge}</span>
        <span class="editor-inbox-item-sub">${escapeHtml(subParts.join(" · "))}</span>
      </div>
      <span class="editor-inbox-item-arrow" aria-hidden="true">›</span>
    </button>`;
}

function renderInboxList() {
  const subs = inboxState.submissions;
  const listEl = inboxState.listEl;
  if (subs.length === 0) {
    listEl.innerHTML = `<p class="editor-inbox-empty">表单里还没有投稿。</p>`;
    return;
  }
  // 按投稿月份分组（用户 1.2），每组可折叠。
  const groups = new Map();
  subs.forEach((s) => {
    const key = inboxSubmissionDate(s).month;
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(s);
  });
  const collapsed = inboxState.collapsed;
  listEl.innerHTML = [...groups.entries()]
    .map(([month, items]) => {
      const isCollapsed = collapsed.has(month);
      return `<div class="editor-inbox-group${isCollapsed ? " is-collapsed" : ""}">
        <button type="button" class="editor-inbox-group-head" data-month="${escapeHtml(month)}">
          <span class="editor-inbox-group-caret">▾</span>
          <span class="editor-inbox-group-title">${escapeHtml(month)}</span>
          <span class="editor-inbox-group-count">${items.length}</span>
        </button>
        <div class="editor-inbox-group-body">${items.map(inboxItemHtml).join("")}</div>
      </div>`;
    })
    .join("");
  listEl.querySelectorAll(".editor-inbox-group-head").forEach((head) => {
    head.addEventListener("click", () => {
      const m = head.dataset.month;
      if (collapsed.has(m)) {
        collapsed.delete(m);
      } else {
        collapsed.add(m);
      }
      renderInboxList();
    });
  });
  listEl.querySelectorAll(".editor-inbox-item").forEach((btn) => {
    btn.addEventListener("click", () => openInboxDetail(btn.dataset.key));
  });
  listEl.querySelectorAll("[data-inbox-thumb]").forEach(async (slot) => {
    const fileId = slot.dataset.inboxThumb;
    if (!fileId || inboxState.thumbCache.has(fileId)) return;
    try {
      const res = await apiPost("/api/submissions/photo", { fileId });
      if (res?.dataUrl) {
        inboxState.thumbCache.set(fileId, res.dataUrl);
        slot.innerHTML = `<img src="${escapeHtml(res.dataUrl)}" alt="" />`;
      }
    } catch {
      // 忽略单张缩略图加载失败，详情页会单独提示
    }
  });
}

// 内容段落默认文字（和后端 buildBlocks 一致：观察/环境/追加メモ + 记忆天气）。
function inboxDefaultBlocksText(sub) {
  const parts = [];
  [sub.observation, sub.surroundings, sub.additionalNotes].forEach((t) => {
    if (t && t.trim()) {
      parts.push(t.trim());
    }
  });
  const w = (sub.weather || "").trim();
  if (w && !/覚えていない|don'?t remember/i.test(w)) {
    parts.push(`（投稿者记忆的天气 / Weather as recalled: ${w}）`);
  }
  return parts.join("\n\n");
}

// 收件箱右侧「只看信息、不编辑」（用户 1.3）。所有修改进编辑器做。
function openInboxDetail(key) {
  const sub = inboxState.submissions.find((s) => s.rowKey === key);
  if (!sub) {
    return;
  }
  inboxState.currentKey = key;
  renderInboxList();
  setInboxView("detail", sub.folderId || "投稿详情");
  const d = inboxState.detailEl;
  const content = inboxDefaultBlocksText(sub);
  const row = (label, val) =>
    val ? `<div class="editor-inbox-info-row"><dt>${label}</dt><dd>${escapeHtml(val)}</dd></div>` : "";
  d.innerHTML = `
    <div class="editor-inbox-photos"></div>
    <dl class="editor-inbox-info">
      ${row("文件夹 ID", sub.folderId || "(导入时生成)")}
      ${row("投稿者", inboxSubmitterName(sub))}
      ${row("投稿时间", inboxSubmissionDate(sub).ymd)}
      ${row("发现时间", sub.dateFound)}
      ${row("地点", sub.location)}
    </dl>
    ${
      content
        ? `<div class="editor-inbox-content"><dt>内容</dt><p>${escapeHtml(content).replace(/\n/g, "<br>")}</p></div>`
        : ""
    }
    <div class="editor-inbox-actions">
      <button type="button" class="ib-import">导入并编辑</button>
      <span class="ib-status"></span>
    </div>
    <p class="editor-inbox-hint">点击将生成待审核草稿并打开编辑器，主图若有 GPS 会自动定位。</p>`;

  // 主图若有 GPS，记下来当导入时的初始坐标（不再让用户手填）。
  const picked = { coords: null };
  renderInboxPhotos(sub, d.querySelector(".editor-inbox-photos"), (lat, lng) => {
    if (!picked.coords && Number.isFinite(lat) && Number.isFinite(lng)) {
      picked.coords = { lat, lng };
    }
  });

  const importBtn = d.querySelector(".ib-import");
  const status = d.querySelector(".ib-status");
  if (sub.imported) {
    importBtn.disabled = true;
    importBtn.textContent = "已导入";
    status.textContent = "这条已经导入过了。";
  }
  importBtn.addEventListener("click", () => doInboxImport(sub, d, picked));
}

async function renderInboxPhotos(sub, container, onMainCoords) {
  const ids = [...sub.mainPhotoIds, ...sub.additionalPhotoIds];
  container.innerHTML = ids.map(() => `<div class="editor-inbox-photo is-loading">加载中…</div>`).join("");
  const slots = container.querySelectorAll(".editor-inbox-photo");
  ids.forEach(async (fileId, i) => {
    const slot = slots[i];
    if (!slot) {
      return;
    }
    try {
      const res = await apiPost("/api/submissions/photo", { fileId });
      if (res.heic) {
        slot.className = "editor-inbox-photo is-heic";
        slot.innerHTML = `<span>HEIC 照片<br>浏览器打不开<br>EXIF 也读不了<br>导入后请手动转 jpg</span>`;
        return;
      }
      slot.className = "editor-inbox-photo";
      // 照片 + 它的 EXIF（拍摄时间 / GPS 坐标）。读不到就显示「无 EXIF」。
      const exif = res.exif || {};
      const gps = exif.coordinates;
      const hasGps = gps && Number.isFinite(gps.lat) && Number.isFinite(gps.lng);
      const parts = [];
      const inlineIco = (inner) =>
        `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width:1em;height:1em;vertical-align:-0.15em">${inner}</svg>`;
      if (exif.dateTime) {
        parts.push(`${inlineIco('<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>')} ${escapeHtml(exif.dateTime)}`);
      }
      if (hasGps) {
        parts.push(
          `${inlineIco('<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>')} ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}`,
        );
      }
      const metaHtml = parts.length
        ? `<div class="editor-inbox-photo-exif">${parts.join(" · ")}</div>`
        : `<div class="editor-inbox-photo-exif is-empty">无 EXIF</div>`;
      slot.innerHTML = `<img src="${res.dataUrl}" alt="" />${metaHtml}`;
      // 主图（第一张）的 GPS 回报给详情，导入时当初始坐标。
      if (hasGps && i === 0 && typeof onMainCoords === "function") {
        onMainCoords(gps.lat, gps.lng);
      }
    } catch {
      slot.className = "editor-inbox-photo is-error";
      slot.textContent = "加载失败";
    }
  });
}

async function doInboxImport(sub, d, picked) {
  const importBtn = d.querySelector(".ib-import");
  const status = d.querySelector(".ib-status");
  const coords = picked && picked.coords ? picked.coords : null;
  importBtn.disabled = true;
  status.textContent = "导入中…";
  try {
    // 只传 rowKey + 主图 GPS（若有）；署名/时间/地点/内容用投稿原值（后端回退），进编辑器再改。
    const res = await apiPost("/api/submissions/import", { rowKey: sub.rowKey, coords });
    sub.imported = true;
    // 刷新数据 → 关收件箱 → 直接打开完整编辑器继续改。
    state.umbrellas = await loadUmbrellaData();
    render();
    closeInbox();
    openEditor(res.id);
    switchToMapView();
    if (coords) {
      centerInEditorGap(coords);
    }
    const heicNote = res.heicCount ? `（${res.heicCount} 张 HEIC 待手动转 jpg）` : "";
    showEditorToast(`已导入草稿 ${res.id}，继续编辑吧 ✓${heicNote}`);
  } catch (error) {
    status.textContent = "导入失败：" + error.message;
    importBtn.disabled = false;
  }
}

// ---- Categories (the whole folder name = the type tag) ---------------------

function categoryFolderOf(item) {
  if (!item) {
    return "unknown";
  }
  return item.categoryGroup ? `${item.category}(${item.categoryGroup})` : item.category || "unknown";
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

function promptNewCategory() {
  const value = window.prompt("输入新分类（整串作为一个类型），例如 hookable(affordance) 或 unknown：");
  return value ? value.trim() : "";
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
  try {
    await apiPost("/api/move-record", { id, category });
    state.umbrellas = await loadUmbrellaData();
    render();
    openEditor(id);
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
    showEditorToast(color ? "已标记待改 ✓" : "已清除标记");
  } catch (error) {
    showEditorToast(`标记失败：${error.message}`, true);
  }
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

// ---- 修改记录 / edit history (local-only) -----------------------------------
// Records the last 50 markers the user created / modified / deleted, one entry per
// marker (newest first). Each entry keeps enough to fully UNDO that marker's
// changes: a modify keeps the raw pre-edit record (baseline) to write back; a
// create is undone by deleting the marker; a delete is undone by restoring the
// soft-deleted folder from filebox/.trash (trashKey). Stored in localStorage so it
// survives reloads. 全部只在本机编辑模式出现。
const EDIT_HISTORY_KEY = "fu-edit-history";
const EDIT_HISTORY_MAX = 50;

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

function historyLabelFor(id, rawOrRecord) {
  const t = rawOrRecord?.title;
  const title = t && typeof t === "object" ? t.ja || t.en : t;
  const dispId = (rawOrRecord?.displayId || "").trim() || id;
  return title ? `${dispId}（${title}）` : dispId;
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
      // and keep a "create" action as create (undo = delete). Just bump the time.
      existing.ts = ts;
      existing.label = label;
      if (existing.action === "modify" && !existing.baseline && extra.previous) {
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

const HISTORY_ACTION_LABELS = { create: "新增", modify: "修改", delete: "删除", hide: "隐藏", unhide: "恢复" };

function formatHistoryTime(ts) {
  const diff = Date.now() - ts;
  if (diff < 60000) return "刚刚";
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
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
  if (raw && hasCoordinates(raw) && state.googleReady) {
    switchToMapView();
    centerInEditorGap(raw.coordinates);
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
        const res = await fetch("/api/hidden-list");
        const data = await res.json();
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

function showEditorToast(message, isError = false) {
  let toast = document.querySelector(".editor-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "editor-toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.toggle("is-error", isError);
  toast.classList.add("is-visible");
  clearTimeout(showEditorToast.timer);
  showEditorToast.timer = setTimeout(() => toast.classList.remove("is-visible"), 2600);
}


  // 初始化本地编辑器 DOM 与服务端修改记录
  setupEditor();
  hydrateEditHistoryFromServer();

  const EDITOR_ESCAPE_HANDLERS = {
    "close-inbox": () => closeInbox(),
    "close-hidden": () => closeHiddenPanel(),
    "close-create": () => closeCreateDialog(),
    "close-marker-editor": () => closeMarkerEditor(),
    "close-theme-editor": () => closeThemeEditor(),
    "close-texts-editor": () => closeTextsEditor(),
    "close-blur-adjust": () => {
      state.blurAdjustOpen = false;
      stopBlurPreview();
      syncBlurAdjust();
    },
    "close-welcome-blur": () => {
      state.welcomeBlurOpen = false;
      syncWelcomeBlurAdjust();
    },
    "close-map-layers": () => {
      state.mapLayersOpen = false;
      syncMapLayers();
    },
    "close-group-picker": () => {
      editor.groupPickerCollapsed = true;
      syncEditorMarkerGroupControl();
    },
    "close-workbench": () => {
      state.workbenchOpen = false;
      syncEditorWorkbench();
    },
    "close-record-editor": () => closeEditor(),
    "leave-edit-mode": () => toggleEditMode(),
  };

  return {
    isReady() {
      return Boolean(editor.root);
    },
    openEditor(id) {
      openEditor(id);
    },
    openMarkerGroupEditor(groupId) {
      openMarkerGroupEditor(groupId);
    },
    closeOtherWorkbenchTools(keep) {
      closeOtherWorkbenchTools(keep);
    },
    syncWorkbenchDrawers() {
      if (editor.mapLayersDrawer) {
        editor.mapLayersDrawer.hidden = !state.mapLayersOpen;
      }
      if (editor.blurAdjustDrawer) {
        editor.blurAdjustDrawer.hidden = !state.blurAdjustOpen;
      }
      if (editor.welcomeBlurDrawer) {
        editor.welcomeBlurDrawer.hidden = !state.welcomeBlurOpen;
      }
    },
    onMarkerDragStart(id) {
      setOtherMarkersDimmedForDrag(id, true);
      if (editor.editingBadgeMarker) editor.editingBadgeMarker.setMap(null);
    },
    onMarkerDragEnd(id, coords) {
      setOtherMarkersDimmedForDrag(id, false);
      if (coords) {
        onMarkerDragged(id, coords);
      }
      syncEditingBadgeMarker();
    },
    syncEditingBadgeMarker() {
      syncEditingBadgeMarker();
    },
    renderMarkerGroupSettingsControl() {
      renderMarkerGroupSettingsControl();
    },
    handleSaveShortcut() {
      if (editor.dirty) {
        saveEditor();
      } else {
        showEditorToast("当前没有未保存的修改");
      }
    },
    handleEscape({ imageExpanded, navMenuOpen, focusMode }) {
      const action = editorEscapeAction({
        imageExpanded,
        navMenuOpen,
        inboxOpen: Boolean(inboxState.modal && !inboxState.modal.hidden),
        hiddenOpen: Boolean(hiddenState.modal && !hiddenState.modal.hidden),
        createOpen: Boolean(editor.createDialog && !editor.createDialog.hidden),
        markerEditorOpen: Boolean(markerEditor.overlay && !markerEditor.overlay.hidden),
        themeEditorOpen: Boolean(themeEditor.overlay && !themeEditor.overlay.hidden),
        textsEditorOpen: Boolean(textsEditor.overlay && !textsEditor.overlay.hidden),
        blurAdjustOpen: state.blurAdjustOpen,
        welcomeBlurOpen: state.welcomeBlurOpen,
        mapLayersOpen: state.mapLayersOpen,
        groupPickerOpen: Boolean(editor.groupPicker && !editor.groupPicker.hidden),
        workbenchOpen: state.workbenchOpen,
        recordEditorOpen: Boolean(state.editingId || editor.groupEditorId),
        editMode: IS_LOCAL && state.editMode,
        focusMode,
      });
      if (EDITOR_ESCAPE_HANDLERS[action]) {
        EDITOR_ESCAPE_HANDLERS[action]();
        return "handled";
      }
      return action;
    },
    saveSiteSettings(payload) {
      showEditorToast(autoSaveStatusMessage("saving"));
      clearTimeout(siteSettingsSaveTimer);
      siteSettingsSaveTimer = setTimeout(() => {
        apiPost("/api/save-site-settings", payload)
          .then(() => {
            if (ctx.SITE_SETTINGS) {
              ctx.SITE_SETTINGS.blur = { ...payload.blur };
            }
            showEditorToast(autoSaveStatusMessage("saved"));
          })
          .catch((error) => {
            console.error("save-site-settings failed", error);
            showEditorToast(autoSaveStatusMessage("error", error.message), true);
          });
      }, 600);
    },
  };
}
