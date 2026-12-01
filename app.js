import { GOOGLE_MAPS_API_KEY } from "./config.js";
import { createWorkbenchDrawer, showLeftPanelOverlay } from "./editor-panel-utils.js?v=510";
import { attachBubbleShape } from "./popover-bubble.js?v=517";
import { autoSaveStatusMessage, draftCloseAction, editorEscapeAction, submissionReadErrorMessage } from "./scripts/editor-feedback.mjs";
import {
  autoClusterMarkerItems,
  autoMarkerGroupFocusTarget,
  sanitizeAutoMarkerClusterMaxZoom,
} from "./auto-marker-groups.mjs";
import {
  groupMarkerItems,
  markerGroupIdForSelection,
  includeExpandedMarkerGroupMembers,
  listMarkerGroups,
  markerGroupCenter,
  markerGroupPresentation,
  markerGroupFocusMaskCenter,
  markerGroupFocusHandoffPoint,
  markerGroupPositionFor,
  markerGroupSettingsFor,
  newMarkerGroupSettingsDraft,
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
  sanitizeMarkerGroupStyle,
  updateMarkerGroupSettings,
  sanitizeMarkerGroupSettingsMap,
} from "./marker-groups.mjs";

const state = {
  umbrellas: [],
  selectedId: null,
  listSort: "time",
  listSubfilter: "all",
  listOrder: "desc",
  query: "",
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
  archiveMode: "time",
  archiveStatsCompact: false,
  // Archive page has two scopes toggled from the big heading: own (Fieldwork) or
  // contributed. Replaces the old separate "Archive (contributed)" nav tab.
  archiveScope: "own",
  archiveSubfilter: "all",
  archiveOrder: "desc",
  archiveCollapsedGroups: new Set(),
  archiveOpenPlaceGroups: new Set(),
  archivePlaceSelectedKey: "",
  archivePlaceCollapsedKeys: new Set(),
  contributedPlaceSelectedKey: "",
  contributedPlaceCollapsedKeys: new Set(),
  mobileArchivePendingCardId: "",
  // 統計 cross-tab: which dimension on each axis (#5). Default type × object (#3).
  statsX: "type",
  statsY: "object",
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
  searchOpen: false,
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
  poiShown: false,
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
  languageMenuOpen: false,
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
// 开站定位后的一次性提示（日英两行一起显示）。null=不提示（A 情况：脚下就有伞）。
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

// The few UI strings that switch with the language toggle (per the spec: the
// About copy and the "Archive" heading). Everything else stays as authored.
const UI_TEXT = {
  aboutTitle: {
    ja: "短い滞在を、戻れる座標に",
    en: "Turning a brief pause into a coordinate you can return to",
  },
  aboutBody: {
    ja: "このプロトタイプは、忘れられた傘を場所・時間・天気・素材の四つの手がかりに分解します。現在の画像にはまだ仮の内容が含まれていますが、地図・アーカイブ・絞り込みの仕組みはすでに拡張でき、今後は実際の写真・取材テキスト・音声記録を直接組み込めます。",
    en: "This prototype breaks a forgotten umbrella down into four threads — place, time, weather and material. The images are still placeholders, but the map, archive and filtering are ready to grow, so real photos, interview notes or audio can be plugged in later.",
  },
  archiveHeading: { ja: "アーカイブ", en: "Archive" },
  contributedHeading: { ja: "アーカイブ（投稿）", en: "Archive (contributed)" },
  // Map type / satellite-label toggle buttons (their text is set dynamically by
  // syncMapTypeButton, so they can't carry a data-i18n attribute).
  mapToMap: { ja: "地図", en: "Map" },
  mapToSatellite: { ja: "衛星", en: "Satellite" },
  mapHintToMap: { ja: "普通の地図に切り替え", en: "Switch to map" },
  mapHintToSatellite: { ja: "衛星写真に切り替え", en: "Switch to satellite" },
  labelsOn: { ja: "文字オン", en: "Labels on" },
  labelsOff: { ja: "文字オフ", en: "Labels off" },
  labelsHintShow: { ja: "衛星写真に文字を表示", en: "Show satellite labels" },
  labelsHintHide: { ja: "衛星写真の文字を非表示", en: "Hide satellite labels" },
  // Contributed-umbrella detail-page bits (投稿の傘の詳細ページ用).
  contributedBadge: { ja: "投稿", en: "Contributed" },
  submitterCredit: { ja: "投稿者", en: "Contributed by" },
  approxPrefix: { ja: "約 ", en: "approx. " },
  statsScopeOwn: { ja: "フィールド", en: "Fieldwork" },
  statsScopeContributed: { ja: "投稿", en: "Contributed" },
  // Submit 标签的 hover 提示（用户 4，日英双语）。
  submitTooltip: { ja: "Googleフォームから投稿", en: "Submit via Google Form" },
};

// 点 Submit 直接新标签打开的 Google 表单（用户 4：不再走内嵌页）。
const SUBMIT_FORM_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLSdca3Q8kyjlI849oubzUUFnoco6Om5eX0stZW--pUDeH51VKw/viewform";

// Static UI labels in the HTML carry a data-i18n="key" attribute; applyLanguage
// swaps their text by language. Add a key here + the attribute in index.html.
const I18N = {
  sortBy: { ja: "並び替え", en: "Sort by" },
  sortTime: { ja: "時間", en: "Time" },
  sortType: { ja: "タイプ", en: "Type" },
  sortPlace: { ja: "場所", en: "Place" },
  statsTab: { ja: "統計", en: "Stats" },
  aboutStatLocations: { ja: "記録された地点", en: "Locations" },
  aboutStatFieldwork: { ja: "フィールド数", en: "Fieldwork" },
  aboutStatSubmissions: { ja: "投稿数", en: "Submissions" },
  aboutStatSince: { ja: "記録開始", en: "Recording since" },
  aboutAuthorTitle: { ja: "作者", en: "Author" },
  aboutAuthorBio: {
    ja: "LIN YONGQI による観察プロジェクト。都市の日常に潜む、人とモノの微かな痕跡を記録しています。",
    en: "An observation project by LIN YONGQI, exploring quiet traces between people and everyday objects in the city.",
  },
  // 任务3：欢迎屏底部「轻触任意处进入地图」提示（仅触摸设备显示）。
  welcomeTapHint: { ja: "どこでもタップして地図へ", en: "Tap anywhere to enter the map" },
  // 任务4：地图中下方两个按钮的文字（随机跳转 / 回到最近的标点）。
  randomMarker: { ja: "ランダム", en: "Random" },
  listLabel: { ja: "検索", en: "Search" },
  mapTypeLabel: { ja: "地図", en: "Map" },
  mapFilterLabel: { ja: "絞り込み", en: "Filter" },
  nearestMarker: { ja: "最寄りへ", en: "Nearest" },
  photoInfoHint: { ja: "写真情報", en: "Photo info" },
  // 任务6：档案页合并后的统计标签文字。后缀 Fieldwork/Contributed 写全（用户要求），
  // 沿用旧「Archive ( Fieldwork / Contributed )」标题里英文 scope 词的惯例。
  archiveStats: { ja: "統計", en: "Stats" },
  archiveStatsFw: { ja: "統計 (Fieldwork)", en: "Stats (Fieldwork)" },
  archiveStatsContrib: { ja: "統計 (Contributed)", en: "Stats (Contributed)" },
};

function applyLanguage() {
  document.documentElement.lang = state.lang;
  renderAbout();
  // Archive heading "Archive ( Fieldwork / Contributed )": only the two scope
  // words are clickable, the rest is fixed text (item 2).
  const prefix = document.querySelector(".archive-scope-prefix");
  const suffix = document.querySelector(".archive-scope-suffix");
  if (prefix) {
    prefix.textContent = state.lang === "ja" ? "アーカイブ（" : "Archive (";
  }
  if (suffix) {
    suffix.textContent = state.lang === "ja" ? "）" : ")";
  }
  document.querySelectorAll("[data-archive-scope]").forEach((tab) => {
    tab.textContent =
      tab.dataset.archiveScope === "contributed"
        ? UI_TEXT.statsScopeContributed[state.lang]
        : UI_TEXT.statsScopeOwn[state.lang];
  });
  // Swap every static labelled element (sidebar chips, archive controls, about
  // stats) to the current language.
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const entry = I18N[el.dataset.i18n];
    if (entry) {
      el.textContent = entry[state.lang] || entry.ja;
    }
  });
  // Submit 标签 hover 提示随语言切换（用户 4）。
  const submitTab = document.querySelector(".tab-submit");
  if (submitTab) {
    submitTab.title = UI_TEXT.submitTooltip[state.lang] || UI_TEXT.submitTooltip.ja;
  }
  // The map base / label toggle buttons set their own text — refresh it too.
  syncMapTypeButton();
  // Re-render everything that contains per-record bilingual text.
  render();
  updateArchiveStatsCompact();
}

// Render the About page's two sections from data/texts.json (editable copy).
// Japanese justifies both edges; English stays left-aligned ([[text-justify-rule]]).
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
      const bodyHtml = (bodyArr || [])
        .map((p) => String(p).trim())
        .filter(Boolean)
        .map((p) => `<p class="about-para${justify}">${escapeHtml(p)}</p>`)
        .join("");
      return `<section class="about-section">
          ${title ? `<h3 class="about-section-title">${escapeHtml(title)}</h3>` : ""}
          ${bodyHtml}
        </section>`;
    })
    .join("");
  renderLegend();
}

// Map legend on the About page: marker colours + their meaning (item 15).
// Labels are always English to match the rest of the legend/overview (item 9).
function renderLegend() {
  const root = document.getElementById("about-legend");
  if (!root) {
    return;
  }
  const heading = state.lang === "ja" ? "地図の凡例" : "Map legend";
  root.innerHTML =
    `<h3 class="about-legend-title">${heading}</h3>` +
    MARKER_CATEGORIES.map(
      (cat) =>
        `<div class="about-legend-row">${markerLegendIcon(cat, "about-legend-swatch")}<span>${escapeHtml(markerLabel(cat))}</span></div>`,
    ).join("");
}

// Shared umbrella-attribute option sets (used by both the editor and the public
// display so the wording always matches). Labels are bilingual to help picking.
const UMBRELLA_COUNT_OPTIONS = ["1", "2", "more", "unknown"];
const COUNT_WORDS = { 1: "one", 2: "two", 3: "three", 4: "four", 5: "five" };
const UMBRELLA_COLOR_OPTIONS = [
  { value: "transparent", label: "transparent 透明" },
  { value: "translucent", label: "translucent 半透明" },
  { value: "colored", label: "colored 彩色" },
  { value: "patterned", label: "patterned 花纹" },
  { value: "other", label: "other 其他" },
  { value: "unknown", label: "unknown 未知" },
];
const UMBRELLA_KIND_OPTIONS = [
  { value: "long umbrella", label: "long umbrella 长柄伞" },
  { value: "folding", label: "folding 折叠伞" },
  { value: "unknown", label: "unknown 未知" },
];
const UMBRELLA_STATUS_OPTIONS = [
  { value: "fastened", label: "fastened 收拢" },
  { value: "unfastened", label: "unfastened 张开" },
  { value: "broken", label: "broken 损坏" },
  { value: "worn", label: "worn 磨损" },
  { value: "deteriorated", label: "deteriorated 老化" },
  { value: "unknown", label: "unknown 未知" },
  { value: "other", label: "other 其他" },
];
// Colors whose displayed word comes from the free-text detail box.
const COLOR_NEEDS_DETAIL = new Set(["colored", "patterned", "other"]);

const els = {
  welcome: document.querySelector("#welcome-screen"),
  enterSite: document.querySelector("#enter-site"),
  titleText: document.querySelector(".welcome-title-text"),
  titleLines: Array.from(document.querySelectorAll(".welcome-title-line[data-text]")),
  crosshairX: document.querySelector("#crosshair-line-x"),
  crosshairY: document.querySelector("#crosshair-line-y"),
  crosshairRing: document.querySelector("#crosshair-ring"),
  focusImageFrame: document.querySelector(".focus-image-frame"),
  turbulenceX: document.querySelector("#filter-x-turbulence"),
  turbulenceY: document.querySelector("#filter-y-turbulence"),
  turbulenceImage: document.querySelector("#filter-image-turbulence"),
  tabs: document.querySelectorAll(".tab"),
  views: document.querySelectorAll(".view"),
  search: document.querySelector("#search-input"),
  searchBox: document.querySelector(".search-box"),
  searchToggle: document.querySelector("#search-toggle"),
  chips: document.querySelectorAll("[data-list-sort]"),
  listSecondary: document.querySelector("#list-secondary-row"),
  listOrderToggle: document.querySelector("#list-order-toggle"),
  listPanel: document.querySelector("#list-panel"),
  list: document.querySelector("#archive-list"),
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
  focusHiresBar: document.querySelector("#focus-hires-bar"),
  focusLink: document.querySelector("#focus-link"),
  archiveContent: document.querySelector("#archive-content"),
  contributedContent: document.querySelector("#contributed-content"),
  archiveOwnToolbar: document.querySelector("#archive-own-toolbar"),
  archiveScopeTabs: document.querySelectorAll("[data-archive-scope]"),
  resultCount: document.querySelector("#result-count"),
  resetMap: document.querySelector("#reset-map"),
  mapTypeToggle: document.querySelector("#map-type-toggle"),
  mapTypeIco: document.querySelector(".map-type-ico"),
  locateMe: document.querySelector("#locate-me"),
  randomMarker: document.querySelector("#random-marker"),
  nearestMarker: document.querySelector("#nearest-marker"),
  welcomeTapHint: document.querySelector("#welcome-tap-hint"),
  mapFilter: document.querySelector("#map-filter"),
  mapFilterToggle: document.querySelector("#map-filter-toggle"),
  mapFilterPanel: document.querySelector("#map-filter-panel"),
  mapLayers: document.querySelector("#map-layers"),
  mapLayersToggle: document.querySelector("#map-layers-toggle"),
  mapLayersPanel: document.querySelector("#map-layers-panel"),
  blurAdjustToggle: document.querySelector("#blur-adjust-toggle"),
  blurAdjustPanel: document.querySelector("#blur-adjust-panel"),
  statCount: document.querySelector("#stat-count"),
  statFieldwork: document.querySelector("#stat-fieldwork"),
  statSubmissions: document.querySelector("#stat-submissions"),
  mapView: document.querySelector("#map-view"),
  toggleList: document.querySelector("#toggle-list"),
  archiveTabRow: document.querySelector("#archive-tab-row"),
  archiveModeControls: document.querySelectorAll("[data-archive-mode]"),
  archiveSecondary: document.querySelector("#archive-secondary-row"),
  archiveOrderToggle: document.querySelector("#archive-order-toggle"),
  languageSwitcher: document.querySelector(".language-switcher"),
  languageToggle: document.querySelector("#language-toggle"),
  topbar: document.querySelector(".topbar"),
  navToggle: document.querySelector("#nav-toggle"),
};

// The editor only ever exists on the local machine. On the published
// (GitHub Pages) site this is false, so none of the editor UI is created and
// visitors never see an entry point.
const IS_LOCAL = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(location.hostname);
let mobileFocusGestureTipShown = false;

init();

async function init() {
  state.lang = getStoredLang();
  // Must run after an await so the MAP_LAYER_CATEGORIES const (defined lower in
  // the module) is past its temporal dead zone.
  state.umbrellas = await loadUmbrellaData();
  SITE_SETTINGS = await loadSiteSettings();
  MARKER_SETTINGS = await loadMarkerSettings();
  state.mapCategoryState = loadMapCategoryState();
  TEXTS = await loadTexts();
  THEME = await loadTheme();
  applyTheme(THEME);
  state.selectedId = null;

  initWelcomeTitleLayout();
  bindEvents();
  applyLanguage();
  syncLanguageMenu();
  render();
  await initGoogleMap();
  render();
  if (IS_LOCAL) {
    setupEditor();
  }
  registerServiceWorker();
}

// Editable UI copy (type descriptions + stats intro), centralised in
// data/texts.json and edited via the local-only 文案編集 panel (item 12).
// The About page's two editable sections (titles + body paragraphs, bilingual).
function emptyAboutSection() {
  return { titleJa: "", titleEn: "", bodyJa: [], bodyEn: [] };
}
function emptyAbout() {
  return { section1: emptyAboutSection(), section2: emptyAboutSection() };
}
function normalizeAboutSection(raw) {
  return {
    titleJa: String(raw?.titleJa || ""),
    titleEn: String(raw?.titleEn || ""),
    bodyJa: Array.isArray(raw?.bodyJa) ? raw.bodyJa.map((p) => String(p || "")) : [],
    bodyEn: Array.isArray(raw?.bodyEn) ? raw.bodyEn.map((p) => String(p || "")) : [],
  };
}

let TEXTS = { statsIntro: { ja: "", en: "" }, typeAllIntro: { ja: [], en: [] }, typeDescriptions: {}, about: emptyAbout() };
let locateFeedbackToken = 0;

// 任务6：把 typeAllIntro 规整成 { ja:[段落], en:[段落] }（Type 标签 all 下的总说明文）。
function normalizeTypeAllIntro(raw) {
  const toParas = (v) => (Array.isArray(v) ? v.map((p) => String(p || "")).filter(Boolean) : []);
  return { ja: toParas(raw?.ja), en: toParas(raw?.en) };
}

async function loadTexts() {
  try {
    const response = await fetch("data/texts.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Failed to load data/texts.json: ${response.status}`);
    }
    const raw = await response.json();
    return {
      statsIntro: {
        ja: String(raw?.statsIntro?.ja || ""),
        en: String(raw?.statsIntro?.en || ""),
      },
      typeAllIntro: normalizeTypeAllIntro(raw?.typeAllIntro),
      typeDescriptions: raw?.typeDescriptions && typeof raw.typeDescriptions === "object" ? raw.typeDescriptions : {},
      about: {
        section1: normalizeAboutSection(raw?.about?.section1),
        section2: normalizeAboutSection(raw?.about?.section2),
      },
    };
  } catch (error) {
    console.error(error);
    return { statsIntro: { ja: "", en: "" }, typeAllIntro: { ja: [], en: [] }, typeDescriptions: {}, about: emptyAbout() };
  }
}

// 可调设定的「真源」（data/site-settings.json）：聚焦模糊参数 + 三张地图的文字筛选。
// 前端启动读它当默认值（线上/别人打开就是这套）；本机在面板上调完会自动写回这个文件
// （见 persistSiteSettings），所以调完 push 就上线，不用再手动导 localStorage。
// null = 还没加载/加载失败，此时回退到代码里写死的 def（BLUR_PARAMS.def / hard*Set）。
let SITE_SETTINGS = null;
let MARKER_SETTINGS = null;

async function loadSiteSettings() {
  try {
    const response = await fetch("data/site-settings.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Failed to load data/site-settings.json: ${response.status}`);
    }
    const raw = await response.json();
    const blur = raw && typeof raw.blur === "object" ? raw.blur : null;
    const mapLayers = raw && typeof raw.mapLayers === "object" ? raw.mapLayers : null;
    return {
      blur,
      mapLayers,
      autoMarkerClusterMaxZoom: sanitizeAutoMarkerClusterMaxZoom(raw?.autoMarkerClusterMaxZoom),
      markerGroups: sanitizeMarkerGroupSettingsMap(raw?.markerGroups, {
        labelDistance: blur?.labelDistanceA ?? 260,
        labelRotate: blur?.labelRotateA ?? -135,
      }),
    };
  } catch (error) {
    console.error(error);
    return null;
  }
}

// 视觉主题设定（data/theme.json）：图标线宽 + 详情页文字/手机抽屉手感。前端启动读它当默认
// （线上/别人打开就是这套）；本机在「视觉设定」面板调完写回该文件，push 就上线。
// v154：详情页正文按 4 类分别调（字号/行距/字重）+ 图标线宽。旧的 detailBodySize/Line
// 已拆成 overlay/dialogue/para 三套；ID 单独一套。旧字段若还留在 theme.json 里会被忽略。
const THEME_DEFAULTS = {
  iconStroke: 1.8,
  overlaySize: 13, overlayLine: 1.45, overlayWeight: 400, overlayGap: 5,
  dialogueSize: 13, dialogueLine: 1.45, dialogueWeight: 400, dialogueGap: 5,
  paraSize: 13, paraLine: 1.45, paraWeight: 400, paraGap: 8,
  idSize: 20, idLine: 1.2, idWeight: 600,
  // 任务6：手机端详情抽屉手势的可调参数（存进 data/theme.json，手机打开线上就吃这套值）。
  // sheetFollow=跟手系数(拖动位移倍率,1=1:1)；sheetSnapRatio=换档吸附阈值(占 peek↔full 行程比)；
  // sheetExitRatio=下滑退出距离(占屏高比,另有 150px 下限)；sheetSnapMs=吸附/回弹动画时长；
  // sheetExitMs=下滑退出滑出动画时长；sheetInertia=惯性(把松手时的速度折算成多少 ms 的额外位移,0=关)；
  // sheetExitFade=下滑退出时抽屉最低透明度。
  sheetFollow: 1.0, sheetSnapRatio: 0.28, sheetExitRatio: 0.22,
  sheetSnapMs: 300, sheetExitMs: 260, sheetInertia: 120, sheetExitFade: 0.2,
  lightBg: "#e6e7dd", darkBg: "#141515",
};

const DEFAULT_MARKER_SVG = `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M12 1C7.6 1 4 4.6 4 9c0 3.2 1.7 5.5 3.4 7.7 1.7 2.2 3.3 4.5 4.2 6.8.1.3.7.3.8 0 .9-2.3 2.5-4.6 4.2-6.8C18.3 14.5 20 12.2 20 9c0-4.4-3.6-8-8-8z"/><circle cx="12" cy="9" r="3"/></svg>`;
const MARKER_CATEGORY_KEYS = ["own", "own-title", "contrib", "contrib-story", "contrib-blurred"];
const MARKER_STATE_KEYS = ["focused"];
const MARKER_LINE_KEYS = ["line1", "line2", "line3"];
const MARKER_REGION_KEYS = ["region1", "region2", "region3"];
const MARKER_STATE_LABELS = {
  listSelected: "展开列表选中状态",
  focused: "点击后聚焦状态",
};
const MARKER_STATE_SHORT_LABELS = {
  listSelected: "列表选中",
  focused: "聚焦",
};
const MARKER_STATE_DEFAULTS = {
  listSelected: {
    enabled: true,
    scale: 1.06,
    strokeMultiplier: 1,
    regionOpacityMultiplier: 1,
    centerDot: { enabled: true, color: "#ffffff", size: 2.2, opacity: 0.95 },
    outerRing: { enabled: false, color: "#ffffff", radius: 6, strokeWidth: 1.2, opacity: 0.8 },
    categories: defaultMarkerStateCategories(),
  },
  focused: {
    enabled: true,
    scale: 1.28,
    strokeMultiplier: 1.35,
    regionOpacityMultiplier: 1.18,
    centerDot: { enabled: false, color: "#ffffff", size: 2.4, opacity: 1 },
    outerRing: { enabled: true, color: "#ffffff", radius: 8.2, strokeWidth: 1.6, opacity: 0.9 },
    categories: defaultMarkerStateCategories(),
  },
};
const DEFAULT_MARKER_SETTINGS = {
  svg: DEFAULT_MARKER_SVG,
  markerGroupStyle: { lineColors: {}, regionColors: {} },
  autoClusterStyle: { lineColors: { line2: "#7a7d80" }, regionColors: { region1: "#7a7d80", region2: "#7a7d80" } },
  strokeWidth: 1.2,
  regionOpacity: { region1: 0.16, region2: 0, region3: 0 },
  categories: {
    own: {
      svg: "",
      lineColors: { line1: "#d95d42", line2: "#d95d42", line3: "#d95d42" },
      regionColors: { region1: "#d95d42", region2: "#d95d42", region3: "#d95d42" },
    },
    "own-title": {
      svg: "",
      lineColors: { line1: "#982a1f", line2: "#982a1f", line3: "#982a1f" },
      regionColors: { region1: "#982a1f", region2: "#982a1f", region3: "#982a1f" },
    },
    contrib: {
      svg: "",
      lineColors: { line1: "#2f9e67", line2: "#2f9e67", line3: "#2f9e67" },
      regionColors: { region1: "#2f9e67", region2: "#2f9e67", region3: "#2f9e67" },
    },
    "contrib-story": {
      svg: "",
      lineColors: { line1: "#1f6d43", line2: "#1f6d43", line3: "#1f6d43" },
      regionColors: { region1: "#1f6d43", region2: "#1f6d43", region3: "#1f6d43" },
    },
    "contrib-blurred": {
      svg: "",
      lineColors: { line1: "#7f8f9c", line2: "#7f8f9c", line3: "#7f8f9c" },
      regionColors: { region1: "#7f8f9c", region2: "#7f8f9c", region3: "#7f8f9c" },
    },
  },
  states: structuredClone(MARKER_STATE_DEFAULTS),
};

function defaultMarkerStateCategories() {
  return Object.fromEntries(MARKER_CATEGORY_KEYS.map((cat) => [cat, {
    lineColors: Object.fromEntries(MARKER_LINE_KEYS.map((key) => [key, ""])),
    regionColors: Object.fromEntries(MARKER_REGION_KEYS.map((key) => [key, ""])),
  }]));
}

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback;
}

function markerCssColor(value, fallback = "", allowBlank = false) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text && allowBlank) {
    return "";
  }
  if (/^#[0-9a-f]{6}$/i.test(text) || /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i.test(text)) {
    return text;
  }
  return fallback;
}

function sanitizeMarkerSettings(raw) {
  const out = structuredClone(DEFAULT_MARKER_SETTINGS);
  if (!raw || typeof raw !== "object") {
    return out;
  }
  if (typeof raw.svg === "string" && raw.svg.trim().startsWith("<svg")) {
    out.svg = raw.svg.trim();
  }
  out.markerGroupStyle = sanitizeMarkerGroupStyle(raw.markerGroupStyle, raw.markerGroupColor);
  out.autoClusterStyle = sanitizeMarkerGroupStyle(raw.autoClusterStyle, "#7a7d80");
  const stroke = Number(raw.strokeWidth);
  if (Number.isFinite(stroke)) {
    out.strokeWidth = Math.min(Math.max(stroke, 0.5), 8);
  }
  for (const key of ["region1", "region2", "region3"]) {
    const opacity = Number(raw.regionOpacity?.[key]);
    if (Number.isFinite(opacity)) {
      out.regionOpacity[key] = Math.min(Math.max(opacity, 0), 1);
    }
  }
  for (const cat of Object.keys(out.categories)) {
    const source = raw.categories?.[cat];
    if (!source || typeof source !== "object") {
      continue;
    }
    if (typeof source.svg === "string" && (!source.svg.trim() || source.svg.trim().startsWith("<svg"))) {
      out.categories[cat].svg = source.svg.trim();
    }
    for (const key of ["line1", "line2", "line3"]) {
      if (typeof source.lineColors?.[key] === "string" && source.lineColors[key].trim()) {
        out.categories[cat].lineColors[key] = source.lineColors[key].trim();
      }
    }
    for (const key of ["region1", "region2", "region3"]) {
      if (typeof source.regionColors?.[key] === "string" && source.regionColors[key].trim()) {
        out.categories[cat].regionColors[key] = source.regionColors[key].trim();
      }
    }
  }
  for (const stateKey of MARKER_STATE_KEYS) {
    const source = raw.states?.[stateKey] && typeof raw.states[stateKey] === "object" ? raw.states[stateKey] : {};
    const target = out.states[stateKey];
    target.enabled = source.enabled === undefined ? target.enabled : Boolean(source.enabled);
    target.scale = clampNumber(source.scale, 0.6, 2, target.scale);
    target.strokeMultiplier = clampNumber(source.strokeMultiplier, 0.2, 4, target.strokeMultiplier);
    target.regionOpacityMultiplier = clampNumber(source.regionOpacityMultiplier, 0, 4, target.regionOpacityMultiplier);
    target.centerDot.enabled = source.centerDot?.enabled === undefined ? target.centerDot.enabled : Boolean(source.centerDot.enabled);
    target.centerDot.color = markerCssColor(source.centerDot?.color, target.centerDot.color);
    target.centerDot.size = clampNumber(source.centerDot?.size, 0, 12, target.centerDot.size);
    target.centerDot.opacity = clampNumber(source.centerDot?.opacity, 0, 1, target.centerDot.opacity);
    target.outerRing.enabled = source.outerRing?.enabled === undefined ? target.outerRing.enabled : Boolean(source.outerRing.enabled);
    target.outerRing.color = markerCssColor(source.outerRing?.color, target.outerRing.color);
    target.outerRing.radius = clampNumber(source.outerRing?.radius, 0, 20, target.outerRing.radius);
    target.outerRing.strokeWidth = clampNumber(source.outerRing?.strokeWidth, 0, 8, target.outerRing.strokeWidth);
    target.outerRing.opacity = clampNumber(source.outerRing?.opacity, 0, 1, target.outerRing.opacity);
    for (const cat of MARKER_CATEGORY_KEYS) {
      const stateCat = source.categories?.[cat] || {};
      const oldLineColor = markerCssColor(stateCat.lineColor, "", true);
      const oldRegionColor = markerCssColor(stateCat.regionColor, "", true);
      for (const key of MARKER_LINE_KEYS) {
        target.categories[cat].lineColors[key] = markerCssColor(stateCat.lineColors?.[key], oldLineColor, true);
      }
      for (const key of MARKER_REGION_KEYS) {
        target.categories[cat].regionColors[key] = markerCssColor(stateCat.regionColors?.[key], oldRegionColor, true);
      }
    }
  }
  return out;
}

async function loadMarkerSettings() {
  try {
    const response = await fetch("data/marker-settings.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Failed to load data/marker-settings.json: ${response.status}`);
    }
    return sanitizeMarkerSettings(await response.json());
  } catch (error) {
    console.error(error);
    return sanitizeMarkerSettings(null);
  }
}
const SIZE_RANGE = { min: 10, max: 24, step: 1 };
const LINE_RANGE = { min: 1, max: 2.2, step: 0.05 };
const WEIGHT_RANGE = { min: 100, max: 700, step: 100 };
const THEME_RANGES = {
  iconStroke: { min: 1, max: 3, step: 0.1 },
  overlaySize: SIZE_RANGE, overlayLine: LINE_RANGE, overlayWeight: WEIGHT_RANGE,
  overlayGap: { min: 0, max: 30, step: 1 },
  dialogueSize: SIZE_RANGE, dialogueLine: LINE_RANGE, dialogueWeight: WEIGHT_RANGE,
  dialogueGap: { min: 0, max: 30, step: 1 },
  paraSize: SIZE_RANGE, paraLine: LINE_RANGE, paraWeight: WEIGHT_RANGE,
  paraGap: { min: 0, max: 30, step: 1 },
  idSize: { min: 12, max: 32, step: 1 }, idLine: LINE_RANGE, idWeight: { min: 100, max: 800, step: 100 },
  sheetFollow: { min: 0.5, max: 1.5, step: 0.05 },
  sheetSnapRatio: { min: 0.1, max: 0.5, step: 0.02 },
  sheetExitRatio: { min: 0.1, max: 0.5, step: 0.02 },
  sheetSnapMs: { min: 120, max: 700, step: 20 },
  sheetExitMs: { min: 120, max: 700, step: 20 },
  sheetInertia: { min: 0, max: 300, step: 10 },
  sheetExitFade: { min: 0, max: 0.8, step: 0.05 },
};
let THEME = { ...THEME_DEFAULTS };
// 任务6：手势参数的「已生效」副本。applyTheme 每次（含面板拖动预览）都会刷新它，
// 手势代码（applySheetDrag/releaseSheetDrag/…）直接读它，于是桌面拖滑块能实时改手感。
const sheetTuning = { ...THEME_DEFAULTS };

function clampThemeValue(key, value) {
  if (key === "lightBg" || key === "darkBg") {
    const s = String(value || "").trim();
    return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : THEME_DEFAULTS[key];
  }
  const r = THEME_RANGES[key];
  const n = Number(value);
  if (!r || !Number.isFinite(n)) {
    return THEME_DEFAULTS[key];
  }
  return Math.min(Math.max(n, r.min), r.max);
}

function sanitizeTheme(raw) {
  const out = { ...THEME_DEFAULTS };
  if (raw && typeof raw === "object") {
    for (const key of Object.keys(THEME_DEFAULTS)) {
      if (raw[key] !== undefined) {
        out[key] = clampThemeValue(key, raw[key]);
      }
    }
  }
  return out;
}

async function loadTheme() {
  try {
    const response = await fetch("data/theme.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Failed to load data/theme.json: ${response.status}`);
    }
    return sanitizeTheme(await response.json());
  } catch (error) {
    console.error(error);
    return { ...THEME_DEFAULTS };
  }
}

// 把主题写进 :root 的 CSS 变量（全站图标线宽 + 详情页正文字号/行距实时生效）。
function applyTheme(theme) {
  const t = sanitizeTheme(theme);
  const root = document.documentElement.style;
  root.setProperty("--icon-stroke", String(t.iconStroke));
  root.setProperty("--detail-overlay-size", `${t.overlaySize}px`);
  root.setProperty("--detail-overlay-line", String(t.overlayLine));
  root.setProperty("--detail-overlay-weight", String(t.overlayWeight));
  root.setProperty("--detail-overlay-gap", `${t.overlayGap}px`);
  root.setProperty("--detail-dialogue-size", `${t.dialogueSize}px`);
  root.setProperty("--detail-dialogue-line", String(t.dialogueLine));
  root.setProperty("--detail-dialogue-weight", String(t.dialogueWeight));
  root.setProperty("--detail-dialogue-gap", `${t.dialogueGap}px`);
  root.setProperty("--detail-para-size", `${t.paraSize}px`);
  root.setProperty("--detail-para-line", String(t.paraLine));
  root.setProperty("--detail-para-weight", String(t.paraWeight));
  root.setProperty("--detail-para-gap", `${t.paraGap}px`);
  root.setProperty("--detail-id-size", `${t.idSize}px`);
  root.setProperty("--detail-id-line", String(t.idLine));
  root.setProperty("--detail-id-weight", String(t.idWeight));
  // 任务6：手势参数——数值型的直接存进 sheetTuning 给 JS 手势逻辑读；两个动画时长顺手写成
  // CSS 变量（手机抽屉 peek↔full 吸附 = --sheet-snap-ms、下滑退出 = --sheet-exit-ms 用）。
  sheetTuning.sheetFollow = t.sheetFollow;
  sheetTuning.sheetSnapRatio = t.sheetSnapRatio;
  sheetTuning.sheetExitRatio = t.sheetExitRatio;
  sheetTuning.sheetSnapMs = t.sheetSnapMs;
  sheetTuning.sheetExitMs = t.sheetExitMs;
  sheetTuning.sheetInertia = t.sheetInertia;
  sheetTuning.sheetExitFade = t.sheetExitFade;
  root.setProperty("--sheet-snap-ms", `${t.sheetSnapMs}ms`);
  root.setProperty("--sheet-exit-ms", `${t.sheetExitMs}ms`);
  root.setProperty("--panel-solid", `light-dark(${t.lightBg}, ${t.darkBg})`);
  updateMarkerIcons();
}

async function loadUmbrellaData() {
  try {
    const response = await fetch("data/umbrellas.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Failed to load data/umbrellas.json: ${response.status}`);
    }
    const raw = await response.json();
    // Keep the raw, un-merged records so the editor can show real manual
    // override values (e.g. manual time vs. EXIF time) rather than the
    // display-merged ones.
    state.rawById = new Map(
      Array.isArray(raw) ? raw.filter((item) => item?.id).map((item) => [item.id, item]) : [],
    );
    return normalizeUmbrellaData(raw);
  } catch (error) {
    console.error(error);
    showMapMessage("Archive data could not be loaded.");
    return [];
  }
}

function normalizeUmbrellaData(items) {
  return items
    .map((item) => {
      const umbrellaType = item.umbrellaType || "";
      const umbrellaColor = item.umbrellaColor || "";
      const categoryType = formatCategoryType(item);
      const rawLocationLevels = Array.isArray(item.locationLevels)
        ? item.locationLevels.map((level) => String(level || "").trim()).filter(Boolean).slice(0, 3)
        : [];
      const locationLevels = normalizeLocationLevels(item.locationLevels);
      const locationText = item.locationText || formatLocationLevels(locationLevels);
      const umbrellaCount = item.umbrellaCount || "";
      const umbrellaUnits = Array.isArray(item.umbrellaUnits) ? item.umbrellaUnits : [];
      // Count=unknown: we can't describe individual umbrellas. The object/state
      // ROWS are hidden entirely on the detail page (用户要求：数量 unknown 时详情页
      // 不显示 object/state) by leaving their line arrays empty; the *Text values
      // stay "unknown" so search still matches. Otherwise build from units.
      const objectText = umbrellaCount === "unknown" ? "unknown" : buildObjectText(umbrellaCount, umbrellaUnits);
      const objectLines = umbrellaCount === "unknown" ? [] : buildObjectGroups(umbrellaCount, umbrellaUnits);
      const statusText = umbrellaCount === "unknown" ? "unknown" : statusTextFromUnits(umbrellaUnits);
      const statusLines = umbrellaCount === "unknown" ? [] : statusLinesFromUnits(umbrellaUnits);
      const coordinates = item.locationCoordinates || item.photoCoordinates;
      const time = item.time || item.photoTime || "";
      const prefecture = locationLevels[0] || "Unknown";
      const adminArea = locationLevels.slice(1).join(", ") || locationText || "Unknown";
      return {
        ...item,
        title: item.title || "",
        markerGroupId: typeof item.markerGroupId === "string" ? item.markerGroupId : "",
        markerGroupName: typeof item.markerGroupName === "string" ? item.markerGroupName : "",
        displayName: item.id,
        thumb: item.thumb || item.image,
        location: locationText,
        locationText,
        locationLevels,
        rawLocationLevels,
        coordinates,
        time,
        photoTime: item.photoTime || "",
        locationCoordinates: item.locationCoordinates || null,
        photoCoordinates: item.photoCoordinates || null,
        umbrellaType,
        umbrellaColor,
        umbrellaCount,
        umbrellaUnits,
        statusText,
        statusLines,
        objectText,
        objectLines,
        story: item.story || "",
        blocks: Array.isArray(item.blocks) ? item.blocks : [],
        editFlag: item.editFlag || "",
        media: normalizeMedia(item),
        type: categoryType || "uncategorized",
        prefecture,
        adminArea,
        material: objectText,
      };
    })
    .filter((item) => item.id && item.image);
}

function normalizeMedia(item) {
  const baseMedia = Array.isArray(item.media) && item.media.length
    ? item.media
    : [
        {
          id: item.id,
          file: item.image?.split("/").pop() || "",
          src: item.image,
          thumb: item.thumb || item.image,
          original: item.imageOriginal || item.image,
          role: "primary",
          title: "",
          photoTime: item.photoTime || "",
          story: item.story || "",
        },
      ];

  const normalized = baseMedia.map((entry, index) => ({
    id: entry.id || `${item.id}-${index + 1}`,
    file: entry.file || (entry.src || item.image || "").split("/").pop() || "",
    src: entry.src || item.image,
    thumb: entry.thumb || entry.src || item.thumb || item.image,
    // 原图（放大后渐进式加载替换 src）。缺失则退回 src（视频/无生成物时）。
    original: entry.original || item.imageOriginal || entry.src || item.image,
    role: entry.role || (index === 0 ? "primary" : "detail"),
    title: entry.title || "",
    photoTime: entry.photoTime || "",
    story: entry.story || "",
    // 用户 #8: carry the non-destructive crop through so the public detail page,
    // the cover and the lightbox can all show the cropped region (was dropped here,
    // which is why crop only ever showed in the editor's live preview).
    crop: entry.crop || null,
    // 每张图的天气 + 是否显示（否则前端拿不到，主图横轴/补充图单图例都出不来）。
    weather: entry.weather || null,
    showWeather:
      typeof entry.showWeather === "boolean"
        ? entry.showWeather
        : (entry.role || (index === 0 ? "primary" : "detail")) === "primary",
    ...(typeof entry.showFileName === "boolean" ? { showFileName: entry.showFileName } : {}),
    ...(typeof entry.showTime === "boolean" ? { showTime: entry.showTime } : {}),
    ...(typeof entry.showBorder === "boolean" ? { showBorder: entry.showBorder } : {}),
  }));

  if (!normalized.some((entry) => entry.role === "primary") && normalized[0]) {
    normalized[0].role = "primary";
  }

  return normalized;
}

function initWelcomeTitleLayout() {
  // Render every line as individual letter spans so both lines can be
  // justified to the same width (left and right edges line up).
  els.titleLines.forEach((line) => {
    const text = line.dataset.text ?? "";
    line.innerHTML = text
      .split("")
      .map((character) => `<span>${character}</span>`)
      .join("");
  });
}

const mobileSheetQuery = window.matchMedia("(max-width: 820px)");
let topbarCompactLevel = 0;
let topbarLastHasNearest = false;
let topbarLastLang = "";

function syncTopbarCollapse() {
  if (!els.topbar) return;
  const avail = Math.max(0, els.topbar.clientWidth - 32);
  const inMap = document.body.classList.contains("view-map");
  const inFocus = document.body.classList.contains("is-focus-mode");
  const navLabel = document.querySelector("#nav-toggle-label");
  if (navLabel) {
    navLabel.textContent = state.lang === "ja" ? "メニュー" : "Menu";
  }

  // 单一 6 档状态机（0 全展开 → 1 折导航 → 2 缩搜索 → 3 缩菜单 → 4 缩卫星 → 5 缩筛选）
  // 全程使用静态阈值 + 10px 滞回缓冲，绝不读取动画中的按钮宽度，彻底杜绝抖动与跳级。
  if (inMap && !inFocus) {
    const isEn = state.lang === "en";
    const nearestBtn = document.querySelector("#nearest-marker");
    const hasNearest = Boolean(nearestBtn && !nearestBtn.hidden);
    const baseLeft = isEn ? 305 : 285;
    const extraNearest = hasNearest ? (isEn ? 88 : 84) : 0;
    const t1 = baseLeft + extraNearest + 465; // 折右侧完整导航 → メニュー
    const t2 = baseLeft + extraNearest + 128; // 保证左右分组清晰呼吸间距（≥44px），不足即先缩搜索文字
    const t3 = t2 - 36;                       // 缩菜单文字
    const t4 = t3 - 42;                       // 缩卫星文字
    const t5 = t4 - 36;                       // 缩筛选文字
    const thresholds = [t1, t2, t3, t4, t5];
    const thresholdChanged = hasNearest !== topbarLastHasNearest || state.lang !== topbarLastLang;
    topbarLastHasNearest = hasNearest;
    topbarLastLang = state.lang;
    const hyst = thresholdChanged ? 0 : 10;

    let level = topbarCompactLevel;
    while (level < 5 && avail < thresholds[level]) level += 1;
    while (level > 0 && avail > thresholds[level - 1] + hyst) level -= 1;
    topbarCompactLevel = level;

    const shouldCollapse = level >= 1;
    els.topbar.classList.toggle("is-nav-collapsed", shouldCollapse);
    els.topbar.classList.toggle("is-compact-search", level >= 2);
    els.topbar.classList.toggle("is-compact-menu", level >= 3);
    els.topbar.classList.toggle("is-compact-layer", level >= 4);
    els.topbar.classList.toggle("is-compact-filter", level >= 5);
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
  els.topbar.classList.remove("is-nav-collapsed", "is-compact-menu", "is-compact-search", "is-compact-layer", "is-compact-filter");
  els.topbar.classList.toggle("is-back-compact", inMap && inFocus && avail < 440);
  els.topbar.dataset.langMode = avail >= 470 ? "full" : avail >= 390 ? "single" : "icon";
}

let navPopoverCloseTimer = 0;

function syncNavPopoverMount(open) {
  const nav = document.querySelector("#view-tabs");
  if (!nav || !els.topbar) return;
  open = open && document.body.classList.contains("view-map")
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

function bindNavigationEvents() {
  document.querySelector("#topbar-back-to-map")?.addEventListener("click", () => {
    closeFocusMode({ resetZoom: true });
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

  window.addEventListener("resize", () => {
    syncTopbarCollapse();
    if (els.topbar?.classList.contains("is-nav-open")) {
      syncNavPopoverMount(true);
    }
    if (state.markerFilterOpen) positionMarkerFilter();
    if (mapSearchState.open) positionMapSearchPopover();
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

      // Switching views from an open detail page closes it first (#4).
      if (els.mapView?.classList.contains("is-focus-mode")) {
        closeFocusMode({ resetZoom: false });
      }

      const changedView = !tab.classList.contains("is-active");
      const prevView = changedView ? Array.from(els.views).find((s) => s.classList.contains("is-active")) : null;
      applyExpandedMarkerGroupAction({ type: "view-change" });
      if (window.__fuViewLeaveTimer) {
        clearTimeout(window.__fuViewLeaveTimer);
        window.__fuViewLeaveTimer = 0;
      }
      els.views.forEach((section) => section.classList.remove("is-leaving"));
      els.tabs.forEach((item) => item.classList.toggle("is-active", item === tab));
      els.views.forEach((section) => section.classList.toggle("is-active", section.id === `${view}-view`));
      if (prevView && (prevView.id === "archive-view" || prevView.id === "about-view")) {
        prevView.classList.add("is-leaving");
        window.__fuViewLeaveTimer = setTimeout(() => {
          prevView.classList.remove("is-leaving");
          window.__fuViewLeaveTimer = 0;
        }, 200);
      }
      document.body.classList.toggle("view-map", view === "map");
      syncTopbarCollapse();
      if (changedView) window.scrollTo({ top: 0, behavior: "instant" });

      if (view === "map" && state.googleReady) {
        setTimeout(() => google.maps.event.trigger(state.map, "resize"), 80);
      }
    });
  });

  // Archive page heading toggle: switch between own (Fieldwork) and contributed
  // overviews in place — same page, same look (item 2).
  els.archiveScopeTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      state.archiveScope = tab.dataset.archiveScope === "contributed" ? "contributed" : "own";
      syncArchiveScope();
      render();
    });
  });

  // v155: 语言按钮点一下就在 ja↔en 之间循环切换（只有两种语言，等于 toggle）。
  els.languageToggle?.addEventListener("click", () => {
    state.lang = state.lang === "ja" ? "en" : "ja";
    try {
      localStorage.setItem(LANG_STORAGE_KEY, state.lang);
    } catch {
      /* ignore storage errors */
    }
    applyLanguage();
    syncLanguageMenu();
  });

  initColorTheme();
}

const COLOR_THEME_STORAGE_KEY = "fu-color-theme";

function resolveSystemColorTheme() {
  return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light";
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
    btn.title = resolved === "dark" ? "Switch to light mode" : "Switch to dark mode";
  }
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
  // Default landing view is the map (see #map-view.is-active in markup).
  document.body.classList.add("view-map");
  initWelcomeCrosshair();
  syncPanelToggleLabels();
  syncArchiveControls();
  syncListControls(filteredUmbrellas());
  syncSearchBox();

  bindNavigationEvents();

  // Map marker filter (item 6/15/16): one button expands a panel of 4 colour
  // toggles that show/hide each marker category on the map.
  els.mapFilterToggle?.addEventListener("click", (event) => {
    event.stopPropagation();
    closeNavMenu();
    closeMapSearchPopover();
    state.markerFilterOpen = !state.markerFilterOpen;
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
    if (next) closeOtherWorkbenchTools("map-layers");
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
    if (next) closeOtherWorkbenchTools("blur-adjust");
    state.blurAdjustOpen = next;
    if (!state.blurAdjustOpen) {
      stopBlurPreview();
    }
    syncBlurAdjust();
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
    saveBlurSettings();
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

  els.search?.addEventListener("input", (event) => {
    state.query = event.target.value.trim().toLowerCase();
    render();
  });

  els.chips.forEach((chip) => {
    chip.addEventListener("click", () => {
      const sort = chip.dataset.listSort;
      const togglesOrder = sort === "time";
      // Clicking Time again while active flips asc/desc.
      if (togglesOrder && state.listSort === sort) {
        state.listOrder = state.listOrder === "desc" ? "asc" : "desc";
      } else {
        state.listSort = sort;
        state.listSubfilter = "all";
      }
      els.chips.forEach((item) => item.classList.toggle("is-active", item.dataset.listSort === state.listSort));
      syncListControls(filteredUmbrellas());
      render();
    });
  });

  els.resetMap?.addEventListener("click", () => {
    closeMobileMapMenus();
    state.listSort = "time";
    state.listSubfilter = "all";
    state.listOrder = "desc";
    state.query = "";
    state.selectedId = null;
    state.focusMarkerId = null;
    state.focusPositionedId = null;
    closeFocusMode();

    if (els.search) {
      els.search.value = "";
    }

    els.chips.forEach((chip) => chip.classList.toggle("is-active", chip.dataset.listSort === "time"));
    syncListControls(filteredUmbrellas());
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
  setupMobileListPanelPullToCollapse();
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

  els.searchToggle?.addEventListener("click", () => {
    state.searchOpen = !state.searchOpen;
    syncSearchBox();
  });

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

  // 任务3：触摸设备上整个欢迎屏都可轻触进入（桌面靠准星暗示点标题，触摸没有）。
  // 标题按钮自己也会触发，enterSite 幂等，重复调用无副作用。
  els.welcome?.addEventListener("click", () => {
    if (isTouchDevice() && !document.body.classList.contains("is-entered")) {
      enterSite();
    }
  });

  els.listSecondary?.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-list-subfilter]");
    if (!button) {
      return;
    }

    state.listSubfilter = button.dataset.listSubfilter;
    render();
  });

  els.archiveModeControls.forEach((button) => {
    button.addEventListener("click", () => {
      const mode = button.dataset.archiveMode;
      if (mode === "statsMerged") {
        if (state.archiveMode !== "statsFw" && state.archiveMode !== "statsContrib") {
          state.archiveMode = "statsFw";
        }
      } else if (mode === "time" && state.archiveMode === "time") {
        // 再点当前的 Time 标签 → 翻转升/降序。
        state.archiveOrder = state.archiveOrder === "desc" ? "asc" : "desc";
      } else {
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

  if (els.archiveTabRow && typeof ResizeObserver === "function") {
    const archiveTabObserver = new ResizeObserver(() => {
      updateArchiveStatsCompact();
    });
    archiveTabObserver.observe(els.archiveTabRow);
  }
  document.fonts?.ready?.then(() => {
    updateArchiveStatsCompact();
  });

  els.archiveSecondary?.addEventListener("click", (event) => {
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
    if (state.editMode && IS_LOCAL && typeof editor !== "undefined" && editor.root) {
      const card = event.target.closest?.(".photo-card");
      if (card?.dataset.id) {
        openEditor(card.dataset.id);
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

const ESCAPE_ACTION_HANDLERS = {
  "close-image": () => closeExpandedImage(true),
  "close-nav-menu": () => closeNavMenu(),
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
      if (editor.dirty) {
        saveEditor();
      } else {
        showEditorToast("当前没有未保存的修改");
      }
      return;
    }
    if (event.key !== "Escape") {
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
    const action = editorEscapeAction({
      imageExpanded: state.imageExpanded,
      navMenuOpen: Boolean(els.topbar?.classList.contains("is-nav-open")),
      inboxOpen: Boolean(inboxState.modal && !inboxState.modal.hidden),
      hiddenOpen: Boolean(hiddenState.modal && !hiddenState.modal.hidden),
      createOpen: Boolean(editor.createDialog && !editor.createDialog.hidden),
      markerEditorOpen: Boolean(markerEditor.overlay && !markerEditor.overlay.hidden),
      themeEditorOpen: Boolean(themeEditor.overlay && !themeEditor.overlay.hidden),
      textsEditorOpen: Boolean(textsEditor.overlay && !textsEditor.overlay.hidden),
      blurAdjustOpen: state.blurAdjustOpen,
      mapLayersOpen: state.mapLayersOpen,
      groupPickerOpen: Boolean(editor.groupPicker && !editor.groupPicker.hidden),
      workbenchOpen: state.workbenchOpen,
      recordEditorOpen: Boolean(state.editingId || editor.groupEditorId),
      editMode: IS_LOCAL && state.editMode,
      focusMode: els.mapView.classList.contains("is-focus-mode"),
    });
    ESCAPE_ACTION_HANDLERS[action]?.();

    // ESC also closes the expanded map sidebar list (item 17).
    if (action === "none" && els.mapView && !els.mapView.classList.contains("is-list-collapsed")) {
      collapseListPanel();
    }
  });
}

function syncPanelToggleLabels() {
  updatePanelButton(
    els.toggleList,
    els.mapView.classList.contains("is-list-collapsed"),
    "\u30ea\u30b9\u30c8\u3092\u9589\u3058\u308b",
    "\u30ea\u30b9\u30c8\u3092\u958b\u304f",
  );
}

// Show the own (Fieldwork) toolbar + grid for scope "own", or the contributed
// overview table for scope "contributed". Same Archive page, toggled by heading.
function syncArchiveScope() {
  const contributed = state.archiveScope === "contributed";
  els.archiveScopeTabs.forEach((tab) => {
    tab.classList.toggle("is-active", (tab.dataset.archiveScope === "contributed") === contributed);
  });
  if (els.archiveOwnToolbar) {
    els.archiveOwnToolbar.hidden = contributed;
  }
  if (els.archiveContent) {
    els.archiveContent.hidden = contributed;
  }
  if (els.contributedContent) {
    els.contributedContent.hidden = !contributed;
  }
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
  if (editor.mapLayersDrawer) {
    editor.mapLayersDrawer.hidden = !state.mapLayersOpen;
  }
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

// ---- 模糊度 adjuster (v122 用户 T1) ------------------------------------------
// Live sliders (edit mode) for the focus-blur of both marker kinds. Each slider
// writes a CSS variable on :root; the .focus-blur overlay reads them, so the change
// is instant. Values persist in localStorage. A 预览 button flips the overlay on
// (without opening a detail page) so the user can watch while dragging.
const BLUR_SETTINGS_KEY = "fu-blur-settings";
const BLUR_PARAMS = [
  // def 值 = 用户 2026-07-03 本机调好后固化上线的默认（原型期本地调、读出来写进代码）。
  { key: "blurN", cssVar: "--fb-blur-n", group: "normal", label: "模糊强度", min: 0, max: 24, step: 0.5, unit: "px", def: 6 },
  { key: "radiusN", cssVar: "--fb-radius-n", group: "normal", label: "清晰圈半径", min: 40, max: 420, step: 2, unit: "px", def: 136 },
  { key: "featherN", cssVar: "--fb-feather-n", group: "normal", label: "边缘羽化", min: 0, max: 180, step: 2, unit: "px", def: 36 },
  { key: "vignetteN", cssVar: "--fb-vignette-n", group: "normal", label: "黑色暗角", min: 0, max: 3, step: 0.02, unit: "", def: 0.3 },
  { key: "blurSatN", cssVar: "--fb-sat-n", group: "normal", label: "模糊区饱和", min: 0, max: 2, step: 0.05, unit: "", def: 0.78 },
  { key: "grainN", cssVar: "--fb-grain-n", group: "normal", label: "颗粒强度", min: 0, max: 0.6, step: 0.01, unit: "", def: 0.08 },
  { key: "grainSizeN", cssVar: "--fb-grain-size-n", group: "normal", label: "颗粒大小", min: 60, max: 400, step: 10, unit: "px", def: 140 },
  { key: "grainContrastN", cssVar: "--fb-grain-contrast-n", group: "normal", label: "颗粒密度", min: 0.5, max: 3, step: 0.1, unit: "", def: 1.2 },
  { key: "blurA", cssVar: "--fb-blur-a", group: "approx", label: "模糊强度", min: 0, max: 24, step: 0.5, unit: "px", def: 6 },
  { key: "radiusA", cssVar: "--fb-radius-a", group: "approx", label: "白雾圈半径", min: 40, max: 420, step: 2, unit: "px", def: 126 },
  { key: "featherA", cssVar: "--fb-feather-a", group: "approx", label: "边缘羽化", min: 0, max: 220, step: 2, unit: "px", def: 138 },
  { key: "veilA", cssVar: "--fb-veil-a", group: "approx", label: "中心白雾浓度", min: 0, max: 1, step: 0.02, unit: "", def: 0.3 },
  { key: "vignetteA", cssVar: "--fb-vignette-a", group: "approx", label: "白色暗角", min: 0, max: 3, step: 0.02, unit: "", def: 0.35 },
  { key: "blurSatA", cssVar: "--fb-sat-a", group: "approx", label: "模糊区饱和", min: 0, max: 2, step: 0.05, unit: "", def: 0.85 },
  { key: "grainA", cssVar: "--fb-grain-a", group: "approx", label: "颗粒强度", min: 0, max: 0.6, step: 0.01, unit: "", def: 0.08 },
  { key: "grainSizeA", cssVar: "--fb-grain-size-a", group: "approx", label: "颗粒大小", min: 60, max: 400, step: 10, unit: "px", def: 140 },
  { key: "grainContrastA", cssVar: "--fb-grain-contrast-a", group: "approx", label: "颗粒密度", min: 0.5, max: 3, step: 0.1, unit: "", def: 1.2 },
  { key: "labelDistanceA", cssVar: "--fb-label-distance-a", group: "label", label: "文字距离中心", min: -600, max: 600, step: 5, unit: "px", def: 260 },
  { key: "labelRotateA", cssVar: "--fb-label-rotate-a", group: "label", label: "文字旋转角度", min: -180, max: 180, step: 1, unit: "deg", def: -135 },
];
const BLUR_PARAM_BY_KEY = Object.fromEntries(BLUR_PARAMS.map((p) => [p.key, p]));

function defaultBlurSettings() {
  const out = {};
  BLUR_PARAMS.forEach((p) => {
    // data/site-settings.json 里的值优先（本机调完写回的线上默认）；没有才用代码 def。
    const fromFile = SITE_SETTINGS?.blur?.[p.key];
    out[p.key] = Number.isFinite(Number(fromFile)) ? Number(fromFile) : p.def;
  });
  return out;
}

function loadBlurSettings() {
  // 以 data/site-settings.json 为唯一真源，不再读取旧 localStorage 覆盖，确保跨浏览器完全同步。
  return defaultBlurSettings();
}

function saveBlurSettings() {
  // 拖动滑块时只实时预览（内存），不写 localStorage 也不写硬盘；点击「保存」按钮才写入 data/site-settings.json。
}

// 把当前「模糊参数 + 三张地图文字筛选」防抖写回 data/site-settings.json（真源），这样
// 本机在面板上调完就自动进文件、push 即上线。只在本机 + 后端可用时生效；线上没有 /api，
// 会自动跳过（面板本来就只在本机出现）。防抖 600ms，避免拖滑块时每一帧都写盘。
let siteSettingsSaveTimer = null;
function persistSiteSettings() {
  if (!IS_LOCAL) {
    return;
  }
  showEditorToast(autoSaveStatusMessage("saving"));
  clearTimeout(siteSettingsSaveTimer);
  siteSettingsSaveTimer = setTimeout(() => {
    const payload = {
      blur: state.blurSettings || defaultBlurSettings(),
      mapLayers: state.mapCategoryState || undefined,
      autoMarkerClusterMaxZoom: autoMarkerClusterMaxZoom(),
      markerGroups: SITE_SETTINGS?.markerGroups || {},
    };
    apiPost("/api/save-site-settings", payload).then(() => {
      if (SITE_SETTINGS) {
        SITE_SETTINGS.blur = { ...payload.blur };
      }
      showEditorToast(autoSaveStatusMessage("saved"));
    }).catch((error) => {
      console.error("save-site-settings failed", error);
      showEditorToast(autoSaveStatusMessage("error", error.message), true);
    });
  }, 600);
}

function formatBlurValue(key, value) {
  const p = BLUR_PARAM_BY_KEY[key];
  return p && p.unit ? `${value}${p.unit}` : String(value);
}

// Push the current settings onto :root as CSS variables (so .focus-blur updates).
function applyBlurSettings() {
  if (!state.blurSettings) {
    state.blurSettings = loadBlurSettings();
  }
  BLUR_PARAMS.forEach((p) => {
    const v = state.blurSettings[p.key];
    document.documentElement.style.setProperty(p.cssVar, p.unit ? `${v}${p.unit}` : String(v));
  });
  updateFocusApproxLabelGeometry();
}

function resetBlurSettings() {
  state.blurSettings = defaultBlurSettings();
  applyBlurSettings();
  saveBlurSettings();
  renderBlurAdjust();
}

function focusApproxLabelTextForPreview() {
  return state.lang === "ja" ? "模糊標点" : "blur marker";
}

function renderFocusApproxLabel(text, { pending = false, preview = false } = {}) {
  if (!els.focusApproxLabel) {
    return;
  }
  const label = String(text || "").trim();
  state.focusApproxLabelText = label;
  if (!label) {
    els.focusApproxLabel.hidden = true;
    els.focusApproxLabel.replaceChildren();
    return;
  }
  els.focusApproxLabel.hidden = false;
  els.focusApproxLabel.classList.toggle("is-pending", Boolean(pending));
  els.focusApproxLabel.classList.toggle("is-preview", Boolean(preview));
  els.focusApproxLabel.innerHTML = `
    <svg class="focus-approx-label-svg" viewBox="-640 -640 1280 1280" aria-hidden="true" focusable="false">
      <defs><path id="focus-approx-label-path" /></defs>
      <text class="focus-approx-label-ring">
        <textPath href="#focus-approx-label-path" startOffset="50%">${escapeHtml(label)}</textPath>
      </text>
    </svg>
    <span class="focus-approx-label-line">${escapeHtml(label)}</span>`;
  updateFocusApproxLabelGeometry();
}

function updateFocusApproxLabelGeometry() {
  if (!els.focusApproxLabel || els.focusApproxLabel.hidden) {
    return;
  }
  const groupSettings = state.markerGroupFocusId ? siteMarkerGroupSettingsFor(state.markerGroupFocusId) : null;
  const settings = groupSettings || state.blurSettings || defaultBlurSettings();
  const distance = Number(groupSettings ? settings.labelDistance : settings.labelDistanceA);
  const rotation = Number(groupSettings ? settings.labelRotate : settings.labelRotateA);
  const radius = Math.max(1, Math.abs(Number.isFinite(distance) ? distance : 245));
  const extraRotation = distance < 0 ? 180 : 0;
  const path = els.focusApproxLabel.querySelector("#focus-approx-label-path");
  if (path) {
    path.setAttribute("d", `M ${radius} 0 A ${radius} ${radius} 0 1 0 ${-radius} 0 A ${radius} ${radius} 0 1 0 ${radius} 0`);
  }
  els.focusApproxLabel.style.setProperty("--label-rotate", `${(Number.isFinite(rotation) ? rotation : 0) + extraRotation}deg`);
}

function panMapToNearestMarkerForBlurPreview(kind) {
  if (!state.map || !state.googleReady) return;
  const center = state.map.getCenter();
  if (!center) return;
  const cLat = center.lat();
  const cLng = center.lng();
  const validItems = filteredUmbrellas().filter(hasCoordinates);
  if (!validItems.length) return;
  const preferred = kind === "approx"
    ? validItems.filter((item) => Boolean(item.approxLocation) || item.category === "submission-approx")
    : validItems.filter((item) => !item.approxLocation && item.category !== "submission-approx");
  const pool = preferred.length ? preferred : validItems;
  let nearest = pool[0];
  let bestDist = Infinity;
  for (const item of pool) {
    const dLat = item.coordinates.lat - cLat;
    const dLng = item.coordinates.lng - cLng;
    const dist = dLat * dLat + dLng * dLng;
    if (dist < bestDist) {
      bestDist = dist;
      nearest = item;
    }
  }
  const curZoom = state.map.getZoom() || DEFAULT_MAP_ZOOM;
  if (curZoom < 16) {
    state.map.setZoom(16);
  }
  state.map.panTo(nearest.coordinates);
  state.map.panBy(-Math.round(window.innerWidth * 0.08), Math.round(window.innerHeight * 0.04));
}

// Show the blur overlay (a chosen kind) WITHOUT opening a detail page, centred a bit
// right of the toolbar so both the sliders and the clear/white circle are visible.
function startBlurPreview(kind) {
  stopMarkerGroupFocus();
  state.blurPreviewKind = kind === "approx" ? "approx" : "normal";
  if (!els.mapView?.classList.contains("is-focus-mode")) {
    panMapToNearestMarkerForBlurPreview(state.blurPreviewKind);
  }
  els.mapView?.classList.add("is-blur-preview");
  els.mapView?.classList.toggle("is-blur-approx", state.blurPreviewKind === "approx");
  if (els.focusBlur) {
    els.focusBlur.style.setProperty("--focus-x", "58vw");
    els.focusBlur.style.setProperty("--focus-y", "46vh");
  }
  if (state.blurPreviewKind === "approx") {
    renderFocusApproxLabel(focusApproxLabelTextForPreview(), { preview: true });
    if (els.focusApproxLabel) {
      els.focusApproxLabel.style.left = "58vw";
      els.focusApproxLabel.style.top = "46vh";
    }
  } else if (!els.mapView?.classList.contains("is-focus-mode")) {
    renderFocusApproxLabel("");
  }
  renderBlurAdjust();
}

function stopBlurPreview() {
  if (!state.blurPreviewKind) {
    return;
  }
  state.blurPreviewKind = null;
  // Only drop the preview classes if a real focus isn't running.
  if (!els.mapView?.classList.contains("is-focus-mode")) {
    els.mapView?.classList.remove("is-blur-approx");
    renderFocusApproxLabel("");
  }
  els.mapView?.classList.remove("is-blur-preview");
  renderBlurAdjust();
}

function syncBlurAdjust() {
  if (!state.blurSettings) {
    state.blurSettings = loadBlurSettings();
  }
  // 编辑用模糊度按钮：只在本机出现，上线后隐藏（用户 #3）。
  const show = IS_LOCAL;
  const wrap = document.querySelector("#blur-adjust");
  if (wrap) {
    wrap.hidden = !show;
  }
  if (!show) {
    state.blurAdjustOpen = false;
    stopBlurPreview();
  }
  if (els.blurAdjustToggle) {
    els.blurAdjustToggle.setAttribute("aria-expanded", String(state.blurAdjustOpen));
    els.blurAdjustToggle.classList.toggle("is-active", state.blurAdjustOpen);
    els.blurAdjustToggle.setAttribute("aria-label", "聚焦模糊度实时调整");
    els.blurAdjustToggle.setAttribute("title", "聚焦模糊度实时调整");
  }
  if (els.blurAdjustPanel) {
    els.blurAdjustPanel.hidden = !state.blurAdjustOpen;
  }
  if (editor.blurAdjustDrawer) {
    editor.blurAdjustDrawer.hidden = !state.blurAdjustOpen;
  }
  if (state.blurAdjustOpen) {
    if (!els.mapView?.classList.contains("is-focus-mode") && !state.blurPreviewKind) {
      startBlurPreview("approx");
      return;
    }
    renderBlurAdjust();
  }
}

function renderBlurAdjust() {
  if (!els.blurAdjustPanel || !state.blurAdjustOpen) {
    return;
  }
  const rows = (group) =>
    BLUR_PARAMS.filter((p) => p.group === group)
      .map((p) => {
        const v = state.blurSettings[p.key];
        return `<label class="blur-adjust-row">
            <span class="blur-adjust-name">${p.label}</span>
            <input type="range" class="blur-adjust-slider" data-blur-key="${p.key}" min="${p.min}" max="${p.max}" step="${p.step}" value="${v}" />
            <input type="number" class="blur-adjust-num" data-blur-num="${p.key}" min="${p.min}" max="${p.max}" step="${p.step}" value="${v}" aria-label="${p.label}" />
          </label>`;
      })
      .join("");
  const previewing = state.blurPreviewKind;
  const inFocus = els.mapView?.classList.contains("is-focus-mode");
  const previewButton = (kind) =>
    inFocus
      ? ""
      : `<button type="button" class="blur-adjust-preview${previewing === kind ? " is-on" : ""}" data-blur-preview="${kind}">查看</button>`;
  els.blurAdjustPanel.innerHTML = `
    <div class="blur-adjust-group">
      <div class="blur-adjust-grouphead">
        <span>普通标点</span>
        ${previewButton("normal")}
      </div>
      ${rows("normal")}
    </div>
    <div class="blur-adjust-group">
      <div class="blur-adjust-grouphead">
        <span>模糊标点</span>
        ${previewButton("approx")}
      </div>
      ${rows("approx")}
    </div>
    <div class="blur-adjust-group">
      <div class="blur-adjust-grouphead"><span>圆形环绕文字</span></div>
      ${rows("label")}
    </div>`;
}

// ---- Resizable editor panels (v122 用户 T4) ---------------------------------
// Three drag handles let the user resize the left column (preview + history) width,
// the split between preview (top) and history (bottom), and the editor drawer width
// — like desktop windows. Sizes persist in localStorage and are restored on load.
const PANEL_SIZE_KEY = "fu-panel-sizes";

function loadPanelSizes() {
  try {
    const s = JSON.parse(localStorage.getItem(PANEL_SIZE_KEY) || "{}");
    return s && typeof s === "object" ? s : {};
  } catch {
    return {};
  }
}

function applyPanelSizes() {
  const s = loadPanelSizes();
  const root = document.documentElement.style;
  if (Number.isFinite(Number(s.previewW))) {
    root.setProperty("--preview-w", `${s.previewW}px`);
  }
  if (Number.isFinite(Number(s.previewSplit))) {
    root.setProperty("--preview-split", `${s.previewSplit}px`);
  }
  if (Number.isFinite(Number(s.editorW))) {
    root.setProperty("--editor-w", `${s.editorW}px`);
  }
}

function savePanelSize(key, value) {
  const s = loadPanelSizes();
  s[key] = value;
  try {
    localStorage.setItem(PANEL_SIZE_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

function setupPanelResizers() {
  applyPanelSizes();
  const make = (cls) => {
    const el = document.createElement("div");
    el.className = `panel-resizer ${cls}`;
    document.body.appendChild(el);
    return el;
  };
  const colHandle = make("resizer-col"); // left-column width
  const splitHandle = make("resizer-split"); // preview/history split
  const editorHandle = make("resizer-editor"); // editor drawer width
  const root = document.documentElement.style;

  const drag = (handle, onMove) => {
    handle.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      try {
        handle.setPointerCapture(event.pointerId);
      } catch {
        /* setPointerCapture can throw for synthetic pointers; drag still works */
      }
      handle.classList.add("is-dragging");
      const move = (e) => onMove(e);
      const up = (e) => {
        handle.releasePointerCapture?.(e.pointerId);
        handle.classList.remove("is-dragging");
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", up);
        handle.removeEventListener("pointercancel", up);
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
      handle.addEventListener("pointercancel", up);
    });
  };

  drag(colHandle, (e) => {
    const w = Math.max(220, Math.min(640, e.clientX));
    root.setProperty("--preview-w", `${w}px`);
    savePanelSize("previewW", w);
  });
  drag(splitHandle, (e) => {
    const h = Math.max(120, Math.min(window.innerHeight - 140, e.clientY));
    root.setProperty("--preview-split", `${h}px`);
    savePanelSize("previewSplit", h);
  });
  drag(editorHandle, (e) => {
    const w = Math.max(360, Math.min(window.innerWidth * 0.75, window.innerWidth - e.clientX));
    root.setProperty("--editor-w", `${w}px`);
    savePanelSize("editorW", w);
  });
}

function updateArchiveStatsCompact() {
  const row = els.archiveTabRow;
  if (!row || row.clientWidth === 0) {
    return;
  }

  const splitButtons = row.querySelectorAll(".archive-stats-split");
  const mergedButton = row.querySelector(".archive-stats-merged");
  if (!splitButtons.length || !mergedButton) {
    return;
  }

  // 同步在同一帧内临时测量“展开为 5 个按钮”时的真实内容宽度，避免肉眼闪烁。
  // 用最后一个子组的右边缘减容器左边缘得到实际占用宽度（不能用 scrollWidth + 缓冲，
  // 因为未溢出时 scrollWidth 恒等于 clientWidth），留 8px 缓冲防临界抖动。
  row.classList.add("is-measuring-expanded");
  splitButtons.forEach((btn) => {
    btn.hidden = false;
  });
  mergedButton.hidden = true;
  const rowRect = row.getBoundingClientRect();
  const lastGroup = row.lastElementChild;
  const neededWidth = lastGroup ? lastGroup.getBoundingClientRect().right - rowRect.left : 0;
  const needsCompact = neededWidth + 8 > row.clientWidth;
  row.classList.remove("is-measuring-expanded");

  const changed = state.archiveStatsCompact !== needsCompact;
  state.archiveStatsCompact = needsCompact;
  row.dataset.statsMeasured = "1";
  row.classList.toggle("is-stats-compact", needsCompact);
  splitButtons.forEach((btn) => {
    btn.hidden = needsCompact;
  });
  mergedButton.hidden = !needsCompact;

  if (changed) {
    syncArchiveControls();
    if (state.archiveMode === "statsFw" || state.archiveMode === "statsContrib") {
      renderArchive();
    }
  }
}

function syncArchiveControls() {
  const isStatsMode = state.archiveMode === "statsFw" || state.archiveMode === "statsContrib";
  els.archiveModeControls.forEach((button) => {
    const m = button.dataset.archiveMode;
    const active = m === "statsMerged" ? isStatsMode : m === state.archiveMode;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });

  // Time 标签在选中时显示 ↓（新→旧）/ ↑（旧→新）。
  els.archiveModeControls.forEach((button) => {
    const m = button.dataset.archiveMode;
    if (m !== "time") {
      return;
    }
    const arrow = button.querySelector(".sort-arrow");
    if (!arrow) {
      return;
    }
    if (state.archiveMode !== m) {
      arrow.textContent = "";
    } else {
      arrow.textContent = state.archiveOrder === "asc" ? " ↑" : " ↓";
    }
  });
}

function syncListControls(items) {
  els.chips.forEach((button) => {
    const label = button.querySelector("[data-i18n]");
    if (label) {
      if (button.dataset.listSort === "time") {
        label.textContent = I18N.sortTime[state.lang];
      } else if (button.dataset.listSort === "type") {
        label.textContent = I18N.sortType[state.lang];
      } else if (button.dataset.listSort === "place") {
        label.textContent = I18N.sortPlace[state.lang];
      }
    }
    button.classList.toggle("is-active", button.dataset.listSort === state.listSort);
  });

  // Time shows ↓ (newest first) / ↑ (oldest first) when active.
  els.chips.forEach((chip) => {
    const arrow = chip.querySelector(".sort-arrow");
    if (arrow) {
      const canOrder = chip.dataset.listSort === "time";
      arrow.textContent = canOrder && state.listSort === chip.dataset.listSort ? (state.listOrder === "asc" ? " ↑" : " ↓") : "";
    }
  });

  if (!els.listSecondary) {
    return;
  }

  if (state.listSort !== "type" && state.listSort !== "place") {
    els.listSecondary.hidden = true;
    els.listSecondary.replaceChildren();
    return;
  }

  const field = state.listSort === "type" ? "type" : "prefecture";
  const counts = countByField(items, field);
  const options = [
    { key: "all", label: `all (${items.length})` },
    ...Array.from(counts.entries()).map(([key, count]) => ({ key, label: `${key} (${count})` })),
  ];

  els.listSecondary.hidden = false;
  els.listSecondary.innerHTML = options
    .map(
      (option) => `
        <button class="list-subcontrol ${option.key === state.listSubfilter ? "is-active" : ""}" data-list-subfilter="${option.key}" type="button">
          ${option.label}
        </button>
      `,
    )
    .join("");
}

function syncSearchBox() {
  if (!els.searchBox || !els.searchToggle) {
    return;
  }

  els.searchBox.hidden = !state.searchOpen;
  els.searchToggle.setAttribute("aria-expanded", String(state.searchOpen));
  els.searchToggle.setAttribute("aria-label", state.searchOpen ? "close search" : "open search");
  if (state.searchOpen) {
    els.search?.focus();
  }
}

// v155: 「JA / EN」两段里，把当前语言那段加粗（is-active），另一段变淡。
function syncLanguageMenu() {
  els.languageToggle?.querySelectorAll(".lang-opt").forEach((opt) => {
    const isActive = opt.dataset.lang === state.lang;
    opt.classList.toggle("is-active", isActive);
    opt.setAttribute("aria-current", isActive ? "true" : "false");
  });
}

function initWelcomeCrosshair() {
  if (!els.welcome || !els.crosshairX || !els.crosshairY || window.matchMedia("(pointer: coarse)").matches) {
    return;
  }

  const pointer = {
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
    renderedX: window.innerWidth / 2,
    renderedY: window.innerHeight / 2,
    active: false,
    titleActive: false,
    noise: 0,
    noiseTarget: 0,
  };

  let rafId = 0;
  let stopped = false;

  const scheduleFrame = () => {
    if (!stopped && !rafId) {
      rafId = requestAnimationFrame(renderFrame);
    }
  };

  const renderFrame = () => {
    rafId = 0;
    if (stopped) return;

    pointer.renderedX = lerp(pointer.renderedX, pointer.x, 0.15);
    pointer.renderedY = lerp(pointer.renderedY, pointer.y, 0.15);
    pointer.noise = lerp(pointer.noise, pointer.noiseTarget, 0.14);

    els.crosshairY.style.transform = `translate3d(${pointer.renderedX}px, 0, 0)`;
    els.crosshairX.style.transform = `translate3d(0, ${pointer.renderedY}px, 0)`;
    if (els.crosshairRing) {
      els.crosshairRing.style.transform = `translate3d(${pointer.renderedX}px, ${pointer.renderedY}px, 0) translate(-50%, -50%)`;
    }

    if (els.turbulenceX && els.turbulenceY && (pointer.noise > 0.0001 || pointer.noiseTarget > 0)) {
      const turbulence = Math.max(pointer.noise, 0.000001).toFixed(6);
      els.turbulenceX.setAttribute("baseFrequency", turbulence);
      els.turbulenceY.setAttribute("baseFrequency", turbulence);
      els.turbulenceImage?.setAttribute("baseFrequency", Math.max(pointer.noise / 3, 0.000001).toFixed(6));
    }

    const settled =
      Math.abs(pointer.renderedX - pointer.x) < 0.1 &&
      Math.abs(pointer.renderedY - pointer.y) < 0.1 &&
      pointer.noise <= 0.0001 &&
      pointer.noiseTarget === 0;
    if (!settled) {
      scheduleFrame();
    }
  };

  const move = (event) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;

    if (!pointer.active) {
      pointer.active = true;
      els.welcome.classList.add("is-crosshair-active");
    }

    const titleBounds = getWelcomeTextBounds();
    const isTitleHovered =
      titleBounds &&
      event.clientX >= titleBounds.left &&
      event.clientX <= titleBounds.right &&
      event.clientY >= titleBounds.top &&
      event.clientY <= titleBounds.bottom;

    if (isTitleHovered && !pointer.titleActive) {
      pointer.titleActive = true;
      startNoise();
    } else if (!isTitleHovered && pointer.titleActive) {
      pointer.titleActive = false;
      stopNoise();
    }

    els.welcome.classList.toggle("is-title-hovered", Boolean(isTitleHovered));
    scheduleFrame();
  };

  const startNoise = () => {
    pointer.noiseTarget = 1;
    els.crosshairX.style.filter = "url(#filter-noise-x)";
    els.crosshairY.style.filter = "url(#filter-noise-y)";
    scheduleFrame();
    setTimeout(() => {
      pointer.noiseTarget = 0;
      scheduleFrame();
    }, 120);
    setTimeout(() => {
      els.crosshairX.style.filter = "none";
      els.crosshairY.style.filter = "none";
    }, 520);
  };

  const stopNoise = () => {
    pointer.noiseTarget = 0;
    els.welcome.classList.remove("is-title-hovered");
    scheduleFrame();
  };

  window.addEventListener("mousemove", move);
  state.stopWelcomeCrosshair = () => {
    stopped = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    window.removeEventListener("mousemove", move);
  };
}

function getWelcomeTextBounds() {
  const textParts = Array.from(els.titleText?.querySelectorAll(".welcome-title-line, .welcome-title-line span") ?? []);
  if (textParts.length === 0) {
    return els.titleText?.getBoundingClientRect();
  }

  return textParts.reduce(
    (bounds, part) => {
      const rect = part.getBoundingClientRect();
      return {
        left: Math.min(bounds.left, rect.left),
        right: Math.max(bounds.right, rect.right),
        top: Math.min(bounds.top, rect.top),
        bottom: Math.max(bounds.bottom, rect.bottom),
      };
    },
    { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity },
  );
}

function lerp(a, b, n) {
  return (1 - n) * a + n * b;
}

function enterSite() {
  state.stopWelcomeCrosshair?.();
  document.body.classList.add("is-entered");

  if (state.googleReady) {
    google.maps.event.trigger(state.map, "resize");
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

  const targetCenter = state.map.getCenter();
  const endZoom = Number.isFinite(state.entryTargetZoom) ? state.entryTargetZoom : DEFAULT_MAP_ZOOM;
  const startTime = performance.now();
  // The map already sits at ENTRY_START_ZOOM from init, so we animate straight
  // up to the resolved target zoom without snapping (no flash of the default view).
  const step = (now) => {
    const t = Math.min((now - startTime) / ENTRY_ZOOM_ANIMATION_MS, 1);
    const eased = easeInOutCubic(t);
    setMapCamera(targetCenter, lerp(ENTRY_START_ZOOM, endZoom, eased));
    if (t < 1) {
      requestAnimationFrame(step);
    } else {
      setMapCamera(targetCenter, endZoom);
      flashEntryNotice();
    }
  };
  requestAnimationFrame(step);
}

// 进场动画结束后弹一次定位提示（日英两行）。只弹一次，弹完清空。
function flashEntryNotice() {
  const notice = ENTRY_NOTICES[state.entryNotice];
  state.entryNotice = null;
  if (notice) {
    flashMapToast(`${notice.ja}\n${notice.en}`);
  }
}

// ---- 左上角毛玻璃气泡搜索框（替代原展开列表） -----------------------------------
const mapSearchState = { popover: null, input: null, list: null, clearBtn: null, open: false };

function ensureMapSearchPopover() {
  if (mapSearchState.popover) return;
  const pop = document.createElement("div");
  pop.id = "map-search-popover";
  pop.className = "map-search-popover";
  pop.hidden = true;
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", "搜索伞记录");
  pop.innerHTML = `
    <div class="map-search-input-wrap">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
      <input type="search" class="map-search-input" name="umbrella-search" autocomplete="off" spellcheck="false" />
      <button type="button" class="map-search-clear" aria-label="清空" title="清空" hidden><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
    </div>
    <div class="map-search-results"></div>`;
  document.body.appendChild(pop);
  attachBubbleShape(pop);
  mapSearchState.popover = pop;
  mapSearchState.input = pop.querySelector(".map-search-input");
  mapSearchState.list = pop.querySelector(".map-search-results");
  mapSearchState.clearBtn = pop.querySelector(".map-search-clear");

  mapSearchState.input.addEventListener("input", () => {
    mapSearchState.clearBtn.hidden = !mapSearchState.input.value;
    renderMapSearchResults();
  });
  mapSearchState.clearBtn.addEventListener("click", () => {
    mapSearchState.input.value = "";
    mapSearchState.clearBtn.hidden = true;
    renderMapSearchResults();
    mapSearchState.input.focus();
  });
  mapSearchState.list.addEventListener("click", (event) => {
    const row = event.target.closest?.("[data-search-id]");
    if (!row) return;
    const id = row.dataset.searchId;
    closeMapSearchPopover();
    const item = state.umbrellas.find((u) => u.id === id);
    if (item && hasCoordinates(item) && state.googleReady && state.map) {
      if (els.mapView?.classList.contains("is-focus-mode")) {
        closeFocusMode();
      }
      animateMarkerToFocus(item, {
        revealFocusUI: false,
        onComplete: () => {
          selectUmbrella(id, { focus: true });
        },
      });
    } else {
      selectUmbrella(id, { focus: true });
    }
  });
  document.addEventListener("click", (event) => {
    if (!mapSearchState.open) return;
    if (pop.contains(event.target) || els.toggleList?.contains(event.target)) return;
    closeMapSearchPopover();
  });
}

function positionMapSearchPopover() {
  if (!mapSearchState.popover || !els.toggleList) return;
  const rect = els.toggleList.getBoundingClientRect();
  const topbarRect = document.querySelector(".topbar")?.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const width = mapSearchState.popover.getBoundingClientRect().width;
  const left = Math.round(Math.max(12, Math.min(window.innerWidth - width - 12, topbarRect?.left ?? rect.left)));
  const top = Math.round((topbarRect ? topbarRect.bottom : rect.bottom) + 4);
  mapSearchState.popover.style.left = `${left}px`;
  mapSearchState.popover.style.top = `${top}px`;
  mapSearchState.popover.style.setProperty("--caret-left", `${centerX - left}px`);
  attachBubbleShape(mapSearchState.popover);
}

function renderMapSearchResults() {
  if (!mapSearchState.list) return;
  const q = (mapSearchState.input?.value || "").trim().toLowerCase();
  const isJa = state.language === "ja";
  if (mapSearchState.input) {
    mapSearchState.input.setAttribute("aria-label", isJa ? "傘の記録を検索" : "Search umbrella records");
    mapSearchState.input.placeholder = isJa ? "ID・場所・種類・色などで検索…" : "Search ID, place, type, color…";
  }
  if (!q) {
    mapSearchState.list.replaceChildren();
    mapSearchState.list.hidden = true;
    return;
  }
  mapSearchState.list.hidden = false;
  const visible = state.umbrellas.filter((u) => !u.hidden);
  const matches = visible.filter((u) => {
    const unitsText = (u.umbrellaUnits || [])
      .map((unit) => [unit.color, unit.colorDetail, unit.kind, ...(unit.status || []), unit.statusOther].join(" "))
      .join(" ");
    const hay = [
      u.id,
      u.displayId,
      u.title?.ja,
      u.title?.en,
      u.locationText,
      u.prefecture,
      u.adminArea,
      u.category,
      u.story,
      unitsText,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });

  if (!matches.length) {
    mapSearchState.list.innerHTML = `<div class="map-search-empty">${isJa ? "一致する記録がありません" : "No matching umbrellas"}</div>`;
    return;
  }
function highlightSearchSnippet(text, query, maxBefore = 18) {
  const raw = String(text || "");
  if (!raw || !query) return escapeHtml(raw);
  const lower = raw.toLowerCase();
  const idx = lower.indexOf(query);
  if (idx === -1) return escapeHtml(raw);
  let slice = raw;
  let offset = idx;
  if (idx > maxBefore) {
    const start = Math.max(0, idx - maxBefore);
    slice = `…${raw.slice(start)}`;
    offset = idx - start + 1;
  }
  const before = slice.slice(0, offset);
  const hit = slice.slice(offset, offset + query.length);
  const after = slice.slice(offset + query.length);
  return `${escapeHtml(before)}<mark class="map-search-hit">${escapeHtml(hit)}</mark>${escapeHtml(after)}`;
}

  const shown = matches.slice(0, 24);
  mapSearchState.list.innerHTML = shown
    .map((u) => {
      const cat = markerCategory(u);
      const color = MARKER_COLORS[cat] || "#d95d42";
      const title = (isJa ? u.title?.ja : u.title?.en) || u.title?.ja || u.title?.en || "";
      const primary = title ? `${u.displayId || u.id} · ${title}` : u.displayId || u.id;
      const unitsText = (u.umbrellaUnits || [])
        .map((unit) => [unit.color, unit.colorDetail, unit.kind, ...(unit.status || []), unit.statusOther].filter(Boolean).join(" "))
        .filter(Boolean)
        .join(" / ");
      const subDefault = [u.locationText, u.submissionTime?.slice(0, 10)].filter(Boolean).join(" · ");
      let subHtml = "";
      if (u.locationText && u.locationText.toLowerCase().includes(q)) {
        subHtml = highlightSearchSnippet(u.locationText, q, 18);
      } else if (u.story && u.story.toLowerCase().includes(q)) {
        subHtml = highlightSearchSnippet(u.story.replace(/\s+/g, " "), q, 16);
      } else if (unitsText && unitsText.toLowerCase().includes(q)) {
        subHtml = highlightSearchSnippet(unitsText, q, 16);
      } else if (u.category && u.category.toLowerCase().includes(q)) {
        subHtml = highlightSearchSnippet(u.category, q, 16);
      } else if (subDefault) {
        subHtml = escapeHtml(subDefault);
      }
      return `<button type="button" class="map-search-row" data-search-id="${escapeHtml(u.id)}">
        <span class="map-search-dot" style="background:${escapeHtml(color)}"></span>
        <span class="map-search-text">
          <span class="map-search-title">${escapeHtml(primary)}</span>
          ${subHtml ? `<span class="map-search-sub">${subHtml}</span>` : ""}
        </span>
      </button>`;
    })
    .join("");
}

function toggleMapSearchPopover() {
  ensureMapSearchPopover();
  if (mapSearchState.open) {
    closeMapSearchPopover();
    return;
  }
  closeNavMenu();
  closeMarkerFilterMenu();
  mapSearchState.open = true;
  mapSearchState.popover.hidden = false;
  els.toggleList?.setAttribute("aria-expanded", "true");
  els.toggleList?.classList.add("is-active");
  renderMapSearchResults();
  positionMapSearchPopover();
  requestAnimationFrame(() => mapSearchState.input?.focus());
}

function closeMapSearchPopover() {
  if (!mapSearchState.popover) return;
  mapSearchState.open = false;
  mapSearchState.popover.hidden = true;
  els.toggleList?.setAttribute("aria-expanded", "false");
  els.toggleList?.classList.remove("is-active");
}

function togglePanel() {
  const className = "is-list-collapsed";
  const expandedLabel = "\u30ea\u30b9\u30c8\u3092\u9589\u3058\u308b";
  const collapsedLabel = "\u30ea\u30b9\u30c8\u3092\u958b\u304f";

  els.mapView.classList.toggle(className);
  const isCollapsed = els.mapView.classList.contains(className);
  updatePanelButton(els.toggleList, isCollapsed, expandedLabel, collapsedLabel);
  updateMarkerIcons({ animate: true });
}

function collapseListPanel() {
  if (els.mapView.classList.contains("is-list-collapsed")) {
    return;
  }

  els.mapView.classList.add("is-list-collapsed");
  updatePanelButton(
    els.toggleList,
    true,
    "\u30ea\u30b9\u30c8\u3092\u9589\u3058\u308b",
    "\u30ea\u30b9\u30c8\u3092\u958b\u304f",
  );
  if (state.googleReady) {
    setTimeout(() => google.maps.event.trigger(state.map, "resize"), 280);
  }
  updateMarkerIcons({ animate: true });
}

function updatePanelButton(button, isCollapsed, expandedLabel, collapsedLabel) {
  if (!button) {
    return;
  }

  button.setAttribute("aria-expanded", String(!isCollapsed));
  button.setAttribute("aria-label", isCollapsed ? collapsedLabel : expandedLabel);
  button.setAttribute("title", isCollapsed ? collapsedLabel : expandedLabel);
}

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
    center: DEFAULT_MAP_CENTER,
    zoom: DEFAULT_MAP_ZOOM,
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
  state.map.setCenter(initialView.center);
  state.entryTargetZoom = initialView.zoom;
  state.entryNotice = initialView.notice || null;
  // Pre-position at the whole-main-island scale so the very first frame the
  // user sees (when they leave the welcome screen) is already the island view;
  // playEntryZoom then zooms in. This avoids a flash of the default city view.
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
  // The zoom below may emit a zoom_changed event, which intentionally closes
  // expanded collections. Open the destination collection only once the map
  // has finished moving, so that event cannot immediately collapse it again.
  applyExpandedMarkerGroupAction({ type: "other-marker-click" });
  google.maps.event.addListenerOnce(state.map, "idle", () => {
    const settledCenter = state.map.getCenter();
    if (
      settledCenter &&
      Math.abs(settledCenter.lat() - nearest.coordinates.lat) < 0.001 &&
      Math.abs(settledCenter.lng() - nearest.coordinates.lng) < 0.001
    ) {
      revealMarkerGroupForSelection(nearest);
    }
  });
  // 用户 item7：要动画移动过去，不要瞬移。先把 zoom 定好（比默认远就拉回默认级），
  // 再 panTo —— 顺序很关键：panTo 是动画，若在它之后再 setZoom 会打断动画导致中心不动。
  const z = state.map.getZoom() || DEFAULT_MAP_ZOOM;
  if (z < DEFAULT_MAP_ZOOM) {
    state.map.setZoom(DEFAULT_MAP_ZOOM);
  }
  state.map.panTo(nearest.coordinates);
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
  return state.umbrellas.filter((item) => {
    const haystack = [
      item.id,
      item.displayId, // 对外显示名：设了就能按它搜（真实文件名 item.id 也照样能搜）
      item.title?.ja, // 标题（日/英都能搜，用户 #5b）
      item.title?.en,
      item.location,
      item.time,
      item.type,
      item.material,
      item.statusText,
      item.story,
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(state.query);
  });
}

function render() {
  const items = filteredUmbrellas();

  if (!items.some((item) => item.id === state.selectedId)) {
    state.selectedId = null;
  }
  if (!items.some((item) => item.id === state.focusMarkerId)) {
    state.focusMarkerId = null;
  }

  renderList(items);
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

// Tracks the last sidebar-list click so we can detect a double-click manually: a
// single click pans the map and re-renders the list (replacing the buttons), which
// would break the browser's native dblclick detection. Module-level so it survives
// those re-renders.
let listLastClick = { id: null, t: 0 };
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

function renderList(items) {
  if (!els.list) {
    return;
  }

  // Keep the expanded map list aligned with Archive: Time/Place include all
  // records, while Type only uses Fieldwork records.
  const listBase = state.listSort === "type" ? items.filter((it) => it.submissionType !== "contributed") : items;
  syncListControls(listBase);
  const sortedItems = sortListItems(filterListItems(listBase));

  els.list.innerHTML = sortedItems
    .map(
      (item) => `
        <button class="location-button ${item.id === state.selectedId ? "is-active" : ""}" data-id="${item.id}" type="button">
          <img src="${item.thumb}" alt="${escapeHtml(displayUmbrellaId(item))}" loading="lazy" decoding="async" />
          <span class="location-copy">
            <span class="location-idrow">
              <strong>${escapeHtml(displayUmbrellaId(item))}</strong>
              ${localize(item.title) ? `<span class="location-title">${escapeHtml(localize(item.title))}</span>` : ""}
            </span>
            <span class="location-meta">
              <span class="location-meta-place">${escapeHtml(item.location || "—")}</span>
              <span class="location-meta-time">${escapeHtml(formatListDate(item.time) || "")}</span>
            </span>
          </span>
        </button>
      `,
    )
    .join("");

  els.list.querySelectorAll(".location-button").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.id;
      const now = Date.now();
      // Double-click (same item within 350ms): jump to it AND open its detail
      // page. Single click just pans/selects on the map.
      if (listLastClick.id === id && now - listLastClick.t < 350) {
        listLastClick = { id: null, t: 0 };
        selectUmbrella(id, { focus: true });
      } else {
        listLastClick = { id, t: now };
        selectUmbrella(id, { panMap: true });
      }
    });
  });
}

function filterListItems(items) {
  if ((state.listSort !== "type" && state.listSort !== "place") || state.listSubfilter === "all") {
    return items;
  }

  const field = state.listSort === "type" ? "type" : "prefecture";
  return items.filter((item) => item[field] === state.listSubfilter);
}

function sortListItems(items) {
  if (state.listSort === "time") {
    return sortByTime(items, state.listOrder);
  }

  if (state.listSort === "type") {
    return sortByCount(items, "type");
  }

  if (state.listSort === "place") {
    return items.toSorted(
      (a, b) =>
        String(a.prefecture).localeCompare(String(b.prefecture)) ||
        String(a.adminArea).localeCompare(String(b.adminArea)) ||
        getTimeValue(b) - getTimeValue(a),
    );
  }

  return [...items];
}

function renderMapMarkers(items) {
  if (!state.googleReady) {
    return;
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
    const displayPosition = item.coordinates;
    const existing = state.markers.get(item.id);
    if (existing) {
      const pos = existing.getPosition();
      if (!pos || pos.lat() !== displayPosition.lat || pos.lng() !== displayPosition.lng) {
        existing.setPosition(displayPosition);
      }
      setMarkerVisual(existing, item, { animate: true });
      existing.setZIndex(markerZIndex(item));
      const draggable = Boolean(state.editMode && state.editingId === item.id);
      if (existing.getDraggable() !== draggable) {
        existing.setDraggable(draggable);
      }
      if (state.editingId === item.id) {
        syncEditingBadgeMarker();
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
        openEditor(id);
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
      setOtherMarkersDimmedForDrag(id, true);
      if (editor.editingBadgeMarker) editor.editingBadgeMarker.setMap(null);
    });
    marker.addListener("dragend", (event) => {
      setOtherMarkersDimmedForDrag(id, false);
      state.suppressMarkerClickUntil = performance.now() + 500;
      const lat = event.latLng?.lat();
      const lng = event.latLng?.lng();
      if (typeof lat === "number" && typeof lng === "number") {
        onMarkerDragged(id, { lat, lng });
      }
      syncEditingBadgeMarker();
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
      openMarkerGroupEditor(groupId);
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
      closeFocusMode();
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
    if (els.mapView?.classList.contains("is-focus-mode")) closeFocusMode();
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

function markerGroupLabelOrigin(category, size) {
  const parts = parseMarkerSvg(markerSvgForCategory(category));
  const [viewX, viewY, viewWidth, viewHeight] = markerViewBoxNumbers(parts.viewBox);
  const center = markerCenterPoint(parts);
  return {
    x: ((center.x - viewX) / viewWidth) * size,
    y: ((center.y - viewY) / viewHeight) * size,
  };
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
  if (!settings || !window.matchMedia("(max-width: 820px)").matches) return settings;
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
  renderMarkerGroupSettingsControl();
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
  renderMarkerGroupSettingsControl();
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
// --- 天气联动 (用户 T3) --------------------------------------------------------
// WMO 天气代码 → 我们用的粗分类（决定显示哪个极简线条图标）。
function weatherCategory(code) {
  if (code === null || code === undefined || !Number.isFinite(Number(code))) {
    return null;
  }
  const c = Number(code);
  if (c === 0) return "clear"; // 晴
  if (c === 1 || c === 2) return "partly"; // 多云间晴
  if (c === 3 || c === 45 || c === 48) return "cloudy"; // 阴（雾也归这里，用户定）
  // 雨四级（按 WMO 标准重新分级，用户 2026-07-05 定）：
  //   小雨 = 毛毛雨(51/53/55) + 小雨(61) + 小阵雨(80) → cloud-hail
  if (c === 51 || c === 53 || c === 55 || c === 61 || c === 80) return "light-rain";
  //   中雨 = 中雨(63) + 中阵雨(81) → cloud-rain
  if (c === 63 || c === 81) return "rain";
  //   大雨 = 大雨(65) + 强阵雨(82) → cloud-rain-wind
  if (c === 65 || c === 82) return "heavy-rain";
  //   暴雨 = 雷暴(95/96/99) → cloud-lightning
  if (c === 95 || c === 96 || c === 99) return "thunder";
  // 小雪（云+雪花）：含雨夹雪(56/57/66/67)、小雪(71)、中雪(73，用户定归入小雪)、雪粒(77)、小阵雪(85)
  if (c === 56 || c === 57 || c === 66 || c === 67 || c === 71 || c === 73 || c === 77 || c === 85) return "light-snow";
  if (c === 75 || c === 86) return "snow"; // 大雪（只雪花）：大雪(75)、强阵雪(86)
  return "cloudy";
}

// 夜里判断：时间字符串「YYYY-MM-DDTHH:00」取小时，18:00~翌6:00 算夜。用户定：只有
// 晴/多云间晴分昼夜（换成月亮版），其他天气不分。日本日落随季节有出入，这是近似值。
function isNightHour(timeStr) {
  const m = /T(\d{2}):/.exec(String(timeStr || ""));
  if (!m) return false;
  const h = Number(m[1]);
  return h >= 18 || h < 6;
}

// 结合时间的分类：晴/多云间晴在夜里返回 -night 变体，其余原样。
function weatherCategoryAt(code, timeStr) {
  const base = weatherCategory(code);
  if ((base === "clear" || base === "partly") && isNightHour(timeStr)) {
    return `${base}-night`;
  }
  return base;
}

// 极简线条图标（stroke=currentColor，无填充）。天气图标统一采用 Lucide 线条图标
// （ISC 许可，直接内嵌，不走 CDN 以保证 PWA 离线可用）；小雪是用户手绘的 7 点版。
// Lucide 官方路径，viewBox 24、stroke=currentColor。
const WEATHER_ICON_INNER = {
  // 晴·昼 = sun，晴·夜 = moon
  clear: `<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>`,
  "clear-night": `<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/>`,
  // 多云间晴·昼 = cloud-sun，多云间晴·夜 = cloud-moon
  partly: `<path d="M12 2v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="M20 12h2"/><path d="m19.07 4.93-1.41 1.41"/><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"/>`,
  "partly-night": `<path d="M13 16a3 3 0 0 1 0 6H7a5 5 0 1 1 4.9-6z"/><path d="M18.376 14.512a6 6 0 0 0 3.461-4.127c.148-.625-.659-.97-1.248-.714a4 4 0 0 1-5.259-5.26c.255-.589-.09-1.395-.716-1.248a6 6 0 0 0-4.594 5.36"/>`,
  // 阴 = cloud
  cloudy: `<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>`,
  // 雨四级：小雨 cloud-hail / 中雨 cloud-rain / 大雨 cloud-rain-wind / 暴雨 cloud-lightning
  "light-rain": `<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M16 14v2"/><path d="M8 14v2"/><path d="M16 20h.01"/><path d="M8 20h.01"/><path d="M12 16v2"/><path d="M12 22h.01"/>`,
  rain: `<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M16 14v6"/><path d="M8 14v6"/><path d="M12 16v6"/>`,
  "heavy-rain": `<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="m9.2 22 3-7"/><path d="m9 13-3 7"/><path d="m17 13-3 7"/>`,
  thunder: `<path d="M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973"/><path d="m13 12-3 5h4l-3 5"/>`,
  // 小雪：用户手绘 = 云 + 6 点围一圈 + 中心 1 点；大雪 = snowflake
  "light-snow": `<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M8 15h.01"/><path d="M8 19h.01"/><path d="M12 13h.01"/><path d="M12 17h.01"/><path d="M12 21h.01"/><path d="M16 15h.01"/><path d="M16 19h.01"/>`,
  snow: `<path d="m10 20-1.25-2.5L6 18"/><path d="M10 4 8.75 6.5 6 6"/><path d="m14 20 1.25-2.5L18 18"/><path d="m14 4 1.25 2.5L18 6"/><path d="m17 21-3-6h-4"/><path d="m17 3-3 6 1.5 3"/><path d="M2 12h6.5L10 9"/><path d="m20 10-1.5 2 1.5 2"/><path d="M22 12h-6.5L14 15"/><path d="m4 10 1.5 2L4 14"/><path d="m7 21 3-6-1.5-3"/><path d="m7 3 3 6h4"/>`,
};
function weatherIconSvg(category) {
  const inner = WEATHER_ICON_INNER[category];
  if (!inner) {
    return "";
  }
  const open = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  return `${open}${inner}</svg>`;
}

// 把逐时天气压成「只留头、尾、和每次变化点」（用户 2.5：中间只放变化点图例）。
// 例：-24h晴…-11h多云…-3h雨…0h → 只 4 个点。
function weatherChangePoints(hourly) {
  if (!Array.isArray(hourly) || !hourly.length) {
    return [];
  }
  const last = hourly.length - 1;
  const pts = [];
  let prevCat = Symbol("none");
  hourly.forEach((h, i) => {
    // 用户定：晴/多云间晴的「夜间版」只在 now 出现，中间不因昼夜切换分段——所以这里用不带
    // 昼夜的基础分类 weatherCategory 划分变化段；now 点的月亮版在渲染时(renderFocusWeatherAxis)单独处理。
    const cat = weatherCategory(h.code);
    const isEdge = i === 0 || i === last;
    if (isEdge || cat !== prevCat) {
      pts.push({ index: i, cat, code: h.code, offset: -(last - i) });
    }
    prevCat = cat;
  });
  const deduped = pts.filter((p, i) => i === 0 || p.index !== pts[i - 1].index);
  // 合并相邻同类：当最后一小时(now)的天气恰好和上一个变化点相同时，强制加进来的「尾点」
  // 会和它前面的点撞成相邻重复（IMG_8508 的 rain@16→rain@17）。这里把连续同类并成一段，
  // 并保留后一个的 index/code/time，让这段一直延伸到 now，尾标签仍锚在真正的最后一点。
  const merged = [];
  for (const p of deduped) {
    const prev = merged[merged.length - 1];
    if (prev && prev.cat === p.cat) {
      prev.index = p.index;
      prev.code = p.code;
      prev.offset = p.offset;
    } else {
      merged.push({ ...p });
    }
  }
  return merged;
}

// 用户定：除头尾外，中间图例最多 3 个（24h 变化太频繁时图例太多很丑）。
// 取舍规则：反复找「持续时间最短」的中间那段天气(=最不有代表性)删掉，删完若相邻两段变成同一类
// 就合并；直到中间 ≤ maxMiddle。头(−24h)和尾(now)永远保留、位置不动。
// points 每个点的「这段持续时长」= 下一个点的 index − 自己的 index。
function reduceWeatherPoints(points, hourlyLen, maxMiddle) {
  let pts = points.map((p) => ({ ...p }));
  const collapse = (arr) => {
    const out = [];
    for (const p of arr) {
      const prev = out[out.length - 1];
      if (prev && prev.cat === p.cat) {
        // 相邻同类合并：默认保留前一个（含头 index 0）；若后一个是尾(now)，把尾的 index 接过来，
        // 让这段延伸到 now、尾标签仍锚在最后一点。
        if (p.index === hourlyLen - 1) {
          prev.index = p.index;
          prev.code = p.code;
          prev.offset = p.offset;
        }
      } else {
        out.push(p);
      }
    }
    return out;
  };
  pts = collapse(pts);
  while (pts.length - 2 > maxMiddle) {
    let minI = -1;
    let minLen = Infinity;
    for (let i = 1; i < pts.length - 1; i += 1) {
      const len = pts[i + 1].index - pts[i].index; // 这段天气持续多少小时
      if (len < minLen) {
        minLen = len;
        minI = i;
      }
    }
    if (minI < 0) break;
    pts.splice(minI, 1);
    pts = collapse(pts);
  }
  return pts;
}

// 主图天气横轴（用户 2.3/2.5/2.6/2.7）：拍摄前 24 小时，只在变化点+头尾放极简线条图标。
// - 位置按真实时间百分比放，但强制最小间距，挨太近就往两边推开（2.3）；实在放不下就退化成等距。
// - 不显示温度；时间只在两端显示「-24」和「now」，中间只有图例（2.5）。
// - 图例之间用一条「和图例同样粗」的线段连接，线段只在图例之间的空隙里（图例处断开=遮挡关系，
//   镂空图例中间不会有线穿过）（2.6）。整块放在主图下方（2.7，由 #focus-weather 承载）。
function renderFocusWeatherAxis(weather) {
  const hourly = weather?.hourly;
  if (!Array.isArray(hourly) || !hourly.some((h) => h && h.code !== null)) {
    return "";
  }
  const rawPoints = weatherChangePoints(hourly).filter((p) => p.cat);
  if (!rawPoints.length) {
    return "";
  }
  const last = hourly.length - 1;
  // 用户定：除头尾外中间最多 3 个图例（删最短的中间段，见 reduceWeatherPoints）。
  const points = reduceWeatherPoints(rawPoints, hourly.length, 3);
  // 24h 天气完全没变时（如 IMG_0101 全程阴），合并/collapse 逻辑会把头尾两点并成一个点，
  // 结果 -24h 和 now 两个时间标签叠在同一位置（右端 94%）→ 文字重影发糊。这里保底：
  // 只剩 1 个点就补回头尾两个端点（同一天气），让两端标签各归各位。
  if (points.length === 1) {
    const only = points[0];
    points.length = 0;
    points.push({ ...only, index: 0, offset: -last });
    points.push({ ...only, index: last, offset: 0 });
  }

  // 1) 真实时间 → [6,94] 的百分比（两端留 6% 边距，图标 translateX(-50%) 不出血）。
  const LO = 6;
  const HI = 94;
  const spanW = HI - LO;
  // 两个图例中心至少差 MIN_GAP%。线段两端各让开 LET_OFF px（见下）。当两图例正好挨到
  // MIN_GAP 时，线段实宽 = MIN_GAP%×轨宽 − 2×LET_OFF px。轨道(.focus-weather)只有信息栏的
  // 65% 宽、手机上更窄，13% 时中间线会被 2×18px 让开吃到几乎为零（用户 item3：晴天↔多云间晴
  // 线看不见）。把让开缩到 18、最短距离提到 19%，保证窄轨上也留得下一段可见的线。
  const MIN_GAP = 19; // 百分比
  const LET_OFF = 18; // px，线段两端各让开这么多，避免压到图标
  const tOf = (p) => (last > 0 ? LO + (p.index / last) * spanW : (LO + HI) / 2);

  // 2) 用户「问题X」方案：不丢点。所有变化点（`weatherChangePoints` 保证相邻天气一定不同）
  //    全保留，只把挨太近的整体往两边推开，留出最小间距；位置不再精准=真实时间，但保证不重叠、
  //    也不会出现相邻同图标。这样修掉了老算法「丢中间点→前后两个相同类相邻重复」的 bug。
  const chosen = points;
  const raw = chosen.map(tOf);
  const n = raw.length;
  const pos = raw.slice();
  // 从左往右：把每个点顶到「上一个 + MIN_GAP」以外。
  for (let i = 1; i < n; i += 1) {
    if (pos[i] < pos[i - 1] + MIN_GAP) pos[i] = pos[i - 1] + MIN_GAP;
  }
  // 若右端顶出去了：把最后一点（now）钉回真实位置(=HI)，再从右往左回推，保证 now 始终在最右端。
  if (n > 0 && pos[n - 1] > HI) {
    pos[n - 1] = raw[n - 1];
    for (let i = n - 2; i >= 0; i -= 1) {
      if (pos[i] > pos[i + 1] - MIN_GAP) pos[i] = pos[i + 1] - MIN_GAP;
    }
  }
  // 极端保险：变化太多，推开后仍越过左端 → 退化成等距（依旧保留所有点，只是位置全变均匀）。
  if (n > 0 && pos[0] < LO) {
    const step = n > 1 ? (HI - LO) / (n - 1) : 0;
    for (let i = 0; i < n; i += 1) pos[i] = LO + step * i;
  }

  // 线段：只画在相邻图例之间的空隙里，各让开 LET_OFF px（图标半宽约 14px + 约 4px 空隙），
  // 让图标和线段之间有明显间隙、不会几乎连在一起（用户 item3/item4）。
  const segs = [];
  for (let i = 1; i < pos.length; i += 1) {
    const wPct = pos[i] - pos[i - 1];
    segs.push(
      `<span class="fw-seg" style="left:calc(${pos[i - 1].toFixed(2)}% + ${LET_OFF}px);width:calc(${wPct.toFixed(2)}% - ${LET_OFF * 2}px)"></span>`,
    );
  }

  const marks = chosen
    .map((p, i) => {
      const isNow = p.index === last;
      // 用户定：晴/多云间晴的夜间版（月亮）只在 now 出现——只有最后一点按拍摄当时的钟点判昼夜，
      // 其余点一律用白天版（基础分类）。
      const cat = isNow ? weatherCategoryAt(hourly[last].code, hourly[last].time) : p.cat;
      return `<div class="fw-mark${isNow ? " is-now" : ""}" style="left:${pos[i].toFixed(2)}%">
          <span class="fw-icon">${weatherIconSvg(cat)}</span>
        </div>`;
    })
    .join("");

  // 两端时间标签（用户 2.2）：各自对齐到端点图例的正下方（不再贴容器最左/最右）。
  // -24 改成 -24h；用第一个/最后一个图例的百分比定位，translateX(-50%) 居中在图例下。
  const startPct = pos[0];
  const nowPct = pos[pos.length - 1];
  return `<div class="fw-track">${segs.join("")}${marks}</div>
      <div class="fw-axis"><span class="fw-axis-start" style="left:${startPct.toFixed(2)}%">-24h</span><span class="fw-axis-now" style="left:${nowPct.toFixed(2)}%">now</span></div>`;
}

// 补充/细节图的单个天气图例（用户 2.4）：这张图「拍摄当时」那一点的天气，一个图标。
// media.weather.hourly 最后一点 = 拍摄当时。没抓到或没勾「显示天气」则返回空。
function singleWeatherIconFor(media) {
  const hourly = media?.weather?.hourly;
  if (!Array.isArray(hourly) || !hourly.length) {
    return "";
  }
  const last = hourly[hourly.length - 1];
  const cat = weatherCategoryAt(last?.code, last?.time);
  return cat ? weatherIconSvg(cat) : "";
}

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

// ---- 統計 (statistics) page (#5) -------------------------------------------

// The dimensions you can put on either axis of the cross-tab. `object` merges the
// umbrella's colour and kind into one descriptor (#3). Labels are always English,
// regardless of the site language (#2).
const STATS_DIMS = ["type", "object", "state", "month", "place"];
const STATS_DIM_LABELS = {
  type: "type",
  object: "object",
  state: "state",
  month: "month",
  place: "place",
};
const STATS_TYPE_ORDER = [
  "hookable(affordance)",
  "drop(behavior)",
  "disposal(behavior)",
  "placement(behavior)",
  "payment(behavior)",
  "restroom(place)",
  "corner(affordance)",
  "transit(place)",
  "unknown",
];

// One row per umbrella (umbrellaUnits entry). A record with no units counts once
// so every photo is represented. `state` is multi-valued (a unit can have several
// status flags), the rest are single-valued.
// Items belonging to a stats scope: own (作者自己拍的) vs contributed (投稿).
function statsScopeItems(scope) {
  return state.umbrellas.filter((item) =>
    scope === "contributed" ? item.submissionType === "contributed" : item.submissionType !== "contributed",
  );
}

function buildStatsUnits(items) {
  const units = [];
  (items || state.umbrellas).forEach((item) => {
    // Count=unknown: we don't know how many umbrellas there are, so the record
    // is excluded from the cross-tab counts entirely (item 5). A record with a
    // numeric count whose colour/kind is unknown is still counted (we know it's
    // 1-N umbrellas) and shows up as "unknown …".
    if (item.umbrellaCount === "unknown") {
      return;
    }
    // Normalise the month key: some records store the time with "." separators
    // (e.g. "2026.05.02, 19:56"), others with "-", which split one month into two
    // cross-tab buckets ("2026.05" vs "2026-05"). Force "-" (#5 follow-up).
    const month = statsMonthKey(item.time);
    const place = item.prefecture || "unknown";
    const raw = Array.isArray(item.umbrellaUnits) ? item.umbrellaUnits : [];
    const first = raw[0] || {};
    const n = Number(item.umbrellaCount);
    // Apply the same "a blank trailing umbrella copies the first" rule the detail
    // page uses (applyUnitInheritance); otherwise a count=2 record with only the
    // first umbrella filled produces a phantom "unknown unknown" (issue 1).
    const desc =
      Number.isInteger(n) && n >= 1 ? applyUnitInheritance(item.umbrellaCount, raw) : raw.length ? raw : [{}];
    desc.forEach((u, i) => {
      const rawUnit = raw[i] || {};
      const inheritedBlank = i > 0 && !rawUnit.color && !rawUnit.kind;
      const src = inheritedBlank ? first : rawUnit;
      const status = Array.isArray(src.status) && src.status.length ? src.status.slice() : ["unknown"];
      units.push({
        type: item.type || "unknown",
        object: statsObjectCategory(u),
        state: status,
        month,
        place,
      });
    });
  });
  return units;
}

// `object` = colour + kind, merged into one descriptor. Two granularities:
//
// • statsObjectValue — the SPECIFIC value, shown in the overview table cells.
//   colored / patterned / other carry the free-text shade (e.g. "blue long
//   umbrella", "black long umbrella", "floral folding umbrella").
// • statsObjectCategory — the CATEGORY value, used by the cross-tab matrix (#4)
//   and the overview's object dropdown filter (#3). colored / patterned / other
//   collapse back to the category word ("colored long umbrella"), so a category
//   acts as a bucket that contains the specific shades beneath it.
//
// Long vs folding are always kept apart.
function objectKindWord(u) {
  return u.kind === "folding" ? "folding umbrella" : u.kind === "long umbrella" ? "long umbrella" : "unknown";
}

function statsObjectValue(u) {
  let color = u.color || "unknown";
  if (COLOR_NEEDS_DETAIL.has(u.color)) {
    color = String(u.colorDetail || "").trim() || u.color;
  }
  return `${color} ${objectKindWord(u)}`;
}

function statsObjectCategory(u) {
  return `${u.color || "unknown"} ${objectKindWord(u)}`;
}

function statsDimValues(unit, dim) {
  return dim === "state" ? unit.state : [unit[dim]];
}

// Short label for an axis value (a type drops its "(group)" suffix).
function statsValueLabel(dim, value) {
  return dim === "type" ? String(value).replace(/\(.*\)$/, "") : value;
}

function statsOrderValues(values, dim) {
  if (dim === "type") {
    return values.sort((a, b) => STATS_TYPE_ORDER.indexOf(a) - STATS_TYPE_ORDER.indexOf(b));
  }
  if (dim === "month") {
    return values.sort();
  }
  const trailing = (v) => (v === "unknown" || v === "no-time" ? 1 : 0);
  return values.sort((a, b) => trailing(a) - trailing(b) || String(a).localeCompare(String(b)));
}

function renderStats() {
  // Rebuilding the tables replaces their scroll containers.
  const scrollPositions = Array.from(
    els.archiveContent.querySelectorAll(".stats-table-wrap"),
    (table) => table.scrollLeft,
  );
  // Intro paragraph (bilingual) lives in data/texts.json now (item 12).
  const intro = TEXTS.statsIntro[state.lang] || TEXTS.statsIntro.ja || TEXTS.statsIntro.en || "";
  // 大段正文：日语两边对齐，英语左对齐（[[text-justify-rule]]）。
  const introJustify = state.lang === "ja" ? " is-justify" : "";
  // The main Archive stats now cover the author's own (Original) umbrellas only;
  // contributed umbrellas have their own "Archive (contributed)" view.
  const ownItems = statsScopeItems("own");
  els.archiveContent.innerHTML = `
    <p class="stats-intro${introJustify}">${escapeHtml(intro)}</p>
    ${renderStatsPivot(buildStatsUnits(ownItems))}
    ${renderStatsOverview(ownItems)}
  `;
  els.archiveContent.querySelectorAll(".stats-table-wrap").forEach((table, index) => {
    table.scrollLeft = scrollPositions[index] ?? 0;
  });
  positionOverviewMenu();
}

// The open overview filter dropdown is position:fixed (item 3), so place it right
// under its header button. Re-run on scroll/resize so it tracks the button.
function positionOverviewMenu() {
  const btn = els.archiveContent?.querySelector(".overview-filter-head.is-open .overview-filter-btn");
  const menu = els.archiveContent?.querySelector(".overview-filter-head.is-open .overview-filter-menu");
  if (!btn || !menu) {
    return;
  }
  const rect = btn.getBoundingClientRect();
  const viewportW = document.documentElement.clientWidth;
  const viewportH = document.documentElement.clientHeight;
  const margin = 8;
  const naturalH = menu.scrollHeight;
  const spaceBelow = viewportH - rect.bottom - margin;
  const spaceAbove = rect.top - margin;
  // If the table is short the page can't scroll, so a long dropdown placed below
  // could spill past the viewport bottom and become unreachable. Cap the menu's
  // height to the space available (it scrolls internally), and flip it above the
  // button when there's clearly more room up there.
  if (spaceBelow < Math.min(naturalH, 160) && spaceAbove > spaceBelow) {
    menu.style.top = "auto";
    menu.style.bottom = `${viewportH - rect.top + 2}px`;
    menu.style.maxHeight = `${Math.min(260, spaceAbove)}px`;
  } else {
    menu.style.bottom = "auto";
    menu.style.top = `${rect.bottom + 2}px`;
    menu.style.maxHeight = `${Math.min(260, spaceBelow)}px`;
  }
  // Keep the menu inside the viewport's right edge (rightmost columns).
  const menuW = menu.offsetWidth || 160;
  menu.style.left = `${Math.max(8, Math.min(rect.left, viewportW - menuW - 8))}px`;
}

function renderStatsAxisSelect(axis, current) {
  const options = STATS_DIMS.map(
    (dim) => `<option value="${dim}"${dim === current ? " selected" : ""}>${STATS_DIM_LABELS[dim]}</option>`,
  ).join("");
  return `<span class="stats-axis-field"><select class="stats-axis" data-stats-axis="${axis}" aria-label="${axis} axis">${options}</select>${renderChevronIcon(true)}</span>`;
}

// The interactive cross-tab: pick a dimension for rows and one for columns; each
// cell counts umbrellas, with totals along the bottom and right edge (#5).
function renderStatsPivot(units) {
  const xDim = state.statsX;
  const yDim = state.statsY;
  const matrix = new Map();
  const xSet = new Set();
  const ySet = new Set();
  units.forEach((u) => {
    const xs = statsDimValues(u, xDim);
    const ys = statsDimValues(u, yDim);
    xs.forEach((x) => xSet.add(x));
    ys.forEach((y) => ySet.add(y));
    ys.forEach((y) => {
      if (!matrix.has(y)) {
        matrix.set(y, new Map());
      }
      const row = matrix.get(y);
      xs.forEach((x) => row.set(x, (row.get(x) || 0) + 1));
    });
  });
  const xVals = statsOrderValues([...xSet], xDim);
  const yVals = statsOrderValues([...ySet], yDim);

  const colTotals = xVals.map(() => 0);
  let grand = 0;
  const bodyRows = yVals.map((y) => {
    const row = matrix.get(y) || new Map();
    let rowTotal = 0;
    const cells = xVals.map((x, i) => {
      const n = row.get(x) || 0;
      rowTotal += n;
      colTotals[i] += n;
      return `<td>${n || ""}</td>`;
    });
    grand += rowTotal;
    return `<tr><th scope="row">${escapeHtml(statsValueLabel(yDim, y))}</th>${cells.join("")}<td class="stats-total">${rowTotal}</td></tr>`;
  });

  const headCells = xVals.map((x) => `<th scope="col">${escapeHtml(statsValueLabel(xDim, x))}</th>`).join("");
  const totalCells = colTotals.map((n) => `<td class="stats-total">${n}</td>`).join("");

  return `
    <section class="stats-block">
      <div class="stats-axis-controls">
        <label>rows ${renderStatsAxisSelect("y", yDim)}</label>
        <label>columns ${renderStatsAxisSelect("x", xDim)}</label>
      </div>
      <div class="stats-table-wrap">
        <table class="stats-table">
          <thead>
            <tr><th class="stats-corner">${STATS_DIM_LABELS[yDim]} \\ ${STATS_DIM_LABELS[xDim]}</th>${headCells}<th class="stats-total">TOTAL</th></tr>
          </thead>
          <tbody>
            ${bodyRows.join("")}
            <tr class="stats-total-row"><th scope="row">TOTAL</th>${totalCells}<td class="stats-total">${grand}</td></tr>
          </tbody>
        </table>
      </div>
    </section>
  `;
}

// One overview row per umbrella (item 6a). A multi-umbrella record splits into
// rows tagged IMG_xxxx(1), IMG_xxxx(2)…; a single umbrella keeps the plain id.
// count=unknown stays a single row with object/state = "unknown" (item 5).
// `object` reuses statsObjectValue so it matches the cross-tab exactly (category
// colour + kind, never the free-text shade). `stateValues` keeps the canonical
// status flags ("other" stays "other", never the statusOther free text) so the
// single-status filter can match; `stateText` is just those joined for display.
function overviewRowsForItem(item) {
  const dateText = formatDateTime(item.time) || "";
  const base = {
    id: item.id,
    dateText,
    timeValue: getTimeValue(item),
    type: statsValueLabel("type", item.type || ""),
    area: item.location || "",
  };
  // object = specific value shown in the cell; objectCategory = bucket used by
  // the dropdown filter (#3).
  const single = (object, objectCategory, stateValues) => ({
    ...base,
    idLabel: displayUmbrellaId(item),
    object,
    objectCategory,
    stateValues,
    stateText: stateValues.join(", "),
  });
  if (item.umbrellaCount === "unknown") {
    return [single("unknown", "unknown", ["unknown"])];
  }
  const raw = Array.isArray(item.umbrellaUnits) ? item.umbrellaUnits : [];
  const n = Number(item.umbrellaCount);
  if (!(Number.isInteger(n) && n >= 1)) {
    return [single(statsObjectValue(raw[0] || {}), statsObjectCategory(raw[0] || {}), normalizeStateValues(raw[0]))];
  }
  const desc = applyUnitInheritance(item.umbrellaCount, raw);
  const first = raw[0] || {};
  return desc.map((u, i) => {
    const rawUnit = raw[i] || {};
    const inheritedBlank = i > 0 && !rawUnit.color && !rawUnit.kind;
    const src = inheritedBlank ? first : rawUnit;
    const stateValues = normalizeStateValues(src);
    return {
      ...base,
      idLabel: n >= 2 ? `${displayUmbrellaId(item)}(${i + 1})` : displayUmbrellaId(item),
      object: statsObjectValue(u),
      objectCategory: statsObjectCategory(u),
      stateValues,
      stateText: stateValues.join(", "),
    };
  });
}

// Canonical status flags of a unit ("other" kept as "other", never expanded to
// the statusOther free text like "in umbrella sleeve" — item 4.7). Empty -> unknown.
function normalizeStateValues(unit) {
  const list = unit && Array.isArray(unit.status) ? unit.status.filter(Boolean) : [];
  return list.length ? list.slice() : ["unknown"];
}

function overviewSortArrow(key) {
  if (state.overviewSortKey !== key) {
    return "";
  }
  return state.overviewSortDir === "asc" ? " ↑" : " ↓";
}

// A clickable header that opens a dropdown of single values to filter by. The
// label shows the current pick (or the plain column name when "all"). The menu is
// only rendered when this column's menu is the open one (state.overviewMenuOpen).
function overviewFilterHead(field, label, values) {
  const current = state.overviewFilters[field];
  const btnLabel = current === "all" ? label : current;
  const open = state.overviewMenuOpen === field;
  const options = ["all", ...values];
  const menu = open
    ? `<div class="overview-filter-menu">${options
        .map(
          (v) =>
            `<button type="button" class="overview-filter-option${v === current ? " is-active" : ""}" data-overview-filter-set="${field}" data-value="${escapeHtml(v)}">${escapeHtml(v)}</button>`,
        )
        .join("")}</div>`
    : "";
  return `<th class="overview-filter-head${open ? " is-open" : ""}">
    <button type="button" class="overview-filter-btn" data-overview-filter-toggle="${field}">${escapeHtml(btnLabel)}<span class="overview-caret" aria-hidden="true">▾</span></button>
    ${menu}
  </th>`;
}

// Flat overview, one row per umbrella (item 6). date / type / area headers sort
// (click to toggle direction); object / state headers open a single-value filter
// dropdown. The IMG cell jumps to that record's map detail on double-click (#7).
function renderStatsOverview(items) {
  const allRows = (items || state.umbrellas).flatMap(overviewRowsForItem);

  const filters = state.overviewFilters;
  const filtered = allRows.filter(
    (r) =>
      (filters.object === "all" || r.objectCategory === filters.object) &&
      (filters.state === "all" || r.stateValues.includes(filters.state)),
  );

  const dir = state.overviewSortDir === "asc" ? 1 : -1;
  const keyFns = {
    date: (a, b) => a.timeValue - b.timeValue,
    type: (a, b) => String(a.type).localeCompare(String(b.type)),
    area: (a, b) => String(a.area).localeCompare(String(b.area)),
    img: (a, b) => String(a.id).localeCompare(String(b.id)),
  };
  const cmp = keyFns[state.overviewSortKey] || keyFns.img;
  filtered.sort((a, b) => {
    // Keep a record's umbrellas adjacent + in natural order; only the key flips.
    const primary = cmp(a, b) || String(a.idLabel).localeCompare(String(b.idLabel));
    return primary * dir;
  });

  const objectValues = [...new Set(allRows.map((r) => r.objectCategory))].sort((a, b) => a.localeCompare(b));
  const stateValues = [...new Set(allRows.flatMap((r) => r.stateValues))].sort((a, b) => a.localeCompare(b));

  const rows = filtered
    .map((r) => {
      const idCell = `<td class="overview-id" data-overview-id="${escapeHtml(r.id)}">${escapeHtml(r.idLabel)}</td>`;
      const rest = [r.dateText, r.type, r.area, r.object, r.stateText];
      return `<tr>${idCell}${rest.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`;
    })
    .join("");

  // Show "(x/total)" while a filter is active, just "(total)" otherwise (item 4).
  const isFiltered = filters.object !== "all" || filters.state !== "all";
  const countLabel = isFiltered ? `${filtered.length}/${allRows.length}` : `${allRows.length}`;

  return `
    <section class="stats-block">
      <h3 class="stats-heading">${state.lang === "ja" ? "総覧" : "overview"} (${countLabel})</h3>
      <div class="stats-table-wrap">
        <table class="stats-table stats-overview">
          <thead>
            <tr>
              <th class="overview-sort" data-overview-sort="img" title="按 IMG 排（默认）">IMG${overviewSortArrow("img")}</th>
              <th class="overview-sort" data-overview-sort="date">date${overviewSortArrow("date")}</th>
              <th class="overview-sort" data-overview-sort="type">type${overviewSortArrow("type")}</th>
              <th class="overview-sort" data-overview-sort="area">area${overviewSortArrow("area")}</th>
              ${overviewFilterHead("object", "object", objectValues)}
              ${overviewFilterHead("state", "state", stateValues)}
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </section>
  `;
}

// Parse a loose date string (ISO, "2026.04.23 22:36", "2024.10",
// "2026.04.23, around 18:00", …) into its parts. Used for both display and sort.
function parseLooseDateParts(value) {
  const m = String(value || "").match(/(\d{4})[.\-/](\d{1,2})(?:[.\-/](\d{1,2}))?(?:[^\d]+(\d{1,2}):(\d{2}))?/);
  if (!m) {
    return null;
  }
  const [, y, mo, da, hh, mm] = m;
  return { y: Number(y), mo: Number(mo), da: da ? Number(da) : 0, hh: hh != null ? Number(hh) : null, mm: mm != null ? Number(mm) : 0 };
}

// Return one stable YYYY-MM bucket for the stats cross-tab, including dates
// whose month/day are not zero-padded (e.g. "2026.5.29").
function statsMonthKey(value) {
  const parts = parseLooseDateParts(value);
  return parts ? `${parts.y}-${String(parts.mo).padStart(2, "0")}` : "no-time";
}

// Display a loose date with "/" separators; drop a meaningless 00:00 and any
// "around"/text noise (用户要求：投稿伞时间统一格式). Falls back to the raw text.
function formatLooseDate(value) {
  const parts = parseLooseDateParts(value);
  if (!parts) {
    return String(value || "").trim();
  }
  const p = (n) => String(n).padStart(2, "0");
  let out = `${parts.y}/${p(parts.mo)}`;
  if (parts.da) {
    out += `/${p(parts.da)}`;
  }
  if (parts.hh != null && !(parts.hh === 0 && parts.mm === 0)) {
    out += ` ${p(parts.hh)}:${p(parts.mm)}`;
  }
  return out;
}

// Year/month/day only — drop any hour:minute (item 8, 投稿时间). Falls back to
// the raw trimmed text if it can't be parsed.
function formatDateOnly(value) {
  const parts = parseLooseDateParts(value);
  if (!parts) {
    return String(value || "").trim();
  }
  const p = (n) => String(n).padStart(2, "0");
  return parts.da ? `${parts.y}/${p(parts.mo)}/${p(parts.da)}` : `${parts.y}/${p(parts.mo)}`;
}

// A sortable numeric key from a loose date string (earlier = smaller).
function looseDateKey(value) {
  const parts = parseLooseDateParts(value);
  if (!parts) {
    return 0;
  }
  return parts.y * 1e8 + parts.mo * 1e6 + parts.da * 1e4 + (parts.hh || 0) * 100 + parts.mm;
}

// Build "Name" / "Name（k）" labels for contributed records — same submitter with
// multiple submissions gets a numbered suffix (item 3). Numbered by submission
// time then id for stability.
function contributedSubmitterLabels(items) {
  const byName = {};
  items.forEach((it) => {
    // 投稿者留空默认「Anonymous」，与详情页 by: 一致（用户要求）。
    const n = (it.submitter || "").trim() || "Anonymous";
    (byName[n] = byName[n] || []).push(it);
  });
  const labels = new Map();
  Object.entries(byName).forEach(([name, list]) => {
    // 编号顺序：投稿时间 → 同一天再按拍摄时间细分 → 最后才用 id 兜底。
    list.sort(
      (a, b) =>
        looseDateKey(a.submissionTime) - looseDateKey(b.submissionTime) ||
        looseDateKey(a.time || a.photoTime) - looseDateKey(b.time || b.photoTime) ||
        String(a.id).localeCompare(b.id),
    );
    list.forEach((it, i) => labels.set(it.id, list.length > 1 ? `${name}(${i + 1})` : name));
  });
  return labels;
}

// Contributed photo time → month group (precise to month, item 10). Loose dates
// (dots/commas) are parsed with parseLooseDateParts so they group correctly.
function groupContributedByMonth(items) {
  const groups = new Map();
  items.forEach((it) => {
    const parts = parseLooseDateParts(it.time || it.photoTime);
    const key = parts ? `${parts.y}-${String(parts.mo).padStart(2, "0")}` : "0000-no";
    const label = parts ? `${parts.y}/${String(parts.mo).padStart(2, "0")}` : state.lang === "ja" ? "時間不明" : "time needed";
    if (!groups.has(key)) {
      groups.set(key, { key: `m-${key}`, label, items: [] });
    }
    groups.get(key).items.push(it);
  });
  return Array.from(groups.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([, g]) => g);
}

// Contributed submission time → month group (item 8, 投稿時間). Same shape as
// groupContributedByMonth but keyed on submissionTime instead of the photo time.
function groupContributedBySubmission(items) {
  const groups = new Map();
  items.forEach((it) => {
    const parts = parseLooseDateParts(it.submissionTime);
    const key = parts ? `${parts.y}-${String(parts.mo).padStart(2, "0")}` : "0000-no";
    const label = parts ? `${parts.y}/${String(parts.mo).padStart(2, "0")}` : state.lang === "ja" ? "時間不明" : "time needed";
    if (!groups.has(key)) {
      groups.set(key, { key: `s-${key}`, label, items: [] });
    }
    groups.get(key).items.push(it);
  });
  return Array.from(groups.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([, g]) => g);
}

// The 47 Japanese prefectures (romaji, as stored in locationLevels[0]); anything
// else (China, unknown, …) groups as 海外 / Overseas (item 10).
const JAPAN_PREFECTURES = new Set([
  "Hokkaido", "Aomori", "Iwate", "Miyagi", "Akita", "Yamagata", "Fukushima",
  "Ibaraki", "Tochigi", "Gunma", "Saitama", "Chiba", "Tokyo", "Kanagawa",
  "Niigata", "Toyama", "Ishikawa", "Fukui", "Yamanashi", "Nagano", "Gifu",
  "Shizuoka", "Aichi", "Mie", "Shiga", "Kyoto", "Osaka", "Hyogo", "Nara",
  "Wakayama", "Tottori", "Shimane", "Okayama", "Hiroshima", "Yamaguchi",
  "Tokushima", "Kagawa", "Ehime", "Kochi", "Fukuoka", "Saga", "Nagasaki",
  "Kumamoto", "Oita", "Miyazaki", "Kagoshima", "Okinawa",
]);

function contributedPlaceLabel(item) {
  const levels = Array.isArray(item.rawLocationLevels)
    ? item.rawLocationLevels
    : Array.isArray(item.locationLevels)
      ? item.locationLevels
      : [];
  const pref = String(levels[0] || "").trim();
  if (pref.toLowerCase() === "unknown") {
    return "Unknown";
  }
  return JAPAN_PREFECTURES.has(pref) ? pref : "Overseas";
}

// Contributed place → first address level only. Non-Japan / editor "other" free
// text is shown as "Overseas"; explicit unknown stays separate.
function groupContributedByPlace(items) {
  const groups = new Map();
  items.forEach((it) => {
    const label = contributedPlaceLabel(it);
    if (!groups.has(label)) {
      groups.set(label, { key: `c-${label}`, label, items: [] });
    }
    groups.get(label).items.push(it);
  });
  return Array.from(groups.values()).sort((a, b) => {
    const rank = (label) => (label === "Unknown" ? 2 : label === "Overseas" ? 1 : 0);
    const rankDelta = rank(a.label) - rank(b.label);
    if (rankDelta !== 0) return rankDelta;
    return placeGroupSortValue(a.label) - placeGroupSortValue(b.label) || b.items.length - a.items.length || a.label.localeCompare(b.label);
  });
}

// The contributed Archive scope: a sort toolbar over a photo-card grid, plus a
// stats overview table. Place grouping intentionally stays shallower than
// Fieldwork: first address level only.
function renderContributedArchive() {
  if (!els.contributedContent) {
    return;
  }
  els.contributedContent.classList.remove("is-mobile-place");
  const items = state.umbrellas.filter((item) => item.submissionType === "contributed");
  const ja = state.lang === "ja";
  const mode = state.contributedMode || "photo";

  // 任务6：投稿档案原来的独立工具栏取消 —— 现在由档案页统一标签栏的
  // Stats(投稿) 驱动 state.contributedMode，这里不再自绘工具栏。
  const toolbar = "";

  if (mode === "stats") {
    els.contributedContent.innerHTML = toolbar + renderContributedOverview(items);
    return;
  }

  // Grouped grid. Contributed Place intentionally stops at the first address
  // level (Kyoto / Tokyo / overseas); Fieldwork keeps the full hierarchy.
  let groups =
    mode === "location"
      ? groupContributedByPlace(items)
      : mode === "submitted"
        ? groupContributedBySubmission(items)
        : groupContributedByMonth(items);
  // Time-based modes default newest-first; asc flips to oldest-first.
  if ((mode === "photo" || mode === "submitted") && state.contributedOrder === "asc") {
    groups = groups.toReversed();
  }
  const mobilePlace = mode === "location" && isMobileSheet();
  els.contributedContent.classList.toggle("is-mobile-place", mobilePlace);
  if (mode === "location" && !mobilePlace) {
    els.contributedContent.innerHTML = toolbar;
    renderArchivePlaceDesktop(groups, {
      root: els.contributedContent,
      selectedKeyName: "contributedPlaceSelectedKey",
      collapsedKeyName: "contributedPlaceCollapsedKeys",
      renderAgain: renderContributedArchive,
      append: true,
    });
    return;
  }
  els.contributedContent.innerHTML =
    toolbar + groups.map((group) => (mobilePlace ? renderMobilePlaceGroup(group) : renderArchivePlainGroup(group, `contrib-${mode}`))).join("");
  if (mobilePlace) {
    bindMobilePlaceGroupToggles(els.contributedContent, renderContributedArchive);
  } else {
    bindArchivePlainGroupToggles(els.contributedContent, renderContributedArchive);
  }
}

// Contributed stats overview: contributor / submitted / taken / place. English
// labels regardless of site language (item 3/9). Default order = contributor
// alphabetical; submitted/taken/place toggle direction; contributor resets.
function renderContributedOverview(items) {
  const labels = contributedSubmitterLabels(items);
  const key = state.contribOverviewSortKey || "submitter";
  const dir = state.contribOverviewSortDir === "desc" ? -1 : 1;
  const keyFns = {
    submitter: (it) => labels.get(it.id) || "",
    submitted: (it) => looseDateKey(it.submissionTime),
    taken: (it) => looseDateKey(it.time || it.photoTime),
    place: (it) => (it.location || "").toLowerCase(),
  };
  const kf = keyFns[key] || keyFns.submitter;
  // 名字里带 (n) 的按数字感知排序，让 yueliang(2) 排在 yueliang(10) 前面（不是字符串序 1,10,2）。
  // 同名之间用投稿时间兜底，等同「按投稿时间」。
  const natural = (x, y) => String(x).localeCompare(String(y), undefined, { numeric: true });
  const sorted = items.toSorted((a, b) => {
    const ka = kf(a);
    const kb = kf(b);
    let d = 0;
    if (typeof ka === "number") {
      d = ka - kb;
    } else {
      d = natural(ka, kb);
    }
    if (!d) d = looseDateKey(a.submissionTime) - looseDateKey(b.submissionTime);
    return (d || natural(labels.get(a.id), labels.get(b.id))) * dir;
  });
  // Same arrow glyphs as the Fieldwork overview (item 9).
  const arrow = (k) => (key === k ? (dir === 1 ? " ↑" : " ↓") : "");
  const head = (k, label) => `<th class="overview-sort" data-contrib-overview-sort="${k}">${label}${arrow(k)}</th>`;
  const rows = sorted
    .map(
      (it) =>
        `<tr>` +
        `<td class="overview-id" data-overview-id="${escapeHtml(it.id)}">${escapeHtml(labels.get(it.id) || "")}</td>` +
        `<td>${escapeHtml(formatDateOnly(it.submissionTime))}</td>` +
        `<td>${escapeHtml(formatLooseDate(it.time || it.photoTime))}</td>` +
        `<td>${escapeHtml(it.location || "")}</td>` +
        `</tr>`,
    )
    .join("");
  return `
    <section class="stats-block">
      <h3 class="stats-heading">${state.lang === "ja" ? "総覧" : "overview"} (${sorted.length})</h3>
      <div class="stats-table-wrap">
        <table class="stats-table stats-overview">
          <thead><tr>
            ${head("submitter", "contributor")}
            ${head("submitted", "submitted")}
            ${head("taken", "taken")}
            ${head("place", "place")}
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </section>`;
}

// 任务6：档案页统一分发器。5 个标签合并成一套：
//   time       —— fieldwork + contributed 合并，按拍摄时间分月，无时间的落到底部 unknown
//   place      —— fieldwork + contributed 合并进完整地址层级
//   type       —— 仅 fieldwork（几乎不变），all 下多一段可编辑说明文
//   statsFw    —— fieldwork 统计
//   statsContrib —— 投稿总览（走 #contributed-content）
function renderArchive() {
  if (!els.archiveContent) {
    return;
  }
  const mode = state.archiveMode;
  // Stats(投稿) 渲染进 #contributed-content，复用它已有的总览/排序处理器；
  // 其余渲染进 #archive-content。两个面板互斥显示。
  const useContributed = mode === "statsContrib";
  els.archiveContent.hidden = useContributed;
  if (els.contributedContent) {
    els.contributedContent.hidden = !useContributed;
  }
  syncArchiveControls();
  updateArchiveStatsCompact();

  if (useContributed) {
    renderArchiveSecondary([]);
    state.contributedMode = "stats";
    renderContributedArchive();
    return;
  }

  els.archiveContent.classList.remove("is-mobile-place");

  // Type / Stats(FW) 只看 fieldwork（作者自己拍的）。
  const fieldwork = state.umbrellas.filter((item) => item.submissionType !== "contributed");
  renderArchiveSecondary(fieldwork);

  if (mode === "statsFw") {
    renderStats();
    return;
  }

  if (mode === "type") {
    const sorted = sortArchiveItems(filterArchiveItems(fieldwork));
    // all → 总说明文（可在「文案編集」里改）；选了具体 type → 该 type 的说明文。
    const desc = state.archiveSubfilter === "all" ? TEXTS.typeAllIntro : TEXTS.typeDescriptions[state.archiveSubfilter];
    els.archiveContent.innerHTML = `
      ${renderTypeIntro(desc)}
      <div class="photo-grid">
        ${sorted.map((item) => renderPhotoCard(item)).join("")}
      </div>
    `;
    return;
  }

  // Time / Place 合并 fieldwork + contributed。
  const merged = state.umbrellas.slice();

  if (mode === "time") {
    const groups = groupMergedByMonth(merged, state.archiveOrder);
    els.archiveContent.innerHTML = groups.map((group) => renderArchivePlainGroup(group, "merged-time")).join("");
    bindArchivePlainGroupToggles(els.archiveContent, renderArchive);
    return;
  }

  // place（合并进完整层级）
  const groups = groupByPlace(merged);
  const mobilePlace = isMobileSheet();
  els.archiveContent.classList.toggle("is-mobile-place", mobilePlace);
  if (!mobilePlace) {
    renderArchivePlaceDesktop(groups, {
      root: els.archiveContent,
      selectedKeyName: "archivePlaceSelectedKey",
      collapsedKeyName: "archivePlaceCollapsedKeys",
      renderAgain: renderArchive,
    });
    return;
  }
  els.archiveContent.innerHTML = groups.map((group) => renderMobilePlaceGroup(group)).join("");
  bindMobilePlaceGroupToggles(els.archiveContent, renderArchive);
}

// 类型说明文渲染（all 总说明 / 单个 type 说明共用）。日语两端对齐、英语左对齐。
function renderTypeIntro(desc) {
  const paras = desc ? desc[state.lang] || desc.ja || desc.en || [] : [];
  if (!Array.isArray(paras) || !paras.length) {
    return "";
  }
  const justifyClass = state.lang === "ja" ? " is-justify" : "";
  return `<div class="archive-type-desc${justifyClass}">${paras.map((p) => `<p>${escapeHtml(p)}</p>`).join("")}</div>`;
}

// 任务6：Time 合并分组 —— fieldwork(ISO time) 和 contributed(宽松 time) 用同一个
// 宽松解析器分月；解析不出时间的统一落到底部「unknown」组（用户决定2）。
function groupMergedByMonth(items, order = "desc") {
  const groups = new Map();
  items.forEach((item) => {
    const parts = parseLooseDateParts(item.time || item.photoTime);
    const sortKey = parts ? `${parts.y}-${String(parts.mo).padStart(2, "0")}` : "unknown";
    const label = parts ? `${parts.y}/${String(parts.mo).padStart(2, "0")}` : "unknown";
    if (!groups.has(sortKey)) {
      groups.set(sortKey, { key: `mt-${sortKey}`, sortKey, label, items: [] });
    }
    groups.get(sortKey).items.push(item);
  });
  const arr = Array.from(groups.values());
  // unknown 永远排在最底部；其余按年月升/降序。
  arr.sort((a, b) => {
    if (a.sortKey === "unknown") return 1;
    if (b.sortKey === "unknown") return -1;
    return order === "asc" ? a.sortKey.localeCompare(b.sortKey) : b.sortKey.localeCompare(a.sortKey);
  });
  // 组内也按时间同向排序（unknown 组内保持原顺序）。
  arr.forEach((group) => {
    if (group.sortKey === "unknown") return;
    group.items.sort((a, b) => {
      const ka = looseDateKey(a.time || a.photoTime);
      const kb = looseDateKey(b.time || b.photoTime);
      return order === "asc" ? ka - kb : kb - ka;
    });
  });
  return arr;
}

function bindMobilePlaceGroupToggles(root, renderAgain) {
  root.querySelectorAll("[data-place-group-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.dataset.placeGroupToggle;
      if (state.archiveOpenPlaceGroups.has(key)) {
        state.archiveOpenPlaceGroups.delete(key);
      } else {
        state.archiveOpenPlaceGroups.add(key);
      }
      renderAgain();
    });
  });
}

function bindArchivePlainGroupToggles(root, renderAgain) {
  root.querySelectorAll("[data-plain-group-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.dataset.plainGroupToggle;
      if (state.archiveCollapsedGroups.has(key)) {
        state.archiveCollapsedGroups.delete(key);
      } else {
        state.archiveCollapsedGroups.add(key);
      }
      renderAgain();
    });
  });
}

function renderChevronIcon(expanded) {
  const path = expanded ? "m18 15-6-6-6 6" : "m6 9 6 6 6-6";
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${path}" /></svg>`;
}

function renderArchivePlaceDesktop(groups, options = {}) {
  const root = options.root || els.archiveContent;
  const selectedKeyName = options.selectedKeyName || "archivePlaceSelectedKey";
  const renderAgain = options.renderAgain || renderArchive;
  const orderedGroups = sortPlaceGroups(groups);
  const allGroup = {
    key: "all",
    label: "All",
    items: flattenPlaceGroups(orderedGroups),
  };
  const selected =
    state[selectedKeyName] === "all"
      ? allGroup
      : findPlaceGroupByKey(orderedGroups, state[selectedKeyName]) || allGroup;
  if (selected) {
    state[selectedKeyName] = selected.key;
  }
  // 右侧网格 HTML（选中「全部」时是分组网格，否则是单个地点网格）。
  const gridHTML = (sel) =>
    sel?.key === "all"
      ? renderArchivePlaceAllGrid(orderedGroups)
      : sel
        ? `
          <div class="archive-place-grid-head">
            <h3>${escapeHtml(sel.label)}</h3>
            <p>${sel.items.length} item</p>
          </div>
          <div class="photo-grid">${sel.items.map((item) => renderPhotoCard(item)).join("")}</div>
        `
        : "";
  const html = `
    <div class="archive-place-desktop ${orderedGroups.every((group) => !group.children?.length) ? "is-flat-tree" : ""}">
      <aside class="archive-place-tree" aria-label="place hierarchy">
        ${renderArchivePlaceTreeRow(allGroup, selected?.key, 0)}
        ${orderedGroups.map((group) => renderArchivePlaceTreeRow(group, selected?.key, 0)).join("")}
      </aside>
      <section class="archive-place-grid" aria-label="place records">
        ${gridHTML(selected)}
      </section>
    </div>
  `;
  if (options.append) {
    root.insertAdjacentHTML("beforeend", html);
  } else {
    root.innerHTML = html;
  }
  // 点地点筛选时只替换右侧网格 + 更新左侧高亮，不整块重渲染——否则
  // sticky 的地址树会重建、滚动条与页面都被顶回顶部（用户反馈的 bug）。
  const desktopRoot = root.querySelector(".archive-place-desktop");
  const gridSection = desktopRoot?.querySelector(".archive-place-grid");
  const syncPlaceTreeExpansion = (activeKey, toggleKey = "") => {
    if (!desktopRoot) return;
    const ancestorKeys = new Set();
    if (activeKey && activeKey !== "all") {
      // Expand the active node itself (if it has children) and all of its ancestors.
      let cur = desktopRoot.querySelector(`.archive-place-tree-row[data-row-key="${CSS.escape(activeKey)}"]`);
      while (cur) {
        const k = cur.dataset.rowKey;
        if (k) ancestorKeys.add(k);
        const parentBox = cur.parentElement?.closest?.(".archive-place-tree-children");
        cur = parentBox
          ? desktopRoot.querySelector(`.archive-place-tree-row[data-row-key="${CSS.escape(parentBox.dataset.childrenOf || "")}"]`)
          : null;
      }
    }
    desktopRoot.querySelectorAll(".archive-place-tree-children").forEach((box) => {
      const ownerKey = box.dataset.childrenOf || "";
      if (toggleKey && ownerKey === toggleKey) {
        box.hidden = !box.hidden;
      } else {
        box.hidden = !ancestorKeys.has(ownerKey);
      }
      const ownerRow = desktopRoot.querySelector(`.archive-place-tree-row[data-row-key="${CSS.escape(ownerKey)}"]`);
      ownerRow?.classList.toggle("is-expanded", !box.hidden);
    });
  };

  syncPlaceTreeExpansion(selected?.key);

  desktopRoot?.querySelectorAll("[data-place-desktop-key]").forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.dataset.placeDesktopKey;
      const isSame = state[selectedKeyName] === key;
      if (isSame) {
        if (key !== "all") syncPlaceTreeExpansion(key, key);
        return;
      }
      state[selectedKeyName] = key;
      const nextSelected =
        key === "all" ? allGroup : findPlaceGroupByKey(orderedGroups, key) || allGroup;
      if (gridSection) {
        gridSection.innerHTML = gridHTML(nextSelected);
        gridSection.scrollTop = 0;
      }
      desktopRoot.querySelectorAll(".archive-place-tree-row").forEach((row) => {
        const select = row.querySelector(".archive-place-tree-select");
        const active = select.dataset.placeDesktopKey === key;
        row.classList.toggle("is-active", active);
        select.setAttribute("aria-pressed", String(active));
      });
      syncPlaceTreeExpansion(key);
    });
  });
}

function renderArchivePlaceTreeRow(group, selectedKey, depth) {
  const active = group.key === selectedKey;
  const children = group.children || [];
  const childrenHtml = children.length
    ? `<div class="archive-place-tree-children" data-children-of="${escapeHtml(group.key)}" hidden>${children
        .map((child) => renderArchivePlaceTreeRow(child, selectedKey, depth + 1))
        .join("")}</div>`
    : "";
  return `
    <div class="archive-place-tree-row ${active ? "is-active" : ""}" data-row-key="${escapeHtml(group.key)}" data-depth="${depth}" style="--tree-depth:${depth}">
      <button class="archive-place-tree-select" data-place-desktop-key="${escapeHtml(group.key)}" type="button" aria-pressed="${active}">
        <span class="archive-place-tree-label">${escapeHtml(group.label)}</span>
        <span class="archive-place-tree-count">${group.items.length}</span>
      </button>
    </div>
    ${childrenHtml}
  `;
}

function renderArchivePlaceAllGrid(groups) {
  return groups
    .map(
      (group) => `
        <section class="archive-place-all-group">
          <div class="archive-place-grid-head">
            <h3>${escapeHtml(group.label)}</h3>
            <p>${group.items.length} item</p>
          </div>
          <div class="photo-grid">${group.items.map((item) => renderPhotoCard(item)).join("")}</div>
        </section>
      `,
    )
    .join("");
}

function placeGroupSortValue(label) {
  const order = ["Kyoto", "Chiba", "Tokyo"];
  const index = order.indexOf(label);
  if (index >= 0) return index;
  if (label === "Overseas") return 9000;
  if (label === "Unknown") return 9001;
  return 100 + String(label || "").localeCompare("~~~");
}

function sortPlaceGroups(groups) {
  return groups
    .map((group) => ({
      ...group,
      children: group.children ? sortPlaceGroups(group.children) : group.children,
    }))
    .sort(
      (a, b) =>
        placeGroupSortValue(a.label) - placeGroupSortValue(b.label) ||
        b.items.length - a.items.length ||
        String(a.label).localeCompare(String(b.label)),
    );
}

function flattenPlaceGroups(groups) {
  const seen = new Set();
  const items = [];
  const visit = (group) => {
    group.items.forEach((item) => {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        items.push(item);
      }
    });
  };
  groups.forEach(visit);
  return items;
}

function findPlaceGroupByKey(groups, key) {
  if (!key) return null;
  for (const group of groups) {
    if (group.key === key) return group;
    const child = findPlaceGroupByKey(group.children || [], key);
    if (child) return child;
  }
  return null;
}

function firstPlaceGroup(groups) {
  const first = groups[0];
  if (!first) return null;
  return first.children?.length ? firstPlaceGroup(first.children) : first;
}

function renderArchiveSecondary(items) {
  if (!els.archiveSecondary) {
    return;
  }

  if (state.archiveStatsCompact && (state.archiveMode === "statsFw" || state.archiveMode === "statsContrib")) {
    const statsOptions = [
      { mode: "statsFw", label: UI_TEXT.statsScopeOwn[state.lang] || "Fieldwork" },
      { mode: "statsContrib", label: UI_TEXT.statsScopeContributed[state.lang] || "Contributed" },
    ];
    els.archiveSecondary.hidden = false;
    els.archiveSecondary.innerHTML = statsOptions
      .map(
        (option) => `
          <button class="archive-subcontrol ${option.mode === state.archiveMode ? "is-active" : ""}" data-archive-stats-sub="${option.mode}" type="button" aria-pressed="${option.mode === state.archiveMode}">
            ${option.label}
          </button>
        `,
      )
      .join("");
    return;
  }

  if (state.archiveMode !== "type") {
    els.archiveSecondary.hidden = true;
    els.archiveSecondary.replaceChildren();
    return;
  }

  const field = "type";
  const counts = countByField(items, field);
  const options = [
    { key: "all", label: `all (${items.length})` },
    ...Array.from(counts.entries()).map(([key, count]) => ({ key, label: `${key} (${count})` })),
  ];

  els.archiveSecondary.hidden = false;
  els.archiveSecondary.innerHTML = options
    .map(
      (option) => `
        <button class="archive-subcontrol ${option.key === state.archiveSubfilter ? "is-active" : ""}" data-archive-subfilter="${option.key}" type="button">
          ${option.label}
        </button>
      `,
    )
    .join("");
}

function filterArchiveItems(items) {
  if (state.archiveMode !== "type" || state.archiveSubfilter === "all") {
    return items;
  }

  return items.filter((item) => item.type === state.archiveSubfilter);
}

function sortArchiveItems(items) {
  if (state.archiveMode === "time") {
    return sortByTime(items, state.archiveOrder);
  }

  if (state.archiveMode === "type") {
    return sortByCount(items, "type");
  }

  if (state.archiveMode === "place") {
    return sortByCount(items, "prefecture");
  }

  return [...items];
}

function sortByCount(items, field) {
  const counts = countByField(items, field);
  return items.toSorted((a, b) => {
    const countDelta = counts.get(b[field]) - counts.get(a[field]);
    if (countDelta !== 0) {
      return countDelta;
    }
    return String(a[field]).localeCompare(String(b[field]));
  });
}

function countByField(items, field) {
  const counts = new Map();
  items.forEach((item) => counts.set(item[field], (counts.get(item[field]) ?? 0) + 1));
  return new Map([...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
}

function renderArchivePlainGroup(group, scope = "archive") {
  const collapseKey = `${scope}:${group.key}`;
  const collapsed = state.archiveCollapsedGroups.has(collapseKey);
  return `
    <section class="archive-plain-group ${collapsed ? "is-collapsed" : ""}" data-group-key="${group.key}">
      <div class="archive-plain-group-header">
        <div>
          <h3>${group.label}</h3>
          <p>${group.items.length} item</p>
        </div>
        <button class="archive-plain-group-toggle" type="button" data-plain-group-toggle="${escapeHtml(collapseKey)}" aria-label="${collapsed ? "expand" : "collapse"}" aria-expanded="${!collapsed}">
          ${renderChevronIcon(!collapsed)}
        </button>
      </div>
      <div class="archive-plain-group-body">
        <div class="photo-grid">${group.items.map((item) => renderPhotoCard(item)).join("")}</div>
      </div>
    </section>
  `;
}

function renderArchiveGroup(group) {
  const collapsed = state.archiveCollapsedGroups.has(group.key);
  return `
    <section class="archive-group ${collapsed ? "is-collapsed" : ""}" data-group-key="${group.key}">
      <div class="archive-group-header">
        <div>
          <h3>${group.label}</h3>
          <p>${group.items.length} item</p>
        </div>
        <button class="archive-group-toggle" type="button" data-group-toggle="${group.key}" aria-label="${collapsed ? "expand" : "collapse"}">
          ${renderChevronIcon(!collapsed)}
        </button>
      </div>
      <div class="archive-group-body">
        ${group.children ? group.children.map((child) => renderArchiveGroup(child)).join("") : `<div class="photo-grid">${group.items.map((item) => renderPhotoCard(item)).join("")}</div>`}
      </div>
    </section>
  `;
}

function renderMobilePlaceGroup(group) {
  return buildMobilePlaceGroup(group).html;
}

function buildMobilePlaceGroup(group) {
  const open = state.archiveOpenPlaceGroups.has(group.key);
  const hasChildren = Array.isArray(group.children) && group.children.length > 0;
  const childNodes = hasChildren ? group.children.map((child) => buildMobilePlaceGroup(child)) : [];
  const childPreviewIds = new Set(childNodes.flatMap((child) => child.previewIds));
  const previewItems = pickPlacePreviewItems(group.items, group.key, childPreviewIds);
  const previewIds = previewItems.map((item) => item.id);
  const previews = previewItems.map((item) => renderPlacePreviewThumb(item)).join("");
  const body = hasChildren
    ? childNodes.map((child) => child.html).join("")
    : `<div class="photo-grid">${group.items.map((item) => renderPhotoCard(item)).join("")}</div>`;
  return {
    previewIds,
    html: `
    <section class="archive-place-node ${open ? "is-open" : ""}" data-place-group-key="${escapeHtml(group.key)}">
      <button class="archive-place-row" type="button" data-place-group-toggle="${escapeHtml(group.key)}" aria-expanded="${open}">
        <span class="archive-place-main">
          <span class="archive-place-title">${escapeHtml(group.label)}</span>
          <span class="archive-place-count">${group.items.length} item</span>
        </span>
        <span class="archive-place-preview" aria-hidden="true">${previews}</span>
        ${renderChevronIcon(open)}
      </button>
      <div class="archive-place-body">
        ${body}
      </div>
    </section>
  `,
  };
}

function renderPlacePreviewThumb(item) {
  const media = item.media?.[0];
  const src = media?.thumb || media?.src || item.image || "";
  return src ? `<img src="${escapeHtml(src)}" alt="" loading="lazy" />` : "<span></span>";
}

function stableHash(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function pickPlacePreviewItems(items, key, excludedIds = new Set()) {
  const ranked = items.toSorted((a, b) => {
    const aHash = stableHash(`${key}:${a.id}`);
    const bHash = stableHash(`${key}:${b.id}`);
    return aHash - bHash || a.id.localeCompare(b.id);
  });
  const picked = ranked.filter((item) => !excludedIds.has(item.id)).slice(0, 3);
  if (picked.length >= 3) {
    return picked;
  }
  for (const item of ranked) {
    if (picked.some((pickedItem) => pickedItem.id === item.id)) continue;
    picked.push(item);
    if (picked.length >= 3) break;
  }
  return picked;
}

// Small inline logos shown on the corner of an archive card.
// 卡片角标图标（Lucide）：多图 images / 插图 pencil-sparkles / 有文本 letter-text / 有视频 video。
const CARD_ICON_MULTI =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 11-1.296-1.296a2.4 2.4 0 0 0-3.408 0L11 16"/><path d="M4 8a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2"/><circle cx="13" cy="7" r="1" fill="currentColor"/><rect x="8" y="2" width="14" height="14" rx="2"/></svg>';
const CARD_ICON_ILLUSTRATION =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3H8"/><path d="m15.007 5.008 3.987 3.986"/><path d="M20 15v4"/><path d="M21.174 6.813a2.82 2.82 0 0 0-3.986-3.987L3.842 16.175a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="M22 17h-4"/><path d="M4 5v4"/><path d="M6 7H2"/><path d="M9 2v2"/></svg>';
const CARD_ICON_TEXT =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5h6"/><path d="M15 12h6"/><path d="M3 19h18"/><path d="m3 12 3.553-7.724a.5.5 0 0 1 .894 0L11 12"/><path d="M3.92 10h6.16"/></svg>';
// 用户: shown on a card's bottom-right corner when the record has a video.
const CARD_ICON_VIDEO =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/></svg>';

// A record "has text" if any of its content blocks is a non-empty paragraph
// (blocks store {ja,en}); fall back to the legacy joined story string.
function recordHasText(item) {
  const blocks = Array.isArray(item.blocks) ? item.blocks : [];
  const hasBlockText = blocks.some((b) => {
    if (b.type !== "text") {
      return false;
    }
    return typeof b.text === "object" ? Boolean(b.text?.ja || b.text?.en) : Boolean(String(b.text || "").trim());
  });
  return hasBlockText || Boolean((item.story || "").trim());
}

// Archive card: just the photo + id(+title) and corner logos. No address/time/
// status/colour text (that lives on the detail page now).
function renderPhotoCard(item) {
  const media = item.media || [];
  const extraPhotos = media.filter((m) => m.role !== "primary" && !isVideoFile(m.file) && m.showBorder !== false).length;
  const hasIllustration = media.some((m) => m.role !== "primary" && !isVideoFile(m.file) && m.showBorder === false);

  const badges = [];
  if (extraPhotos > 0) {
    badges.push(`<span class="card-badge" title="多图">${CARD_ICON_MULTI}</span>`);
  }
  if (hasIllustration) {
    badges.push(`<span class="card-badge" title="插图">${CARD_ICON_ILLUSTRATION}</span>`);
  }
  if (recordHasText(item)) {
    badges.push(`<span class="card-badge" title="有文本">${CARD_ICON_TEXT}</span>`);
  }
  // 用户: a video logo when the record carries a video clip.
  if (media.some((m) => isVideoFile(m.file))) {
    badges.push(`<span class="card-badge" title="有视频">${CARD_ICON_VIDEO}</span>`);
  }

  const cardTitle = localize(item.title);
  const titleHtml = cardTitle ? `<span class="card-title">${escapeHtml(cardTitle)}</span>` : "";
  const pendingJump = isMobileSheet() && state.mobileArchivePendingCardId === item.id;
  const tapHint = archiveTapHintText();
  // 用户 T5 (v122): a red dot on cards flagged 待改 (editFlag). Internal reminder, so
  // it only shows in edit mode — the same rule as the map markers' 待改 colouring.
  const flagDot = state.editMode && item.editFlag ? `<span class="card-flag-dot" title="待改（这个标点后续需要修改）"></span>` : "";
  // 任务6：合并档案里，投稿伞的卡片左上角打一个标记（与详情页 ID 左上角同一枚 icon）。
  const contributedMark =
    item.submissionType === "contributed"
      ? `<span class="card-contributed" role="img" aria-label="contributed" title="投稿"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/><path d="m16 19 2 2 4-4"/></svg></span>`
      : "";

  return `
    <article class="photo-card ${pendingJump ? "is-mobile-card-pending" : ""}" data-id="${escapeHtml(item.id)}">
      <div class="card-photo">
        <img src="${item.thumb}" alt="${escapeHtml(displayUmbrellaId(item))}" loading="lazy" decoding="async" />
        <span class="card-tap-hint">${tapHint}</span>
        ${contributedMark}
        ${flagDot}
        ${badges.length ? `<div class="card-badges">${badges.join("")}</div>` : ""}
      </div>
      <div class="card-bar">
        <span class="card-id">${escapeHtml(displayUmbrellaId(item))}</span>
        ${titleHtml}
      </div>
    </article>
  `;
}

function hasCoordinates(item) {
  return Number.isFinite(Number(item.coordinates?.lat)) && Number.isFinite(Number(item.coordinates?.lng));
}

function formatCategoryType(item) {
  if (item.category && item.categoryGroup) {
    return `${item.category}(${item.categoryGroup})`;
  }

  return item.category || item.categoryGroup || item.type || "";
}

function formatInformationType(item) {
  if (item.umbrellaType) {
    return item.umbrellaType;
  }
  // Show the actual folder name, e.g. "transit(place)".
  const category = item.category || "";
  if (category && item.categoryGroup) {
    return `${category}(${item.categoryGroup})`;
  }

  return category || item.categoryGroup || item.type || "";
}

function normalizeLocationLevels(levels) {
  // "unknown" 是保存值（"这级已知、下面不确定"），照常存进 record；但对外**不显示**。
  // 这里是所有展示用地址的正规化入口，直接把 unknown 过滤掉（编辑器复原读的是 raw，不受影响）。
  return Array.isArray(levels)
    ? levels
        .map((level) => String(level || "").trim())
        .filter((level) => level && level.toLowerCase() !== "unknown")
        .slice(0, 3)
    : [];
}

function formatLocationLevels(levels) {
  return normalizeLocationLevels(levels).join(", ");
}

// Expand the per-umbrella units to match the count, applying the rule
// "if only row 1 is filled, the other rows copy row 1".
function applyUnitInheritance(count, units) {
  const n = Number(count);
  if (!Number.isInteger(n) || n < 1) {
    return [];
  }
  const base = Array.isArray(units) ? units : [];
  const first = base[0] || { color: "", colorDetail: "", kind: "" };
  const result = [];
  for (let i = 0; i < n; i += 1) {
    const unit = base[i] || {};
    const isEmpty = !unit.color && !unit.kind;
    result.push(
      isEmpty && i > 0
        ? { color: first.color || "", colorDetail: first.colorDetail || "", kind: first.kind || "" }
        : { color: unit.color || "", colorDetail: unit.colorDetail || "", kind: unit.kind || "" },
    );
  }
  return result;
}

// One umbrella's wording, e.g. "blue long umbrella".
function describeUnit(unit) {
  let colorWord = "";
  if (COLOR_NEEDS_DETAIL.has(unit.color)) {
    colorWord = String(unit.colorDetail || "").trim() || unit.color;
  } else if (unit.color === "transparent" || unit.color === "translucent") {
    colorWord = unit.color;
  }
  return [colorWord, unit.kind || ""].filter(Boolean).join(" ").trim();
}

// The final "object" text combining count + units, e.g. "two blue long umbrella".
function buildObjectText(count, units) {
  if (count === "unknown") {
    return "";
  }
  return buildObjectGroups(count, units).join(", ");
}

// Each distinct umbrella description as its own line (for the detail page).
// Identical ones are grouped with a count word (2+); "one" is never shown.
function buildObjectGroups(count, units) {
  if (count === "unknown") {
    return [];
  }
  const list = applyUnitInheritance(count, units);
  if (!list.length) {
    return [];
  }
  const words = list.map(describeUnit).filter(Boolean);
  if (!words.length) {
    return [];
  }
  const groups = [];
  words.forEach((word) => {
    const existing = groups.find((group) => group.word === word);
    if (existing) {
      existing.count += 1;
    } else {
      groups.push({ word, count: 1 });
    }
  });
  return groups.map((group) => {
    const num = group.count >= 2 ? COUNT_WORDS[group.count] || String(group.count) : "";
    return [num, group.word].filter(Boolean).join(" ");
  });
}

// One line per umbrella that has a status (its statuses joined). Identical
// lines collapse into one (so "all the same" shows a single line).
function statusLinesFromUnits(units) {
  const lines = (Array.isArray(units) ? units : [])
    .map((unit) => {
      const list = Array.isArray(unit.status) ? unit.status : [];
      return list
        .map((value) => (value === "other" ? String(unit.statusOther || "").trim() || "other" : value))
        .filter(Boolean)
        .join(", ");
    })
    .filter(Boolean);
  return [...new Set(lines)];
}

// Aggregate the distinct statuses across all umbrellas for the display line.
function statusTextFromUnits(units) {
  const all = [];
  (Array.isArray(units) ? units : []).forEach((unit) => {
    (Array.isArray(unit.status) ? unit.status : []).forEach((value) => {
      const text = value === "other" ? String(unit.statusOther || "").trim() || "other" : value;
      if (text && !all.includes(text)) {
        all.push(text);
      }
    });
  });
  return all.join(", ");
}

function getTimeValue(item) {
  const value = new Date(item.time).getTime();
  return Number.isFinite(value) ? value : -Infinity;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function sortByTime(items, order) {
  return items.toSorted((a, b) => {
    const delta = getTimeValue(a) - getTimeValue(b);
    return order === "asc" ? delta : -delta;
  });
}

// Group by the address hierarchy: prefecture (level 0) → city (1) → ward (2),
// nesting one level deeper only where records actually have that level.
function groupByPlace(items) {
  function buildLevel(list, depth, parentKey = "place") {
    const groups = new Map();
    list.forEach((item) => {
      const levels = Array.isArray(item.locationLevels) ? item.locationLevels : [];
      const label = levels[depth] || (depth === 0 ? "Unknown" : "");
      const key = `${parentKey}/lvl${depth}-${label || "unknown"}`;
      if (!groups.has(key)) {
        groups.set(key, { key, label: label || "Unknown", items: [] });
      }
      groups.get(key).items.push(item);
    });
    const ordered = Array.from(groups.values()).sort(
      (a, b) => b.items.length - a.items.length || a.label.localeCompare(b.label),
    );
    return ordered.map((group) => {
      const hasDeeper = group.items.some(
        (item) => (Array.isArray(item.locationLevels) ? item.locationLevels.length : 0) > depth + 1,
      );
      return hasDeeper ? { ...group, children: buildLevel(group.items, depth + 1, group.key) } : group;
    });
  }
  return buildLevel(items, 0);
}

// Switch the top tabs over to the map view (used when jumping from Archive).
function switchToMapView() {
  els.tabs.forEach((tab) => tab.classList.toggle("is-active", tab.dataset.view === "map"));
  els.views.forEach((section) => section.classList.toggle("is-active", section.id === "map-view"));
  document.body.classList.add("view-map");
  syncTopbarCollapse();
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
    openEditor(id);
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
    collapseListPanel();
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

// ── 手机端底部抽屉手势（v159 第2阶段，推倒重写）──────────────────────────────
// 两个吸附档：peek（半开，露出上方地图/清晰圆）↔ full（顶到导航栏下方读长文）。
// · peek 向上拖 → 升到 full；full 顶部向下拖 → 回到 peek。
// · peek 向下拖超过「较大」阈值 → 退出聚焦、取消选中标点；不够则回弹。
// · 拖动/缩放地图时抽屉整体收起（is-focus-map-active），靠「展开」胶囊叫回。
function isMobileSheet() {
  return mobileSheetQuery.matches;
}

// 任务2 方案A：把「触摸交互」和「屏幕宽度」拆成两条独立判断。
// isMobileSheet() 只管布局（窄屏=底部抽屉，宽屏=侧栏）；isTouchDevice() 管交互
// （有没有鼠标 hover / 要不要准星 / 整屏轻触）。平板横屏 = 宽屏布局 + 触摸交互，
// 靠这两个分开判断才不会被当成纯桌面。
function isTouchDevice() {
  return window.matchMedia("(pointer: coarse)").matches;
}

// 任务2 方案A：只有内容在 peek 档就溢出（放不下）时，才允许向上拖/点开到全屏；
// 短内容（is-focus-short，peek 已能看全）就固定 peek 一档，避免拖出一片空白。
function sheetCanExpand() {
  if (els.focusScroll && els.focusScroll.scrollHeight > sheetMetrics().peekPx + 4) {
    return true;
  }
  return !els.focusPanel?.classList.contains("is-focus-short");
}

// peek/full 两档的实际像素高度（和 CSS 变量保持一致：JS 把它们写进面板内联变量，
// CSS 直接 var() 引用，保证拖动数值和静止档位不会对不上）。
function sheetMetrics() {
  const vh = window.innerHeight;
  const focusTop = isMobileSheet() ? 72 : Math.min(120, Math.max(84, vh * 0.11));
  const bottomGap = 28; // 面板 bottom:28px
  const peekPx = Math.round(vh * 0.35); // 抽屉半开约占屏幕下方 35%
  const fullPx = Math.round(vh - focusTop - bottomGap);
  return { peekPx, fullPx: Math.max(fullPx, peekPx), peekTop: vh - bottomGap - peekPx };
}

function updateSheetMetrics() {
  if (!els.focusPanel) return;
  const { peekPx, fullPx } = sheetMetrics();
  els.focusPanel.style.setProperty("--sheet-peek", `${peekPx}px`);
  els.focusPanel.style.setProperty("--sheet-full", `${fullPx}px`);
  setSheetBottomFadeForHeight(els.focusPanel.classList.contains("is-sheet-full") ? fullPx : peekPx, { peekPx, fullPx });
}

function sheetProgressForHeight(height, metrics = sheetMetrics()) {
  const { peekPx, fullPx } = metrics;
  const span = Math.max(1, fullPx - peekPx);
  return Math.max(0, Math.min(1, (height - peekPx) / span));
}

function sheetBottomFadePxForHeight(_height, metrics = sheetMetrics()) {
  const { peekPx } = metrics;
  return Math.round(peekPx * 0.3);
}

function setSheetBottomFadeForHeight(height, metrics) {
  const fadePx = sheetBottomFadePxForHeight(height, metrics);
  els.focusPanel?.style.setProperty("--sheet-bottom-fade", `${fadePx}px`);
  els.focusPanel?.style.setProperty("--sheet-bottom-fade-50", `${Math.round(fadePx * 0.5)}px`);
  els.focusPanel?.style.setProperty("--sheet-bottom-fade-5", `${Math.round(fadePx * 0.05)}px`);
}

function setSheetChromeProgress(progress) {
  document.body.style.setProperty("--focus-sheet-progress", String(Math.max(0, Math.min(1, progress))));
}

function setFocusSheetRaised(isRaised) {
  els.mapView?.classList.toggle("is-focus-sheet-raised", Boolean(isRaised));
  document.body.classList.toggle("is-focus-sheet-raised", Boolean(isRaised && isMobileSheet()));
}

function focusClearCircleCoveredByImage() {
  if (!isMobileSheet()) {
    return false;
  }
  if (els.focusPanel?.classList.contains("is-sheet-full")) {
    return true;
  }
  if (!els.focusImageFrame) return false;
  const focusY = getFocusTargetScreenPoint().y;
  const radiusRaw = getComputedStyle(els.focusBlur || document.documentElement).getPropertyValue("--fb-radius");
  const radius = Number.parseFloat(radiusRaw) || 114;
  const imageTop = els.focusImageFrame.getBoundingClientRect().top;
  return imageTop <= focusY - radius;
}

function syncFocusSheetRaisedByImage() {
  setFocusSheetRaised(focusClearCircleCoveredByImage());
}

let sheetScrollHintTimer = 0;

// 设定静止档位（清掉拖动时的内联 height/transform/opacity，让 CSS 过渡接管）。
function setSheetState(next) {
  const panel = els.focusPanel;
  if (!panel) return;
  const returningFromFadedDrag = next === "peek" && panel.style.opacity && panel.style.opacity !== "1";
  if (returningFromFadedDrag) {
    panel.classList.add("is-sheet-returning");
  }
  panel.classList.remove("is-sheet-dragging", "is-sheet-exiting");
  panel.style.height = "";
  panel.style.transform = "";
  panel.style.opacity = "";
  const metrics = sheetMetrics();
  setSheetBottomFadeForHeight(next === "full" ? metrics.fullPx : metrics.peekPx, metrics);
  setSheetChromeProgress(next === "full" ? 1 : 0);
  panel.classList.toggle("is-sheet-full", next === "full");
  syncFocusMapInteractionLock();
  if (next === "full") {
    requestAnimationFrame(syncFocusSheetRaisedByImage);
  } else {
    setFocusSheetRaised(false);
  }
  if (returningFromFadedDrag) {
    window.setTimeout(() => panel.classList.remove("is-sheet-returning"), sheetTuning.sheetSnapMs + 80);
  }
  requestAnimationFrame(updateFocusScrollHint);
  window.clearTimeout(sheetScrollHintTimer);
  sheetScrollHintTimer = window.setTimeout(updateFocusScrollHint, sheetTuning.sheetSnapMs + 40);
}

// 向下拖多少像素才算“要退出”——按屏高比例（可调，sheetExitRatio），且不小于 150px。
function sheetExitDistance() {
  return Math.max(150, Math.round(window.innerHeight * sheetTuning.sheetExitRatio));
}

function setupSheetGestures() {
  const panel = els.focusPanel;
  if (!panel) return;
  if (els.focusScroll && typeof ResizeObserver === "function") {
    const scrollHintObserver = new ResizeObserver(() => {
      updateFocusScrollHint();
    });
    scrollHintObserver.observe(els.focusScroll);
  }
  let s = null;

  panel.addEventListener(
    "touchstart",
    (event) => {
      if (!isMobileSheet()) return;
      if (event.touches.length !== 1) return;
      // 放大灯箱、地图收起态各有各的交互，这里不接管。
      if (panel.classList.contains("is-expanded")) return;
      if (els.mapView?.classList.contains("is-focus-map-active")) return;
      const touch = event.touches[0];
      s = {
        startX: touch.clientX,
        startY: touch.clientY,
        dy: 0,
        startFull: panel.classList.contains("is-sheet-full"),
        scrollTop: els.focusScroll ? els.focusScroll.scrollTop : 0,
        mode: null, // null → 未定；'sheet' → 抽屉手势；'native' → 交给内容滚动
        // 任务6 惯性：记录手指瞬时竖直速度（px/ms，下为正），松手时折算成额外位移。
        lastY: touch.clientY,
        lastT: performance.now(),
        vy: 0,
      };
      state.sheetJustDragged = false;
    },
    { passive: true },
  );

  panel.addEventListener(
    "touchmove",
    (event) => {
      if (!s) return;
      const touch = event.touches[0];
      const dx = touch.clientX - s.startX;
      const dy = touch.clientY - s.startY;
      s.dy = dy;

      // 任务6 惯性：更新瞬时速度（指数平滑，避免最后一帧抖动主导）。
      const now = performance.now();
      const dt = now - s.lastT;
      if (dt > 0) {
        const inst = (touch.clientY - s.lastY) / dt;
        s.vy = s.vy * 0.4 + inst * 0.6;
        s.lastY = touch.clientY;
        s.lastT = now;
      }

      if (s.mode === null) {
        if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
        if (Math.abs(dx) > Math.abs(dy)) {
          s.mode = "native"; // 横向滑动（如切图）不归抽屉管
          return;
        }
        if (s.startFull) {
          // 全屏档：只有内容已在顶部、且向下拖，才收抽屉；否则让文章正常滚动。
          s.mode = dy > 0 && s.scrollTop <= 0 ? "sheet" : "native";
        } else if (!sheetCanExpand()) {
          // 半开 + 短内容：无处可展开。只允许下拖退出；一旦先下拖进入退出手势，
          // 中途再反向上滑也只能回弹到 peek，不能展开出空白。
          s.mode = dy > 0 ? "sheet" : "native";
          s.lockPeek = true;
        } else {
          s.mode = "sheet"; // 半开档：上拖=展开，下拖=退出
        }
        if (s.mode === "sheet") {
          panel.classList.add("is-sheet-dragging");
          state.sheetJustDragged = true;
        }
      }

      if (s.mode === "sheet") {
        event.preventDefault();
        applySheetDrag(s, dy);
      }
    },
    { passive: false },
  );

  const finish = (event) => {
    if (!s) return;
    if (s.mode === "sheet") {
      if (event.type === "touchcancel") setSheetState(s.startFull ? "full" : "peek");
      else releaseSheetDrag(s);
    }
    s = null;
  };
  panel.addEventListener("touchend", finish);
  panel.addEventListener("touchcancel", finish);
}

function setupMobileListPanelPullToCollapse() {
  const panel = els.listPanel;
  if (!panel) return;
  let s = null;

  panel.addEventListener(
    "touchstart",
    (event) => {
      if (!isMobileSheet()) return;
      if (event.touches.length !== 1) return;
      if (els.mapView?.classList.contains("is-list-collapsed")) return;
      if (event.target.closest?.("input, textarea, select, button, a")) return;
      const touch = event.touches[0];
      s = {
        startY: touch.clientY,
        dy: 0,
        dragging: false,
        lastY: touch.clientY,
        lastT: performance.now(),
        vy: 0,
      };
    },
    { passive: true },
  );

  panel.addEventListener(
    "touchmove",
    (event) => {
      if (!s || event.touches.length !== 1) return;
      if (panel.scrollTop > 0 && !s.dragging) {
        s = null;
        return;
      }
      const touch = event.touches[0];
      const dy = touch.clientY - s.startY;
      s.dy = dy;
      const now = performance.now();
      const dt = now - s.lastT;
      if (dt > 0) {
        const inst = (touch.clientY - s.lastY) / dt;
        s.vy = s.vy * 0.4 + inst * 0.6;
        s.lastY = touch.clientY;
        s.lastT = now;
      }
      if (dy <= 0 && !s.dragging) return;
      if (dy > 8 && !s.dragging) {
        s.dragging = true;
        panel.classList.add("is-list-dragging");
      }
      if (!s.dragging) return;
      event.preventDefault();
      const d = Math.max(0, dy * 0.86);
      const exit = Math.max(96, panel.clientHeight * 0.24);
      panel.style.transform = `translateY(${d}px)`;
      panel.style.opacity = String(Math.max(0.36, 1 - d / (exit * 1.8)));
    },
    { passive: false },
  );

  const finish = () => {
    if (!s) return;
    if (s.dragging) {
      const effectiveDy = (s.dy + s.vy * 180) * 0.86;
      const exit = Math.max(96, panel.clientHeight * 0.24);
      if (effectiveDy > exit) {
        animateListPanelExit();
      } else {
        resetListPanelDrag();
      }
    }
    s = null;
  };
  panel.addEventListener("touchend", finish);
  panel.addEventListener("touchcancel", finish);
}

function resetListPanelDrag() {
  const panel = els.listPanel;
  if (!panel) return;
  panel.classList.remove("is-list-dragging");
  panel.style.transform = "";
  panel.style.opacity = "";
}

function animateListPanelExit() {
  const panel = els.listPanel;
  if (!panel) return;
  panel.classList.remove("is-list-dragging");
  panel.classList.add("is-list-exiting");
  panel.style.transform = "translateY(calc(100% + 24px))";
  panel.style.opacity = "0";
  window.setTimeout(() => {
    collapseListPanel();
    panel.classList.remove("is-list-exiting");
    panel.style.transform = "";
    panel.style.opacity = "";
  }, 300);
}

function applySheetDrag(s, dy) {
  const panel = els.focusPanel;
  const metrics = sheetMetrics();
  const { peekPx, fullPx } = metrics;
  // 任务6 跟手系数：面板实际位移 = 手指位移 × sheetFollow（1=1:1，<1 更“沉”、>1 更“轻”）。
  const d = dy * sheetTuning.sheetFollow;
  if (s.startFull) {
    // 全屏向下拖 → 高度从 full 缩向 peek（拖到 peek 就到底）。
    const h = Math.max(peekPx, Math.min(fullPx, fullPx - d));
    panel.style.height = `${h}px`;
    setSheetBottomFadeForHeight(h, metrics);
    setSheetChromeProgress(sheetProgressForHeight(h, metrics));
    syncFocusSheetRaisedByImage();
    panel.style.transform = "translateY(0)";
    panel.style.opacity = "1";
    return;
  }
  if (d < 0 && !s.lockPeek) {
    // 半开向上拖 → 高度从 peek 升向 full。
    const h = Math.max(peekPx, Math.min(fullPx, peekPx - d));
    panel.style.height = `${h}px`;
    setSheetBottomFadeForHeight(h, metrics);
    setSheetChromeProgress(sheetProgressForHeight(h, metrics));
    syncFocusSheetRaisedByImage();
    panel.style.transform = "translateY(0)";
    panel.style.opacity = "1";
  } else {
    // 半开向下拖 → 整个抽屉跟手下移并渐隐（松手看幅度决定退出/回弹）。
    setFocusSheetRaised(false);
    const exit = sheetExitDistance();
    const floor = sheetTuning.sheetExitFade;
    panel.style.height = `${peekPx}px`;
    setSheetBottomFadeForHeight(peekPx, metrics);
    setSheetChromeProgress(0);
    panel.style.transform = `translateY(${d}px)`;
    panel.style.opacity = String(Math.max(floor, 1 - d / (exit * 1.6)));
  }
}

function releaseSheetDrag(s) {
  const { peekPx, fullPx } = sheetMetrics();
  const snap = (fullPx - peekPx) * sheetTuning.sheetSnapRatio; // 跨过这段行程才换档，否则回弹
  // 任务6 惯性：把松手时的速度折算成额外位移（vy px/ms × sheetInertia ms），再乘跟手系数，
  // 于是“快速一甩”即使拖得不远也能换档/退出；sheetInertia=0 就退回“纯看拖动距离”。
  const effDy = (s.dy + s.vy * sheetTuning.sheetInertia) * sheetTuning.sheetFollow;

  if (!s.startFull && effDy > sheetExitDistance() && (s.lockPeek || s.dy >= 0)) {
    animateSheetExit();
    return;
  }

  const nextFull = s.startFull ? effDy <= snap : !s.lockPeek && s.dy < 0 && -effDy > snap;
  setSheetState(nextFull ? "full" : "peek");
  // A short flick may snap via inertia, but the hint still needs a deliberate pull.
  if (nextFull !== s.startFull && Math.abs(s.dy) >= 30) hideMobileFocusGestureTip();
}

// 退出动画：抽屉滑出屏幕底部并淡出，收尾时真正关闭聚焦（等同 Back to map）。
// 滑出时长可调（sheetExitMs / CSS --sheet-exit-ms），这里的 setTimeout 与它保持一致。
function animateSheetExit() {
  hideMobileFocusGestureTip();
  const panel = els.focusPanel;
  panel.classList.remove("is-sheet-dragging");
  panel.classList.add("is-sheet-exiting");
  panel.style.transform = "translateY(110%)";
  panel.style.opacity = "0";
  window.setTimeout(() => {
    setSheetState("peek");
    closeFocusMode({ resetZoom: true });
  }, sheetTuning.sheetExitMs);
}

function closeFocusMode(options = {}) {
  stopMarkerGroupFocus();
  cancelFocusCameraAnimation();

  const item = state.umbrellas.find((entry) => entry.id === state.focusMarkerId || entry.id === state.selectedId);
  if (options.resetZoom && state.googleReady && item && hasCoordinates(item)) {
    zoomToDefaultAroundMarker(item);
  }

  state.focusPositionedId = null;
  state.focusMarkerId = null;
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
  if (state.focusImageReadyFrame) {
    cancelAnimationFrame(state.focusImageReadyFrame);
    state.focusImageReadyFrame = 0;
  }
  els.focusImageFrame?.classList.remove("is-cover-reserved");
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
  state.expandedIndex = Math.min(Math.max(index, 0), list.length - 1);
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
  // 先显示 1280 网页版（详情页多半已缓存，秒开），随后后台下原图渐进式替换。
  cancelHiresUpgrade();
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
  upgradeExpandedToOriginal(media);
}

// 渐进式高清：放大后先显示网页版(src)，后台用 XHR 下原图(original)，边下边走左下角
// 胶囊进度条；下完淡入替换。用户 2026-07-03 定的四条：中断/静默失败/跳过近同尺寸/最短显示。
function upgradeExpandedToOriginal(media) {
  cancelHiresUpgrade();
  const img = els.focusImage;
  const bar = els.focusHiresBar;
  if (!img || !media || isVideoFile(media.file)) {
    return;
  }
  const original = media.original;
  // 细节3：原图就是网页版 / 没有原图 → 不用升级。
  if (!original || original === media.src) {
    return;
  }
  const token = (state.hiresToken = (state.hiresToken || 0) + 1);
  const startedAt = performance.now();
  if (bar) {
    bar.classList.remove("is-done");
    bar.classList.add("is-active");
    setHiresProgress(0);
  }
  const xhr = new XMLHttpRequest();
  state.hiresXhr = xhr;
  xhr.open("GET", original, true);
  xhr.responseType = "blob";
  xhr.onprogress = (e) => {
    if (token === state.hiresToken && e.lengthComputable) {
      setHiresProgress(e.loaded / e.total);
    }
  };
  xhr.onload = () => {
    if (token !== state.hiresToken) {
      return;
    }
    state.hiresXhr = null;
    if (xhr.status < 200 || xhr.status >= 300 || !xhr.response) {
      finishHiresBar(bar, false); // 细节2：静默失败，继续显示网页版
      return;
    }
    setHiresProgress(1);
    const url = URL.createObjectURL(xhr.response);
    const pre = new Image();
    pre.onload = () => {
      if (token !== state.hiresToken) {
        URL.revokeObjectURL(url);
        return;
      }
      // 细节4：即使秒到 100%（缓存命中），也让胶囊至少显示 ~320ms 再淡出、再换图。
      const wait = Math.max(0, 320 - (performance.now() - startedAt));
      state.hiresTimer = window.setTimeout(() => {
        state.hiresTimer = null;
        if (token !== state.hiresToken) {
          URL.revokeObjectURL(url);
          return;
        }
        // 换成已解码好的原图 → 无空帧；再补一个轻淡入表示「变清晰了」。
        img.src = url;
        img.animate?.([{ opacity: 0.35 }, { opacity: 1 }], { duration: 320, easing: "ease-out" });
        if (state.hiresObjectUrl) {
          URL.revokeObjectURL(state.hiresObjectUrl);
        }
        state.hiresObjectUrl = url;
        finishHiresBar(bar, true);
      }, wait);
    };
    pre.onerror = () => {
      URL.revokeObjectURL(url);
      finishHiresBar(bar, false);
    };
    pre.src = url;
  };
  xhr.onerror = () => {
    if (token === state.hiresToken) {
      state.hiresXhr = null;
      finishHiresBar(bar, false);
    }
  };
  xhr.send();
}

function setHiresProgress(ratio) {
  const clamped = Math.max(0, Math.min(1, ratio));
  els.focusHiresBar?.style.setProperty("--hires-progress", String(clamped));
}

// 进度条收尾：done=true 走满再淡出；done=false（失败）直接淡出。
function finishHiresBar(bar, done) {
  if (!bar) {
    return;
  }
  if (done) {
    setHiresProgress(1);
  }
  bar.classList.remove("is-active");
  bar.classList.toggle("is-done", Boolean(done));
}

// 取消/清理正在进行的高清升级（切图、关闭、重开时调用）。递增 token 让回调作废。
function cancelHiresUpgrade() {
  state.hiresToken = (state.hiresToken || 0) + 1;
  if (state.hiresXhr) {
    state.hiresXhr.abort(); // 细节1：切图/关闭立刻中断下载，不浪费流量
    state.hiresXhr = null;
  }
  if (state.hiresTimer) {
    window.clearTimeout(state.hiresTimer);
    state.hiresTimer = null;
  }
  if (state.hiresObjectUrl) {
    URL.revokeObjectURL(state.hiresObjectUrl);
    state.hiresObjectUrl = null;
  }
  if (els.focusHiresBar) {
    els.focusHiresBar.classList.remove("is-active", "is-done");
    setHiresProgress(0);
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
  if (window.matchMedia("(max-width: 820px)").matches) {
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
    panel.classList.add("is-collapsing");
    state.collapseTimer = window.setTimeout(() => {
      state.collapseTimer = null;
      finalizeCloseExpanded(true, viewedMedia);
    }, 200);
    return;
  }
  if (state.collapseTimer) {
    window.clearTimeout(state.collapseTimer);
    state.collapseTimer = null;
  }
  finalizeCloseExpanded(wasExpanded, viewedMedia);
}

function finalizeCloseExpanded(wasExpanded, viewedMedia) {
  cancelHiresUpgrade(); // 中断没下完的原图 + 撤销 blob（下方会把封面 src 还原成网页版）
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
  // Drop any in-flight FLIP transform/transition so the panel returns cleanly.
  if (els.focusPanel) {
    els.focusPanel.style.transition = "";
    els.focusPanel.style.transform = "";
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
  if (wasExpanded && viewedMedia) {
    scrollDetailToMedia(viewedMedia);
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
  const maxWidth = window.innerWidth * (window.matchMedia("(max-width: 820px)").matches ? 0.86 : 0.8);
  const maxHeight = window.innerHeight * (window.matchMedia("(max-width: 820px)").matches ? 0.86 : 0.9);
  let width = maxHeight * ratio;
  let height = maxHeight;

  if (width > maxWidth) {
    width = maxWidth;
    height = width / ratio;
  }

  // FLIP: remember the current (old) box, apply the new size, then animate the
  // box back from old→new using transform scale — composited, so no reflow jank.
  const animate = state.flipResize;
  state.flipResize = false;
  const first = animate ? els.focusPanel.getBoundingClientRect() : null;

  state.imageFrameWidth = Math.round(width);
  state.imageFrameHeight = Math.round(height);
  els.focusPanel.style.setProperty("--expanded-frame-width", `${state.imageFrameWidth}px`);
  els.focusPanel.style.setProperty("--expanded-frame-height", `${state.imageFrameHeight}px`);
  positionFocusThumbs();
  els.focusImage.style.setProperty("--image-origin-x", "50%");
  els.focusImage.style.setProperty("--image-origin-y", "50%");

  if (animate && first) {
    flipExpandedPanel(first);
  }
}

// The "play" half of the FLIP: invert to the old size, then transition to identity.
function flipExpandedPanel(first) {
  const panel = els.focusPanel;
  const last = panel.getBoundingClientRect();
  if (!last.width || !last.height) {
    return;
  }
  const sx = first.width / last.width;
  const sy = first.height / last.height;
  if (Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) {
    return; // same size — nothing to morph
  }
  // 用户 1.1：放大居中在 v127 已改成 inset:0 + margin:auto（不再靠 translate(-50%,-50%)）。
  // 这里的 FLIP 若还带 translate(-50%,-50%) 就会把面板整体挪到左上再缩回——切换不同比例
  // 图片时那个「跳一下再缩回」的怪动画就是它。改成纯 scale（默认 transform-origin 是中心，
  // margin:auto 已居中，从中心缩放不会偏移）。
  panel.style.transition = "none";
  panel.style.transform = `scale(${sx}, ${sy})`;
  panel.getBoundingClientRect(); // commit the inverted state
  panel.style.transition = "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)";
  panel.style.transform = "scale(1, 1)";
  const clear = () => {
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
  const isMobile = window.matchMedia("(max-width: 820px)").matches;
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
  const isMobile = window.matchMedia("(max-width: 820px)").matches;
  state.map.fitBounds(bounds, isMobile ? { top: 76, right: 20, bottom: 56, left: 20 } : 72);
}

// Edit-mode marker flags (a colour to help find points that need work).
const FLAG_COLORS = { yellow: "#f2c200", black: "#1a1a1a", white: "#ffffff" };
// 待改（editFlag）标点的显示样式：外圈黑、内部填白——比旧的整体纯黑更醒目也更好看。
// 无论存的是 black（自拍）还是 white（投稿），地图上都统一显示成这个样式。
const FLAG_PIN_OUTLINE = "#111111";
const FLAG_PIN_FILL = "#ffffff";

function flagColorFor(item) {
  return state.editMode && item && FLAG_COLORS[item.editFlag] ? FLAG_COLORS[item.editFlag] : null;
}

// Contributed (投稿) umbrellas get their own marker family on the public map so
// they stand out from the author's own points.
function isContributedItem(item) {
  return item?.submissionType === "contributed";
}

// Five marker categories, each its own pin colour + legend entry (items 6/15/16):
//   own / own-title / contrib / contrib-story / contrib-blurred.
// A contributed point counts as "story" once it carries narrative text (its
// submitter note is migrated into a content paragraph → item.story, item 8/15).
const MARKER_COLORS = {
  own: "#c45a47",
  "own-title": "#7a2e25",
  contrib: "#4a6b82",
  "contrib-story": "#243b4d",
  "contrib-blurred": "#8f99a1",
};
// Order for the legend + filter: Fieldwork, Fieldwork·titled, Contributed,
// Contributed·story, Contributed·blurred.
const MARKER_CATEGORIES = MARKER_CATEGORY_KEYS;
// Bilingual labels (用户 #5: Japanese in a Japanese system) for the map filter +
// About legend.
const MARKER_LABELS = {
  own: { en: "Fieldwork", ja: "観察" },
  "own-title": { en: "Fieldwork · Note", ja: "観察・小文" },
  contrib: { en: "Contributed", ja: "投稿" },
  "contrib-story": { en: "Contributed · Story", ja: "投稿・物語" },
  "contrib-blurred": { en: "Contributed · Approximate", ja: "投稿・概略地点" },
};
function markerLabel(cat) {
  return localize(MARKER_LABELS[cat]);
}

function markerLegendIcon(cat, className) {
  return `<span class="${className}" aria-hidden="true">${markerSvgMarkup(cat, { inline: true })}</span>`;
}

function itemHasStory(item) {
  return Boolean(item?.story && String(item.story).trim());
}

function markerCategory(item) {
  if (isContributedItem(item)) {
    if (item?.blurApprox) {
      return "contrib-blurred";
    }
    return itemHasStory(item) ? "contrib-story" : "contrib";
  }
  return itemHasTitle(item) ? "own-title" : "own";
}

// A point has a title if either language is filled (title may be {ja,en} or a
// legacy string). Titled points get a deeper red pin (用户要求).
function itemHasTitle(item) {
  const title = item?.title;
  if (!title) {
    return false;
  }
  return typeof title === "object" ? Boolean(title.ja || title.en) : Boolean(String(title).trim());
}

function updateMarkerIcons(options = {}) {
  state.markers.forEach((marker, id) => {
    const item = state.umbrellas.find((entry) => entry.id === id);
    if (item) {
      setMarkerVisual(marker, item, options);
    }
    marker.setZIndex(markerZIndex(item));
  });
}

// Explicit, stable z-order for every pin: south pins in front (Google's own
// convention), the focused pin above everything. With NO explicit zIndex the
// renderer re-derives stacking while zooming, so overlapping pins (8680 / aaa(1))
// flickered front-to-back (用户 T3). A fixed number per pin can never swap.
function markerZIndex(item) {
  if (!item || !hasCoordinates(item)) {
    return 1;
  }
  if (item.id === state.focusMarkerId) {
    return 10000000;
  }
  return Math.max(1, Math.round((90 - item.coordinates.lat) * 100000));
}

function markerStateForItem(item) {
  if (!item) {
    return "normal";
  }
  if (item.id === state.focusMarkerId || (state.editMode && item.id === state.editingId)) {
    return "focused";
  }
  return "normal";
}

function markerStateConfig(stateKey) {
  const settings = activeMarkerSettings();
  const config = settings.states?.[stateKey];
  return stateKey && stateKey !== "normal" && config?.enabled ? config : null;
}

function markerStateScale(stateKey) {
  const config = markerStateConfig(stateKey);
  return config ? clampNumber(config.scale, 0.6, 2, 1) : 1;
}

const MARKER_STATE_TRANSITION_MS = 280;

function markerVisualForItem(item, options = {}) {
  return {
    stateKey: markerStateForItem(item),
    flagColor: flagColorFor(item) || "",
    category: markerCategory(item),
    hover: Boolean(options.hover),
  };
}

function markerVisualSignature(visual) {
  return [visual?.stateKey || "normal", visual?.flagColor || "", visual?.category || "own", visual?.hover ? "hover" : "base"].join("|");
}

function markerIcon(visualOrState = "normal", flagColor = "", category = "own") {
  const visual = typeof visualOrState === "object"
    ? visualOrState
    : { stateKey: visualOrState || "normal", flagColor: flagColor || "", category, hover: false };
  // Colour by category, using lucide map-pin for the public marker shape.
  const color = visual.flagColor || null;
  const size = Math.round((visual.hover ? 45 : 40) * markerStateScale(visual.stateKey));
  return {
    url: lucideMapPinDataUrl(visual.category, color, visual.stateKey, null, visual.partColors || null, visual.countText || null),
    scaledSize: new google.maps.Size(size, size),
    anchor: new google.maps.Point(size / 2, size - 2),
  };
}

function markerTransitionIcon(fromVisual, toVisual, progress) {
  const t = Math.min(Math.max(Number(progress) || 0, 0), 1);
  const fromScale = markerStateScale(fromVisual.stateKey);
  const toScale = markerStateScale(toVisual.stateKey);
  const baseFrom = fromVisual.hover ? 45 : 40;
  const baseTo = toVisual.hover ? 45 : 40;
  const size = Math.round(lerp(baseFrom * fromScale, baseTo * toScale, t));
  return {
    url: lucideMapPinDataUrl(toVisual.category, toVisual.flagColor || null, toVisual.stateKey, {
      fromCategory: fromVisual.category,
      fromFlagColor: fromVisual.flagColor || null,
      fromStateKey: fromVisual.stateKey,
      progress: t,
    }),
    scaledSize: new google.maps.Size(size, size),
    anchor: new google.maps.Point(size / 2, size - 2),
  };
}

function setMarkerVisual(marker, item, options = {}) {
  if (!marker || !item) {
    return;
  }
  const id = item.id;
  const next = markerVisualForItem(item, options);
  const prev = state.markerVisualStates.get(id);
  const running = state.markerIconAnimations.get(id);
  if (running && !options.force) {
    const target = running.toVisual;
    const sameMainState =
      target &&
      target.stateKey === next.stateKey &&
      target.flagColor === next.flagColor &&
      target.category === next.category;
    if (sameMainState) {
      running.pendingVisual = next;
      return;
    }
  }
  const same = prev && markerVisualSignature(prev) === markerVisualSignature(next);
  if (same && !options.force) {
    return;
  }
  stopMarkerIconAnimation(id);
  if (!options.animate || !prev || options.force) {
    marker.setIcon(markerIcon(next));
    state.markerVisualStates.set(id, next);
    return;
  }
  animateMarkerVisual(marker, id, prev, next);
}

function animateMarkerVisual(marker, id, fromVisual, toVisual) {
  const started = performance.now();
  const animation = { frame: 0, toVisual, pendingVisual: null };
  const step = (now) => {
    const t = Math.min((now - started) / MARKER_STATE_TRANSITION_MS, 1);
    marker.setIcon(markerTransitionIcon(fromVisual, toVisual, easeInOutCubic(t)));
    if (t < 1) {
      animation.frame = requestAnimationFrame(step);
      state.markerIconAnimations.set(id, animation);
      return;
    }
    state.markerIconAnimations.delete(id);
    const finalVisual = animation.pendingVisual || toVisual;
    marker.setIcon(markerIcon(finalVisual));
    state.markerVisualStates.set(id, finalVisual);
  };
  animation.frame = requestAnimationFrame(step);
  state.markerIconAnimations.set(id, animation);
}

function stopMarkerIconAnimation(id) {
  const animation = state.markerIconAnimations.get(id);
  if (animation) {
    cancelAnimationFrame(animation.frame);
    state.markerIconAnimations.delete(id);
  }
}

const markerIconCache = new Map();

function currentMarkerStrokeWidth() {
  const raw = getComputedStyle(document.documentElement).getPropertyValue("--icon-stroke");
  const parsed = Number.parseFloat(raw);
  return clampThemeValue("iconStroke", Number.isFinite(parsed) ? parsed : THEME.iconStroke);
}

function activeMarkerSettings() {
  return sanitizeMarkerSettings(MARKER_SETTINGS);
}

function markerSvgForCategory(category) {
  const settings = activeMarkerSettings();
  return settings.categories?.[category]?.svg || settings.svg || DEFAULT_MARKER_SVG;
}

function parseMarkerSvg(svgText) {
  try {
    const doc = new DOMParser().parseFromString(svgText || DEFAULT_MARKER_SVG, "image/svg+xml");
    const svg = doc.documentElement;
    if (!svg || svg.nodeName.toLowerCase() !== "svg" || svg.querySelector("parsererror")) {
      throw new Error("invalid svg");
    }
    const elements = Array.from(svg.querySelectorAll("path,circle,rect,ellipse,line,polyline,polygon")).slice(0, 24);
    const viewBox = svg.getAttribute("viewBox") || "0 0 24 24";
    const lines = elements.filter((el) => markerElementCanStroke(el)).slice(0, 12);
    const regions = elements.filter((el) => markerElementCanFill(el)).slice(0, 12);
    return { viewBox, lines, regions };
  } catch (error) {
    if ((svgText || "") !== DEFAULT_MARKER_SVG) {
      return parseMarkerSvg(DEFAULT_MARKER_SVG);
    }
    return { viewBox: "0 0 24 24", lines: [], regions: [] };
  }
}

function markerElementCanStroke(el) {
  return ["path", "circle", "rect", "ellipse", "line", "polyline", "polygon"].includes(el.tagName.toLowerCase());
}

function markerElementCanFill(el) {
  return ["path", "circle", "rect", "ellipse", "polygon"].includes(el.tagName.toLowerCase());
}

function markerElementMarkup(el, attrs = {}) {
  const clone = el.cloneNode(false);
  clone.removeAttribute("class");
  clone.removeAttribute("style");
  clone.removeAttribute("id");
  clone.removeAttribute("stroke");
  clone.removeAttribute("stroke-width");
  clone.removeAttribute("stroke-linecap");
  clone.removeAttribute("stroke-linejoin");
  clone.removeAttribute("fill");
  clone.removeAttribute("fill-opacity");
  clone.removeAttribute("opacity");
  clone.removeAttribute("mask");
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined && value !== null) {
      clone.setAttribute(key, String(value));
    }
  }
  return new XMLSerializer().serializeToString(clone);
}

function parseMarkerRgb(value) {
  const text = String(value || "").trim();
  const hex = text.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    return {
      r: Number.parseInt(hex[1].slice(0, 2), 16),
      g: Number.parseInt(hex[1].slice(2, 4), 16),
      b: Number.parseInt(hex[1].slice(4, 6), 16),
    };
  }
  const rgb = text.match(/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i);
  if (rgb) {
    return {
      r: Math.min(Math.max(Number(rgb[1]), 0), 255),
      g: Math.min(Math.max(Number(rgb[2]), 0), 255),
      b: Math.min(Math.max(Number(rgb[3]), 0), 255),
    };
  }
  return null;
}

function mixMarkerColor(from, to, t) {
  const a = parseMarkerRgb(from);
  const b = parseMarkerRgb(to);
  if (!a || !b) {
    return t < 1 ? from : to;
  }
  const channel = (key) => Math.round(lerp(a[key], b[key], t)).toString(16).padStart(2, "0");
  return `#${channel("r")}${channel("g")}${channel("b")}`;
}

function markerViewBoxNumbers(viewBox) {
  const nums = String(viewBox || "0 0 24 24").split(/[\s,]+/).map(Number).filter(Number.isFinite);
  return nums.length === 4 ? nums : [0, 0, 24, 24];
}

function markerCenterPoint(parts) {
  const circle = [...parts.lines, ...parts.regions].find((el) => el.tagName?.toLowerCase() === "circle");
  const cx = Number(circle?.getAttribute("cx"));
  const cy = Number(circle?.getAttribute("cy"));
  if (Number.isFinite(cx) && Number.isFinite(cy)) {
    return { x: cx, y: cy };
  }
  const [x, y, w, h] = markerViewBoxNumbers(parts.viewBox);
  return { x: x + w / 2, y: y + h * 0.42 };
}

function normalizedMarkerDecoration(config, key) {
  const fallback = MARKER_STATE_DEFAULTS.focused[key];
  if (!config) {
    return {
      enabled: false,
      color: fallback.color,
      size: fallback.size || 0,
      radius: fallback.radius || 0,
      strokeWidth: fallback.strokeWidth || 0,
      opacity: 0,
    };
  }
  const source = config?.[key] || fallback;
  return {
    enabled: Boolean(source.enabled),
    color: source.color || fallback.color,
    size: clampNumber(source.size, 0, 12, fallback.size || 0),
    radius: clampNumber(source.radius, 0, 20, fallback.radius || 0),
    strokeWidth: clampNumber(source.strokeWidth, 0, 8, fallback.strokeWidth || 0),
    opacity: clampNumber(source.opacity, 0, 1, fallback.opacity || 0),
  };
}

function markerStateDecorationMarkup(parts, fromConfig, toConfig, progress = 1) {
  if (!fromConfig && !toConfig) {
    return "";
  }
  const t = Math.min(Math.max(Number(progress) || 0, 0), 1);
  const center = markerCenterPoint(parts);
  const pieces = [];
  const fromRing = normalizedMarkerDecoration(fromConfig, "outerRing");
  const toRing = normalizedMarkerDecoration(toConfig, "outerRing");
  const ringOpacity = lerp(fromRing.enabled ? fromRing.opacity : 0, toRing.enabled ? toRing.opacity : 0, t);
  const ringRadius = lerp(fromRing.radius, toRing.radius, t);
  if (ringRadius > 0 && ringOpacity > 0) {
    pieces.push(`<circle cx="${center.x}" cy="${center.y}" r="${ringRadius}" fill="none" stroke="${escapeHtml(mixMarkerColor(fromRing.color, toRing.color, t))}" stroke-width="${lerp(fromRing.strokeWidth, toRing.strokeWidth, t)}" stroke-opacity="${ringOpacity}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  const fromDot = normalizedMarkerDecoration(fromConfig, "centerDot");
  const toDot = normalizedMarkerDecoration(toConfig, "centerDot");
  const dotOpacity = lerp(fromDot.enabled ? fromDot.opacity : 0, toDot.enabled ? toDot.opacity : 0, t);
  const dotSize = lerp(fromDot.size, toDot.size, t);
  if (dotSize > 0 && dotOpacity > 0) {
    pieces.push(`<circle cx="${center.x}" cy="${center.y}" r="${dotSize / 2}" fill="${escapeHtml(mixMarkerColor(fromDot.color, toDot.color, t))}" fill-opacity="${dotOpacity}" stroke="none"/>`);
  }
  return pieces.join("");
}

function markerSvgStateConfig(settings, stateKey) {
  const config = stateKey && stateKey !== "normal" ? settings.states?.[stateKey] : null;
  return config?.enabled ? config : null;
}

function markerSvgCategoryConfig(settings, category) {
  return settings.categories?.[category] || settings.categories.own;
}

function markerSvgStateCategoryConfig(config, category) {
  return config?.categories?.[category] || {};
}

function markerStateLineColor(stateCat, key) {
  return stateCat.lineColors?.[key] || stateCat.lineColor || "";
}

function markerStateRegionColor(stateCat, key) {
  return stateCat.regionColors?.[key] || stateCat.regionColor || "";
}

function markerSvgMarkup(category, options = {}) {
  const settings = activeMarkerSettings();
  const cat = markerSvgCategoryConfig(settings, category);
  const parts = parseMarkerSvg(markerSvgForCategory(category));
  const stateConfig = markerSvgStateConfig(settings, options.stateKey);
  const fromCategory = options.fromCategory || category;
  const fromCat = markerSvgCategoryConfig(settings, fromCategory);
  const fromStateConfig = options.fromStateKey !== undefined ? markerSvgStateConfig(settings, options.fromStateKey) : stateConfig;
  const stateCat = stateConfig?.categories?.[category] || {};
  const fromStateCat = markerSvgStateCategoryConfig(fromStateConfig, fromCategory);
  const transitionT = options.progress === undefined ? 1 : Math.min(Math.max(Number(options.progress) || 0, 0), 1);
  const baseStroke = Math.min(Math.max(Number(settings.strokeWidth) || currentMarkerStrokeWidth(), 0.5), 8);
  const fromStrokeWidth = baseStroke * (fromStateConfig ? clampNumber(fromStateConfig.strokeMultiplier, 0.2, 4, 1) : 1);
  const toStrokeWidth = baseStroke * (stateConfig ? clampNumber(stateConfig.strokeMultiplier, 0.2, 4, 1) : 1);
  const strokeWidth = lerp(fromStrokeWidth, toStrokeWidth, transitionT);
  const fromRegionOpacityMultiplier = fromStateConfig ? clampNumber(fromStateConfig.regionOpacityMultiplier, 0, 4, 1) : 1;
  const toRegionOpacityMultiplier = stateConfig ? clampNumber(stateConfig.regionOpacityMultiplier, 0, 4, 1) : 1;
  const regionOpacityMultiplier = lerp(fromRegionOpacityMultiplier, toRegionOpacityMultiplier, transitionT);
  const suffix = `${category}-${options.stateKey || "normal"}-${options.fromStateKey || "same"}-${Math.round(transitionT * 100)}-${options.inline ? "inline" : "marker"}-${String(parts.viewBox).replace(/[^0-9a-z_-]/gi, "-")}`;
  // 待改标点：主体 region1/region2 填不透明白（形成"内部白色"），其余照旧。
  const flagFillRegion = (regionKey) => regionKey === "region1" || regionKey === "region2";
  const regionMarkup = parts.regions.slice(0, 3).map((el, index) => {
    const regionKey = `region${index + 1}`;
    const baseOpacity = Math.min(Math.max((Number(settings.regionOpacity?.[regionKey]) || 0) * regionOpacityMultiplier, 0), 1);
    const fromFlag = Boolean(options.fromOverrideColor);
    const toFlag = Boolean(options.overrideColor);
    const fromColor = fromFlag ? FLAG_PIN_FILL : options.partColors?.regionColors?.[regionKey] || markerStateRegionColor(fromStateCat, regionKey) || fromCat.regionColors?.[regionKey] || MARKER_COLORS[fromCategory] || MARKER_COLORS.own;
    const toColor = toFlag ? FLAG_PIN_FILL : options.partColors?.regionColors?.[regionKey] || markerStateRegionColor(stateCat, regionKey) || cat.regionColors?.[regionKey] || MARKER_COLORS[category] || MARKER_COLORS.own;
    const color = mixMarkerColor(fromColor, toColor, transitionT);
    const fromOpacity = fromFlag && flagFillRegion(regionKey) ? 1 : baseOpacity;
    const toOpacity = toFlag && flagFillRegion(regionKey) ? 1 : baseOpacity;
    const opacity = lerp(fromOpacity, toOpacity, transitionT);
    if (opacity <= 0) {
      return "";
    }
    const maskId = `marker-region-mask-${suffix}-${index}`.replace(/[^a-z0-9_-]/gi, "-");
    const laterRegions = parts.regions.slice(index + 1, 3);
    const mask = laterRegions.length
      ? `<mask id="${maskId}"><rect width="100%" height="100%" fill="white"/>${laterRegions.map((later) => markerElementMarkup(later, { fill: "black", stroke: "none" })).join("")}</mask>`
      : "";
    return `${mask}${markerElementMarkup(el, {
      fill: color,
      "fill-opacity": opacity,
      stroke: "none",
      mask: laterRegions.length ? `url(#${maskId})` : null,
    })}`;
  }).join("");
  const lineMarkup = parts.lines.slice(0, 3).map((el, index) => {
    const lineKey = `line${index + 1}`;
    const fromColor = options.fromOverrideColor ? FLAG_PIN_OUTLINE : options.partColors?.lineColors?.[lineKey] || markerStateLineColor(fromStateCat, lineKey) || fromCat.lineColors?.[lineKey] || MARKER_COLORS[fromCategory] || MARKER_COLORS.own;
    const toColor = options.overrideColor ? FLAG_PIN_OUTLINE : options.partColors?.lineColors?.[lineKey] || markerStateLineColor(stateCat, lineKey) || cat.lineColors?.[lineKey] || MARKER_COLORS[category] || MARKER_COLORS.own;
    return markerElementMarkup(el, {
      fill: "none",
      stroke: mixMarkerColor(fromColor, toColor, transitionT),
      "stroke-width": strokeWidth,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    });
  }).join("");
  const sizeAttrs = options.inline ? "" : ' width="40" height="40"';
  const countMarkup = options.countText
    ? `<text x="12" y="9" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-weight="700" font-size="${String(options.countText).length >= 3 ? 4.8 : 6}">${escapeHtml(String(options.countText))}</text>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg"${sizeAttrs} viewBox="${escapeHtml(String(parts.viewBox))}" fill="none">${regionMarkup}${lineMarkup}${markerStateDecorationMarkup(parts, fromStateConfig, stateConfig, transitionT)}${countMarkup}</svg>`;
}

function lucideMapPinDataUrl(category, overrideColor = null, stateKey = "normal", transition = null, partColors = null, countText = null) {
  const settings = activeMarkerSettings();
  const key = JSON.stringify({ category, overrideColor, stateKey, transition, partColors, countText, settings });
  if (markerIconCache.has(key)) {
    return markerIconCache.get(key);
  }
  const svg = markerSvgMarkup(category, {
    overrideColor,
    stateKey,
    fromCategory: transition?.fromCategory,
    fromOverrideColor: transition?.fromFlagColor,
    fromStateKey: transition?.fromStateKey,
    progress: transition?.progress,
    partColors,
    countText,
  });
  const url = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  markerIconCache.set(key, url);
  return url;
}

function showMapMessage(message) {
  if (!els.mapMessage) {
    return;
  }

  els.mapMessage.textContent = message;
  els.mapMessage.hidden = false;
}

function formatListDate(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return "";
  }
  return [
    String(date.getFullYear()).slice(-2),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join(".");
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
    navigator.serviceWorker.register("sw.js?v=625", { updateViaCache: "none" });
  }
}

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
    try { localStorage.setItem("fu-editor-preview-open", open ? "1" : "0"); } catch {}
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
  drawer.querySelector(".editor-delete-record").addEventListener("click", deleteCurrentRecord);
  drawer.querySelector(".editor-hide-record").addEventListener("click", hideCurrentRecord);
  coordRow.querySelector(".editor-coord-reset").addEventListener("click", () => {
    editor.draftCoords = null;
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

  setupPanelResizers();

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
    applyTheme(THEME);
    themeEditor.overlay.hidden = true;
    document.body.classList.remove("is-theme-editor-open");
    if (themeEditor.openedFocus && els.mapView?.classList.contains("is-focus-mode")) {
      closeFocusMode();
    }
    themeEditor.openedFocus = false;
  }
  if (keep !== "marker" && markerEditor.overlay && !markerEditor.overlay.hidden) {
    markerEditor.draft = sanitizeMarkerSettings(markerEditor.original || MARKER_SETTINGS);
    applyMarkerDraft();
    markerEditor.overlay.hidden = true;
  }
}

function setupEditorWorkbench() {
  const controls = [
    ["#editor-inbox-btn", "投稿收件箱"],
    ["#editor-hidden-btn", "已隐藏标点"],
    ["#map-layers", "地图图层"],
    ["#blur-adjust", "聚焦模糊度"],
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

  editor.workbench.innerHTML = `<div class="editor-workbench-grid editor-workbench-flat"></div>`;
  attachBubbleShape(editor.workbench, { side: "bottom", radius: 18 });
  const grid = editor.workbench.querySelector(".editor-workbench-grid");
  controls.forEach(([selector, labelText]) => {
    const control = document.querySelector(selector);
    if (!control) return;
    const action = document.createElement("div");
    action.className = "editor-workbench-action";
    const btn = control.matches("#map-layers, #blur-adjust")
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
    .split(/\n{2,}/)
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
        <div class="texts-page-filter" role="tablist" aria-label="页面筛选">
          <button type="button" class="texts-page-tab is-active" data-texts-filter="stats">Archive</button>
          <button type="button" class="texts-page-tab" data-texts-filter="type">Type</button>
          <button type="button" class="texts-page-tab" data-texts-filter="about">About</button>
        </div>
      </div>
      <div class="texts-editor-body">
        <section class="texts-page-group" data-texts-page="stats">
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
              <label data-texts-lang="ja"><span>日本語（段落用空行分隔）</span><textarea data-texts-field="typeall-ja" rows="4"></textarea></label>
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
              <label data-texts-lang="ja"><span>本文 日本語（段落用空行分隔）</span><textarea data-texts-field="about-body-ja" rows="6"></textarea></label>
              <label data-texts-lang="en"><span>Body English</span><textarea data-texts-field="about-body-en" rows="6"></textarea></label>
            </div>
          </fieldset>
          <fieldset class="texts-section is-collapsed" data-texts-about="section2">
            <legend><button type="button" class="texts-section-toggle" data-texts-section-toggle aria-expanded="false">${renderChevronIcon(false)}<span>記録の作法</span></button></legend>
            <div class="texts-section-body">
              <label data-texts-lang="ja"><span>標題 日本語</span><input type="text" data-texts-field="about-title-ja" /></label>
              <label data-texts-lang="en"><span>Title English</span><input type="text" data-texts-field="about-title-en" /></label>
              <label data-texts-lang="ja"><span>本文 日本語（段落用空行分隔）</span><textarea data-texts-field="about-body-ja" rows="6"></textarea></label>
              <label data-texts-lang="en"><span>Body English</span><textarea data-texts-field="about-body-en" rows="6"></textarea></label>
            </div>
          </fieldset>
        </section>
      </div>
      
    </div>`;

  document.body.appendChild(overlay);
  textsEditor.overlay = overlay;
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
  overlay.querySelector('[data-texts-field="stats-ja"]').value = TEXTS.statsIntro.ja || "";
  overlay.querySelector('[data-texts-field="stats-en"]').value = TEXTS.statsIntro.en || "";
  overlay.querySelector('[data-texts-field="typeall-ja"]').value = parasToText(TEXTS.typeAllIntro?.ja);
  overlay.querySelector('[data-texts-field="typeall-en"]').value = parasToText(TEXTS.typeAllIntro?.en);
  overlay.querySelectorAll("[data-texts-about]").forEach((section) => {
    const sec = (TEXTS.about || {})[section.dataset.textsAbout] || {};
    section.querySelector('[data-texts-field="about-title-ja"]').value = sec.titleJa || "";
    section.querySelector('[data-texts-field="about-title-en"]').value = sec.titleEn || "";
    section.querySelector('[data-texts-field="about-body-ja"]').value = parasToText(sec.bodyJa);
    section.querySelector('[data-texts-field="about-body-en"]').value = parasToText(sec.bodyEn);
  });
  overlay.querySelectorAll("[data-texts-type]").forEach((section) => {
    const key = section.dataset.textsType;
    const desc = TEXTS.typeDescriptions[key] || {};
    section.querySelector('[data-texts-field="type-ja"]').value = parasToText(desc.ja);
    section.querySelector('[data-texts-field="type-en"]').value = parasToText(desc.en);
  });
}

async function saveTextsEditor() {
  const overlay = textsEditor.overlay;
  const payload = {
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
    await apiPost("/api/save-texts", payload);
    TEXTS = payload;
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
const themeEditor = { overlay: null };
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

function themeSampleList(mode = "text") {
  const visible = state.umbrellas.filter((u) => !u.hidden);
  const blockType = mode === "dialogue" ? "dialogue" : "text";
  const matched = visible.filter((u) => Array.isArray(u.blocks) && u.blocks.some((b) => b.type === blockType));
  return matched.length ? matched : visible;
}

function showThemeSample(mode = themeEditor.sampleMode || "text", index = themeEditor.sampleIndex || 0) {
  const list = themeSampleList(mode);
  if (!list.length) return;
  const safeIndex = ((index % list.length) + list.length) % list.length;
  themeEditor.sampleMode = mode;
  themeEditor.sampleIndex = safeIndex;
  const sample = list[safeIndex];
  const prevEditMode = state.editMode;
  state.editMode = false;
  try {
    selectUmbrella(sample.id, { focusMap: false });
    openFocusMode();
  } finally {
    state.editMode = prevEditMode;
  }
  syncThemeSampleBar();
}

function syncThemeSampleBar() {
  const overlay = themeEditor.overlay;
  if (!overlay) return;
  const activeMode = themeEditor.sampleMode || "text";
  overlay.querySelectorAll("[data-theme-card-mode]").forEach((card) => {
    card.classList.toggle("is-sample-active", card.dataset.themeCardMode === activeMode);
  });
  ["text", "dialogue"].forEach((mode) => {
    const list = themeSampleList(mode);
    const savedIdx = mode === activeMode ? (themeEditor.sampleIndex || 0) : (themeEditor.sampleIndexByMode?.[mode] || 0);
    const idx = list.length ? ((savedIdx % list.length) + list.length) % list.length : 0;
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
  themeEditor.overlay.classList.add("is-right-docked");
  themeEditor.overlay.style.setProperty("left", "auto", "important");
  themeEditor.overlay.style.setProperty("right", "clamp(12px, 4vw, 42px)", "important");
  document.body.classList.add("is-theme-editor-open");
  themeEditor.openedFocus = !els.mapView?.classList.contains("is-focus-mode");
  showThemeSample(themeEditor.sampleMode || "text", themeEditor.sampleIndex || 0);
  themeEditor.overlay.hidden = false;
}

function closeThemeEditor() {
  if (themeEditor.overlay) {
    const changed = JSON.stringify(sanitizeTheme(readThemeEditor())) !== JSON.stringify(sanitizeTheme(THEME));
    const action = draftCloseAction(changed, confirmSaveEditorDraftOnClose("视觉设定", changed));
    if (action === "save") {
      saveThemeEditor();
      return;
    }
    applyTheme(THEME);
    themeEditor.overlay.hidden = true;
    document.body.classList.remove("is-theme-editor-open");
    if (themeEditor.openedFocus && els.mapView?.classList.contains("is-focus-mode")) {
      closeFocusMode();
    }
    themeEditor.openedFocus = false;
  }
}

function buildThemeEditor() {
  const overlay = document.createElement("div");
  overlay.className = "texts-editor-overlay theme-editor-overlay";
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
            <input type="text" class="theme-color-hex" data-theme-hex="lightBg" value="${THEME.lightBg}" maxlength="7" placeholder="#e6e7dd" />
            <input type="color" class="theme-color-picker" data-theme-field="lightBg" value="${THEME.lightBg}" aria-label="浅色模式背景色" />
          </div>
        </div>
        <div class="theme-color-item">
          <span class="theme-row-name">深色模式</span>
          <div class="theme-color-controls">
            <input type="text" class="theme-color-hex" data-theme-hex="darkBg" value="${THEME.darkBg}" maxlength="7" placeholder="#141515" />
            <input type="color" class="theme-color-picker" data-theme-field="darkBg" value="${THEME.darkBg}" aria-label="深色模式背景色" />
          </div>
        </div>
      </div>
    </div>`;

  const typePreviewHtml = `
    <div class="theme-live-preview theme-live-type">
      <div class="theme-live-preview-bar">
        <span>实时排版预览</span>
        <button type="button" class="theme-open-sample-btn" data-theme-open-sample>打开详情对照</button>
      </div>
      <div class="theme-sample-cover">
        <div class="theme-sample-id">IMG_8622</div>
        <div class="theme-sample-overlay">
          <div>chocoZAP Kujo, Kyoto</div>
          <div>2026.04.25 · Clear</div>
        </div>
      </div>
      <div class="theme-sample-body">
        <p class="theme-sample-para">雨のあと、傘だけが街の片隅に取り残されていた。</p>
        <p class="theme-sample-dialogue">「誰かがまた戻ってくるのかな」</p>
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
        const nextIdx = themeEditor.sampleIndexByMode?.[mode] || 0;
        showThemeSample(mode, nextIdx);
      }
    });
  });
  overlay.querySelectorAll("[data-theme-sample-step]").forEach((btn) => {
    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      const mode = btn.dataset.themeSampleMode || themeEditor.sampleMode || "text";
      const delta = Number(btn.dataset.themeSampleStep) || 0;
      const baseIdx = themeEditor.sampleMode === mode
        ? (themeEditor.sampleIndex || 0)
        : (themeEditor.sampleIndexByMode?.[mode] || 0);
      themeEditor.sampleIndexByMode = themeEditor.sampleIndexByMode || {};
      const nextIdx = baseIdx + delta;
      themeEditor.sampleIndexByMode[mode] = nextIdx;
      showThemeSample(mode, nextIdx);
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
  setThemeEditorValues(THEME);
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
    THEME = sanitizeTheme(payload);
    applyTheme(THEME);
    setThemeEditorValues(THEME);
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
  markerEditor.original = sanitizeMarkerSettings(MARKER_SETTINGS);
  markerEditor.draft = sanitizeMarkerSettings(markerEditor.original);
  renderMarkerEditorBody();
  showLeftPanelOverlay(markerEditor.overlay);
}

function closeMarkerEditor() {
  if (markerEditor.overlay) {
    const changed = JSON.stringify(sanitizeMarkerSettings(markerDraft())) !== JSON.stringify(markerEditor.original || MARKER_SETTINGS);
    const action = draftCloseAction(changed, confirmSaveEditorDraftOnClose("标点设定", changed));
    if (action === "save") {
      saveMarkerEditor();
      return;
    }
    markerEditor.draft = sanitizeMarkerSettings(markerEditor.original || MARKER_SETTINGS);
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
  overlay.addEventListener("click", handleMarkerEditorClick);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) closeMarkerEditor();
  });
}

function markerDraft() {
  if (!markerEditor.draft) {
    markerEditor.draft = sanitizeMarkerSettings(MARKER_SETTINGS);
  }
  return markerEditor.draft;
}

function markerSvgFromSettings(settings, cat) {
  return settings.categories?.[cat]?.svg || settings.svg || DEFAULT_MARKER_SVG;
}

function markerPartSummary(svgText) {
  const parts = parseMarkerSvg(svgText);
  return {
    lines: parts.lines.slice(0, 3).map((el, i) => ({ key: `line${i + 1}`, label: markerPartLabel("line", i + 1) })),
    regions: parts.regions.slice(0, 3).map((el, i) => ({ key: `region${i + 1}`, label: markerPartLabel("region", i + 1) })),
  };
}

function markerPartLabel(type, index) {
  const knownLabels = {
    line1: "外部线段",
    line2: "内部线段",
    region1: "外部填充",
    region2: "中心填充",
  };
  return knownLabels[`${type}${index}`] || `${type === "line" ? "线段" : "区域"}${index}`;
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

  const typeTabs = [
    ...MARKER_CATEGORIES.map((cat) => ({ key: cat, label: markerEditorCategoryLabel(cat) })),
    { key: "group", label: "group" },
  ];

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
  if (preview) {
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
  const groupPreview = markerEditor.overlay?.querySelector("[data-marker-group-style-preview]");
  if (groupPreview) {
    const size = 52;
    const origin = markerGroupLabelOrigin("own", size);
    groupPreview.innerHTML = `<span class="marker-group-style-pin" style="width:${size}px;height:${size}px">${markerSvgMarkup("own", { inline: true, partColors: markerDraft().markerGroupStyle })}</span><span class="marker-group-style-count" style="left:${origin.x}px;top:${origin.y}px;font-size:${12 * size / 40}px">2</span>`;
  }
}

function markerOpacityRow(key, label, value) {
  const pct = Math.round(Number(value || 0) * 100);
  return `<label class="marker-range-row"><span>${label}</span><input type="range" min="0" max="100" step="1" value="${pct}" data-marker-opacity="${key}" /><output>${pct}%</output></label>`;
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

function handleMarkerEditorClick() {}

function readSvgFile(file) {
  return new Promise((resolve, reject) => {
    if (!/svg/i.test(file.type) && !/\.svg$/i.test(file.name)) {
      reject(new Error("请上传 SVG 文件"));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "").trim();
      if (!text.startsWith("<svg")) {
        reject(new Error("文件内容不是 SVG"));
        return;
      }
      resolve(text);
    };
    reader.onerror = () => reject(new Error("无法读取文件"));
    reader.readAsText(file);
  });
}

function applyMarkerDraft() {
  MARKER_SETTINGS = sanitizeMarkerSettings(markerDraft());
  markerIconCache.clear();
  updateMarkerIcons({ force: true });
  renderMapMarkers(filteredUmbrellas());
  syncMarkerFilter();
  renderLegend();
  updateMarkerPreview();
}

async function saveMarkerEditor() {
  const payload = sanitizeMarkerSettings(markerDraft());
  showEditorToast("保存中…");
  try {
    await apiPost("/api/save-marker-settings", payload);
    MARKER_SETTINGS = payload;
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
  try { rememberPreviewOpen = localStorage.getItem("fu-editor-preview-open") === "1"; } catch {}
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
    if (m.getDraggable() !== canDrag) {
      m.setDraggable(canDrag);
    }
    const it = state.umbrellas.find((entry) => entry.id === mid);
    if (it) {
      setMarkerVisual(m, it, { animate: true });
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
  if (!SITE_SETTINGS?.markerGroups) return;
  const activeIds = new Set(listMarkerGroups(state.umbrellas).map((entry) => entry.id));
  let removed = false;
  for (const key of Object.keys(SITE_SETTINGS.markerGroups)) {
    if (!activeIds.has(key)) {
      delete SITE_SETTINGS.markerGroups[key];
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
    if (SITE_SETTINGS?.markerGroups && Object.prototype.hasOwnProperty.call(SITE_SETTINGS.markerGroups, groupId)) {
      delete SITE_SETTINGS.markerGroups[groupId];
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

if (IS_LOCAL) {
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

const mapStyles = [
  {
    featureType: "all",
    elementType: "labels.text.fill",
    stylers: [{ color: "#4d5a56" }],
  },
  {
    featureType: "all",
    elementType: "labels.text.stroke",
    stylers: [{ color: "#f4f3ed" }, { weight: 2 }],
  },
  {
    featureType: "landscape",
    elementType: "geometry",
    stylers: [{ color: "#e5e7dd" }],
  },
  // Default look (what end users see): POI + transit hidden, road names kept.
  // The edit-mode tuning panel (T8) layers overrides on top of this.
  {
    featureType: "poi",
    stylers: [{ visibility: "off" }],
  },
  {
    featureType: "road",
    elementType: "geometry",
    stylers: [{ color: "#cbd1ca" }],
  },
  {
    featureType: "road.arterial",
    elementType: "geometry",
    stylers: [{ color: "#b8c2bc" }],
  },
  {
    featureType: "transit",
    stylers: [{ visibility: "off" }],
  },
  {
    featureType: "water",
    elementType: "geometry",
    stylers: [{ color: "#93aaa7" }],
  },
];

// T8: an edit-mode-only DEV TUNING tool for whole-category map styling (not shown
// to end users). Google Maps can only style by category (featureType/elementType),
// never one road/shop. Each category can be 自動/显示/淡化/隐藏 (auto = base
// default, fade = lightened) plus an optional zoom threshold (hidden below it).
// The choices persist in localStorage (per-machine) as TWO independent sets — the
// plain map and the satellite map each keep their own (用户); editing the one you're
// looking at never touches the other. End users (no localStorage, no edit mode) just
// get the base look. Tuned values are meant to be read off + baked into mapStyles.
const MAP_LAYER_CATEGORIES = [
  { key: "poiLabels", label: "店铺・地点名（POI文字）", featureType: "poi", elementType: "labels" },
  { key: "poiIcons", label: "POI图标", featureType: "poi", elementType: "labels.icon" },
  { key: "poiBusiness", label: "店铺", featureType: "poi.business" },
  { key: "poiPark", label: "公园・绿地", featureType: "poi.park" },
  { key: "poiAttraction", label: "景点", featureType: "poi.attraction" },
  { key: "roadLabels", label: "道路名", featureType: "road", elementType: "labels" },
  { key: "roadGeometry", label: "道路线条", featureType: "road", elementType: "geometry" },
  { key: "highway", label: "高速公路", featureType: "road.highway" },
  { key: "transit", label: "公共交通", featureType: "transit" },
  { key: "transitLabels", label: "车站・公交站名", featureType: "transit", elementType: "labels" },
  { key: "administrative", label: "行政区划文字", featureType: "administrative", elementType: "labels" },
  { key: "waterLabels", label: "水域名", featureType: "water", elementType: "labels" },
  { key: "landscape", label: "地形・建筑", featureType: "landscape", elementType: "geometry" },
];

const MAP_CATEGORY_STORAGE_KEY = "fu-map-layers";
const MAP_VIS_CYCLE = ["auto", "show", "fade", "hide"];
const MAP_VIS_LABELS = {
  auto: "自动",
  show: "显示",
  fade: "淡化",
  hide: "隐藏",
};

// Each category state = { vis: auto|show|fade|hide, zoom: "" | number, zoomMax: ""
// | number } — visible only from `zoom` up to `zoomMax` (either side blank = no
// limit on that side, 用户 #4). The tuning is kept as THREE independent sets (用户
// T6): 普通地图(roadmap) / 卫星1(sat1, 文字なし) / 卫星2(sat2, 文字あり). Editing
// the one you're looking at never touches the others.
function defaultMapCategorySet() {
  const out = {};
  MAP_LAYER_CATEGORIES.forEach((c) => {
    out[c.key] = { vis: "auto", zoom: "", zoomMax: "" };
  });
  return out;
}

// 以下三套 hard*Set = 代码里写死的回退默认值（万一 data/site-settings.json 没加载到）。
// 正常情况下线上默认值来自 site-settings.json（本机面板调完自动写回那个文件），由
// defaultCategorySetFor 叠加在这三套之上。改线上观感应改 site-settings.json，不必改这里。

// 普通地图（roadmap）：只把 POI 文字/图标压到 zoom≥19 才出，其余保持自动。
function hardRoadmapSet() {
  const out = defaultMapCategorySet();
  out.poiLabels = { vis: "auto", zoom: 19, zoomMax: "" };
  out.poiIcons = { vis: "fade", zoom: 19, zoomMax: "" };
  return out;
}

// 卫星1（sat1，文字なし）：几乎全部隐藏，只留行政名/水域名；公共交通只在 zoom 14~17.5 之间露一下。
function hardSat1Set() {
  const out = defaultMapCategorySet();
  [
    "poiLabels",
    "poiIcons",
    "poiBusiness",
    "poiPark",
    "poiAttraction",
    "roadLabels",
    "roadGeometry",
    "highway",
    "transitLabels",
    "landscape",
  ].forEach((k) => {
    if (out[k]) out[k].vis = "hide";
  });
  out.transit = { vis: "hide", zoom: 14, zoomMax: 17.5 };
  ["administrative", "waterLabels"].forEach((k) => {
    if (out[k]) out[k].vis = "show";
  });
  return out;
}

// 卫星2（sat2，文字あり）：卫星底图默认藏掉所有文字，这里把常用文字类重新打开；POI 图标淡化、
// 道路线隐藏、店铺/公园保持自动。
function hardSat2Set() {
  const out = defaultMapCategorySet();
  [
    "poiLabels",
    "poiAttraction",
    "roadLabels",
    "highway",
    "transit",
    "transitLabels",
    "administrative",
    "waterLabels",
    "landscape",
  ].forEach((k) => {
    if (out[k]) out[k].vis = "show";
  });
  out.poiIcons.vis = "fade";
  out.roadGeometry.vis = "hide";
  return out;
}

function mergeMapCategorySet(target, saved) {
  if (!saved || typeof saved !== "object") {
    return target;
  }
  MAP_LAYER_CATEGORIES.forEach((c) => {
    const s = saved[c.key];
    if (s && typeof s === "object") {
      if (MAP_VIS_CYCLE.includes(s.vis)) target[c.key].vis = s.vis;
      if (s.zoom === "" || Number.isFinite(Number(s.zoom))) target[c.key].zoom = s.zoom === "" ? "" : Number(s.zoom);
      if (s.zoomMax === "" || Number.isFinite(Number(s.zoomMax))) target[c.key].zoomMax = s.zoomMax == null || s.zoomMax === "" ? "" : Number(s.zoomMax);
    }
  });
  return target;
}

function loadMapCategoryState() {
  const out = {
    roadmap: defaultCategorySetFor("roadmap"),
    sat1: defaultCategorySetFor("sat1"),
    sat2: defaultCategorySetFor("sat2"),
  };
  try {
    const saved = JSON.parse(localStorage.getItem(MAP_CATEGORY_STORAGE_KEY) || "{}");
    // New format: { roadmap, sat1, sat2 }. Older format: { roadmap, satellite }
    // (satellite tuning was the labels state → migrate onto sat2). Oldest (flat)
    // format: category keys at the top level → migrate onto roadmap + sat2.
    if (saved.sat1 || saved.sat2) {
      mergeMapCategorySet(out.roadmap, saved.roadmap);
      mergeMapCategorySet(out.sat1, saved.sat1);
      mergeMapCategorySet(out.sat2, saved.sat2);
    } else if (saved.roadmap || saved.satellite) {
      mergeMapCategorySet(out.roadmap, saved.roadmap);
      mergeMapCategorySet(out.sat2, saved.satellite);
    } else {
      mergeMapCategorySet(out.roadmap, saved);
      mergeMapCategorySet(out.sat2, saved);
    }
  } catch {
    /* ignore corrupt storage */
  }
  return out;
}

// Which of the three sets is currently active: roadmap, or (on satellite) sat1/sat2
// depending on the 文字 toggle (用户 T6).
function activeMapBaseKey() {
  if (state.mapBase === "roadmap") {
    return "roadmap";
  }
  return state.mapLabels ? "sat2" : "sat1";
}

// The default tuning set for a given map key (roadmap / sat1 / sat2). Starts from
// the hardcoded fallback, then overlays data/site-settings.json (the online default
// that the local panel writes back to) so end-users see the tuned look.
function defaultCategorySetFor(key) {
  const base = key === "sat1" ? hardSat1Set() : key === "sat2" ? hardSat2Set() : hardRoadmapSet();
  const fromFile = SITE_SETTINGS?.mapLayers?.[key];
  return fromFile ? mergeMapCategorySet(base, fromFile) : base;
}

// The tuning set for whichever map is currently showing (edits target this one).
function activeMapCategoryState() {
  const key = activeMapBaseKey();
  if (!state.mapCategoryState) {
    return defaultCategorySetFor(key);
  }
  if (!state.mapCategoryState[key]) {
    state.mapCategoryState[key] = defaultCategorySetFor(key);
  }
  return state.mapCategoryState[key];
}

function saveMapCategoryState() {
  try {
    localStorage.setItem(MAP_CATEGORY_STORAGE_KEY, JSON.stringify(state.mapCategoryState));
  } catch {
    /* ignore storage failure */
  }
  persistSiteSettings();
}

// Build the style override rules from the dev tuning state. Applied on top of the
// base styles for both maps; "auto" categories add nothing (use base) unless a
// zoom threshold forces a hide below that zoom.
function categoryStyleRules() {
  if (!state.mapCategoryState) {
    return [];
  }
  const st = activeMapCategoryState();
  const zoom = state.map?.getZoom?.() ?? DEFAULT_MAP_ZOOM;
  const rules = [];
  const push = (c, stylers) => {
    const rule = { featureType: c.featureType, stylers };
    if (c.elementType) {
      rule.elementType = c.elementType;
    }
    rules.push(rule);
  };
  MAP_LAYER_CATEGORIES.forEach((c) => {
    const s = st[c.key] || { vis: "auto", zoom: "", zoomMax: "" };
    const min = s.zoom !== "" && Number.isFinite(Number(s.zoom)) ? Number(s.zoom) : null;
    const max = s.zoomMax !== "" && s.zoomMax != null && Number.isFinite(Number(s.zoomMax)) ? Number(s.zoomMax) : null;
    let vis = s.vis;
    // Outside the [min, max] zoom window → hidden, whatever the base says (用户 #4:
    // a category can now also DISAPPEAR again past a second, upper threshold).
    if ((min !== null && zoom < min) || (max !== null && zoom > max)) {
      vis = "hide";
    }
    if (vis === "auto") {
      return; // use the base style
    }
    if (vis === "show") {
      push(c, [{ visibility: "on" }]);
    } else if (vis === "fade") {
      push(c, [{ visibility: "on" }, { lightness: 50 }, { gamma: 1.8 }]);
    } else if (vis === "hide") {
      push(c, [{ visibility: "off" }]);
    }
  });
  return rules;
}

// True if any category has a zoom threshold (either bound) set — then styles must
// be re-applied on zoom_changed for both maps.
function anyCategoryHasThreshold() {
  const st = activeMapCategoryState() || {};
  return MAP_LAYER_CATEGORIES.some((c) => {
    const isNum = (z) => z !== "" && z != null && Number.isFinite(Number(z));
    return isNum(st[c.key]?.zoom) || isNum(st[c.key]?.zoomMax);
  });
}

// The satellite base look. 用户 T5/T6: satellite always renders on the "hybrid" type
// (so a label layer exists), and this base turns EVERY label off + hides the road
// lines — a clean, label-free image. Nothing can leak through because the off rule is
// featureType-agnostic (elementType:"labels" with no featureType = all features). The
// per-category filter set (卫星1 / 卫星2) then layers specific labels back ON top.
const SATELLITE_BASE_STYLES = [
  { featureType: "road", elementType: "geometry", stylers: [{ visibility: "off" }] },
  { elementType: "labels", stylers: [{ visibility: "off" }] },
];

// v567：手机端地图视图上下各延伸 180px，预滚到 180px 并锁死（仅放行地图画布、已展开且确实可滚的详情内容区、可滚列表及编辑抽屉）。
(() => {
  const MOBILE_TOP_BLEED_PX = 180;
  const isMobileMapView = () =>
    document.body.classList.contains("view-map") && window.matchMedia("(max-width: 820px)").matches;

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
