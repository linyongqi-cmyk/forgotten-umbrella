import { GOOGLE_MAPS_API_KEY } from "./config.js";
import { STATS_TYPE_ORDER, createStatsRenderer } from "./js/stats.mjs";
import { createFocusSheetController } from "./js/focus-sheet.mjs";
import { createMapLegendHintController } from "./js/map-legend-hint.mjs";
import { createMapSearchPopover } from "./js/search-popover.mjs";
import { BLUR_PARAM_BY_KEY, createBlurAdjustController } from "./js/blur-adjust.mjs";
import { renderChevronIcon, createArchiveRenderer } from "./js/archive.mjs";
import {
  hasCoordinates,
  formatCategoryType,
  formatLocationLevels,
  applyUnitInheritance,
  getTimeValue,
  escapeHtml,
} from "./js/record-format.mjs";
import {
  THEME_DEFAULTS,
  THEME_RANGES,
  MARKER_STATE_KEYS,
  MARKER_STATE_SHORT_LABELS,
  emptyTexts,
  loadTexts,
  loadSiteSettings,
  sanitizeMarkerSettings,
  loadMarkerSettings,
  clampThemeValue,
  sanitizeTheme,
  loadTheme,
  applyThemeToDocument,
  loadUmbrellaDataFromDisk,
} from "./js/data-loaders.mjs";
import {
  MARKER_COLORS,
  MARKER_CATEGORIES,
  isContributedItem,
  markerCategory,
  createMarkerIconController,
} from "./js/marker-icons.mjs";
import {
  MAP_LAYER_CATEGORIES,
  MAP_VIS_CYCLE,
  MAP_VIS_LABELS,
  createMapStylesController,
} from "./js/map-styles.mjs";
import {
  parseLooseDateParts,
  statsMonthKey,
  formatDateOnly,
  looseDateKey,
  createContributedArchiveRenderer,
} from "./js/contributed-archive.mjs";
import {
  isVideoFile,
  displayUmbrellaId,
  createFocusContentController,
} from "./js/focus-content.mjs";
import { createLightboxController } from "./js/lightbox.mjs";
import {
  COLOR_NEEDS_DETAIL,
  UMBRELLA_COLOR_OPTIONS,
  UMBRELLA_COUNT_OPTIONS,
  UMBRELLA_KIND_OPTIONS,
  UMBRELLA_STATUS_OPTIONS,
} from "./js/ui-constants.mjs";
import {
  getStoredLang,
  renderCopyParagraph,
  createTopbarAboutController,
} from "./js/topbar-about.mjs";
import { createGeoNavigationController } from "./js/geo-navigation.mjs";
import { createMapMarkersController } from "./js/map-markers.mjs";
import { easeInOutCubic, createMapCameraController } from "./js/map-camera.mjs";
import { createFocusModeController } from "./js/focus-mode.mjs";

const MOBILE_VIEWPORT_QUERY = "(max-width: 820px)";
function isMobileViewport() {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.(MOBILE_VIEWPORT_QUERY)?.matches);
}
import { attachBubbleShape } from "./js/popover-bubble.js";
import { sanitizeAutoMarkerClusterMaxZoom } from "./js/auto-marker-groups.mjs";
import {
  shouldHandleFallbackMarkerClick,
  shouldCollapseExpandedMarkerGroupOnZoom,
} from "./js/marker-groups.mjs";

const state = {
  umbrellas: [],
  selectedId: null,
  map: null,
  markers: new Map(),
  markerGroupMarkers: new Map(),
  autoMarkerGroupMarkers: new Map(),
  lastAutoClusterZoom: null,
  markerGroupExpanded: new Set(),
  markerGroupExpandedZoom: null,
  markerGroupBurstFrame: 0,
  markerGroupCollapsing: false,
  markerGroupCameraAnimating: false,
  markerGroupFocusId: null,
  markerGroupFocusPreview: false,
  markerGroupFocusCenter: null,
  markerVisualStates: new Map(),
  markerIconAnimations: new Map(),
  googleReady: false,
  googleMapsApiKey: GOOGLE_MAPS_API_KEY,
  focusMarkerId: null,
  focusPositionedId: null,
  suppressNextFit: false,
  // Zoom the entry animation should settle on（A=15 停原地 / B+C=15 移到最近伞 / D·EFG=13 东京）。
  entryTargetZoom: null,
  // 开站定位后要显示的一次性提示 key（sparse/outside/failed），null=不提示。进场动画结束时弹一次。
  entryNotice: null,
  cameraAnimationFrame: null,
  cameraAnimationId: 0,
  projectionOverlay: null,
  archiveMode: "statsFw",
  archiveStatsCompact: true,
  archiveSubfilter: "all",
  archiveOrder: "desc",
  archiveCollapsedGroups: new Set(),
  archiveOpenPlaceGroups: new Set(),
  archivePlaceSelectedKey: "",
  archivePlaceCollapsedKeys: new Set(),
  contributedPlaceSelectedKey: "",
  contributedPlaceCollapsedKeys: new Set(),
  mobileArchivePendingCardId: "",
  // 統計 cross-tab: 桌面端默认 columns=type / rows=object，手机端（<=820px）默认 columns=object / rows=type。
  statsX: isMobileViewport() ? "object" : "type",
  statsY: isMobileViewport() ? "type" : "object",
  statsScope: "own",
  // Contributed Archive (item 3): grid sort mode (submission/photo/location) or
  // the stats overview, plus the overview's own sort key/dir.
  contributedMode: "photo",
  contributedOrder: "desc",
  contribOverviewSortKey: "submitter",
  contribOverviewSortDir: "asc",
  // 統計 overview table (item 6): default order is by IMG name. date/type/area are
  // click-to-sort columns (asc/desc). object/state are single-value dropdown
  // filters opened from their header ("all" = no filter); overviewMenuOpen tracks
  // which dropdown is currently open.
  overviewSortKey: "img",
  overviewSortDir: "asc",
  overviewFilters: { object: "all", state: "all" },
  overviewMenuOpen: null,
  // Map view: a primary base (普通地图 roadmap ↔ 卫星 satellite) plus, when on
  // satellite, an extra toggle for text labels (satellite ↔ hybrid).
  mapBase: "satellite",
  mapLabels: false,
  // Map marker filter (item 6/15/16): which marker categories show.
  markerFilter: { "own-title": true, own: true, "contrib-story": true, contrib: true, "contrib-blurred": true },
  markerFilterOpen: false,
  // Map layers (T8): whole-category label/line on/off switches for the plain map.
  mapLayersOpen: false,
  workbenchOpen: false,
  mapCategoryState: null, // filled from defaults + localStorage on init (T8 dev tuning)
  // 模糊度 adjuster (v122 T1): live focus-blur params + panel state.
  blurAdjustOpen: false,
  blurSettings: null, // filled from defaults + localStorage lazily
  blurPreviewKind: null, // "normal" | "approx" while previewing, else null
  focusApproxLabelText: "",
  // Zoom the map had before the current focus opened — restored on exit (item 6).
  preFocusZoom: null,
  imageExpanded: false,
  focusMediaIndex: 0,
  // Media that can be enlarged (everything except illustrations) + which one is
  // currently shown in the expanded lightbox.
  focusMediaList: [],
  expandedIndex: 0,
  // Set just before a photo switch so the box morphs (FLIP) to the new size (#1).
  flipResize: false,
  imageZoom: 1,
  imagePanX: 0,
  imagePanY: 0,
  imageFrameWidth: 0,
  imageFrameHeight: 0,
  imageDragStart: null,
  ignoreFocusCloseUntil: 0,
  isFocusCameraAnimating: false,
  focusImageReadyFrame: 0,
  lang: "ja",
  editMode: false,
  editingId: null,
  pendingCoords: {},
  suppressMarkerClickUntil: 0,
  entryZoomPlayed: false,
};

// Fallback center when geolocation is denied / unavailable / outside Japan: Tokyo Station.
const DEFAULT_MAP_CENTER = { lat: 35.681236, lng: 139.767125 };
const DEFAULT_MAP_ZOOM = 15;
const MIN_MAP_ZOOM = 3;
// First entry into the map zooms in from a "whole main island" scale.
const ENTRY_START_ZOOM = 5;
const ENTRY_JAPAN_CENTER = { lat: 36.2, lng: 138.2 };
const ENTRY_ZOOM_ANIMATION_MS = 1600;

const els = {
  welcome: document.querySelector("#welcome-screen"),
  enterSite: document.querySelector("#enter-site"),
  welcomeGpsBtn: document.querySelector("#welcome-gps-btn"),
  focusImageFrame: document.querySelector(".focus-image-frame"),
  tabs: document.querySelectorAll(".tab"),
  views: document.querySelectorAll(".view"),
  mapCanvas: document.querySelector("#google-map"),
  mapMessage: document.querySelector("#map-message"),
  focusBlur: document.querySelector("#focus-blur"),
  focusApproxLabel: document.querySelector("#focus-approx-label"),
  focusGestureTip: document.querySelector("#focus-gesture-tip"),
  focusPanel: document.querySelector("#focus-image-panel"),
  focusImage: document.querySelector("#focus-image"),
  focusExpandedVideo: document.querySelector("#focus-expanded-video"),
  focusScroll: document.querySelector("#focus-scroll"),
  focusSheetHandle: document.querySelector("#focus-sheet-handle"),
  focusSheetClose: document.querySelector("#focus-sheet-close"),
  focusMobileBack: document.querySelector("#focus-mobile-back"),
  focusExpand: document.querySelector("#focus-expand"),
  focusScrollHint: document.querySelector("#focus-scroll-hint"),
  focusZoomHint: document.querySelector("#focus-zoom-hint"),
  focusCaption: document.querySelector("#focus-caption"),
  focusInfoBlock: document.querySelector("#focus-info-block"),
  focusHeader: document.querySelector("#focus-header"),
  focusClose: document.querySelector("#focus-close"),
  focusThumbs: document.querySelector("#focus-thumbs"),
  focusExpandedCaption: document.querySelector("#focus-expanded-caption"),
  focusLink: document.querySelector("#focus-link"),
  archiveContent: document.querySelector("#archive-content"),
  contributedContent: document.querySelector("#contributed-content"),
  archiveOwnToolbar: document.querySelector("#archive-own-toolbar"),
  resultCount: document.querySelector("#result-count"),
  resetMap: document.querySelector("#reset-map"),
  mapTypeToggle: document.querySelector("#map-type-toggle"),
  mapTypeIco: document.querySelector(".map-type-ico"),
  locateMe: document.querySelector("#locate-me"),
  randomMarker: document.querySelector("#random-marker"),
  nearestMarker: document.querySelector("#nearest-marker"),
  mapFilter: document.querySelector("#map-filter"),
  mapFilterToggle: document.querySelector("#map-filter-toggle"),
  mapFilterPanel: document.querySelector("#map-filter-panel"),
  mapLegendHint: document.querySelector("#map-legend-hint"),
  mapLegendFilterToggle: document.querySelector("#map-legend-filter-toggle"),
  mapLayers: document.querySelector("#map-layers"),
  mapLayersToggle: document.querySelector("#map-layers-toggle"),
  mapLayersPanel: document.querySelector("#map-layers-panel"),
  blurAdjustToggle: document.querySelector("#blur-adjust-toggle"),
  blurAdjustPanel: document.querySelector("#blur-adjust-panel"),
  welcomeBlurToggle: document.querySelector("#welcome-blur-toggle"),
  welcomeBlurPanel: document.querySelector("#welcome-blur-panel"),
  statCount: document.querySelector("#stat-count"),
  statFieldwork: document.querySelector("#stat-fieldwork"),
  statSubmissions: document.querySelector("#stat-submissions"),
  mapView: document.querySelector("#map-view"),
  toggleList: document.querySelector("#toggle-list"),
  archiveModeControls: document.querySelectorAll("[data-archive-mode]"),
  archiveSecondary: document.querySelector("#archive-secondary-row"),
  languageSwitcher: document.querySelector(".language-switcher"),
  languageToggle: document.querySelector("#language-toggle"),
  topbar: document.querySelector(".topbar"),
  navToggle: document.querySelector("#nav-toggle"),
};

// The editor only ever exists on the local machine. On the published
// (GitHub Pages) site this is false, so none of the editor UI is created and
// visitors never see an entry point.
const IS_LOCAL = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(location.hostname);
let localEditor = null;
let mapLegendHint = null;

function loadLocalEditorStyles() {
  if (document.querySelector("link[data-local-editor-css]")) return;
  const files = [
    "styles/editor/01-toolbar-forms.css?v=876",
    "styles/editor/02-panels-preview.css?v=876",
    "styles/editor/03-layout-skeleton.css?v=876",
    "styles/editor/04-cards-dock.css?v=876",
    "styles/editor/05-translate-modal.css?v=876",
    "styles/editor/06-record-switcher.css?v=876",
  ];
  for (const href of files) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.dataset.localEditorCss = "1";
    document.head.appendChild(link);
  }
}

function createEditorContext() {
  return {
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
    // 4 个可重新赋值的顶层 let（通过 getter/setter 保持与 app.js 闭包真源实时同步）
    get TEXTS() { return TEXTS; },
    set TEXTS(v) { TEXTS = v; },
    get MARKER_SETTINGS() { return MARKER_SETTINGS; },
    set MARKER_SETTINGS(v) {
      MARKER_SETTINGS = v;
      mapLegendHint?.render();
    },
    get THEME() { return THEME; },
    set THEME(v) { THEME = v; },
    get SITE_SETTINGS() { return SITE_SETTINGS; },
    set SITE_SETTINGS(v) { SITE_SETTINGS = v; },
    // 公共工具与前台渲染函数
    localize,
    renderAbout,
    sanitizeMarkerSettings,
    clampThemeValue,
    sanitizeTheme,
    applyTheme,
    loadUmbrellaData,
    syncMarkerFilter,
    closeMarkerFilterMenu: () => closeMarkerFilterMenu(),
    syncMapLegendHint: () => mapLegendHint?.onContextChange(),
    syncMapLayers,
    persistSiteSettings,
    resetBlurSettings,
    stopBlurPreview,
    syncBlurAdjust,
    resetWelcomeBlurSettings,
    syncWelcomeBlurAdjust,
    filteredUmbrellas,
    render,
    renderArchive: () => renderArchive(),
    renderMapMarkers,
    syncTopbarCollapse: () => syncTopbarCollapse(),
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
  };
}

async function init() {
  if (IS_LOCAL) {
    loadLocalEditorStyles();
  }
  state.lang = getStoredLang();
  // 五份独立数据/配置并行加载，减少手机端与慢网环境下的首屏等待往返次数。
  const [umbrellas, siteSettings, markerSettings, texts, theme] = await Promise.all([
    loadUmbrellaData(),
    loadSiteSettings(),
    loadMarkerSettings(),
    loadTexts(),
    loadTheme(),
  ]);
  state.umbrellas = umbrellas;
  SITE_SETTINGS = siteSettings;
  MARKER_SETTINGS = markerSettings;
  state.mapCategoryState = loadMapCategoryState();
  TEXTS = texts;
  THEME = theme;
  applyTheme(THEME);
  state.selectedId = null;

  renderWelcomeCopy();
  mapLegendHint = createMapLegendHintController({
    root: els.mapLegendHint,
    getLang: () => state.lang,
    getMarkerSettings: () => activeMarkerSettings(),
    getMarkerFilter: () => state.markerFilter,
    isMapViewActive: () => document.body.classList.contains("view-map"),
    isFocusMode: () => Boolean(els.mapView?.classList.contains("is-focus-mode")),
    isEntered: () => document.body.classList.contains("is-entered"),
    isEditMode: () => Boolean(
      state.editMode ||
      document.body.classList.contains("edit-mode") ||
      document.body.classList.contains("editor-open"),
    ),
    isAboutModalOpen: () => isAboutModalOpen(),
    escapeHtml,
  });
  mapLegendHint.render();
  bindEvents();
  applyLanguage();
  syncLanguageMenu();
  render();
  await initGoogleMap();
  render();
  if (IS_LOCAL) {
    const { initLocalEditor } = await import("./editor.js?v=876");
    localEditor = initLocalEditor(createEditorContext());
  }
  registerServiceWorker();
}

let TEXTS = emptyTexts();
let SITE_SETTINGS = null;
let MARKER_SETTINGS = null;
let THEME = { ...THEME_DEFAULTS };
// 任务6：手势参数的「已生效」副本。applyTheme 每次（含面板拖动预览）都会刷新它，
// 手势代码（applySheetDrag/releaseSheetDrag/…）直接读它，于是桌面拖滑块能实时改手感。
const sheetTuning = { ...THEME_DEFAULTS };

function applyTheme(theme) {
  applyThemeToDocument(theme, sheetTuning);
  updateMarkerIcons();
}

function loadUmbrellaData() {
  return loadUmbrellaDataFromDisk({ state, showMapMessage });
}

const mobileSheetQuery = window.matchMedia("(max-width: 820px)");

function bindEvents() {
  els.enterSite?.addEventListener("click", enterSite);
  els.welcomeGpsBtn?.addEventListener("click", requestWelcomeLocation);
  // Default landing view is the map (see #map-view.is-active in markup).
  document.body.classList.add("view-map");
  syncArchiveControls();

  bindNavigationEvents();

  // Map marker filter: non-edit mode uses the persistent bottom/left legend capsule;
  // edit mode reveals the original topbar filter button. Both toggle the same panel.
  const handleMarkerFilterToggle = (event) => {
    event.stopPropagation();
    closeNavMenu();
    closeMapSearchPopover();
    state.markerFilterOpen = !state.markerFilterOpen;
    syncMarkerFilter();
  };
  els.mapFilterToggle?.addEventListener("click", handleMarkerFilterToggle);
  els.mapLegendFilterToggle?.addEventListener("click", handleMarkerFilterToggle);
  els.mapFilterPanel?.addEventListener("click", (event) => {
    event.stopPropagation();
    const row = event.target.closest?.("[data-marker-cat]");
    if (!row) {
      return;
    }
    const cat = row.dataset.markerCat;
    state.markerFilter[cat] = !state.markerFilter[cat];
    row.classList.toggle("is-on", state.markerFilter[cat] !== false);
    mapLegendHint?.render();
    applyExpandedMarkerGroupAction({ type: "filter-change" });
    const visibleItems = filteredUmbrellas();
    renderMapMarkers(visibleItems);
    if (els.resultCount) {
      els.resultCount.textContent = `${visibleItems.length} item`;
    }
    updateNearestFabVisibility();
  });
  syncMarkerFilter();

  // Map layers (T8 dev tuning): one button (edit mode only) expands a panel of
  // per-category 自動/表示/淡化/隠す cycle + zoom threshold, for both maps.
  els.mapLayersToggle?.addEventListener("click", () => {
    closeMobileMapMenus();
    const next = !state.mapLayersOpen;
    if (next) localEditor?.closeOtherWorkbenchTools("map-layers");
    state.mapLayersOpen = next;
    syncMapLayers();
  });
  // 用户 T7: pick a category's visibility from a row of 4 single-select buttons
  // (自動/表示/淡化/隠す) instead of cycling one button.
  els.mapLayersPanel?.addEventListener("click", (event) => {
    const seg = event.target.closest?.("[data-map-set]");
    if (!seg) {
      return;
    }
    const key = seg.dataset.mapSet;
    const vis = seg.dataset.mapVis;
    if (!MAP_VIS_CYCLE.includes(vis)) {
      return;
    }
    const set = activeMapCategoryState();
    const cur = set[key] || { vis: "auto", zoom: "" };
    set[key] = { ...cur, vis };
    saveMapCategoryState();
    syncMapLayers();
    applyMapCategoryStyles();
  });
  // Per-category zoom threshold inputs (用户 #4: min = show from this zoom, max =
  // hide again past this zoom; blank = no limit on that side).
  els.mapLayersPanel?.addEventListener("input", (event) => {
    const clusterZoom = event.target.closest?.("[data-auto-cluster-zoom]");
    if (clusterZoom) {
      const enteredZoom = Number(clusterZoom.value);
      if (clusterZoom.value.trim() === "" || !Number.isFinite(enteredZoom) || enteredZoom < 3 || enteredZoom > 18) return;
      SITE_SETTINGS ||= { blur: null, mapLayers: null, markerGroups: {} };
      SITE_SETTINGS.autoMarkerClusterMaxZoom = sanitizeAutoMarkerClusterMaxZoom(clusterZoom.value);
      clusterZoom.value = String(SITE_SETTINGS.autoMarkerClusterMaxZoom);
      const thresholdNote = clusterZoom.closest(".auto-cluster-setting")?.querySelector("small");
      if (thresholdNote) thresholdNote.textContent = `≥ ${SITE_SETTINGS.autoMarkerClusterMaxZoom}`;
      state.lastAutoClusterZoom = null;
      renderMapMarkers(filteredUmbrellas());
      persistSiteSettings();
      return;
    }
    const input = event.target.closest?.("[data-map-zoom], [data-map-zoom-max]");
    if (!input) {
      return;
    }
    const isMax = input.dataset.mapZoomMax != null;
    const key = isMax ? input.dataset.mapZoomMax : input.dataset.mapZoom;
    const set = activeMapCategoryState();
    const cur = set[key] || { vis: "auto", zoom: "", zoomMax: "" };
    const v = input.value.trim();
    const num = v === "" ? "" : Number(v);
    set[key] = isMax ? { ...cur, zoomMax: num } : { ...cur, zoom: num };
    saveMapCategoryState();
    applyMapCategoryStyles();
  });
  syncMapLayers();

  // 用户 T1 (v123): a 模糊度 adjuster that is available outside edit mode too.
  // Opening the panel shows a live preview immediately; when a detail point is
  // already open the sliders tune the real focus overlay in place.
  els.blurAdjustToggle?.addEventListener("click", () => {
    closeMobileMapMenus();
    const next = !state.blurAdjustOpen;
    if (next) localEditor?.closeOtherWorkbenchTools("blur-adjust");
    state.blurAdjustOpen = next;
    if (!state.blurAdjustOpen) {
      stopBlurPreview();
    }
    syncBlurAdjust();
  });
  els.welcomeBlurToggle?.addEventListener("click", () => {
    closeMobileMapMenus();
    const next = !state.welcomeBlurOpen;
    if (next) localEditor?.closeOtherWorkbenchTools("welcome-blur");
    state.welcomeBlurOpen = next;
    syncWelcomeBlurAdjust();
  });
  els.welcomeBlurPanel?.addEventListener("click", (event) => {
    const toggle = event.target.closest?.("[data-welcome-preview-toggle]");
    if (!toggle) return;
    state.welcomePreviewActive = !state.welcomePreviewActive;
    syncWelcomeBlurAdjust();
  });
  els.welcomeBlurPanel?.addEventListener("input", (event) => {
    const input = event.target.closest?.("[data-blur-key], [data-blur-num]");
    if (!input) {
      return;
    }
    const isNum = input.hasAttribute("data-blur-num");
    const key = isNum ? input.dataset.blurNum : input.dataset.blurKey;
    const raw = Number(input.value);
    if (!Number.isFinite(raw)) {
      return;
    }
    const spec = BLUR_PARAM_BY_KEY[key];
    if (!spec) {
      return;
    }
    const val = Math.min(spec.max, Math.max(spec.min, raw));
    if (!state.blurSettings) {
      state.blurSettings = defaultBlurSettings();
    }
    state.blurSettings[key] = val;
    applyBlurSettings(state.blurSettings);
    const pairSel = isNum ? `[data-blur-key="${key}"]` : `[data-blur-num="${key}"]`;
    const pair = els.welcomeBlurPanel.querySelector(pairSel);
    if (pair && pair.value !== String(val)) {
      pair.value = String(val);
    }
  });
  els.blurAdjustPanel?.addEventListener("input", (event) => {
    const input = event.target.closest?.("[data-blur-key], [data-blur-num]");
    if (!input) {
      return;
    }
    const isNum = input.hasAttribute("data-blur-num");
    const key = isNum ? input.dataset.blurNum : input.dataset.blurKey;
    const raw = Number(input.value);
    if (!Number.isFinite(raw)) {
      return;
    }
    state.blurSettings[key] = raw;
    if (!els.mapView?.classList.contains("is-focus-mode")) {
      const param = BLUR_PARAM_BY_KEY[key];
      const desiredKind = param?.group === "normal" ? "normal" : "approx";
      if (state.blurPreviewKind !== desiredKind) {
        startBlurPreview(desiredKind);
      }
    }
    applyBlurSettings();
    const other = els.blurAdjustPanel.querySelector(isNum ? `[data-blur-key="${key}"]` : `[data-blur-num="${key}"]`);
    if (other) {
      other.value = String(raw);
    }
  });
  els.blurAdjustPanel?.addEventListener("click", (event) => {
    const preview = event.target.closest?.("[data-blur-preview]");
    if (preview) {
      if (els.mapView?.classList.contains("is-focus-mode")) {
        return;
      }
      startBlurPreview(preview.dataset.blurPreview);
    }
  });
  applyBlurSettings();
  syncBlurAdjust();

  els.resetMap?.addEventListener("click", () => {
    closeMobileMapMenus();
    state.selectedId = null;
    state.focusMarkerId = null;
    state.focusPositionedId = null;
    closeFocusMode();

    render();
    fitMapToItems(filteredUmbrellas());
  });

  els.toggleList?.addEventListener("click", (event) => {
    event.stopPropagation();
    closeMobileMapMenus();
    toggleMapSearchPopover();
  });
  els.focusImage?.addEventListener("click", (event) => {
    event.stopPropagation();
    if (isMobileSheet()) return;
    // Already expanded? a click there is just for panning — don't re-open.
    if (!state.imageExpanded) {
      openExpandedImage();
    }
  });
  // Magnifier hint (用户 #5): same action as clicking the photo — enlarge it.
  els.focusZoomHint?.addEventListener("click", (event) => {
    event.stopPropagation();
    if (isMobileSheet()) return;
    if (!state.imageExpanded) {
      openExpandedImage();
    }
  });
  els.focusImage?.addEventListener("load", () => {
    if (state.imageExpanded) {
      setExpandedImageFrame();
      updateExpandedImageTransform();
    } else {
      finalizeFocusImageLoad();
    }
  });
  // Keep the scroll hint in sync as the user scrolls the detail content (#5).
  els.focusScroll?.addEventListener("scroll", updateFocusScrollHint, { passive: true });
  // #9: once the enlarged video knows its dimensions, size the lightbox box to it.
  els.focusExpandedVideo?.addEventListener("loadedmetadata", () => {
    if (state.imageExpanded && !els.focusExpandedVideo.hidden) {
      setExpandedImageFrame();
      els.focusPanel?.classList.remove("is-media-sizing"); // #3: reveal once sized
    }
  });
  els.focusImage?.addEventListener("pointerdown", startExpandedImageDrag);
  document.addEventListener("pointermove", dragExpandedImage);
  document.addEventListener("pointerup", stopExpandedImageDrag);
  els.focusImage?.addEventListener("touchstart", startExpandedImagePinch, { passive: false });
  els.focusImage?.addEventListener("touchmove", moveExpandedImagePinch, { passive: false });
  els.focusImage?.addEventListener("touchend", endExpandedImagePinch);
  els.focusImage?.addEventListener("touchcancel", endExpandedImagePinch);
  els.focusPanel?.addEventListener("touchstart", blockMobileDetailPinch, { passive: false });
  els.focusPanel?.addEventListener("touchmove", blockMobileDetailPinch, { passive: false });
  els.focusPanel?.addEventListener("click", (event) => event.stopPropagation());
  els.focusClose?.addEventListener("click", () => closeFocusMode({ resetZoom: true }));
  els.focusSheetClose?.addEventListener("click", () => closeFocusMode({ resetZoom: true }));
  els.focusMobileBack?.addEventListener("click", () => closeFocusMode({ resetZoom: true }));
  // 手机端底部抽屉把手：单击（没拖动）在「半开 ↔ 全屏」两档间切换。拖动手势见 setupSheetGestures。
  els.focusSheetHandle?.addEventListener("click", () => {
    if (state.sheetJustDragged) return; // 刚拖完的一下不当点击
    const isFull = els.focusPanel?.classList.contains("is-sheet-full");
    // 任务2 方案A：短内容（peek 已能看全，is-focus-short）不给展开到全屏，只能停在 peek。
    if (!isFull && !sheetCanExpand()) return;
    setSheetState(isFull ? "peek" : "full");
    hideMobileFocusGestureTip();
  });
  // 手机端：地图被拖动/缩放后抽屉收起，点「展开」胶囊把它叫回来（重新居中标点 + 恢复模糊）。
  els.focusExpand?.addEventListener("click", () => {
    setFocusBlurSuppressed(false);
    setSheetState("peek");
    recenterFocusedMarker();
  });
  setupSheetGestures();
  setupMobileBrowserGestureGuards();
  setupMobileDoubleTapZoomGuard();
  els.focusLink?.addEventListener("click", (event) => {
    const anchor = event.target.closest?.("[data-link-id]");
    if (!anchor) {
      return;
    }
    event.preventDefault();
    const targetId = anchor.dataset.linkId;
    if (targetId) {
      selectUmbrella(targetId, { focus: true });
    }
  });
  els.focusBlur?.addEventListener("click", () => {
    // A swipe just switched images — don't also treat it as a close click.
    if (state.blurSwiped) {
      state.blurSwiped = false;
      return;
    }
    if (state.imageExpanded) {
      closeExpandedImage(true);
    }
  });
  els.focusPanel?.addEventListener("wheel", handleExpandedImageWheel, { passive: false });
  // Click a supplement/detail photo (or its magnifier hint) in the article to
  // enlarge it (#1/#12); click a video's big play button to start it muted (#7).
  els.focusCaption?.addEventListener("click", (event) => {
    const playBtn = event.target.closest?.(".focus-video-play");
    if (playBtn) {
      const fig = playBtn.closest(".focus-video-fig");
      const video = fig?.querySelector("video");
      if (video) {
        // Other videos stop; this one plays (muted — user unmutes via controls #7).
        pauseFocusVideos();
        fig.classList.add("is-playing");
        video.controls = true;
        video.play?.();
      }
      return;
    }
    const zoomTarget = event.target.closest?.("img[data-expandable], .focus-photo-zoom");
    if (!zoomTarget) {
      return;
    }
    if (isMobileSheet()) {
      event.preventDefault();
      return;
    }
    const file = zoomTarget.getAttribute("data-media-file");
    const index = (state.focusMediaList || []).findIndex((m) => m.file === file);
    if (index >= 0) {
      expandImageAt(index);
    }
  });
  // Side thumbnail rail in the expanded lightbox switches images (#13).
  els.focusThumbs?.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-thumb-index]");
    if (!button) {
      return;
    }
    showExpandedImageAt(Number(button.dataset.thumbIndex));
  });

  // #2c: a horizontal swipe over the blank area beside the enlarged image
  // switches photos; a plain click there still closes the lightbox.
  els.focusBlur?.addEventListener("pointerdown", startBlurSwipe);
  els.focusBlur?.addEventListener("pointerup", endBlurSwipe);

  els.mapTypeToggle?.addEventListener("click", () => {
    closeMobileMapMenus();
    cycleMapType();
  });
  els.locateMe?.addEventListener("click", () => {
    closeMobileMapMenus();
    goToMyLocation();
  });
  els.randomMarker?.addEventListener("click", () => {
    closeMobileMapMenus();
    goToRandomMarker();
  });
  els.nearestMarker?.addEventListener("click", () => {
    closeMobileMapMenus();
    goToNearestMarkerOnScreen();
  });

  // 新欢迎页已有独立的 Enter 胶囊按钮，桌面/触摸端统一点击按钮进入，避免小屏滑动阅读简介时误触。

  els.archiveModeControls.forEach((button) => {
    button.addEventListener("click", () => {
      const mode = button.dataset.archiveMode;
      if (mode === "statsMerged") {
        if (state.archiveMode !== "statsFw" && state.archiveMode !== "statsContrib") {
          state.archiveMode = "statsFw";
        }
      } else if (mode !== "time" || state.archiveMode !== "time") {
        state.archiveMode = mode;
        state.archiveSubfilter = "all";
        if (mode === "place") {
          state.archivePlaceSelectedKey = "all";
        }
      }
      syncArchiveControls();
      renderArchive();
    });
  });

  els.archiveSecondary?.addEventListener("click", (event) => {
    const timeOrderButton = event.target.closest?.("[data-archive-time-order]");
    if (timeOrderButton) {
      const nextOrder = timeOrderButton.dataset.archiveTimeOrder === "asc" ? "asc" : "desc";
      if (state.archiveOrder !== nextOrder) {
        state.archiveOrder = nextOrder;
        syncArchiveControls();
        renderArchive();
      }
      return;
    }
    const statsButton = event.target.closest?.("[data-archive-stats-sub]");
    if (statsButton) {
      const nextMode = statsButton.dataset.archiveStatsSub;
      if (nextMode === "statsFw" || nextMode === "statsContrib") {
        state.archiveMode = nextMode;
        syncArchiveControls();
        renderArchive();
      }
      return;
    }

    const button = event.target.closest?.("[data-archive-subfilter]");
    if (!button) {
      return;
    }

    state.archiveSubfilter = button.dataset.archiveSubfilter;
    renderArchive();
  });

  // 統計 cross-tab: changing either axis dropdown re-renders the tables (#5).
  els.archiveContent?.addEventListener("change", (event) => {
    const axis = event.target.closest?.("[data-stats-axis]");
    if (axis) {
      if (axis.dataset.statsAxis === "x") {
        state.statsX = axis.value;
      } else {
        state.statsY = axis.value;
      }
      renderArchive();
    }
  });

  // 統計 overview (item 6): date/type/area headers sort (toggle direction on a
  // repeat click); object/state headers open a single-value filter dropdown.
  els.archiveContent?.addEventListener("click", (event) => {
    const sortHead = event.target.closest?.("[data-overview-sort]");
    if (sortHead) {
      const key = sortHead.dataset.overviewSort;
      if (state.overviewSortKey === key) {
        state.overviewSortDir = state.overviewSortDir === "asc" ? "desc" : "asc";
      } else {
        state.overviewSortKey = key;
        state.overviewSortDir = "asc";
      }
      state.overviewMenuOpen = null;
      renderArchive();
      return;
    }
    const filterToggle = event.target.closest?.("[data-overview-filter-toggle]");
    if (filterToggle) {
      const field = filterToggle.dataset.overviewFilterToggle;
      state.overviewMenuOpen = state.overviewMenuOpen === field ? null : field;
      renderArchive();
      return;
    }
    const filterSet = event.target.closest?.("[data-overview-filter-set]");
    if (filterSet) {
      state.overviewFilters[filterSet.dataset.overviewFilterSet] = filterSet.dataset.value;
      state.overviewMenuOpen = null;
      renderArchive();
    }
  });

function bindArchiveCardActions(container) {
  container?.addEventListener("click", (event) => {
    if (state.editMode && IS_LOCAL && localEditor?.isReady()) {
      const card = event.target.closest?.(".photo-card");
      if (card?.dataset.id) {
        localEditor?.openEditor(card.dataset.id);
        return;
      }
    }
    handleMobileArchiveCardClick(event);
  });

  container?.addEventListener("dblclick", (event) => {
    const card = event.target.closest?.(".photo-card");
    if (card?.dataset.id) {
      jumpToMapLocation(card.dataset.id);
      return;
    }
    // 統計 overview: double-clicking an IMG cell jumps to its map detail (#7).
    const idCell = event.target.closest?.("[data-overview-id]");
    if (idCell?.dataset.overviewId) {
      jumpToMapLocation(idCell.dataset.overviewId);
    }
  });
}

const PUBLIC_ESCAPE_HANDLERS = {
  "close-image": () => closeExpandedImage(true),
  "close-nav-menu": () => closeNavMenu(),
  "close-focus-mode": () => closeFocusMode({ resetZoom: true }),
};

  // Contributed Archive overview headers sort (toggles direction when active).
  els.contributedContent?.addEventListener("click", (event) => {
    const ovSort = event.target.closest?.("[data-contrib-overview-sort]");
    if (ovSort) {
      const k = ovSort.dataset.contribOverviewSort;
      // Every header (contributor included) toggles direction when already
      // active, so contributor can be reversed too (item 3).
      if (state.contribOverviewSortKey === k) {
        state.contribOverviewSortDir = state.contribOverviewSortDir === "asc" ? "desc" : "asc";
      } else {
        state.contribOverviewSortKey = k;
        state.contribOverviewSortDir = "asc";
      }
      renderContributedArchive();
      return;
    }
  });
  bindArchiveCardActions(els.archiveContent);
  bindArchiveCardActions(els.contributedContent);

  // Close an open overview filter dropdown when clicking outside of it (item 6).
  document.addEventListener("click", (event) => {
    if (state.overviewMenuOpen && !event.target.closest?.(".overview-filter-head")) {
      state.overviewMenuOpen = null;
      renderArchive();
    }
  });

  // 地点页的宽窄屏使用不同结构，跨过断点时重新生成当前布局。
  mobileSheetQuery.addEventListener("change", () => {
    if (state.archiveMode === "place") renderArchive();
  });

  // Keep the (fixed) overview dropdown glued to its button while scrolling/resizing.
  window.addEventListener("scroll", () => state.overviewMenuOpen && positionOverviewMenu(), true);
  window.addEventListener("resize", () => {
    if (state.overviewMenuOpen) positionOverviewMenu();
    if (els.mapView?.classList.contains("is-focus-mode")) updateSheetMetrics();
    if (isMobileSheet() && els.focusGestureTip?.classList.contains("is-show")) {
      setFocusMaskPosition();
      positionMobileFocusGestureTip();
    }
  });

  document.addEventListener(
    "click",
    (event) => {
      // Google Maps markers already have their own click listeners. This document
      // fallback runs in capture phase, so handling a Maps marker here would start
      // focus twice and the second pass would snap the blur circle to its endpoint.
      if (!shouldHandleFallbackMarkerClick({ insideGoogleMap: Boolean(event.target.closest?.(".gm-style")) })) {
        return;
      }
      const markerElement = event.target.closest?.("[title]");
      const item = state.umbrellas.find((entry) => entry.id === markerElement?.getAttribute("title"));
      if (item) {
        selectUmbrella(item.id, { focus: true });
      }
    },
    true,
  );

  // 全站：鼠标/触屏点击按钮或链接后自动释放焦点，避免退出详情页或按 Esc 时残留选定框（键盘 Tab 导航不受影响）
  document.addEventListener("click", (event) => {
    if (event.detail === 0) {
      return;
    }
    const target = event.target?.closest?.("button, a, [role='button'], [tabindex]");
    if (!target || target.matches("input, textarea, select, [contenteditable]")) {
      return;
    }
    queueMicrotask(() => {
      if (document.activeElement === target && typeof target.blur === "function") {
        target.blur();
      }
    });
  }, true);

  document.addEventListener("keydown", (event) => {
    if (event.isComposing || event.keyCode === 229) {
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s" && IS_LOCAL && state.editingId) {
      event.preventDefault();
      localEditor?.handleSaveShortcut();
      return;
    }
    if (
      event.altKey &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.shiftKey &&
      (event.key === "ArrowLeft" || event.key === "ArrowRight") &&
      IS_LOCAL &&
      state.editMode &&
      state.editingId &&
      !event.target?.closest?.("input, textarea, select, [contenteditable]")
    ) {
      event.preventDefault();
      localEditor?.navigateByStep(event.key === "ArrowLeft" ? -1 : 1, { viaKeyboard: true });
      return;
    }
    if (event.key !== "Escape") {
      return;
    }
    if (isAboutModalOpen()) {
      closeAboutModal();
      return;
    }
    if (mapSearchState.open) {
      closeMapSearchPopover();
      return;
    }
    if (state.markerFilterOpen) {
      closeMarkerFilterMenu();
      return;
    }
    const publicFlags = {
      imageExpanded: Boolean(state.imageExpanded || state.collapseTimer),
      navMenuOpen: Boolean(els.topbar?.classList.contains("is-nav-open")),
      focusMode: els.mapView.classList.contains("is-focus-mode"),
    };
    let action;
    if (localEditor) {
      action = localEditor?.handleEscape(publicFlags);
      if (action === "handled") {
        return;
      }
    } else if (publicFlags.imageExpanded) {
      action = "close-image";
    } else if (publicFlags.navMenuOpen) {
      action = "close-nav-menu";
    } else if (publicFlags.focusMode) {
      action = "close-focus-mode";
    } else {
      action = "none";
    }
    PUBLIC_ESCAPE_HANDLERS[action]?.();
  });
}

// Render the marker-filter panel (colour rows, each a show/hide toggle) and
// open/close it (item 6/15/16).
function syncMarkerFilter() {
  const isEdit = Boolean(state.editMode);
  if (els.mapFilterToggle) {
    els.mapFilterToggle.setAttribute("aria-expanded", String(isEdit && state.markerFilterOpen));
    els.mapFilterToggle.classList.toggle("is-active", isEdit && state.markerFilterOpen);
  }
  if (els.mapLegendFilterToggle) {
    els.mapLegendFilterToggle.setAttribute("aria-expanded", String(!isEdit && state.markerFilterOpen));
    els.mapLegendFilterToggle.classList.toggle("is-active", !isEdit && state.markerFilterOpen);
  }
  if (!els.mapFilterPanel) {
    return;
  }
  if (els.mapFilterPanel.parentElement !== document.body) {
    document.body.appendChild(els.mapFilterPanel);
  }
  els.mapFilterPanel.hidden = !state.markerFilterOpen;
  const settings = activeMarkerSettings();
  const groupLegendLabel = state.lang === "ja" ? "集合" : "Group";
  const groupLegendRows = `
    <div class="map-filter-legend-divider" role="separator"></div>
    <div class="map-filter-legend-row">
      <span class="map-filter-swatch" aria-hidden="true">${markerSvgMarkup("own", { inline: true, stateKey: "normal", partColors: settings.markerGroupStyle })}</span>
      <span class="map-filter-label">${escapeHtml(groupLegendLabel)}</span>
    </div>`;
  els.mapFilterPanel.querySelector(".map-filter-options").innerHTML = MARKER_CATEGORIES.map((cat) => {
    const on = state.markerFilter[cat] !== false;
    return `<button type="button" class="map-filter-row${on ? " is-on" : ""}" data-marker-cat="${cat}">
        ${markerLegendIcon(cat, "map-filter-swatch")}
        <span class="map-filter-label">${escapeHtml(markerLabel(cat))}</span>
      </button>`;
  }).join("") + groupLegendRows;
  if (state.markerFilterOpen) positionMarkerFilter();
}

function positionMarkerFilter() {
  const panel = els.mapFilterPanel;
  if (!panel) return;
  const topbarRect = els.topbar.getBoundingClientRect();

  if (state.editMode && els.mapFilterToggle) {
    attachBubbleShape(panel, { side: "top" });
    const rect = els.mapFilterToggle.getBoundingClientRect();
    // 用未受 @starting-style scale(0.95) 影响的布局宽度，避免打开后再点击时面板发生偏移。
    const panelWidth = panel.offsetWidth || panel.getBoundingClientRect().width;
    const centerX = rect.left + rect.width / 2;
    const left = Math.round(Math.max(12, Math.min(window.innerWidth - panelWidth - 12, centerX - panelWidth / 2)));
    panel.style.left = `${left}px`;
    panel.style.top = `${Math.round(topbarRect.bottom + 4)}px`;
    panel.style.bottom = "auto";
    panel.style.setProperty("--caret-left", `${centerX - left}px`);
    panel.style.removeProperty("--caret-top");
    attachBubbleShape(panel, { side: "top" });
    return;
  }

  const anchorEl = els.mapLegendFilterToggle;
  if (!anchorEl) return;
  const rect = anchorEl.getBoundingClientRect();
  if (rect.width < 4 || rect.height < 4) return;

  if (isMobileViewport()) {
    // 手机端与左侧竖条、右下角计数共享同一条 fixed bottom 基准，避免 iOS Safari
    // 悬浮底栏下 window.innerHeight 与 fixed 底边不一致导致底部错位。
    attachBubbleShape(panel, { side: "left" });
    const legendStyle = els.mapLegendHint ? getComputedStyle(els.mapLegendHint) : null;
    const legendBottom = legendStyle?.bottom && legendStyle.bottom !== "auto" ? legendStyle.bottom : "28px";
    const legendLeft = parseFloat(legendStyle?.left || "");
    const visualWidth = anchorEl.offsetHeight || rect.width;
    const visualHeight = anchorEl.offsetWidth || rect.height;
    const visualRight = Number.isFinite(legendLeft) ? legendLeft + visualWidth : rect.right;
    const panelWidth = panel.offsetWidth || panel.getBoundingClientRect().width;
    const panelHeight = panel.offsetHeight || panel.getBoundingClientRect().height;
    const left = Math.round(Math.max(12, Math.min(window.innerWidth - panelWidth - 12, visualRight + 6)));
    panel.style.left = `${left}px`;
    panel.style.top = "auto";
    panel.style.bottom = legendBottom;
    panel.style.setProperty("--caret-top", `${panelHeight - visualHeight / 2}px`);
    panel.style.removeProperty("--caret-left");
    attachBubbleShape(panel, { side: "left" });
    return;
  }

  attachBubbleShape(panel, { side: "bottom" });
  const panelWidth = panel.offsetWidth || panel.getBoundingClientRect().width;
  const panelHeight = panel.offsetHeight || panel.getBoundingClientRect().height;
  const centerX = rect.left + rect.width / 2;
  const left = Math.round(Math.max(12, Math.min(window.innerWidth - panelWidth - 12, centerX - panelWidth / 2)));
  const minTop = Math.round(topbarRect.bottom + 8);
  const top = Math.round(Math.max(minTop, rect.top - panelHeight - 6));
  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
  panel.style.bottom = "auto";
  panel.style.setProperty("--caret-left", `${centerX - left}px`);
  panel.style.removeProperty("--caret-top");
  attachBubbleShape(panel, { side: "bottom" });
}

// Render the map-layers panel (T8): a per-category 自動/表示/淡化/隠す cycle + zoom
// threshold. Available on both maps in edit mode; it edits the set for whichever map
// is currently showing (普通/卫星 分开两套), shown in the panel header.
function syncMapLayers() {
  const show = Boolean(state.editMode);
  if (els.mapLayers) {
    els.mapLayers.hidden = !show;
  }
  if (!show) {
    state.mapLayersOpen = false;
  }
  if (els.mapLayersToggle) {
    els.mapLayersToggle.setAttribute("aria-expanded", String(state.mapLayersOpen));
    els.mapLayersToggle.classList.toggle("is-active", state.mapLayersOpen);
    const hint = "地图显示调整（编辑用）";
    els.mapLayersToggle.setAttribute("aria-label", hint);
    els.mapLayersToggle.setAttribute("title", hint);
  }
  if (!els.mapLayersPanel) {
    return;
  }
  els.mapLayersPanel.hidden = !state.mapLayersOpen;
  localEditor?.syncWorkbenchDrawers();
  if (!state.mapLayersOpen || !state.mapCategoryState) {
    return;
  }
  const set = activeMapCategoryState();
  // Header tells you WHICH set you're editing — 普通/卫星1(无文字)/卫星2(有文字) —
  // since all three are independent (用户 T6/T7).
  const key = activeMapBaseKey();
  const mapName = {
    roadmap: "普通地图",
    sat1: "卫星①（无文字）",
    sat2: "卫星②（有文字）",
  }[key];
  const clusteringLabel = "解除自动聚合缩放";
  const clusterZoom = autoMarkerClusterMaxZoom();
  const baseCardHtml = `
    <div class="map-layer-card map-layer-base-card">
      <label class="auto-cluster-setting"><span>${escapeHtml(clusteringLabel)}</span><div class="auto-cluster-input-wrap"><input type="number" data-auto-cluster-zoom min="3" max="18" step="0.5" value="${clusterZoom}" /><small>≥ ${clusterZoom}</small></div></label>
    </div>`;
  const zMinPlaceholder = "起";
  const zMaxPlaceholder = "止";
  const zMinHint = "达到此缩放级别后显示（留空=不限）";
  const zMaxHint = "超过此缩放级别后隐藏（留空=不限）";
  const groups = [
    { title: "地点与设施", keys: ["poiLabels", "poiIcons", "poiBusiness", "poiPark", "poiAttraction"] },
    { title: "道路与交通", keys: ["roadLabels", "roadGeometry", "highway", "transit", "transitLabels"] },
    { title: "地理与区划", keys: ["administrative", "waterLabels", "landscape"] },
  ];
  const byKey = new Map(MAP_LAYER_CATEGORIES.map((c) => [c.key, c]));
  const cardsHtml = groups
    .map((g) => {
      const items = g.keys.map((k) => byKey.get(k)).filter(Boolean);
      const rowsHtml = items
        .map((c) => {
          const s = set[c.key] || { vis: "auto", zoom: "", zoomMax: "" };
          const curIndex = MAP_VIS_CYCLE.indexOf(s.vis);
          const nextVis = MAP_VIS_CYCLE[(curIndex >= 0 ? curIndex + 1 : 1) % MAP_VIS_CYCLE.length];
          const vLabel = MAP_VIS_LABELS[s.vis] || MAP_VIS_LABELS.auto;
          const zVal = (z) => (z === "" || z == null ? "" : z);
          const zMin = zVal(s.zoom);
          const zMax = zVal(s.zoomMax);
          const hasZoom = zMin !== "" || zMax !== "";
          const zoomBadge = hasZoom ? `${zMin || "…"}-${zMax || "…"}` : "缩放";
          return `<div class="map-layer-row" data-vis="${s.vis}">
            <div class="map-layer-main">
              <span class="map-layer-name">${escapeHtml(c.label)}</span>
              <div class="map-layer-controls">
                <button type="button" class="map-layer-seg" data-map-set="${c.key}" data-map-vis="${nextVis}" title="点击循环切换（自动/显示/淡化/隐藏）">${escapeHtml(vLabel)}</button>
                <div class="map-layer-zoom-wrap">
                  <button type="button" class="map-layer-zoom-toggle${hasZoom ? " has-val" : ""}" tabindex="0" title="悬停设置显示缩放区间">${escapeHtml(zoomBadge)}</button>
                  <div class="map-layer-zoom-popover">
                    <input type="number" class="map-layer-zoom" data-map-zoom="${c.key}" min="1" max="22" step="0.5" placeholder="${zMinPlaceholder}" title="${zMinHint}" value="${zMin}" />
                    <span class="map-layer-zoom-sep">–</span>
                    <input type="number" class="map-layer-zoom" data-map-zoom-max="${c.key}" min="1" max="22" step="0.5" placeholder="${zMaxPlaceholder}" title="${zMaxHint}" value="${zMax}" />
                  </div>
                </div>
              </div>
            </div>
          </div>`;
        })
        .join("");
      return `<div class="map-layer-card"><div class="map-layer-card-title">${g.title}</div><div class="map-layer-card-rows">${rowsHtml}</div></div>`;
    })
    .join("");
  els.mapLayersPanel.innerHTML = baseCardHtml + cardsHtml;
}

// ---- 模糊度 adjuster（已拆出至 blur-adjust.mjs） ----------------------------
// 把当前「模糊参数 + 三张地图文字筛选」防抖写回 data/site-settings.json（真源），这样
// 本机在面板上调完就自动进文件、push 即上线。只在本机 + 后端可用时生效；线上没有 /api，
// 会自动跳过（面板本来就只在本机出现）。防抖 600ms，避免拖滑块时每一帧都写盘。
function persistSiteSettings() {
  if (!IS_LOCAL) {
    return;
  }
  const payload = {
    blur: state.blurSettings || defaultBlurSettings(),
    mapLayers: state.mapCategoryState || undefined,
    autoMarkerClusterMaxZoom: autoMarkerClusterMaxZoom(),
    markerGroups: SITE_SETTINGS?.markerGroups || {},
  };
  localEditor?.saveSiteSettings(payload);
}

function syncArchiveControls() {
  const isStatsMode = state.archiveMode === "statsFw" || state.archiveMode === "statsContrib";
  els.archiveModeControls.forEach((button) => {
    const m = button.dataset.archiveMode;
    const active = m === "statsMerged" ? isStatsMode : m === state.archiveMode;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

function lerp(a, b, n) {
  return (1 - n) * a + n * b;
}

// ---- 左上角毛玻璃气泡搜索框（已拆出至 search-popover.mjs，在文件末尾初始化） ----

async function initGoogleMap() {
  try {
    await loadGoogleMaps(state.googleMapsApiKey);
  } catch (error) {
    const currentOrigin = window.location.origin;
    showMapMessage(
      state.googleMapsApiKey && state.googleMapsApiKey !== "YOUR_GOOGLE_MAPS_API_KEY"
        ? `\u5730\u56f3\u306e\u8aad\u307f\u8fbc\u307f\u306b\u5931\u6557\u3057\u307e\u3057\u305f\u3002Google Cloud \u306e API \u30ad\u30fc\u306e Website restrictions \u3092\u78ba\u8a8d\u3057\u3001${currentOrigin}/* \u304c\u8a31\u53ef\u3055\u308c\u3066\u3044\u308b\u304b\u3054\u78ba\u8a8d\u304f\u3060\u3055\u3044\u3002`
        : "\u307e\u305a config.js \u306b Google Maps API Key \u3092\u5165\u529b\u3057\u3066\u304f\u3060\u3055\u3044\u3002",
    );
    return;
  }

  state.map = new google.maps.Map(els.mapCanvas, {
    center: ENTRY_JAPAN_CENTER,
    zoom: ENTRY_START_ZOOM,
    minZoom: MIN_MAP_ZOOM,
    mapTypeId: effectiveMapTypeId(),
    isFractionalZoomEnabled: true,
    mapTypeControl: false,
    fullscreenControl: false,
    streetViewControl: false,
    cameraControl: false,
    rotateControl: false,
    zoomControl: false,
    clickableIcons: false,
    gestureHandling: "greedy",
    styles: currentMapStyles(),
  });

  state.projectionOverlay = new google.maps.OverlayView();
  state.projectionOverlay.onAdd = () => {};
  state.projectionOverlay.draw = () => {};
  state.projectionOverlay.onRemove = () => {};
  state.projectionOverlay.setMap(state.map);

  state.map.addListener("dragstart", () => dismissFocusAfterUserMapInteraction("dragstart"));
  state.map.addListener("dragend", hideMobileFocusGestureTip);
  state.map.addListener("zoom_changed", () => dismissFocusAfterUserMapInteraction("zoom_changed"));
  state.map.addListener("zoom_changed", refreshSatellitePoi);
  // 任务4：地图停下时刷新「回到最近的标点」按钮显隐。
  state.map.addListener("idle", updateNearestFabVisibility);
  state.map.addListener("idle", refreshAutoMarkerClustersAfterZoom);
  state.map.addListener("idle", collapseOffscreenExpandedMarkerGroup);
  state.map.addListener("click", () => collapseExpandedMarkerGroups({ animate: true }));
  state.map.addListener("zoom_changed", () => {
    if (shouldCollapseExpandedMarkerGroupOnZoom({
      zoom: state.map.getZoom(),
      expandedZoom: state.markerGroupExpandedZoom,
      zoomOutDelta: 1.5,
      markerGroupCameraAnimating: state.markerGroupCameraAnimating,
      focusCameraAnimating: state.isFocusCameraAnimating,
    })) {
      collapseExpandedMarkerGroups({ animate: true });
    }
  });

  const initialView = await getInitialMapCenter();
  state.entryTargetCenter = initialView.center;
  state.entryTargetZoom = initialView.zoom;
  state.entryNotice = initialView.notice || null;
  if (els.welcomeGpsBtn && state.entryNotice === "failed" && !document.body.classList.contains("is-entered")) {
    setWelcomeGpsState("idle");
    els.welcomeGpsBtn.hidden = false;
  }
  // 未点击 Enter 前保持日本列岛全局视角，不提前聚焦到定位点或东京；点击 Enter 后由 playEntryZoom 推进。
  state.map.setCenter(ENTRY_JAPAN_CENTER);
  state.map.setZoom(ENTRY_START_ZOOM);
  syncMapTypeButton();

  state.googleReady = true;
  state.suppressNextFit = true;
  if (els.mapMessage) {
    els.mapMessage.hidden = true;
  }
  // If the user already tapped "enter" before the map finished loading, run the
  // zoom-in now instead of leaving them stranded at the island scale.
  if (document.body.classList.contains("is-entered")) {
    playEntryZoom();
  }
}

function loadGoogleMaps(apiKey) {
  if (!apiKey || apiKey === "YOUR_GOOGLE_MAPS_API_KEY") {
    return Promise.reject(new Error("Missing Google Maps API key"));
  }

  if (window.google?.maps) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const callbackName = `initForgottenUmbrellaMap_${Date.now()}`;
    const script = document.createElement("script");
    const authFailureName = "__forgottenUmbrellaAuthFailure";
    let timeoutId = null;

    const cleanup = () => {
      delete window[callbackName];
      if (window[authFailureName]) {
        delete window[authFailureName];
      }
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
    };

    const fail = (reason) => {
      cleanup();
      reject(reason);
    };

    window[callbackName] = () => {
      cleanup();
      resolve();
    };

    window[authFailureName] = () => {
      fail(new Error("Google Maps authentication failed"));
    };

    window.gm_authFailure = window[authFailureName];

    timeoutId = window.setTimeout(() => {
      fail(new Error("Google Maps loading timed out"));
    }, 12000);

    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&language=en&region=JP&loading=async&callback=${callbackName}`;
    script.async = true;
    script.defer = true;
    script.onerror = () => {
      fail(new Error("Google Maps script failed"));
    };

    document.head.append(script);
  });
}

function filteredUmbrellas() {
  return state.umbrellas.filter((item) => state.markerFilter[markerCategory(item)] !== false);
}

function render() {
  const items = filteredUmbrellas();

  if (!state.umbrellas.some((item) => item.id === state.selectedId)) {
    state.selectedId = null;
  }
  if (!state.umbrellas.some((item) => item.id === state.focusMarkerId)) {
    state.focusMarkerId = null;
  }

  renderMapMarkers(items);
  renderFocusImage();
  // 档案页隐藏时只标脏不重画 188 张卡片，切到档案页时由顶栏切换逻辑补渲染，避免地图点标点掉帧。
  if (document.body.classList.contains("view-archive")) {
    state.archiveDirty = false;
    renderArchive();
  } else {
    state.archiveDirty = true;
  }

  if (els.resultCount) {
    els.resultCount.textContent = `${items.length} item`;
  }
  if (els.statCount) {
    els.statCount.textContent = String(state.umbrellas.length);
  }
  const contributedCount = state.umbrellas.filter((item) => item.submissionType === "contributed").length;
  // フィールド数 = my own (Fieldwork) records = total minus contributions (item 10).
  if (els.statFieldwork) {
    els.statFieldwork.textContent = String(state.umbrellas.length - contributedCount);
  }
  // 投稿数 = how many points came from outside contributions.
  if (els.statSubmissions) {
    els.statSubmissions.textContent = String(contributedCount);
  }
}

let mobileArchiveHintTimer = 0;

function archiveTapHintText() {
  return state.lang === "ja" ? "再タップ" : "Tap again";
}

function clearMobileArchivePending() {
  const pendingId = state.mobileArchivePendingCardId;
  state.mobileArchivePendingCardId = "";
  if (pendingId) {
    document.querySelectorAll(".photo-card.is-mobile-card-pending").forEach((card) => {
      if (card.dataset.id === pendingId) {
        card.classList.remove("is-mobile-card-pending");
      }
    });
  }
  if (mobileArchiveHintTimer) {
    window.clearTimeout(mobileArchiveHintTimer);
    mobileArchiveHintTimer = 0;
  }
}

function handleMobileArchiveCardClick(event) {
  if (!isMobileSheet()) {
    return false;
  }
  const card = event.target.closest?.(".photo-card");
  if (!card?.dataset.id) {
    return false;
  }
  event.preventDefault();
  event.stopPropagation();
  const id = card.dataset.id;
  if (state.mobileArchivePendingCardId === id) {
    clearMobileArchivePending();
    jumpToMapLocation(id);
    return true;
  }
  clearMobileArchivePending();
  state.mobileArchivePendingCardId = id;
  card.classList.add("is-mobile-card-pending");
  const hint = card.querySelector(".card-tap-hint");
  if (hint) {
    hint.textContent = archiveTapHintText();
  }
  mobileArchiveHintTimer = window.setTimeout(() => {
    if (state.mobileArchivePendingCardId !== id) {
      return;
    }
    clearMobileArchivePending();
  }, 2200);
  return true;
}

// ---- 地图标点、手工集合与自动聚合渲染（已拆出至 js/map-markers.mjs，在文件末尾初始化） ----


// ---- 統計 (statistics) page (#5) — 已拆出至 stats.mjs（在文件末尾初始化） ------


// 任务6：档案页统一分发器。5 个标签合并成一套：
//   time       —— fieldwork + contributed 合并，按拍摄时间分月，无时间的落到底部 unknown
//   place      —— fieldwork + contributed 合并进完整地址层级
//   type       —— 仅 fieldwork（几乎不变），all 下多一段可编辑说明文
//   statsFw    —— fieldwork 统计
//   statsContrib —— 投稿总览（走 #contributed-content）
// ---- Archive 档案页渲染（已拆出至 js/archive.mjs） --------------------------

// ---- 记录数据格式化、排序与地点分组纯函数（已拆出至 js/record-format.mjs） ----

// Switch the top tabs over to the map view (used when jumping from Archive).
function switchToMapView() {
  els.tabs.forEach((tab) => tab.classList.toggle("is-active", tab.dataset.view === "map"));
  els.views.forEach((section) => section.classList.toggle("is-active", section.id === "map-view"));
  document.body.classList.remove("view-archive", "view-about");
  document.body.classList.add("view-map");
  syncTopbarCollapse();
  mapLegendHint?.onContextChange();
  if (state.googleReady) {
    setTimeout(() => google.maps.event.trigger(state.map, "resize"), 80);
  }
}

// Jump from an Archive card to that point on the map and open its detail view.
function jumpToMapLocation(id) {
  const item = state.umbrellas.find((entry) => entry.id === id);
  if (!item) {
    return;
  }
  switchToMapView();
  if (hasCoordinates(item)) {
    setTimeout(() => selectUmbrella(id, { focus: true }), 90);
  }
}

// ---- 详情聚焦、地图镜头动画与手势防护（已拆出至 js/focus-mode.mjs、js/map-camera.mjs，在文件末尾初始化） ----


function showMapMessage(message) {
  if (!els.mapMessage) {
    return;
  }

  els.mapMessage.textContent = message;
  els.mapMessage.hidden = false;
}

function formatDateTime(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    // Not a parseable date (e.g. a contributed umbrella's rough "2024.10" or
    // "around 18:00") — show the raw text rather than hiding it. Empty stays empty.
    return typeof value === "string" ? value.trim() : "";
  }
  return new Intl.DateTimeFormat("ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js?v=876", { updateViaCache: "none" });
  }
}

// 本地编辑器已按 IS_LOCAL 拆出至 editor.js 并通过 initLocalEditor(ctx) 动态加载。


// v567：手机端地图视图上下各延伸 180px，预滚到 180px 并锁死（仅放行地图画布、已展开且确实可滚的详情内容区、可滚列表及编辑抽屉）。
(() => {
  const MOBILE_TOP_BLEED_PX = 180;
  const isMobileMapView = () =>
    document.body.classList.contains("view-map") && isMobileViewport();

  const lockMobileMapScroll = () => {
    if (!isMobileMapView()) return;
    if (Math.abs(window.scrollY - MOBILE_TOP_BLEED_PX) > 1) {
      window.scrollTo(0, MOBILE_TOP_BLEED_PX);
    }
  };

  document.addEventListener(
    "touchmove",
    (e) => {
      if (!isMobileMapView()) return;
      const target = e.target;
      if (!(target instanceof Element)) {
        e.preventDefault();
        return;
      }
      // 本地编辑抽屉直接放行；地图画布仅在未锁定时放行（模糊标点/全屏抽屉锁定地图时拦截，防止穿透滚动整页）
      if (target.closest(".editor-drawer")) {
        return;
      }
      if (target.closest(".map-stage")) {
        if (focusMapShouldLock(currentFocusedItem())) {
          e.preventDefault();
        }
        return;
      }
      // 详情页内容区：仅在全屏展开档且内容确实超出容器高度时才放行原生滚动；
      // 半开 peek 档或单张图片等短内容一律阻止原生滚动，避免向上滑穿透到整页弹出滚动条。
      const focusScroll = target.closest(".focus-scroll");
      if (focusScroll) {
        const isFull = els.focusPanel?.classList.contains("is-sheet-full");
        if (isFull && focusScroll.scrollHeight > focusScroll.clientHeight + 1) {
          return;
        }
        e.preventDefault();
        return;
      }
      // 搜索结果气泡列表：手机端结果超出高度时放行原生滑动（欢迎页保持禁止滑动）
      const searchResults = target.closest(".map-search-results");
      if (searchResults && searchResults.scrollHeight > searchResults.clientHeight + 1) {
        return;
      }
      // 展开列表：仅当列表自身可滚动时放行
      const archiveList = target.closest(".archive-list");
      if (archiveList && archiveList.scrollHeight > archiveList.clientHeight + 1) {
        return;
      }
      e.preventDefault();
    },
    { passive: false },
  );

  window.addEventListener("scroll", lockMobileMapScroll, { passive: true });
  window.addEventListener("resize", () => requestAnimationFrame(lockMobileMapScroll), { passive: true });
  // 进入地图页（含首次加载与从 Archive/About 切回）时自动预滚到 180px
  const viewObserver = new MutationObserver(() => {
    if (isMobileMapView()) {
      requestAnimationFrame(lockMobileMapScroll);
    }
  });
  viewObserver.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  requestAnimationFrame(lockMobileMapScroll);
  window.setTimeout(lockMobileMapScroll, 120);
})();

const {
  localize,
  renderAbout,
  renderWelcomeCopy,
  applyLanguage,
  syncLanguageMenu,
  syncTopbarCollapse,
  closeNavMenu,
  closeMarkerFilterMenu,
  closeMobileMapMenus,
  isAboutModalOpen,
  closeAboutModal,
  bindNavigationEvents,
} = createTopbarAboutController({
  state,
  els,
  isMobileViewport,
  getTexts: () => TEXTS,
  getMapLegendHint: () => mapLegendHint,
  getMapSearchState: () => mapSearchState,
  positionMapSearchPopover: () => positionMapSearchPopover(),
  closeMapSearchPopover: () => closeMapSearchPopover(),
  syncSearchPopoverLanguage: () => syncSearchPopoverLanguage(),
  renderMapSearchResults: () => renderMapSearchResults(),
  syncMarkerFilter,
  positionMarkerFilter,
  closeExpandedImage: (animate) => closeExpandedImage(animate),
  closeFocusMode: (...args) => closeFocusMode(...args),
  applyExpandedMarkerGroupAction: (...args) => applyExpandedMarkerGroupAction(...args),
  goToNextNearestUmbrella: () => goToNextNearestUmbrella(),
  syncMapTypeButton: () => syncMapTypeButton(),
  render,
  renderArchive: () => renderArchive(),
});

const {
  markerIconCache,
  flagColorFor,
  markerLabel,
  markerLegendIcon,
  updateMarkerIcons,
  markerZIndex,
  markerStateForItem,
  markerVisualForItem,
  markerIcon,
  setMarkerVisual,
  stopMarkerIconAnimation,
  activeMarkerSettings,
  markerSvgMarkup,
  lucideMapPinDataUrl,
} = createMarkerIconController({
  state,
  getMarkerSettings: () => MARKER_SETTINGS,
  getTheme: () => THEME,
  localize,
  lerp,
  easeInOutCubic,
  hasCoordinates,
});

const {
  loadMapCategoryState,
  activeMapBaseKey,
  defaultCategorySetFor,
  activeMapCategoryState,
  saveMapCategoryState,
  categoryStyleRules,
  anyCategoryHasThreshold,
} = createMapStylesController({
  state,
  DEFAULT_MAP_ZOOM,
  getSiteSettings: () => SITE_SETTINGS,
  persistSiteSettings,
});

const {
  setWelcomeGpsState,
  requestWelcomeLocation,
  enterSite,
  playEntryZoom,
  stopEntryZoom,
  getInitialMapCenter,
  goToMyLocation,
  goToRandomMarker,
  goToNearestMarkerOnScreen,
  goToNextNearestUmbrella,
  updateNearestFabVisibility,
  cycleMapType,
  effectiveMapTypeId,
  currentMapStyles,
  applyMapCategoryStyles,
  refreshSatellitePoi,
  syncMapTypeButton,
} = createGeoNavigationController({
  state,
  els,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  ENTRY_JAPAN_CENTER,
  ENTRY_START_ZOOM,
  ENTRY_ZOOM_ANIMATION_MS,
  getMapLegendHint: () => mapLegendHint,
  lerp,
  easeInOutCubic,
  setMapCamera: (...args) => setMapCamera(...args),
  filteredUmbrellas,
  renderMapMarkers: (...args) => renderMapMarkers(...args),
  syncMapLayers,
  currentFocusedItem: (...args) => currentFocusedItem(...args),
  selectUmbrella: (...args) => selectUmbrella(...args),
  categoryStyleRules,
  anyCategoryHasThreshold,
});

const {
  formatMediaCaptionTime,
  finalizeFocusImageLoad,
  renderFocusImage,
  updateFocusScrollHint,
  renderFocusHeader,
  renderFocusInfo,
  applyFocusCrop,
  renderFocusArticle,
} = createFocusContentController({
  state,
  els,
  localize,
  formatDateTime,
  closeExpandedImage: (animate) => closeExpandedImage(animate),
});

const {
  openExpandedImage,
  expandImageAt,
  showExpandedImageAt,
  switchExpandedImage,
  closeExpandedImage,
  handleExpandedImageWheel,
  setExpandedImageFrame,
  updateExpandedImageTransform,
  startBlurSwipe,
  endBlurSwipe,
  startExpandedImageDrag,
  dragExpandedImage,
  stopExpandedImageDrag,
  startExpandedImagePinch,
  moveExpandedImagePinch,
  endExpandedImagePinch,
} = createLightboxController({
  state,
  els,
  isMobileViewport,
  pauseFocusVideos: (...args) => pauseFocusVideos(...args),
  applyFocusCrop,
  formatMediaCaptionTime,
  recenterFocusedMarker: (...args) => recenterFocusedMarker(...args),
});

const {
  mapSearchState,
  positionMapSearchPopover,
  toggleMapSearchPopover,
  closeMapSearchPopover,
  syncSearchPopoverLanguage,
  renderMapSearchResults,
} = createMapSearchPopover({
  state,
  els,
  MARKER_COLORS,
  getMarkerSettings: () => activeMarkerSettings(),
  syncMarkerFilter,
  attachBubbleShape,
  escapeHtml,
  selectUmbrella: (...args) => selectUmbrella(...args),
  markerCategory,
  closeNavMenu,
  closeMarkerFilterMenu,
});

function getArchiveUmbrellas() {
  if (state.editMode && state.editingId && localEditor?.filterArchiveItems) {
    return localEditor.filterArchiveItems(state.umbrellas);
  }
  return state.umbrellas;
}

const { renderStats, positionOverviewMenu } = createStatsRenderer({
  state,
  els,
  escapeHtml,
  statsMonthKey,
  applyUnitInheritance,
  renderChevronIcon,
  formatDateTime,
  getTimeValue,
  displayUmbrellaId,
  getArchiveUmbrellas,
});

const {
  isMobileSheet,
  isTouchDevice,
  sheetCanExpand,
  sheetMetrics,
  updateSheetMetrics,
  setSheetChromeProgress,
  setFocusSheetRaised,
  syncFocusSheetRaisedByImage,
  setSheetState,
  cancelSheetExit,
  setupSheetGestures,
} = createFocusSheetController({
  mobileSheetQuery,
  els,
  state,
  sheetTuning,
  getFocusTargetScreenPoint: (...args) => getFocusTargetScreenPoint(...args),
  syncFocusMapInteractionLock: (...args) => syncFocusMapInteractionLock(...args),
  updateFocusScrollHint,
  hideMobileFocusGestureTip: (...args) => hideMobileFocusGestureTip(...args),
  closeFocusMode: (...args) => closeFocusMode(...args),
});

const {
  defaultBlurSettings,
  applyBlurSettings,
  resetBlurSettings,
  renderFocusApproxLabel,
  updateFocusApproxLabelGeometry,
  startBlurPreview,
  stopBlurPreview,
  syncBlurAdjust,
  resetWelcomeBlurSettings,
  syncWelcomeBlurAdjust,
  renderWelcomeBlurAdjust,
  renderBlurAdjust,
} = createBlurAdjustController({
  state,
  els,
  IS_LOCAL,
  DEFAULT_MAP_ZOOM,
  getSiteSettings: () => SITE_SETTINGS,
  getLocalEditor: () => localEditor,
  escapeHtml,
  siteMarkerGroupSettingsFor: (...args) => siteMarkerGroupSettingsFor(...args),
  filteredUmbrellas,
  hasCoordinates,
  stopMarkerGroupFocus: (...args) => stopMarkerGroupFocus(...args),
  renderMapMarkers: (...args) => renderMapMarkers(...args),
});

const {
  zoomToDefaultAroundMarker,
  setFocusMaskPosition,
  setFocusMaskCenter,
  currentFocusMaskScreenPoint,
  hideMobileFocusGestureTip,
  positionMobileFocusGestureTip,
  animateMarkerToFocus,
  setMapCamera,
  getLatLngScreenPoint,
  getCenterForMarkerScreenPoint,
  getWorldProjection,
  setFocusBlurSuppressed,
  revealApproxLabel,
  getFocusTargetScreenPoint,
  getMapCenterScreenPoint,
  fitMapToItems,
} = createMapCameraController({
  state,
  els,
  DEFAULT_MAP_ZOOM,
  isMobileViewport,
  isMobileSheet,
  sheetMetrics,
  lerp,
  stopEntryZoom,
  getMarkerGroupTargetScreenPoint: (...args) => getMarkerGroupTargetScreenPoint(...args),
  updateFocusApproxLabelGeometry,
});

const {
  renderMapMarkers,
  autoMarkerClusterMaxZoom,
  refreshAutoMarkerClustersAfterZoom,
  collapseOffscreenExpandedMarkerGroup,
  getMarkerGroupTargetScreenPoint,
  startMarkerGroupFocus,
  stopMarkerGroupFocus,
  cancelFocusCameraAnimation,
  defaultSiteMarkerGroupSettings,
  siteMarkerGroupSettingsFor,
  siteMarkerGroupName,
  updateSiteMarkerGroupSettings,
  applyExpandedMarkerGroupAction,
  revealMarkerGroupForSelection,
  collapseExpandedMarkerGroups,
} = createMapMarkersController({
  state,
  els,
  isMobileViewport,
  getSiteSettings: () => SITE_SETTINGS,
  ensureSiteSettings: () => (SITE_SETTINGS ||= { blur: null, mapLayers: null, markerGroups: {} }),
  getLocalEditor: () => localEditor,
  filteredUmbrellas,
  persistSiteSettings,
  activeMarkerSettings,
  markerVisualForItem,
  markerIcon,
  setMarkerVisual,
  markerZIndex,
  stopMarkerIconAnimation,
  closeMobileMapMenus,
  closeMapSearchPopover,
  closeFocusMode: (...args) => closeFocusMode(...args),
  selectUmbrella: (...args) => selectUmbrella(...args),
  getWorldProjection,
  getLatLngScreenPoint,
  getMapCenterScreenPoint,
  getFocusTargetScreenPoint,
  currentFocusMaskScreenPoint,
  setFocusMaskCenter,
  animateMarkerToFocus,
  stopEntryZoom,
  defaultBlurSettings,
  renderFocusApproxLabel,
  revealApproxLabel,
});

const {
  selectUmbrella,
  openFocusMode,
  currentFocusedItem,
  focusMapShouldLock,
  syncFocusMapInteractionLock,
  closeFocusMode,
  pauseFocusVideos,
  recenterFocusedMarker,
  blockMobileDetailPinch,
  setupMobileBrowserGestureGuards,
  setupMobileDoubleTapZoomGuard,
  dismissFocusAfterUserMapInteraction,
} = createFocusModeController({
  state,
  els,
  getLocalEditor: () => localEditor,
  getMapLegendHint: () => mapLegendHint,
  isMobileSheet,
  render,
  syncMarkerFilter,
  syncTopbarCollapse,
  closeMobileMapMenus,
  closeMapSearchPopover,
  closeMarkerFilterMenu,
  closeExpandedImage,
  updateMarkerIcons,
  renderFocusApproxLabel,
  cancelSheetExit,
  setSheetState,
  updateSheetMetrics,
  setFocusSheetRaised,
  setSheetChromeProgress,
  stopEntryZoom,
  getMarkerGroupTargetScreenPoint,
  stopMarkerGroupFocus,
  cancelFocusCameraAnimation,
  applyExpandedMarkerGroupAction,
  revealMarkerGroupForSelection,
  getWorldProjection,
  getLatLngScreenPoint,
  getCenterForMarkerScreenPoint,
  getFocusTargetScreenPoint,
  setMapCamera,
  setFocusMaskPosition,
  setFocusMaskCenter,
  setFocusBlurSuppressed,
  hideMobileFocusGestureTip,
  animateMarkerToFocus,
  zoomToDefaultAroundMarker,
});

const { renderArchive } = createArchiveRenderer({
  state,
  els,
  getTexts: () => TEXTS,
  renderStats,
  isMobileSheet,
  isMobileViewport,
  localize,
  renderCopyParagraph,
  syncArchiveControls,
  archiveTapHintText,
  isVideoFile,
  displayUmbrellaId,
  parseLooseDateParts,
  looseDateKey,
  renderContributedArchive: () => renderContributedArchive(),
  getArchiveUmbrellas,
});

const { renderContributedArchive } = createContributedArchiveRenderer({
  state,
  els,
  getArchiveUmbrellas,
});

init();
