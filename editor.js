import { createWorkbenchDrawer } from "./js/editor-panel-utils.js";
import { attachBubbleShape } from "./js/popover-bubble.js";
import {
  autoSaveStatusMessage,
  editorEscapeAction,
} from "./scripts/editor-feedback.mjs";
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
  promptNewCategory,
  createRecordActionsController,
} from "./js/editor/record-actions.mjs";
import { buildRecordDrawer } from "./js/editor/record-drawer.mjs";
import { createRecordSessionController } from "./js/editor/record-session.mjs";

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
  openEditor: (...args) => recordSessionCtl.openEditor(...args),
  closeEditor: (...args) => recordSessionCtl.closeEditor(...args),
  switchToMapView,
  centerInEditorGap: (...args) => recordSessionCtl.centerInEditorGap(...args),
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
  openEditor: (...args) => recordSessionCtl.openEditor(...args),
  switchToMapView,
  centerInEditorGap: (...args) => recordSessionCtl.centerInEditorGap(...args),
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
  openEditor: (...args) => recordSessionCtl.openEditor(...args),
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
  openEditor: (...args) => recordSessionCtl.openEditor(...args),
  switchToMapView,
  centerInEditorGap: (...args) => recordSessionCtl.centerInEditorGap(...args),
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
  discardPendingCoords: (...args) => recordSessionCtl.discardPendingCoords(...args),
  closeEditor: (...args) => recordSessionCtl.closeEditor(...args),
  saveEditor: (...args) => recordSessionCtl.saveEditor(...args),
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
  saveEditor: (...args) => recordSessionCtl.saveEditor(...args),
  openEditor: (...args) => recordSessionCtl.openEditor(...args),
  closeEditor: (...args) => recordSessionCtl.closeEditor(...args),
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
  getEditorSource: () => recordSessionCtl.getEditorSource(),
  renderFocusHeader,
  renderFocusInfo,
  renderFocusArticle,
  markEditorDirty: () => recordSessionCtl.markEditorDirty(),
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
  markEditorDirty: () => recordSessionCtl.markEditorDirty(),
  renderEditorPreview: () => renderEditorPreview(),
});

const recordSessionCtl = createRecordSessionController({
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
    placeOnMapCenter: () => recordSessionCtl.placeOnMapCenter(),
    onLevel1Change,
    onLevel2Change,
    onLevel3Change,
    loadAreas,
    syncSourceVisibility: () => recordSessionCtl.syncSourceVisibility(),
    syncUnitsToCount,
    renderEditorUnits,
    closeEditor: (...args) => recordSessionCtl.closeEditor(...args),
    saveEditor: (...args) => recordSessionCtl.saveEditor(...args),
    apiPost,
    showEditorToast,
    collectLevelsForSave,
    getEditorCountValue,
    markEditorDirty: () => recordSessionCtl.markEditorDirty(),
    renderEditorPreview,
    deleteCurrentRecord: () => recordActionsCtl.deleteCurrentRecord(),
    hideCurrentRecord: () => recordActionsCtl.hideCurrentRecord(),
    renderMapMarkers,
    filteredUmbrellas,
    updateCoordReadout: (raw) => recordSessionCtl.updateCoordReadout(raw),
    getRawById,
    onEditorInput: (event) => recordSessionCtl.onEditorInput(event),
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
    recordSessionCtl.closeEditor();
  }
  render();
  syncTopbarCollapse?.();
  // Entering edit mode while a point is open jumps straight into editing it.
  if (state.editMode) {
    const openId = state.selectedId || state.focusMarkerId;
    if (openId) {
      closeFocusMode();
      recordSessionCtl.openEditor(openId);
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
    "close-record-editor": () => recordSessionCtl.closeEditor(),
    "leave-edit-mode": () => toggleEditMode(),
  };

  return {
    isReady() {
      return Boolean(editor.root);
    },
    openEditor(id, opts) {
      recordSessionCtl.openEditor(id, opts);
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
      recordSessionCtl.setOtherMarkersDimmedForDrag(id, true);
    },
    onMarkerDragEnd(id, coords) {
      recordSessionCtl.setOtherMarkersDimmedForDrag(id, false);
      if (coords) {
        recordSessionCtl.onMarkerDragged(id, coords);
      }
    },
    renderMarkerGroupSettingsControl() {
      groupEditorCtl.renderSettings();
    },
    handleSaveShortcut() {
      recordSessionCtl.handleSaveShortcut();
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
