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

const MARKER_STATE_TRANSITION_MS = 280;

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

function markerSvgStateCategoryConfig(config, category) {
  return config?.categories?.[category] || {};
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
  lerp,
  easeInOutCubic,
  hasCoordinates,
}) {
  const markerIconCache = new Map();
  const MAX_MARKER_ICON_CACHE = 320;
  let cachedSettingsRef = null;
  let cachedSanitizedSettings = null;

  function flagColorFor(item) {
    return state.editMode && item && FLAG_COLORS[item.editFlag] ? FLAG_COLORS[item.editFlag] : null;
  }

  function markerLabel(cat) {
    return localize(MARKER_LABELS[cat]);
  }

  function markerLegendIcon(cat, className) {
    return `<span class="${className}" aria-hidden="true">${markerSvgMarkup(cat, { inline: true })}</span>`;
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
    const isTransitionFrame = Boolean(transition);
    let key = "";
    if (!isTransitionFrame) {
      key = JSON.stringify({ category, overrideColor, stateKey, partColors, countText, settings });
      if (markerIconCache.has(key)) {
        return markerIconCache.get(key);
      }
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
    if (!isTransitionFrame) {
      if (markerIconCache.size >= MAX_MARKER_ICON_CACHE) {
        const oldestKey = markerIconCache.keys().next().value;
        if (oldestKey !== undefined) markerIconCache.delete(oldestKey);
      }
      markerIconCache.set(key, url);
    }
    return url;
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

  function stopMarkerIconAnimation(id) {
    const animation = state.markerIconAnimations.get(id);
    if (animation) {
      cancelAnimationFrame(animation.frame);
      state.markerIconAnimations.delete(id);
    }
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

  function updateMarkerIcons(options = {}) {
    state.markers.forEach((marker, id) => {
      const item = state.umbrellas.find((entry) => entry.id === id);
      if (item) {
        setMarkerVisual(marker, item, options);
      }
      marker.setZIndex(markerZIndex(item));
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
