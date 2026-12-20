// Google Maps base styles + per-category dev layer tuning state & rules.

export const mapStyles = [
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
export const MAP_LAYER_CATEGORIES = [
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
export const MAP_VIS_CYCLE = ["auto", "show", "fade", "hide"];
export const MAP_VIS_LABELS = {
  auto: "自动",
  show: "显示",
  fade: "淡化",
  hide: "隐藏",
};

// The satellite base look. 用户 T5/T6: satellite always renders on the "hybrid" type
// (so a label layer exists), and this base turns EVERY label off + hides the road
// lines — a clean, label-free image. Nothing can leak through because the off rule is
// featureType-agnostic (elementType:"labels" with no featureType = all features). The
// per-category filter set (卫星1 / 卫星2) then layers specific labels back ON top.
export const SATELLITE_BASE_STYLES = [
  { featureType: "road", elementType: "geometry", stylers: [{ visibility: "off" }] },
  { elementType: "labels", stylers: [{ visibility: "off" }] },
];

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
      if (s.zoom == null || s.zoom === "" || Number.isFinite(Number(s.zoom))) target[c.key].zoom = s.zoom == null || s.zoom === "" ? "" : Number(s.zoom);
      if (s.zoomMax === "" || Number.isFinite(Number(s.zoomMax))) target[c.key].zoomMax = s.zoomMax == null || s.zoomMax === "" ? "" : Number(s.zoomMax);
    }
  });
  return target;
}

export function createMapStylesController({
  state,
  DEFAULT_MAP_ZOOM,
  getSiteSettings,
  persistSiteSettings,
}) {
  // The default tuning set for a given map key (roadmap / sat1 / sat2). Starts from
  // the hardcoded fallback, then overlays data/site-settings.json (the online default
  // that the local panel writes back to) so end-users see the tuned look.
  function defaultCategorySetFor(key) {
    const base = key === "sat1" ? hardSat1Set() : key === "sat2" ? hardSat2Set() : hardRoadmapSet();
    const fromFile = getSiteSettings()?.mapLayers?.[key];
    return fromFile ? mergeMapCategorySet(base, fromFile) : base;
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

  return {
    loadMapCategoryState,
    activeMapBaseKey,
    defaultCategorySetFor,
    activeMapCategoryState,
    saveMapCategoryState,
    categoryStyleRules,
    anyCategoryHasThreshold,
  };
}
