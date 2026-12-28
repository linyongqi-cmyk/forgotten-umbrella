// 地图控制面板（标点筛选气泡、地图图层显示调整、模糊度与欢迎页模糊面板）渲染与交互
import { BLUR_PARAM_BY_KEY } from "./blur-adjust.mjs";
import { escapeHtml } from "./record-format.mjs";
import { MARKER_CATEGORIES } from "./marker-icons.mjs";
import { MAP_LAYER_CATEGORIES, MAP_VIS_CYCLE, MAP_VIS_LABELS } from "./map-styles.mjs";
import { attachBubbleShape } from "./popover-bubble.js";
import { sanitizeAutoMarkerClusterMaxZoom } from "./auto-marker-groups.mjs";

export function createMapControlsPanelController({
  state,
  els,
  isMobileViewport,
  ensureSiteSettings,
  getLocalEditor,
  getMapLegendHint,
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
}) {
  // Render the marker-filter panel (colour rows, each a show/hide toggle) and
  // open/close it (item 6/15/16).
  function syncMarkerFilter() {
    const isEdit = Boolean(state.editMode);
    if (els.mapFilterToggle) {
      els.mapFilterToggle.setAttribute("aria-expanded", String(isEdit && state.markerFilterOpen));
      els.mapFilterToggle.classList.toggle("is-active", isEdit && state.markerFilterOpen);
    }
    if (els.mapLegendFilterToggle) {
      els.mapLegendFilterToggle.setAttribute("aria-expanded", String(!isEdit && state.markerFilterOpen));
      els.mapLegendFilterToggle.classList.toggle("is-active", !isEdit && state.markerFilterOpen);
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
    const panel = els.mapFilterPanel;
    if (!panel) return;
    const topbarRect = els.topbar.getBoundingClientRect();

    if (state.editMode && els.mapFilterToggle) {
      attachBubbleShape(panel, { side: "top" });
      const rect = els.mapFilterToggle.getBoundingClientRect();
      // 用未受 @starting-style scale(0.95) 影响的布局宽度，避免打开后再点击时面板发生偏移。
      const panelWidth = panel.offsetWidth || panel.getBoundingClientRect().width;
      const centerX = rect.left + rect.width / 2;
      const left = Math.round(Math.max(12, Math.min(window.innerWidth - panelWidth - 12, centerX - panelWidth / 2)));
      panel.style.left = `${left}px`;
      panel.style.top = `${Math.round(topbarRect.bottom + 4)}px`;
      panel.style.bottom = "auto";
      panel.style.setProperty("--caret-left", `${centerX - left}px`);
      panel.style.removeProperty("--caret-top");
      attachBubbleShape(panel, { side: "top" });
      return;
    }

    const anchorEl = els.mapLegendFilterToggle;
    if (!anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return;

    if (isMobileViewport()) {
      // 手机端与左侧竖条、右下角计数共享同一条 fixed bottom 基准，避免 iOS Safari
      // 悬浮底栏下 window.innerHeight 与 fixed 底边不一致导致底部错位。
      attachBubbleShape(panel, { side: "left" });
      const legendStyle = els.mapLegendHint ? getComputedStyle(els.mapLegendHint) : null;
      const legendBottom = legendStyle?.bottom && legendStyle.bottom !== "auto" ? legendStyle.bottom : "28px";
      const legendLeft = parseFloat(legendStyle?.left || "");
      const visualWidth = anchorEl.offsetHeight || rect.width;
      const visualHeight = anchorEl.offsetWidth || rect.height;
      const visualRight = Number.isFinite(legendLeft) ? legendLeft + visualWidth : rect.right;
      const panelWidth = panel.offsetWidth || panel.getBoundingClientRect().width;
      const panelHeight = panel.offsetHeight || panel.getBoundingClientRect().height;
      const left = Math.round(Math.max(12, Math.min(window.innerWidth - panelWidth - 12, visualRight + 6)));
      panel.style.left = `${left}px`;
      panel.style.top = "auto";
      panel.style.bottom = legendBottom;
      panel.style.setProperty("--caret-top", `${panelHeight - visualHeight / 2}px`);
      panel.style.removeProperty("--caret-left");
      attachBubbleShape(panel, { side: "left" });
      return;
    }

    attachBubbleShape(panel, { side: "bottom" });
    const panelWidth = panel.offsetWidth || panel.getBoundingClientRect().width;
    const panelHeight = panel.offsetHeight || panel.getBoundingClientRect().height;
    const centerX = rect.left + rect.width / 2;
    const left = Math.round(Math.max(12, Math.min(window.innerWidth - panelWidth - 12, centerX - panelWidth / 2)));
    const minTop = Math.round(topbarRect.bottom + 8);
    const top = Math.round(Math.max(minTop, rect.top - panelHeight - 6));
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    panel.style.bottom = "auto";
    panel.style.setProperty("--caret-left", `${centerX - left}px`);
    panel.style.removeProperty("--caret-top");
    attachBubbleShape(panel, { side: "bottom" });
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
    getLocalEditor()?.syncWorkbenchDrawers();
    if (!state.mapLayersOpen || !state.mapCategoryState) {
      return;
    }
    const set = activeMapCategoryState();
    // Header tells you WHICH set you're editing — 普通/卫星1(无文字)/卫星2(有文字) —
    // since all three are independent (用户 T6/T7).
    activeMapBaseKey();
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

  function bindMapControlsPanelEvents() {
    // Map marker filter: non-edit mode uses the persistent bottom/left legend capsule;
    // edit mode reveals the original topbar filter button. Both toggle the same panel.
    const handleMarkerFilterToggle = (event) => {
      event.stopPropagation();
      closeNavMenu();
      closeMapSearchPopover();
      state.markerFilterOpen = !state.markerFilterOpen;
      syncMarkerFilter();
    };
    els.mapFilterToggle?.addEventListener("click", handleMarkerFilterToggle);
    els.mapLegendFilterToggle?.addEventListener("click", handleMarkerFilterToggle);
    els.mapFilterPanel?.addEventListener("click", (event) => {
      event.stopPropagation();
      const row = event.target.closest?.("[data-marker-cat]");
      if (!row) {
        return;
      }
      const cat = row.dataset.markerCat;
      state.markerFilter[cat] = !state.markerFilter[cat];
      row.classList.toggle("is-on", state.markerFilter[cat] !== false);
      getMapLegendHint()?.render();
      applyExpandedMarkerGroupAction({ type: "filter-change" });
      const visibleItems = filteredUmbrellas();
      renderMapMarkers(visibleItems);
      if (els.resultCount) {
        els.resultCount.textContent = `${visibleItems.length} item`;
      }
      updateNearestFabVisibility();
    });
    syncMarkerFilter();

    // Map layers (T8 dev tuning): one button (edit mode only) expands a panel of
    // per-category 自動/表示/淡化/隠す cycle + zoom threshold, for both maps.
    els.mapLayersToggle?.addEventListener("click", () => {
      closeMobileMapMenus();
      const next = !state.mapLayersOpen;
      if (next) getLocalEditor()?.closeOtherWorkbenchTools("map-layers");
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
        const siteSettings = ensureSiteSettings();
        siteSettings.autoMarkerClusterMaxZoom = sanitizeAutoMarkerClusterMaxZoom(clusterZoom.value);
        clusterZoom.value = String(siteSettings.autoMarkerClusterMaxZoom);
        const thresholdNote = clusterZoom.closest(".auto-cluster-setting")?.querySelector("small");
        if (thresholdNote) thresholdNote.textContent = `≥ ${siteSettings.autoMarkerClusterMaxZoom}`;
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
      if (next) getLocalEditor()?.closeOtherWorkbenchTools("blur-adjust");
      state.blurAdjustOpen = next;
      if (!state.blurAdjustOpen) {
        stopBlurPreview();
      }
      syncBlurAdjust();
    });
    els.welcomeBlurToggle?.addEventListener("click", () => {
      closeMobileMapMenus();
      const next = !state.welcomeBlurOpen;
      if (next) getLocalEditor()?.closeOtherWorkbenchTools("welcome-blur");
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
      const preview = event.target.closest?.("[data-blur-preview]");
      if (preview) {
        if (els.mapView?.classList.contains("is-focus-mode")) {
          return;
        }
        startBlurPreview(preview.dataset.blurPreview);
      }
    });
    applyBlurSettings();
    syncBlurAdjust();
  }

  return {
    syncMarkerFilter,
    positionMarkerFilter,
    syncMapLayers,
    bindMapControlsPanelEvents,
  };
}
