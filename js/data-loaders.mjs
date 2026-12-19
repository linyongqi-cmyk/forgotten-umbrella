import { sanitizeAutoMarkerClusterMaxZoom } from "./auto-marker-groups.mjs";
import { sanitizeMarkerGroupSettingsMap, sanitizeMarkerGroupStyle } from "./marker-groups.mjs";
import {
  formatCategoryType,
  normalizeLocationLevels,
  formatLocationLevels,
  buildObjectText,
  buildObjectGroups,
  statusTextFromUnits,
  statusLinesFromUnits,
} from "./record-format.mjs";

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

export function emptyTexts() {
  return {
    welcomeIntro: { ja: [], en: [] },
    statsIntro: { ja: "", en: "" },
    timeIntro: { ja: "", en: "" },
    typeAllIntro: { ja: [], en: [] },
    typeDescriptions: {},
    about: emptyAbout(),
  };
}

// 任务6：把 typeAllIntro 规整成 { ja:[段落], en:[段落] }（Type 标签 all 下的总说明文）。
function normalizeTypeAllIntro(raw) {
  const toParas = (v) => (Array.isArray(v) ? v.map((p) => String(p || "")).filter(Boolean) : []);
  return { ja: toParas(raw?.ja), en: toParas(raw?.en) };
}

export async function loadTexts() {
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

export async function loadSiteSettings() {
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
export const THEME_DEFAULTS = {
  iconStroke: 1.8,
  overlaySize: 13, overlayLine: 1.45, overlayWeight: 400, overlayGap: 5,
  dialogueSize: 14, dialogueLine: 1.45, dialogueWeight: 400, dialogueGap: 5,
  paraSize: 14, paraLine: 1.45, paraWeight: 400, paraGap: 8,
  idSize: 20, idLine: 1.2, idWeight: 400,
  // 任务6：手机端详情抽屉手势的可调参数（存进 data/theme.json，手机打开线上就吃这套值）。
  // sheetFollow=跟手系数(拖动位移倍率,1=1:1)；sheetSnapRatio=换档吸附阈值(占 peek↔full 行程比)；
  // sheetExitRatio=下滑退出距离(占屏高比,另有 150px 下限)；sheetSnapMs=吸附/回弹动画时长；
  // sheetExitMs=下滑退出滑出动画时长；sheetInertia=惯性(把松手时的速度折算成多少 ms 的额外位移,0=关)；
  // sheetExitFade=下滑退出时抽屉最低透明度。
  sheetFollow: 1.0, sheetSnapRatio: 0.28, sheetExitRatio: 0.22,
  sheetSnapMs: 300, sheetExitMs: 260, sheetInertia: 120, sheetExitFade: 0.2,
  lightBg: "#e6e7dd", darkBg: "#141515",
};

export const DEFAULT_MARKER_SVG = `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M12 1C7.6 1 4 4.6 4 9c0 3.2 1.7 5.5 3.4 7.7 1.7 2.2 3.3 4.5 4.2 6.8.1.3.7.3.8 0 .9-2.3 2.5-4.6 4.2-6.8C18.3 14.5 20 12.2 20 9c0-4.4-3.6-8-8-8z"/><circle cx="12" cy="9" r="3"/></svg>`;
export const MARKER_CATEGORY_KEYS = ["own", "own-title", "contrib", "contrib-story", "contrib-blurred"];
export const MARKER_STATE_KEYS = ["focused"];
export const MARKER_LINE_KEYS = ["line1", "line2", "line3"];
export const MARKER_REGION_KEYS = ["region1", "region2", "region3"];
export const MARKER_STATE_LABELS = {
  listSelected: "展开列表选中状态",
  focused: "点击后聚焦状态",
};
export const MARKER_STATE_SHORT_LABELS = {
  listSelected: "列表选中",
  focused: "聚焦",
};

function defaultMarkerStateCategories() {
  return Object.fromEntries(MARKER_CATEGORY_KEYS.map((cat) => [cat, {
    lineColors: Object.fromEntries(MARKER_LINE_KEYS.map((key) => [key, ""])),
    regionColors: Object.fromEntries(MARKER_REGION_KEYS.map((key) => [key, ""])),
  }]));
}

export const MARKER_STATE_DEFAULTS = {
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

export const DEFAULT_MARKER_SETTINGS = {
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

export function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback;
}

export function markerCssColor(value, fallback = "", allowBlank = false) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text && allowBlank) {
    return "";
  }
  if (/^#[0-9a-f]{6}$/i.test(text) || /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i.test(text)) {
    return text;
  }
  return fallback;
}

export function sanitizeMarkerSettings(raw) {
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

export async function loadMarkerSettings() {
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
const WEIGHT_RANGE = { min: 300, max: 500, step: 100 };
export const THEME_RANGES = {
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

export function clampThemeValue(key, value) {
  if (key === "lightBg" || key === "darkBg") {
    const s = String(value || "").trim();
    return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : THEME_DEFAULTS[key];
  }
  const r = THEME_RANGES[key];
  const n = Number(value);
  if (!r || !Number.isFinite(n)) {
    return THEME_DEFAULTS[key];
  }
  if (r === WEIGHT_RANGE) {
    const snapped = Math.round(n / 100) * 100;
    return Math.min(Math.max(snapped, r.min), r.max);
  }
  return Math.min(Math.max(n, r.min), r.max);
}

export function sanitizeTheme(raw) {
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

export async function loadTheme() {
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
export function applyThemeToDocument(theme, sheetTuning) {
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
}

export function normalizeMedia(item) {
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
    // 原图（放大后渐进式加载替换 src）。缺失则退回 src（视频/无生成物时），不要误退回封面主图原图。
    original: entry.original || entry.src || item.imageOriginal || item.image,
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

export function normalizeUmbrellaData(items) {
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

export async function loadUmbrellaDataFromDisk({ state, showMapMessage }) {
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
