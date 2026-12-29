import { GOOGLE_MAPS_API_KEY } from "./config.js";
import { STATS_TYPE_ORDER, createStatsRenderer } from "./js/stats.mjs";
import { createFocusSheetController } from "./js/focus-sheet.mjs";
import { createMapLegendHintController } from "./js/map-legend-hint.mjs";
import { createMapSearchPopover } from "./js/search-popover.mjs";
import { createBlurAdjustController } from "./js/blur-adjust.mjs";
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
import { createMapStylesController } from "./js/map-styles.mjs";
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
import { createMapControlsPanelController } from "./js/map-controls-panel.mjs";
import { createAppEventsController } from "./js/app-events.mjs";

const MOBILE_VIEWPORT_QUERY = "(max-width: 820px)";
function isMobileViewport() {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.(MOBILE_VIEWPORT_QUERY)?.matches);
}
import { attachBubbleShape } from "./js/popover-bubble.js";
import { shouldCollapseExpandedMarkerGroupOnZoom } from "./js/marker-groups.mjs";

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
    "styles/editor/00-tokens.css?v=885",
    "styles/editor/01-shell-layout.css?v=885",
    "styles/editor/02-shared-controls.css?v=885",
    "styles/editor/03-toolbar-workbench.css?v=885",
    "styles/editor/04-record-drawer.css?v=885",
    "styles/editor/05-record-form.css?v=885",
    "styles/editor/06-record-fields.css?v=885",
    "styles/editor/07-group-create.css?v=885",
    "styles/editor/08-preview-panel.css?v=885",
    "styles/editor/09-preview-inline-sort.css?v=885",
    "styles/editor/10-history-crop.css?v=885",
    "styles/editor/11-marker-editor.css?v=885",
    "styles/editor/12-marker-preview.css?v=885",
    "styles/editor/13-texts-editor.css?v=885",
    "styles/editor/14-theme-editor.css?v=885",
    "styles/editor/15-inbox.css?v=885",
    "styles/editor/16-hidden-panel.css?v=885",
    "styles/editor/17-map-blur-panels.css?v=885",
    "styles/editor/18-translate-modal.css?v=885",
    "styles/editor/19-record-switcher.css?v=885",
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
    isFocusMode: () => Boolean(els.mapView?.classList.contains("is-focus-mode") || state.markerGroupFocusId),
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
    const { initLocalEditor } = await import("./editor.js?v=885");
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

// ---- 全站事件绑定与地图控制面板（已拆出至 js/app-events.mjs、js/map-controls-panel.mjs，在文件末尾初始化） ----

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
    navigator.serviceWorker.register("sw.js?v=885", { updateViaCache: "none" });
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
  syncMarkerFilter: (...args) => syncMarkerFilter(...args),
  positionMarkerFilter: (...args) => positionMarkerFilter(...args),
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
  syncMapLayers: (...args) => syncMapLayers(...args),
  currentFocusedItem: (...args) => currentFocusedItem(...args),
  selectUmbrella: (...args) => selectUmbrella(...args),
  categoryStyleRules,
  anyCategoryHasThreshold,
});

const {
  formatMediaCaptionTime,
  syncFocusCoverFrameSize,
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
  handleLightboxResize,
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
  syncFocusCoverFrameSize,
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
  syncMarkerFilter: (...args) => syncMarkerFilter(...args),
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
  getMapLegendHint: () => mapLegendHint,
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
  syncMarkerFilter: (...args) => syncMarkerFilter(...args),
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

const {
  syncMarkerFilter,
  positionMarkerFilter,
  syncMapLayers,
  bindMapControlsPanelEvents,
} = createMapControlsPanelController({
  state,
  els,
  isMobileViewport,
  ensureSiteSettings: () => (SITE_SETTINGS ||= { blur: null, mapLayers: null, markerGroups: {} }),
  getLocalEditor: () => localEditor,
  getMapLegendHint: () => mapLegendHint,
  closeNavMenu,
  closeMapSearchPopover,
  closeMobileMapMenus,
  activeMarkerSettings,
  markerSvgMarkup,
  markerLegendIcon,
  markerLabel,
  activeMapBaseKey,
  activeMapCategoryState,
  saveMapCategoryState,
  applyMapCategoryStyles,
  autoMarkerClusterMaxZoom,
  applyExpandedMarkerGroupAction,
  filteredUmbrellas,
  renderMapMarkers,
  updateNearestFabVisibility,
  persistSiteSettings,
  defaultBlurSettings,
  applyBlurSettings,
  startBlurPreview,
  stopBlurPreview,
  syncBlurAdjust,
  syncWelcomeBlurAdjust,
});

const { bindEvents } = createAppEventsController({
  state,
  els,
  IS_LOCAL,
  mobileSheetQuery,
  getLocalEditor: () => localEditor,
  enterSite,
  requestWelcomeLocation,
  syncArchiveControls,
  bindNavigationEvents,
  bindMapControlsPanelEvents,
  closeMobileMapMenus,
  closeFocusMode,
  render,
  filteredUmbrellas,
  fitMapToItems,
  toggleMapSearchPopover,
  isMobileSheet,
  openExpandedImage,
  setExpandedImageFrame,
  updateExpandedImageTransform,
  finalizeFocusImageLoad,
  updateFocusScrollHint,
  startExpandedImageDrag,
  dragExpandedImage,
  stopExpandedImageDrag,
  startExpandedImagePinch,
  moveExpandedImagePinch,
  endExpandedImagePinch,
  blockMobileDetailPinch,
  sheetCanExpand,
  setSheetState,
  hideMobileFocusGestureTip,
  setFocusBlurSuppressed,
  recenterFocusedMarker,
  setupSheetGestures,
  setupMobileBrowserGestureGuards,
  setupMobileDoubleTapZoomGuard,
  selectUmbrella,
  closeExpandedImage,
  handleExpandedImageWheel,
  handleLightboxResize,
  pauseFocusVideos,
  expandImageAt,
  showExpandedImageAt,
  startBlurSwipe,
  endBlurSwipe,
  cycleMapType,
  goToMyLocation,
  goToRandomMarker,
  goToNearestMarkerOnScreen,
  renderArchive,
  renderContributedArchive,
  handleMobileArchiveCardClick,
  jumpToMapLocation,
  closeNavMenu,
  positionOverviewMenu,
  updateSheetMetrics,
  setFocusMaskPosition,
  positionMobileFocusGestureTip,
  isAboutModalOpen,
  closeAboutModal,
  mapSearchState,
  closeMapSearchPopover,
  closeMarkerFilterMenu,
});

init();
