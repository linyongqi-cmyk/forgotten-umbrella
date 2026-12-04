import { GOOGLE_MAPS_API_KEY } from "./config.js";

const MOBILE_VIEWPORT_QUERY = "(max-width: 820px)";
function isMobileViewport() {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.(MOBILE_VIEWPORT_QUERY)?.matches);
}
import { attachBubbleShape } from "./popover-bubble.js?v=517";
import {
  DEFAULT_AUTO_MARKER_CLUSTER_MAX_ZOOM,
  autoClusterMarkerItems,
  autoMarkerGroupFocusTarget,
  sanitizeAutoMarkerClusterMaxZoom,
} from "./auto-marker-groups.mjs";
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
  archiveMode: "statsFw",
  archiveStatsCompact: true,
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
  statsScopeOwn: { ja: "Fieldwork", en: "Fieldwork" },
  statsScopeContributed: { ja: "Contributed", en: "Contributed" },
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
    ja: "LIN YONGQI による観察プロジェクト。\n都市の日常に潜む、人とモノの微かな痕跡を記録しています。",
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
// 空行分段，段内的单个换行保留为普通换行。
function splitTextParagraphs(input) {
  const arr = Array.isArray(input) ? input : [input];
  const out = [];
  for (const item of arr) {
    if (item == null) continue;
    const parts = String(item).replace(/\r\n?/g, "\n").split(/\n[ \t]*\n+/);
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed) out.push(trimmed);
    }
  }
  return out;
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
  renderLegend();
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
  welcomeGpsBtn: document.querySelector("#welcome-gps-btn"),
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
  welcomeBlurToggle: document.querySelector("#welcome-blur-toggle"),
  welcomeBlurPanel: document.querySelector("#welcome-blur-panel"),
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
let localEditor = null;
let mobileFocusGestureTipShown = false;

function loadLocalEditorStyles() {
  if (document.querySelector("link[data-local-editor-css]")) return;
  const files = [
    "styles/editor/01-toolbar-forms.css?v=802",
    "styles/editor/02-panels-preview.css?v=802",
    "styles/editor/03-layout-skeleton.css?v=802",
    "styles/editor/04-cards-dock.css?v=802",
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
    set MARKER_SETTINGS(v) { MARKER_SETTINGS = v; },
    get THEME() { return THEME; },
    set THEME(v) { THEME = v; },
    get SITE_SETTINGS() { return SITE_SETTINGS; },
    set SITE_SETTINGS(v) { SITE_SETTINGS = v; },
    // 公共工具与前台渲染函数
    localize,
    renderAbout,
    renderLegend,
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
    setupPanelResizers,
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

init();

async function init() {
  if (IS_LOCAL) {
    loadLocalEditorStyles();
  }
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
  renderWelcomeCopy();
  bindEvents();
  applyLanguage();
  syncLanguageMenu();
  render();
  await initGoogleMap();
  render();
  if (IS_LOCAL) {
    const { initLocalEditor } = await import("./editor.js?v=802");
    localEditor = initLocalEditor(createEditorContext());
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

function emptyTexts() {
  return {
    welcomeIntro: { ja: [], en: [] },
    statsIntro: { ja: "", en: "" },
    timeIntro: { ja: "", en: "" },
    typeAllIntro: { ja: [], en: [] },
    typeDescriptions: {},
    about: emptyAbout(),
  };
}

let TEXTS = emptyTexts();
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
      timeIntro: {
        ja: String(raw?.timeIntro?.ja || ""),
        en: String(raw?.timeIntro?.en || ""),
      },
      welcomeIntro: normalizeTypeAllIntro(raw?.welcomeIntro),
      typeAllIntro: normalizeTypeAllIntro(raw?.typeAllIntro),
      typeDescriptions: raw?.typeDescriptions && typeof raw.typeDescriptions === "object" ? raw.typeDescriptions : {},
      about: {
        section1: normalizeAboutSection(raw?.about?.section1),
        section2: normalizeAboutSection(raw?.about?.section2),
      },
    };
  } catch (error) {
    console.error(error);
    return emptyTexts();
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
  overlaySize: 13, overlayLine: 1.45, overlayWeight: 300, overlayGap: 5,
  dialogueSize: 14, dialogueLine: 1.45, dialogueWeight: 300, dialogueGap: 5,
  paraSize: 14, paraLine: 1.45, paraWeight: 300, paraGap: 8,
  idSize: 20, idLine: 1.2, idWeight: 500,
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
const WEIGHT_RANGE = { min: 300, max: 500, step: 200 };
const THEME_RANGES = {
  iconStroke: { min: 1, max: 3, step: 0.1 },
  overlaySize: SIZE_RANGE, overlayLine: LINE_RANGE, overlayWeight: WEIGHT_RANGE,
  overlayGap: { min: 0, max: 30, step: 1 },
  dialogueSize: SIZE_RANGE, dialogueLine: LINE_RANGE, dialogueWeight: WEIGHT_RANGE,
  dialogueGap: { min: 0, max: 30, step: 1 },
  paraSize: SIZE_RANGE, paraLine: LINE_RANGE, paraWeight: WEIGHT_RANGE,
  paraGap: { min: 0, max: 30, step: 1 },
  idSize: { min: 12, max: 32, step: 1 }, idLine: LINE_RANGE, idWeight: WEIGHT_RANGE,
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
  if (r === WEIGHT_RANGE) return n < 500 ? 300 : 500;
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
    closeFocusMode({ resetZoom: false });
  }
  if (els.mapView && !els.mapView.classList.contains("is-list-collapsed")) {
    collapseListPanel();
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
        closeFocusMode({ resetZoom: false });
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
  els.welcomeGpsBtn?.addEventListener("click", requestWelcomeLocation);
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
      state.blurSettings = loadBlurSettings();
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

  // 新欢迎页已有独立的 Enter 胶囊按钮，桌面/触摸端统一点击按钮进入，避免小屏滑动阅读简介时误触。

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
  { key: "welcomeBlur", cssVar: "--welcome-blur", group: "welcome", label: "模糊强度", min: 0, max: 60, step: 1, unit: "px", def: 32 },
  { key: "welcomeTint", cssVar: "--welcome-tint", group: "welcome", label: "雾面浓度", min: 0, max: 0.95, step: 0.02, unit: "", def: 0.48 },
  { key: "welcomeSat", cssVar: "--welcome-sat", group: "welcome", label: "底图饱和度", min: 0, max: 2, step: 0.05, unit: "", def: 0.82 },
  { key: "welcomeVignette", cssVar: "--welcome-vignette", group: "welcome", label: "暗角强度", min: 0, max: 1.5, step: 0.02, unit: "", def: 0.14 },
  { key: "welcomeGrain", cssVar: "--welcome-grain", group: "welcome", label: "颗粒强度", min: 0, max: 0.6, step: 0.01, unit: "", def: 0.08 },
  { key: "welcomeGrainSize", cssVar: "--welcome-grain-size", group: "welcome", label: "颗粒大小", min: 60, max: 400, step: 10, unit: "px", def: 140 },
  { key: "welcomeGrainContrast", cssVar: "--welcome-grain-contrast", group: "welcome", label: "颗粒密度", min: 0.5, max: 3, step: 0.1, unit: "", def: 1.2 },
  { key: "mapVignette", cssVar: "--map-vignette", group: "mapVignette", label: "暗角强度", min: 0, max: 1, step: 0.02, unit: "", def: 0.58 },
  { key: "mapVignetteSpread", cssVar: "--map-vignette-spread", group: "mapVignette", label: "透明中心", min: 0, max: 90, step: 1, unit: "%", def: 35 },
  { key: "mapVignetteFeather", cssVar: "--map-vignette-feather", group: "mapVignette", label: "边缘羽化", min: 10, max: 120, step: 1, unit: "%", def: 65 },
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
  localEditor?.syncWorkbenchDrawers();
  if (state.blurAdjustOpen) {
    if (!els.mapView?.classList.contains("is-focus-mode") && !state.blurPreviewKind) {
      startBlurPreview("approx");
      return;
    }
    renderBlurAdjust();
  }
}

function resetWelcomeBlurSettings() {
  if (!state.blurSettings) {
    state.blurSettings = loadBlurSettings();
  }
  BLUR_PARAMS.filter((p) => p.group === "welcome" || p.group === "mapVignette").forEach((p) => {
    state.blurSettings[p.key] = p.def;
  });
  applyBlurSettings(state.blurSettings);
  renderWelcomeBlurAdjust();
}

function syncWelcomeBlurAdjust() {
  if (!state.blurSettings) {
    state.blurSettings = loadBlurSettings();
  }
  const show = IS_LOCAL;
  const wrap = document.querySelector("#welcome-blur-adjust");
  if (wrap) {
    wrap.hidden = !show;
  }
  if (!show || !state.welcomeBlurOpen) {
    state.welcomePreviewActive = false;
  }
  if (els.welcomeBlurToggle) {
    els.welcomeBlurToggle.setAttribute("aria-expanded", String(Boolean(state.welcomeBlurOpen)));
    els.welcomeBlurToggle.classList.toggle("is-active", Boolean(state.welcomeBlurOpen));
  }
  if (els.welcomeBlurPanel) {
    els.welcomeBlurPanel.hidden = !state.welcomeBlurOpen;
  }
  const previewOn = Boolean(state.welcomeBlurOpen && state.welcomePreviewActive);
  document.body.classList.toggle("is-welcome-preview", previewOn);
  const showWelcome = previewOn || !document.body.classList.contains("is-entered");
  if (els.welcome) {
    els.welcome.hidden = !showWelcome;
  }
  if (els.welcomeBlur) {
    els.welcomeBlur.hidden = !showWelcome;
  }
  if (state.googleReady) {
    renderMapMarkers(filteredUmbrellas());
  }
  localEditor?.syncWorkbenchDrawers();
  if (state.welcomeBlurOpen) {
    renderWelcomeBlurAdjust();
  }
}

function renderWelcomeBlurAdjust() {
  if (!els.welcomeBlurPanel || !state.welcomeBlurOpen) {
    return;
  }
  const renderRows = (group) =>
    BLUR_PARAMS.filter((p) => p.group === group)
      .map((p) => {
        const val = state.blurSettings[p.key];
        return `
          <label class="blur-adjust-row">
            <span>${p.label}</span>
            <input type="range" min="${p.min}" max="${p.max}" step="${p.step}" value="${val}" data-blur-key="${p.key}" aria-label="${p.label}" />
            <input class="blur-adjust-num" type="number" min="${p.min}" max="${p.max}" step="${p.step}" value="${val}" data-blur-num="${p.key}" aria-label="${p.label}数值" />
          </label>`;
      })
      .join("");
  const previewOn = Boolean(state.welcomePreviewActive);
  els.welcomeBlurPanel.innerHTML = `
    <div class="blur-adjust-group">
      <div class="blur-adjust-grouphead">
        <span>欢迎页雾面 / 暗角 / 颗粒</span>
        <button type="button" class="blur-adjust-preview${previewOn ? " is-on" : ""}" data-welcome-preview-toggle>${previewOn ? "关闭预览" : "预览欢迎页"}</button>
      </div>
      ${renderRows("welcome")}
    </div>
    <div class="blur-adjust-group">
      <div class="blur-adjust-grouphead">
        <span>桌面地图四角暗角</span>
      </div>
      ${renderRows("mapVignette")}
    </div>
  `;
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
  document.querySelectorAll("#language-toggle .lang-opt, #about-lang-toggle .lang-opt").forEach((opt) => {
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
  state.stopWelcomeCrosshair?.();
  document.body.classList.add("is-entered");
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
  const ownItems = statsScopeItems("own");
  els.archiveContent.innerHTML = `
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

  const toolbarEl = document.getElementById("archive-own-toolbar");
  const wasTypeLayout = Boolean(toolbarEl?.classList.contains("is-type-layout"));
  const prevToolbarHeight = wasTypeLayout && mode === "type" ? toolbarEl.getBoundingClientRect().height : 0;
  toolbarEl?.classList.toggle("is-type-layout", mode === "type");

  const modeIntroEl = document.getElementById("archive-mode-intro");
  const typeDescChanged = updateArchiveModeIntro(modeIntroEl, mode, wasTypeLayout);

  if (mode === "statsFw") {
    renderStats();
    return;
  }

  if (mode === "type") {
    const sorted = sortArchiveItems(filterArchiveItems(fieldwork));
    els.archiveContent.innerHTML = `
      <div class="photo-grid${typeDescChanged ? " is-type-entering" : ""}">
        ${sorted.map((item) => renderPhotoCard(item)).join("")}
      </div>
    `;
    syncTypeDescUnifiedWidth();
    if (typeDescChanged && toolbarEl && prevToolbarHeight > 0) {
      animateTypeToolbarHeight(toolbarEl, prevToolbarHeight);
      const descEl = modeIntroEl?.querySelector(".archive-type-desc");
      if (descEl) descEl.classList.add("is-type-entering");
    }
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

function renderStatsIntroHtml(text) {
  const introJustify = state.lang === "ja" ? " is-justify" : "";
  const paras = splitTextParagraphs(text);
  return paras.map((p) => `<p class="stats-intro${introJustify}">${renderCopyParagraph(p)}</p>`).join("");
}

function updateArchiveModeIntro(modeIntroEl, mode, wasTypeLayout) {
  if (!modeIntroEl) return false;
  let html = "";
  if (mode === "statsFw" || mode === "statsContrib") {
    const intro = TEXTS.statsIntro[state.lang] || TEXTS.statsIntro.ja || TEXTS.statsIntro.en || "";
    html = renderStatsIntroHtml(intro);
  } else if (mode === "time") {
    const tpl = TEXTS.timeIntro?.[state.lang] || TEXTS.timeIntro?.ja || TEXTS.timeIntro?.en || "";
    const range = getArchiveTimeRange(state.umbrellas);
    const intro = tpl
      .replace("{earliest}", range.earliest)
      .replace("{latest}", range.latest)
      .replace("{count}", String(state.umbrellas.length));
    html = renderStatsIntroHtml(intro);
  } else if (mode === "type") {
    const desc = state.archiveSubfilter === "all"
      ? TEXTS.typeAllIntro
      : TEXTS.typeDescriptions[state.archiveSubfilter];
    html = renderTypeIntro(desc);
  }
  const typeDescChanged = mode === "type" && wasTypeLayout && modeIntroEl.innerHTML !== html;
  modeIntroEl.innerHTML = html;
  modeIntroEl.hidden = !html;
  return typeDescChanged;
}

// 类型说明文渲染（all 总说明 / 单个 type 说明共用）。日语两端对齐、英语左对齐。
function renderTypeIntro(desc) {
  const raw = desc ? desc[state.lang] || desc.ja || desc.en || [] : [];
  const paras = splitTextParagraphs(raw);
  if (!paras.length) {
    return "";
  }
  const justifyClass = state.lang === "ja" ? " is-justify" : "";
  return `<div class="archive-type-desc${justifyClass}">${paras.map((p) => `<p>${renderCopyParagraph(p)}</p>`).join("")}</div>`;
}

// 方案1：切换 type 时平滑过渡顶部工具区高度（避免下方照片网格瞬间上下跳位），支持快速连点打断。
let typeToolbarHeightTimer = 0;
function animateTypeToolbarHeight(toolbarEl, prevHeight) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }
  if (typeToolbarHeightTimer) {
    clearTimeout(typeToolbarHeightTimer);
    typeToolbarHeightTimer = 0;
  }
  toolbarEl.style.transition = "none";
  toolbarEl.style.height = "auto";
  const nextHeight = toolbarEl.getBoundingClientRect().height;
  if (Math.abs(nextHeight - prevHeight) <= 1) {
    toolbarEl.style.height = "";
    toolbarEl.style.transition = "";
    toolbarEl.style.overflow = "";
    return;
  }
  toolbarEl.style.height = `${prevHeight}px`;
  toolbarEl.style.overflow = "hidden";
  void toolbarEl.offsetHeight;
  toolbarEl.style.transition = "height 240ms cubic-bezier(0.23, 1, 0.32, 1)";
  toolbarEl.style.height = `${nextHeight}px`;
  typeToolbarHeightTimer = setTimeout(() => {
    toolbarEl.style.height = "";
    toolbarEl.style.transition = "";
    toolbarEl.style.overflow = "";
    typeToolbarHeightTimer = 0;
  }, 260);
}

// 方案1：实测左侧筛选栏高度，二分反推当前语言下所有 type 说明都能不超过该高度的最小统一宽度。
let lastTypeDescMeasureKey = "";
function syncTypeDescUnifiedWidth(force = false) {
  const toolbarEl = document.getElementById("archive-own-toolbar");
  const modeIntroEl = document.getElementById("archive-mode-intro");
  if (!toolbarEl || !modeIntroEl || !els.archiveSecondary || !toolbarEl.classList.contains("is-type-layout")) {
    return;
  }
  if (isMobileViewport()) {
    toolbarEl.style.removeProperty("--type-desc-width");
    lastTypeDescMeasureKey = "";
    return;
  }
  const filterHeight = Math.floor(els.archiveSecondary.getBoundingClientRect().height);
  const availWidth = Math.floor(modeIntroEl.getBoundingClientRect().width);
  if (filterHeight <= 0 || availWidth <= 0) return;

  const key = `${state.lang}|${filterHeight}|${availWidth}`;
  if (!force && key === lastTypeDescMeasureKey) return;

  const allDescs = [TEXTS.typeAllIntro, ...Object.values(TEXTS.typeDescriptions || {})]
    .map((d) => {
      const paras = splitTextParagraphs(d ? d[state.lang] || d.ja || d.en || [] : []);
      return paras.length ? paras : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.join("").length - a.join("").length);

  if (!allDescs.length) return;

  const probe = document.createElement("div");
  probe.className = `archive-type-desc${state.lang === "ja" ? " is-justify" : ""}`;
  probe.style.cssText = "position:absolute;top:0;left:0;visibility:hidden;pointer-events:none;max-width:none;";
  const prevPos = modeIntroEl.style.position;
  if (getComputedStyle(modeIntroEl).position === "static") {
    modeIntroEl.style.position = "relative";
  }
  modeIntroEl.appendChild(probe);

  const htmlList = allDescs.map((paras) => paras.map((p) => `<p>${renderCopyParagraph(p)}</p>`).join(""));
  const fits = (w) => {
    probe.style.width = `${w}px`;
    for (const html of htmlList) {
      probe.innerHTML = html;
      if (probe.getBoundingClientRect().height > filterHeight + 1) {
        return false;
      }
    }
    return true;
  };

  let lo = Math.min(260, availWidth);
  let hi = availWidth;
  let best = hi;
  if (fits(lo)) {
    best = lo;
  } else if (fits(hi)) {
    while (hi - lo > 4) {
      const mid = Math.floor((lo + hi) / 2);
      if (fits(mid)) {
        best = mid;
        hi = mid;
      } else {
        lo = mid;
      }
    }
    best = Math.min(availWidth, best + 4);
  }

  probe.remove();
  modeIntroEl.style.position = prevPos;
  toolbarEl.style.setProperty("--type-desc-width", `${best}px`);
  lastTypeDescMeasureKey = key;
}

window.addEventListener("resize", () => {
  if (state.archiveMode === "type" && document.body.classList.contains("view-archive")) {
    syncTypeDescUnifiedWidth();
  }
});
document.fonts?.ready?.then(() => {
  if (state.archiveMode === "type" && document.body.classList.contains("view-archive")) {
    syncTypeDescUnifiedWidth(true);
  }
});

// 时间页引言用：扫描全部记录，找出最早与最新日期（优先 YYYY/MM/DD，缺失则降级为 YYYY/MM 或 YYYY）。
function getArchiveTimeRange(items) {
  const parsed = [];
  for (const item of items || []) {
    const raw = String(item.time || item.photoTime || "").trim();
    if (!raw) continue;
    const m = raw.match(/(\d{4})(?:[\/.\-年](\d{1,2})(?:[\/.\-月](\d{1,2}))?)?/);
    if (!m) continue;
    const y = Number(m[1]);
    const mo = m[2] ? Number(m[2]) : null;
    const d = m[3] ? Number(m[3]) : null;
    if (!Number.isFinite(y) || y < 2000 || y > 2100) continue;
    const pad2 = (n) => String(n).padStart(2, "0");
    const label = d != null ? `${y}/${pad2(mo)}/${pad2(d)}` : mo != null ? `${y}/${pad2(mo)}` : String(y);
    const sortKey = y * 10000 + (mo ?? 0) * 100 + (d ?? 0);
    parsed.push({ sortKey, label });
  }
  if (!parsed.length) return { earliest: "—", latest: "—" };
  parsed.sort((a, b) => a.sortKey - b.sortKey);
  return { earliest: parsed[0].label, latest: parsed[parsed.length - 1].label };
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
      let isOpen;
      if (toggleKey && ownerKey === toggleKey) {
        isOpen = !box.classList.contains("is-open");
      } else {
        isOpen = ancestorKeys.has(ownerKey);
      }
      box.classList.toggle("is-open", isOpen);
      box.setAttribute("aria-hidden", String(!isOpen));
      if ("inert" in box) box.inert = !isOpen;
      const ownerRow = desktopRoot.querySelector(`.archive-place-tree-row[data-row-key="${CSS.escape(ownerKey)}"]`);
      ownerRow?.classList.toggle("is-expanded", isOpen);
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
    ? `<div class="archive-place-tree-children" data-children-of="${escapeHtml(group.key)}" aria-hidden="true"><div class="archive-place-tree-children-inner">${children
        .map((child) => renderArchivePlaceTreeRow(child, selectedKey, depth + 1))
        .join("")}</div></div>`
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

  if (state.archiveMode === "time") {
    const timeOptions = [
      {
        order: "desc",
        label: state.lang === "ja" ? "新しい順" : "Newest",
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg>',
      },
      {
        order: "asc",
        label: state.lang === "ja" ? "古い順" : "Oldest",
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg>',
      },
    ];
    els.archiveSecondary.hidden = false;
    els.archiveSecondary.innerHTML = timeOptions
      .map(
        (option) => `
          <button class="archive-subcontrol has-sort-ico ${option.order === state.archiveOrder ? "is-active" : ""}" data-archive-time-order="${option.order}" type="button" aria-pressed="${option.order === state.archiveOrder}">
            <span>${option.label}</span>${option.icon}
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
    { key: "all", name: "All", count: items.length },
    ...Array.from(counts.entries()).map(([key, count]) => ({ key, name: key, count })),
  ];

  els.archiveSecondary.hidden = false;
  els.archiveSecondary.innerHTML = options
    .map(
      (option) => `
        <button class="archive-subcontrol ${option.key === state.archiveSubfilter ? "is-active" : ""}" data-archive-subfilter="${option.key}" type="button">
          <span class="archive-type-filter-label">${escapeHtml(option.name)}</span>
          <span class="archive-type-filter-count">${option.count}</span>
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
  document.body.classList.remove("view-archive", "view-about");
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
    navigator.serviceWorker.register("sw.js?v=802", { updateViaCache: "none" });
  }
}

// 本地编辑器已按 IS_LOCAL 拆出至 editor.js 并通过 initLocalEditor(ctx) 动态加载。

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
