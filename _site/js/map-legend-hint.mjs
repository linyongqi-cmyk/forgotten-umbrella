// 初次访问地图的标点色系轻提示 + 首次退出标点后「折叠成圆点 → 微弧飞入 Filter」编排器。
// 遵循：纯 GPU 属性（transform / opacity / clip-path）、全程 pointer-events: none、
// 支持中途随时安全中断、系统减少动态效果降级、每次刷新页面重置一次。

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

const FALLBACK_COLORS = {
  own: "#c45a47",
  "own-title": "#7a2e25",
  contrib: "#2caf9c",
  "contrib-story": "#018571",
  "contrib-blurred": "#b1c3e7",
  __group__: "#2b2b29",
};

const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const ORB_SIZE = 14;

// 从容节奏时间轴（ms）
const TIMING = {
  entryDelay: 360,
  exitWait: 420,      // 等待详情页退场、顶栏 Filter 按钮露面与镜头退镜稳定
  reappearFade: 260,  // 底条轻柔浮现
  reappearHold: 200,  // 短停让视线认准起点
  foldDuration: 480,  // 折叠收拢成圆点
  foldContentFade: 240,
  flightOverlap: 80,  // 折叠收尾 80ms 与起飞无缝衔接，不闪烁
  flightDuration: 880,
  catchLead: 100,     // 抵达前 100ms 触发按钮接住轻弹
  catchDuration: 420,
  manualFadeDuration: 550,
};

function pickPartColor(partColors, fallback) {
  return (
    partColors?.regionColors?.region1 ||
    partColors?.lineColors?.line2 ||
    partColors?.lineColors?.line1 ||
    fallback
  );
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function prefersReducedMotion() {
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
}

function buildArcFlightKeyframes(startX, startY, endX, endY, isMobile) {
  const dx = endX - startX;
  const dy = endY - startY;
  // 桌面端（底中 → 左上）：柔和向左弧线扫入；手机端（左侧边 → 左上）：略向右弧出呼吸感
  const ctrlX = isMobile ? startX + Math.max(dx * 0.72, 40) : startX + dx * 0.72;
  const ctrlY = isMobile ? startY + dy * 0.48 : startY + dy * 0.2;

  const steps = 24;
  const frames = [];
  for (let i = 0; i <= steps; i += 1) {
    const rawT = i / steps;
    const u = easeInOutCubic(rawT);
    const inv = 1 - u;
    const x = inv * inv * startX + 2 * inv * u * ctrlX + u * u * endX;
    const y = inv * inv * startY + 2 * inv * u * ctrlY + u * u * endY;

    let scale = 1;
    let opacity = 1;
    if (rawT < 0.35) {
      scale = 1 + 0.06 * Math.sin((rawT / 0.35) * (Math.PI / 2));
    } else if (rawT < 0.76) {
      scale = 1.06 - 0.1 * ((rawT - 0.35) / 0.41);
    } else {
      const tail = (rawT - 0.76) / 0.24;
      scale = 0.96 - 0.34 * tail;
      opacity = Math.max(0, 1 - Math.pow(tail, 1.35));
    }

    frames.push({
      offset: rawT,
      transform: `translate3d(${(x - ORB_SIZE / 2).toFixed(2)}px, ${(y - ORB_SIZE / 2).toFixed(2)}px, 0) scale(${scale.toFixed(3)})`,
      opacity: Number(opacity.toFixed(3)),
    });
  }
  return frames;
}

export function createMapLegendHintController({
  root,
  filterToggle,
  getLang,
  getMarkerSettings,
  isMapViewActive,
  isFocusMode,
  isEntered,
  isEditMode,
  isAboutModalOpen,
  isMobileViewport,
  escapeHtml,
}) {
  if (!root) {
    return {
      render() {},
      onEnterSite() {},
      onFocusOpen() {},
      onFocusExitToMap() {},
      onFilterOpen() {},
      onContextChange() {},
      cancel() {},
    };
  }

  const pillEl = root.querySelector(".map-legend-hint-pill");
  const contentEl = root.querySelector(".map-legend-hint-content");
  // 将飞行圆点挂在 body 下，确保 fixed 坐标严格以视口为原点，不受父级 transform 影响。
  const orbEl = document.createElement("span");
  orbEl.className = "map-legend-hint-orb";
  orbEl.setAttribute("aria-hidden", "true");
  orbEl.hidden = true;
  document.body.appendChild(orbEl);

  // 状态机：waiting | idle | animating | fading | done
  let phase = "waiting";
  let runToken = 0;
  const timers = new Set();
  const activeAnimations = new Set();
  let catchTimer = 0;
  let hoverBound = false;
  let cachedPillRect = null;

  function canHoverFade() {
    return Boolean(window.matchMedia?.("(hover: hover) and (pointer: fine)")?.matches);
  }

  function invalidatePillRect() {
    cachedPillRect = null;
  }

  function getPillRect() {
    if (!pillEl || root.hidden) return null;
    if (!cachedPillRect) {
      const rect = pillEl.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        cachedPillRect = rect;
      }
    }
    return cachedPillRect;
  }

  function clearPointerHover() {
    root.classList.remove("is-pointer-over");
  }

  function handlePointerMove(event) {
    if (phase !== "idle" || root.hidden || !root.classList.contains("is-visible")) {
      clearPointerHover();
      return;
    }
    const rect = getPillRect();
    if (!rect) return;
    const inside =
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom;
    root.classList.toggle("is-pointer-over", inside);
  }

  function bindHoverTracking() {
    if (hoverBound || !canHoverFade()) return;
    hoverBound = true;
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("blur", clearPointerHover);
    window.addEventListener("resize", invalidatePillRect, { passive: true });
    document.documentElement.addEventListener("pointerleave", clearPointerHover);
  }

  function unbindHoverTracking() {
    clearPointerHover();
    invalidatePillRect();
    if (!hoverBound) return;
    hoverBound = false;
    window.removeEventListener("pointermove", handlePointerMove);
    window.removeEventListener("blur", clearPointerHover);
    window.removeEventListener("resize", invalidatePillRect);
    document.documentElement.removeEventListener("pointerleave", clearPointerHover);
  }

  function schedule(fn, delay) {
    const id = window.setTimeout(() => {
      timers.delete(id);
      fn();
    }, delay);
    timers.add(id);
    return id;
  }

  function clearTimers() {
    timers.forEach((id) => window.clearTimeout(id));
    timers.clear();
    if (catchTimer) {
      window.clearTimeout(catchTimer);
      catchTimer = 0;
    }
  }

  function trackAnim(anim) {
    if (!anim) return null;
    activeAnimations.add(anim);
    const cleanup = () => activeAnimations.delete(anim);
    anim.finished.then(cleanup, cleanup);
    return anim;
  }

  function cancelActiveAnimations() {
    activeAnimations.forEach((anim) => {
      try {
        anim.cancel();
      } catch {
        /* ignore */
      }
    });
    activeAnimations.clear();
  }

  function clearVisualStyles() {
    if (pillEl) {
      pillEl.style.clipPath = "";
      pillEl.style.opacity = "";
      pillEl.style.transform = "";
    }
    if (contentEl) {
      contentEl.style.opacity = "";
      contentEl.style.transform = "";
      contentEl.style.transformOrigin = "";
    }
    orbEl.hidden = true;
    orbEl.style.opacity = "";
    orbEl.style.transform = "";
    filterToggle?.classList.remove("is-legend-caught");
  }

  function finishAndHide() {
    runToken += 1;
    clearTimers();
    cancelActiveAnimations();
    unbindHoverTracking();
    clearVisualStyles();
    phase = "done";
    root.classList.remove("is-visible", "is-suppressed", "is-fading-out", "is-animating", "is-pointer-over");
    root.hidden = true;
  }

  function shouldShowIdleBar() {
    return (
      phase === "idle" &&
      Boolean(isEntered()) &&
      Boolean(isMapViewActive()) &&
      !isFocusMode() &&
      !isEditMode() &&
      !isAboutModalOpen()
    );
  }

  function syncIdleVisibility() {
    if (phase !== "idle") return;
    if (shouldShowIdleBar()) {
      root.hidden = false;
      root.classList.remove("is-suppressed", "is-fading-out", "is-animating");
      // 触发一次布局读取，让从 hidden 出现时也有柔和渐入
      void root.offsetWidth;
      root.classList.add("is-visible");
      bindHoverTracking();
      invalidatePillRect();
      // 等入场位移过渡落位后再刷新一次缓存边界，避免命中区偏 6px
      schedule(invalidatePillRect, 340);
    } else if (!root.hidden) {
      clearPointerHover();
      invalidatePillRect();
      root.classList.remove("is-visible");
      root.classList.add("is-suppressed");
    }
  }

  function colorForCategory(cat) {
    const settings = getMarkerSettings?.();
    if (cat === "__group__") {
      return pickPartColor(settings?.markerGroupStyle, FALLBACK_COLORS.__group__);
    }
    return pickPartColor(settings?.categories?.[cat], FALLBACK_COLORS[cat] || "#888888");
  }

  function render() {
    if (!contentEl) return;
    const lang = getLang?.() === "en" ? "en" : "ja";
    contentEl.innerHTML = LEGEND_GROUPS.map((group) => {
      const dots = group.cats
        .map((cat) => `<i class="map-legend-hint-dot" style="background:${escapeHtml(colorForCategory(cat))}"></i>`)
        .join("");
      const text = group.label[lang] || group.label.ja;
      return `<span class="map-legend-hint-group">
        <span class="map-legend-hint-dots" aria-hidden="true">${dots}</span>
        <span class="map-legend-hint-label">${escapeHtml(text)}</span>
      </span>`;
    }).join("");
    invalidatePillRect();
  }

  function triggerFilterCatch() {
    if (!filterToggle) return;
    filterToggle.classList.remove("is-legend-caught");
    void filterToggle.offsetWidth;
    filterToggle.classList.add("is-legend-caught");
    catchTimer = window.setTimeout(() => {
      filterToggle.classList.remove("is-legend-caught");
      catchTimer = 0;
    }, TIMING.catchDuration + 40);
  }

  function playReducedMotionTuck(token) {
    root.hidden = false;
    root.classList.remove("is-suppressed", "is-fading-out", "is-animating");
    void root.offsetWidth;
    root.classList.add("is-visible");

    schedule(() => {
      if (token !== runToken) return;
      root.classList.remove("is-visible");
      root.classList.add("is-fading-out");
      triggerFilterCatch();
      schedule(() => {
        if (token !== runToken) return;
        finishAndHide();
      }, TIMING.manualFadeDuration + 40);
    }, 360);
  }

  function playFoldAndFlyToFilter() {
    if (phase !== "idle") return;
    if (!isEntered() || !isMapViewActive() || isEditMode() || isAboutModalOpen()) return;

    phase = "animating";
    const token = ++runToken;
    clearTimers();
    cancelActiveAnimations();
    unbindHoverTracking();
    clearVisualStyles();

    // Beat 0：等待详情页收起、顶栏 Filter 按钮淡入并站稳
    schedule(() => {
      if (token !== runToken) return;
      if (!isMapViewActive() || isFocusMode() || isEditMode() || isAboutModalOpen()) {
        finishAndHide();
        return;
      }

      if (prefersReducedMotion()) {
        playReducedMotionTuck(token);
        return;
      }

      // Beat 1：底部色点条柔和浮现并短停，让眼睛抓到起点
      root.hidden = false;
      root.classList.remove("is-suppressed", "is-fading-out", "is-visible");
      root.classList.add("is-animating");
      const isMobile = Boolean(isMobileViewport?.());
      const baseTransform = isMobile ? "translate3d(0, 0, 0)" : "translate3d(-50%, 50%, 0)";
      const startTransform = isMobile
        ? "translate3d(-6px, 0, 0) scale(0.96)"
        : "translate3d(-50%, calc(50% + 6px), 0) scale(0.96)";

      const enterAnim = trackAnim(
        root.animate(
          [
            { opacity: 0, transform: startTransform },
            { opacity: 1, transform: `${baseTransform} scale(1)` },
          ],
          { duration: TIMING.reappearFade, easing: EASE_OUT, fill: "forwards" },
        ),
      );

      schedule(() => {
        if (token !== runToken) return;
        if (!pillEl || !contentEl || !filterToggle) {
          finishAndHide();
          return;
        }

        const pillRect = pillEl.getBoundingClientRect();
        const targetRect = filterToggle.getBoundingClientRect();
        if (pillRect.width < 10 || targetRect.width < 4 || targetRect.height < 4) {
          // 目标按钮当前不可见时优雅淡出，绝不飞向 (0, 0)
          finishAndHide();
          return;
        }

        // clip-path 运行在元素未旋转的本地坐标系中，使用 offsetWidth/offsetHeight 兼容手机端 rotate(90deg)
        const localW = pillEl.offsetWidth || pillRect.width;
        const localH = pillEl.offsetHeight || pillRect.height;
        const endPad = Math.max(0, (localH - ORB_SIZE) / 2);
        const longInset = Math.max(0, localW - ORB_SIZE - endPad);
        const startRadius = "999px";

        // 桌面端：从右侧向左收缩，在胶囊最左端聚成圆点
        // 手机端（顺时针 +90°）：本地 left=屏幕顶部、right=屏幕底部，从顶部向下收缩到最下端聚成圆点
        const insetLeft = isMobile ? longInset : endPad;
        const insetRight = isMobile ? endPad : longInset;
        const startX = isMobile
          ? pillRect.left + pillRect.width / 2
          : pillRect.left + endPad + ORB_SIZE / 2;
        const startY = isMobile
          ? pillRect.bottom - endPad - ORB_SIZE / 2
          : pillRect.top + pillRect.height / 2;
        const collapsedClip = `inset(${endPad.toFixed(2)}px ${insetRight.toFixed(2)}px ${endPad.toFixed(2)}px ${insetLeft.toFixed(2)}px round 999px)`;
        const contentDriftX = isMobile ? 6 : -6;
        contentEl.style.transformOrigin = isMobile ? "right center" : "left center";

        // Beat 2：文字与彩点柔和淡出并轻微顺着收缩方向收拢，外框单向折拢成 14px 圆点
        trackAnim(
          contentEl.animate(
            [
              { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" },
              { opacity: 0, transform: `translate3d(${contentDriftX}px, 0, 0) scale(0.94)` },
            ],
            { duration: TIMING.foldContentFade, easing: EASE_OUT, fill: "forwards" },
          ),
        );

        trackAnim(
          pillEl.animate(
            [
              { clipPath: `inset(0px 0px 0px 0px round ${startRadius})`, opacity: 1 },
              { clipPath: collapsedClip, opacity: 0.92, offset: 0.78 },
              { clipPath: collapsedClip, opacity: 0 },
            ],
            { duration: TIMING.foldDuration, easing: EASE_OUT, fill: "forwards" },
          ),
        );

        // 圆点在折叠最后阶段接棒亮起（300→400ms 完成至 opacity:1），保持完整圆润玻璃边缘
        orbEl.hidden = false;
        const orbInitTransform = `translate3d(${(startX - ORB_SIZE / 2).toFixed(2)}px, ${(startY - ORB_SIZE / 2).toFixed(2)}px, 0)`;
        const orbFadeAnim = trackAnim(
          orbEl.animate(
            [
              { opacity: 0, transform: `${orbInitTransform} scale(0.9)` },
              { opacity: 1, transform: `${orbInitTransform} scale(1)` },
            ],
            {
              delay: TIMING.foldDuration - TIMING.flightOverlap - 100,
              duration: 100,
              easing: EASE_OUT,
              fill: "forwards",
            },
          ),
        );

        // Beat 3：400ms 时圆点已完全显形，顺势起飞沿微弧飞向 Filter 按钮正中
        schedule(() => {
          if (token !== runToken) return;
          const liveTargetRect = filterToggle.getBoundingClientRect();
          if (liveTargetRect.width < 4 || liveTargetRect.height < 4) {
            finishAndHide();
            return;
          }
          const endX = liveTargetRect.left + liveTargetRect.width / 2;
          const endY = liveTargetRect.top + liveTargetRect.height / 2;

          // 等底条外框淡出完（剩余 80ms）再隐藏 root，避免交接瞬间闪断
          schedule(() => {
            if (token !== runToken) return;
            if (enterAnim) {
              try {
                enterAnim.cancel();
              } catch {
                /* ignore */
              }
            }
            root.hidden = true;
          }, TIMING.flightOverlap + 20);

          if (orbFadeAnim) {
            try {
              orbFadeAnim.cancel();
            } catch {
              /* ignore */
            }
          }

          const flightFrames = buildArcFlightKeyframes(startX, startY, endX, endY, isMobile);
          const flightAnim = trackAnim(
            orbEl.animate(flightFrames, {
              duration: TIMING.flightDuration,
              easing: "linear",
              fill: "forwards",
            }),
          );

          // Beat 4：圆点抵达前 100ms 触发 Filter 按钮接住轻弹
          schedule(() => {
            if (token !== runToken) return;
            triggerFilterCatch();
          }, Math.max(0, TIMING.flightDuration - TIMING.catchLead));

          flightAnim?.finished.then(
            () => {
              if (token !== runToken) return;
              orbEl.hidden = true;
              // 等按钮轻弹结束后彻底收尾
              schedule(() => {
                if (token !== runToken) return;
                finishAndHide();
              }, TIMING.catchDuration);
            },
            () => {
              /* cancelled cleanly */
            },
          );
        }, TIMING.foldDuration - TIMING.flightOverlap);
      }, TIMING.reappearFade + TIMING.reappearHold);
    }, TIMING.exitWait);
  }

  function onEnterSite() {
    if (phase !== "waiting") return;
    phase = "idle";
    render();
    schedule(() => {
      syncIdleVisibility();
    }, TIMING.entryDelay);
  }

  function onFocusOpen() {
    if (phase === "animating") {
      // 飞到一半用户又点开了另一把伞：立即干净中止并结束引导
      finishAndHide();
      return;
    }
    if (phase === "idle") {
      syncIdleVisibility();
    }
  }

  function onFocusExitToMap() {
    if (phase !== "idle") return;
    playFoldAndFlyToFilter();
  }

  function onFilterOpen() {
    if (phase === "done") return;
    if (phase === "waiting") {
      phase = "done";
      return;
    }
    if (phase === "animating") {
      finishAndHide();
      return;
    }
    if (phase === "idle") {
      phase = "fading";
      const token = ++runToken;
      clearTimers();
      unbindHoverTracking();
      if (root.hidden) {
        finishAndHide();
        return;
      }
      root.classList.remove("is-visible");
      root.classList.add("is-fading-out");
      schedule(() => {
        if (token !== runToken) return;
        finishAndHide();
      }, TIMING.manualFadeDuration + 40);
    }
  }

  function onContextChange() {
    if (phase === "animating") {
      if (!isMapViewActive() || isEditMode() || isAboutModalOpen()) {
        finishAndHide();
      }
      return;
    }
    if (phase === "idle") {
      syncIdleVisibility();
    }
  }

  function cancel() {
    if (phase === "animating" || phase === "fading") {
      finishAndHide();
    }
  }

  return {
    render,
    onEnterSite,
    onFocusOpen,
    onFocusExitToMap,
    onFilterOpen,
    onContextChange,
    cancel,
  };
}
