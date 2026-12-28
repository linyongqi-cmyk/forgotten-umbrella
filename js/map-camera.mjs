// 地图镜头动画、聚焦模糊遮罩定位、坐标/屏幕投影换算与手机手势轻提示
import { hasCoordinates } from "./record-format.mjs";
import { interpolateFocusMaskPoint, isCurrentCameraAnimation } from "./marker-groups.mjs";

const FOCUS_ANIMATION_MS = 900;
const FOCUS_MARKER_SCREEN = {
  xDesktop: 0.77,
  yDesktop: 0.5,
  xMobile: 0.5,
  // 手机端：半开抽屉占 35%（+28px 底部留白），顶部导航约 72px，标点放在 35% 处正好居中。
  yMobile: 0.35,
};
const MARKER_VISUAL_CENTER_OFFSET_Y = 20;
const FOCUS_MAP_ZOOM = 18;
// 任务5（手机端）：聚焦时把地图再拉远约 1.5 倍（18 - log2(1.5) ≈ 17.42），屏幕看到更多周边；
// 同时清晰圈半径按同比例缩到约 0.664（见 styles.css 手机端 --fb-radius），
// 于是「圈里显示的真实内容」保持不变，只是整体缩小、能看到完整清晰圈。桌面不变。
const FOCUS_MAP_ZOOM_MOBILE = 17.42;
const RESET_ZOOM_ANIMATION_MS = 760;

export function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

export function createMapCameraController({
  state,
  els,
  DEFAULT_MAP_ZOOM,
  isMobileViewport,
  isMobileSheet,
  sheetMetrics,
  lerp,
  stopEntryZoom,
  getMarkerGroupTargetScreenPoint,
  updateFocusApproxLabelGeometry,
}) {
  let mobileFocusGestureTipShown = false;
  let mobileFocusGestureTipDismissCleanup = null;

  function focusMapZoom() {
    return isMobileSheet() ? FOCUS_MAP_ZOOM_MOBILE : FOCUS_MAP_ZOOM;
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
    stopEntryZoom?.();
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

  return {
    zoomToDefaultAroundMarker,
    setFocusMaskPosition,
    setFocusMaskCenter,
    currentFocusMaskScreenPoint,
    hideMobileFocusGestureTip,
    positionMobileFocusGestureTip,
    animateMarkerToFocus,
    setMapCamera,
    getLatLngScreenPoint,
    getCenterForMarkerScreenPoint,
    getWorldProjection,
    setFocusBlurSuppressed,
    revealApproxLabel,
    getFocusTargetScreenPoint,
    getMapCenterScreenPoint,
    fitMapToItems,
  };
}
