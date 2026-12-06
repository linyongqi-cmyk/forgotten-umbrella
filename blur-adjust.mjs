// ---- 模糊度调节器与圆形环绕标签（从 app.js 拆出） -----------------------------
// Live sliders (edit mode) for the focus-blur of both marker kinds + welcome blur.
// Each slider writes a CSS variable on :root; the .focus-blur overlay reads them,
// so the change is instant. Values are persisted to data/site-settings.json on save.

export const BLUR_PARAMS = [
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

export const BLUR_PARAM_BY_KEY = Object.fromEntries(BLUR_PARAMS.map((p) => [p.key, p]));

export function createBlurAdjustController({
  state,
  els,
  IS_LOCAL,
  DEFAULT_MAP_ZOOM,
  getSiteSettings,
  getLocalEditor,
  escapeHtml,
  siteMarkerGroupSettingsFor,
  filteredUmbrellas,
  hasCoordinates,
  stopMarkerGroupFocus,
  renderMapMarkers,
}) {
  function defaultBlurSettings() {
    const out = {};
    const siteSettings = getSiteSettings();
    BLUR_PARAMS.forEach((p) => {
      // data/site-settings.json 里的值优先（本机调完写回的线上默认）；没有才用代码 def。
      const fromFile = siteSettings?.blur?.[p.key];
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
    getLocalEditor()?.syncWorkbenchDrawers();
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
    getLocalEditor()?.syncWorkbenchDrawers();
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

  return {
    defaultBlurSettings,
    loadBlurSettings,
    saveBlurSettings,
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
  };
}
