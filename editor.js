import { createWorkbenchDrawer } from "./js/editor-panel-utils.js";
import { attachBubbleShape } from "./js/popover-bubble.js";
import {
  autoSaveStatusMessage,
  editorEscapeAction,
} from "./scripts/editor-feedback.mjs";
import { flowTextLike } from "./js/editor/dialogue-modal.mjs";
import { openCropModal } from "./js/editor/crop-modal.mjs";
import { createAreaLevelsController } from "./js/editor/area-levels.mjs";
import { createTextsEditorController } from "./js/editor/texts-editor.mjs";
import { createThemeEditorController } from "./js/editor/theme-editor.mjs";
import { createMarkerEditorController } from "./js/editor/marker-editor.mjs";
import { createInboxController } from "./js/editor/inbox.mjs";
import { createHiddenPanelController } from "./js/editor/hidden-panel.mjs";
import {
  historyLabelFor,
  createEditHistoryController,
} from "./js/editor/edit-history.mjs";
import { createCreateDialogController } from "./js/editor/create-dialog.mjs";
import { createEditorPreviewController } from "./js/editor/preview.mjs";
import { createFlowUnitsController } from "./js/editor/flow-units.mjs";
import { createRecordSwitcherController } from "./js/editor/record-switcher.mjs";
import { createGroupEditorController } from "./js/editor/group-editor.mjs";
import {
  CREATE_ACCEPT,
  UPLOAD_ACCEPT,
  readFileAsDataUrl,
  mediaFormatError,
  categoryFolderOf,
  promptNewCategory,
  createRecordActionsController,
} from "./js/editor/record-actions.mjs";
import { buildRecordDrawer } from "./js/editor/record-drawer.mjs";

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
    closeMarkerFilterMenu,
    syncMapLegendHint,
    syncMapLayers,
    persistSiteSettings,
    resetBlurSettings,
    stopBlurPreview,
    syncBlurAdjust,
    resetWelcomeBlurSettings,
    syncWelcomeBlurAdjust,
    filteredUmbrellas,
    render,
    renderArchive,
    renderMapMarkers,
    syncTopbarCollapse,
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
// 外部链接（Lucide external-link）图标 —— 本地工作台独立跳转入口右侧标识。
const EDITOR_ICON_EXTERNAL_LINK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-external-link" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>';

const {
  loadAreas,
  onLevel1Change,
  onLevel2Change,
  onLevel3Change,
  hydrateLevels,
  collectLevelsForSave,
} = createAreaLevelsController({ editor });

const {
  setup: setupHistoryPanel,
  hydrate: hydrateEditHistoryFromServer,
  record: recordEditHistory,
  sync: syncEditHistory,
} = createEditHistoryController({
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
});

const textsEditorCtl = createTextsEditorController({
  ctx,
  editor,
  STATS_TYPE_ORDER,
  EDITOR_ICON_TEXTS,
  renderChevronIcon,
  renderAbout,
  render,
  closeOtherWorkbenchTools,
  snapshotEditorFields,
  confirmSaveEditorDraftOnClose,
  apiPost,
  showEditorToast,
});

const themeEditorCtl = createThemeEditorController({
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
});

const markerEditorCtl = createMarkerEditorController({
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
});

const inboxCtl = createInboxController({
  state,
  loadUmbrellaData,
  render,
  openEditor,
  switchToMapView,
  centerInEditorGap,
  closeOtherWorkbenchTools,
  apiPost,
  showEditorToast,
});

const hiddenPanelCtl = createHiddenPanelController({
  state,
  loadUmbrellaData,
  render,
  recordEditHistory,
  closeOtherWorkbenchTools,
  apiPost,
  showEditorToast,
});

function refreshArchiveForEditFilter() {
  if (document.body.classList.contains("view-archive")) {
    state.archiveDirty = false;
    renderArchive?.();
  } else {
    state.archiveDirty = true;
  }
}

const recordSwitcherCtl = createRecordSwitcherController({
  state,
  isVideoFile,
  displayUmbrellaId,
  localize,
  openEditor,
  showEditorToast,
  attachBubbleShape,
  onFiltersChanged: () => {
    refreshArchiveForEditFilter();
    recordSwitcherCtl.syncActiveArchiveCard();
    syncTopbarCollapse?.();
  },
});

const {
  buildCreateDialog,
  openCreateDialog,
  closeCreateDialog,
  onCreateRecord,
} = createCreateDialogController({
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
});

const groupEditorCtl = createGroupEditorController({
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
  syncSwitcherBar: () => recordSwitcherCtl.syncBar(),
  syncEditHistory,
  discardPendingCoords,
  closeEditor,
  saveEditor,
  loadUmbrellaData,
  render,
  apiPost,
  showEditorToast,
});

const recordActionsCtl = createRecordActionsController({
  state,
  editor,
  escapeHtml,
  formatCategoryType,
  isContributedItem,
  getRawById,
  saveEditor: (...args) => saveEditor(...args),
  openEditor: (...args) => openEditor(...args),
  closeEditor: (...args) => closeEditor(...args),
  loadUmbrellaData,
  render,
  renderArchive,
  renderMapMarkers,
  filteredUmbrellas,
  historyLabelFor,
  recordEditHistory,
  onRecordFlagChanged: (id, flagged) => recordSwitcherCtl.onRecordFlagChanged(id, flagged),
  pruneEmptyMarkerGroupSettings: () => groupEditorCtl.pruneEmptySettings(),
  dissolveCurrentMarkerGroup: () => groupEditorCtl.dissolveCurrent(),
  apiPost,
  showEditorToast,
});

const {
  setup: setupPreviewPanel,
  renderEditorPreview,
} = createEditorPreviewController({
  state,
  editor,
  escapeHtml,
  formatLocationLevels,
  collectLevelsForSave,
  getEditorSource,
  renderFocusHeader,
  renderFocusInfo,
  renderFocusArticle,
  markEditorDirty,
  uploadAccept: UPLOAD_ACCEPT,
  onUploadImages: (event) => recordActionsCtl.onUploadImages(event),
  fetchWeatherForMedia: (mediaId) => recordActionsCtl.fetchWeatherForMedia(mediaId),
  openCropForIndex,
  deleteMediaFile: (file) => recordActionsCtl.deleteMediaFile(file),
  showEditorToast,
});

const {
  buildFlow,
  afterFlowEdit,
  getEditorCountValue,
  syncUnitsToCount,
  renderEditorUnits,
  collectUnitsForSave,
} = createFlowUnitsController({
  editor,
  COLOR_NEEDS_DETAIL,
  UMBRELLA_COLOR_OPTIONS,
  UMBRELLA_KIND_OPTIONS,
  UMBRELLA_STATUS_OPTIONS,
  escapeHtml,
  markEditorDirty,
  renderEditorPreview: () => renderEditorPreview(),
});

function openCropForIndex(index) {
  openCropModal((editor.flow || [])[index], { isVideoFile, afterFlowEdit });
}

function setupEditor() {
  // 底部工具栏仅在进入编辑模式后显示；编辑模式切换钮移至右上角紧贴比例尺下方。
  const toolbar = document.createElement("div");
  toolbar.className = "editor-toolbar";
  document.body.classList.add("is-local");
  document.body.appendChild(toolbar);
  editor.toolbar = toolbar;

  const cornerTools = document.createElement("div");
  cornerTools.className = "local-corner-tools";
  document.body.appendChild(cornerTools);
  editor.cornerTools = cornerTools;

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.id = "editor-toggle";
  toggle.className = "local-corner-edit-btn";
  toggle.innerHTML = EDITOR_ICON_EDIT;
  toggle.title = "编辑模式";
  toggle.setAttribute("aria-label", "编辑模式");
  toggle.setAttribute("aria-pressed", "false");
  toggle.addEventListener("click", toggleEditMode);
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

  textsEditorCtl.setup();
  themeEditorCtl.setup();
  markerEditorCtl.setup();
  recordSwitcherCtl.setup();

  buildRecordDrawer({
    state,
    editor,
    UMBRELLA_COUNT_OPTIONS,
    EDITOR_ICON_HIDE,
    setupGroupEditor: () => groupEditorCtl.setup(),
    onCategoryChange: (event) => recordActionsCtl.onCategoryChange(event),
    onFlagToggle: () => recordActionsCtl.onFlagToggle(),
    placeOnMapCenter,
    onLevel1Change,
    onLevel2Change,
    onLevel3Change,
    loadAreas,
    syncSourceVisibility,
    syncUnitsToCount,
    renderEditorUnits,
    closeEditor,
    saveEditor,
    apiPost,
    showEditorToast,
    collectLevelsForSave,
    getEditorCountValue,
    markEditorDirty,
    renderEditorPreview,
    deleteCurrentRecord: () => recordActionsCtl.deleteCurrentRecord(),
    hideCurrentRecord: () => recordActionsCtl.hideCurrentRecord(),
    renderMapMarkers,
    filteredUmbrellas,
    updateCoordReadout,
    getRawById,
    onEditorInput,
  });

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
  inboxButton.addEventListener("click", inboxCtl.open);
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
  hiddenButton.addEventListener("click", hiddenPanelCtl.open);
  toolbar.insertBefore(hiddenButton, addButton);
  editor.hiddenButton = hiddenButton;

  // 独立选书工作台快捷入口（仅本地工作台显示，点击新标签打开 /book-studio/）。
  const bookStudioButton = document.createElement("button");
  bookStudioButton.type = "button";
  bookStudioButton.id = "book-studio-btn";
  bookStudioButton.className = "editor-toggle book-studio-toggle";
  bookStudioButton.innerHTML = EDITOR_ICON_BOOK_STUDIO;
  bookStudioButton.title = "书籍选片（新标签页打开独立选书工作台）";
  bookStudioButton.setAttribute("aria-label", "书籍选片（新标签页打开）");
  bookStudioButton.addEventListener("click", () => {
    window.open("/book-studio/", "_blank", "noopener");
  });
  toolbar.appendChild(bookStudioButton);
  editor.bookStudioButton = bookStudioButton;

  setupEditorWorkbench();

  buildCreateDialog();
  recordActionsCtl.populateCategorySelects();
  setupPreviewPanel();
  setupHistoryPanel();

  // 右上角比例尺与超迷你编辑模式按钮上下贴合（仅本机 IS_LOCAL 存在）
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
  editor.cornerTools.appendChild(scale);
  editor.cornerTools.appendChild(editor.toggle);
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
  if (keep !== "inbox" && inboxCtl.isOpen()) {
    inboxCtl.close();
  }
  if (keep !== "hidden" && hiddenPanelCtl.isOpen()) {
    hiddenPanelCtl.close();
  }
  if (keep !== "texts" && textsEditorCtl.isOpen()) {
    textsEditorCtl.hide();
  }
  if (keep !== "theme" && themeEditorCtl.isOpen()) {
    themeEditorCtl.dismiss();
  }
  if (keep !== "marker" && markerEditorCtl.isOpen()) {
    markerEditorCtl.discardAndHide();
  }
}

function setupEditorWorkbench() {
  const controls = [
    ["#editor-inbox-btn", "投稿收件箱"],
    ["#editor-hidden-btn", "已隐藏标点"],
    ["#texts-toggle", "文案编辑"],
    ["#map-layers", "地图图层"],
    ["#blur-adjust", "聚焦模糊度"],
    ["#welcome-blur-adjust", "氛围设定"],
    ["#marker-settings-toggle", "标点样式"],
    ["#theme-toggle", "视觉设定"],
    ["#book-studio-btn", "书籍选片", { external: true }],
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
  controls.forEach(([selector, labelText, opts = {}]) => {
    const control = document.querySelector(selector);
    if (!control) return;
    const action = document.createElement("div");
    action.className = opts.external
      ? "editor-workbench-action is-external"
      : "editor-workbench-action";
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
    if (opts.external) {
      const extIcon = document.createElement("span");
      extIcon.className = "editor-workbench-external-icon";
      extIcon.setAttribute("aria-hidden", "true");
      extIcon.innerHTML = EDITOR_ICON_EXTERNAL_LINK;
      action.appendChild(extIcon);
    }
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

function toggleEditMode() {
  state.editMode = !state.editMode;
  closeMarkerFilterMenu?.();
  state.markerGroupExpanded.clear();
  stopMarkerGroupFocus();
  document.body.classList.toggle("edit-mode", state.editMode);
  syncMapLegendHint?.();
  editor.toggle.classList.toggle("is-active", state.editMode);
  editor.toggle.title = state.editMode ? "退出编辑" : "编辑模式";
  editor.toggle.setAttribute("aria-label", state.editMode ? "退出编辑" : "编辑模式");
  editor.toggle.setAttribute("aria-pressed", String(state.editMode));
  showEditorModeToast(state.editMode ? "进入编辑模式" : "退出编辑模式");
  if (!state.editMode) {
    state.workbenchOpen = false;
    closeOtherWorkbenchTools();
    closeCreateDialog();
  }
  syncEditorWorkbench();
  // The T8 map-style tuning panel only exists in edit mode.
  syncMapLayers();
  syncBlurAdjust(); // 模糊度 adjuster (edit mode only)
  syncWelcomeBlurAdjust(); // 欢迎页模糊 adjuster (edit mode only)
  syncEditHistory(); // 用户「修改记录」面板也只在编辑模式显示
  if (!state.editMode) {
    recordSwitcherCtl.clearFilters({ silent: true });
    closeEditor();
  }
  render();
  syncTopbarCollapse?.();
  // Entering edit mode while a point is open jumps straight into editing it.
  if (state.editMode) {
    const openId = state.selectedId || state.focusMarkerId;
    if (openId) {
      closeFocusMode();
      openEditor(openId);
    }
  }
}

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

function getRawById(id) {
  return state.rawById?.get(id) || null;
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

function getEditorSource() {
  const checked = Array.from(editor.sourceRadios || []).find((radio) => radio.checked);
  return checked ? checked.value : "own";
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

function showEditorModeToast(message) {
  let toast = document.querySelector(".editor-mode-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "editor-mode-toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(showEditorModeToast.timer);
  showEditorModeToast.timer = setTimeout(() => toast.classList.remove("is-visible"), 1500);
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
    "close-translate-modal": () => document.querySelector(".ed-translate-backdrop .ed-translate-close")?.click(),
    "close-crop-modal": () => document.querySelector(".crop-modal .crop-cancel")?.click(),
    "close-inbox": () => inboxCtl.close(),
    "close-hidden": () => hiddenPanelCtl.close(),
    "close-create": () => closeCreateDialog(),
    "close-marker-editor": () => markerEditorCtl.close(),
    "close-theme-editor": () => themeEditorCtl.close(),
    "close-texts-editor": () => textsEditorCtl.close(),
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
    "close-switcher-popover": () => recordSwitcherCtl.closePopovers(),
    "close-group-picker": () => groupEditorCtl.collapsePicker(),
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
    openEditor(id, opts) {
      openEditor(id, opts);
    },
    filterArchiveItems(items) {
      return recordSwitcherCtl.filterArchiveItems(items);
    },
    navigateByStep(delta, opts) {
      return recordSwitcherCtl.navigateByStep(delta, opts);
    },
    openMarkerGroupEditor(groupId) {
      groupEditorCtl.open(groupId);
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
    },
    onMarkerDragEnd(id, coords) {
      setOtherMarkersDimmedForDrag(id, false);
      if (coords) {
        onMarkerDragged(id, coords);
      }
    },
    renderMarkerGroupSettingsControl() {
      groupEditorCtl.renderSettings();
    },
    handleSaveShortcut() {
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
    },
    handleEscape({ imageExpanded, navMenuOpen, focusMode }) {
      const action = editorEscapeAction({
        imageExpanded,
        navMenuOpen,
        translateModalOpen: Boolean(document.querySelector(".ed-translate-backdrop")),
        cropModalOpen: Boolean(document.querySelector(".crop-modal")),
        inboxOpen: inboxCtl.isOpen(),
        hiddenOpen: hiddenPanelCtl.isOpen(),
        createOpen: Boolean(editor.createDialog && !editor.createDialog.hidden),
        markerEditorOpen: markerEditorCtl.isOpen(),
        themeEditorOpen: themeEditorCtl.isOpen(),
        textsEditorOpen: textsEditorCtl.isOpen(),
        blurAdjustOpen: state.blurAdjustOpen,
        welcomeBlurOpen: state.welcomeBlurOpen,
        mapLayersOpen: state.mapLayersOpen,
        switcherPopoverOpen: recordSwitcherCtl.isPopoverOpen(),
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
