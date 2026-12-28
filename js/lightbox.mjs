import { isVideoFile, cropAspectRatioNumber } from "./focus-content.mjs";
import { singleWeatherIconFor } from "./weather.mjs";
import { escapeHtml } from "./record-format.mjs";

// Enlarged image/video lightbox: FLIP open/switch, pan & wheel/pinch zoom,
// blank-area swipe, side thumbnail rail, and scroll restoration on exit.

function expandedPinchDistance(touches) {
  const a = touches[0];
  const b = touches[1];
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

export function createLightboxController({
  state,
  els,
  isMobileViewport,
  pauseFocusVideos,
  applyFocusCrop,
  syncFocusCoverFrameSize,
  formatMediaCaptionTime,
  recenterFocusedMarker,
}) {
  let clearReturnCleanup = null;
  let clearFlipCleanup = null;

  function queryMediaElement(file) {
    if (!file || !els.focusCaption) return null;
    const escaped = typeof CSS !== "undefined" && typeof CSS.escape === "function"
      ? CSS.escape(file)
      : String(file).replace(/["\\]/g, "\\$&");
    return els.focusCaption.querySelector(`img[data-media-file="${escaped}"], video[data-media-file="${escaped}"]`);
  }

  // Entry point from clicking the cover image — expand at the cover's position.
  function openExpandedImage() {
    const list = state.focusMediaList || [];
    const coverIndex = Math.max(0, list.findIndex((m) => m.role === "primary"));
    expandImageAt(coverIndex);
  }

  // Enlarge the n-th expandable image; bring the marker back to the clear circle
  // and re-blur the surroundings (#14); show the side thumbnail rail (#13).
  function expandImageAt(index) {
    const list = state.focusMediaList || [];
    if (!els.focusPanel || !els.focusImage || !list.length) {
      return;
    }
    // #10: enlarging an image should stop any inline video that was playing.
    pauseFocusVideos();
    // 若上一次退出的淡出或回显清理还没结束，立刻取消，避免新放大被半路截断或带着半透明。
    if (state.collapseTimer) {
      window.clearTimeout(state.collapseTimer);
      state.collapseTimer = null;
    }
    clearReturnCleanup?.();
    clearReturnCleanup = null;
    els.focusPanel.style.transition = "";
    els.focusPanel.style.opacity = "";
    els.focusPanel.classList.remove("is-collapsing");
    const nextIndex = Math.min(Math.max(index, 0), list.length - 1);
    const nextMedia = list[nextIndex];
    // 放大前先记录原图在屏幕上的位置，用于 FLIP 从原位平滑飞入居中大图。
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let originEl = null;
    if (!reducedMotion && nextMedia) {
      if (nextMedia.role === "primary" || nextIndex === 0) {
        originEl = els.focusPanel.querySelector(".focus-image-frame");
      } else if (nextMedia.file) {
        originEl = queryMediaElement(nextMedia.file) || els.focusPanel.querySelector(".focus-image-frame");
      }
    }
    const originRect = originEl?.getBoundingClientRect();
    state.expandOriginRect = originRect && originRect.width > 0 && originRect.height > 0 ? originRect : null;
    state.lastExpandOriginRect = state.expandOriginRect;
    state.expandOriginIndex = nextIndex;
    state.expandOriginScrollTop = document.querySelector("#focus-scroll")?.scrollTop || 0;
    state.expandedIndex = nextIndex;
    state.imageExpanded = true;
    els.focusPanel.classList.add("is-expanded");
    els.mapView.classList.add("is-image-expanded");
    // Also on <body> so the top nav (which lives outside .workspace) can be
    // hidden/disabled while enlarged (#4).
    document.body.classList.add("is-image-expanded");
    preloadExpandableImages();
    loadExpandedImage();
    renderFocusThumbs();
    recenterFocusedMarker();
  }

  // Preload every enlargeable photo so switching between them is instant (#2b).
  function preloadExpandableImages() {
    (state.focusMediaList || []).forEach((m) => {
      if (m.src && !isVideoFile(m.file)) {
        const img = new Image();
        img.src = m.src;
      }
    });
  }

  // Jump to a given index: swap the photo, move the active marker on the rail and
  // refresh the corner caption — without rebuilding the whole thumbnail rail (#2b).
  function showExpandedImageAt(index) {
    const list = state.focusMediaList || [];
    if (!list.length) {
      return;
    }
    state.expandedIndex = ((index % list.length) + list.length) % list.length;
    // Tell setExpandedImageFrame to smoothly morph the box to the new photo's size
    // (FLIP) — this is a switch, not the initial expand or a window resize (#1).
    state.flipResize = true;
    loadExpandedImage();
    setActiveThumb(state.expandedIndex);
  }

  // Step to the previous/next photo (used by the blank-area swipe), wrapping round.
  function switchExpandedImage(delta) {
    showExpandedImageAt(state.expandedIndex + delta);
  }

  // Swap the enlarged media to the current expandedIndex (used on open + switch).
  // 用户 #9: the enlarged media can be a VIDEO (shown in a <video controls>, sized by
  // its own dimensions, no pan/zoom) as well as a photo.
  function loadExpandedImage() {
    const media = (state.focusMediaList || [])[state.expandedIndex];
    if (!media) {
      return;
    }
    state.imageZoom = 1;
    state.imagePanX = 0;
    state.imagePanY = 0;
    const isVideo = isVideoFile(media.file);
    els.focusPanel?.classList.toggle("is-video-expanded", isVideo);
    if (isVideo && els.focusExpandedVideo) {
      applyFocusCrop(null); // videos aren't cropped — reset the frame/img crop styles.
      if (els.focusImage) {
        els.focusImage.hidden = true;
      }
      els.focusExpandedVideo.hidden = false;
      els.focusExpandedVideo.controls = true; // ensure it's playable (用户 bug fix).
      if (els.focusExpandedVideo.getAttribute("src") !== media.src) {
        els.focusExpandedVideo.src = media.src;
      }
      updateExpandedCaption(media);
      // 用户 #3: don't reveal the box until we know the video's size, otherwise it
      // flashes at the wrong (stale) size/position for ~0.5s before metadata loads.
      if (els.focusExpandedVideo.videoWidth > 0) {
        els.focusPanel?.classList.remove("is-media-sizing");
        setExpandedImageFrame();
      } else {
        els.focusPanel?.classList.add("is-media-sizing");
      }
      return;
    }
    els.focusPanel?.classList.remove("is-media-sizing");
    if (els.focusExpandedVideo) {
      els.focusExpandedVideo.pause?.();
      els.focusExpandedVideo.hidden = true;
      els.focusExpandedVideo.removeAttribute("src");
    }
    if (!els.focusImage) {
      return;
    }
    els.focusImage.hidden = false;
    // 直接使用长边 2400px 网页高清版（详情页多半已缓存，秒开无闪烁）。
    els.focusImage.src = media.src;
    // 用户 #8: enlarge the CROPPED region, not the full original (the box is sized to
    // the crop's aspect in setExpandedImageFrame; pan/zoom multiplies on --crop-scale).
    applyFocusCrop(media.crop);
    updateExpandedCaption(media);
    // If the image is already cached the "load" listener won't fire, so size now.
    if (els.focusImage.complete && els.focusImage.naturalWidth > 0) {
      setExpandedImageFrame();
      updateExpandedImageTransform();
    }
  }

  // Corner caption on the enlarged photo: "title, id, time" — same content/style
  // as a detail-page photo caption; shown for every photo incl. the cover (#3).
  // 用户 #2: a CONTRIBUTED umbrella hides the filename (id) here too (same rule as the
  // article photos), and the stray "00:00" is stripped.
  function updateExpandedCaption(media) {
    if (!els.focusExpandedCaption) {
      return;
    }
    const item = state.umbrellas.find((entry) => entry.id === state.selectedId);
    const idPart = item?.submissionType === "contributed" ? null : media.id;
    const text = [media.title, idPart, formatMediaCaptionTime(media)].filter(Boolean).join(", ");
    // 用户 2.4：勾了「显示天气」的补充/细节图，在【标题/文件名/时间】信息左边放一个「拍摄当时」的天气图例。
    const icon = media.showWeather ? singleWeatherIconFor(media) : "";
    els.focusExpandedCaption.innerHTML = `${icon ? `<span class="fw-single">${icon}</span>` : ""}${text ? `<span class="fw-cap-text">${escapeHtml(text)}</span>` : ""}`;
    els.focusExpandedCaption.hidden = !text && !icon;
  }

  // Vertical thumbnail rail on the right; one per expandable image, active marked.
  function renderFocusThumbs() {
    if (!els.focusThumbs) {
      return;
    }
    const list = state.focusMediaList || [];
    if (!state.imageExpanded || list.length <= 1) {
      els.focusThumbs.hidden = true;
      els.focusThumbs.replaceChildren();
      return;
    }
    els.focusThumbs.hidden = false;
    els.focusThumbs.innerHTML = list
      .map((m, i) => {
        // 用户 #2: a video thumb ALWAYS uses a muted <video> (an <img> can't show an
        // mp4 — a stale/invalid thumb made it render a broken image). "#t=0.1" seeks a
        // first frame so the poster isn't black. A small play badge sits on top.
        const inner = isVideoFile(m.file)
          ? `<video src="${escapeHtml(m.src)}#t=0.1" muted preload="metadata" playsinline disablepictureinpicture></video><span class="focus-thumb-play" aria-hidden="true"></span>`
          : `<img src="${escapeHtml(m.thumb || m.src)}" alt="" loading="lazy" decoding="async" />`;
        return `<button type="button" class="focus-thumb ${i === state.expandedIndex ? "is-active" : ""}" data-thumb-index="${i}" aria-label="media ${i + 1}">${inner}</button>`;
      })
      .join("");
    positionFocusThumbs();
  }

  // Park the thumbnail rail just to the right of the (centered) enlarged image,
  // reading the frame's real right edge so it survives any max-width clamping (#2a).
  function positionFocusThumbs() {
    if (!els.focusThumbs || els.focusThumbs.hidden) {
      return;
    }
    if (isMobileViewport()) {
      // On narrow screens the CSS pins it to the screen edge — don't override.
      els.focusThumbs.style.left = "";
      return;
    }
    // The enlarged image is centered in the viewport, so its final right edge is
    // halfway across plus half the target frame width. We use the *target* width
    // (not the live rect) because the frame animates its width over 260ms when you
    // switch between differently-sized photos — reading the mid-animation rect was
    // what left the rail offset from the image (#1). The rail has a matching CSS
    // `left` transition so it glides to the same spot.
    let right;
    if (state.imageFrameWidth > 0) {
      right = window.innerWidth / 2 + state.imageFrameWidth / 2;
    } else {
      const frame = els.focusPanel?.querySelector(".focus-image-frame");
      if (!frame) {
        return;
      }
      right = frame.getBoundingClientRect().right;
    }
    els.focusThumbs.style.left = `${Math.round(right + 14)}px`;
  }

  function handleLightboxResize() {
    if (!state.imageExpanded || !els.focusPanel?.classList.contains("is-expanded")) {
      return;
    }
    setExpandedImageFrame();
    updateExpandedImageTransform();
    positionFocusThumbs();
  }

  // Move the "active" highlight on the rail without rebuilding it (#2b).
  function setActiveThumb(index) {
    els.focusThumbs?.querySelectorAll(".focus-thumb").forEach((btn) => {
      btn.classList.toggle("is-active", Number(btn.dataset.thumbIndex) === index);
    });
  }

  // Blank-area swipe to switch photos (#2c). A short/near-still gesture is left to
  // the click handler (which closes); a clear horizontal drag switches instead.
  function startBlurSwipe(event) {
    if (!state.imageExpanded) {
      return;
    }
    state.blurSwipeStart = { x: event.clientX, y: event.clientY };
  }

  function endBlurSwipe(event) {
    const start = state.blurSwipeStart;
    state.blurSwipeStart = null;
    if (!start || !state.imageExpanded) {
      return;
    }
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
      state.blurSwiped = true; // suppress the close-on-click that follows
      switchExpandedImage(dx < 0 ? 1 : -1);
    }
  }

  // 用户 🅑：退出放大先淡出再收起。
  // - animate=true（点遮罩/按 Esc 关闭）：先加 .is-collapsing 让大图原地 opacity→0，~200ms 后
  //   再真正收回（finalizeCloseExpanded）。这样能看到淡出，而不是瞬间跳回详情页。
  // - animate=false（切换标点、离开详情页等程序性拆除）：立即收起，不留 200ms 延迟。
  function closeExpandedImage(animate = false) {
    const panel = els.focusPanel;
    const hadCollapseTimer = Boolean(state.collapseTimer);
    const wasExpanded = state.imageExpanded || hadCollapseTimer;
    const viewedMedia = (state.focusMediaList || [])[state.expandedIndex];
    if (animate && state.imageExpanded && panel?.classList.contains("is-expanded")) {
      if (state.collapseTimer) return; // 已在淡出中，忽略重复触发
      state.imageExpanded = false; // 立刻挡住滑动/再次点击的处理
      state.expandOriginRect = null;
      // 先让居中大图在 160ms 内原地轻缩淡出并清出顶部区域，再由 finalizeCloseExpanded
      // 同步恢复顶栏胶囊与详情面板，避免顶栏在大图还在正中时提前穿帮叠在一起。
      panel.style.transition = "";
      panel.style.transform = "";
      panel.classList.add("is-collapsing");
      state.collapseTimer = window.setTimeout(() => {
        state.collapseTimer = null;
        finalizeCloseExpanded(true, viewedMedia, true);
      }, 160);
      return;
    }
    if (state.collapseTimer) {
      window.clearTimeout(state.collapseTimer);
      state.collapseTimer = null;
    }
    finalizeCloseExpanded(wasExpanded, viewedMedia);
  }

  function finalizeCloseExpanded(wasExpanded, viewedMedia, withReturnFade = false) {
    state.imageExpanded = false;
    state.imageZoom = 1;
    state.imagePanX = 0;
    state.imagePanY = 0;
    state.imageFrameWidth = 0;
    state.imageFrameHeight = 0;
    state.imageDragStart = null;
    state.flipResize = false;
    els.focusImage?.classList.remove("is-gesturing");
    els.focusPanel?.classList.remove("is-expanded");
    els.focusPanel?.classList.remove("is-collapsing");
    els.focusPanel?.classList.remove("is-video-expanded");
    els.focusPanel?.classList.remove("is-media-sizing");
    els.mapView?.classList.remove("is-image-expanded");
    document.body.classList.remove("is-image-expanded");
    // #9: leaving the lightbox stops + hides the enlarged video, restores the image.
    if (els.focusExpandedVideo) {
      els.focusExpandedVideo.pause?.();
      els.focusExpandedVideo.hidden = true;
      els.focusExpandedVideo.removeAttribute("src");
    }
    if (els.focusImage) {
      els.focusImage.hidden = false;
    }
    // Drop any in-flight FLIP transform/transition without triggering .focus-image-panel's
    // 380ms transform transition. Keep opacity at 0 until scroll position & cover are restored.
    if (els.focusPanel) {
      els.focusPanel.style.transition = "none";
      els.focusPanel.style.transform = "";
      if (withReturnFade) {
        els.focusPanel.style.opacity = "0";
      }
      els.focusPanel.getBoundingClientRect();
    }
    els.focusImage?.style.setProperty("--image-zoom", "1");
    els.focusImage?.style.setProperty("--image-pan-x", "0px");
    els.focusImage?.style.setProperty("--image-pan-y", "0px");
    els.focusPanel?.style.removeProperty("--expanded-frame-width");
    els.focusPanel?.style.removeProperty("--expanded-frame-height");
    els.focusImage?.style.setProperty("--image-origin-x", "50%");
    els.focusImage?.style.setProperty("--image-origin-y", "50%");
    state.blurSwipeStart = null;
    if (els.focusThumbs) {
      els.focusThumbs.hidden = true;
      els.focusThumbs.replaceChildren();
    }
    if (els.focusExpandedCaption) {
      els.focusExpandedCaption.hidden = true;
      els.focusExpandedCaption.textContent = "";
    }
    // Put the detail page's main image back to the cover (the lightbox swapped it).
    const item = state.umbrellas.find((entry) => entry.id === state.selectedId);
    const cover = (item?.media || []).find((m) => m.role === "primary") || item?.media?.[0];
    if (cover && els.focusImage && !els.focusImage.src.endsWith(cover.src)) {
      els.focusImage.src = cover.src || item.image;
    }
    // 用户 #8: restore the cover's crop (the lightbox may have shown a differently-
    // cropped supplement/detail photo or a video).
    applyFocusCrop(cover?.crop);
    // 窗口在灯箱打开期间被缩放过时，需重新计算桌面详情面板宽度，防止退回后丢宽。
    syncFocusCoverFrameSize?.();
    // ...then scroll the detail page to the photo you were just viewing, so you land
    // where you left off rather than being yanked back to the top (#2).
    // 若在大图里切换了别的照片，退出后滚到那张图；未切换则保留放大前的滚动位置，不重置回顶部。
    if (wasExpanded && viewedMedia) {
      if (state.expandedIndex !== state.expandOriginIndex) {
        scrollDetailToMedia(viewedMedia);
      } else {
        const scroll = document.querySelector("#focus-scroll");
        if (scroll && Number.isFinite(state.expandOriginScrollTop)) {
          scroll.scrollTop = state.expandOriginScrollTop;
        }
      }
    }
    // 等滚动位置与封面图全部恢复完毕后，再单次淡入显示详情面板，避免先闪一帧顶部再跳位置。
    if (els.focusPanel) {
      clearReturnCleanup?.();
      clearReturnCleanup = null;
      if (withReturnFade) {
        els.focusPanel.getBoundingClientRect();
        els.focusPanel.style.transition = "opacity 160ms cubic-bezier(0.23, 1, 0.32, 1)";
        els.focusPanel.style.opacity = "";
        let done = false;
        let fallbackTimer = 0;
        const finish = () => {
          if (done) return;
          done = true;
          window.clearTimeout(fallbackTimer);
          els.focusPanel?.removeEventListener("transitionend", onEnd);
          if (els.focusPanel) els.focusPanel.style.transition = "";
          if (clearReturnCleanup === finish) clearReturnCleanup = null;
        };
        const onEnd = (event) => {
          if (event && (event.target !== els.focusPanel || event.propertyName !== "opacity")) return;
          finish();
        };
        clearReturnCleanup = finish;
        els.focusPanel.addEventListener("transitionend", onEnd);
        fallbackTimer = window.setTimeout(finish, 260);
      } else {
        els.focusPanel.style.transition = "";
        els.focusPanel.style.opacity = "";
      }
    }
  }

  // Scroll the detail article to a given photo. The cover sits at the very top;
  // every other photo is a <figure> in the article keyed by its file name. We
  // compute the target offset and scroll the panel explicitly (scrollIntoView's
  // ancestor-walk proved unreliable right after the lightbox collapses).
  function scrollDetailToMedia(media) {
    const scroll = document.querySelector("#focus-scroll");
    if (!media || !scroll) {
      return;
    }
    if (media.role === "primary") {
      scroll.scrollTo({ top: 0 });
      return;
    }
    const fig = queryMediaElement(media.file)?.closest(".focus-photo");
    if (!fig) {
      return;
    }
    const figRect = fig.getBoundingClientRect();
    const scRect = scroll.getBoundingClientRect();
    // Centre the figure in the visible part of the panel. Instant (not smooth) so
    // it isn't cancelled by the cover image re-loading and reflowing the article.
    const delta = figRect.top - scRect.top - (scroll.clientHeight - figRect.height) / 2;
    scroll.scrollTo({ top: Math.max(0, scroll.scrollTop + delta) });
  }

  function handleExpandedImageWheel(event) {
    if (!state.imageExpanded || !els.focusImage) {
      return;
    }
    // #9: no pan/zoom for an enlarged video (it fits the box + uses its own controls).
    if (els.focusExpandedVideo && !els.focusExpandedVideo.hidden) {
      return;
    }

    event.preventDefault();
    const delta = event.deltaY < 0 ? 0.14 : -0.14;
    state.imageZoom = Math.min(4, Math.max(1, state.imageZoom + delta));
    clampExpandedImagePan();
    updateExpandedImageTransform();
  }

  function setExpandedImageFrame() {
    if (!els.focusPanel || !els.focusImage) {
      return;
    }

    // 用户 #9: size the box from whichever media is enlarged (video → its own dims).
    const isVideo = els.focusExpandedVideo && !els.focusExpandedVideo.hidden;
    const naturalWidth = isVideo
      ? els.focusExpandedVideo.videoWidth || 16
      : els.focusImage.naturalWidth || els.focusImage.width || 1;
    const naturalHeight = isVideo
      ? els.focusExpandedVideo.videoHeight || 9
      : els.focusImage.naturalHeight || els.focusImage.height || 1;
    // 用户 #8: a fixed-aspect crop makes the enlarged box the CROPPED shape (object-fit
    // cover then shows the cropped region); "free"/no crop keeps the file's own shape.
    const cropAr = isVideo
      ? null
      : cropAspectRatioNumber((state.focusMediaList || [])[state.expandedIndex]?.crop);
    const ratio = cropAr || naturalWidth / naturalHeight;
    const maxWidth = window.innerWidth * (isMobileViewport() ? 0.86 : 0.8);
    const maxHeight = window.innerHeight * (isMobileViewport() ? 0.86 : 0.9);
    let width = maxHeight * ratio;
    let height = maxHeight;

    if (width > maxWidth) {
      width = maxWidth;
      height = width / ratio;
    }

    // FLIP: remember the current (old) box, apply the new size, then animate the
    // box back from old→new using transform — composited, so no reflow jank.
    const originRect = state.expandOriginRect;
    state.expandOriginRect = null;
    const animate = state.flipResize;
    state.flipResize = false;
    const first = originRect || (animate ? els.focusPanel.getBoundingClientRect() : null);

    state.imageFrameWidth = Math.round(width);
    state.imageFrameHeight = Math.round(height);
    els.focusPanel.style.setProperty("--expanded-frame-width", `${state.imageFrameWidth}px`);
    els.focusPanel.style.setProperty("--expanded-frame-height", `${state.imageFrameHeight}px`);
    positionFocusThumbs();
    els.focusImage.style.setProperty("--image-origin-x", "50%");
    els.focusImage.style.setProperty("--image-origin-y", "50%");

    if (originRect) {
      flipExpandedPanel(originRect, { duration: 280, withTranslate: true });
    } else if (animate && first) {
      flipExpandedPanel(first);
    }
  }

  // The "play" half of the FLIP: invert to the old size (and optionally position), then transition to identity.
  function flipExpandedPanel(first, { duration = 240, withTranslate = false } = {}) {
    const panel = els.focusPanel;
    const last = panel.getBoundingClientRect();
    if (!last.width || !last.height) {
      return;
    }
    const sx = first.width / last.width;
    const sy = first.height / last.height;
    const dx = withTranslate ? (first.left + first.width / 2) - (last.left + last.width / 2) : 0;
    const dy = withTranslate ? (first.top + first.height / 2) - (last.top + last.height / 2) : 0;
    if (!withTranslate && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) {
      return; // same size — nothing to morph
    }
    clearFlipCleanup?.();
    clearFlipCleanup = null;
    panel.style.transition = "none";
    panel.style.transform = withTranslate
      ? `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`
      : `scale(${sx}, ${sy})`;
    panel.getBoundingClientRect(); // commit the inverted state
    panel.style.transition = `transform ${duration}ms cubic-bezier(0.23, 1, 0.32, 1)`;
    panel.style.transform = withTranslate ? "translate(0px, 0px) scale(1, 1)" : "scale(1, 1)";
    let done = false;
    let fallbackTimer = 0;
    const finish = () => {
      if (done) return;
      done = true;
      window.clearTimeout(fallbackTimer);
      panel.removeEventListener("transitionend", onEnd);
      panel.style.transition = "";
      panel.style.transform = "";
      if (clearFlipCleanup === finish) clearFlipCleanup = null;
    };
    const onEnd = (event) => {
      if (event && (event.target !== panel || event.propertyName !== "transform")) return;
      finish();
    };
    clearFlipCleanup = finish;
    panel.addEventListener("transitionend", onEnd);
    fallbackTimer = window.setTimeout(finish, duration + 120);
  }

  function updateExpandedImageTransform() {
    clampExpandedImagePan();
    els.focusImage?.style.setProperty("--image-zoom", String(state.imageZoom));
    els.focusImage?.style.setProperty("--image-pan-x", `${state.imagePanX}px`);
    els.focusImage?.style.setProperty("--image-pan-y", `${state.imagePanY}px`);
  }

  function clampExpandedImagePan() {
    const maxX = Math.max(0, (state.imageFrameWidth * state.imageZoom - state.imageFrameWidth) / 2);
    const maxY = Math.max(0, (state.imageFrameHeight * state.imageZoom - state.imageFrameHeight) / 2);
    state.imagePanX = Math.min(maxX, Math.max(-maxX, state.imagePanX));
    state.imagePanY = Math.min(maxY, Math.max(-maxY, state.imagePanY));
  }

  function startExpandedImageDrag(event) {
    if (!state.imageExpanded || event.button !== 0) {
      return;
    }

    event.preventDefault();
    els.focusImage?.setPointerCapture?.(event.pointerId);
    els.focusImage?.classList.add("is-gesturing");
    state.imageDragStart = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      panX: state.imagePanX,
      panY: state.imagePanY,
    };
  }

  function dragExpandedImage(event) {
    if (!state.imageDragStart || state.imageDragStart.pointerId !== event.pointerId) {
      return;
    }

    state.imagePanX = state.imageDragStart.panX + event.clientX - state.imageDragStart.x;
    state.imagePanY = state.imageDragStart.panY + event.clientY - state.imageDragStart.y;
    updateExpandedImageTransform();
  }

  function stopExpandedImageDrag(event) {
    if (state.imageDragStart?.pointerId === event.pointerId) {
      state.imageDragStart = null;
      els.focusImage?.classList.remove("is-gesturing");
    }
  }

  function startExpandedImagePinch(event) {
    if (!state.imageExpanded || event.touches.length !== 2) {
      return;
    }
    if (els.focusExpandedVideo && !els.focusExpandedVideo.hidden) {
      return;
    }
    event.preventDefault();
    state.imagePinchStart = {
      distance: expandedPinchDistance(event.touches),
      zoom: state.imageZoom,
    };
  }

  function moveExpandedImagePinch(event) {
    if (!state.imageExpanded || !state.imagePinchStart || event.touches.length !== 2) {
      return;
    }
    event.preventDefault();
    const start = Math.max(1, state.imagePinchStart.distance);
    const ratio = expandedPinchDistance(event.touches) / start;
    state.imageZoom = Math.min(4, Math.max(1, state.imagePinchStart.zoom * ratio));
    updateExpandedImageTransform();
  }

  function endExpandedImagePinch(event) {
    if (event.touches?.length < 2) {
      state.imagePinchStart = null;
    }
  }

  return {
    openExpandedImage,
    expandImageAt,
    showExpandedImageAt,
    switchExpandedImage,
    closeExpandedImage,
    handleExpandedImageWheel,
    handleLightboxResize,
    setExpandedImageFrame,
    updateExpandedImageTransform,
    startBlurSwipe,
    endBlurSwipe,
    startExpandedImageDrag,
    dragExpandedImage,
    stopExpandedImageDrag,
    startExpandedImagePinch,
    moveExpandedImagePinch,
    endExpandedImagePinch,
  };
}
