// ── 手机端底部抽屉手势（v159 第2阶段，推倒重写）──────────────────────────────
// 两个吸附档：peek（半开，露出上方地图/清晰圆）↔ full（顶到导航栏下方读长文）。
// · peek 向上拖 → 升到 full；full 顶部向下拖 → 回到 peek。
// · peek 向下拖超过「较大」阈值 → 退出聚焦、取消选中标点；不够则回弹。
// · 拖动/缩放地图时抽屉整体收起（is-focus-map-active），靠「展开」胶囊叫回。

export function createFocusSheetController({
  mobileSheetQuery,
  els,
  state,
  sheetTuning,
  getFocusTargetScreenPoint,
  syncFocusMapInteractionLock,
  updateFocusScrollHint,
  collapseListPanel,
  hideMobileFocusGestureTip,
  closeFocusMode,
}) {
  function isMobileSheet() {
    return mobileSheetQuery.matches;
  }

  function isTouchDevice() {
    return window.matchMedia("(pointer: coarse)").matches;
  }

  function sheetCanExpand() {
    if (els.focusScroll && els.focusScroll.scrollHeight > sheetMetrics().peekPx + 4) {
      return true;
    }
    return !els.focusPanel?.classList.contains("is-focus-short");
  }

  function sheetMetrics() {
    const vh = window.innerHeight;
    const focusTop = isMobileSheet() ? 72 : Math.min(120, Math.max(84, vh * 0.11));
    const bottomGap = 28; // 面板 bottom:28px
    const peekPx = Math.round(vh * 0.35); // 抽屉半开约占屏幕下方 35%
    const fullPx = Math.round(vh - focusTop - bottomGap);
    return { peekPx, fullPx: Math.max(fullPx, peekPx), peekTop: vh - bottomGap - peekPx };
  }

  function updateSheetMetrics() {
    if (!els.focusPanel) return;
    const { peekPx, fullPx } = sheetMetrics();
    els.focusPanel.style.setProperty("--sheet-peek", `${peekPx}px`);
    els.focusPanel.style.setProperty("--sheet-full", `${fullPx}px`);
    setSheetBottomFadeForHeight(els.focusPanel.classList.contains("is-sheet-full") ? fullPx : peekPx, { peekPx, fullPx });
  }

  function sheetProgressForHeight(height, metrics = sheetMetrics()) {
    const { peekPx, fullPx } = metrics;
    const span = Math.max(1, fullPx - peekPx);
    return Math.max(0, Math.min(1, (height - peekPx) / span));
  }

  function sheetBottomFadePxForHeight(_height, metrics = sheetMetrics()) {
    const { peekPx } = metrics;
    return Math.round(peekPx * 0.3);
  }

  function setSheetBottomFadeForHeight(height, metrics) {
    const fadePx = sheetBottomFadePxForHeight(height, metrics);
    els.focusPanel?.style.setProperty("--sheet-bottom-fade", `${fadePx}px`);
    els.focusPanel?.style.setProperty("--sheet-bottom-fade-50", `${Math.round(fadePx * 0.5)}px`);
    els.focusPanel?.style.setProperty("--sheet-bottom-fade-5", `${Math.round(fadePx * 0.05)}px`);
  }

  function setSheetChromeProgress(progress) {
    document.body.style.setProperty("--focus-sheet-progress", String(Math.max(0, Math.min(1, progress))));
  }

  function setFocusSheetRaised(isRaised) {
    els.mapView?.classList.toggle("is-focus-sheet-raised", Boolean(isRaised));
    document.body.classList.toggle("is-focus-sheet-raised", Boolean(isRaised && isMobileSheet()));
  }

  function focusClearCircleCoveredByImage() {
    if (!isMobileSheet()) {
      return false;
    }
    if (els.focusPanel?.classList.contains("is-sheet-full")) {
      return true;
    }
    if (!els.focusImageFrame) return false;
    const focusY = getFocusTargetScreenPoint().y;
    const radiusRaw = getComputedStyle(els.focusBlur || document.documentElement).getPropertyValue("--fb-radius");
    const radius = Number.parseFloat(radiusRaw) || 114;
    const imageTop = els.focusImageFrame.getBoundingClientRect().top;
    return imageTop <= focusY - radius;
  }

  function syncFocusSheetRaisedByImage() {
    setFocusSheetRaised(focusClearCircleCoveredByImage());
  }

  let sheetScrollHintTimer = 0;

  function setSheetState(next) {
    const panel = els.focusPanel;
    if (!panel) return;
    const returningFromFadedDrag = next === "peek" && panel.style.opacity && panel.style.opacity !== "1";
    if (returningFromFadedDrag) {
      panel.classList.add("is-sheet-returning");
    }
    panel.classList.remove("is-sheet-dragging", "is-sheet-exiting");
    panel.style.height = "";
    panel.style.transform = "";
    panel.style.opacity = "";
    const metrics = sheetMetrics();
    setSheetBottomFadeForHeight(next === "full" ? metrics.fullPx : metrics.peekPx, metrics);
    setSheetChromeProgress(next === "full" ? 1 : 0);
    panel.classList.toggle("is-sheet-full", next === "full");
    syncFocusMapInteractionLock();
    if (next === "full") {
      requestAnimationFrame(syncFocusSheetRaisedByImage);
    } else {
      setFocusSheetRaised(false);
    }
    if (returningFromFadedDrag) {
      window.setTimeout(() => panel.classList.remove("is-sheet-returning"), sheetTuning.sheetSnapMs + 80);
    }
    requestAnimationFrame(updateFocusScrollHint);
    window.clearTimeout(sheetScrollHintTimer);
    sheetScrollHintTimer = window.setTimeout(updateFocusScrollHint, sheetTuning.sheetSnapMs + 40);
  }

  function sheetExitDistance() {
    return Math.max(150, Math.round(window.innerHeight * sheetTuning.sheetExitRatio));
  }

  function applySheetDrag(s, dy) {
    const panel = els.focusPanel;
    const metrics = sheetMetrics();
    const { peekPx, fullPx } = metrics;
    const d = dy * sheetTuning.sheetFollow;
    if (s.startFull) {
      const h = Math.max(peekPx, Math.min(fullPx, fullPx - d));
      panel.style.height = `${h}px`;
      setSheetBottomFadeForHeight(h, metrics);
      setSheetChromeProgress(sheetProgressForHeight(h, metrics));
      syncFocusSheetRaisedByImage();
      panel.style.transform = "translateY(0)";
      panel.style.opacity = "1";
      return;
    }
    if (d < 0 && !s.lockPeek) {
      const h = Math.max(peekPx, Math.min(fullPx, peekPx - d));
      panel.style.height = `${h}px`;
      setSheetBottomFadeForHeight(h, metrics);
      setSheetChromeProgress(sheetProgressForHeight(h, metrics));
      syncFocusSheetRaisedByImage();
      panel.style.transform = "translateY(0)";
      panel.style.opacity = "1";
    } else {
      setFocusSheetRaised(false);
      const exit = sheetExitDistance();
      const floor = sheetTuning.sheetExitFade;
      panel.style.height = `${peekPx}px`;
      setSheetBottomFadeForHeight(peekPx, metrics);
      setSheetChromeProgress(0);
      panel.style.transform = `translateY(${d}px)`;
      panel.style.opacity = String(Math.max(floor, 1 - d / (exit * 1.6)));
    }
  }

  function releaseSheetDrag(s) {
    const { peekPx, fullPx } = sheetMetrics();
    const snap = (fullPx - peekPx) * sheetTuning.sheetSnapRatio;
    const effDy = (s.dy + s.vy * sheetTuning.sheetInertia) * sheetTuning.sheetFollow;

    if (!s.startFull && effDy > sheetExitDistance() && (s.lockPeek || s.dy >= 0)) {
      animateSheetExit();
      return;
    }

    const nextFull = s.startFull ? effDy <= snap : !s.lockPeek && s.dy < 0 && -effDy > snap;
    setSheetState(nextFull ? "full" : "peek");
    if (nextFull !== s.startFull && Math.abs(s.dy) >= 30) hideMobileFocusGestureTip();
  }

  function animateSheetExit() {
    hideMobileFocusGestureTip();
    const panel = els.focusPanel;
    panel.classList.remove("is-sheet-dragging");
    panel.classList.add("is-sheet-exiting");
    panel.style.transform = "translateY(110%)";
    panel.style.opacity = "0";
    window.setTimeout(() => {
      setSheetState("peek");
      closeFocusMode({ resetZoom: true });
    }, sheetTuning.sheetExitMs);
  }

  function setupSheetGestures() {
    const panel = els.focusPanel;
    if (!panel) return;
    if (els.focusScroll && typeof ResizeObserver === "function") {
      const scrollHintObserver = new ResizeObserver(() => {
        updateFocusScrollHint();
      });
      scrollHintObserver.observe(els.focusScroll);
    }
    let s = null;

    panel.addEventListener(
      "touchstart",
      (event) => {
        if (!isMobileSheet()) return;
        if (event.touches.length !== 1) return;
        if (panel.classList.contains("is-expanded")) return;
        if (els.mapView?.classList.contains("is-focus-map-active")) return;
        const touch = event.touches[0];
        s = {
          startX: touch.clientX,
          startY: touch.clientY,
          dy: 0,
          startFull: panel.classList.contains("is-sheet-full"),
          scrollTop: els.focusScroll ? els.focusScroll.scrollTop : 0,
          mode: null,
          lastY: touch.clientY,
          lastT: performance.now(),
          vy: 0,
        };
        state.sheetJustDragged = false;
      },
      { passive: true },
    );

    panel.addEventListener(
      "touchmove",
      (event) => {
        if (!s) return;
        const touch = event.touches[0];
        const dx = touch.clientX - s.startX;
        const dy = touch.clientY - s.startY;
        s.dy = dy;

        const now = performance.now();
        const dt = now - s.lastT;
        if (dt > 0) {
          const inst = (touch.clientY - s.lastY) / dt;
          s.vy = s.vy * 0.4 + inst * 0.6;
          s.lastY = touch.clientY;
          s.lastT = now;
        }

        if (s.mode === null) {
          if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
          if (Math.abs(dx) > Math.abs(dy)) {
            s.mode = "native";
            return;
          }
          if (s.startFull) {
            s.mode = dy > 0 && s.scrollTop <= 0 ? "sheet" : "native";
          } else if (!sheetCanExpand()) {
            s.mode = dy > 0 ? "sheet" : "native";
            s.lockPeek = true;
          } else {
            s.mode = "sheet";
          }
          if (s.mode === "sheet") {
            panel.classList.add("is-sheet-dragging");
            state.sheetJustDragged = true;
          }
        }

        if (s.mode === "sheet") {
          event.preventDefault();
          applySheetDrag(s, dy);
        }
      },
      { passive: false },
    );

    const finish = (event) => {
      if (!s) return;
      if (s.mode === "sheet") {
        if (event.type === "touchcancel") setSheetState(s.startFull ? "full" : "peek");
        else releaseSheetDrag(s);
      }
      s = null;
    };
    panel.addEventListener("touchend", finish);
    panel.addEventListener("touchcancel", finish);
  }

  function resetListPanelDrag() {
    const panel = els.listPanel;
    if (!panel) return;
    panel.classList.remove("is-list-dragging");
    panel.style.transform = "";
    panel.style.opacity = "";
  }

  function animateListPanelExit() {
    const panel = els.listPanel;
    if (!panel) return;
    panel.classList.remove("is-list-dragging");
    panel.classList.add("is-list-exiting");
    panel.style.transform = "translateY(calc(100% + 24px))";
    panel.style.opacity = "0";
    window.setTimeout(() => {
      collapseListPanel();
      panel.classList.remove("is-list-exiting");
      panel.style.transform = "";
      panel.style.opacity = "";
    }, 300);
  }

  function setupMobileListPanelPullToCollapse() {
    const panel = els.listPanel;
    if (!panel) return;
    let s = null;

    panel.addEventListener(
      "touchstart",
      (event) => {
        if (!isMobileSheet()) return;
        if (event.touches.length !== 1) return;
        if (els.mapView?.classList.contains("is-list-collapsed")) return;
        if (event.target.closest?.("input, textarea, select, button, a")) return;
        const touch = event.touches[0];
        s = {
          startY: touch.clientY,
          dy: 0,
          dragging: false,
          lastY: touch.clientY,
          lastT: performance.now(),
          vy: 0,
        };
      },
      { passive: true },
    );

    panel.addEventListener(
      "touchmove",
      (event) => {
        if (!s || event.touches.length !== 1) return;
        if (panel.scrollTop > 0 && !s.dragging) {
          s = null;
          return;
        }
        const touch = event.touches[0];
        const dy = touch.clientY - s.startY;
        s.dy = dy;
        const now = performance.now();
        const dt = now - s.lastT;
        if (dt > 0) {
          const inst = (touch.clientY - s.lastY) / dt;
          s.vy = s.vy * 0.4 + inst * 0.6;
          s.lastY = touch.clientY;
          s.lastT = now;
        }
        if (dy <= 0 && !s.dragging) return;
        if (dy > 8 && !s.dragging) {
          s.dragging = true;
          panel.classList.add("is-list-dragging");
        }
        if (!s.dragging) return;
        event.preventDefault();
        const d = Math.max(0, dy * 0.86);
        const exit = Math.max(96, panel.clientHeight * 0.24);
        panel.style.transform = `translateY(${d}px)`;
        panel.style.opacity = String(Math.max(0.36, 1 - d / (exit * 1.8)));
      },
      { passive: false },
    );

    const finish = () => {
      if (!s) return;
      if (s.dragging) {
        const effectiveDy = (s.dy + s.vy * 180) * 0.86;
        const exit = Math.max(96, panel.clientHeight * 0.24);
        if (effectiveDy > exit) {
          animateListPanelExit();
        } else {
          resetListPanelDrag();
        }
      }
      s = null;
    };
    panel.addEventListener("touchend", finish);
    panel.addEventListener("touchcancel", finish);
  }

  return {
    isMobileSheet,
    isTouchDevice,
    sheetCanExpand,
    sheetMetrics,
    updateSheetMetrics,
    setSheetChromeProgress,
    setFocusSheetRaised,
    syncFocusSheetRaisedByImage,
    setSheetState,
    setupSheetGestures,
    setupMobileListPanelPullToCollapse,
    resetListPanelDrag,
  };
}
