// 本地编辑后台：文案、视觉主题、标点样式、站点配置与修改历史读写
import fs from "node:fs/promises";
import {
  sanitizeMarkerGroupSettingsMap,
  sanitizeMarkerGroupStyle,
} from "../../js/marker-groups.mjs";
import { sanitizeAutoMarkerClusterMaxZoom } from "../../js/auto-marker-groups.mjs";
import {
  textsPath,
  siteSettingsPath,
  themePath,
  markerSettingsPath,
  editHistoryPath,
  writeFileAtomic,
} from "./shared.mjs";

function sanitizeParas(value) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((p) => String(p ?? "").trim()).filter(Boolean);
}

function sanitizeAboutSection(value) {
  return {
    titleJa: String(value?.titleJa ?? "").trim(),
    titleEn: String(value?.titleEn ?? "").trim(),
    bodyJa: sanitizeParas(value?.bodyJa),
    bodyEn: sanitizeParas(value?.bodyEn),
  };
}

async function resolveTimeIntro(incoming) {
  if (incoming && typeof incoming === "object") {
    return {
      ja: String(incoming.ja ?? "").trim(),
      en: String(incoming.en ?? "").trim(),
    };
  }
  const existing = JSON.parse(await fs.readFile(textsPath, "utf8"))?.timeIntro;
  return { ja: String(existing?.ja ?? ""), en: String(existing?.en ?? "") };
}

export async function saveTexts(payload) {
  const welcomeIntro = {
    ja: sanitizeParas(payload?.welcomeIntro?.ja),
    en: sanitizeParas(payload?.welcomeIntro?.en),
  };
  const statsIntro = {
    ja: String(payload?.statsIntro?.ja ?? "").trim(),
    en: String(payload?.statsIntro?.en ?? "").trim(),
  };
  const typeAllIntro = {
    ja: sanitizeParas(payload?.typeAllIntro?.ja),
    en: sanitizeParas(payload?.typeAllIntro?.en),
  };
  const about = {
    section1: sanitizeAboutSection(payload?.about?.section1),
    section2: sanitizeAboutSection(payload?.about?.section2),
  };
  const typeDescriptions = {};
  const incoming = payload?.typeDescriptions;
  if (incoming && typeof incoming === "object" && !Array.isArray(incoming)) {
    for (const [key, value] of Object.entries(incoming)) {
      if (!/^[A-Za-z0-9 _()-]+$/.test(key)) {
        continue;
      }
      typeDescriptions[key] = { ja: sanitizeParas(value?.ja), en: sanitizeParas(value?.en) };
    }
  }
  const timeIntro = await resolveTimeIntro(payload?.timeIntro);
  const out = { welcomeIntro, statsIntro, timeIntro, typeAllIntro, typeDescriptions, about };
  await writeFileAtomic(textsPath, `${JSON.stringify(out, null, 2)}\n`, "utf8");
  return { ok: true, texts: out };
}

const SIZE_C = { min: 10, max: 24 };
const LINE_C = { min: 1, max: 2.2 };
const WEIGHT_C = { min: 300, max: 500, fontWeight: true };
const THEME_CLAMP = {
  iconStroke: { min: 1, max: 3, def: 1.8 },
  overlaySize: { ...SIZE_C, def: 13 },
  overlayLine: { ...LINE_C, def: 1.45 },
  overlayWeight: { ...WEIGHT_C, def: 400 },
  overlayGap: { min: 0, max: 30, def: 5 },
  dialogueSize: { ...SIZE_C, def: 14 },
  dialogueLine: { ...LINE_C, def: 1.45 },
  dialogueWeight: { ...WEIGHT_C, def: 400 },
  dialogueGap: { min: 0, max: 30, def: 5 },
  paraSize: { ...SIZE_C, def: 14 },
  paraLine: { ...LINE_C, def: 1.45 },
  paraWeight: { ...WEIGHT_C, def: 400 },
  paraGap: { min: 0, max: 30, def: 8 },
  idSize: { min: 12, max: 32, def: 20 },
  idLine: { ...LINE_C, def: 1.2 },
  idWeight: { ...WEIGHT_C, def: 400 },
  // 手机端详情抽屉手势参数（范围与 THEME_RANGES 对齐）。
  sheetFollow: { min: 0.5, max: 1.5, def: 1.0 },
  sheetSnapRatio: { min: 0.1, max: 0.5, def: 0.28 },
  sheetExitRatio: { min: 0.1, max: 0.5, def: 0.22 },
  sheetSnapMs: { min: 120, max: 700, def: 300 },
  sheetExitMs: { min: 120, max: 700, def: 260 },
  sheetInertia: { min: 0, max: 300, def: 120 },
  sheetExitFade: { min: 0, max: 0.8, def: 0.2 },
};

export async function saveTheme(payload) {
  let existing = {};
  try {
    existing = JSON.parse(await fs.readFile(themePath, "utf8")) || {};
  } catch {
    existing = {};
  }
  const out = {};
  for (const [key, r] of Object.entries(THEME_CLAMP)) {
    const raw = payload?.[key] !== undefined ? payload[key] : existing[key];
    const n = Number(raw);
    if (!Number.isFinite(n)) {
      out[key] = r.def;
    } else if (r.fontWeight) {
      const snapped = Math.round(n / 100) * 100;
      out[key] = Math.min(Math.max(snapped, r.min), r.max);
    } else {
      out[key] = Math.min(Math.max(n, r.min), r.max);
    }
  }
  const hexRe = /^#[0-9a-fA-F]{6}$/;
  const rawLight = payload?.lightBg !== undefined ? payload.lightBg : existing.lightBg;
  const rawDark = payload?.darkBg !== undefined ? payload.darkBg : existing.darkBg;
  out.lightBg = hexRe.test(String(rawLight || "").trim())
    ? String(rawLight).trim().toLowerCase()
    : "#e6e7dd";
  out.darkBg = hexRe.test(String(rawDark || "").trim())
    ? String(rawDark).trim().toLowerCase()
    : "#141515";
  await writeFileAtomic(themePath, `${JSON.stringify(out, null, 2)}\n`, "utf8");
  return { ok: true };
}

const MARKER_CATS = ["own", "own-title", "contrib", "contrib-story", "contrib-blurred"];
const MARKER_LINE_KEYS = ["line1", "line2", "line3"];
const MARKER_REGION_KEYS = ["region1", "region2", "region3"];
const DEFAULT_MARKER_SVG_TEXT = "<svg viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M12 1C7.6 1 4 4.6 4 9c0 3.2 1.7 5.5 3.4 7.7 1.7 2.2 3.3 4.5 4.2 6.8.1.3.7.3.8 0 .9-2.3 2.5-4.6 4.2-6.8C18.3 14.5 20 12.2 20 9c0-4.4-3.6-8-8-8z\"/><circle cx=\"12\" cy=\"9\" r=\"3\"/></svg>";
const DEFAULT_MARKER_COLORS_API = {
  own: "#d95d42",
  "own-title": "#982a1f",
  contrib: "#2f9e67",
  "contrib-story": "#1f6d43",
  "contrib-blurred": "#7f8f9c",
};
const MARKER_STATE_KEYS_API = ["listSelected", "focused"];
const DEFAULT_MARKER_STATES_API = {
  listSelected: {
    enabled: true,
    scale: 1.06,
    strokeMultiplier: 1,
    regionOpacityMultiplier: 1,
    centerDot: { enabled: true, color: "#ffffff", size: 2.2, opacity: 0.95 },
    outerRing: { enabled: false, color: "#ffffff", radius: 6, strokeWidth: 1.2, opacity: 0.8 },
  },
  focused: {
    enabled: true,
    scale: 1.28,
    strokeMultiplier: 1.35,
    regionOpacityMultiplier: 1.18,
    centerDot: { enabled: false, color: "#ffffff", size: 2.4, opacity: 1 },
    outerRing: { enabled: true, color: "#ffffff", radius: 8.2, strokeWidth: 1.6, opacity: 0.9 },
  },
};

function cleanMarkerSvg(value, fallback = "") {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return fallback;
  if (!text.startsWith("<svg")) return fallback;
  return text.slice(0, 120000);
}

function cleanMarkerColor(value, fallback) {
  const text = typeof value === "string" ? value.trim() : "";
  if (/^#[0-9a-f]{6}$/i.test(text) || /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i.test(text)) {
    return text;
  }
  return fallback;
}

function cleanOptionalMarkerColor(value) {
  const text = typeof value === "string" ? value.trim() : "";
  return text ? cleanMarkerColor(text, "") : "";
}

function clampMarkerNumber(value, min, max, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback;
}

function cleanMarkerStateConfig(value, stateKey) {
  const defaults = DEFAULT_MARKER_STATES_API[stateKey];
  const source = value && typeof value === "object" ? value : {};
  const out = {
    enabled: source.enabled === undefined ? defaults.enabled : Boolean(source.enabled),
    scale: clampMarkerNumber(source.scale, 0.6, 2, defaults.scale),
    strokeMultiplier: clampMarkerNumber(source.strokeMultiplier, 0.2, 4, defaults.strokeMultiplier),
    regionOpacityMultiplier: clampMarkerNumber(source.regionOpacityMultiplier, 0, 4, defaults.regionOpacityMultiplier),
    centerDot: {
      enabled: source.centerDot?.enabled === undefined ? defaults.centerDot.enabled : Boolean(source.centerDot.enabled),
      color: cleanMarkerColor(source.centerDot?.color, defaults.centerDot.color),
      size: clampMarkerNumber(source.centerDot?.size, 0, 12, defaults.centerDot.size),
      opacity: clampMarkerNumber(source.centerDot?.opacity, 0, 1, defaults.centerDot.opacity),
    },
    outerRing: {
      enabled: source.outerRing?.enabled === undefined ? defaults.outerRing.enabled : Boolean(source.outerRing.enabled),
      color: cleanMarkerColor(source.outerRing?.color, defaults.outerRing.color),
      radius: clampMarkerNumber(source.outerRing?.radius, 0, 20, defaults.outerRing.radius),
      strokeWidth: clampMarkerNumber(source.outerRing?.strokeWidth, 0, 8, defaults.outerRing.strokeWidth),
      opacity: clampMarkerNumber(source.outerRing?.opacity, 0, 1, defaults.outerRing.opacity),
    },
    categories: {},
  };
  for (const cat of MARKER_CATS) {
    const stateCat = source.categories?.[cat] || {};
    const oldLineColor = cleanOptionalMarkerColor(stateCat.lineColor);
    const oldRegionColor = cleanOptionalMarkerColor(stateCat.regionColor);
    out.categories[cat] = { lineColors: {}, regionColors: {} };
    for (const key of MARKER_LINE_KEYS) {
      out.categories[cat].lineColors[key] = cleanOptionalMarkerColor(stateCat.lineColors?.[key]) || oldLineColor;
    }
    for (const key of MARKER_REGION_KEYS) {
      out.categories[cat].regionColors[key] = cleanOptionalMarkerColor(stateCat.regionColors?.[key]) || oldRegionColor;
    }
  }
  return out;
}

export async function saveMarkerSettings(payload) {
  const stroke = Number(payload?.strokeWidth);
  const out = {
    svg: cleanMarkerSvg(payload?.svg, DEFAULT_MARKER_SVG_TEXT),
    markerGroupStyle: sanitizeMarkerGroupStyle(payload?.markerGroupStyle, payload?.markerGroupColor),
    autoClusterStyle: sanitizeMarkerGroupStyle(payload?.autoClusterStyle, "#7a7d80"),
    strokeWidth: Number.isFinite(stroke) ? Math.min(Math.max(stroke, 0.5), 8) : 1.2,
    regionOpacity: {},
    categories: {},
    states: {},
  };
  for (const key of MARKER_REGION_KEYS) {
    const n = Number(payload?.regionOpacity?.[key]);
    out.regionOpacity[key] = Number.isFinite(n) ? Math.min(Math.max(n, 0), 1) : 0;
  }
  for (const cat of MARKER_CATS) {
    const source = payload?.categories?.[cat] || {};
    const fallback = DEFAULT_MARKER_COLORS_API[cat] || "#000000";
    out.categories[cat] = { svg: cleanMarkerSvg(source.svg, ""), lineColors: {}, regionColors: {} };
    for (const key of MARKER_LINE_KEYS) {
      out.categories[cat].lineColors[key] = cleanMarkerColor(source.lineColors?.[key], fallback);
    }
    for (const key of MARKER_REGION_KEYS) {
      out.categories[cat].regionColors[key] = cleanMarkerColor(source.regionColors?.[key], fallback);
    }
  }
  for (const stateKey of MARKER_STATE_KEYS_API) {
    out.states[stateKey] = cleanMarkerStateConfig(payload?.states?.[stateKey], stateKey);
  }
  await writeFileAtomic(markerSettingsPath, `${JSON.stringify(out, null, 2)}\n`, "utf8");
  return { ok: true };
}

const SITE_MAP_KEYS = ["roadmap", "sat1", "sat2"];
const SITE_CATEGORY_KEYS = [
  "poiLabels", "poiIcons", "poiBusiness", "poiPark", "poiAttraction",
  "roadLabels", "roadGeometry", "highway", "transit", "transitLabels",
  "administrative", "waterLabels", "landscape",
];
const SITE_VIS_VALUES = ["auto", "show", "fade", "hide"];
const SITE_BLUR_KEYS = [
  "blurN", "radiusN", "featherN",
  "vignetteN", "blurSatN", "grainN", "grainSizeN", "grainContrastN",
  "blurA", "radiusA", "featherA", "veilA",
  "vignetteA", "blurSatA", "grainA", "grainSizeA", "grainContrastA",
  "labelDistanceA", "labelRotateA",
  "welcomeBlur", "welcomeTint", "welcomeSat", "welcomeVignette",
  "welcomeGrain", "welcomeGrainSize", "welcomeGrainContrast",
  "mapVignette", "mapVignetteSpread", "mapVignetteFeather",
];

function sanitizeZoomField(value) {
  if (value === "" || value === null || value === undefined) {
    return "";
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : "";
}

function sanitizeCategorySet(raw) {
  const out = {};
  for (const key of SITE_CATEGORY_KEYS) {
    const c = raw && typeof raw === "object" ? raw[key] : null;
    const vis = SITE_VIS_VALUES.includes(c?.vis) ? c.vis : "auto";
    out[key] = { vis, zoom: sanitizeZoomField(c?.zoom), zoomMax: sanitizeZoomField(c?.zoomMax) };
  }
  return out;
}

export async function getEditHistory() {
  try {
    const raw = await fs.readFile(editHistoryPath, "utf8");
    const list = JSON.parse(raw);
    return { ok: true, items: Array.isArray(list) ? list : [] };
  } catch {
    return { ok: true, items: [] };
  }
}

export async function saveEditHistory(payload) {
  const items = Array.isArray(payload?.items) ? payload.items.slice(0, 50) : [];
  await writeFileAtomic(editHistoryPath, `${JSON.stringify(items, null, 2)}\n`, "utf8");
  return { ok: true };
}

export async function saveSiteSettings(payload) {
  const blur = {};
  const rawBlur = payload && typeof payload.blur === "object" ? payload.blur : {};
  for (const key of SITE_BLUR_KEYS) {
    const val = rawBlur[key];
    if (val === "" || val === null || val === undefined) continue;
    const n = Number(val);
    if (Number.isFinite(n)) {
      blur[key] = n;
    }
  }
  const mapLayers = {};
  const rawMap = payload && typeof payload.mapLayers === "object" ? payload.mapLayers : {};
  for (const mapKey of SITE_MAP_KEYS) {
    mapLayers[mapKey] = sanitizeCategorySet(rawMap[mapKey]);
  }
  const markerGroups = sanitizeMarkerGroupSettingsMap(payload?.markerGroups, {
    labelDistance: blur.labelDistanceA ?? 260,
    labelRotate: blur.labelRotateA ?? -135,
  });
  const autoMarkerClusterMaxZoom = sanitizeAutoMarkerClusterMaxZoom(payload?.autoMarkerClusterMaxZoom);
  const out = { blur, mapLayers, autoMarkerClusterMaxZoom, markerGroups };
  await writeFileAtomic(siteSettingsPath, `${JSON.stringify(out, null, 2)}\n`, "utf8");
  return { ok: true };
}
