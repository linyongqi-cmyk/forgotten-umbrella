// 前台开站定位、进场缩放、回到当前位置、最近/随机标点导航与普通/卫星底图切换
import { hasCoordinates } from "./record-format.mjs";
import { mapStyles, SATELLITE_BASE_STYLES } from "./map-styles.mjs";

const JAPAN_BOUNDS = { minLat: 24, maxLat: 46, minLng: 122, maxLng: 154 };
const TOKYO_FALLBACK_ZOOM = 13;
const GEOLOCATION_TIMEOUT_MS = 2500;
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

const MAP_SWITCH_OUTLINE =
  '<path d="M14.1,5.6c0.6,0.3,1.2,0.3,1.8,0l3.7-1.8c0.5-0.2,1.1,0,1.3,0.4C21,4.3,21,4.5,21,4.6v12.8c0,0.4-0.2,0.7-0.6,0.9l-4.6,2.3c-0.6,0.3-1.2,0.3-1.8,0l-4.2-2.1c-0.6-0.3-1.2-0.3-1.8,0l-3.7,1.8c-0.5,0.2-1.1,0-1.3-0.4C3,19.7,3,19.5,3,19.4V6.6c0-0.4,0.2-0.7,0.6-0.9l4.6-2.3c0.6-0.3,1.2-0.3,1.8,0L14.1,5.6z"/><path d="M15,5.8v15"/><path d="M9,3.2v15"/>';
const MAP_SWITCH_HATCH = [
  '<path d="M3,13.5l6-3"/><path d="M3,17.4l6-3"/><path d="M3,9.6l6-3"/>',
  '<path d="M9,10.5l6,3"/><path d="M9,14.4l6,3"/><path d="M9,6.6l6,3"/>',
  '<path d="M15,13.5l6-3"/><path d="M15,17.4l6-3"/><path d="M15,9.6l6-3"/>',
];

function isInsideJapan(coords) {
  return (
    coords.lat >= JAPAN_BOUNDS.minLat &&
    coords.lat <= JAPAN_BOUNDS.maxLat &&
    coords.lng >= JAPAN_BOUNDS.minLng &&
    coords.lng <= JAPAN_BOUNDS.maxLng
  );
}

function latLngToWorldPoint(lat, lng) {
  const siny = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  return {
    x: 256 * (0.5 + lng / 360),
    y: 256 * (0.5 - Math.log((1 + siny) / (1 - siny)) / (4 * Math.PI)),
  };
}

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

function mapSwitchIconSvg(num) {
  const hatch = MAP_SWITCH_HATCH[Math.min(Math.max(num, 1), 3) - 1];
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${MAP_SWITCH_OUTLINE}${hatch}</svg>`;
}

export function createGeoNavigationController({
  state,
  els,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  ENTRY_JAPAN_CENTER,
  ENTRY_START_ZOOM,
  ENTRY_ZOOM_ANIMATION_MS,
  getMapLegendHint,
  lerp,
  easeInOutCubic,
  setMapCamera,
  filteredUmbrellas,
  renderMapMarkers,
  syncMapLayers,
  currentFocusedItem,
  selectUmbrella,
  categoryStyleRules,
  anyCategoryHasThreshold,
}) {
  const NEAREST_MARKER_ZOOM = DEFAULT_MAP_ZOOM;
  let mapToastTimer = null;
  let locateFeedbackToken = 0;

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
    toast.classList.remove("is-show");
    void toast.offsetWidth;
    toast.classList.add("is-show");
    window.clearTimeout(mapToastTimer);
    mapToastTimer = window.setTimeout(() => toast.classList.remove("is-show"), 3600);
  }

  function flashEntryNotice() {
    const notice = ENTRY_NOTICES[state.entryNotice];
    state.entryNotice = null;
    if (notice) {
      flashMapToast(state.lang === "en" ? notice.en : notice.ja);
    }
  }

  let entryZoomFrame = 0;
  let lastAppliedStylesJson = "";

  function stopEntryZoom() {
    if (entryZoomFrame) {
      cancelAnimationFrame(entryZoomFrame);
      entryZoomFrame = 0;
    }
    state.isEntryZoomAnimating = false;
  }

  function playEntryZoom() {
    if (state.entryZoomPlayed || !state.googleReady || !state.map) {
      return;
    }
    state.entryZoomPlayed = true;
    stopEntryZoom();
    state.isEntryZoomAnimating = true;

    const startCenterObj = state.map.getCenter();
    const startLat = startCenterObj ? startCenterObj.lat() : ENTRY_JAPAN_CENTER.lat;
    const startLng = startCenterObj ? startCenterObj.lng() : ENTRY_JAPAN_CENTER.lng;
    const targetCenter = state.entryTargetCenter || { lat: startLat, lng: startLng };
    const endZoom = Number.isFinite(state.entryTargetZoom) ? state.entryTargetZoom : DEFAULT_MAP_ZOOM;
    const deltaZoom = endZoom - ENTRY_START_ZOOM;
    const startTime = performance.now();
    const step = (now) => {
      if (!entryZoomFrame) return;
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
        entryZoomFrame = requestAnimationFrame(step);
      } else {
        entryZoomFrame = 0;
        setMapCamera(targetCenter, endZoom);
        window.setTimeout(() => {
          if (!entryZoomFrame) state.isEntryZoomAnimating = false;
        }, 80);
        flashEntryNotice();
      }
    };
    entryZoomFrame = requestAnimationFrame(step);
  }

  function enterSite() {
    document.body.classList.add("is-entered");
    getMapLegendHint()?.onEnterSite();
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
          const resolved = resolveInJapanView(coords);
          state.entryTargetCenter = resolved.center;
          state.entryTargetZoom = resolved.zoom;
          state.entryNotice = resolved.notice || null;
        } else {
          state.entryNotice = "outside";
        }
        if (els.welcomeGpsBtn) els.welcomeGpsBtn.hidden = true;
        if (state.entryZoomPlayed || document.body.classList.contains("is-entered")) {
          if (state.googleReady && state.map && isInsideJapan(coords)) {
            stopEntryZoom();
            state.map.setCenter(state.entryTargetCenter);
            state.map.setZoom(state.entryTargetZoom);
          }
          flashEntryNotice();
          return;
        }
        enterSite();
      },
      () => {
        setWelcomeGpsState("failed");
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 60000 },
    );
  }

  function getTokyoFallbackView() {
    const items = state.umbrellas.filter(hasCoordinates);
    const canvas = els.mapCanvas;
    const canvasW = canvas?.clientWidth || window.innerWidth || 1280;
    const canvasH = canvas?.clientHeight || window.innerHeight || 800;
    const safeW = Math.round(canvasW * 0.82);
    const safeH = Math.round(canvasH * 0.62);
    const minCount = 6;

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

  function restartLocateFeedback() {
    const button = els.locateMe;
    if (!button) return () => {};
    const token = ++locateFeedbackToken;
    const startedAt = performance.now();
    button.classList.remove("is-locating");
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

  function goToMyLocation() {
    if (!state.googleReady) {
      return;
    }
    const done = restartLocateFeedback();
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

  function goToRandomMarker() {
    if (!state.googleReady) {
      return;
    }
    const items = filteredUmbrellas().filter(hasCoordinates);
    if (!items.length) {
      return;
    }
    const pick = items[Math.floor(Math.random() * items.length)];
    selectUmbrella(pick.id, { focus: true, showGestureTip: true });
  }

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

  function mapTypeNumber() {
    if (state.mapBase === "roadmap") {
      return 3;
    }
    return state.mapLabels ? 2 : 1;
  }

  function effectiveMapTypeId() {
    if (state.mapBase === "roadmap") {
      return "roadmap";
    }
    return "hybrid";
  }

  function currentMapStyles() {
    const base = state.mapBase === "roadmap" ? mapStyles : SATELLITE_BASE_STYLES;
    return [...base, ...categoryStyleRules()];
  }

  function applyMapCategoryStyles(force = true) {
    if (!state.googleReady) return;
    const styles = currentMapStyles();
    const stylesJson = JSON.stringify(styles);
    if (!force && stylesJson === lastAppliedStylesJson) {
      return;
    }
    lastAppliedStylesJson = stylesJson;
    state.map.setOptions({ styles });
  }

  function applyMapType() {
    if (state.googleReady) {
      state.map.setMapTypeId(effectiveMapTypeId());
      applyMapCategoryStyles(true);
    }
  }

  function refreshSatellitePoi() {
    if (!state.googleReady) {
      return;
    }
    if (anyCategoryHasThreshold()) {
      applyMapCategoryStyles(false);
    }
  }

  function syncMapTypeButton() {
    const onSatellite = state.mapBase === "satellite";
    const lang = state.lang;
    document.body.classList.toggle("is-roadmap", !onSatellite);
    if (els.mapTypeToggle) {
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
          ? { ja: "ラベル付き衛星地図へ", en: "Switch to labeled satellite" }
          : num === 2
            ? { ja: "標準地図へ", en: "Switch to standard map" }
            : { ja: "衛星地図へ", en: "Switch to satellite view" };
      els.mapTypeToggle.setAttribute("aria-label", nextHint[lang] || nextHint.ja);
      els.mapTypeToggle.setAttribute("title", nextHint[lang] || nextHint.ja);
      if (els.mapTypeIco) {
        els.mapTypeIco.innerHTML = mapSwitchIconSvg(num);
      }
    }
    syncMapLayers();
  }

  function cycleMapType() {
    if (!state.googleReady) {
      return;
    }
    if (state.mapBase === "satellite" && !state.mapLabels) {
      state.mapLabels = true;
    } else if (state.mapBase === "satellite" && state.mapLabels) {
      state.mapBase = "roadmap";
    } else {
      state.mapBase = "satellite";
      state.mapLabels = false;
    }
    applyMapType();
    syncMapTypeButton();
    syncMapLayers();
  }

  return {
    setWelcomeGpsState,
    requestWelcomeLocation,
    enterSite,
    playEntryZoom,
    stopEntryZoom,
    getInitialMapCenter,
    flashMapToast,
    goToMyLocation,
    goToRandomMarker,
    goToNearestMarkerOnScreen,
    goToNextNearestUmbrella,
    updateNearestFabVisibility,
    cycleMapType,
    effectiveMapTypeId,
    currentMapStyles,
    applyMapCategoryStyles,
    applyMapType,
    refreshSatellitePoi,
    syncMapTypeButton,
  };
}
