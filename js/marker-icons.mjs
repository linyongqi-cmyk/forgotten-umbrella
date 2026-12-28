import {
  DEFAULT_MARKER_SVG,
  MARKER_CATEGORY_KEYS,
  MARKER_STATE_DEFAULTS,
  clampNumber,
  sanitizeMarkerSettings,
  clampThemeValue,
} from "./data-loaders.mjs";
import { escapeHtml } from "./record-format.mjs";

// Edit-mode marker flags (a colour to help find points that need work).
export const FLAG_COLORS = { yellow: "#f2c200", black: "#1a1a1a", white: "#ffffff" };
// 待改（editFlag）标点的显示样式：外圈黑、内部填白——比旧的整体纯黑更醒目也更好看。
// 无论存的是 black（自拍）还是 white（投稿），地图上都统一显示成这个样式。
export const FLAG_PIN_OUTLINE = "#111111";
export const FLAG_PIN_FILL = "#ffffff";

// Five marker categories, each its own pin colour + legend entry (items 6/15/16):
//   own / own-title / contrib / contrib-story / contrib-blurred.
// A contributed point counts as "story" once it carries narrative text (its
// submitter note is migrated into a content paragraph → item.story, item 8/15).
export const MARKER_COLORS = {
  own: "#c45a47",
  "own-title": "#7a2e25",
  contrib: "#4a6b82",
  "contrib-story": "#243b4d",
  "contrib-blurred": "#8f99a1",
};
// Order for the legend + filter: Fieldwork, Fieldwork·titled, Contributed,
// Contributed·story, Contributed·blurred.
export const MARKER_CATEGORIES = MARKER_CATEGORY_KEYS;
// Bilingual labels (用户 #5: Japanese in a Japanese system) for the map filter +
// About legend.
export const MARKER_LABELS = {
  own: { en: "Fieldwork", ja: "観察" },
  "own-title": { en: "Fieldwork · Note", ja: "観察・小文" },
  contrib: { en: "Contributed", ja: "投稿" },
  "contrib-story": { en: "Contributed · Story", ja: "投稿・物語" },
  "contrib-blurred": { en: "Contributed · Approximate", ja: "投稿・概略地点" },
};

// Contributed (投稿) umbrellas get their own marker family on the public map so
// they stand out from the author's own points.
export function isContributedItem(item) {
  return item?.submissionType === "contributed";
}

export function itemHasStory(item) {
  if (item?.story && String(item.story).trim()) {
    return true;
  }
  const blocks = Array.isArray(item?.blocks) ? item.blocks : [];
  return blocks.some((block) => {
    if (block?.type !== "text" && block?.type !== "dialogue") {
      return false;
    }
    const text = block.text;
    if (!text) {
      return false;
    }
    return typeof text === "object"
      ? Boolean(String(text.ja || "").trim() || String(text.en || "").trim())
      : Boolean(String(text).trim());
  });
}

// A point has a title if either language is filled (title may be {ja,en} or a
// legacy string).
export function itemHasTitle(item) {
  const title = item?.title;
  if (!title) {
    return false;
  }
  return typeof title === "object"
    ? Boolean(String(title.ja || "").trim() || String(title.en || "").trim())
    : Boolean(String(title).trim());
}

// Fieldwork ("own") points use the deeper red pin ("own-title" / 観察・小文)
// once they have a title or any narrative paragraph/dialogue (either language).
export function markerCategory(item) {
  if (isContributedItem(item)) {
    if (item?.blurApprox) {
      return "contrib-blurred";
    }
    return itemHasStory(item) ? "contrib-story" : "contrib";
  }
  return itemHasTitle(item) || itemHasStory(item) ? "own-title" : "own";
}

function markerElementCanStroke(el) {
  return ["path", "circle", "rect", "ellipse", "line", "polyline", "polygon"].includes(el.tagName.toLowerCase());
}

function markerElementCanFill(el) {
  return ["path", "circle", "rect", "ellipse", "polygon"].includes(el.tagName.toLowerCase());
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

function markerSvgStateConfig(settings, stateKey) {
  const config = stateKey && stateKey !== "normal" ? settings.states?.[stateKey] : null;
  return config?.enabled ? config : null;
}

function markerSvgCategoryConfig(settings, category) {
  return settings.categories?.[category] || settings.categories.own;
}

function markerStateLineColor(stateCat, key) {
  return stateCat.lineColors?.[key] || stateCat.lineColor || "";
}

function markerStateRegionColor(stateCat, key) {
  return stateCat.regionColors?.[key] || stateCat.regionColor || "";
}

export function createMarkerIconController({
  state,
  getMarkerSettings,
  getTheme,
  localize,
  hasCoordinates,
}) {
  const markerIconCache = new Map();
  const rasterIconCache = new Map();
  const MAX_MARKER_ICON_CACHE = 320;
  let cachedSettingsRef = null;
  let cachedSanitizedSettings = null;
  let prewarmedSettingsRef = null;

  // 允许编辑器直接调用 markerIconCache.clear() 时同步清理离屏位图缓存。
  const rawCacheClear = markerIconCache.clear.bind(markerIconCache);
  markerIconCache.clear = () => {
    rawCacheClear();
    rasterIconCache.clear();
    prewarmedSettingsRef = null;
  };

  function flagColorFor(item) {
    return state.editMode && item && FLAG_COLORS[item.editFlag] ? FLAG_COLORS[item.editFlag] : null;
  }

  function markerLabel(cat) {
    return localize(MARKER_LABELS[cat]);
  }

  function markerLegendIcon(cat, className) {
    return `<span class="${className}" aria-hidden="true">${markerSvgMarkup(cat, { inline: true })}</span>`;
  }

  function markerStateDecorationMarkup(parts, stateConfig) {
    if (!stateConfig) {
      return "";
    }
    const center = markerCenterPoint(parts);
    const pieces = [];
    const ring = normalizedMarkerDecoration(stateConfig, "outerRing");
    if (ring.enabled && ring.radius > 0 && ring.opacity > 0) {
      pieces.push(`<circle cx="${center.x}" cy="${center.y}" r="${ring.radius}" fill="none" stroke="${escapeHtml(ring.color)}" stroke-width="${ring.strokeWidth}" stroke-opacity="${ring.opacity}" stroke-linecap="round" stroke-linejoin="round"/>`);
    }
    const dot = normalizedMarkerDecoration(stateConfig, "centerDot");
    if (dot.enabled && dot.size > 0 && dot.opacity > 0) {
      pieces.push(`<circle cx="${center.x}" cy="${center.y}" r="${dot.size / 2}" fill="${escapeHtml(dot.color)}" fill-opacity="${dot.opacity}" stroke="none"/>`);
    }
    return pieces.join("");
  }

  function currentMarkerStrokeWidth() {
    const raw = getComputedStyle(document.documentElement).getPropertyValue("--icon-stroke");
    const parsed = Number.parseFloat(raw);
    return clampThemeValue("iconStroke", Number.isFinite(parsed) ? parsed : getTheme().iconStroke);
  }

  function activeMarkerSettings() {
    const raw = getMarkerSettings();
    if (cachedSanitizedSettings && raw === cachedSettingsRef) {
      return cachedSanitizedSettings;
    }
    cachedSettingsRef = raw;
    cachedSanitizedSettings = sanitizeMarkerSettings(raw);
    rasterIconCache.clear();
    prewarmedSettingsRef = null;
    prewarmMarkerIcons();
    return cachedSanitizedSettings;
  }

  function markerSvgForCategory(category) {
    const settings = activeMarkerSettings();
    return settings.categories?.[category]?.svg || settings.svg || DEFAULT_MARKER_SVG;
  }

  function markerSvgMarkup(category, options = {}) {
    const settings = activeMarkerSettings();
    const cat = markerSvgCategoryConfig(settings, category);
    const parts = parseMarkerSvg(markerSvgForCategory(category));
    const stateConfig = markerSvgStateConfig(settings, options.stateKey);
    const stateCat = stateConfig?.categories?.[category] || {};
    const baseStroke = Math.min(Math.max(Number(settings.strokeWidth) || currentMarkerStrokeWidth(), 0.5), 8);
    const strokeWidth = baseStroke * (stateConfig ? clampNumber(stateConfig.strokeMultiplier, 0.2, 4, 1) : 1);
    const regionOpacityMultiplier = stateConfig ? clampNumber(stateConfig.regionOpacityMultiplier, 0, 4, 1) : 1;
    const suffix = `${category}-${options.stateKey || "normal"}-${options.inline ? "inline" : "marker"}-${String(parts.viewBox).replace(/[^0-9a-z_-]/gi, "-")}`;
    // 待改标点：主体 region1/region2 填不透明白（形成"内部白色"），其余照旧。
    const flagFillRegion = (regionKey) => regionKey === "region1" || regionKey === "region2";
    const isFlag = Boolean(options.overrideColor);
    const regionMarkup = parts.regions.slice(0, 3).map((el, index) => {
      const regionKey = `region${index + 1}`;
      const baseOpacity = Math.min(Math.max((Number(settings.regionOpacity?.[regionKey]) || 0) * regionOpacityMultiplier, 0), 1);
      const color = isFlag
        ? FLAG_PIN_FILL
        : options.partColors?.regionColors?.[regionKey] || markerStateRegionColor(stateCat, regionKey) || cat.regionColors?.[regionKey] || MARKER_COLORS[category] || MARKER_COLORS.own;
      const opacity = isFlag && flagFillRegion(regionKey) ? 1 : baseOpacity;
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
      const color = isFlag
        ? FLAG_PIN_OUTLINE
        : options.partColors?.lineColors?.[lineKey] || markerStateLineColor(stateCat, lineKey) || cat.lineColors?.[lineKey] || MARKER_COLORS[category] || MARKER_COLORS.own;
      return markerElementMarkup(el, {
        fill: "none",
        stroke: color,
        "stroke-width": strokeWidth,
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      });
    }).join("");
    const sizeAttrs = options.inline ? "" : ' width="40" height="40"';
    const countMarkup = options.countText
      ? `<text x="12" y="9" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-weight="700" font-size="${String(options.countText).length >= 3 ? 4.8 : 6}">${escapeHtml(String(options.countText))}</text>`
      : "";
    return `<svg xmlns="http://www.w3.org/2000/svg"${sizeAttrs} viewBox="${escapeHtml(String(parts.viewBox))}" fill="none">${regionMarkup}${lineMarkup}${markerStateDecorationMarkup(parts, stateConfig)}${countMarkup}</svg>`;
  }

  function lucideMapPinDataUrl(category, overrideColor = null, stateKey = "normal", partColors = null, countText = null) {
    const settings = activeMarkerSettings();
    const key = JSON.stringify({ category, overrideColor, stateKey, partColors, countText, settings });
    if (markerIconCache.has(key)) {
      return markerIconCache.get(key);
    }
    const svg = markerSvgMarkup(category, {
      overrideColor,
      stateKey,
      partColors,
      countText,
    });
    const url = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
    if (markerIconCache.size >= MAX_MARKER_ICON_CACHE) {
      const oldestKey = markerIconCache.keys().next().value;
      if (oldestKey !== undefined) markerIconCache.delete(oldestKey);
    }
    markerIconCache.set(key, url);
    return url;
  }

  // Google Maps Canvas 标点（optimized: true）直接切换含 <mask> 的 SVG data URL 时，
  // 浏览器需异步解码光栅化，会造成点击瞬间闪烁甚至地图静止（模糊标点退出）时整颗消失。
  // 这里将稳态 SVG 预先在离屏画布光栅化为高分 PNG 并预解码驻留内存，彻底消除异步空窗。
  function ensureRasterizedIcon(svgUrl) {
    const existing = rasterIconCache.get(svgUrl);
    if (existing) {
      return existing;
    }
    if (typeof document === "undefined" || typeof Image === "undefined") {
      const fallback = { url: svgUrl, ready: true, img: null, promise: Promise.resolve(svgUrl) };
      rasterIconCache.set(svgUrl, fallback);
      return fallback;
    }
    const entry = { url: svgUrl, ready: false, img: null, promise: null };
    if (rasterIconCache.size >= MAX_MARKER_ICON_CACHE) {
      const oldestKey = rasterIconCache.keys().next().value;
      if (oldestKey !== undefined) rasterIconCache.delete(oldestKey);
    }
    rasterIconCache.set(svgUrl, entry);

    entry.promise = new Promise((resolve) => {
      const svgImg = new Image();
      svgImg.decoding = "async";
      let settled = false;
      const finalize = (finalUrl, keepImg) => {
        if (settled) return;
        settled = true;
        entry.url = finalUrl;
        entry.img = keepImg;
        entry.ready = true;
        resolve(finalUrl);
      };
      svgImg.onload = () => {
        try {
          const dpr = Math.min(Math.max(Number(window.devicePixelRatio) || 2, 2), 3);
          const px = Math.round(64 * dpr);
          const canvas = document.createElement("canvas");
          canvas.width = px;
          canvas.height = px;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            finalize(svgUrl, svgImg);
            return;
          }
          ctx.clearRect(0, 0, px, px);
          ctx.drawImage(svgImg, 0, 0, px, px);
          const pngUrl = canvas.toDataURL("image/png");
          const pngImg = new Image();
          pngImg.decoding = "async";
          pngImg.onload = () => finalize(pngUrl, pngImg);
          pngImg.onerror = () => finalize(svgUrl, svgImg);
          pngImg.src = pngUrl;
          if (typeof pngImg.decode === "function") {
            pngImg.decode().then(() => finalize(pngUrl, pngImg)).catch(() => {});
          }
        } catch {
          finalize(svgUrl, svgImg);
        }
      };
      svgImg.onerror = () => finalize(svgUrl, null);
      svgImg.src = svgUrl;
    });
    return entry;
  }

  function prewarmMarkerIcons() {
    if (prewarmedSettingsRef === cachedSettingsRef || typeof document === "undefined") {
      return;
    }
    prewarmedSettingsRef = cachedSettingsRef;
    for (const cat of MARKER_CATEGORIES) {
      ensureRasterizedIcon(lucideMapPinDataUrl(cat, null, "normal"));
      ensureRasterizedIcon(lucideMapPinDataUrl(cat, null, "focused"));
    }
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

  function markerIconSpec(visual, url) {
    const size = Math.round((visual.hover ? 45 : 40) * markerStateScale(visual.stateKey));
    return {
      url,
      scaledSize: new google.maps.Size(size, size),
      anchor: new google.maps.Point(size / 2, size - 2),
    };
  }

  function markerIcon(visualOrState = "normal", flagColor = "", category = "own") {
    const visual = typeof visualOrState === "object"
      ? visualOrState
      : { stateKey: visualOrState || "normal", flagColor: flagColor || "", category, hover: false };
    const color = visual.flagColor || null;
    const svgUrl = lucideMapPinDataUrl(visual.category, color, visual.stateKey, visual.partColors || null, visual.countText || null);
    // 集合/聚合数字标点使用 optimized:false DOM 渲染，直接走 SVG；普通标点优先使用预光栅化 PNG。
    const resolvedUrl = visual.countText ? svgUrl : ensureRasterizedIcon(svgUrl).url;
    return markerIconSpec(visual, resolvedUrl);
  }

  function stopMarkerIconAnimation(id) {
    const pending = state.markerIconAnimations.get(id);
    if (pending) {
      pending.cancelled = true;
      state.markerIconAnimations.delete(id);
    }
  }

  function setMarkerVisual(marker, item, options = {}) {
    if (!marker || !item) {
      return;
    }
    const id = item.id;
    const next = markerVisualForItem(item, options);
    const prev = state.markerVisualStates.get(id);
    const same = prev && markerVisualSignature(prev) === markerVisualSignature(next);
    if (same && !options.force) {
      return;
    }
    stopMarkerIconAnimation(id);
    const svgUrl = lucideMapPinDataUrl(next.category, next.flagColor || null, next.stateKey);
    const raster = ensureRasterizedIcon(svgUrl);
    if (raster.ready) {
      marker.setIcon(markerIconSpec(next, raster.url));
      state.markerVisualStates.set(id, next);
      return;
    }
    // 目标图标尚未完成离屏预光栅化与解码时，先保持旧图标不闪空，就绪后一次性切换。
    const pending = { cancelled: false };
    state.markerIconAnimations.set(id, pending);
    raster.promise.then((resolvedUrl) => {
      if (pending.cancelled || state.markers.get(id) !== marker || !marker.getMap()) {
        return;
      }
      state.markerIconAnimations.delete(id);
      marker.setIcon(markerIconSpec(next, resolvedUrl));
      state.markerVisualStates.set(id, next);
    });
  }

  function updateMarkerIcons(options = {}) {
    state.markers.forEach((marker, id) => {
      const item = state.umbrellas.find((entry) => entry.id === id);
      if (item) {
        setMarkerVisual(marker, item, options);
        const nextZIndex = markerZIndex(item);
        if (marker.getZIndex() !== nextZIndex) {
          marker.setZIndex(nextZIndex);
        }
      }
    });
  }

  return {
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
  };
}
