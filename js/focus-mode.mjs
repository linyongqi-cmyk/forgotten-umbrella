// 详情聚焦模式控制（进入/退出、重新居中、地图交互收起与手机端防误触手势）
import { hasCoordinates, escapeHtml } from "./record-format.mjs";
import { markerCategory } from "./marker-icons.mjs";
import { displayUmbrellaId } from "./focus-content.mjs";
import { shouldClearMarkerGroupFocus } from "./marker-groups.mjs";

export function createFocusModeController({
  state,
  els,
  getLocalEditor,
  getMapLegendHint,
  isMobileSheet,
  render,
  syncMarkerFilter,
  syncTopbarCollapse,
  closeMobileMapMenus,
  closeMapSearchPopover,
  closeMarkerFilterMenu,
  closeExpandedImage,
  updateMarkerIcons,
  renderFocusApproxLabel,
  cancelSheetExit,
  setSheetState,
  updateSheetMetrics,
  setFocusSheetRaised,
  setSheetChromeProgress,
  stopEntryZoom,
  getMarkerGroupTargetScreenPoint,
  stopMarkerGroupFocus,
  cancelFocusCameraAnimation,
  applyExpandedMarkerGroupAction,
  revealMarkerGroupForSelection,
  getWorldProjection,
  getLatLngScreenPoint,
  getCenterForMarkerScreenPoint,
  getFocusTargetScreenPoint,
  setMapCamera,
  setFocusMaskPosition,
  setFocusMaskCenter,
  setFocusBlurSuppressed,
  hideMobileFocusGestureTip,
  animateMarkerToFocus,
  zoomToDefaultAroundMarker,
}) {
  function selectUmbrella(id, options = {}) {
    if (state.editMode) {
      getLocalEditor()?.openEditor(id);
      return;
    }

    cancelSheetExit?.();
    if (options.focus) {
      closeMobileMapMenus();
      closeMapSearchPopover();
      const targetItem = state.umbrellas.find((entry) => entry.id === id);
      if (targetItem) {
        const cat = markerCategory(targetItem);
        if (state.markerFilter[cat] === false) {
          state.markerFilter[cat] = true;
          syncMarkerFilter();
        }
      }
      if (state.focusMarkerId !== id) hideMobileFocusGestureTip();
      revealMarkerGroupForSelection(targetItem);
    }

    // 用户 bug 修复：已经在某标点的详情页时，再次点击同一个标点（不论是否平移/缩放过地图），
    // 应该只「重新聚焦地图 + 恢复模糊」，而**详情页保持原样不动**（不回顶部、不重渲染、不重置
    // 放大/图片索引）。之前会走下面的 render()+openFocusMode()→scrollTo(top:0)，把详情页拽回主图。
    const reFocusingSame =
      options.focus &&
      state.selectedId === id &&
      els.mapView?.classList.contains("is-focus-mode");
    if (reFocusingSame) {
      state.focusMarkerId = id;
      state.suppressNextFit = true;
      if (state.googleReady) {
        const item = state.umbrellas.find((entry) => entry.id === id);
        if (item) {
          focusUmbrellaOnMap(item, id, options.focusMaskHandoffStartPoint, options.showGestureTip);
        }
      }
      setFocusBlurSuppressed(false); // 平移/缩放后模糊被抑制过，这里恢复
      return;
    }

    state.selectedId = id;
    state.focusMediaIndex = 0;

    if (options.focus) {
      // Remember the zoom from BEFORE this focus so we can restore it on exit
      // (item 6) — only when entering focus fresh, not re-clicking the focused one.
      const wasFocused = els.mapView?.classList.contains("is-focus-mode");
      if (!wasFocused && state.googleReady && state.map?.getZoom) {
        state.preFocusZoom = Math.round(state.map.getZoom());
      }
      state.focusMarkerId = id;
      state.suppressNextFit = true;
    }

    render();

    let focusMaskHandoffStartPoint = null;
    if (state.googleReady) {
      const item = state.umbrellas.find((entry) => entry.id === id);
      if (item) {
        if (options.focus) {
          focusMaskHandoffStartPoint = focusUmbrellaOnMap(item, id, options.focusMaskHandoffStartPoint, options.showGestureTip);
        } else if (hasCoordinates(item)) {
          state.focusPositionedId = null;
          if (els.mapView?.classList.contains("is-focus-mode")) {
            closeFocusMode({ animateMarkers: true });
          }
          panListSelectionToMap(item);
        }
      }
    }

    if (options.focus) {
      openFocusMode({ preserveFocusMask: Boolean(focusMaskHandoffStartPoint) });
    }
  }

  function panListSelectionToMap(item) {
    const targetZoom = Math.max(state.map.getZoom(), 15);
    state.map.panTo(item.coordinates);
    state.map.setZoom(targetZoom);
    if (!isMobileSheet()) {
      return;
    }
    const markerLatLng = new google.maps.LatLng(item.coordinates.lat, item.coordinates.lng);
    const markerScreen = getFocusTargetScreenPoint();
    window.requestAnimationFrame(() => {
      if (!getWorldProjection()) return;
      try {
        setMapCamera(getCenterForMarkerScreenPoint(markerLatLng, targetZoom, markerScreen), targetZoom);
      } catch (error) {
        console.warn("Could not offset mobile list selection", error);
      }
    });
  }

  function focusUmbrellaOnMap(item, id, handoffStartPoint = null, showGestureTip = false) {
    const focusMaskHandoffStartPoint = handoffStartPoint || (state.markerGroupFocusId
      ? getMarkerGroupTargetScreenPoint()
      : null);
    stopMarkerGroupFocus();
    // v122 用户 T1/T2: 普通标点 and 模糊标点 now share ONE blur — the full-screen
    // `.focus-blur` overlay (see CSS). We only toggle the mode class; the overlay's
    // radius / white veil / blur strength swap via CSS variables, and it animates
    // smoothly (opacity + registered @property). No floatPane layer, no replica pin
    // (that caused the instant look + the hover-through-the-replica bug).
    els.mapView?.classList.toggle("is-blur-approx", Boolean(item.blurApprox));
    syncFocusMapInteractionLock(item);
    // Keep the focused pin in sync after the mode class changes. This must animate:
    // a plain refresh overwrites the transition that selectUmbrella just started.
    updateMarkerIcons({ animate: true });
    // Under-pin label (item 3): custom text, or the display address as fallback.
    // It starts hidden (is-pending = opacity 0) and only fades in once the map has
    // finished animating to the point and settled (revealApproxLabel) — so the text
    // never appears mid-pan/zoom (用户要求 #3).
    if (els.focusApproxLabel) {
      const labelText = item.blurApprox ? item.blurLabel || item.location || "" : "";
      renderFocusApproxLabel(labelText, { pending: Boolean(labelText) });
    }
    if (focusMaskHandoffStartPoint) {
      setFocusMaskCenter(focusMaskHandoffStartPoint);
    } else {
      setFocusMaskPosition();
    }
    // Always re-centre: clicking the focused marker again after the map has been
    // panned/zoomed should bring the marker back to the clear circle (#5).
    state.focusPositionedId = id;
    animateMarkerToFocus(item, { focusMaskStartPoint: focusMaskHandoffStartPoint, showGestureTip });
    return focusMaskHandoffStartPoint;
  }

  function syncTopbarDetailTitle() {
    const el = document.querySelector("#topbar-detail-title");
    if (!el) return;
    const item = currentFocusedItem();
    if (!item || !els.mapView?.classList.contains("is-focus-mode")) {
      el.innerHTML = "";
      return;
    }
    const dispId = displayUmbrellaId(item);
    const rawTitle = item.title;
    const titleText =
      rawTitle && typeof rawTitle === "object"
        ? String(rawTitle[state.lang] || rawTitle.ja || rawTitle.en || "").trim()
        : String(rawTitle || "").trim();
    const label = titleText ? `${dispId} (${titleText})` : dispId;
    const icon =
      item.submissionType === "contributed"
        ? `<svg class="topbar-detail-contrib-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/><path d="m16 19 2 2 4-4"/></svg>`
        : "";
    el.innerHTML = `${icon}<span class="topbar-detail-title-text">${escapeHtml(label)}</span>`;
  }

  function openFocusMode({ preserveFocusMask = false } = {}) {
    closeMarkerFilterMenu();
    setFocusBlurSuppressed(false);
    els.mapView.classList.add("is-focus-mode");
    document.body.classList.add("is-focus-mode");
    getMapLegendHint()?.onFocusOpen();
    syncTopbarDetailTitle();
    syncTopbarCollapse();
    els.focusPanel?.setAttribute("aria-hidden", "false");
    // 每次打开标点都从半开档开始（手机端抽屉）；桌面无此类样式，加不加无影响。
    setSheetState("peek");
    updateSheetMetrics();
    // 用户: opening a marker's detail always starts at the top (main image) — never
    // carry over the scroll position from a previously-viewed detail page.
    els.focusScroll?.scrollTo({ top: 0 });
    if (!preserveFocusMask) setFocusMaskPosition();
  }

  function currentFocusedItem() {
    return state.umbrellas.find((entry) => entry.id === state.focusMarkerId || entry.id === state.selectedId) || null;
  }

  function focusMapShouldLock(item) {
    return Boolean(isMobileSheet() && item && (item.blurApprox || els.focusPanel?.classList.contains("is-sheet-full")));
  }

  function syncFocusMapInteractionLock(item) {
    if (!state.googleReady || !state.map) return;
    const targetItem = arguments.length === 0 ? currentFocusedItem() : item;
    const locked = focusMapShouldLock(targetItem);
    state.map.setOptions({
      gestureHandling: locked ? "none" : "greedy",
      draggable: !locked,
    });
  }

  function closeFocusMode(options = {}) {
    const wasInFocusMode = Boolean(els.mapView?.classList.contains("is-focus-mode"));
    stopMarkerGroupFocus();
    cancelFocusCameraAnimation();

    const item = state.umbrellas.find((entry) => entry.id === state.focusMarkerId || entry.id === state.selectedId);
    if (options.resetZoom && state.googleReady && item && hasCoordinates(item)) {
      zoomToDefaultAroundMarker(item);
    }

    state.focusPositionedId = null;
    state.focusMarkerId = null;
    if (state.nearestWalkVisited) {
      state.nearestWalkVisited.clear();
    }
    setFocusSheetRaised(false);
    setSheetChromeProgress(0);
    setFocusBlurSuppressed(false);
    syncFocusMapInteractionLock(null);
    hideMobileFocusGestureTip();
    pauseFocusVideos(); // #10: leaving the detail page stops any playing video.
    closeExpandedImage();
    els.mapView.classList.remove("is-focus-mode");
    document.body.classList.remove("is-focus-mode");
    syncTopbarDetailTitle();
    syncTopbarCollapse();
    els.mapView.classList.remove("is-blur-approx");
    // Restore the just-unfocused pin with the same transition system used when entering focus.
    updateMarkerIcons({ animate: options.animateMarkers !== false });
    if (els.focusApproxLabel) {
      renderFocusApproxLabel("");
    }
    els.focusPanel?.setAttribute("aria-hidden", "true");
    els.focusPanel?.classList.remove("is-loading");
    els.focusPanel?.querySelectorAll(".focus-overlay-info.is-open").forEach((el) => el.classList.remove("is-open"));
    els.focusPanel?.querySelectorAll("[aria-expanded='true']").forEach((btn) => btn.setAttribute("aria-expanded", "false"));
    if (state.focusImageReadyFrame) {
      cancelAnimationFrame(state.focusImageReadyFrame);
      state.focusImageReadyFrame = 0;
    }
    els.focusImageFrame?.classList.remove("is-cover-reserved");
    if (
      wasInFocusMode &&
      options.reason !== "view-change" &&
      options.reason !== "switch-marker" &&
      options.reason !== "group-expand"
    ) {
      getMapLegendHint()?.onFocusExitToMap();
    }
  }

  // #10: pause + reset any playing inline video in the detail panel. Called when the
  // detail page closes or when an image is enlarged, so a video never keeps playing
  // (with sound) behind the scenes.
  function pauseFocusVideos() {
    // Only the INLINE article videos (.focus-video) — NOT the enlarged lightbox video
    // (#focus-expanded-video). It used to grab every <video> in the panel and strip its
    // controls, which left the just-enlarged video with no controls to play (用户 bug).
    els.focusPanel?.querySelectorAll("video.focus-video").forEach((video) => {
      if (!video.paused) {
        video.pause();
      }
      // Drop the native controls + restore the big play button overlay.
      video.controls = false;
      video.closest(".focus-video-fig")?.classList.remove("is-playing");
    });
  }

  // Bring the focused marker back to the clear circle and restore the blur (#14).
  // Only animates if the marker has actually drifted off-centre, so expanding an
  // image whose marker is already centred doesn't cause a tiny camera jitter.
  function recenterFocusedMarker() {
    const id = state.focusMarkerId || state.selectedId;
    const item = state.umbrellas.find((entry) => entry.id === id);
    if (!item || !state.googleReady || !hasCoordinates(item)) {
      return;
    }
    setFocusBlurSuppressed(false);
    setFocusMaskPosition();

    const markerLatLng = new google.maps.LatLng(item.coordinates.lat, item.coordinates.lng);
    // 用户 T1: use the projection (consistent bulb-centre convention) rather than the
    // marker's DOM rect. The DOM rect used a different vertical convention, so its start
    // point didn't match getCenterForMarkerScreenPoint — the first animation frame
    // placed the pin low, then it "snapped" back. Projection = no jump.
    const markerScreen = getLatLngScreenPoint(markerLatLng);
    const target = getFocusTargetScreenPoint();
    const drift = Math.hypot(markerScreen.x - target.x, markerScreen.y - target.y);
    if (drift > 24) {
      animateMarkerToFocus(item);
    }
  }

  function blockMobileDetailPinch(event) {
    if (isMobileSheet() && event.touches?.length > 1) {
      event.preventDefault();
    }
  }

  function setupMobileBrowserGestureGuards() {
    let start = null;
    document.addEventListener(
      "touchstart",
      (event) => {
        if (!isMobileSheet() || event.touches.length !== 1) {
          start = null;
          return;
        }
        const touch = event.touches[0];
        const scrollEl = document.querySelector("#focus-scroll");
        start = {
          x: touch.clientX,
          y: touch.clientY,
          edge: touch.clientX < 28 || touch.clientX > window.innerWidth - 28,
          atPageTop: !scrollEl || scrollEl.scrollTop <= 0,
          guard: Boolean(event.target.closest?.("#focus-image-panel")),
        };
      },
      { passive: true, capture: true },
    );
    document.addEventListener(
      "touchmove",
      (event) => {
        if (!start || event.touches.length !== 1) return;
        const touch = event.touches[0];
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        if (!start.guard) return;
        const edgeBackSwipe = start.edge && Math.abs(dx) > 18 && Math.abs(dx) > Math.abs(dy);
        const pagePullRefresh = start.atPageTop && dy > 18 && Math.abs(dy) > Math.abs(dx);
        if (edgeBackSwipe || pagePullRefresh) {
          event.preventDefault();
        }
      },
      { passive: false, capture: true },
    );
    document.addEventListener(
      "touchend",
      () => {
        start = null;
      },
      { capture: true },
    );
    document.addEventListener(
      "touchcancel",
      () => {
        start = null;
      },
      { capture: true },
    );
  }

  function setupMobileDoubleTapZoomGuard() {
    let lastTap = null;
    const interactiveSelector = "button, a, input, select, textarea, [role='button']";
    document.addEventListener(
      "touchend",
      (event) => {
        if (!isMobileSheet() || event.changedTouches.length !== 1) return;
        if (!event.target.closest?.(interactiveSelector)) return;
        const touch = event.changedTouches[0];
        const now = performance.now();
        const nearLast =
          lastTap &&
          now - lastTap.time < 360 &&
          Math.hypot(touch.clientX - lastTap.x, touch.clientY - lastTap.y) < 32;
        if (nearLast) {
          event.preventDefault();
          lastTap = null;
          return;
        }
        lastTap = { time: now, x: touch.clientX, y: touch.clientY };
      },
      { passive: false, capture: true },
    );
    document.addEventListener(
      "dblclick",
      (event) => {
        if (isMobileSheet() && event.target.closest?.(interactiveSelector)) {
          event.preventDefault();
        }
      },
      { capture: true },
    );
  }

  function dismissFocusAfterUserMapInteraction(interactionType) {
    closeMobileMapMenus();
    closeMapSearchPopover();
    if (interactionType === "dragstart" || interactionType === "zoom_changed") {
      stopEntryZoom?.();
    }
    if (interactionType === "dragstart" && (state.cameraAnimationFrame || state.markerGroupCameraAnimating || state.isFocusCameraAnimating)) {
      cancelFocusCameraAnimation();
    }
    applyExpandedMarkerGroupAction({ type: "map-interaction", interactionType });
    if (shouldClearMarkerGroupFocus({
      active: Boolean(state.markerGroupFocusId),
      cameraAnimating: state.markerGroupCameraAnimating || state.isFocusCameraAnimating,
      interactionType,
    })) {
      stopMarkerGroupFocus();
    }
    if (!els.mapView.classList.contains("is-focus-mode") || state.isFocusCameraAnimating) {
      return;
    }
    const item = state.umbrellas.find((entry) => entry.id === state.focusMarkerId || entry.id === state.selectedId);
    if (isMobileSheet() && (item?.blurApprox || els.focusPanel?.classList.contains("is-sheet-full"))) {
      return;
    }

    setFocusBlurSuppressed(true);
  }

  return {
    selectUmbrella,
    openFocusMode,
    currentFocusedItem,
    focusMapShouldLock,
    syncFocusMapInteractionLock,
    closeFocusMode,
    pauseFocusVideos,
    recenterFocusedMarker,
    blockMobileDetailPinch,
    setupMobileBrowserGestureGuards,
    setupMobileDoubleTapZoomGuard,
    dismissFocusAfterUserMapInteraction,
  };
}
