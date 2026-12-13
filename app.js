import { GOOGLE_MAPS_API_KEY } from "./config.js";
import { renderFocusWeatherAxis, singleWeatherIconFor } from "./js/weather.mjs";
import { STATS_TYPE_ORDER, createStatsRenderer } from "./js/stats.mjs";
import { createFocusSheetController } from "./js/focus-sheet.mjs";
import { createMapLegendHintController } from "./js/map-legend-hint.mjs";
import { createMapSearchPopover } from "./js/search-popover.mjs";
import { BLUR_PARAMS, BLUR_PARAM_BY_KEY, createBlurAdjustController } from "./js/blur-adjust.mjs";
import { renderChevronIcon, createArchiveRenderer } from "./js/archive.mjs";
import {
  hasCoordinates,
  formatCategoryType,
  formatInformationType,
  formatLocationLevels,
  applyUnitInheritance,
  describeUnit,
  getTimeValue,
  escapeHtml,
  sortByTime,
  groupByPlace,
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
  mapStyles,
  MAP_LAYER_CATEGORIES,
  MAP_VIS_CYCLE,
  MAP_VIS_LABELS,
  SATELLITE_BASE_STYLES,
  createMapStylesController,
} from "./js/map-styles.mjs";
import {
  parseLooseDateParts,
  statsMonthKey,
  formatLooseDate,
  formatDateOnly,
  looseDateKey,
  createContributedArchiveRenderer,
} from "./js/contributed-archive.mjs";
import {
  COLOR_NEEDS_DETAIL,
  COUNT_WORDS,
  I18N,
  SUBMIT_FORM_URL,
  UI_TEXT,
  UMBRELLA_COLOR_OPTIONS,
  UMBRELLA_COUNT_OPTIONS,
  UMBRELLA_KIND_OPTIONS,
  UMBRELLA_STATUS_OPTIONS,
  splitTextParagraphs,
} from "./js/ui-constants.mjs";

const MOBILE_VIEWPORT_QUERY = "(max-width: 820px)";
function isMobileViewport() {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.(MOBILE_VIEWPORT_QUERY)?.matches);
}
import { attachBubbleShape } from "./js/popover-bubble.js?v=517";
import {
  DEFAULT_AUTO_MARKER_CLUSTER_MAX_ZOOM,
  autoClusterMarkerItems,
  autoMarkerGroupFocusTarget,
  sanitizeAutoMarkerClusterMaxZoom,
} from "./js/auto-marker-groups.mjs";
import {
  groupMarkerItems,
  markerGroupIdForSelection,
  includeExpandedMarkerGroupMembers,
  markerGroupCenter,
  markerGroupFocusMaskCenter,
  markerGroupFocusHandoffPoint,
  markerGroupPositionFor,
  markerGroupSettingsFor,
  markerGroupNameFor,
  shouldClearMarkerGroupFocus,
  shouldCancelMarkerGroupCameraAnimation,
  shouldStopMarkerGroupPreview,
  interpolateFocusMaskPoint,
  shouldCloseFocusBeforeMarkerGroupExpansion,
  shouldHandleFallbackMarkerClick,
  isCurrentCameraAnimation,
  nextExpandedMarkerGroup,
  shouldCollapseExpandedMarkerGroupOnZoom,
  areExpandedMarkerGroupMembersOutOfView,
  updateMarkerGroupSettings,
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

const FOCUS_ANIMATION_MS = 900;
const FOCUS_MARKER_SCREEN = {
  xDesktop: 0.77,
  yDesktop: 0.5,
  xMobile: 0.5,
  // 手机端：半开抽屉占 35%（+28px 底部留白），顶部导航约 72px，标点放在 35% 处正好居中。
  yMobile: 0.35,
};
const MARKER_VISUAL_CENTER_OFFSET_Y = 20;
// Fallback center when geolocation is denied / unavailable / outside Japan: Tokyo Station.
const DEFAULT_MAP_CENTER = { lat: 35.681236, lng: 139.767125 };
// Rough bounding box of Japan; geolocation only jumps to the user when inside it.
const JAPAN_BOUNDS = { minLat: 24, maxLat: 46, minLng: 122, maxLng: 154 };
const DEFAULT_MAP_ZOOM = 15;
const AUTO_MARKER_CLUSTER_RADIUS = 64;
// 定位成功、在日本、但默认级别看不到伞时：保持 15 级、移到「离定位点最近的伞」，
// 并提示已自动移动（用户 2026-08-04 重定义，取代旧的 11 级聚簇回退）。
const NEAREST_MARKER_ZOOM = DEFAULT_MAP_ZOOM;
// 定位在日本以外 / 拒绝 / 超时 / 不支持时的回退：13 级、把「离东京站最近的标点」放正中。
const TOKYO_FALLBACK_ZOOM = 13;
// 开站定位后的一次性提示（按当前界面语言单行显示）。null=不提示（A 情况：脚下就有伞）。
//   sparse  —— 在日本但周边没伞，已移到最近的伞（仍 15 级）
//   outside —— 定位点在日本境外，已移到东京
//   failed  —— 定位失败/拒绝/超时/不支持，已移到东京
const ENTRY_NOTICES = {
  sparse: {
    ja: "現在地の周辺に記録が少ないため、最寄りの記録へ移動しました",
    en: "Few records near your location — moved to the nearest one",
  },
  outside: {
    ja: "現在地が日本国外のため、東京へ移動しました",
    en: "Your location is outside Japan — moved to Tokyo",
  },
  failed: {
    ja: "現在地を取得できなかったため、東京へ移動しました",
    en: "Couldn't get your location — moved to Tokyo",
  },
};
// Floor on zoom-out: keeps the map from receding past the "whole of Japan" scale
// (without this the user could zoom out to the whole globe).
const MIN_MAP_ZOOM = 3;
const FOCUS_MAP_ZOOM = 18;
// 任务5（手机端）：聚焦时把地图再拉远约 1.5 倍（18 - log2(1.5) ≈ 17.42），屏幕看到更多周边；
// 同时清晰圈半径按同比例缩到约 0.664（见 styles.css 手机端 --fb-radius），
// 于是「圈里显示的真实内容」保持不变，只是整体缩小、能看到完整清晰圈。桌面不变。
const FOCUS_MAP_ZOOM_MOBILE = 17.42;
function focusMapZoom() {
  return isMobileSheet() ? FOCUS_MAP_ZOOM_MOBILE : FOCUS_MAP_ZOOM;
}
const RESET_ZOOM_ANIMATION_MS = 760;
const GEOLOCATION_TIMEOUT_MS = 2500;
// First entry into the map zooms in from a "whole main island" scale.
const ENTRY_START_ZOOM = 5;
const ENTRY_JAPAN_CENTER = { lat: 36.2, lng: 138.2 };
const ENTRY_ZOOM_ANIMATION_MS = 1600;

// ---- Language (日本語 / English) -------------------------------------------
// Bilingual values are stored as { ja, en }; legacy records use a plain string
// (treated as the Japanese version). localize() picks the active language and
// falls back to whatever is filled in.
const LANG_STORAGE_KEY = "fu-lang";

function localize(value) {
  if (value == null) {
    return "";
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "object") {
    return value[state.lang] || value.ja || value.en || "";
  }
  return String(value);
}

function normalizeLangCode(value) {
  return String(value || "").trim().toLowerCase().replace("_", "-");
}

function inferInitialLang() {
  const browserLangs = Array.isArray(navigator.languages) && navigator.languages.length
    ? navigator.languages
    : [navigator.language || navigator.userLanguage || ""];
  const normalized = browserLangs.map(normalizeLangCode).filter(Boolean);

  if (normalized.some((lang) => lang === "ja" || lang.startsWith("ja-"))) {
    return "ja";
  }
  if (normalized.some((lang) => lang === "en" || lang.startsWith("en-"))) {
    return "en";
  }
  if (normalized.some((lang) => /(^|-)jp$/.test(lang))) {
    return "ja";
  }

  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    if (timeZone === "Asia/Tokyo") {
      return "ja";
    }
  } catch {
    // If timezone detection is blocked, fall through to the public default.
  }
  return "en";
}

function getStoredLang() {
  try {
    const stored = localStorage.getItem(LANG_STORAGE_KEY);
    if (stored === "ja" || stored === "en") {
      return stored;
    }
  } catch {
    // Storage can be unavailable in private/restricted browsers; detection still works.
  }
  return inferInitialLang();
}

function applyLanguage() {
  document.documentElement.lang = state.lang;
  renderAbout();
  // Swap every static labelled element (archive controls, about stats, topbar labels) to the current language.
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const entry = I18N[el.dataset.i18n];
    if (entry) {
      el.textContent = entry[state.lang] || entry.ja;
    }
  });
  const lang = state.lang === "en" ? "en" : "ja";
  // 纯图标或字面看不出点击功能的公开按钮：悬停小标签与无障碍标签随日/英切换。
  const submitTab = document.querySelector(".tab-submit");
  if (submitTab) {
    submitTab.title = UI_TEXT.submitTooltip[lang];
  }
  const setTip = (el, textObj) => {
    if (!el || !textObj) return;
    const text = textObj[lang] || textObj.ja;
    el.setAttribute("title", text);
    el.setAttribute("aria-label", text);
  };
  setTip(els.locateMe, UI_TEXT.locateMeTooltip);
  setTip(els.resetMap, UI_TEXT.resetMapTooltip);
  setTip(els.focusSheetHandle, UI_TEXT.sheetHandleTooltip);
  setTip(els.focusSheetClose, UI_TEXT.closeDetailTooltip);
  setTip(els.focusZoomHint, UI_TEXT.enlargeImageTooltip);
  syncColorThemeTooltip();
  syncSearchPopoverLanguage();
  if (mapSearchState.open) {
    renderMapSearchResults();
  }
  // The map base / label toggle buttons set their own text — refresh it too.
  syncMapTypeButton();
  mapLegendHint?.render();
  // Re-render everything that contains per-record bilingual text.
  render();
}

function renderCopyParagraph(text) {
  return escapeHtml(text).replace(/\n/g, "<br>");
}

function renderAbout() {
  const root = document.getElementById("about-copy");
  if (!root) {
    return;
  }
  const about = TEXTS.about || {};
  const lang = state.lang;
  const justify = lang === "ja" ? " is-justify" : "";
  const sections = [about.section1, about.section2].filter(Boolean);
  root.innerHTML = sections
    .map((sec) => {
      const title = (lang === "ja" ? sec.titleJa : sec.titleEn) || sec.titleJa || "";
      const bodyArr = lang === "ja" ? sec.bodyJa : sec.bodyEn?.length ? sec.bodyEn : sec.bodyJa;
      const bodyHtml = splitTextParagraphs(bodyArr)
        .map((p) => `<p class="about-para${justify}">${renderCopyParagraph(p)}</p>`)
        .join("");
      return `<section class="about-section">
          ${title ? `<h3 class="about-section-title">${escapeHtml(title)}</h3>` : ""}
          ${bodyHtml}
        </section>`;
    })
    .join("");
  renderWelcomeCopy();
}

// 欢迎页简介：优先读取 data/texts.json 中 welcomeIntro（可在工作台「文案编辑」修改），无值时兜底 about.section1。
function renderWelcomeCopy() {
  const root = document.getElementById("welcome-intro");
  if (!root) {
    return;
  }
  const welcome = TEXTS.welcomeIntro;
  const hasWelcome = welcome && ((welcome.en && welcome.en.length) || (welcome.ja && welcome.ja.length));
  const enArr = hasWelcome ? welcome.en : TEXTS.about?.section1?.bodyEn;
  const jaArr = hasWelcome ? welcome.ja : TEXTS.about?.section1?.bodyJa;
  const renderGroup = (arr, lang) => {
    const paras = splitTextParagraphs(arr);
    if (!paras.length) {
      return "";
    }
    const cls = lang === "ja" ? "welcome-para is-justify" : "welcome-para";
    return `<div class="welcome-intro-group" lang="${lang}">${paras
      .map((p) => `<p class="${cls}">${renderCopyParagraph(p)}</p>`)
      .join("")}</div>`;
  };
  root.innerHTML = renderGroup(enArr, "en") + renderGroup(jaArr, "ja");
}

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
let mobileFocusGestureTipShown = false;
let mapLegendHint = null;

function loadLocalEditorStyles() {
  if (document.querySelector("link[data-local-editor-css]")) return;
  const files = [
    "styles/editor/01-toolbar-forms.css?v=847",
    "styles/editor/02-panels-preview.css?v=808",
    "styles/editor/03-layout-skeleton.css?v=847",
    "styles/editor/04-cards-dock.css?v=808",
    "styles/editor/05-translate-modal.css?v=847",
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
    filterToggle: els.mapFilterToggle,
    getLang: () => state.lang,
    getMarkerSettings: () => activeMarkerSettings(),
    isMapViewActive: () => document.body.classList.contains("view-map"),
    isFocusMode: () => Boolean(els.mapView?.classList.contains("is-focus-mode")),
    isEntered: () => document.body.classList.contains("is-entered"),
    isEditMode: () => Boolean(
      state.editMode ||
      document.body.classList.contains("edit-mode") ||
      document.body.classList.contains("editor-open"),
    ),
    isAboutModalOpen: () => Boolean(aboutModalOpen),
    isMobileViewport,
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
    const { initLocalEditor } = await import("./editor.js?v=847");
    localEditor = initLocalEditor(createEditorContext());
  }
  registerServiceWorker();
}

let TEXTS = emptyTexts();
let locateFeedbackToken = 0;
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
let topbarCompactLevel = 0;
let topbarLastHasNearest = false;
let topbarLastLang = "";

function syncTopbarCollapse() {
  if (!els.topbar) return;
  const avail = Math.max(0, els.topbar.clientWidth - 32);
  const inMap = document.body.classList.contains("view-map");
  const inArchive = document.body.classList.contains("view-archive");
  const inAbout = document.body.classList.contains("view-about");
  const inFocus = document.body.classList.contains("is-focus-mode");
  const navLabel = document.querySelector("#nav-toggle-label");
  if (navLabel) {
    navLabel.textContent = state.lang === "ja" ? "メニュー" : "Menu";
  }

  // 手机端关于页：左侧显示完整日/英切换，右侧折叠为「メニュー/Menu + 汉堡按钮」。
  if (inAbout && !isDesktopAboutModal()) {
    topbarCompactLevel = 1;
    els.topbar.classList.add("is-nav-collapsed");
    els.topbar.classList.remove("is-compact-menu", "is-compact-search", "is-compact-layer", "is-compact-filter", "is-compact-type", "is-back-compact");
    els.topbar.dataset.langMode = "full";
    return;
  }

  // 单一 6 档状态机（0 全展开 → 1 折导航 → 2 缩菜单为纯图标 → 3 缩首个按钮 → 4 缩次个按钮 → 5 缩更多按钮）
  // 地图页（非聚焦）与档案页共用同一套静态阈值 + 10px 滞回缓冲，左右最小呼吸间距 24px。
  if ((inMap && !inFocus) || inArchive) {
    const isEn = state.lang === "en";
    const nearestBtn = document.querySelector("#nearest-marker");
    const hasNearest = inMap && Boolean(nearestBtn && !nearestBtn.hidden);
    const baseLeft = inArchive ? (isEn ? 262 : 246) : (isEn ? 328 : 310);
    const extraNearest = hasNearest ? (isEn ? 102 : 98) : 0;
    const t1 = baseLeft + extraNearest + 465; // 折右侧完整导航 → メニュー
    const t2 = baseLeft + extraNearest + 100; // 右侧メニュー(84px) + 呼吸间距(16px)，不足先缩菜单文字为纯图标
    const t3 = baseLeft + extraNearest + 52;  // 纯汉堡图标(36px) + 呼吸间距(16px)，不足再缩左侧第1个按钮文字
    const t4 = t3 - 42;                       // 缩左侧第2个按钮文字
    const t5 = t4 - 36;                       // 缩左侧第3个按钮文字
    const t6 = t5 - 36;                       // 缩左侧第4个按钮文字（档案页 タイプ）
    const thresholds = inArchive ? [t1, t2, t3, t4, t5, t6] : [t1, t2, t3, t4, t5];
    const maxLevel = thresholds.length;
    const thresholdChanged = hasNearest !== topbarLastHasNearest || state.lang !== topbarLastLang;
    topbarLastHasNearest = hasNearest;
    topbarLastLang = state.lang;
    const hyst = thresholdChanged ? 0 : 10;

    let level = Math.min(topbarCompactLevel, maxLevel);
    while (level < maxLevel && avail < thresholds[level]) level += 1;
    while (level > 0 && avail > thresholds[level - 1] + hyst) level -= 1;
    topbarCompactLevel = level;

    const shouldCollapse = level >= 1;
    els.topbar.classList.toggle("is-nav-collapsed", shouldCollapse);
    els.topbar.classList.toggle("is-compact-menu", level >= 2);
    els.topbar.classList.toggle("is-compact-search", level >= 3);
    els.topbar.classList.toggle("is-compact-layer", level >= 4);
    els.topbar.classList.toggle("is-compact-filter", level >= 5);
    els.topbar.classList.toggle("is-compact-type", inArchive && level >= 6);
    els.topbar.classList.remove("is-back-compact");
    // 语言切换按钮三形态：宽栏 Ja/En+地球 → 中栏 当前语言+地球 → 窄栏 纯地球（折叠进汉堡菜单后恢复完整）
    const langMode = shouldCollapse
      ? "full"
      : avail >= t1 + 64
        ? "full"
        : avail >= t1 + 28
          ? "single"
          : "icon";
    els.topbar.dataset.langMode = langMode;
    if (!shouldCollapse) {
      closeNavMenu();
    }
    return;
  }

  // 档案、关于和地图详情使用行内导航。
  topbarCompactLevel = 0;
  closeNavMenu();
  els.topbar.classList.remove("is-nav-collapsed", "is-compact-menu", "is-compact-search", "is-compact-layer", "is-compact-filter", "is-compact-type");
  els.topbar.classList.remove("is-back-compact");
  if (inMap && inFocus && isMobileViewport()) {
    const titleEl = document.querySelector("#topbar-detail-title");
    const titleTextEl = titleEl?.querySelector(".topbar-detail-title-text");
    const overflowed = Boolean(
      (titleEl && titleEl.scrollWidth > titleEl.clientWidth + 1) ||
      (titleTextEl && titleTextEl.scrollWidth > titleTextEl.clientWidth + 1),
    );
    if (overflowed) {
      els.topbar.classList.add("is-back-compact");
    }
  }
  els.topbar.dataset.langMode = avail >= 470 ? "full" : avail >= 390 ? "single" : "icon";
}

let navPopoverCloseTimer = 0;

function syncNavPopoverMount(open) {
  const nav = document.querySelector("#view-tabs");
  if (!nav || !els.topbar) return;
  open = open && (document.body.classList.contains("view-map") || document.body.classList.contains("view-archive") || document.body.classList.contains("view-about"))
    && els.topbar.classList.contains("is-nav-collapsed");
  els.topbar.classList.toggle("is-nav-open", open);
  els.navToggle?.setAttribute("aria-expanded", String(open));
  if (navPopoverCloseTimer) {
    clearTimeout(navPopoverCloseTimer);
    navPopoverCloseTimer = 0;
  }
  if (open) {
    nav.classList.remove("is-nav-popover-closing");
    if (nav.parentElement !== document.body) {
      document.body.appendChild(nav);
    }
    const rect = els.topbar.getBoundingClientRect();
    nav.style.top = `${Math.round(rect.bottom + 4)}px`;
    nav.style.right = `${Math.max(8, Math.round(window.innerWidth - rect.right))}px`;
    nav.classList.add("is-nav-popover-open");
    const updateBubble = attachBubbleShape(nav);
    const toggle = els.navToggle.getBoundingClientRect();
    nav.style.setProperty("--caret-left", `${toggle.left + toggle.width / 2 - nav.getBoundingClientRect().left}px`);
    updateBubble();
  } else if (nav.classList.contains("is-nav-popover-open") && nav.parentElement === document.body) {
    // 先播完 140ms 气泡收起动画，再把 #view-tabs 归位回顶栏（自动触发从右侧滑入）
    nav.classList.add("is-nav-popover-closing");
    navPopoverCloseTimer = setTimeout(() => {
      navPopoverCloseTimer = 0;
      nav.classList.remove("is-nav-popover-open", "is-nav-popover-closing", "fu-bubble-shaped");
      nav.style.top = "";
      nav.style.right = "";
      if (nav.parentElement !== els.topbar) {
        els.topbar.appendChild(nav);
      }
    }, 140);
  } else {
    nav.classList.remove("is-nav-popover-open", "is-nav-popover-closing", "fu-bubble-shaped");
    nav.style.top = "";
    nav.style.right = "";
    if (nav.parentElement !== els.topbar) {
      els.topbar.appendChild(nav);
    }
  }
}

function closeNavMenu() {
  syncNavPopoverMount(false);
}

function closeMarkerFilterMenu() {
  if (!state.markerFilterOpen) return;
  state.markerFilterOpen = false;
  syncMarkerFilter();
}

function closeMobileMapMenus() {
  closeNavMenu();
  closeMarkerFilterMenu();
}

let viewLeaveTimer = 0;
let aboutModalOpen = false;
let aboutModalReturnView = "map";

function isDesktopAboutModal() {
  return !isMobileViewport();
}

function closeAllOverlaysForAbout() {
  closeMobileMapMenus();
  closeMapSearchPopover();
  if (state.imageExpanded) {
    closeExpandedImage(false);
  }
  if (els.mapView?.classList.contains("is-focus-mode")) {
    closeFocusMode({ resetZoom: false, reason: "view-change" });
  }
  applyExpandedMarkerGroupAction({ type: "view-change" });
}

function openAboutModal() {
  const aboutView = document.getElementById("about-view");
  if (!aboutView) return;
  const currentActive = Array.from(els.views).find((s) => s.classList.contains("is-active") && s.id !== "about-view");
  aboutModalReturnView = currentActive?.id === "archive-view" ? "archive" : "map";

  closeAllOverlaysForAbout();
  if (viewLeaveTimer) {
    clearTimeout(viewLeaveTimer);
    viewLeaveTimer = 0;
  }
  aboutView.classList.remove("is-leaving");
  aboutView.setAttribute("role", "dialog");
  aboutView.setAttribute("aria-modal", "true");
  aboutView.classList.add("is-active");
  document.body.classList.add("is-about-modal-open");
  aboutModalOpen = true;

  const panel = document.getElementById("about-modal-panel");
  if (panel) panel.scrollTop = 0;

  els.tabs.forEach((item) => item.classList.toggle("is-active", item.dataset.view === "about"));
  mapLegendHint?.onContextChange();
}

function clearAboutModalState({ deactivateView = true } = {}) {
  const aboutView = document.getElementById("about-view");
  aboutModalOpen = false;
  document.body.classList.remove("is-about-modal-open");
  if (aboutView) {
    if (deactivateView) {
      aboutView.classList.remove("is-active", "is-leaving");
    }
    aboutView.removeAttribute("role");
    aboutView.removeAttribute("aria-modal");
  }
}

function closeAboutModal({ restoreTab = true } = {}) {
  if (!aboutModalOpen) return;
  clearAboutModalState({ deactivateView: true });
  if (restoreTab) {
    els.tabs.forEach((item) => item.classList.toggle("is-active", item.dataset.view === aboutModalReturnView));
  }
  mapLegendHint?.onContextChange();
}

function bindNavigationEvents() {
  document.querySelector("#topbar-back-to-map")?.addEventListener("click", () => {
    closeFocusMode({ resetZoom: true });
  });

  document.querySelector("#topbar-detail-random")?.addEventListener("click", () => {
    els.randomMarker?.click();
  });

  document.querySelector("#topbar-detail-nearest")?.addEventListener("click", () => {
    goToNextNearestUmbrella();
  });

  const infoToggle = document.querySelector("#focus-info-toggle");
  const infoBlock = document.querySelector("#focus-info-block");
  const infoHint = infoToggle?.querySelector(".focus-info-hint");
  infoToggle?.addEventListener("click", (event) => {
    event.stopPropagation();
    const open = !infoBlock?.classList.contains("is-open");
    if (open && infoHint) infoHint.hidden = true;
    infoBlock?.classList.toggle("is-open", open);
    infoToggle.setAttribute("aria-expanded", String(open));
  });

  els.navToggle?.addEventListener("click", (event) => {
    event.stopPropagation();
    const open = !els.topbar.classList.contains("is-nav-open");
    if (open) {
      closeMarkerFilterMenu();
      closeMapSearchPopover();
    }
    syncNavPopoverMount(open);
  });

  document.getElementById("about-view")?.addEventListener("click", (event) => {
    if (aboutModalOpen && event.target === event.currentTarget) {
      closeAboutModal();
    }
  });

  window.addEventListener("resize", () => {
    syncTopbarCollapse();
    if (els.topbar?.classList.contains("is-nav-open")) {
      syncNavPopoverMount(true);
    }
    if (state.markerFilterOpen) positionMarkerFilter();
    if (mapSearchState.open) positionMapSearchPopover();
    if (aboutModalOpen && !isDesktopAboutModal()) {
      clearAboutModalState({ deactivateView: false });
      els.views.forEach((section) => section.classList.toggle("is-active", section.id === "about-view"));
      document.body.classList.remove("view-map", "view-archive");
      document.body.classList.add("view-about");
      syncTopbarCollapse();
    }
  });
  if (els.mapFilterPanel) attachBubbleShape(els.mapFilterPanel);
  requestAnimationFrame(syncTopbarCollapse);
  if (els.topbar && typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => syncTopbarCollapse()).observe(els.topbar);
  }
  const nearestBtn = document.querySelector("#nearest-marker");
  if (nearestBtn && typeof MutationObserver !== "undefined") {
    new MutationObserver(() => syncTopbarCollapse()).observe(nearestBtn, { attributes: true, attributeFilter: ["hidden"] });
  }

  // 点菜单外面收起（选了 tab / 语言由各自的 click 收起）。
  document.addEventListener("click", (event) => {
    const navEl = document.querySelector("#view-tabs");
    if (els.topbar?.classList.contains("is-nav-open") && !els.topbar.contains(event.target) && !navEl?.contains(event.target)) {
      closeNavMenu();
    }
    if (state.markerFilterOpen && !els.mapFilter?.contains(event.target)) {
      closeMarkerFilterMenu();
    }
  });

  els.tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      // 选了入口就收起汉堡菜单（Submit 会开新标签，也一样收起）。
      closeMobileMapMenus();
      closeMapSearchPopover();
      const view = tab.dataset.view;
      if (!view) return;

      // Submit 不是一个页面：直接新标签打开 Google 表单，不切换当前视图（用户 4）。
      if (view === "submit") {
        window.open(SUBMIT_FORM_URL, "_blank", "noopener");
        return;
      }

      // 桌面端 About 作为居中毛玻璃弹窗打开，不切换底层视图；再点一次 About 关闭弹窗。
      if (view === "about" && isDesktopAboutModal()) {
        if (aboutModalOpen) {
          closeAboutModal();
        } else {
          openAboutModal();
        }
        return;
      }

      if (aboutModalOpen) {
        closeAboutModal({ restoreTab: false });
      }

      // Switching views from an open detail page closes it first (#4).
      if (els.mapView?.classList.contains("is-focus-mode")) {
        closeFocusMode({ resetZoom: false, reason: "view-change" });
      }

      const changedView = !tab.classList.contains("is-active");
      const prevView = changedView ? Array.from(els.views).find((s) => s.classList.contains("is-active")) : null;
      applyExpandedMarkerGroupAction({ type: "view-change" });
      if (viewLeaveTimer) {
        clearTimeout(viewLeaveTimer);
        viewLeaveTimer = 0;
      }
      els.views.forEach((section) => section.classList.remove("is-leaving"));
      els.tabs.forEach((item) => item.classList.toggle("is-active", item === tab));
      els.views.forEach((section) => section.classList.toggle("is-active", section.id === `${view}-view`));
      if (prevView && (prevView.id === "archive-view" || prevView.id === "about-view")) {
        prevView.classList.add("is-leaving");
        viewLeaveTimer = setTimeout(() => {
          prevView.classList.remove("is-leaving");
          viewLeaveTimer = 0;
        }, 200);
      }
      document.body.classList.toggle("view-map", view === "map");
      document.body.classList.toggle("view-archive", view === "archive");
      document.body.classList.toggle("view-about", view === "about");
      syncTopbarCollapse();
      mapLegendHint?.onContextChange();
      if (changedView) window.scrollTo({ top: 0, behavior: "instant" });

      if (view === "map" && state.googleReady) {
        setTimeout(() => google.maps.event.trigger(state.map, "resize"), 80);
      }
    });
  });

  // v155: 语言按钮点一下就在 ja↔en 之间循环切换（只有两种语言，等于 toggle）。
  document.querySelector("#about-lang-toggle")?.addEventListener("click", () => {
    els.languageToggle?.click();
  });

  els.languageToggle?.addEventListener("click", () => {
    state.lang = state.lang === "ja" ? "en" : "ja";
    try {
      localStorage.setItem(LANG_STORAGE_KEY, state.lang);
    } catch {
      /* ignore storage errors */
    }
    applyLanguage();
    syncLanguageMenu();
    syncTopbarCollapse();
  });

  initColorTheme();
}

const COLOR_THEME_STORAGE_KEY = "fu-color-theme";

function resolveSystemColorTheme() {
  return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light";
}

function syncColorThemeTooltip() {
  const btn = document.querySelector("#color-mode-toggle");
  if (!btn) return;
  const resolved = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  const lang = state.lang === "en" ? "en" : "ja";
  const tip = (resolved === "dark" ? UI_TEXT.themeToLight : UI_TEXT.themeToDark)[lang];
  btn.title = tip;
  btn.setAttribute("aria-label", tip);
}

function applyColorTheme(theme) {
  const resolved = theme === "dark" || theme === "light" ? theme : resolveSystemColorTheme();
  document.documentElement.dataset.theme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", resolved === "dark" ? "#141515" : "#e6e7dd");
  }
  const btn = document.querySelector("#color-mode-toggle");
  if (btn) {
    btn.setAttribute("aria-pressed", String(resolved === "dark"));
  }
  syncColorThemeTooltip();
}

function initColorTheme() {
  let saved = "";
  try {
    saved = localStorage.getItem(COLOR_THEME_STORAGE_KEY) || "";
  } catch {
    saved = "";
  }
  applyColorTheme(saved);

  const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
  mq?.addEventListener?.("change", () => {
    let currentSaved = "";
    try {
      currentSaved = localStorage.getItem(COLOR_THEME_STORAGE_KEY) || "";
    } catch {
      currentSaved = "";
    }
    if (!currentSaved) {
      applyColorTheme("");
    }
  });

  document.querySelector("#color-mode-toggle")?.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(COLOR_THEME_STORAGE_KEY, next);
    } catch {
      /* ignore storage errors */
    }
    applyColorTheme(next);
  });
}

function bindEvents() {
  els.enterSite?.addEventListener("click", enterSite);
  els.welcomeGpsBtn?.addEventListener("click", requestWelcomeLocation);
  // Default landing view is the map (see #map-view.is-active in markup).
  document.body.classList.add("view-map");
  syncArchiveControls();

  bindNavigationEvents();

  // Map marker filter (item 6/15/16): one button expands a panel of 4 colour
  // toggles that show/hide each marker category on the map.
  els.mapFilterToggle?.addEventListener("click", (event) => {
    event.stopPropagation();
    closeNavMenu();
    closeMapSearchPopover();
    state.markerFilterOpen = !state.markerFilterOpen;
    if (state.markerFilterOpen) {
      mapLegendHint?.onFilterOpen();
    }
    syncMarkerFilter();
  });
  els.mapFilterPanel?.addEventListener("click", (event) => {
    event.stopPropagation();
    const row = event.target.closest?.("[data-marker-cat]");
    if (!row) {
      return;
    }
    const cat = row.dataset.markerCat;
    state.markerFilter[cat] = !state.markerFilter[cat];
    applyExpandedMarkerGroupAction({ type: "filter-change" });
    syncMarkerFilter();
    renderMapMarkers(filteredUmbrellas());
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
    if (event.target.closest?.("[data-blur-save]")) {
      persistSiteSettings();
      return;
    }
    const preview = event.target.closest?.("[data-blur-preview]");
    if (preview) {
      if (els.mapView?.classList.contains("is-focus-mode")) {
        return;
      }
      startBlurPreview(preview.dataset.blurPreview);
      return;
    }
    if (event.target.closest?.("[data-blur-stop]")) {
      stopBlurPreview();
      return;
    }
    if (event.target.closest?.("[data-blur-reset]")) {
      resetBlurSettings();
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
    // 統計 scope toggle: 自己拍的 / 投稿 — switch which stat set is shown.
    const scopeBtn = event.target.closest?.("[data-stats-scope]");
    if (scopeBtn) {
      state.statsScope = scopeBtn.dataset.statsScope === "contributed" ? "contributed" : "own";
      state.overviewMenuOpen = null;
      renderArchive();
      return;
    }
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

  // Contributed Archive (item 3): toolbar switches grid sort mode / stats; the
  // overview headers sort (contributor = reset to default); ✎ opens the editor;
  // double-clicking a card or a contributor cell jumps to the map detail.
  els.contributedContent?.addEventListener("click", (event) => {
    const modeBtn = event.target.closest?.("[data-contrib-mode]");
    if (modeBtn) {
      const m = modeBtn.dataset.contribMode;
      if (m === state.contributedMode && m !== "stats") {
        state.contributedOrder = state.contributedOrder === "asc" ? "desc" : "asc";
      } else {
        state.contributedMode = m;
        if (m !== "stats") {
          state.contributedOrder = m === "location" ? "asc" : "desc";
        }
        if (m === "location") {
          state.contributedPlaceSelectedKey = "all";
        }
      }
      renderContributedArchive();
      return;
    }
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
    if (event.key !== "Escape") {
      return;
    }
    if (aboutModalOpen) {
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
      imageExpanded: state.imageExpanded,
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
  if (els.mapFilterToggle) {
    els.mapFilterToggle.setAttribute("aria-expanded", String(state.markerFilterOpen));
    els.mapFilterToggle.classList.toggle("is-active", state.markerFilterOpen);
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
  const rect = els.mapFilterToggle.getBoundingClientRect();
  const topbarRect = els.topbar.getBoundingClientRect();
  const panelWidth = els.mapFilterPanel.getBoundingClientRect().width;
  const centerX = rect.left + rect.width / 2;
  const left = Math.round(Math.max(12, Math.min(window.innerWidth - panelWidth - 12, centerX - panelWidth / 2)));
  els.mapFilterPanel.style.left = `${left}px`;
  els.mapFilterPanel.style.top = `${Math.round(topbarRect.bottom + 4)}px`;
  els.mapFilterPanel.style.setProperty("--caret-left", `${centerX - left}px`);
  attachBubbleShape(els.mapFilterPanel);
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

  // Time 标签默认显示 Lucide 排序箭头，通过旋转切换降序（↓）/升序（↑）。
  els.archiveModeControls.forEach((button) => {
    const m = button.dataset.archiveMode;
    if (m !== "time") {
      return;
    }
    const arrow = button.querySelector(".sort-arrow");
    if (!arrow) {
      return;
    }
    arrow.classList.toggle("is-asc", state.archiveOrder === "asc");
  });
}

// v155: 「JA / EN」两段里，把当前语言那段加粗（is-active），另一段变淡。
function syncLanguageMenu() {
  document.querySelectorAll("#language-toggle .lang-opt, #about-lang-toggle .lang-opt").forEach((opt) => {
    const isActive = opt.dataset.lang === state.lang;
    opt.classList.toggle("is-active", isActive);
    opt.setAttribute("aria-current", isActive ? "true" : "false");
  });
}


function lerp(a, b, n) {
  return (1 - n) * a + n * b;
}

function setWelcomeGpsState(mode) {
  const btn = els.welcomeGpsBtn;
  if (!btn) return;
  if (mode === "locating") {
    btn.disabled = true;
    btn.classList.remove("is-failed");
    btn.textContent = "Locating…";
  } else if (mode === "failed") {
    btn.disabled = true;
    btn.classList.add("is-failed");
    btn.textContent = "Location unavailable";
  } else {
    btn.disabled = false;
    btn.classList.remove("is-failed");
    btn.textContent = "Enable location";
  }
}

function requestWelcomeLocation() {
  if (!els.welcomeGpsBtn || els.welcomeGpsBtn.disabled) return;
  if (!navigator.geolocation) {
    setWelcomeGpsState("failed");
    return;
  }
  setWelcomeGpsState("locating");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      if (isInsideJapan(coords)) {
        state.entryTargetCenter = coords;
        state.entryTargetZoom = DEFAULT_MAP_ZOOM;
        state.entryNotice = null;
      } else {
        state.entryNotice = "outside";
      }
      if (els.welcomeGpsBtn) els.welcomeGpsBtn.hidden = true;
      enterSite();
    },
    () => {
      setWelcomeGpsState("failed");
    },
    { enableHighAccuracy: false, timeout: 6000, maximumAge: 60000 },
  );
}

function enterSite() {
  document.body.classList.add("is-entered");
  mapLegendHint?.onEnterSite();
  window.setTimeout(() => {
    if (document.body.classList.contains("is-entered") && !state.welcomeBlurOpen) {
      if (els.welcome) els.welcome.hidden = true;
    }
  }, 960);

  if (state.googleReady) {
    google.maps.event.trigger(state.map, "resize");
    renderMapMarkers(filteredUmbrellas());
    playEntryZoom();
  }
}

// On the first entry, sweep the camera from a whole-main-island scale down to
// the default city view. Runs once per session.
function playEntryZoom() {
  if (state.entryZoomPlayed || !state.googleReady || !state.map) {
    return;
  }
  state.entryZoomPlayed = true;

  const startCenterObj = state.map.getCenter();
  const startLat = startCenterObj ? startCenterObj.lat() : ENTRY_JAPAN_CENTER.lat;
  const startLng = startCenterObj ? startCenterObj.lng() : ENTRY_JAPAN_CENTER.lng;
  const targetCenter = state.entryTargetCenter || { lat: startLat, lng: startLng };
  const endZoom = Number.isFinite(state.entryTargetZoom) ? state.entryTargetZoom : DEFAULT_MAP_ZOOM;
  const deltaZoom = endZoom - ENTRY_START_ZOOM;
  const startTime = performance.now();
  // 未点击 Enter 前地图停在日本列岛视角（ENTRY_JAPAN_CENTER / ENTRY_START_ZOOM），
  // 点击后按指数缩放比例反比插值中心点，确保镜头笔直奔向目标定位点，不会先拐向东京再横移。
  const step = (now) => {
    const t = Math.min((now - startTime) / ENTRY_ZOOM_ANIMATION_MS, 1);
    const eased = easeInOutCubic(t);
    const centerWeight =
      Math.abs(deltaZoom) > 0.01
        ? (1 - Math.pow(2, -deltaZoom * eased)) / (1 - Math.pow(2, -deltaZoom))
        : eased;
    setMapCamera(
      {
        lat: lerp(startLat, targetCenter.lat, centerWeight),
        lng: lerp(startLng, targetCenter.lng, centerWeight),
      },
      lerp(ENTRY_START_ZOOM, endZoom, eased),
    );
    if (t < 1) {
      requestAnimationFrame(step);
    } else {
      setMapCamera(targetCenter, endZoom);
      flashEntryNotice();
    }
  };
  requestAnimationFrame(step);
}

// 进场动画结束后弹一次定位提示（跟随当前界面语言单行显示）。只弹一次，弹完清空。
function flashEntryNotice() {
  const notice = ENTRY_NOTICES[state.entryNotice];
  state.entryNotice = null;
  if (notice) {
    flashMapToast(state.lang === "en" ? notice.en : notice.ja);
  }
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

function isInsideJapan(coords) {
  return (
    coords.lat >= JAPAN_BOUNDS.minLat &&
    coords.lat <= JAPAN_BOUNDS.maxLat &&
    coords.lng >= JAPAN_BOUNDS.minLng &&
    coords.lng <= JAPAN_BOUNDS.maxLng
  );
}

// Web Mercator world coordinates in a 256px tile at zoom 0 (multiply by 2^zoom
// for pixels). Lets us test "would this marker be on screen" purely from math,
// without waiting for a live map to become idle.
function latLngToWorldPoint(lat, lng) {
  const siny = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  return {
    x: 256 * (0.5 + lng / 360),
    y: 256 * (0.5 - Math.log((1 + siny) / (1 - siny)) / (4 * Math.PI)),
  };
}

// How many of `items` fall inside a canvasW×canvasH-pixel screen centred on
// `center` at `zoom`. 用户 task 2: counts ALL points (筛选隐藏的也算).
function countMarkersOnScreen(center, zoom, items, canvasW, canvasH) {
  const scale = Math.pow(2, zoom);
  const c = latLngToWorldPoint(center.lat, center.lng);
  const halfW = canvasW / 2 / scale;
  const halfH = canvasH / 2 / scale;
  let count = 0;
  for (const it of items) {
    const w = latLngToWorldPoint(it.coordinates.lat, it.coordinates.lng);
    if (Math.abs(w.x - c.x) <= halfW && Math.abs(w.y - c.y) <= halfH) {
      count += 1;
    }
  }
  return count;
}

// 任务5：在一堆标点里找离 point 最近的一个（经纬度平方距离，够用）。无标点返回 null。
function nearestMarkerTo(point, items) {
  let best = null;
  let bestDist = Infinity;
  for (const it of items) {
    const dLat = it.coordinates.lat - point.lat;
    const dLng = it.coordinates.lng - point.lng;
    const dist = dLat * dLat + dLng * dLng;
    if (dist < bestDist) {
      bestDist = dist;
      best = it;
    }
  }
  return best;
}

// 任务5：无定位时的回退视图 —— 保持东京 13 级，优先落在东京站；
// 若东京站一屏内不足超过 5 个标点，则在东京范围（30km 内）找离东京站最近、
// 且一屏内包含超过 5 个标点的位置作为中心。没有任何带坐标的标点时退回东京站坐标。
function getTokyoFallbackView() {
  const items = state.umbrellas.filter(hasCoordinates);
  const canvas = els.mapCanvas;
  const canvasW = canvas?.clientWidth || window.innerWidth || 1280;
  const canvasH = canvas?.clientHeight || window.innerHeight || 800;
  // 扣掉手机顶部地址栏/导航胶囊、底部工具栏及边缘留白，只统计真正肉眼可见的安全区。
  const safeW = Math.round(canvasW * 0.82);
  const safeH = Math.round(canvasH * 0.62);
  const minCount = 6; // 超过 5 个标点

  if (countMarkersOnScreen(DEFAULT_MAP_CENTER, TOKYO_FALLBACK_ZOOM, items, safeW, safeH) >= minCount) {
    return { center: DEFAULT_MAP_CENTER, zoom: TOKYO_FALLBACK_ZOOM };
  }

  const cosLat = Math.cos((DEFAULT_MAP_CENTER.lat * Math.PI) / 180);
  const distKm = (coord) => {
    const dLat = (coord.lat - DEFAULT_MAP_CENTER.lat) * 111;
    const dLng = (coord.lng - DEFAULT_MAP_CENTER.lng) * 111 * cosLat;
    return Math.hypot(dLat, dLng);
  };

  const tokyoCandidates = items
    .map((item) => ({ coord: item.coordinates, dist: distKm(item.coordinates) }))
    .filter((entry) => entry.dist <= 30)
    .sort((a, b) => a.dist - b.dist);

  for (const entry of tokyoCandidates) {
    if (countMarkersOnScreen(entry.coord, TOKYO_FALLBACK_ZOOM, items, safeW, safeH) >= minCount) {
      return { center: entry.coord, zoom: TOKYO_FALLBACK_ZOOM };
    }
  }

  const nearest = nearestMarkerTo(DEFAULT_MAP_CENTER, items);
  return {
    center: nearest ? nearest.coordinates : DEFAULT_MAP_CENTER,
    zoom: TOKYO_FALLBACK_ZOOM,
  };
}

// 定位成功且在日本境内的落点（用户 2026-08-04 规则）：
//   A —— 默认 15 级屏幕上已经能看到伞 → 就停在你所在位置，不提示。
//   B+C —— 看不到伞 → 保持 15 级、移到「离你最近的那把伞」，提示 sparse。
function resolveInJapanView(here) {
  const items = state.umbrellas.filter(hasCoordinates);
  const canvas = els.mapCanvas;
  const canvasW = canvas?.clientWidth || window.innerWidth || 1280;
  const canvasH = canvas?.clientHeight || window.innerHeight || 800;
  if (countMarkersOnScreen(here, DEFAULT_MAP_ZOOM, items, canvasW, canvasH) > 0) {
    return { center: here, zoom: DEFAULT_MAP_ZOOM, notice: null };
  }
  const nearest = nearestMarkerTo(here, items);
  return {
    center: nearest ? nearest.coordinates : DEFAULT_MAP_CENTER,
    zoom: NEAREST_MARKER_ZOOM,
    notice: "sparse",
  };
}

// Resolves to { center, zoom, notice }. 规则（用户 2026-08-04）：
//   定位成功·在日本 → resolveInJapanView（A 无提示 / B+C sparse）
//   定位成功·境外   → 东京兜底 + outside
//   拒绝/超时/不支持 → 东京兜底 + failed
function getInitialMapCenter() {
  const tokyo = getTokyoFallbackView();
  const failed = { ...tokyo, notice: "failed" };
  if (!navigator.geolocation) {
    return Promise.resolve(failed);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) {
        return;
      }
      settled = true;
      resolve(result);
    };

    const timeoutId = window.setTimeout(() => finish(failed), GEOLOCATION_TIMEOUT_MS);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        window.clearTimeout(timeoutId);
        const here = { lat: position.coords.latitude, lng: position.coords.longitude };
        // 只有确认在日本境内才跳到真实位置；境外当作「已移到东京」处理并提示 outside。
        finish(isInsideJapan(here) ? resolveInJapanView(here) : { ...tokyo, notice: "outside" });
      },
      () => {
        window.clearTimeout(timeoutId);
        finish(failed);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 60000,
        timeout: GEOLOCATION_TIMEOUT_MS,
      },
    );
  });
}

// 地图上的一次性小提示（右下浮出，几秒后自动消失）。用于定位失败等轻量反馈。
let mapToastTimer = null;
function flashMapToast(message) {
  const host = els.mapView || document.querySelector("#map-view");
  if (!host) {
    return;
  }
  let toast = host.querySelector(".map-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "map-toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    host.appendChild(toast);
  }
  toast.textContent = message;
  // 触发进入动画：先去掉再下一帧加上。
  toast.classList.remove("is-show");
  void toast.offsetWidth;
  toast.classList.add("is-show");
  window.clearTimeout(mapToastTimer);
  mapToastTimer = window.setTimeout(() => toast.classList.remove("is-show"), 3600);
}

function restartLocateFeedback() {
  const button = els.locateMe;
  if (!button) return () => {};
  const token = ++locateFeedbackToken;
  const startedAt = performance.now();
  button.classList.remove("is-locating");
  // Force the CSS animation timeline to restart even when the previous click
  // finished recently and the class value would otherwise look unchanged.
  void button.offsetWidth;
  button.classList.add("is-locating");

  return () => {
    const remaining = Math.max(0, 440 - (performance.now() - startedAt));
    window.setTimeout(() => {
      if (locateFeedbackToken === token) {
        button.classList.remove("is-locating");
      }
    }, remaining);
  };
}

// 定位按钮：把地图移到用户当前位置（用户 2026-07-05 要求）。用浏览器地理定位，
// 拿到坐标后 panTo 过去并适当放大。失败会给一句轻提示（用户 item2：手机上点了没反应，
// 多半是用 http 的局域网 IP 打开——iOS Safari 只在 https/localhost 才允许定位，会直接
// 拒绝且不弹权限框；上线到 https 就正常）。
function goToMyLocation() {
  if (!state.googleReady) {
    return;
  }
  const done = restartLocateFeedback();
  // 非安全环境（http 的局域网 IP 等）：浏览器根本不会弹权限框，直接说明原因。
  if (!window.isSecureContext || !navigator.geolocation) {
    flashMapToast(
      state.lang === "ja"
        ? "位置情報は https（またはlocalhost）でのみ利用できます"
        : "Location needs https (or localhost) to work",
    );
    done();
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (position) => {
      done();
      const here = { lat: position.coords.latitude, lng: position.coords.longitude };
      state.map.panTo(here);
      const z = state.map.getZoom() || DEFAULT_MAP_ZOOM;
      state.map.setZoom(Math.max(z, 14));
    },
    (error) => {
      done();
      const ja = state.lang === "ja";
      const msg =
        error && error.code === error.PERMISSION_DENIED
          ? ja
            ? "位置情報の利用が許可されていません"
            : "Location permission was denied"
          : ja
            ? "現在地を取得できませんでした"
            : "Couldn't get your location";
      flashMapToast(msg);
    },
    { enableHighAccuracy: true, maximumAge: 60000, timeout: GEOLOCATION_TIMEOUT_MS },
  );
}

// 任务4：随机跳到一个标点。从「当前筛选后」的带坐标标点里随机挑一个，平移过去并
// 保证够近能看清（比 16 级还远就拉到 16）。用户后续会细调跳转效果。
function goToRandomMarker() {
  if (!state.googleReady) {
    return;
  }
  const items = filteredUmbrellas().filter(hasCoordinates);
  if (!items.length) {
    return;
  }
  const pick = items[Math.floor(Math.random() * items.length)];
  // 用户 item8：随机后直接打开这个标点的详情页（不是只平移）。selectUmbrella(focus)
  // 会带动画把镜头移过去 + 打开详情，正好满足 item7「要移动过去」+ item8「打开详情」。
  selectUmbrella(pick.id, { focus: true, showGestureTip: true });
}

// 任务4：当前画面里一个标点都没有时才出现的「回到最近的标点」。以当前地图中心为基准
// 找最近的带坐标标点，平移过去；若比默认级还远，拉回默认级让它落进视野。
function goToNearestMarkerOnScreen() {
  if (!state.googleReady) {
    return;
  }
  const items = filteredUmbrellas().filter(hasCoordinates);
  const center = state.map.getCenter();
  if (!items.length || !center) {
    return;
  }
  const nearest = nearestMarkerTo({ lat: center.lat(), lng: center.lng() }, items);
  if (!nearest) {
    return;
  }
  if (state.nearestWalkVisited) {
    state.nearestWalkVisited.clear();
  }
  selectUmbrella(nearest.id, { focus: true });
}

// 详情页「最近标点」漫步：以当前聚焦的伞为起点，找地理距离最近且未逛过的下一把伞并切过去（不走回头路）。
function goToNextNearestUmbrella() {
  if (!state.googleReady) {
    return;
  }
  const cur = currentFocusedItem();
  if (!cur || !hasCoordinates(cur)) {
    goToNearestMarkerOnScreen();
    return;
  }
  if (!state.nearestWalkVisited) {
    state.nearestWalkVisited = new Set();
  }
  state.nearestWalkVisited.add(cur.id);
  const all = filteredUmbrellas().filter(hasCoordinates);
  if (all.length <= 1) {
    return;
  }
  let candidates = all.filter((item) => !state.nearestWalkVisited.has(item.id));
  if (!candidates.length) {
    state.nearestWalkVisited.clear();
    state.nearestWalkVisited.add(cur.id);
    candidates = all.filter((item) => item.id !== cur.id);
  }
  const next = nearestMarkerTo(cur.coordinates, candidates);
  if (!next) {
    return;
  }
  state.nearestWalkVisited.add(next.id);
  selectUmbrella(next.id, { focus: true });
}

// 任务4：地图每次停下(idle)时判断当前画面里有没有标点，没有就露出「回到最近」按钮。
// 「随机」按钮常显，聚焦详情时整组按钮由 CSS 隐藏，这里只管 nearest 的显隐。
function updateNearestFabVisibility() {
  if (!els.nearestMarker) {
    return;
  }
  if (!state.googleReady || !state.map) {
    els.nearestMarker.hidden = true;
    return;
  }
  const items = filteredUmbrellas().filter(hasCoordinates);
  const center = state.map.getCenter();
  if (!items.length || !center) {
    els.nearestMarker.hidden = true;
    return;
  }
  const canvas = els.mapCanvas;
  const canvasW = canvas?.clientWidth || window.innerWidth || 1280;
  const canvasH = canvas?.clientHeight || window.innerHeight || 800;
  const zoom = state.map.getZoom() || DEFAULT_MAP_ZOOM;
  const onScreen = countMarkersOnScreen(
    { lat: center.lat(), lng: center.lng() },
    zoom,
    items,
    canvasW,
    canvasH,
  );
  els.nearestMarker.hidden = onScreen > 0;
}

// 一个按钮循环三种地图（用户要求）：卫星1(无字) → 卫星2(有字) → 普通 → 卫星1…
// 对应 state：卫星1 = satellite+labels off；卫星2 = satellite+labels on；普通 = roadmap。
function cycleMapType() {
  if (!state.googleReady) {
    return;
  }
  if (state.mapBase === "satellite" && !state.mapLabels) {
    state.mapLabels = true; // 卫星1 → 卫星2
  } else if (state.mapBase === "satellite" && state.mapLabels) {
    state.mapBase = "roadmap"; // 卫星2 → 普通
  } else {
    state.mapBase = "satellite"; // 普通 → 卫星1
    state.mapLabels = false;
  }
  applyMapType();
  syncMapTypeButton();
  syncMapLayers(); // 编辑面板跟着切到当前那套（仅本地）
}

// 切换地图按钮的三个图标（用户手绘，基于 Lucide map）：一张地图折成三格，
// 斜线画在第 1/2/3 格里，表示当前是哪张地图（卫星1/卫星2/普通）。不再用数字角标。
const MAP_SWITCH_OUTLINE =
  '<path d="M14.1,5.6c0.6,0.3,1.2,0.3,1.8,0l3.7-1.8c0.5-0.2,1.1,0,1.3,0.4C21,4.3,21,4.5,21,4.6v12.8c0,0.4-0.2,0.7-0.6,0.9l-4.6,2.3c-0.6,0.3-1.2,0.3-1.8,0l-4.2-2.1c-0.6-0.3-1.2-0.3-1.8,0l-3.7,1.8c-0.5,0.2-1.1,0-1.3-0.4C3,19.7,3,19.5,3,19.4V6.6c0-0.4,0.2-0.7,0.6-0.9l4.6-2.3c0.6-0.3,1.2-0.3,1.8,0L14.1,5.6z"/><path d="M15,5.8v15"/><path d="M9,3.2v15"/>';
const MAP_SWITCH_HATCH = [
  '<path d="M3,13.5l6-3"/><path d="M3,17.4l6-3"/><path d="M3,9.6l6-3"/>', // 左格
  '<path d="M9,10.5l6,3"/><path d="M9,14.4l6,3"/><path d="M9,6.6l6,3"/>', // 中格
  '<path d="M15,13.5l6-3"/><path d="M15,17.4l6-3"/><path d="M15,9.6l6-3"/>', // 右格
];
function mapSwitchIconSvg(num) {
  const hatch = MAP_SWITCH_HATCH[Math.min(Math.max(num, 1), 3) - 1];
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${MAP_SWITCH_OUTLINE}${hatch}</svg>`;
}

// 当前地图对应的图标数字：卫星1=1、卫星2=2、普通=3。
function mapTypeNumber() {
  if (state.mapBase === "roadmap") {
    return 3;
  }
  return state.mapLabels ? 2 : 1;
}

// The actual Google map type id. 用户 T6: satellite always uses "hybrid" so the label
// layer EXISTS and can be shown/hidden per-category by the filter (the plain
// "satellite" type has no label layer, so 卫星1 could never reveal text). The clean
// look of 卫星1 comes from the base style hiding all labels, not from the map type.
function effectiveMapTypeId() {
  if (state.mapBase === "roadmap") {
    return "roadmap";
  }
  return "hybrid";
}

// Base styles for the active map + the per-set category overrides. 用户 T5: the
// satellite base hides EVERY label (and the road lines) so nothing leaks through when
// all filters are off; the category set then layers specific labels back on top.
function currentMapStyles() {
  const base = state.mapBase === "roadmap" ? mapStyles : SATELLITE_BASE_STYLES;
  return [...base, ...categoryStyleRules()];
}

// Re-push styles to the live map (after a tuning change or threshold-crossing zoom).
function applyMapCategoryStyles() {
  if (state.googleReady) {
    state.map.setOptions({ styles: currentMapStyles() });
  }
}

function applyMapType() {
  if (state.googleReady) {
    state.map.setMapTypeId(effectiveMapTypeId());
    state.map.setOptions({ styles: currentMapStyles() });
  }
}

// Re-apply styles as the zoom changes, but only when the active set actually uses a
// per-category zoom threshold (so we don't call setOptions on every zoom frame).
function refreshSatellitePoi() {
  if (!state.googleReady) {
    return;
  }
  if (anyCategoryHasThreshold()) {
    applyMapCategoryStyles();
  }
}

function syncMapTypeButton() {
  const onSatellite = state.mapBase === "satellite";
  const lang = state.lang;
  // Normal (roadmap) map has light tiles, so the top-right nav switches to black
  // (only takes visible effect on the map view — see CSS `.view-map.is-roadmap`).
  document.body.classList.toggle("is-roadmap", !onSatellite);
  if (els.mapTypeToggle) {
    // 一个按钮循环三态；图标中间显示当前地图编号（1/2/3），tooltip 说下一张。
    const num = mapTypeNumber();
    const currentName =
      num === 1
        ? { ja: "衛星", en: "Satellite" }
        : num === 2
          ? { ja: "ラベル", en: "Hybrid" }
          : { ja: "地図", en: "Map" };
    const labelEl = els.mapTypeToggle.querySelector(".map-type-label");
    if (labelEl) {
      labelEl.textContent = currentName[lang] || currentName.ja;
    }
    const nextHint =
      num === 1
        ? { ja: "衛星2（文字）へ", en: "To satellite 2 (labels)" }
        : num === 2
          ? { ja: "普通地図へ", en: "To normal map" }
          : { ja: "衛星1へ", en: "To satellite 1" };
    els.mapTypeToggle.setAttribute("aria-label", nextHint[lang] || nextHint.ja);
    els.mapTypeToggle.setAttribute("title", nextHint[lang] || nextHint.ja);
    if (els.mapTypeIco) {
      els.mapTypeIco.innerHTML = mapSwitchIconSvg(num);
    }
  }
  // The map-layers switches only apply to the plain map (hidden on satellite).
  syncMapLayers();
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
  return state.umbrellas.slice();
}

function render() {
  const items = filteredUmbrellas();

  if (!items.some((item) => item.id === state.selectedId)) {
    state.selectedId = null;
  }
  if (!items.some((item) => item.id === state.focusMarkerId)) {
    state.focusMarkerId = null;
  }

  renderMapMarkers(items);
  renderFocusImage();
  // 任务6：renderArchive 现在是统一分发器（内部按标签决定渲染 fieldwork/合并/投稿），
  // 不再单独调 renderContributedArchive / syncArchiveScope。
  renderArchive();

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

function renderMapMarkers(items) {
  if (!state.googleReady) {
    return;
  }
  // 欢迎页（未点击 Enter）或工作台「欢迎页模糊」实时预览时，不渲染地图标点，进入后再加载。
  if (!document.body.classList.contains("is-entered") || state.welcomeBlurOpen) {
    items = [];
  }

  // Search filters the sidebar and result count, but an opened collection must
  // still reveal every member on the map at its own coordinates.
  const expandedGroupId = state.markerGroupExpanded.values().next().value || null;
  const mapItems = includeExpandedMarkerGroupMembers(items, state.umbrellas, expandedGroupId);
  // Hide categories switched off in the map filter (item 6/15/16). 用户 #3: the
  // filter now applies in edit mode too, so you can narrow the map while editing.
  const allVisible = mapItems
    .filter(hasCoordinates)
    .filter((item) => state.markerFilter[markerCategory(item)] !== false);
  const groups = groupMarkerItems(allVisible);
  const collapsedGroups = new Map(
    [...groups.entries()].filter(([groupId, members]) =>
      members.length > 1 && !state.editMode && !state.markerGroupExpanded.has(groupId),
    ),
  );
  const groupMarkerGroups = new Map(
    [...groups.entries()].filter(([groupId, members]) =>
      members.length > 1 && (state.editMode || !state.markerGroupExpanded.has(groupId)),
    ),
  );
  const manualGroupCandidates = [...groupMarkerGroups.entries()].map(([groupId, members]) => {
    const coordinates = markerGroupPositionFor(members, siteMarkerGroupSettingsFor(groupId));
    if (!coordinates) return null;
    return {
      id: `manual:${groupId}`,
      markerGroupId: groupId,
      manualCollection: true,
      recordCount: members.length,
      locationLevels: sharedLocationLevels(members),
      coordinates,
      recordItems: members,
    };
  }).filter(Boolean);
  const manualGroupMemberIds = new Set([...groups.values()]
    .filter((members) => members.length > 1)
    .flatMap((members) => members.map((item) => item.id)),
  );
  const autoCandidates = [
    ...allVisible
      .filter((item) => !manualGroupMemberIds.has(item.id))
      .map((item) => item.markerGroupId ? { ...item, markerGroupId: "" } : item),
    ...manualGroupCandidates,
  ];
  const autoGroups = state.editMode || !getWorldProjection() ? [] : autoClusterMarkerItems(
    autoCandidates,
    (item) => getLatLngScreenPoint(new google.maps.LatLng(item.coordinates.lat, item.coordinates.lng)),
    {
      zoom: state.map.getZoom(),
      maxZoom: autoMarkerClusterMaxZoom(),
      radius: AUTO_MARKER_CLUSTER_RADIUS,
    },
  );
  const autoGroupEntities = autoGroups.flatMap(flattenAutoGroupEntities);
  const autoGroupedRecordIds = new Set(autoGroupEntities.flatMap((member) =>
    member.manualCollection ? member.recordItems.map((item) => item.id) : [member.id],
  ));
  const autoGroupedManualGroupIds = new Set(autoGroupEntities
    .filter((member) => member.manualCollection)
    .map((member) => member.markerGroupId),
  );
  const collapsedMemberIds = new Set([
    ...[...collapsedGroups.values()].flat().map((item) => item.id),
    ...autoGroupedRecordIds,
  ]);
  const visible = allVisible.filter((item) => !collapsedMemberIds.has(item.id));
  const visibleIds = new Set(visible.map((item) => item.id));

  // Markers are UPDATED in place, never torn down + recreated wholesale: a full
  // rebuild blanked every pin for a frame, so clicking a pin made it blink/jump
  // right as the focus animation started (用户 T1/T3). Only pins that actually
  // disappeared (filtered out / deleted) are removed.
  state.markers.forEach((marker, id) => {
    if (!visibleIds.has(id)) {
      stopMarkerIconAnimation(id);
      state.markerVisualStates.delete(id);
      marker.setMap(null);
      state.markers.delete(id);
    }
  });

  const activeGroupIds = new Set([...groupMarkerGroups.keys()].filter((groupId) => !autoGroupedManualGroupIds.has(groupId)));
  state.markerGroupMarkers.forEach((marker, groupId) => {
    if (!activeGroupIds.has(groupId)) {
      marker.setMap(null);
      state.markerGroupMarkers.delete(groupId);
    }
  });

  let hadAutoClusterRemoved = false;
  const activeAutoGroupIds = new Set(autoGroups.map((group) => group.id));
  state.autoMarkerGroupMarkers.forEach((marker, groupId) => {
    if (!activeAutoGroupIds.has(groupId)) {
      hadAutoClusterRemoved = true;
      state.autoMarkerGroupMarkers.delete(groupId);
      fadeOutAndRemoveMarker(marker, 180);
    }
  });

  visible.forEach((item) => {
    const visual = markerVisualForItem(item);
    const icon = markerIcon(visual);
    const displayPosition = (state.editMode && state.pendingCoords[item.id]) || item.coordinates;
    const existing = state.markers.get(item.id);
    if (existing) {
      const pos = existing.getPosition();
      if (!pos || pos.lat() !== displayPosition.lat || pos.lng() !== displayPosition.lng) {
        existing.setPosition(displayPosition);
      }
      const draggable = Boolean(state.editMode && state.editingId === item.id);
      const draggableChanged = existing.getDraggable() !== draggable;
      if (draggableChanged) {
        existing.setDraggable(draggable);
      }
      setMarkerVisual(existing, item, { animate: !draggableChanged, force: draggableChanged });
      existing.setZIndex(markerZIndex(item));
      if (state.editingId === item.id) {
        localEditor?.syncEditingBadgeMarker();
      }
      return;
    }

    const id = item.id;
    const marker = new google.maps.Marker({
      map: state.map,
      position: displayPosition,
      title: id,
      icon,
      // Explicit, latitude-based z-order: overlapping pins (e.g. 8680 / aaa(1))
      // must never swap front-to-back while zooming — with a DISTINCT zIndex per pin
      // the canvas renderer draws them in a fixed order, so close pairs never flicker.
      zIndex: markerZIndex(item),
      draggable: Boolean(state.editMode && state.editingId === item.id),
      // 用户 T3 (v122): OPTIMIZED markers (the default) are painted on the map's own
      // canvas, so during the focus zoom-in animation they move in perfect lockstep
      // with the tiles. `optimized:false` DOM markers lagged the camera by a frame
      // (Google re-projects their left/top out of sync with the tile transform),
      // which is what made a pin visibly "drop" then settle when opened (8665/8755/
      // 8766). The distinct zIndex above keeps the canvas order stable = no flicker.
    });
    state.markerVisualStates.set(id, visual);
    if (hadAutoClusterRemoved && (!expandedGroupId || item.markerGroupId !== expandedGroupId)) {
      animateMarkerPopIn(marker, 0);
    }

    // Handlers look the item up fresh by id — the marker now outlives data edits
    // (in-place updates above), so a captured `item` object could go stale.
    const liveItem = () => state.umbrellas.find((entry) => entry.id === id);
    marker.addListener("click", (event) => {
      event.domEvent?.stopPropagation?.();
      // A drag often fires a trailing click — ignore it so it can't reopen the
      // editor and wipe the just-dragged coordinates.
      if (performance.now() < (state.suppressMarkerClickUntil || 0)) {
        return;
      }
      const focusMaskHandoffStartPoint = markerGroupFocusHandoffPoint(
        state.markerGroupFocusId,
        els.mapCanvas.getBoundingClientRect(),
      );
      applyExpandedMarkerGroupAction(item.markerGroupId
        ? { type: "member-click", groupId: item.markerGroupId }
        : { type: "other-marker-click" });
      if (state.editMode) {
        localEditor?.openEditor(id);
        return;
      }
      state.ignoreFocusCloseUntil = performance.now() + 180;
      // #5: clicking the already-focused marker again (after panning/zooming it
      // out of the clear circle) re-centres it instead of doing nothing.
      if (state.focusMarkerId === id) {
        state.focusPositionedId = null;
      }
      selectUmbrella(id, { focus: true, focusMaskHandoffStartPoint, showGestureTip: true });
    });
    marker.addListener("dragstart", () => {
      localEditor?.onMarkerDragStart(id);
    });
    marker.addListener("dragend", (event) => {
      state.suppressMarkerClickUntil = performance.now() + 500;
      const lat = event.latLng?.lat();
      const lng = event.latLng?.lng();
      const coords = typeof lat === "number" && typeof lng === "number" ? { lat, lng } : null;
      localEditor?.onMarkerDragEnd(id, coords);
    });
    marker.addListener("mouseover", () => {
      const it = liveItem();
      if (it) {
        setMarkerVisual(marker, it, { hover: true });
      }
    });
    marker.addListener("mouseout", () => {
      const it = liveItem();
      if (it) {
        setMarkerVisual(marker, it);
      }
    });
    state.markers.set(id, marker);
  });

  groupMarkerGroups.forEach((members, groupId) => {
    if (!autoGroupedManualGroupIds.has(groupId)) renderMarkerGroupMarker(groupId, members);
  });
  autoGroups.forEach(renderAutoMarkerGroupMarker);

  if (state.suppressNextFit) {
    state.suppressNextFit = false;
  }
}

function renderMarkerGroupMarker(groupId, members, { hover = false } = {}) {
  const center = markerGroupPositionFor(members, siteMarkerGroupSettingsFor(groupId));
  if (!center) return;
  const representative = members[0];
  const countText = members.length > 99 ? "99+" : String(Math.max(0, members.length));
  const visual = {
    category: "own",
    stateKey: "normal",
    hover,
    flagColor: "",
    partColors: activeMarkerSettings().markerGroupStyle,
    countText,
  };
  const groupIcon = markerIcon(visual);
  const groupName = siteMarkerGroupName(groupId, representative.markerGroupName || groupId, null, "en");
  const existing = state.markerGroupMarkers.get(groupId);
  if (existing) {
    existing.setPosition(center);
    existing.setIcon(groupIcon);
    existing.setLabel(null);
    existing.setTitle(`${groupName} · ${members.length}`);
    existing.setDraggable(state.editMode);
    return;
  }
  const marker = new google.maps.Marker({
    map: state.map,
    position: center,
    title: `${groupName} · ${members.length}`,
    icon: groupIcon,
    zIndex: markerZIndex(representative) + 1,
    optimized: false,
    draggable: state.editMode,
  });
  const refreshGroupHover = (isHovered) => {
    const currentMembers = filteredUmbrellas()
      .filter((item) => item.markerGroupId === groupId && hasCoordinates(item))
      .filter((item) => state.markerFilter[markerCategory(item)] !== false);
    renderMarkerGroupMarker(groupId, currentMembers, { hover: isHovered });
  };
  marker.addListener("click", (event) => {
    event.domEvent?.stopPropagation?.();
    const currentMembers = filteredUmbrellas()
      .filter((item) => item.markerGroupId === groupId && hasCoordinates(item))
      .filter((item) => state.markerFilter[markerCategory(item)] !== false);
    if (state.editMode) {
      localEditor?.openMarkerGroupEditor(groupId);
      return;
    }
    const nextGroupId = nextExpandedMarkerGroup(state.markerGroupExpanded.values().next().value || null, {
      type: "group-click",
      groupId,
      editMode: false,
    });
    if (!nextGroupId) {
      applyExpandedMarkerGroupAction({ type: "group-click", groupId });
      return;
    }
    const focusMode = els.mapView?.classList.contains("is-focus-mode");
    const focusMaskHandoffStartPoint = markerGroupFocusHandoffPoint(
      state.markerGroupFocusId,
      els.mapCanvas.getBoundingClientRect(),
      {
        focusMode,
        focusScreenPoint: currentFocusMaskScreenPoint() || (focusMode ? getFocusTargetScreenPoint() : null),
      },
    );
    if (shouldCloseFocusBeforeMarkerGroupExpansion({
      focusMode,
      editMode: state.editMode,
    })) {
      // Keep the current map camera. The collection focus animation will start
      // from this exact view, while the stale ordinary detail/blur state is removed.
      closeFocusMode({ reason: "group-expand" });
    }
    expandMarkerGroup(groupId, currentMembers, { focusMaskHandoffStartPoint });
  });
  marker.addListener("mouseover", () => refreshGroupHover(true));
  marker.addListener("mouseout", () => refreshGroupHover(false));
  marker.addListener("dragend", (event) => {
    state.suppressMarkerClickUntil = performance.now() + 500;
    const lat = event.latLng?.lat();
    const lng = event.latLng?.lng();
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    updateSiteMarkerGroupSettings(groupId, { position: { lat, lng } });
    persistSiteSettings();
  });
  state.markerGroupMarkers.set(groupId, marker);
}

function sharedLocationLevels(items = []) {
  const levels = items.map((item) => Array.isArray(item.locationLevels)
    ? item.locationLevels.map((level) => String(level || "").trim()).filter(Boolean)
    : [],
  );
  if (!levels.length) return [];
  const shared = [];
  for (let index = 0; index < Math.min(...levels.map((entry) => entry.length)); index += 1) {
    const candidate = levels[0][index];
    if (levels.some((entry) => entry[index].toLocaleLowerCase() !== candidate.toLocaleLowerCase())) break;
    shared.push(candidate);
  }
  return shared;
}

function flattenAutoGroupEntities(group) {
  if (!group?.members) return [];
  return group.members.flatMap((item) => item.autoCluster ? flattenAutoGroupEntities(item) : [item]);
}

function autoMarkerClusterMaxZoom() {
  const value = Number(SITE_SETTINGS?.autoMarkerClusterMaxZoom);
  return Number.isFinite(value)
    ? Math.min(18, Math.max(3, value))
    : DEFAULT_AUTO_MARKER_CLUSTER_MAX_ZOOM;
}

function refreshAutoMarkerClustersAfterZoom() {
  if (!state.googleReady || !state.map) return;
  const zoom = Number(state.map.getZoom());
  if (state.lastAutoClusterZoom === zoom) return;
  state.lastAutoClusterZoom = zoom;
  renderMapMarkers(filteredUmbrellas());
}

function renderAutoMarkerGroupMarker(group, { hover = false } = {}) {
  if (!group?.members?.length) return;
  const representativeEntity = flattenAutoGroupEntities(group).find((item) => !item.manualCollection)
    || flattenAutoGroupEntities(group)[0];
  const representative = representativeEntity?.recordItems?.[0] || representativeEntity || group.members[0];
  const countText = group.recordCount > 99 ? "99+" : String(Math.max(0, group.recordCount));
  const visual = {
    category: "own",
    stateKey: "normal",
    hover,
    flagColor: "",
    partColors: activeMarkerSettings().autoClusterStyle,
    countText,
  };
  const icon = markerIcon(visual);
  const position = markerGroupCenter(group.members);
  const existing = state.autoMarkerGroupMarkers.get(group.id);
  if (existing) {
    existing.setPosition(position);
    existing.setIcon(icon);
    existing.setLabel(null);
    existing.setTitle(group.regionLabel || "Unknown area");
    existing.autoClusterData = group;
    return;
  }
  const marker = new google.maps.Marker({
    map: state.map,
    position,
    title: group.regionLabel || "Unknown area",
    icon,
    zIndex: markerZIndex(representative) + 1,
    optimized: false,
  });
  marker.autoClusterData = group;
  marker.addListener("click", (event) => {
    event.domEvent?.stopPropagation?.();
    if (els.mapView?.classList.contains("is-focus-mode")) closeFocusMode({ reason: "group-expand" });
    collapseExpandedMarkerGroups();
    const currentGroup = marker.autoClusterData;
    const mapRect = els.mapCanvas.getBoundingClientRect();
    const screenPoints = flattenAutoGroupEntities(currentGroup)
      .flatMap((member) => member.manualCollection && Array.isArray(member.recordItems)
        ? member.recordItems
        : [member],
      )
      .filter(hasCoordinates)
      .map((item) => getLatLngScreenPoint(new google.maps.LatLng(
        Number(item.coordinates.lat),
        Number(item.coordinates.lng),
      )));
    const focusTarget = autoMarkerGroupFocusTarget(currentGroup, state.map.getZoom(), {
      screenPoints,
      viewportWidth: mapRect.width,
      viewportHeight: mapRect.height,
    });
    if (!focusTarget) return;
    animateMarkerToFocus({ coordinates: focusTarget.coordinates }, {
      targetScreenPoint: getMapCenterScreenPoint(),
      targetZoom: focusTarget.targetZoom,
      revealFocusUI: false,
    });
  });
  marker.addListener("mouseover", () => renderAutoMarkerGroupMarker(marker.autoClusterData, { hover: true }));
  marker.addListener("mouseout", () => renderAutoMarkerGroupMarker(marker.autoClusterData));
  state.autoMarkerGroupMarkers.set(group.id, marker);
  animateMarkerPopIn(marker, 0);
}

function cancelMarkerGroupBurstAnimation() {
  if (state.markerGroupBurstFrame) {
    cancelAnimationFrame(state.markerGroupBurstFrame);
    state.markerGroupBurstFrame = 0;
  }
  state.markerGroupCollapsing = false;
}

function fadeOutAndRemoveMarker(marker, duration = 180) {
  if (!marker) return;
  marker.setClickable(false);
  const startTime = performance.now();
  const startOpacity = typeof marker.getOpacity === "function" && Number.isFinite(marker.getOpacity())
    ? marker.getOpacity()
    : 1;
  const step = (now) => {
    if (!marker.getMap()) return;
    const t = Math.min(1, (now - startTime) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    marker.setOpacity(Math.max(0, startOpacity * (1 - eased)));
    if (t < 1) {
      requestAnimationFrame(step);
    } else {
      marker.setMap(null);
    }
  };
  requestAnimationFrame(step);
}

function animateMarkerPopIn(marker, delayMs = 0) {
  if (!marker) return;
  const duration = 180;
  const startAt = performance.now() + delayMs;
  marker.setOpacity(0);
  const step = (now) => {
    if (!marker.getMap()) return;
    if (now < startAt) {
      requestAnimationFrame(step);
      return;
    }
    const t = Math.min(1, (now - startAt) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    marker.setOpacity(eased);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function animateMarkerGroupBurst(groupId, center, members) {
  cancelMarkerGroupBurstAnimation();
  const entries = (members || [])
    .filter(hasCoordinates)
    .map((item) => ({
      marker: state.markers.get(item.id),
      to: item.coordinates,
    }))
    .filter((entry) => entry.marker);
  if (!entries.length || !center) return;

  const duration = 280;
  const startTime = performance.now();
  entries.forEach(({ marker }) => {
    marker.setPosition(center);
    marker.setOpacity(0.15);
  });

  const step = (now) => {
    if (!state.markerGroupExpanded.has(groupId)) {
      state.markerGroupBurstFrame = 0;
      return;
    }
    const t = Math.min(1, (now - startTime) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    entries.forEach(({ marker, to }) => {
      if (!marker.getMap()) return;
      marker.setPosition({
        lat: center.lat + (to.lat - center.lat) * eased,
        lng: center.lng + (to.lng - center.lng) * eased,
      });
      marker.setOpacity(0.15 + 0.85 * eased);
    });
    if (t < 1) {
      state.markerGroupBurstFrame = requestAnimationFrame(step);
    } else {
      state.markerGroupBurstFrame = 0;
      entries.forEach(({ marker, to }) => {
        if (!marker.getMap()) return;
        marker.setPosition(to);
        marker.setOpacity(1);
      });
    }
  };
  state.markerGroupBurstFrame = requestAnimationFrame(step);
}

function collapseOffscreenExpandedMarkerGroup() {
  const expandedGroupId = state.markerGroupExpanded.values().next().value || null;
  if (!expandedGroupId || state.markerGroupCameraAnimating || state.isFocusCameraAnimating || state.markerGroupCollapsing) {
    return;
  }
  if (els.mapView?.classList.contains("is-focus-mode")) return;
  const boundsObj = state.map?.getBounds?.();
  if (!boundsObj) return;
  const ne = boundsObj.getNorthEast();
  const sw = boundsObj.getSouthWest();
  const bounds = { north: ne.lat(), south: sw.lat(), east: ne.lng(), west: sw.lng() };
  const members = state.umbrellas.filter((item) => (item.markerGroupId || "").trim() === expandedGroupId);
  if (areExpandedMarkerGroupMembersOutOfView(members, bounds)) {
    collapseExpandedMarkerGroups({ animate: false });
  }
}

function expandMarkerGroup(groupId, members, { focusMaskHandoffStartPoint = null } = {}) {
  if (!members || members.length < 2) return;
  const center = markerGroupPositionFor(members, siteMarkerGroupSettingsFor(groupId));
  if (!center) return;
  cancelMarkerGroupBurstAnimation();
  const settings = adaptMarkerGroupSettingsForViewport(siteMarkerGroupSettingsFor(groupId));
  state.markerGroupExpandedZoom = Number(settings.focusZoom) || Number(state.map?.getZoom()) || null;
  applyExpandedMarkerGroupAction({ type: "group-click", groupId }, { render: false });
  renderMapMarkers(filteredUmbrellas());
  animateMarkerGroupBurst(groupId, center, members);
  const groupTargetPoint = getMarkerGroupTargetScreenPoint();
  startMarkerGroupFocus(groupId, center, settings, { preview: false, pending: true, focusMaskHandoffStartPoint });
  animateMarkerToFocus({ coordinates: center }, {
    targetScreenPoint: groupTargetPoint,
    focusMaskStartPoint: focusMaskHandoffStartPoint,
    focusMaskTargetPoint: groupTargetPoint,
    targetZoom: settings.focusZoom,
    revealFocusUI: false,
    onComplete: () => {
      state.markerGroupCameraAnimating = false;
      revealApproxLabel();
    },
  });
}

function adaptMarkerGroupSettingsForViewport(settings) {
  if (!settings || !isMobileViewport()) return settings;
  const maxRadius = Math.max(60, Math.floor(window.innerWidth / 2 - 24));
  const baseRadius = Number(settings.radius) || 0;
  if (baseRadius <= maxRadius) return settings;
  const scale = maxRadius / baseRadius;
  return {
    ...settings,
    radius: Math.round(baseRadius * scale),
    feather: Math.round((Number(settings.feather) || 0) * scale),
    focusZoom: Number(((Number(settings.focusZoom) || 18) + Math.log2(scale)).toFixed(2)),
    labelDistance: Math.round((Number(settings.labelDistance) || 0) * scale),
  };
}

function getMarkerGroupTargetScreenPoint() {
  return {
    x: Math.round(window.innerWidth * 0.5),
    y: Math.round(window.innerHeight * 0.5),
  };
}

function startMarkerGroupFocus(groupId, center, settings, { preview = false, pending = false, focusMaskHandoffStartPoint = null } = {}) {
  state.markerGroupFocusId = groupId;
  state.markerGroupFocusPreview = preview;
  state.markerGroupFocusCenter = center;
  els.mapView?.classList.add("is-marker-group-focus");
  els.mapView?.classList.remove("is-blur-approx");
  const target = getMarkerGroupTargetScreenPoint();
  if (els.focusApproxLabel && !preview) {
    els.focusApproxLabel.style.left = `${target.x}px`;
    els.focusApproxLabel.style.top = `${target.y}px`;
    els.focusApproxLabel.style.setProperty("--group-label-offset", `${settings.radius + settings.feather}px`);
  }
  const initial = focusMaskHandoffStartPoint || target;
  setFocusMaskCenter(initial);
  els.focusBlur?.style.setProperty("--fb-blur", `${settings.blur}px`);
  els.focusBlur?.style.setProperty("--fb-radius", `${settings.radius}px`);
  els.focusBlur?.style.setProperty("--fb-feather", `${settings.feather}px`);
  els.focusBlur?.style.setProperty("--fb-veil", String(settings.veil));
  els.focusBlur?.style.setProperty("--fb-tint", "rgba(255, 255, 255, 0.5)");
  const legacyName = state.umbrellas.find((item) => item.markerGroupId === groupId)?.markerGroupName || "";
  const names = { ...(SITE_SETTINGS?.markerGroups || {}), [groupId]: settings };
  renderFocusApproxLabel(siteMarkerGroupName(groupId, legacyName, settings, "en"), { preview, pending });
  localEditor?.renderMarkerGroupSettingsControl();
}

function stopMarkerGroupFocus() {
  if (!state.markerGroupFocusId && !state.markerGroupFocusPreview) return;
  if (state.markerGroupFocusPreview && (state.cameraAnimationFrame || state.isFocusCameraAnimating)) {
    cancelFocusCameraAnimation();
  }
  state.markerGroupFocusId = null;
  state.markerGroupFocusPreview = false;
  state.markerGroupFocusCenter = null;
  els.mapView?.classList.remove("is-marker-group-focus");
  els.focusApproxLabel?.style.removeProperty("--group-label-offset");
  renderFocusApproxLabel("");
  ["--fb-blur", "--fb-radius", "--fb-feather", "--fb-veil", "--fb-tint"].forEach((name) => {
    els.focusBlur?.style.removeProperty(name);
  });
  localEditor?.renderMarkerGroupSettingsControl();
}

function cancelFocusCameraAnimation() {
  if (state.cameraAnimationFrame) {
    cancelAnimationFrame(state.cameraAnimationFrame);
    state.cameraAnimationFrame = null;
  }
  state.cameraAnimationId += 1;
  state.markerGroupCameraAnimating = false;
  state.isFocusCameraAnimating = false;
}

function defaultSiteMarkerGroupSettings() {
  const blur = state.blurSettings || defaultBlurSettings();
  return {
    focusZoom: 18,
    blur: blur.blurA,
    radius: blur.radiusA,
    feather: blur.featherA,
    veil: blur.veilA,
    labelDistance: blur.labelDistanceA,
    labelRotate: blur.labelRotateA,
    name: { ja: "", en: "" },
  };
}

function siteMarkerGroupSettingsFor(groupId) {
  const saved = SITE_SETTINGS?.markerGroups?.[groupId] || {};
  return markerGroupSettingsFor({ [groupId]: { ...defaultSiteMarkerGroupSettings(), ...saved } }, groupId);
}

function siteMarkerGroupName(groupId, legacyName = "", settings = null, language = state.lang) {
  const groups = { ...(SITE_SETTINGS?.markerGroups || {}) };
  if (settings) groups[groupId] = settings;
  return markerGroupNameFor(groups, groupId, legacyName, language);
}

function updateSiteMarkerGroupSettings(groupId, patch) {
  SITE_SETTINGS ||= { blur: null, mapLayers: null, markerGroups: {} };
  const current = siteMarkerGroupSettingsFor(groupId);
  SITE_SETTINGS.markerGroups = updateMarkerGroupSettings(
    { ...SITE_SETTINGS.markerGroups, [groupId]: current },
    groupId,
    patch,
  );
  return siteMarkerGroupSettingsFor(groupId);
}

function applyExpandedMarkerGroupAction(action, { render = true } = {}) {
  const currentGroupId = state.markerGroupExpanded.values().next().value || null;
  const cameraAnimating = action.cameraAnimating ?? Boolean(state.markerGroupCameraAnimating || state.isFocusCameraAnimating);
  const focusedItem = els.mapView?.classList.contains("is-focus-mode")
    ? state.umbrellas.find((entry) => entry.id === state.focusMarkerId || entry.id === state.selectedId)
    : null;
  const preserveExpanded = action.preserveExpanded ?? Boolean(
    currentGroupId && focusedItem && markerGroupIdForSelection(focusedItem, state.umbrellas) === currentGroupId,
  );
  const nextGroupId = nextExpandedMarkerGroup(currentGroupId, {
    ...action,
    cameraAnimating,
    preserveExpanded,
  });
  const shouldStopPreview = shouldStopMarkerGroupPreview({
    previewActive: state.markerGroupFocusPreview,
    actionType: action.type,
    interactionType: action.interactionType,
    cameraAnimating,
  });
  if (nextGroupId === currentGroupId && !shouldStopPreview) return false;
  state.markerGroupExpanded.clear();
  if (nextGroupId) {
    state.markerGroupExpanded.add(nextGroupId);
  } else {
    state.markerGroupExpandedZoom = null;
  }
  if (state.markerGroupFocusId && state.markerGroupFocusId !== nextGroupId) stopMarkerGroupFocus();
  if (!nextGroupId && shouldStopPreview) stopMarkerGroupFocus();
  if (render) renderMapMarkers(filteredUmbrellas());
  return true;
}

function revealMarkerGroupForSelection(item) {
  if (state.editMode) return false;
  const currentGroupId = state.markerGroupExpanded.values().next().value || null;
  const nextGroupId = nextExpandedMarkerGroup(currentGroupId, {
    type: "programmatic-selection",
    groupId: markerGroupIdForSelection(item, state.umbrellas),
  });
  if (nextGroupId === currentGroupId) return false;

  state.markerGroupExpanded.clear();
  if (nextGroupId) {
    state.markerGroupExpanded.add(nextGroupId);
    state.markerGroupExpandedZoom = Number(state.map?.getZoom()) || Number(siteMarkerGroupSettingsFor(nextGroupId)?.focusZoom) || null;
  } else {
    state.markerGroupExpandedZoom = null;
  }
  renderMapMarkers(filteredUmbrellas());
  return true;
}

function collapseExpandedMarkerGroups({ animate = true } = {}) {
  if (state.markerGroupCollapsing) return;
  if (shouldCancelMarkerGroupCameraAnimation({
    markerGroupCameraAnimating: state.markerGroupCameraAnimating,
    markerGroupPreviewAnimating: state.markerGroupFocusPreview && Boolean(state.cameraAnimationFrame || state.isFocusCameraAnimating),
  })) {
    cancelFocusCameraAnimation();
  }
  const expandedGroupId = state.markerGroupExpanded.values().next().value || null;
  if (!expandedGroupId) {
    applyExpandedMarkerGroupAction({ type: "map-interaction", interactionType: "click" });
    return;
  }
  if (!animate) {
    cancelMarkerGroupBurstAnimation();
    applyExpandedMarkerGroupAction({ type: "map-interaction", interactionType: "click" });
    return;
  }
  const members = state.umbrellas.filter((item) => (item.markerGroupId || "").trim() === expandedGroupId && hasCoordinates(item));
  const center = markerGroupPositionFor(members, siteMarkerGroupSettingsFor(expandedGroupId));
  const entries = members
    .map((item) => {
      const marker = state.markers.get(item.id);
      const pos = marker?.getPosition?.();
      if (!marker || !pos) return null;
      return { marker, from: { lat: pos.lat(), lng: pos.lng() } };
    })
    .filter(Boolean);
  if (!center || !entries.length) {
    cancelMarkerGroupBurstAnimation();
    applyExpandedMarkerGroupAction({ type: "map-interaction", interactionType: "click" });
    return;
  }
  cancelMarkerGroupBurstAnimation();
  state.markerGroupCollapsing = true;
  if (state.markerGroupFocusId === expandedGroupId) stopMarkerGroupFocus();
  const duration = 220;
  const startTime = performance.now();
  const step = (now) => {
    if (!state.markerGroupCollapsing || !state.markerGroupExpanded.has(expandedGroupId)) {
      state.markerGroupBurstFrame = 0;
      state.markerGroupCollapsing = false;
      return;
    }
    const t = Math.min(1, (now - startTime) / duration);
    const eased = t * t * t;
    entries.forEach(({ marker, from }) => {
      if (!marker.getMap()) return;
      marker.setPosition({
        lat: from.lat + (center.lat - from.lat) * eased,
        lng: from.lng + (center.lng - from.lng) * eased,
      });
      marker.setOpacity(1 - 0.85 * eased);
    });
    if (t < 1) {
      state.markerGroupBurstFrame = requestAnimationFrame(step);
    } else {
      state.markerGroupBurstFrame = 0;
      state.markerGroupCollapsing = false;
      applyExpandedMarkerGroupAction({ type: "map-interaction", interactionType: "click" });
    }
  };
  state.markerGroupBurstFrame = requestAnimationFrame(step);
}

// A media file is a (playable) video when its extension is a known video type.
// Videos render as a <video> player; they are never the cover and can't enlarge.
const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v)$/i;
function isVideoFile(file) {
  return VIDEO_EXT_RE.test(String(file || ""));
}

const focusImageAspectCache = new Map();

function applyDesktopFocusPanelWidth(ar) {
  const panel = els.focusPanel;
  const frame = els.focusImageFrame;
  if (!panel || !frame) return;
  if (state.imageExpanded || window.innerWidth <= 820) {
    panel.style.removeProperty("--focus-panel-width");
    frame.style.width = "";
    return;
  }
  if (!(ar > 0)) return;
  const maxW = Math.floor(window.innerWidth * 0.5);
  const panelH = panel.clientHeight || (window.innerHeight - 104);
  const headerH = els.focusHeader?.offsetHeight || 0;
  const maxH = Math.max(240, panelH - headerH - 2);
  const fitW = Math.max(280, Math.min(maxW, Math.floor(maxH * ar)));
  panel.style.setProperty("--focus-panel-width", `${fitW}px`);
  frame.style.width = "";
}

function reserveFocusCoverFrame(media) {
  const frame = els.focusImageFrame;
  if (!frame) {
    return;
  }
  const cropAr = cropAspectRatioNumber(media?.crop);
  const cachedAr = media?.src ? focusImageAspectCache.get(media.src) : null;
  const ar = cropAr || cachedAr || 4 / 3;
  frame.style.setProperty("--focus-cover-ar", String(ar));
  frame.classList.toggle("is-cover-reserved", !cropAr);
  applyDesktopFocusPanelWidth(ar);
}

function parseCssAspectRatio(raw) {
  const s = String(raw || "").trim();
  if (!s || s === "auto") return 0;
  if (s.includes("/")) {
    const [a, b] = s.split("/").map(Number);
    return Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0 ? a / b : 0;
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function syncFocusCoverFrameSize() {
  const frame = els.focusImageFrame;
  const img = els.focusImage;
  if (!frame || !img) return;
  if (state.imageExpanded || window.innerWidth <= 820) {
    els.focusPanel?.style.removeProperty("--focus-panel-width");
    frame.style.width = "";
    return;
  }
  const croppedAr = frame.classList.contains("is-cropped")
    ? parseCssAspectRatio(getComputedStyle(frame).aspectRatio)
    : 0;
  const naturalAr = img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 0;
  const ar = croppedAr || naturalAr;
  applyDesktopFocusPanelWidth(ar);
}

window.addEventListener("resize", () => {
  if (els.mapView?.classList.contains("is-focus-mode")) {
    syncFocusCoverFrameSize();
  }
});

function finalizeFocusImageLoad() {
  if (els.focusImage?.naturalWidth > 0 && els.focusImage?.naturalHeight > 0 && els.focusImage.src) {
    focusImageAspectCache.set(els.focusImage.src, els.focusImage.naturalWidth / els.focusImage.naturalHeight);
  }
  syncFocusCoverFrameSize();
  if (!state.imageExpanded) {
    els.focusImageFrame?.classList.remove("is-cover-reserved");
    if (state.focusImageReadyFrame) {
      cancelAnimationFrame(state.focusImageReadyFrame);
    }
    state.focusImageReadyFrame = requestAnimationFrame(() => {
      state.focusImageReadyFrame = requestAnimationFrame(() => {
        state.focusImageReadyFrame = 0;
        els.focusPanel?.classList.remove("is-loading");
      });
    });
  }
  updateFocusScrollHint();
}

function renderFocusImage() {
  const item = state.umbrellas.find((entry) => entry.id === state.selectedId);
  if (!item || !els.focusImage || !els.focusCaption) {
    return;
  }

  const cover = (item.media || []).find((m) => m.role === "primary") || item.media?.[0];
  // Everything except illustrations can be enlarged (cover + supplement + detail).
  state.focusMediaList = getExpandableMedia(item);

  els.focusPanel?.classList.add("is-loading");
  reserveFocusCoverFrame(cover);
  els.focusImage.src = cover?.src || item.image;
  els.focusImage.alt = localize(item.title) || item.id;
  // 用户 #8: the cover shows its cropped region too (was only in the editor preview).
  applyFocusCrop(cover?.crop);
  if (els.focusHeader) {
    els.focusHeader.innerHTML = renderFocusHeader(item);
  }
  // Single-column detail (v109): A1 (id/title) floats top-left over the cover, the
  // merged A2+C info block floats over it too; below the image flows D1+D2 in their
  // original on-disk order (用户要求 #4/#5).
  if (els.focusInfoBlock) {
    // 主图天气横轴（用户 2.4）现在由 renderFocusInfo 直接拼在覆盖信息块底部（图片之上）。
    els.focusInfoBlock.innerHTML = renderFocusInfo(item);
  }
  els.focusCaption.innerHTML = renderFocusArticle(item);
  renderFocusLink(item);
  if (els.focusImage.complete && els.focusImage.naturalWidth > 0) {
    finalizeFocusImageLoad();
  }
  closeExpandedImage();
  // Defer one frame so the new content has laid out before measuring overflow (#5).
  requestAnimationFrame(updateFocusScrollHint);
}

// #5: show the "Scroll for more" hint only when the detail content overflows the
// scroll area AND the user hasn't reached the bottom yet. Hidden in the lightbox.
function updateFocusScrollHint() {
  const scroll = els.focusScroll;
  const hint = els.focusScrollHint;
  if (!scroll || !hint) {
    return;
  }
  const hasExtraContent = Boolean(
    scroll.querySelector(
      ".focus-dialogue:not([hidden]), .focus-story:not([hidden]), .focus-link a, .focus-block, .focus-photo, video, .focus-blocks p:not(:empty)",
    ),
  );
  // 只有封面一张图（正文区没有任何块）：强制不可滚动（滚回顶部 + CSS 锁住）。
  const captionInner = scroll.querySelector(".focus-caption-inner");
  const isSingle = !captionInner || captionInner.children.length === 0;
  els.focusPanel?.classList.toggle("is-focus-single", isSingle);
  if (isSingle && scroll.scrollTop !== 0) scroll.scrollTop = 0;
  const scrollable = scroll.scrollHeight - scroll.clientHeight;
  const overflowing = !isSingle && hasExtraContent && scrollable > 8;
  const hasBefore = scroll.scrollTop > 8;
  const atBottom = scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 8;
  const expanded = els.focusPanel?.classList.contains("is-expanded");
  hint.hidden = !overflowing || atBottom || Boolean(expanded);
  els.focusPanel?.classList.toggle("has-scroll-before", hasBefore && !expanded);
  els.focusPanel?.classList.toggle("has-scroll-after", overflowing && !atBottom && !expanded);
  // 底部渐变跟着「离底部还剩多少」连续变淡（0~1），不再到底时一下子消失。
  // 剩余距离 ≥ 120px 时满强度，越接近底部越淡，到底正好为 0。桌面/手机共用。
  const remaining = Math.max(0, scrollable - scroll.scrollTop);
  // 单图：仍禁止滑动，但封面比可视区高（手机抽屉常见）时保留满强度渐变，提示下方被遮住。
  const singleCut = isSingle && scrollable > 8;
  // 电脑版：离底「面板高 36%」开始变淡；若可滚动总距离更短，就按总距离算（打开时仍满强度）。
  // 手机版保持 120px。
  const isDesktop = window.matchMedia("(min-width: 821px)").matches;
  const fadeStart = isDesktop ? Math.max(1, Math.min(scroll.clientHeight * 0.36, scrollable)) : 120;
  let fadeK = 0;
  if (!expanded) {
    if (singleCut) fadeK = 1;
    else if (overflowing) fadeK = Math.min(1, remaining / fadeStart);
  }
  scroll.style.setProperty("--focus-fade-k", fadeK.toFixed(3));
  // 顶部统一使用边缘羽化：未滚动时完整清晰，随开始滚动逐渐出现。
  // 桌面 24px、手机 16px；放大看图不显示。
  const topFadeDistance = isDesktop ? 24 : 16;
  const topFadeK = expanded ? 0 : Math.min(1, scroll.scrollTop / topFadeDistance);
  scroll.style.setProperty("--focus-top-fade-k", topFadeK.toFixed(3));
  // 电脑版圆角渐变要用 px（径向渐变半径不支持 %）：渐变高 = 可视区 18%。
  scroll.style.setProperty("--focus-fade-h", `${Math.round(scroll.clientHeight * 0.18)}px`);
  // 用户 🅐 方案A：短内容（不溢出）时给面板 is-focus-short —— CSS 用 flex auto 外边距把
  //「滚动区(=内容高) + Back to map」当一个整体在固定高面板里垂直居中，footer 自然贴内容正下方。
  // 长内容（溢出）去掉这个类：滚动区压到剩余高、内部滚动，footer 固定面板底部不随滚动。
  els.focusPanel?.classList.toggle("is-focus-short", !overflowing && !expanded);
}

// Blue underlined link under the cover image, jumping to the linked point.
// Hidden when there is no (valid) link; hidden while the image is enlarged (CSS).
function renderFocusLink(item) {
  if (!els.focusLink) {
    return;
  }
  const target = item.linkedId
    ? state.umbrellas.find((entry) => entry.id === item.linkedId)
    : null;
  if (!target) {
    els.focusLink.hidden = true;
    els.focusLink.replaceChildren();
    return;
  }
  const t = localize(target.title);
  const targetId = displayUmbrellaId(target);
  const label = t ? `${targetId}（${t}）` : targetId;
  // 用户 #6: a horizontal chain-link icon (same stroke weight as back-to-map),
  // not an arrow; the text is a brighter, more legible blue (see .focus-link-a).
  els.focusLink.hidden = false;
  els.focusLink.innerHTML = `<a href="#" class="focus-link-a" data-link-id="${escapeHtml(target.id)}"><svg class="focus-link-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 17H7A5 5 0 0 1 7 7h2"/><path d="M15 7h2a5 5 0 1 1 0 10h-2"/><line x1="8" x2="16" y1="12" y2="12"/></svg><span>${escapeHtml(label)}</span></a>`;
}

// The detail page body: an ordered flow of paragraphs and photos. Falls back
// to story + non-primary photos for records saved before blocks existed.
function effectiveBlocks(item) {
  const blocks = Array.isArray(item.blocks) ? item.blocks : [];
  if (blocks.length) {
    return blocks;
  }
  const out = [];
  if (item.story) {
    item.story
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((text) => out.push({ type: "text", text }));
  }
  (item.media || [])
    .filter((m) => m.role !== "primary")
    .forEach((m) => out.push({ type: "photo", file: m.file }));
  return out;
}

// A long address wraps onto new lines ONLY at commas — never mid-word or at a
// plain space (用户要求). Spaces become non-breaking; a <wbr> after each comma is
// the sole break opportunity. Combined with a max-width in CSS (≤70% of width).
function formatAddressBreaks(text) {
  // 地址换行（用户 #1）：只在**逗号后**、连接词 **of / for / the 之前**断行；其余空格
  // 改成不断行空格，让多词地名（如 "Minami Ward"）不被拆到两行。配合 CSS 把地址宽度限制在
  // 图片的 85%（.focus-overlay-info .focus-info）+ overflow-wrap 兜底，保证绝不溢出。
  const MARK = "\u0000"; // 临时断点占位（地址里不会出现）
  const NB = "\u00A0";   // 不断行空格
  return escapeHtml(text)
    .replace(/,\s*/g, "," + MARK)
    .replace(/\s+(of|for|the)\b/gi, MARK + "$1")
    .replace(/ /g, NB)
    .replace(new RegExp(MARK, "g"), " <wbr>");
}

// One line per speaker: "編者：…" → speaker cell (left) + body cell (right).
// Lines with no colon render as a plain body line. Used by dialogue blocks (item 12).
function renderDialogueLines(text) {
  return String(text)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^([^：:]{1,12})[：:]\s*(.*)$/);
      if (m) {
        // Re-add the colon (full-width for CJK speakers, half-width otherwise);
        // a fixed-width speaker cell (CSS) keeps every body left-aligned (item 8).
        const speaker = m[1];
        const colon = /[぀-ヿ㐀-鿿]/.test(speaker) ? "：" : ":";
        return `<p class="focus-dialogue-line"><span class="focus-dialogue-speaker">${escapeHtml(speaker)}${colon}</span><span class="focus-dialogue-body">${escapeHtml(m[2])}</span></p>`;
      }
      return `<p class="focus-dialogue-line focus-dialogue-cont"><span class="focus-dialogue-body">${escapeHtml(line)}</span></p>`;
    })
    .join("");
}

// Person-name contributed ids are stored with underscores (folder names) but read
// with spaces — show "ZHANG ZHONGPU", not "ZHANG_ZHONGPU" (item 2). Own (IMG_xxxx)
// ids AND rednote handles (rednote_kankan) keep their underscores — those are real
// filenames/handles, not names where the underscore replaced a space (item 1).
function displayUmbrellaId(item) {
  // 对外显示名（record.displayId）：填了就完全替换页面上显示的 ID，
  // 但内部匹配/文件夹/linkedId 依旧用真实 item.id，不受影响。
  const custom = (item?.displayId || "").trim();
  if (custom) {
    return custom;
  }
  const id = item?.id || "";
  if (item?.submissionType !== "contributed" || /^rednote/i.test(id)) {
    return id;
  }
  return id.replace(/_/g, " ");
}

// A1 (v109): just id(title) + the contributed badge. Floats at the TOP-LEFT over
// the cover image (用户要求 #5). Place / time / submitter moved into the merged
// A2+C info block (renderFocusInfo).
function renderFocusHeader(item) {
  const title = localize(item.title);
  const idText = displayUmbrellaId(item);
  const focusTitle = title ? `${idText}(${title})` : idText;
  // 用户: mark a contributed umbrella with a small stroked "download-into-envelope"
  // icon (a received submission — arrow dropping into an envelope), placed to the
  // LEFT of the id. Same line style as the magnifier / back-to-map controls.
  const isContributed = item.submissionType === "contributed";
  const badge = isContributed
    ? `<span class="focus-badge" role="img" aria-label="contributed"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/><path d="m16 19 2 2 4-4"/></svg></span>`
    : "";
  return `<h3 class="focus-title">${badge}${escapeHtml(focusTitle)}</h3>`;
}

// The INFORMATION grid (type / object / state). Lives in the left aside next to
// the cover image (方案 B). Contributed umbrellas don't show it (their category
// is "submission(pending)" and umbrella details are usually unknown) — they rely
// on the submitter credit + note instead (用户要求).
// A2 + C merged (v109): place / time (+ submitter for contributed) then
// type / object / state, all in ONE label:value grid with the same alignment
// (用户要求 #5). Labels are always English. Floats over the cover image. Each
// row's `lines` are already safe HTML (place/time carry approx prefix + address
// <wbr>); type/object/state values are escaped here.
function renderFocusInfo(item) {
  const isContributed = item.submissionType === "contributed";
  const approx = (flag) => (flag ? escapeHtml(UI_TEXT.approxPrefix.en) : "");
  const rows = [];
  // Fixed priority order (用户 #4, works for both own & contributed; missing rows
  // are skipped): time → type → object → state → place → submitted → by.
  // Contributed times are rough/free-text → loose-date format; own times ISO.
  const timeText = isContributed ? formatLooseDate(item.time) : formatDateTime(item.time);
  if (timeText) {
    rows.push({ label: "time", lines: [`${approx(item.timeApprox)}${escapeHtml(timeText)}`] });
  }
  if (!isContributed) {
    const typeValue = formatInformationType(item);
    if (typeValue) {
      rows.push({ label: "type", lines: [escapeHtml(typeValue)] });
    }
    if (item.objectLines?.length) {
      rows.push({ label: "object", lines: item.objectLines.map((l) => escapeHtml(l)) });
    }
    if (item.statusLines?.length) {
      rows.push({ label: "state", lines: item.statusLines.map((l) => escapeHtml(l)) });
    }
  }
  if (item.location) {
    rows.push({ label: "place", lines: [`${approx(item.locationApprox)}${formatAddressBreaks(item.location)}`] });
  }
  // Submission time (用户 #4: previously not shown, sits just before "by").
  // English label "submitted".
  const submittedText = formatLooseDate(item.submissionTime);
  if (submittedText) {
    rows.push({ label: "submitted", lines: [escapeHtml(submittedText)] });
  }
  if (isContributed) {
    // 投稿者留空默认显示 Anonymous（英文，用户 2）。
    rows.push({ label: "by", lines: [escapeHtml((item.submitter || "").trim() || "Anonymous")] });
  }
  // 主图天气横轴（用户 2.4）：放回覆盖信息块底部——即「图片之上」，和 v128 前的位置一样。
  // 因为它在 .focus-overlay-info 里，放大灯箱时会随整块覆盖信息一起隐藏（顺带满足 2.1）。
  const cover = (item.media || []).find((m) => m.role === "primary") || item.media?.[0];
  const axis =
    cover && cover.showWeather !== false && cover.weather ? renderFocusWeatherAxis(cover.weather) : "";
  const weatherHtml = axis ? `<div class="focus-weather">${axis}</div>` : "";
  if (!rows.length && !weatherHtml) {
    return "";
  }
  return `<div class="focus-info">
        ${rows
          .map(
            (row) => `<div class="focus-info-row">
              <span class="focus-info-label">${row.label}:</span>
              <div class="focus-info-value">${row.lines.map((line) => `<p>${line}</p>`).join("")}</div>
            </div>`,
          )
          .join("")}
      </div>${weatherHtml}`;
}

// Non-destructive crop (用户 #8): a media's `crop` = { aspect, scale, posX, posY }
// (or null = original). Returns inline styles to display just the cropped region —
// pure CSS, so the original file is never touched. Fixed aspect = aspect-ratio box +
// object-fit:cover; "free" keeps the natural aspect and just zooms/pans. null = none.
function cropStyles(crop) {
  if (!crop || typeof crop !== "object") {
    return null;
  }
  const scale = Number.isFinite(crop.scale) ? crop.scale : 1;
  const posX = Number.isFinite(crop.posX) ? crop.posX : 50;
  const posY = Number.isFinite(crop.posY) ? crop.posY : 50;
  const origin = `${posX}% ${posY}%`;
  // The crop box aspect: a fixed "w:h", or (for "free") the stored natural ratio ar.
  let arCss = null;
  if (crop.aspect && crop.aspect !== "free" && /^\d+:\d+$/.test(crop.aspect)) {
    const [w, h] = crop.aspect.split(":");
    arCss = `${w}/${h}`;
  } else if (Number.isFinite(crop.ar) && crop.ar > 0) {
    arCss = String(crop.ar);
  }
  if (arCss) {
    return {
      wrap: `aspect-ratio:${arCss};`,
      img: `width:100%;height:100%;object-fit:cover;object-position:${posX}% ${posY}%;transform:scale(${scale});transform-origin:${origin};`,
    };
  }
  return { wrap: "", img: `width:100%;height:auto;transform:scale(${scale});transform-origin:${origin};` };
}

// The crop box's numeric aspect ratio (w/h) for a FIXED-aspect crop or a "自由/custom"
// crop (its chosen ratio is stored in `ar`), else null ("free"=原图 keeps the image's
// own aspect). Used to size the enlarged lightbox box to the cropped shape (用户 #8/T4).
function cropAspectRatioNumber(crop) {
  if (!crop || typeof crop !== "object") {
    return null;
  }
  if (crop.aspect && crop.aspect !== "free" && /^\d+:\d+$/.test(crop.aspect)) {
    const [w, h] = crop.aspect.split(":");
    return Number(w) / Number(h);
  }
  // 用户 T4: 自由比例 stores its box ratio in `ar` (aspect === "custom").
  if (crop.aspect === "custom" && Number.isFinite(crop.ar) && crop.ar > 0) {
    return crop.ar;
  }
  return null;
}

// Apply (or clear) a non-destructive crop on the SHARED #focus-image element — used
// for both the detail-page cover and the lightbox, which reuse the same <img> (用户
// #8). Unlike the article photos (which wrap the img in their own .media-crop box),
// here we crop by turning the frame into the crop's aspect box + object-fit:cover on
// the img, and folding the crop's own zoom into the --crop-scale var (so the
// lightbox's pan/zoom still multiplies cleanly on top).
function applyFocusCrop(crop) {
  const frame = els.focusImageFrame;
  const img = els.focusImage;
  if (!frame || !img) {
    return;
  }
  if (!crop || typeof crop !== "object") {
    frame.classList.remove("is-cropped", "is-crop-free");
    frame.style.removeProperty("--crop-ar");
    img.style.removeProperty("--crop-x");
    img.style.removeProperty("--crop-y");
    img.style.setProperty("--crop-scale", "1");
    return;
  }
  const posX = Number.isFinite(crop.posX) ? crop.posX : 50;
  const posY = Number.isFinite(crop.posY) ? crop.posY : 50;
  const scale = Number.isFinite(crop.scale) ? crop.scale : 1;
  const ar = cropAspectRatioNumber(crop);
  frame.classList.add("is-cropped");
  frame.classList.toggle("is-crop-free", ar === null);
  if (ar !== null) {
    frame.style.setProperty("--crop-ar", String(ar));
  } else {
    frame.style.removeProperty("--crop-ar");
  }
  img.style.setProperty("--crop-x", `${posX}%`);
  img.style.setProperty("--crop-y", `${posY}%`);
  img.style.setProperty("--crop-scale", String(scale));
}

// HTML for one content block (paragraph / dialogue / photo / video). Returns ""
// for empty or unresolved blocks.
function renderFocusBlockHtml(block, mediaByFile, opts = {}) {
  if (block.type === "dialogue") {
    // Speaker on the left, line on the right, italic + left rule (item 12).
    const text = localize(block.text);
    if (!text) {
      return "";
    }
    return `<blockquote class="focus-dialogue">${renderDialogueLines(text)}</blockquote>`;
  }
  if (block.type === "text") {
    const text = localize(block.text);
    if (!text) {
      return "";
    }
    // Each "\n" in the stored text is a paragraph break; render one <p> per
    // paragraph so the line breaks actually show. Japanese justifies both
    // edges, English stays left-aligned ([[text-justify-rule]]).
    const justify = state.lang === "ja" ? " is-justify" : "";
    const paras = text
      .split("\n")
      .map((para) => para.trim())
      .filter(Boolean)
      .map((para) => `<p class="item-story${justify}">${escapeHtml(para)}</p>`)
      .join("");
    // 用户 #7: paragraphs get a white left rule, like the dialogue block.
    return `<div class="focus-text-block">${paras}</div>`;
  }
  const media = mediaByFile[block.file];
  if (!media) {
    return "";
  }
  // 额外媒体图注（小标题、文件名、时间）默认全部不显示，按各自开关决定。
  const showFileName = media.showFileName === true;
  const showTime = media.showTime === true;
  const caption = [media.title, showFileName ? media.id : "", showTime ? formatMediaCaptionTime(media) : ""]
    .filter(Boolean)
    .join(", ");
  // Videos render as an inline player. 用户 #7: muted by default with a big centre
  // play button (native controls only appear once playing, so #13's persistent
  // progress bar no longer overlaps the caption). #9: also enlargeable.
  if (isVideoFile(media.file)) {
    return `<figure class="focus-photo focus-video-fig">
        <div class="focus-video-wrap">
          <video class="focus-video" muted playsinline preload="metadata" data-media-file="${escapeHtml(media.file)}" src="${escapeHtml(media.src)}"></video>
          <button class="focus-video-play" type="button" aria-label="play video">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10"/><path d="M9 9.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997A1 1 0 0 1 9 14.996z"/></svg>
          </button>
        </div>
        ${caption ? `<figcaption class="focus-video-cap">${escapeHtml(caption)}</figcaption>` : ""}
      </figure>`;
  }
  const borderless = media.role !== "primary" && media.showBorder === false;
  const expandable = !borderless;
  const expandAttrs = expandable ? ` data-expandable="1" data-media-file="${escapeHtml(media.file)}"` : "";
  const figClass = borderless ? "focus-photo is-borderless" : "focus-photo";
  // 用户 #1: a magnifier hint (same style as the cover's) on enlargeable photos.
  const zoomBtn = "";
  // 用户 #8: show the (non-destructive) cropped region if this media has a crop.
  const cs = cropStyles(media.crop);
  const imgTag = `<img src="${escapeHtml(media.src)}" alt="${escapeHtml(media.title || media.id || "")}" loading="lazy" decoding="async" style="${cs ? cs.img : ""}"${expandAttrs} />`;
  const mediaHtml = cs ? `<div class="media-crop" style="${cs.wrap}">${imgTag}</div>` : imgTag;
  // 用户 2.3：补充/细节图勾了「显示天气」时，详情页图注左边也放一个「拍摄当时」的天气图例
  // （和放大灯箱角标题里一样，之前只在放大时出现）。插图不显示。
  const wIcon = media.showWeather ? singleWeatherIconFor(media) : "";
  const capInner = `${wIcon ? `<span class="fw-single">${wIcon}</span>` : ""}${caption ? `<span class="fw-cap-text">${escapeHtml(caption)}</span>` : ""}`;
  return `<figure class="${figClass}">
      ${mediaHtml}
      ${zoomBtn}
      ${wIcon || caption ? `<figcaption>${capInner}</figcaption>` : ""}
    </figure>`;
}

// Editor live-preview only: a single-column render of all content blocks in their
// on-disk order (the two-column split is for the real detail page).
function renderFocusArticle(item) {
  const mediaByFile = {};
  (item.media || []).forEach((m) => {
    mediaByFile[m.file] = m;
  });
  const opts = { isContributed: item.submissionType === "contributed" };
  const blocksHtml = effectiveBlocks(item)
    .filter((block) => block.type !== "photo" || mediaByFile[block.file]?.role !== "primary")
    .map((block) => renderFocusBlockHtml(block, mediaByFile, opts))
    .filter(Boolean)
    .join("");
  return `
    <div class="focus-caption-inner">
      ${blocksHtml}
    </div>
  `;
}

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

function selectUmbrella(id, options = {}) {
  if (state.editMode) {
    localEditor?.openEditor(id);
    return;
  }

  if (options.focus) {
    if (state.focusMarkerId !== id) hideMobileFocusGestureTip();
    revealMarkerGroupForSelection(state.umbrellas.find((entry) => entry.id === id));
  }

  // 用户 bug 修复：已经在某标点的详情页时，再次点击同一个标点（不论是否平移/缩放过地图），
  // 应该只「重新聚焦地图 + 恢复模糊」，而**详情页保持原样不动**（不回顶部、不重渲染、不重置
  // 放大/图片索引）。之前会走下面的 render()+openFocusMode()→scrollTo(top:0)，把详情页拽回主图。
  const reFocusingSame =
    options.focus &&
    state.selectedId === id &&
    els.mapView?.classList.contains("is-focus-mode");
  if (reFocusingSame) {
    state.focusMarkerId = id;
    state.suppressNextFit = true;
    if (state.googleReady) {
      const item = state.umbrellas.find((entry) => entry.id === id);
      if (item) {
        focusUmbrellaOnMap(item, id, options.focusMaskHandoffStartPoint, options.showGestureTip);
      }
    }
    setFocusBlurSuppressed(false); // 平移/缩放后模糊被抑制过，这里恢复
    return;
  }

  state.selectedId = id;
  state.focusMediaIndex = 0;

  if (options.focus) {
    // Remember the zoom from BEFORE this focus so we can restore it on exit
    // (item 6) — only when entering focus fresh, not re-clicking the focused one.
    const wasFocused = els.mapView?.classList.contains("is-focus-mode");
    if (!wasFocused && state.googleReady && state.map?.getZoom) {
      state.preFocusZoom = Math.round(state.map.getZoom());
    }
    state.focusMarkerId = id;
    state.suppressNextFit = true;
  }

  render();

  let focusMaskHandoffStartPoint = null;
  if (state.googleReady) {
    const item = state.umbrellas.find((entry) => entry.id === id);
    if (item) {
      if (options.focus) {
        focusMaskHandoffStartPoint = focusUmbrellaOnMap(item, id, options.focusMaskHandoffStartPoint, options.showGestureTip);
      } else if (hasCoordinates(item)) {
        state.focusPositionedId = null;
        if (els.mapView?.classList.contains("is-focus-mode")) {
          closeFocusMode({ animateMarkers: true });
        }
        panListSelectionToMap(item);
      }
    }
  }

  if (options.focus) {
    openFocusMode({ preserveFocusMask: Boolean(focusMaskHandoffStartPoint) });
  }
}

function panListSelectionToMap(item) {
  const targetZoom = Math.max(state.map.getZoom(), 15);
  state.map.panTo(item.coordinates);
  state.map.setZoom(targetZoom);
  if (!isMobileSheet()) {
    return;
  }
  const markerLatLng = new google.maps.LatLng(item.coordinates.lat, item.coordinates.lng);
  const markerScreen = getFocusTargetScreenPoint();
  window.requestAnimationFrame(() => {
    if (!getWorldProjection()) return;
    try {
      setMapCamera(getCenterForMarkerScreenPoint(markerLatLng, targetZoom, markerScreen), targetZoom);
    } catch (error) {
      console.warn("Could not offset mobile list selection", error);
    }
  });
}

function focusUmbrellaOnMap(item, id, handoffStartPoint = null, showGestureTip = false) {
  const focusMaskHandoffStartPoint = handoffStartPoint || (state.markerGroupFocusId
    ? getMarkerGroupTargetScreenPoint()
    : null);
  stopMarkerGroupFocus();
  // v122 用户 T1/T2: 普通标点 and 模糊标点 now share ONE blur — the full-screen
  // `.focus-blur` overlay (see CSS). We only toggle the mode class; the overlay's
  // radius / white veil / blur strength swap via CSS variables, and it animates
  // smoothly (opacity + registered @property). No floatPane layer, no replica pin
  // (that caused the instant look + the hover-through-the-replica bug).
  els.mapView?.classList.toggle("is-blur-approx", Boolean(item.blurApprox));
  syncFocusMapInteractionLock(item);
  // Keep the focused pin in sync after the mode class changes. This must animate:
  // a plain refresh overwrites the transition that selectUmbrella just started.
  updateMarkerIcons({ animate: true });
  // Under-pin label (item 3): custom text, or the display address as fallback.
  // It starts hidden (is-pending = opacity 0) and only fades in once the map has
  // finished animating to the point and settled (revealApproxLabel) — so the text
  // never appears mid-pan/zoom (用户要求 #3).
  if (els.focusApproxLabel) {
    const labelText = item.blurApprox ? item.blurLabel || item.location || "" : "";
    renderFocusApproxLabel(labelText, { pending: Boolean(labelText) });
  }
  if (focusMaskHandoffStartPoint) {
    setFocusMaskCenter(focusMaskHandoffStartPoint);
  } else {
    setFocusMaskPosition();
  }
  // Always re-centre: clicking the focused marker again after the map has been
  // panned/zoomed should bring the marker back to the clear circle (#5).
  state.focusPositionedId = id;
  animateMarkerToFocus(item, { focusMaskStartPoint: focusMaskHandoffStartPoint, showGestureTip });
  return focusMaskHandoffStartPoint;
}

function syncTopbarDetailTitle() {
  const el = document.querySelector("#topbar-detail-title");
  if (!el) return;
  const item = currentFocusedItem();
  if (!item || !els.mapView?.classList.contains("is-focus-mode")) {
    el.innerHTML = "";
    return;
  }
  const dispId = displayUmbrellaId(item);
  const rawTitle = item.title;
  const titleText =
    rawTitle && typeof rawTitle === "object"
      ? String(rawTitle[state.lang] || rawTitle.ja || rawTitle.en || "").trim()
      : String(rawTitle || "").trim();
  const label = titleText ? `${dispId} (${titleText})` : dispId;
  const icon =
    item.submissionType === "contributed"
      ? `<svg class="topbar-detail-contrib-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/><path d="m16 19 2 2 4-4"/></svg>`
      : "";
  el.innerHTML = `${icon}<span class="topbar-detail-title-text">${escapeHtml(label)}</span>`;
}

function openFocusMode({ preserveFocusMask = false } = {}) {
  setFocusBlurSuppressed(false);
  els.mapView.classList.add("is-focus-mode");
  document.body.classList.add("is-focus-mode");
  mapLegendHint?.onFocusOpen();
  syncTopbarDetailTitle();
  syncTopbarCollapse();
  els.focusPanel?.setAttribute("aria-hidden", "false");
  // 每次打开标点都从半开档开始（手机端抽屉）；桌面无此类样式，加不加无影响。
  setSheetState("peek");
  updateSheetMetrics();
  // 用户: opening a marker's detail always starts at the top (main image) — never
  // carry over the scroll position from a previously-viewed detail page.
  els.focusScroll?.scrollTo({ top: 0 });
  if (!preserveFocusMask) setFocusMaskPosition();
}

function currentFocusedItem() {
  return state.umbrellas.find((entry) => entry.id === state.focusMarkerId || entry.id === state.selectedId) || null;
}

function focusMapShouldLock(item) {
  return Boolean(isMobileSheet() && item && (item.blurApprox || els.focusPanel?.classList.contains("is-sheet-full")));
}

function syncFocusMapInteractionLock(item) {
  if (!state.googleReady || !state.map) return;
  const targetItem = arguments.length === 0 ? currentFocusedItem() : item;
  const locked = focusMapShouldLock(targetItem);
  state.map.setOptions({
    gestureHandling: locked ? "none" : "greedy",
    draggable: !locked,
  });
}

// ── 手机端底部抽屉手势（已拆出至 focus-sheet.mjs，在文件末尾初始化）────────────

function closeFocusMode(options = {}) {
  const wasInFocusMode = Boolean(els.mapView?.classList.contains("is-focus-mode"));
  stopMarkerGroupFocus();
  cancelFocusCameraAnimation();

  const item = state.umbrellas.find((entry) => entry.id === state.focusMarkerId || entry.id === state.selectedId);
  if (options.resetZoom && state.googleReady && item && hasCoordinates(item)) {
    zoomToDefaultAroundMarker(item);
  }

  state.focusPositionedId = null;
  state.focusMarkerId = null;
  if (state.nearestWalkVisited) {
    state.nearestWalkVisited.clear();
  }
  setFocusSheetRaised(false);
  setSheetChromeProgress(0);
  setFocusBlurSuppressed(false);
  syncFocusMapInteractionLock(null);
  hideMobileFocusGestureTip();
  pauseFocusVideos(); // #10: leaving the detail page stops any playing video.
  closeExpandedImage();
  els.mapView.classList.remove("is-focus-mode");
  document.body.classList.remove("is-focus-mode");
  syncTopbarDetailTitle();
  syncTopbarCollapse();
  els.mapView.classList.remove("is-blur-approx");
  // Restore the just-unfocused pin with the same transition system used when entering focus.
  updateMarkerIcons({ animate: options.animateMarkers !== false });
  if (els.focusApproxLabel) {
    renderFocusApproxLabel("");
  }
  els.focusPanel?.setAttribute("aria-hidden", "true");
  els.focusPanel?.classList.remove("is-loading");
  els.focusPanel?.querySelectorAll(".focus-overlay-info.is-open").forEach((el) => el.classList.remove("is-open"));
  els.focusPanel?.querySelectorAll("[aria-expanded='true']").forEach((btn) => btn.setAttribute("aria-expanded", "false"));
  if (state.focusImageReadyFrame) {
    cancelAnimationFrame(state.focusImageReadyFrame);
    state.focusImageReadyFrame = 0;
  }
  els.focusImageFrame?.classList.remove("is-cover-reserved");
  if (
    wasInFocusMode &&
    options.reason !== "view-change" &&
    options.reason !== "switch-marker" &&
    options.reason !== "group-expand"
  ) {
    mapLegendHint?.onFocusExitToMap();
  }
}

// #10: pause + reset any playing inline video in the detail panel. Called when the
// detail page closes or when an image is enlarged, so a video never keeps playing
// (with sound) behind the scenes.
function pauseFocusVideos() {
  // Only the INLINE article videos (.focus-video) — NOT the enlarged lightbox video
  // (#focus-expanded-video). It used to grab every <video> in the panel and strip its
  // controls, which left the just-enlarged video with no controls to play (用户 bug).
  els.focusPanel?.querySelectorAll("video.focus-video").forEach((video) => {
    if (!video.paused) {
      video.pause();
    }
    // Drop the native controls + restore the big play button overlay.
    video.controls = false;
    video.closest(".focus-video-fig")?.classList.remove("is-playing");
  });
}

// 可放大的媒体：封面主图、视频、以及有描边的额外图片；无描边的额外图片（插图）不可放大。
function getExpandableMedia(item) {
  return (item?.media || []).filter((m) => m.role === "primary" || isVideoFile(m.file) || m.showBorder !== false);
}

// Entry point from clicking the cover image — expand at the cover's position.
function openExpandedImage() {
  const list = state.focusMediaList || [];
  const coverIndex = Math.max(0, list.findIndex((m) => m.role === "primary"));
  expandImageAt(coverIndex);
}

// Enlarge the n-th expandable image; bring the marker back to the clear circle
// and re-blur the surroundings (#14); show the side thumbnail rail (#13).
function expandImageAt(index) {
  const list = state.focusMediaList || [];
  if (!els.focusPanel || !els.focusImage || !list.length) {
    return;
  }
  // #10: enlarging an image should stop any inline video that was playing.
  pauseFocusVideos();
  // 若上一次退出的淡出还没结束，取消它并清掉淡出态，避免新放大带着 .is-collapsing 半透明。
  if (state.collapseTimer) {
    window.clearTimeout(state.collapseTimer);
    state.collapseTimer = null;
  }
  els.focusPanel.classList.remove("is-collapsing");
  const nextIndex = Math.min(Math.max(index, 0), list.length - 1);
  const nextMedia = list[nextIndex];
  // 放大前先记录原图在屏幕上的位置，用于 FLIP 从原位平滑飞入居中大图。
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let originEl = null;
  if (!reducedMotion && nextMedia) {
    if (nextMedia.role === "primary" || nextIndex === 0) {
      originEl = els.focusPanel.querySelector(".focus-image-frame");
    } else if (nextMedia.file) {
      originEl = els.focusCaption?.querySelector(`img[data-media-file="${nextMedia.file}"]`) || els.focusPanel.querySelector(".focus-image-frame");
    }
  }
  const originRect = originEl?.getBoundingClientRect();
  state.expandOriginRect = originRect && originRect.width > 0 && originRect.height > 0 ? originRect : null;
  state.lastExpandOriginRect = state.expandOriginRect;
  state.expandOriginIndex = nextIndex;
  state.expandOriginScrollTop = document.querySelector("#focus-scroll")?.scrollTop || 0;
  state.expandedIndex = nextIndex;
  state.imageExpanded = true;
  els.focusPanel.classList.add("is-expanded");
  els.mapView.classList.add("is-image-expanded");
  // Also on <body> so the top nav (which lives outside .workspace) can be
  // hidden/disabled while enlarged (#4).
  document.body.classList.add("is-image-expanded");
  preloadExpandableImages();
  loadExpandedImage();
  renderFocusThumbs();
  recenterFocusedMarker();
}

// Preload every enlargeable photo so switching between them is instant (#2b).
function preloadExpandableImages() {
  (state.focusMediaList || []).forEach((m) => {
    if (m.src && !isVideoFile(m.file)) {
      const img = new Image();
      img.src = m.src;
    }
  });
}

// Jump to a given index: swap the photo, move the active marker on the rail and
// refresh the corner caption — without rebuilding the whole thumbnail rail (#2b).
function showExpandedImageAt(index) {
  const list = state.focusMediaList || [];
  if (!list.length) {
    return;
  }
  state.expandedIndex = ((index % list.length) + list.length) % list.length;
  // Tell setExpandedImageFrame to smoothly morph the box to the new photo's size
  // (FLIP) — this is a switch, not the initial expand or a window resize (#1).
  state.flipResize = true;
  loadExpandedImage();
  setActiveThumb(state.expandedIndex);
}

// Step to the previous/next photo (used by the blank-area swipe), wrapping round.
function switchExpandedImage(delta) {
  showExpandedImageAt(state.expandedIndex + delta);
}

// Swap the enlarged media to the current expandedIndex (used on open + switch).
// 用户 #9: the enlarged media can be a VIDEO (shown in a <video controls>, sized by
// its own dimensions, no pan/zoom) as well as a photo.
function loadExpandedImage() {
  const media = (state.focusMediaList || [])[state.expandedIndex];
  if (!media) {
    return;
  }
  state.imageZoom = 1;
  state.imagePanX = 0;
  state.imagePanY = 0;
  const isVideo = isVideoFile(media.file);
  els.focusPanel?.classList.toggle("is-video-expanded", isVideo);
  if (isVideo && els.focusExpandedVideo) {
    applyFocusCrop(null); // videos aren't cropped — reset the frame/img crop styles.
    if (els.focusImage) {
      els.focusImage.hidden = true;
    }
    els.focusExpandedVideo.hidden = false;
    els.focusExpandedVideo.controls = true; // ensure it's playable (用户 bug fix).
    if (els.focusExpandedVideo.getAttribute("src") !== media.src) {
      els.focusExpandedVideo.src = media.src;
    }
    updateExpandedCaption(media);
    // 用户 #3: don't reveal the box until we know the video's size, otherwise it
    // flashes at the wrong (stale) size/position for ~0.5s before metadata loads.
    if (els.focusExpandedVideo.videoWidth > 0) {
      els.focusPanel?.classList.remove("is-media-sizing");
      setExpandedImageFrame();
    } else {
      els.focusPanel?.classList.add("is-media-sizing");
    }
    return;
  }
  els.focusPanel?.classList.remove("is-media-sizing");
  if (els.focusExpandedVideo) {
    els.focusExpandedVideo.pause?.();
    els.focusExpandedVideo.hidden = true;
    els.focusExpandedVideo.removeAttribute("src");
  }
  if (!els.focusImage) {
    return;
  }
  els.focusImage.hidden = false;
  // 直接使用长边 2400px 网页高清版（详情页多半已缓存，秒开无闪烁）。
  els.focusImage.src = media.src;
  // 用户 #8: enlarge the CROPPED region, not the full original (the box is sized to
  // the crop's aspect in setExpandedImageFrame; pan/zoom multiplies on --crop-scale).
  applyFocusCrop(media.crop);
  updateExpandedCaption(media);
  // If the image is already cached the "load" listener won't fire, so size now.
  if (els.focusImage.complete && els.focusImage.naturalWidth > 0) {
    setExpandedImageFrame();
    updateExpandedImageTransform();
  }
}

// The time shown for a photo: its own EXIF time, or — for the cover, when the
// image carries no EXIF — the record's manual/display time (#3).
function mediaDisplayTime(media) {
  if (media.photoTime) {
    return media.photoTime;
  }
  if (media.role === "primary") {
    const item = state.umbrellas.find((entry) => entry.id === state.selectedId);
    return item?.time || "";
  }
  return "";
}

// A media caption time with a stray midnight clock removed (用户: date-only times
// were showing a wrong "00:00"). Real clock times are kept.
function formatMediaCaptionTime(media) {
  return String(formatDateTime(mediaDisplayTime(media))).replace(/\s+0?0:00(?::00)?$/, "");
}

// Corner caption on the enlarged photo: "title, id, time" — same content/style
// as a detail-page photo caption; shown for every photo incl. the cover (#3).
// 用户 #2: a CONTRIBUTED umbrella hides the filename (id) here too (same rule as the
// article photos), and the stray "00:00" is stripped.
function updateExpandedCaption(media) {
  if (!els.focusExpandedCaption) {
    return;
  }
  const item = state.umbrellas.find((entry) => entry.id === state.selectedId);
  const idPart = item?.submissionType === "contributed" ? null : media.id;
  const text = [media.title, idPart, formatMediaCaptionTime(media)].filter(Boolean).join(", ");
  // 用户 2.4：勾了「显示天气」的补充/细节图，在【标题/文件名/时间】信息左边放一个「拍摄当时」的天气图例。
  const icon = media.showWeather ? singleWeatherIconFor(media) : "";
  els.focusExpandedCaption.innerHTML = `${icon ? `<span class="fw-single">${icon}</span>` : ""}${text ? `<span class="fw-cap-text">${escapeHtml(text)}</span>` : ""}`;
  els.focusExpandedCaption.hidden = !text && !icon;
}

// Vertical thumbnail rail on the right; one per expandable image, active marked.
function renderFocusThumbs() {
  if (!els.focusThumbs) {
    return;
  }
  const list = state.focusMediaList || [];
  if (!state.imageExpanded || list.length <= 1) {
    els.focusThumbs.hidden = true;
    els.focusThumbs.replaceChildren();
    return;
  }
  els.focusThumbs.hidden = false;
  els.focusThumbs.innerHTML = list
    .map((m, i) => {
      // 用户 #2: a video thumb ALWAYS uses a muted <video> (an <img> can't show an
      // mp4 — a stale/invalid thumb made it render a broken image). "#t=0.1" seeks a
      // first frame so the poster isn't black. A small play badge sits on top.
      const inner = isVideoFile(m.file)
        ? `<video src="${escapeHtml(m.src)}#t=0.1" muted preload="metadata" playsinline disablepictureinpicture></video><span class="focus-thumb-play" aria-hidden="true"></span>`
        : `<img src="${escapeHtml(m.thumb || m.src)}" alt="" loading="lazy" decoding="async" />`;
      return `<button type="button" class="focus-thumb ${i === state.expandedIndex ? "is-active" : ""}" data-thumb-index="${i}" aria-label="media ${i + 1}">${inner}</button>`;
    })
    .join("");
  positionFocusThumbs();
}

// Park the thumbnail rail just to the right of the (centered) enlarged image,
// reading the frame's real right edge so it survives any max-width clamping (#2a).
function positionFocusThumbs() {
  if (!els.focusThumbs || els.focusThumbs.hidden) {
    return;
  }
  if (isMobileViewport()) {
    // On narrow screens the CSS pins it to the screen edge — don't override.
    els.focusThumbs.style.left = "";
    return;
  }
  // The enlarged image is centered in the viewport, so its final right edge is
  // halfway across plus half the target frame width. We use the *target* width
  // (not the live rect) because the frame animates its width over 260ms when you
  // switch between differently-sized photos — reading the mid-animation rect was
  // what left the rail offset from the image (#1). The rail has a matching CSS
  // `left` transition so it glides to the same spot.
  let right;
  if (state.imageFrameWidth > 0) {
    right = window.innerWidth / 2 + state.imageFrameWidth / 2;
  } else {
    const frame = els.focusPanel?.querySelector(".focus-image-frame");
    if (!frame) {
      return;
    }
    right = frame.getBoundingClientRect().right;
  }
  els.focusThumbs.style.left = `${Math.round(right + 14)}px`;
}

// Move the "active" highlight on the rail without rebuilding it (#2b).
function setActiveThumb(index) {
  els.focusThumbs?.querySelectorAll(".focus-thumb").forEach((btn) => {
    btn.classList.toggle("is-active", Number(btn.dataset.thumbIndex) === index);
  });
}

// Blank-area swipe to switch photos (#2c). A short/near-still gesture is left to
// the click handler (which closes); a clear horizontal drag switches instead.
function startBlurSwipe(event) {
  if (!state.imageExpanded) {
    return;
  }
  state.blurSwipeStart = { x: event.clientX, y: event.clientY };
}

function endBlurSwipe(event) {
  const start = state.blurSwipeStart;
  state.blurSwipeStart = null;
  if (!start || !state.imageExpanded) {
    return;
  }
  const dx = event.clientX - start.x;
  const dy = event.clientY - start.y;
  if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
    state.blurSwiped = true; // suppress the close-on-click that follows
    switchExpandedImage(dx < 0 ? 1 : -1);
  }
}

// Bring the focused marker back to the clear circle and restore the blur (#14).
// Only animates if the marker has actually drifted off-centre, so expanding an
// image whose marker is already centred doesn't cause a tiny camera jitter.
function recenterFocusedMarker() {
  const id = state.focusMarkerId || state.selectedId;
  const item = state.umbrellas.find((entry) => entry.id === id);
  if (!item || !state.googleReady || !hasCoordinates(item)) {
    return;
  }
  setFocusBlurSuppressed(false);
  setFocusMaskPosition();

  const markerLatLng = new google.maps.LatLng(item.coordinates.lat, item.coordinates.lng);
  // 用户 T1: use the projection (consistent bulb-centre convention) rather than the
  // marker's DOM rect. The DOM rect used a different vertical convention, so its start
  // point didn't match getCenterForMarkerScreenPoint — the first animation frame
  // placed the pin low, then it "snapped" back. Projection = no jump.
  const markerScreen = getLatLngScreenPoint(markerLatLng);
  const target = getFocusTargetScreenPoint();
  const drift = Math.hypot(markerScreen.x - target.x, markerScreen.y - target.y);
  if (drift > 24) {
    animateMarkerToFocus(item);
  }
}

// 用户 🅑：退出放大先淡出再收起。
// - animate=true（点遮罩/按 Esc 关闭）：先加 .is-collapsing 让大图原地 opacity→0，~200ms 后
//   再真正收回（finalizeCloseExpanded）。这样能看到淡出，而不是瞬间跳回详情页。
// - animate=false（切换标点、离开详情页等程序性拆除）：立即收起，不留 200ms 延迟。
function closeExpandedImage(animate = false) {
  const panel = els.focusPanel;
  const wasExpanded = state.imageExpanded;
  const viewedMedia = (state.focusMediaList || [])[state.expandedIndex];
  if (animate && wasExpanded && panel?.classList.contains("is-expanded")) {
    if (state.collapseTimer) return; // 已在淡出中，忽略重复触发
    state.imageExpanded = false; // 立刻挡住滑动/再次点击的处理
    state.expandOriginRect = null;
    // 先让居中大图在 160ms 内原地轻缩淡出并清出顶部区域，再由 finalizeCloseExpanded
    // 同步恢复顶栏胶囊与详情面板，避免顶栏在大图还在正中时提前穿帮叠在一起。
    panel.style.transition = "";
    panel.style.transform = "";
    panel.classList.add("is-collapsing");
    state.collapseTimer = window.setTimeout(() => {
      state.collapseTimer = null;
      finalizeCloseExpanded(true, viewedMedia, true);
    }, 160);
    return;
  }
  if (state.collapseTimer) {
    window.clearTimeout(state.collapseTimer);
    state.collapseTimer = null;
  }
  finalizeCloseExpanded(wasExpanded, viewedMedia);
}

function finalizeCloseExpanded(wasExpanded, viewedMedia, withReturnFade = false) {
  state.imageExpanded = false;
  state.imageZoom = 1;
  state.imagePanX = 0;
  state.imagePanY = 0;
  state.imageFrameWidth = 0;
  state.imageFrameHeight = 0;
  state.imageDragStart = null;
  state.flipResize = false;
  els.focusPanel?.classList.remove("is-expanded");
  els.focusPanel?.classList.remove("is-collapsing");
  els.focusPanel?.classList.remove("is-video-expanded");
  els.focusPanel?.classList.remove("is-media-sizing");
  els.mapView?.classList.remove("is-image-expanded");
  document.body.classList.remove("is-image-expanded");
  // #9: leaving the lightbox stops + hides the enlarged video, restores the image.
  if (els.focusExpandedVideo) {
    els.focusExpandedVideo.pause?.();
    els.focusExpandedVideo.hidden = true;
    els.focusExpandedVideo.removeAttribute("src");
  }
  if (els.focusImage) {
    els.focusImage.hidden = false;
  }
  // Drop any in-flight FLIP transform/transition without triggering .focus-image-panel's
  // 380ms transform transition. Keep opacity at 0 until scroll position & cover are restored.
  if (els.focusPanel) {
    els.focusPanel.style.transition = "none";
    els.focusPanel.style.transform = "";
    if (withReturnFade) {
      els.focusPanel.style.opacity = "0";
    }
    els.focusPanel.getBoundingClientRect();
  }
  els.focusImage?.style.setProperty("--image-zoom", "1");
  els.focusImage?.style.setProperty("--image-pan-x", "0px");
  els.focusImage?.style.setProperty("--image-pan-y", "0px");
  els.focusPanel?.style.removeProperty("--expanded-frame-width");
  els.focusPanel?.style.removeProperty("--expanded-frame-height");
  els.focusImage?.style.setProperty("--image-origin-x", "50%");
  els.focusImage?.style.setProperty("--image-origin-y", "50%");
  state.blurSwipeStart = null;
  if (els.focusThumbs) {
    els.focusThumbs.hidden = true;
    els.focusThumbs.replaceChildren();
  }
  if (els.focusExpandedCaption) {
    els.focusExpandedCaption.hidden = true;
    els.focusExpandedCaption.textContent = "";
  }
  // Put the detail page's main image back to the cover (the lightbox swapped it).
  const item = state.umbrellas.find((entry) => entry.id === state.selectedId);
  const cover = (item?.media || []).find((m) => m.role === "primary") || item?.media?.[0];
  if (cover && els.focusImage && !els.focusImage.src.endsWith(cover.src)) {
    els.focusImage.src = cover.src || item.image;
  }
  // 用户 #8: restore the cover's crop (the lightbox may have shown a differently-
  // cropped supplement/detail photo or a video).
  applyFocusCrop(cover?.crop);
  // ...then scroll the detail page to the photo you were just viewing, so you land
  // where you left off rather than being yanked back to the top (#2).
  // 若在大图里切换了别的照片，退出后滚到那张图；未切换则保留放大前的滚动位置，不重置回顶部。
  if (wasExpanded && viewedMedia) {
    if (state.expandedIndex !== state.expandOriginIndex) {
      scrollDetailToMedia(viewedMedia);
    } else {
      const scroll = document.querySelector("#focus-scroll");
      if (scroll && Number.isFinite(state.expandOriginScrollTop)) {
        scroll.scrollTop = state.expandOriginScrollTop;
      }
    }
  }
  // 等滚动位置与封面图全部恢复完毕后，再单次淡入显示详情面板，避免先闪一帧顶部再跳位置。
  if (els.focusPanel) {
    if (withReturnFade) {
      els.focusPanel.getBoundingClientRect();
      els.focusPanel.style.transition = "opacity 160ms cubic-bezier(0.23, 1, 0.32, 1)";
      els.focusPanel.style.opacity = "";
      const clearReturn = (event) => {
        if (event && (event.target !== els.focusPanel || event.propertyName !== "opacity")) return;
        els.focusPanel.style.transition = "";
        els.focusPanel.removeEventListener("transitionend", clearReturn);
      };
      els.focusPanel.addEventListener("transitionend", clearReturn);
    } else {
      els.focusPanel.style.transition = "";
      els.focusPanel.style.opacity = "";
    }
  }
}

// Scroll the detail article to a given photo. The cover sits at the very top;
// every other photo is a <figure> in the article keyed by its file name. We
// compute the target offset and scroll the panel explicitly (scrollIntoView's
// ancestor-walk proved unreliable right after the lightbox collapses).
function scrollDetailToMedia(media) {
  const scroll = document.querySelector("#focus-scroll");
  if (!media || !scroll) {
    return;
  }
  if (media.role === "primary") {
    scroll.scrollTo({ top: 0 });
    return;
  }
  const fig = els.focusCaption?.querySelector(`img[data-media-file="${media.file}"]`)?.closest(".focus-photo");
  if (!fig) {
    return;
  }
  const figRect = fig.getBoundingClientRect();
  const scRect = scroll.getBoundingClientRect();
  // Centre the figure in the visible part of the panel. Instant (not smooth) so
  // it isn't cancelled by the cover image re-loading and reflowing the article.
  const delta = figRect.top - scRect.top - (scroll.clientHeight - figRect.height) / 2;
  scroll.scrollTo({ top: Math.max(0, scroll.scrollTop + delta) });
}

function handleExpandedImageWheel(event) {
  if (!state.imageExpanded || !els.focusImage) {
    return;
  }
  // #9: no pan/zoom for an enlarged video (it fits the box + uses its own controls).
  if (els.focusExpandedVideo && !els.focusExpandedVideo.hidden) {
    return;
  }

  event.preventDefault();
  const delta = event.deltaY < 0 ? 0.14 : -0.14;
  state.imageZoom = Math.min(4, Math.max(1, state.imageZoom + delta));
  clampExpandedImagePan();
  updateExpandedImageTransform();
}

function setExpandedImageFrame() {
  if (!els.focusPanel || !els.focusImage) {
    return;
  }

  // 用户 #9: size the box from whichever media is enlarged (video → its own dims).
  const isVideo = els.focusExpandedVideo && !els.focusExpandedVideo.hidden;
  const naturalWidth = isVideo
    ? els.focusExpandedVideo.videoWidth || 16
    : els.focusImage.naturalWidth || els.focusImage.width || 1;
  const naturalHeight = isVideo
    ? els.focusExpandedVideo.videoHeight || 9
    : els.focusImage.naturalHeight || els.focusImage.height || 1;
  // 用户 #8: a fixed-aspect crop makes the enlarged box the CROPPED shape (object-fit
  // cover then shows the cropped region); "free"/no crop keeps the file's own shape.
  const cropAr = isVideo
    ? null
    : cropAspectRatioNumber((state.focusMediaList || [])[state.expandedIndex]?.crop);
  const ratio = cropAr || naturalWidth / naturalHeight;
  const maxWidth = window.innerWidth * (isMobileViewport() ? 0.86 : 0.8);
  const maxHeight = window.innerHeight * (isMobileViewport() ? 0.86 : 0.9);
  let width = maxHeight * ratio;
  let height = maxHeight;

  if (width > maxWidth) {
    width = maxWidth;
    height = width / ratio;
  }

  // FLIP: remember the current (old) box, apply the new size, then animate the
  // box back from old→new using transform — composited, so no reflow jank.
  const originRect = state.expandOriginRect;
  state.expandOriginRect = null;
  const animate = state.flipResize;
  state.flipResize = false;
  const first = originRect || (animate ? els.focusPanel.getBoundingClientRect() : null);

  state.imageFrameWidth = Math.round(width);
  state.imageFrameHeight = Math.round(height);
  els.focusPanel.style.setProperty("--expanded-frame-width", `${state.imageFrameWidth}px`);
  els.focusPanel.style.setProperty("--expanded-frame-height", `${state.imageFrameHeight}px`);
  positionFocusThumbs();
  els.focusImage.style.setProperty("--image-origin-x", "50%");
  els.focusImage.style.setProperty("--image-origin-y", "50%");

  if (originRect) {
    flipExpandedPanel(originRect, { duration: 280, withTranslate: true });
  } else if (animate && first) {
    flipExpandedPanel(first);
  }
}

// The "play" half of the FLIP: invert to the old size (and optionally position), then transition to identity.
function flipExpandedPanel(first, { duration = 240, withTranslate = false } = {}) {
  const panel = els.focusPanel;
  const last = panel.getBoundingClientRect();
  if (!last.width || !last.height) {
    return;
  }
  const sx = first.width / last.width;
  const sy = first.height / last.height;
  const dx = withTranslate ? (first.left + first.width / 2) - (last.left + last.width / 2) : 0;
  const dy = withTranslate ? (first.top + first.height / 2) - (last.top + last.height / 2) : 0;
  if (!withTranslate && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) {
    return; // same size — nothing to morph
  }
  panel.style.transition = "none";
  panel.style.transform = withTranslate
    ? `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`
    : `scale(${sx}, ${sy})`;
  panel.getBoundingClientRect(); // commit the inverted state
  panel.style.transition = `transform ${duration}ms cubic-bezier(0.23, 1, 0.32, 1)`;
  panel.style.transform = withTranslate ? "translate(0px, 0px) scale(1, 1)" : "scale(1, 1)";
  const clear = (event) => {
    if (event && (event.target !== panel || event.propertyName !== "transform")) return;
    panel.style.transition = "";
    panel.style.transform = "";
    panel.removeEventListener("transitionend", clear);
  };
  panel.addEventListener("transitionend", clear);
}

function updateExpandedImageTransform() {
  clampExpandedImagePan();
  els.focusImage?.style.setProperty("--image-zoom", String(state.imageZoom));
  els.focusImage?.style.setProperty("--image-pan-x", `${state.imagePanX}px`);
  els.focusImage?.style.setProperty("--image-pan-y", `${state.imagePanY}px`);
}

function clampExpandedImagePan() {
  const maxX = Math.max(0, (state.imageFrameWidth * state.imageZoom - state.imageFrameWidth) / 2);
  const maxY = Math.max(0, (state.imageFrameHeight * state.imageZoom - state.imageFrameHeight) / 2);
  state.imagePanX = Math.min(maxX, Math.max(-maxX, state.imagePanX));
  state.imagePanY = Math.min(maxY, Math.max(-maxY, state.imagePanY));
}

function startExpandedImageDrag(event) {
  if (!state.imageExpanded) {
    return;
  }

  event.preventDefault();
  els.focusImage?.setPointerCapture?.(event.pointerId);
  els.focusImage?.classList.add("is-gesturing");
  state.imageDragStart = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    panX: state.imagePanX,
    panY: state.imagePanY,
  };
}

function dragExpandedImage(event) {
  if (!state.imageDragStart || state.imageDragStart.pointerId !== event.pointerId) {
    return;
  }

  state.imagePanX = state.imageDragStart.panX + event.clientX - state.imageDragStart.x;
  state.imagePanY = state.imageDragStart.panY + event.clientY - state.imageDragStart.y;
  updateExpandedImageTransform();
}

function stopExpandedImageDrag(event) {
  if (state.imageDragStart?.pointerId === event.pointerId) {
    state.imageDragStart = null;
    els.focusImage?.classList.remove("is-gesturing");
  }
}

function expandedPinchDistance(touches) {
  const a = touches[0];
  const b = touches[1];
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

function startExpandedImagePinch(event) {
  if (!state.imageExpanded || event.touches.length !== 2) {
    return;
  }
  if (els.focusExpandedVideo && !els.focusExpandedVideo.hidden) {
    return;
  }
  event.preventDefault();
  state.imagePinchStart = {
    distance: expandedPinchDistance(event.touches),
    zoom: state.imageZoom,
  };
}

function moveExpandedImagePinch(event) {
  if (!state.imageExpanded || !state.imagePinchStart || event.touches.length !== 2) {
    return;
  }
  event.preventDefault();
  const start = Math.max(1, state.imagePinchStart.distance);
  const ratio = expandedPinchDistance(event.touches) / start;
  state.imageZoom = Math.min(4, Math.max(1, state.imagePinchStart.zoom * ratio));
  updateExpandedImageTransform();
}

function endExpandedImagePinch(event) {
  if (event.touches?.length < 2) {
    state.imagePinchStart = null;
  }
}

function blockMobileDetailPinch(event) {
  if (isMobileSheet() && event.touches?.length > 1) {
    event.preventDefault();
  }
}

function setupMobileBrowserGestureGuards() {
  let start = null;
  document.addEventListener(
    "touchstart",
    (event) => {
      if (!isMobileSheet() || event.touches.length !== 1) {
        start = null;
        return;
      }
      const touch = event.touches[0];
      const scrollEl = document.querySelector("#focus-scroll");
      start = {
        x: touch.clientX,
        y: touch.clientY,
        edge: touch.clientX < 28 || touch.clientX > window.innerWidth - 28,
        atPageTop: !scrollEl || scrollEl.scrollTop <= 0,
        guard: Boolean(event.target.closest?.("#focus-image-panel")),
      };
    },
    { passive: true, capture: true },
  );
  document.addEventListener(
    "touchmove",
    (event) => {
      if (!start || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (!start.guard) return;
      const edgeBackSwipe = start.edge && Math.abs(dx) > 18 && Math.abs(dx) > Math.abs(dy);
      const pagePullRefresh = start.atPageTop && dy > 18 && Math.abs(dy) > Math.abs(dx);
      if (edgeBackSwipe || pagePullRefresh) {
        event.preventDefault();
      }
    },
    { passive: false, capture: true },
  );
  document.addEventListener(
    "touchend",
    () => {
      start = null;
    },
    { capture: true },
  );
  document.addEventListener(
    "touchcancel",
    () => {
      start = null;
    },
    { capture: true },
  );
}

function setupMobileDoubleTapZoomGuard() {
  let lastTap = null;
  const interactiveSelector = "button, a, input, select, textarea, [role='button']";
  document.addEventListener(
    "touchend",
    (event) => {
      if (!isMobileSheet() || event.changedTouches.length !== 1) return;
      if (!event.target.closest?.(interactiveSelector)) return;
      const touch = event.changedTouches[0];
      const now = performance.now();
      const nearLast =
        lastTap &&
        now - lastTap.time < 360 &&
        Math.hypot(touch.clientX - lastTap.x, touch.clientY - lastTap.y) < 32;
      if (nearLast) {
        event.preventDefault();
        lastTap = null;
        return;
      }
      lastTap = { time: now, x: touch.clientX, y: touch.clientY };
    },
    { passive: false, capture: true },
  );
  document.addEventListener(
    "dblclick",
    (event) => {
      if (isMobileSheet() && event.target.closest?.(interactiveSelector)) {
        event.preventDefault();
      }
    },
    { capture: true },
  );
}

function dismissFocusAfterUserMapInteraction(interactionType) {
  closeMobileMapMenus();
  if (interactionType === "dragstart" && (state.cameraAnimationFrame || state.markerGroupCameraAnimating || state.isFocusCameraAnimating)) {
    cancelFocusCameraAnimation();
  }
  applyExpandedMarkerGroupAction({ type: "map-interaction", interactionType });
  if (shouldClearMarkerGroupFocus({
    active: Boolean(state.markerGroupFocusId),
    cameraAnimating: state.markerGroupCameraAnimating || state.isFocusCameraAnimating,
    interactionType,
  })) {
    stopMarkerGroupFocus();
  }
  if (!els.mapView.classList.contains("is-focus-mode") || state.isFocusCameraAnimating) {
    return;
  }
  const item = state.umbrellas.find((entry) => entry.id === state.focusMarkerId || entry.id === state.selectedId);
  if (isMobileSheet() && (item?.blurApprox || els.focusPanel?.classList.contains("is-sheet-full"))) {
    return;
  }

  setFocusBlurSuppressed(true);
}

function zoomToDefaultAroundMarker(item) {
  // Restore the zoom the map had BEFORE the point was clicked (item 6), rounded
  // to an integer, instead of always snapping back to DEFAULT_MAP_ZOOM.
  const targetZoom = Number.isFinite(state.preFocusZoom) ? state.preFocusZoom : DEFAULT_MAP_ZOOM;
  const markerLatLng = new google.maps.LatLng(item.coordinates.lat, item.coordinates.lng);
  // 用户 T1: use the projection (consistent bulb-centre convention) rather than the
  // marker's DOM rect. The DOM rect used a different vertical convention, so its start
  // point didn't match getCenterForMarkerScreenPoint — the first animation frame
  // placed the pin low, then it "snapped" back. Projection = no jump.
  const markerScreen = getLatLngScreenPoint(markerLatLng);
  const startZoom = state.map.getZoom();
  // Already at the target zoom (e.g. 模糊地址 with approxZoom = current zoom) —
  // skip the re-centre animation so the map doesn't jitter on exit (item 5).
  if (Math.round(startZoom) === targetZoom) {
    return;
  }
  const cameraAnimationId = ++state.cameraAnimationId;
  const startTime = performance.now();

  state.isFocusCameraAnimating = true;

  const step = (now) => {
    const elapsed = now - startTime;
    const t = Math.min(elapsed / RESET_ZOOM_ANIMATION_MS, 1);
    const eased = easeInOutCubic(t);
    const zoom = lerp(startZoom, targetZoom, eased);
    const center = getCenterForMarkerScreenPoint(markerLatLng, zoom, markerScreen);

    setMapCamera(center, zoom);

    if (t < 1) {
      state.cameraAnimationFrame = requestAnimationFrame(step);
    } else {
      state.cameraAnimationFrame = null;
      setMapCamera(getCenterForMarkerScreenPoint(markerLatLng, targetZoom, markerScreen), targetZoom);
      window.setTimeout(() => {
        if (isCurrentCameraAnimation(state.cameraAnimationId, cameraAnimationId)) {
          state.isFocusCameraAnimating = false;
        }
      }, 80);
    }
  };

  state.cameraAnimationFrame = requestAnimationFrame(step);
}

function setFocusMaskPosition() {
  const target = state.markerGroupFocusId
    ? getMarkerGroupTargetScreenPoint()
    : getFocusTargetScreenPoint();
  setFocusMaskCenter(target);
  // Park the under-pin approx label just below the marker (item 3).
  if (els.focusApproxLabel) {
    els.focusApproxLabel.style.left = `${target.x}px`;
    els.focusApproxLabel.style.top = `${target.y}px`;
  }
  updateFocusApproxLabelGeometry();
}

function setFocusMaskCenter(point) {
  if (!point) return;
  const blurRect = els.focusBlur ? els.focusBlur.getBoundingClientRect() : null;
  const offsetX = blurRect ? blurRect.left : 0;
  const offsetY = blurRect ? blurRect.top : 0;
  const target = { x: Math.round(point.x - offsetX), y: Math.round(point.y - offsetY) };
  els.focusBlur?.style.setProperty("--focus-x", `${target.x}px`);
  els.focusBlur?.style.setProperty("--focus-y", `${target.y}px`);
}

function currentFocusMaskScreenPoint() {
  const x = Number.parseFloat(els.focusBlur?.style.getPropertyValue("--focus-x") || "");
  const y = Number.parseFloat(els.focusBlur?.style.getPropertyValue("--focus-y") || "");
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const blurRect = els.focusBlur ? els.focusBlur.getBoundingClientRect() : null;
  return {
    x: x + (blurRect ? blurRect.left : 0),
    y: y + (blurRect ? blurRect.top : 0),
  };
}

let mobileFocusGestureTipDismissCleanup = null;

function hideMobileFocusGestureTip() {
  if (mobileFocusGestureTipDismissCleanup) {
    mobileFocusGestureTipDismissCleanup();
    mobileFocusGestureTipDismissCleanup = null;
  }
  els.focusGestureTip?.classList.remove("is-show");
}

function positionMobileFocusGestureTip() {
  const tip = els.focusGestureTip;
  const target = currentFocusMaskScreenPoint() || getFocusTargetScreenPoint();
  const maskStyle = getComputedStyle(els.focusBlur);
  const radius = Number.parseFloat(maskStyle.getPropertyValue("--fb-radius"));
  const feather = Number.parseFloat(maskStyle.getPropertyValue("--fb-feather"));
  const belowCircle = target.y + radius + feather + 18;
  const aboveHandle = sheetMetrics().peekTop - tip.offsetHeight - 12;

  tip.style.left = `${target.x}px`;
  tip.style.top = `${Math.min(belowCircle, aboveHandle)}px`;
}

function maybeShowMobileFocusGestureTip(item) {
  if (!isMobileSheet() || !els.focusGestureTip || !els.mapView?.classList.contains("is-focus-mode")) return;
  if (mobileFocusGestureTipShown || state.markerGroupFocusId) return;
  if (state.focusMarkerId !== item.id || item.blurApprox || item.approxLocation || item.category === "submission-approx") return;
  mobileFocusGestureTipShown = true;
  setFocusMaskPosition();
  positionMobileFocusGestureTip();
  els.focusGestureTip.classList.add("is-show");

  const canvas = els.mapCanvas;
  let pinchStartZoom = null;
  const startPinch = (event) => {
    if (event.touches.length === 2) pinchStartZoom ??= state.map.getZoom();
  };
  const finishPinch = (event) => {
    if (event.type === "touchend" && event.touches.length) return;
    const startZoom = pinchStartZoom;
    pinchStartZoom = null;
    if (event.type === "touchend" && startZoom !== null && Math.abs(state.map.getZoom() - startZoom) >= 0.1) {
      hideMobileFocusGestureTip();
    }
  };
  const listen = { capture: true, passive: true };
  canvas.addEventListener("touchstart", startPinch, listen);
  canvas.addEventListener("touchend", finishPinch, listen);
  canvas.addEventListener("touchcancel", finishPinch, listen);
  mobileFocusGestureTipDismissCleanup = () => {
    canvas.removeEventListener("touchstart", startPinch, true);
    canvas.removeEventListener("touchend", finishPinch, true);
    canvas.removeEventListener("touchcancel", finishPinch, true);
  };
}

function animateMarkerToFocus(item, options = {}) {
  if (!hasCoordinates(item)) {
    return;
  }
  const onComplete = options.onComplete;
  state.markerGroupCameraAnimating = Boolean(onComplete);
  const finish = () => {
    state.markerGroupCameraAnimating = false;
    onComplete?.();
  };
  const targetScreen = options.targetScreenPoint || getFocusTargetScreenPoint();
  const focusMaskStartPoint = options.focusMaskStartPoint || null;
  const focusMaskTargetPoint = options.focusMaskTargetPoint || targetScreen;

  const projection = getWorldProjection();
  if (!projection || !state.map.getCenter()) {
    state.map.panTo(item.coordinates);
    const fallbackZoom = Number.isFinite(options.targetZoom)
      ? options.targetZoom
      : item.blurApprox && Number.isFinite(item.approxZoom) ? item.approxZoom : Math.max(state.map.getZoom(), focusMapZoom());
    state.map.setZoom(fallbackZoom);
    if (focusMaskStartPoint) setFocusMaskCenter(focusMaskTargetPoint);
    if (options.revealFocusUI !== false) {
      revealApproxLabel();
      if (options.showGestureTip) queueMicrotask(() => maybeShowMobileFocusGestureTip(item));
    }
    finish();
    return;
  }

  if (state.cameraAnimationFrame) {
    cancelAnimationFrame(state.cameraAnimationFrame);
    state.cameraAnimationFrame = null;
  }
  const cameraAnimationId = ++state.cameraAnimationId;

  const markerLatLng = new google.maps.LatLng(item.coordinates.lat, item.coordinates.lng);
  const startZoom = state.map.getZoom();
  // T7: a 模糊地址 point can pin a specific (usually lower) focus zoom so the
  // location stays vague; otherwise zoom in to at least FOCUS_MAP_ZOOM.
  const approxZoom = item.blurApprox && Number.isFinite(item.approxZoom) ? item.approxZoom : null;
  const endZoom = Number.isFinite(options.targetZoom)
    ? options.targetZoom
    : approxZoom !== null ? approxZoom : Math.max(startZoom, focusMapZoom());
  const startScreen = getLatLngScreenPoint(markerLatLng, startZoom); // 用户 T1: see recenter note
  const endScreen = targetScreen;
  const startTime = performance.now();

  const step = (now) => {
    const elapsed = now - startTime;
    const t = Math.min(elapsed / FOCUS_ANIMATION_MS, 1);
    const eased = easeInOutCubic(t);
    const zoom = lerp(startZoom, endZoom, eased);
    const markerScreen = {
      x: lerp(startScreen.x, endScreen.x, eased),
      y: lerp(startScreen.y, endScreen.y, eased),
    };
    const center = getCenterForMarkerScreenPoint(markerLatLng, zoom, markerScreen);

    setMapCamera(center, zoom);
    if (focusMaskStartPoint) {
      setFocusMaskCenter(interpolateFocusMaskPoint(focusMaskStartPoint, focusMaskTargetPoint, eased));
    }

    if (t < 1) {
      state.cameraAnimationFrame = requestAnimationFrame(step);
    } else {
      state.cameraAnimationFrame = null;
      setMapCamera(getCenterForMarkerScreenPoint(markerLatLng, endZoom, endScreen), endZoom);
      setFocusMaskPosition();
      if (options.revealFocusUI !== false) {
        // Map has settled on the point — now fade the under-pin label in (item 3).
        revealApproxLabel();
        if (options.showGestureTip) maybeShowMobileFocusGestureTip(item);
      }
      finish();
      window.setTimeout(() => {
        if (isCurrentCameraAnimation(state.cameraAnimationId, cameraAnimationId)) {
          state.isFocusCameraAnimating = false;
        }
      }, 80);
    }
  };

  state.isFocusCameraAnimating = true;
  state.cameraAnimationFrame = requestAnimationFrame(step);
}

function setMapCamera(center, zoom) {
  if (state.map.moveCamera) {
    state.map.moveCamera({ center, zoom });
    return;
  }

  state.map.setCenter(center);
  state.map.setZoom(zoom);
}

function getLatLngScreenPoint(latLng, zoom = state.map.getZoom()) {
  const projection = getWorldProjection();
  const scale = 2 ** zoom;
  const markerPoint = projection.fromLatLngToPoint(latLng);
  const centerPoint = projection.fromLatLngToPoint(state.map.getCenter());
  const mapRect = els.mapCanvas.getBoundingClientRect();

  return {
    x: (markerPoint.x - centerPoint.x) * scale + mapRect.left + mapRect.width / 2,
    y: (markerPoint.y - centerPoint.y) * scale + mapRect.top + mapRect.height / 2 - MARKER_VISUAL_CENTER_OFFSET_Y,
  };
}

function getCenterForMarkerScreenPoint(latLng, zoom, markerScreen) {
  const projection = getWorldProjection();
  const scale = 2 ** zoom;
  const markerPoint = projection.fromLatLngToPoint(latLng);
  const mapRect = els.mapCanvas.getBoundingClientRect();
  const centerPoint = new google.maps.Point(
    markerPoint.x - (markerScreen.x - (mapRect.left + mapRect.width / 2)) / scale,
    markerPoint.y - (markerScreen.y + MARKER_VISUAL_CENTER_OFFSET_Y - (mapRect.top + mapRect.height / 2)) / scale,
  );

  return projection.fromPointToLatLng(centerPoint);
}

function getWorldProjection() {
  return state.map?.getProjection?.();
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function setFocusBlurSuppressed(isSuppressed) {
  els.mapView?.classList.toggle("is-focus-map-active", isSuppressed);
}

// Item 3: fade the under-pin 模糊地址 label in only after the map has settled on
// the point (called from the camera animation's completion). Until then the label
// carries `is-pending` (opacity 0) so it never flashes mid-pan/zoom.
function revealApproxLabel() {
  els.focusApproxLabel?.classList.remove("is-pending");
}

function getFocusTargetScreenPoint() {
  const isMobile = isMobileViewport();
  if (!isMobile) {
    return {
      x: Math.round(window.innerWidth * FOCUS_MARKER_SCREEN.xDesktop),
      y: Math.round(window.innerHeight * FOCUS_MARKER_SCREEN.yDesktop),
    };
  }
  // 手机端：实测顶部胶囊栏底边与底部半开抽屉顶边，取两者正中间作为标点落点。
  const topbarEl = document.querySelector(".topbar");
  const topRect = topbarEl ? topbarEl.getBoundingClientRect() : null;
  const topBottom = topRect && topRect.height > 0 ? topRect.bottom : 72;
  const { peekTop: sheetTop } = sheetMetrics();
  const centerY = Math.round((topBottom + sheetTop) / 2);
  return {
    x: Math.round(window.innerWidth * FOCUS_MARKER_SCREEN.xMobile),
    y: Math.max(Math.round(topBottom + 24), Math.min(Math.round(sheetTop - 24), centerY)),
  };
}

function getMapCenterScreenPoint() {
  const rect = els.mapCanvas.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function fitMapToItems(items) {
  const itemsWithCoordinates = items.filter(hasCoordinates);
  if (!state.googleReady || itemsWithCoordinates.length === 0) {
    return;
  }

  if (itemsWithCoordinates.length === 1) {
    state.map.setCenter(itemsWithCoordinates[0].coordinates);
    state.map.setZoom(15);
    return;
  }

  const bounds = new google.maps.LatLngBounds();
  itemsWithCoordinates.forEach((item) => bounds.extend(item.coordinates));
  const isMobile = isMobileViewport();
  state.map.fitBounds(bounds, isMobile ? { top: 76, right: 20, bottom: 56, left: 20 } : 72);
}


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
    navigator.serviceWorker.register("sw.js?v=847", { updateViaCache: "none" });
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
  attachBubbleShape,
  escapeHtml,
  hasCoordinates,
  closeFocusMode,
  animateMarkerToFocus,
  selectUmbrella,
  markerCategory,
  closeNavMenu,
  closeMarkerFilterMenu,
});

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
  setupSheetGestures,
} = createFocusSheetController({
  mobileSheetQuery,
  els,
  state,
  sheetTuning,
  getFocusTargetScreenPoint,
  syncFocusMapInteractionLock,
  updateFocusScrollHint,
  hideMobileFocusGestureTip,
  closeFocusMode,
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
  siteMarkerGroupSettingsFor,
  filteredUmbrellas,
  hasCoordinates,
  stopMarkerGroupFocus,
  renderMapMarkers,
});

const {
  renderArchive,
  bindMobilePlaceGroupToggles,
  bindArchivePlainGroupToggles,
  renderArchivePlaceDesktop,
  placeGroupSortValue,
  sortByCount,
  countByField,
  renderArchivePlainGroup,
  renderMobilePlaceGroup,
} = createArchiveRenderer({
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
});

const {
  renderContributedArchive,
  renderContributedOverview,
} = createContributedArchiveRenderer({
  state,
  els,
  isMobileSheet,
  placeGroupSortValue,
  renderArchivePlaceDesktop,
  renderMobilePlaceGroup,
  renderArchivePlainGroup,
  bindMobilePlaceGroupToggles,
  bindArchivePlainGroupToggles,
});

init();
