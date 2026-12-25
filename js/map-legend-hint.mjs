// 地图常驻标点色系图例 + 筛选触发按钮控制器（非编辑态常驻；编辑态隐藏并切回顶栏筛选按钮）。

const LEGEND_GROUPS = [
  {
    key: "fieldwork",
    label: { ja: "観察", en: "Fieldwork" },
    cats: ["own", "own-title"],
  },
  {
    key: "contributed",
    label: { ja: "投稿", en: "Contributed" },
    cats: ["contrib", "contrib-story", "contrib-blurred"],
  },
  {
    key: "group",
    label: { ja: "集合", en: "Group" },
    cats: ["__group__"],
  },
];

const ALL_FILTERABLE_CATS = ["own", "own-title", "contrib", "contrib-story", "contrib-blurred"];

const FALLBACK_COLORS = {
  own: "#c45a47",
  "own-title": "#7a2e25",
  contrib: "#2caf9c",
  "contrib-story": "#018571",
  "contrib-blurred": "#b1c3e7",
  __group__: "#2b2b29",
};

const ENTRY_DELAY_MS = 260;

function pickPartColor(partColors, fallback) {
  return (
    partColors?.regionColors?.region1 ||
    partColors?.lineColors?.line2 ||
    partColors?.lineColors?.line1 ||
    fallback
  );
}

export function createMapLegendHintController({
  root,
  getLang,
  getMarkerSettings,
  getMarkerFilter,
  isMapViewActive,
  isFocusMode,
  isEntered,
  isEditMode,
  isAboutModalOpen,
  escapeHtml,
}) {
  if (!root) {
    return {
      render() {},
      onEnterSite() {},
      onFocusOpen() {},
      onFocusExitToMap() {},
      onContextChange() {},
    };
  }

  const buttonEl = root.querySelector(".map-legend-hint-pill");
  const contentEl = root.querySelector(".map-legend-hint-content");
  let entryTimer = 0;

  function clearEntryTimer() {
    if (entryTimer) {
      window.clearTimeout(entryTimer);
      entryTimer = 0;
    }
  }

  function colorForCategory(cat) {
    const settings = getMarkerSettings?.();
    if (cat === "__group__") {
      return pickPartColor(settings?.markerGroupStyle, FALLBACK_COLORS.__group__);
    }
    return pickPartColor(settings?.categories?.[cat], FALLBACK_COLORS[cat] || "#888888");
  }

  function shouldShow() {
    return (
      Boolean(isEntered()) &&
      Boolean(isMapViewActive()) &&
      !isFocusMode() &&
      !isEditMode() &&
      !isAboutModalOpen()
    );
  }

  function syncVisibility() {
    if (shouldShow()) {
      root.hidden = false;
      root.classList.remove("is-suppressed");
      // 触发一次布局读取，确保从 hidden 恢复时能平滑淡入。
      void root.offsetWidth;
      root.classList.add("is-visible");
    } else if (!root.hidden) {
      root.classList.remove("is-visible");
      root.classList.add("is-suppressed");
    }
  }

  function render() {
    if (!contentEl) return;
    const lang = getLang?.() === "en" ? "en" : "ja";
    const filter = getMarkerFilter?.() || {};
    const anyFilterOff = ALL_FILTERABLE_CATS.some((cat) => filter[cat] === false);
    const allFilterOff = ALL_FILTERABLE_CATS.every((cat) => filter[cat] === false);

    contentEl.innerHTML = LEGEND_GROUPS.map((group) => {
      const groupMuted =
        group.key === "group"
          ? allFilterOff
          : group.cats.every((cat) => filter[cat] === false);
      const dots = group.cats
        .map((cat) => {
          const isOff = cat === "__group__" ? allFilterOff : filter[cat] === false;
          return `<i class="map-legend-hint-dot${isOff ? " is-off" : ""}" style="background:${escapeHtml(colorForCategory(cat))}"></i>`;
        })
        .join("");
      const text = group.label[lang] || group.label.ja;
      return `<span class="map-legend-hint-group${groupMuted ? " is-muted" : ""}">
        <span class="map-legend-hint-dots" aria-hidden="true">${dots}</span>
        <span class="map-legend-hint-label">${escapeHtml(text)}</span>
      </span>`;
    }).join("");

    if (buttonEl) {
      const label = lang === "en" ? "Filter markers" : "マーカーを絞り込む";
      buttonEl.setAttribute("aria-label", label);
      buttonEl.classList.toggle("has-active-filter", anyFilterOff);
    }
  }

  function onEnterSite() {
    clearEntryTimer();
    render();
    entryTimer = window.setTimeout(() => {
      entryTimer = 0;
      syncVisibility();
    }, ENTRY_DELAY_MS);
  }

  function onFocusOpen() {
    clearEntryTimer();
    syncVisibility();
  }

  function onFocusExitToMap() {
    clearEntryTimer();
    syncVisibility();
  }

  function onContextChange() {
    clearEntryTimer();
    syncVisibility();
  }

  return {
    render,
    onEnterSite,
    onFocusOpen,
    onFocusExitToMap,
    onContextChange,
  };
}
