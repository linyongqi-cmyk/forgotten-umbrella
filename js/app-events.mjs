// 全站交互事件总绑定（欢迎页、地图工具栏、详情与灯箱、档案与统计表、全局快捷键）
import { shouldHandleFallbackMarkerClick } from "./marker-groups.mjs";

export function createAppEventsController({
  state,
  els,
  IS_LOCAL,
  mobileSheetQuery,
  getLocalEditor,
  enterSite,
  requestWelcomeLocation,
  syncArchiveControls,
  bindNavigationEvents,
  bindMapControlsPanelEvents,
  closeMobileMapMenus,
  closeFocusMode,
  render,
  filteredUmbrellas,
  fitMapToItems,
  toggleMapSearchPopover,
  isMobileSheet,
  openExpandedImage,
  setExpandedImageFrame,
  updateExpandedImageTransform,
  finalizeFocusImageLoad,
  updateFocusScrollHint,
  startExpandedImageDrag,
  dragExpandedImage,
  stopExpandedImageDrag,
  startExpandedImagePinch,
  moveExpandedImagePinch,
  endExpandedImagePinch,
  blockMobileDetailPinch,
  sheetCanExpand,
  setSheetState,
  hideMobileFocusGestureTip,
  setFocusBlurSuppressed,
  recenterFocusedMarker,
  setupSheetGestures,
  setupMobileBrowserGestureGuards,
  setupMobileDoubleTapZoomGuard,
  selectUmbrella,
  closeExpandedImage,
  handleExpandedImageWheel,
  handleLightboxResize,
  pauseFocusVideos,
  expandImageAt,
  showExpandedImageAt,
  startBlurSwipe,
  endBlurSwipe,
  cycleMapType,
  goToMyLocation,
  goToRandomMarker,
  goToNearestMarkerOnScreen,
  renderArchive,
  renderContributedArchive,
  handleMobileArchiveCardClick,
  jumpToMapLocation,
  closeNavMenu,
  positionOverviewMenu,
  updateSheetMetrics,
  setFocusMaskPosition,
  positionMobileFocusGestureTip,
  isAboutModalOpen,
  closeAboutModal,
  mapSearchState,
  closeMapSearchPopover,
  closeMarkerFilterMenu,
}) {
  function bindArchiveCardActions(container) {
    container?.addEventListener("click", (event) => {
      const localEditor = getLocalEditor();
      if (state.editMode && IS_LOCAL && localEditor?.isReady()) {
        const card = event.target.closest?.(".photo-card");
        if (card?.dataset.id) {
          localEditor?.openEditor(card.dataset.id);
          return;
        }
      }
      handleMobileArchiveCardClick(event);
    });

    container?.addEventListener("dblclick", (event) => {
      const card = event.target.closest?.(".photo-card");
      if (card?.dataset.id) {
        jumpToMapLocation(card.dataset.id);
        return;
      }
      // 統計 overview: double-clicking an IMG cell jumps to its map detail (#7).
      const idCell = event.target.closest?.("[data-overview-id]");
      if (idCell?.dataset.overviewId) {
        jumpToMapLocation(idCell.dataset.overviewId);
      }
    });
  }

  const PUBLIC_ESCAPE_HANDLERS = {
    "close-image": () => closeExpandedImage(true),
    "close-nav-menu": () => closeNavMenu(),
    "close-focus-mode": () => closeFocusMode({ resetZoom: true }),
  };

  function bindEvents() {
    els.enterSite?.addEventListener("click", enterSite);
    els.welcomeGpsBtn?.addEventListener("click", requestWelcomeLocation);
    // Default landing view is the map (see #map-view.is-active in markup).
    document.body.classList.add("view-map");
    syncArchiveControls();

    bindNavigationEvents();
    bindMapControlsPanelEvents();

    els.resetMap?.addEventListener("click", () => {
      closeMobileMapMenus();
      state.selectedId = null;
      state.focusMarkerId = null;
      state.focusPositionedId = null;
      closeFocusMode();

      render();
      fitMapToItems(filteredUmbrellas());
    });

    els.toggleList?.addEventListener("click", (event) => {
      event.stopPropagation();
      closeMobileMapMenus();
      toggleMapSearchPopover();
    });
    els.focusImage?.addEventListener("click", (event) => {
      event.stopPropagation();
      if (isMobileSheet()) return;
      // Already expanded? a click there is just for panning — don't re-open.
      if (!state.imageExpanded) {
        openExpandedImage();
      }
    });
    // Magnifier hint (用户 #5): same action as clicking the photo — enlarge it.
    els.focusZoomHint?.addEventListener("click", (event) => {
      event.stopPropagation();
      if (isMobileSheet()) return;
      if (!state.imageExpanded) {
        openExpandedImage();
      }
    });
    els.focusImage?.addEventListener("load", () => {
      if (state.imageExpanded) {
        setExpandedImageFrame();
        updateExpandedImageTransform();
      } else {
        finalizeFocusImageLoad();
      }
    });
    // 封面图偶发加载失败时也要解除 .is-loading，防止整个详情面板永远隐身。
    els.focusImage?.addEventListener("error", () => {
      if (!state.imageExpanded) {
        finalizeFocusImageLoad();
      }
    });
    // Keep the scroll hint in sync as the user scrolls the detail content (#5).
    els.focusScroll?.addEventListener("scroll", updateFocusScrollHint, { passive: true });
    // #9: once the enlarged video knows its dimensions, size the lightbox box to it.
    els.focusExpandedVideo?.addEventListener("loadedmetadata", () => {
      if (state.imageExpanded && !els.focusExpandedVideo.hidden) {
        setExpandedImageFrame();
        els.focusPanel?.classList.remove("is-media-sizing"); // #3: reveal once sized
      }
    });
    els.focusExpandedVideo?.addEventListener("error", () => {
      els.focusPanel?.classList.remove("is-media-sizing");
    });
    els.focusImage?.addEventListener("pointerdown", startExpandedImageDrag);
    document.addEventListener("pointermove", dragExpandedImage);
    document.addEventListener("pointerup", stopExpandedImageDrag);
    document.addEventListener("pointercancel", stopExpandedImageDrag);
    els.focusImage?.addEventListener("touchstart", startExpandedImagePinch, { passive: false });
    els.focusImage?.addEventListener("touchmove", moveExpandedImagePinch, { passive: false });
    els.focusImage?.addEventListener("touchend", endExpandedImagePinch);
    els.focusImage?.addEventListener("touchcancel", endExpandedImagePinch);
    els.focusPanel?.addEventListener("touchstart", blockMobileDetailPinch, { passive: false });
    els.focusPanel?.addEventListener("touchmove", blockMobileDetailPinch, { passive: false });
    els.focusPanel?.addEventListener("click", (event) => event.stopPropagation());
    els.focusClose?.addEventListener("click", () => closeFocusMode({ resetZoom: true }));
    els.focusSheetClose?.addEventListener("click", () => closeFocusMode({ resetZoom: true }));
    els.focusMobileBack?.addEventListener("click", () => closeFocusMode({ resetZoom: true }));
    // 手机端底部抽屉把手：单击（没拖动）在「半开 ↔ 全屏」两档间切换。拖动手势见 setupSheetGestures。
    els.focusSheetHandle?.addEventListener("click", () => {
      if (state.sheetJustDragged) return; // 刚拖完的一下不当点击
      const isFull = els.focusPanel?.classList.contains("is-sheet-full");
      // 任务2 方案A：短内容（peek 已能看全，is-focus-short）不给展开到全屏，只能停在 peek。
      if (!isFull && !sheetCanExpand()) return;
      setSheetState(isFull ? "peek" : "full");
      hideMobileFocusGestureTip();
    });
    // 手机端：地图被拖动/缩放后抽屉收起，点「展开」胶囊把它叫回来（重新居中标点 + 恢复模糊）。
    els.focusExpand?.addEventListener("click", () => {
      setFocusBlurSuppressed(false);
      setSheetState("peek");
      recenterFocusedMarker();
    });
    setupSheetGestures();
    setupMobileBrowserGestureGuards();
    setupMobileDoubleTapZoomGuard();
    els.focusLink?.addEventListener("click", (event) => {
      const anchor = event.target.closest?.("[data-link-id]");
      if (!anchor) {
        return;
      }
      event.preventDefault();
      const targetId = anchor.dataset.linkId;
      if (targetId) {
        selectUmbrella(targetId, { focus: true });
      }
    });
    els.focusBlur?.addEventListener("click", () => {
      // A swipe just switched images — don't also treat it as a close click.
      if (state.blurSwiped) {
        state.blurSwiped = false;
        return;
      }
      if (state.imageExpanded) {
        closeExpandedImage(true);
      }
    });
    els.focusPanel?.addEventListener("wheel", handleExpandedImageWheel, { passive: false });
    // Click a supplement/detail photo (or its magnifier hint) in the article to
    // enlarge it (#1/#12); click a video's big play button to start it muted (#7).
    els.focusCaption?.addEventListener("click", (event) => {
      const playBtn = event.target.closest?.(".focus-video-play");
      if (playBtn) {
        const fig = playBtn.closest(".focus-video-fig");
        const video = fig?.querySelector("video");
        if (video) {
          // Other videos stop; this one plays (muted — user unmutes via controls #7).
          pauseFocusVideos();
          fig.classList.add("is-playing");
          video.controls = true;
          video.play?.();
        }
        return;
      }
      const zoomTarget = event.target.closest?.("img[data-expandable], .focus-photo-zoom");
      if (!zoomTarget) {
        return;
      }
      if (isMobileSheet()) {
        event.preventDefault();
        return;
      }
      const file = zoomTarget.getAttribute("data-media-file");
      const index = (state.focusMediaList || []).findIndex((m) => m.file === file);
      if (index >= 0) {
        expandImageAt(index);
      }
    });
    // Side thumbnail rail in the expanded lightbox switches images (#13).
    els.focusThumbs?.addEventListener("click", (event) => {
      const button = event.target.closest?.("[data-thumb-index]");
      if (!button) {
        return;
      }
      showExpandedImageAt(Number(button.dataset.thumbIndex));
    });

    // #2c: a horizontal swipe over the blank area beside the enlarged image
    // switches photos; a plain click there still closes the lightbox.
    els.focusBlur?.addEventListener("pointerdown", startBlurSwipe);
    els.focusBlur?.addEventListener("pointerup", endBlurSwipe);

    els.mapTypeToggle?.addEventListener("click", () => {
      closeMobileMapMenus();
      cycleMapType();
    });
    els.locateMe?.addEventListener("click", () => {
      closeMobileMapMenus();
      goToMyLocation();
    });
    els.randomMarker?.addEventListener("click", () => {
      closeMobileMapMenus();
      goToRandomMarker();
    });
    els.nearestMarker?.addEventListener("click", () => {
      closeMobileMapMenus();
      goToNearestMarkerOnScreen();
    });

    // 新欢迎页已有独立的 Enter 胶囊按钮，桌面/触摸端统一点击按钮进入，避免小屏滑动阅读简介时误触。

    els.archiveModeControls.forEach((button) => {
      button.addEventListener("click", () => {
        const mode = button.dataset.archiveMode;
        if (mode === "statsMerged") {
          if (state.archiveMode !== "statsFw" && state.archiveMode !== "statsContrib") {
            state.archiveMode = "statsFw";
          }
        } else if (mode !== "time" || state.archiveMode !== "time") {
          state.archiveMode = mode;
          state.archiveSubfilter = "all";
          if (mode === "place") {
            state.archivePlaceSelectedKey = "all";
          }
        }
        syncArchiveControls();
        renderArchive();
      });
    });

    els.archiveSecondary?.addEventListener("click", (event) => {
      const timeOrderButton = event.target.closest?.("[data-archive-time-order]");
      if (timeOrderButton) {
        const nextOrder = timeOrderButton.dataset.archiveTimeOrder === "asc" ? "asc" : "desc";
        if (state.archiveOrder !== nextOrder) {
          state.archiveOrder = nextOrder;
          syncArchiveControls();
          renderArchive();
        }
        return;
      }
      const statsButton = event.target.closest?.("[data-archive-stats-sub]");
      if (statsButton) {
        const nextMode = statsButton.dataset.archiveStatsSub;
        if (nextMode === "statsFw" || nextMode === "statsContrib") {
          state.archiveMode = nextMode;
          syncArchiveControls();
          renderArchive();
        }
        return;
      }

      const button = event.target.closest?.("[data-archive-subfilter]");
      if (!button) {
        return;
      }

      state.archiveSubfilter = button.dataset.archiveSubfilter;
      renderArchive();
    });

    // 統計 cross-tab: changing either axis dropdown re-renders the tables (#5).
    els.archiveContent?.addEventListener("change", (event) => {
      const axis = event.target.closest?.("[data-stats-axis]");
      if (axis) {
        if (axis.dataset.statsAxis === "x") {
          state.statsX = axis.value;
        } else {
          state.statsY = axis.value;
        }
        renderArchive();
      }
    });

    // 統計 overview (item 6): date/type/area headers sort (toggle direction on a
    // repeat click); object/state headers open a single-value filter dropdown.
    els.archiveContent?.addEventListener("click", (event) => {
      const sortHead = event.target.closest?.("[data-overview-sort]");
      if (sortHead) {
        const key = sortHead.dataset.overviewSort;
        if (state.overviewSortKey === key) {
          state.overviewSortDir = state.overviewSortDir === "asc" ? "desc" : "asc";
        } else {
          state.overviewSortKey = key;
          state.overviewSortDir = "asc";
        }
        state.overviewMenuOpen = null;
        renderArchive();
        return;
      }
      const filterToggle = event.target.closest?.("[data-overview-filter-toggle]");
      if (filterToggle) {
        const field = filterToggle.dataset.overviewFilterToggle;
        state.overviewMenuOpen = state.overviewMenuOpen === field ? null : field;
        renderArchive();
        return;
      }
      const filterSet = event.target.closest?.("[data-overview-filter-set]");
      if (filterSet) {
        state.overviewFilters[filterSet.dataset.overviewFilterSet] = filterSet.dataset.value;
        state.overviewMenuOpen = null;
        renderArchive();
      }
    });

    // Contributed Archive overview headers sort (toggles direction when active).
    els.contributedContent?.addEventListener("click", (event) => {
      const ovSort = event.target.closest?.("[data-contrib-overview-sort]");
      if (ovSort) {
        const k = ovSort.dataset.contribOverviewSort;
        // Every header (contributor included) toggles direction when already
        // active, so contributor can be reversed too (item 3).
        if (state.contribOverviewSortKey === k) {
          state.contribOverviewSortDir = state.contribOverviewSortDir === "asc" ? "desc" : "asc";
        } else {
          state.contribOverviewSortKey = k;
          state.contribOverviewSortDir = "asc";
        }
        renderContributedArchive();
        return;
      }
    });
    bindArchiveCardActions(els.archiveContent);
    bindArchiveCardActions(els.contributedContent);

    // Close an open overview filter dropdown when clicking outside of it (item 6).
    document.addEventListener("click", (event) => {
      if (state.overviewMenuOpen && !event.target.closest?.(".overview-filter-head")) {
        state.overviewMenuOpen = null;
        renderArchive();
      }
    });

    // 地点页的宽窄屏使用不同结构，跨过断点时重新生成当前布局。
    mobileSheetQuery.addEventListener("change", () => {
      if (state.archiveMode === "place") renderArchive();
    });

    // Keep the (fixed) overview dropdown glued to its button while scrolling/resizing.
    window.addEventListener("scroll", () => state.overviewMenuOpen && positionOverviewMenu(), true);
    window.addEventListener("resize", () => {
      if (state.overviewMenuOpen) positionOverviewMenu();
      if (state.imageExpanded) handleLightboxResize();
      if (els.mapView?.classList.contains("is-focus-mode")) {
        updateSheetMetrics();
        setFocusMaskPosition();
      } else if (state.markerGroupFocusId) {
        setFocusMaskPosition();
      }
      if (isMobileSheet() && els.focusGestureTip?.classList.contains("is-show")) {
        positionMobileFocusGestureTip();
      }
    });

    document.addEventListener(
      "click",
      (event) => {
        // Google Maps markers already have their own click listeners. This document
        // fallback runs in capture phase, so handling a Maps marker here would start
        // focus twice and the second pass would snap the blur circle to its endpoint.
        if (!shouldHandleFallbackMarkerClick({ insideGoogleMap: Boolean(event.target.closest?.(".gm-style")) })) {
          return;
        }
        const markerElement = event.target.closest?.("[title]");
        const item = state.umbrellas.find((entry) => entry.id === markerElement?.getAttribute("title"));
        if (item) {
          selectUmbrella(item.id, { focus: true });
        }
      },
      true,
    );

    // 全站：鼠标/触屏点击按钮或链接后自动释放焦点，避免退出详情页或按 Esc 时残留选定框（键盘 Tab 导航不受影响）
    document.addEventListener("click", (event) => {
      if (event.detail === 0) {
        return;
      }
      const target = event.target?.closest?.("button, a, [role='button'], [tabindex]");
      if (!target || target.matches("input, textarea, select, [contenteditable]")) {
        return;
      }
      queueMicrotask(() => {
        if (document.activeElement === target && typeof target.blur === "function") {
          target.blur();
        }
      });
    }, true);

    document.addEventListener("keydown", (event) => {
      if (event.isComposing || event.keyCode === 229) {
        return;
      }
      const localEditor = getLocalEditor();
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s" && IS_LOCAL && state.editingId) {
        event.preventDefault();
        localEditor?.handleSaveShortcut();
        return;
      }
      if (
        event.altKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.shiftKey &&
        (event.key === "ArrowLeft" || event.key === "ArrowRight") &&
        IS_LOCAL &&
        state.editMode &&
        state.editingId &&
        !event.target?.closest?.("input, textarea, select, [contenteditable]")
      ) {
        event.preventDefault();
        localEditor?.navigateByStep(event.key === "ArrowLeft" ? -1 : 1, { viaKeyboard: true });
        return;
      }
      if (event.key !== "Escape") {
        return;
      }
      if (isAboutModalOpen()) {
        closeAboutModal();
        return;
      }
      if (mapSearchState.open) {
        closeMapSearchPopover();
        return;
      }
      if (state.markerFilterOpen) {
        closeMarkerFilterMenu();
        return;
      }
      const publicFlags = {
        imageExpanded: Boolean(state.imageExpanded || state.collapseTimer),
        navMenuOpen: Boolean(els.topbar?.classList.contains("is-nav-open")),
        focusMode: els.mapView.classList.contains("is-focus-mode"),
      };
      let action;
      if (localEditor) {
        action = localEditor?.handleEscape(publicFlags);
        if (action === "handled") {
          return;
        }
      } else if (publicFlags.imageExpanded) {
        action = "close-image";
      } else if (publicFlags.navMenuOpen) {
        action = "close-nav-menu";
      } else if (publicFlags.focusMode) {
        action = "close-focus-mode";
      } else {
        action = "none";
      }
      PUBLIC_ESCAPE_HANDLERS[action]?.();
    });
  }

  return { bindEvents };
}
