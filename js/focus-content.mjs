import { renderFocusWeatherAxis, singleWeatherIconFor } from "./weather.mjs";
import { formatInformationType, escapeHtml } from "./record-format.mjs";
import { UI_TEXT } from "./ui-constants.mjs";
import { formatLooseDate } from "./contributed-archive.mjs";

// A media file is a (playable) video when its extension is a known video type.
// Videos render as a <video> player; they are never the cover and can't enlarge.
const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v)$/i;
export function isVideoFile(file) {
  return VIDEO_EXT_RE.test(String(file || ""));
}

// 可放大的媒体：封面主图、视频、以及有描边的额外图片；无描边的额外图片（插图）不可放大。
export function getExpandableMedia(item) {
  return (item?.media || []).filter((m) => m.role === "primary" || isVideoFile(m.file) || m.showBorder !== false);
}

// The detail page body: an ordered flow of paragraphs and photos. Falls back
// to story + non-primary photos for records saved before blocks existed.
export function effectiveBlocks(item) {
  const blocks = Array.isArray(item.blocks) ? item.blocks : [];
  if (blocks.length) {
    return blocks;
  }
  const out = [];
  if (item.story) {
    item.story
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((text) => out.push({ type: "text", text }));
  }
  (item.media || [])
    .filter((m) => m.role !== "primary")
    .forEach((m) => out.push({ type: "photo", file: m.file }));
  return out;
}

// A long address wraps onto new lines ONLY at commas — never mid-word or at a
// plain space (用户要求). Spaces become non-breaking; a <wbr> after each comma is
// the sole break opportunity. Combined with a max-width in CSS (≤70% of width).
export function formatAddressBreaks(text) {
  // 地址换行（用户 #1）：只在**逗号后**、连接词 **of / for / the 之前**断行；其余空格
  // 改成不断行空格，让多词地名（如 "Minami Ward"）不被拆到两行。配合 CSS 把地址宽度限制在
  // 图片的 85%（.focus-overlay-info .focus-info）+ overflow-wrap 兜底，保证绝不溢出。
  const MARK = "\u0000"; // 临时断点占位（地址里不会出现）
  const NB = "\u00A0";   // 不断行空格
  return escapeHtml(text)
    .replace(/,\s*/g, "," + MARK)
    .replace(/\s+(of|for|the)\b/gi, MARK + "$1")
    .replace(/ /g, NB)
    .replace(new RegExp(MARK, "g"), " <wbr>");
}

// One line per speaker: "編者：…" → speaker cell (left) + body cell (right).
// Lines with no colon render as a plain body line. Used by dialogue blocks (item 12).
export function renderDialogueLines(text) {
  return String(text)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^([^：:]{1,12})[：:]\s*(.*)$/);
      if (m) {
        // Re-add the colon (full-width for CJK speakers, half-width otherwise);
        // a fixed-width speaker cell (CSS) keeps every body left-aligned (item 8).
        const speaker = m[1];
        const colon = /[぀-ヿ㐀-鿿]/.test(speaker) ? "：" : ":";
        return `<p class="focus-dialogue-line"><span class="focus-dialogue-speaker">${escapeHtml(speaker)}${colon}</span><span class="focus-dialogue-body">${escapeHtml(m[2])}</span></p>`;
      }
      return `<p class="focus-dialogue-line focus-dialogue-cont"><span class="focus-dialogue-body">${escapeHtml(line)}</span></p>`;
    })
    .join("");
}

// Person-name contributed ids are stored with underscores (folder names) but read
// with spaces — show "ZHANG ZHONGPU", not "ZHANG_ZHONGPU" (item 2). Own (IMG_xxxx)
// ids AND rednote handles (rednote_kankan) keep their underscores — those are real
// filenames/handles, not names where the underscore replaced a space (item 1).
export function displayUmbrellaId(item) {
  // 对外显示名（record.displayId）：填了就完全替换页面上显示的 ID，
  // 但内部匹配/文件夹/linkedId 依旧用真实 item.id，不受影响。
  const custom = (item?.displayId || "").trim();
  if (custom) {
    return custom;
  }
  const id = item?.id || "";
  if (item?.submissionType !== "contributed" || /^rednote/i.test(id)) {
    return id;
  }
  return id.replace(/_/g, " ");
}

// Non-destructive crop (用户 #8): a media's `crop` = { aspect, scale, posX, posY }
// (or null = original). Returns inline styles to display just the cropped region —
// pure CSS, so the original file is never touched. Fixed aspect = aspect-ratio box +
// object-fit:cover; "free" keeps the natural aspect and just zooms/pans. null = none.
export function cropStyles(crop) {
  if (!crop || typeof crop !== "object") {
    return null;
  }
  const scale = Number.isFinite(crop.scale) ? crop.scale : 1;
  const posX = Number.isFinite(crop.posX) ? crop.posX : 50;
  const posY = Number.isFinite(crop.posY) ? crop.posY : 50;
  const origin = `${posX}% ${posY}%`;
  // The crop box aspect: a fixed "w:h", or (for "free") the stored natural ratio ar.
  let arCss = null;
  if (crop.aspect && crop.aspect !== "free" && /^\d+:\d+$/.test(crop.aspect)) {
    const [w, h] = crop.aspect.split(":");
    arCss = `${w}/${h}`;
  } else if (Number.isFinite(crop.ar) && crop.ar > 0) {
    arCss = String(crop.ar);
  }
  if (arCss) {
    return {
      wrap: `aspect-ratio:${arCss};`,
      img: `width:100%;height:100%;object-fit:cover;object-position:${posX}% ${posY}%;transform:scale(${scale});transform-origin:${origin};`,
    };
  }
  return { wrap: "", img: `width:100%;height:auto;transform:scale(${scale});transform-origin:${origin};` };
}

// The crop box's numeric aspect ratio (w/h) for a FIXED-aspect crop or a "自由/custom"
// crop (its chosen ratio is stored in `ar`), else null ("free"=原图 keeps the image's
// own aspect). Used to size the enlarged lightbox box to the cropped shape (用户 #8/T4).
export function cropAspectRatioNumber(crop) {
  if (!crop || typeof crop !== "object") {
    return null;
  }
  if (crop.aspect && crop.aspect !== "free" && /^\d+:\d+$/.test(crop.aspect)) {
    const [w, h] = crop.aspect.split(":");
    return Number(w) / Number(h);
  }
  // 用户 T4: 自由比例 stores its box ratio in `ar` (aspect === "custom").
  if (crop.aspect === "custom" && Number.isFinite(crop.ar) && crop.ar > 0) {
    return crop.ar;
  }
  return null;
}

function parseCssAspectRatio(raw) {
  const s = String(raw || "").trim();
  if (!s || s === "auto") return 0;
  if (s.includes("/")) {
    const [a, b] = s.split("/").map(Number);
    return Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0 ? a / b : 0;
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function createFocusContentController({
  state,
  els,
  localize,
  formatDateTime,
  closeExpandedImage,
}) {
  const focusImageAspectCache = new Map();

  // The time shown for a photo: its own EXIF time, or — for the cover, when the
  // image carries no EXIF — the record's manual/display time (#3).
  function mediaDisplayTime(media) {
    if (media.photoTime) {
      return media.photoTime;
    }
    if (media.role === "primary") {
      const item = state.umbrellas.find((entry) => entry.id === state.selectedId);
      return item?.time || "";
    }
    return "";
  }

  // A media caption time with a stray midnight clock removed (用户: date-only times
  // were showing a wrong "00:00"). Real clock times are kept.
  function formatMediaCaptionTime(media) {
    return String(formatDateTime(mediaDisplayTime(media))).replace(/\s+0?0:00(?::00)?$/, "");
  }

  function applyDesktopFocusPanelWidth(ar) {
    const panel = els.focusPanel;
    const frame = els.focusImageFrame;
    if (!panel || !frame) return;
    if (state.imageExpanded || window.innerWidth <= 820) {
      panel.style.removeProperty("--focus-panel-width");
      frame.style.width = "";
      return;
    }
    if (!(ar > 0)) return;
    const maxW = Math.floor(window.innerWidth * 0.5);
    const panelH = panel.clientHeight || (window.innerHeight - 104);
    const headerH = els.focusHeader?.offsetHeight || 0;
    const maxH = Math.max(240, panelH - headerH - 2);
    const fitW = Math.max(280, Math.min(maxW, Math.floor(maxH * ar)));
    panel.style.setProperty("--focus-panel-width", `${fitW}px`);
    frame.style.width = "";
  }

  function reserveFocusCoverFrame(media) {
    const frame = els.focusImageFrame;
    if (!frame) {
      return;
    }
    const cropAr = cropAspectRatioNumber(media?.crop);
    const cachedAr = media?.src ? focusImageAspectCache.get(media.src) : null;
    const ar = cropAr || cachedAr || 4 / 3;
    frame.style.setProperty("--focus-cover-ar", String(ar));
    frame.classList.toggle("is-cover-reserved", !cropAr);
    applyDesktopFocusPanelWidth(ar);
  }

  function syncFocusCoverFrameSize() {
    const frame = els.focusImageFrame;
    const img = els.focusImage;
    if (!frame || !img) return;
    if (state.imageExpanded || window.innerWidth <= 820) {
      els.focusPanel?.style.removeProperty("--focus-panel-width");
      frame.style.width = "";
      return;
    }
    const croppedAr = frame.classList.contains("is-cropped")
      ? parseCssAspectRatio(getComputedStyle(frame).aspectRatio)
      : 0;
    const naturalAr = img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 0;
    const ar = croppedAr || naturalAr;
    applyDesktopFocusPanelWidth(ar);
  }

  if (typeof window !== "undefined") {
    window.addEventListener("resize", () => {
      if (els.mapView?.classList.contains("is-focus-mode")) {
        syncFocusCoverFrameSize();
      }
    });
  }

  function finalizeFocusImageLoad() {
    if (els.focusImage?.naturalWidth > 0 && els.focusImage?.naturalHeight > 0 && els.focusImage.src) {
      focusImageAspectCache.set(els.focusImage.src, els.focusImage.naturalWidth / els.focusImage.naturalHeight);
    }
    syncFocusCoverFrameSize();
    if (!state.imageExpanded) {
      els.focusImageFrame?.classList.remove("is-cover-reserved");
      if (state.focusImageReadyFrame) {
        cancelAnimationFrame(state.focusImageReadyFrame);
      }
      state.focusImageReadyFrame = requestAnimationFrame(() => {
        state.focusImageReadyFrame = requestAnimationFrame(() => {
          state.focusImageReadyFrame = 0;
          els.focusPanel?.classList.remove("is-loading");
        });
      });
    }
    updateFocusScrollHint();
  }

  // #5: show the "Scroll for more" hint only when the detail content overflows the
  // scroll area AND the user hasn't reached the bottom yet. Hidden in the lightbox.
  function updateFocusScrollHint() {
    const scroll = els.focusScroll;
    const hint = els.focusScrollHint;
    if (!scroll || !hint) {
      return;
    }
    // 只有封面一张图（正文区没有任何块且没有关联链接）：强制不可滚动（滚回顶部 + CSS 锁住）。
    const captionInner = scroll.querySelector(".focus-caption-inner");
    const hasArticleBlocks = Boolean(captionInner && captionInner.children.length > 0);
    const hasLink = Boolean(scroll.querySelector(".focus-link a"));
    const isSingle = !hasArticleBlocks && !hasLink;
    els.focusPanel?.classList.toggle("is-focus-single", isSingle);
    if (isSingle && scroll.scrollTop !== 0) scroll.scrollTop = 0;
    const scrollable = scroll.scrollHeight - scroll.clientHeight;
    const overflowing = !isSingle && scrollable > 8;
    const hasBefore = scroll.scrollTop > 8;
    const atBottom = scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 8;
    const expanded = els.focusPanel?.classList.contains("is-expanded");
    hint.hidden = !overflowing || atBottom || Boolean(expanded);
    els.focusPanel?.classList.toggle("has-scroll-before", hasBefore && !expanded);
    els.focusPanel?.classList.toggle("has-scroll-after", overflowing && !atBottom && !expanded);
    // 底部渐变跟着「离底部还剩多少」连续变淡（0~1），不再到底时一下子消失。
    // 剩余距离 ≥ 120px 时满强度，越接近底部越淡，到底正好为 0。桌面/手机共用。
    const remaining = Math.max(0, scrollable - scroll.scrollTop);
    // 单图：仍禁止滑动，但封面比可视区高（手机抽屉常见）时保留满强度渐变，提示下方被遮住。
    const singleCut = isSingle && scrollable > 8;
    // 电脑版：离底「面板高 36%」开始变淡；若可滚动总距离更短，就按总距离算（打开时仍满强度）。
    // 手机版保持 120px。
    const isDesktop = window.matchMedia("(min-width: 821px)").matches;
    const fadeStart = isDesktop ? Math.max(1, Math.min(scroll.clientHeight * 0.36, scrollable)) : 120;
    let fadeK = 0;
    if (!expanded) {
      if (singleCut) fadeK = 1;
      else if (overflowing) fadeK = Math.min(1, remaining / fadeStart);
    }
    scroll.style.setProperty("--focus-fade-k", fadeK.toFixed(3));
    // 顶部统一使用边缘羽化：未滚动时完整清晰，随开始滚动逐渐出现。
    // 桌面 24px、手机 16px；放大看图不显示。
    const topFadeDistance = isDesktop ? 24 : 16;
    const topFadeK = expanded ? 0 : Math.min(1, scroll.scrollTop / topFadeDistance);
    scroll.style.setProperty("--focus-top-fade-k", topFadeK.toFixed(3));
    // 电脑版圆角渐变要用 px（径向渐变半径不支持 %）：渐变高 = 可视区 18%。
    scroll.style.setProperty("--focus-fade-h", `${Math.round(scroll.clientHeight * 0.18)}px`);
    // 用户 🅐 方案A：短内容（不溢出）时给面板 is-focus-short —— CSS 用 flex auto 外边距把
    //「滚动区(=内容高) + Back to map」当一个整体在固定高面板里垂直居中，footer 自然贴内容正下方。
    // 长内容（溢出）去掉这个类：滚动区压到剩余高、内部滚动，footer 固定面板底部不随滚动。
    els.focusPanel?.classList.toggle("is-focus-short", !overflowing && !expanded);
  }

  // Blue underlined link under the cover image, jumping to the linked point.
  // Hidden when there is no (valid) link; hidden while the image is enlarged (CSS).
  function renderFocusLink(item) {
    if (!els.focusLink) {
      return;
    }
    const target = item.linkedId
      ? state.umbrellas.find((entry) => entry.id === item.linkedId)
      : null;
    if (!target) {
      els.focusLink.hidden = true;
      els.focusLink.replaceChildren();
      return;
    }
    const t = localize(target.title);
    const targetId = displayUmbrellaId(target);
    const label = t ? `${targetId}（${t}）` : targetId;
    // 用户 #6: a horizontal chain-link icon (same stroke weight as back-to-map),
    // not an arrow; the text is a brighter, more legible blue (see .focus-link-a).
    els.focusLink.hidden = false;
    els.focusLink.innerHTML = `<a href="#" class="focus-link-a" data-link-id="${escapeHtml(target.id)}"><svg class="focus-link-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 17H7A5 5 0 0 1 7 7h2"/><path d="M15 7h2a5 5 0 1 1 0 10h-2"/><line x1="8" x2="16" y1="12" y2="12"/></svg><span>${escapeHtml(label)}</span></a>`;
  }

  // A1 (v109): just id(title) + the contributed badge. Floats at the TOP-LEFT over
  // the cover image (用户要求 #5). Place / time / submitter moved into the merged
  // A2+C info block (renderFocusInfo).
  function renderFocusHeader(item) {
    const title = localize(item.title);
    const idText = displayUmbrellaId(item);
    const focusTitle = title ? `${idText}(${title})` : idText;
    // 用户: mark a contributed umbrella with a small stroked "download-into-envelope"
    // icon (a received submission — arrow dropping into an envelope), placed to the
    // LEFT of the id. Same line style as the magnifier / back-to-map controls.
    const isContributed = item.submissionType === "contributed";
    const badge = isContributed
      ? `<span class="focus-badge" role="img" aria-label="contributed"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/><path d="m16 19 2 2 4-4"/></svg></span>`
      : "";
    return `<h3 class="focus-title">${badge}${escapeHtml(focusTitle)}</h3>`;
  }

  // A2 + C merged (v109): place / time (+ submitter for contributed) then
  // type / object / state, all in ONE label:value grid with the same alignment
  // (用户要求 #5). Labels are always English. Floats over the cover image. Each
  // row's `lines` are already safe HTML (place/time carry approx prefix + address
  // <wbr>); type/object/state values are escaped here.
  function renderFocusInfo(item) {
    const isContributed = item.submissionType === "contributed";
    const approx = (flag) => (flag ? escapeHtml(UI_TEXT.approxPrefix.en) : "");
    const rows = [];
    // Fixed priority order (用户 #4, works for both own & contributed; missing rows
    // are skipped): time → type → object → state → place → submitted → by.
    // Contributed times are rough/free-text → loose-date format; own times ISO.
    const timeText = isContributed ? formatLooseDate(item.time) : formatDateTime(item.time);
    if (timeText) {
      rows.push({ label: "time", lines: [`${approx(item.timeApprox)}${escapeHtml(timeText)}`] });
    }
    if (!isContributed) {
      const typeValue = formatInformationType(item);
      if (typeValue) {
        rows.push({ label: "type", lines: [escapeHtml(typeValue)] });
      }
      if (item.objectLines?.length) {
        rows.push({ label: "object", lines: item.objectLines.map((l) => escapeHtml(l)) });
      }
      if (item.statusLines?.length) {
        rows.push({ label: "state", lines: item.statusLines.map((l) => escapeHtml(l)) });
      }
    }
    if (item.location) {
      rows.push({ label: "place", lines: [`${approx(item.locationApprox)}${formatAddressBreaks(item.location)}`] });
    }
    // Submission time (用户 #4: previously not shown, sits just before "by").
    // English label "submitted".
    const submittedText = formatLooseDate(item.submissionTime);
    if (submittedText) {
      rows.push({ label: "submitted", lines: [escapeHtml(submittedText)] });
    }
    if (isContributed) {
      // 投稿者留空默认显示 Anonymous（英文，用户 2）。
      rows.push({ label: "by", lines: [escapeHtml((item.submitter || "").trim() || "Anonymous")] });
    }
    // 主图天气横轴（用户 2.4）：放回覆盖信息块底部——即「图片之上」，和 v128 前的位置一样。
    // 因为它在 .focus-overlay-info 里，放大灯箱时会随整块覆盖信息一起隐藏（顺带满足 2.1）。
    const cover = (item.media || []).find((m) => m.role === "primary") || item.media?.[0];
    const axis =
      cover && cover.showWeather !== false && cover.weather ? renderFocusWeatherAxis(cover.weather) : "";
    const weatherHtml = axis ? `<div class="focus-weather">${axis}</div>` : "";
    if (!rows.length && !weatherHtml) {
      return "";
    }
    return `<div class="focus-info">
        ${rows
          .map(
            (row) => `<div class="focus-info-row">
              <span class="focus-info-label">${row.label}:</span>
              <div class="focus-info-value">${row.lines.map((line) => `<p>${line}</p>`).join("")}</div>
            </div>`,
          )
          .join("")}
      </div>${weatherHtml}`;
  }

  // Apply (or clear) a non-destructive crop on the SHARED #focus-image element — used
  // for both the detail-page cover and the lightbox, which reuse the same <img> (用户
  // #8). Unlike the article photos (which wrap the img in their own .media-crop box),
  // here we crop by turning the frame into the crop's aspect box + object-fit:cover on
  // the img, and folding the crop's own zoom into the --crop-scale var (so the
  // lightbox's pan/zoom still multiplies cleanly on top).
  function applyFocusCrop(crop) {
    const frame = els.focusImageFrame;
    const img = els.focusImage;
    if (!frame || !img) {
      return;
    }
    if (!crop || typeof crop !== "object") {
      frame.classList.remove("is-cropped", "is-crop-free");
      frame.style.removeProperty("--crop-ar");
      img.style.removeProperty("--crop-x");
      img.style.removeProperty("--crop-y");
      img.style.setProperty("--crop-scale", "1");
      return;
    }
    const posX = Number.isFinite(crop.posX) ? crop.posX : 50;
    const posY = Number.isFinite(crop.posY) ? crop.posY : 50;
    const scale = Number.isFinite(crop.scale) ? crop.scale : 1;
    const ar = cropAspectRatioNumber(crop);
    frame.classList.add("is-cropped");
    frame.classList.toggle("is-crop-free", ar === null);
    if (ar !== null) {
      frame.style.setProperty("--crop-ar", String(ar));
    } else {
      frame.style.removeProperty("--crop-ar");
    }
    img.style.setProperty("--crop-x", `${posX}%`);
    img.style.setProperty("--crop-y", `${posY}%`);
    img.style.setProperty("--crop-scale", String(scale));
  }

  // HTML for one content block (paragraph / dialogue / photo / video). Returns ""
  // for empty or unresolved blocks.
  function renderFocusBlockHtml(block, mediaByFile, opts = {}) {
    if (block.type === "dialogue") {
      // Speaker on the left, line on the right, italic + left rule (item 12).
      const text = localize(block.text);
      if (!text) {
        return "";
      }
      return `<blockquote class="focus-dialogue">${renderDialogueLines(text)}</blockquote>`;
    }
    if (block.type === "text") {
      const text = localize(block.text);
      if (!text) {
        return "";
      }
      // Each "\n" in the stored text is a paragraph break; render one <p> per
      // paragraph so the line breaks actually show. Japanese justifies both
      // edges, English stays left-aligned ([[text-justify-rule]]).
      const justify = state.lang === "ja" ? " is-justify" : "";
      const paras = text
        .split("\n")
        .map((para) => para.trim())
        .filter(Boolean)
        .map((para) => `<p class="item-story${justify}">${escapeHtml(para)}</p>`)
        .join("");
      // 用户 #7: paragraphs get a white left rule, like the dialogue block.
      return `<div class="focus-text-block">${paras}</div>`;
    }
    const media = mediaByFile[block.file];
    if (!media) {
      return "";
    }
    // 额外媒体图注（小标题、文件名、时间）默认全部不显示，按各自开关决定。
    const showFileName = media.showFileName === true;
    const showTime = media.showTime === true;
    const caption = [media.title, showFileName ? media.id : "", showTime ? formatMediaCaptionTime(media) : ""]
      .filter(Boolean)
      .join(", ");
    // Videos render as an inline player. 用户 #7: muted by default with a big centre
    // play button (native controls only appear once playing, so #13's persistent
    // progress bar no longer overlaps the caption). #9: also enlargeable.
    if (isVideoFile(media.file)) {
      return `<figure class="focus-photo focus-video-fig">
        <div class="focus-video-wrap">
          <video class="focus-video" muted playsinline preload="metadata" data-media-file="${escapeHtml(media.file)}" src="${escapeHtml(media.src)}"></video>
          <button class="focus-video-play" type="button" aria-label="play video">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10"/><path d="M9 9.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997A1 1 0 0 1 9 14.996z"/></svg>
          </button>
        </div>
        ${caption ? `<figcaption class="focus-video-cap">${escapeHtml(caption)}</figcaption>` : ""}
      </figure>`;
    }
    const borderless = media.role !== "primary" && media.showBorder === false;
    const expandable = !borderless;
    const expandAttrs = expandable ? ` data-expandable="1" data-media-file="${escapeHtml(media.file)}"` : "";
    const figClass = borderless ? "focus-photo is-borderless" : "focus-photo";
    // 用户 #1: a magnifier hint (same style as the cover's) on enlargeable photos.
    const zoomBtn = "";
    // 用户 #8: show the (non-destructive) cropped region if this media has a crop.
    const cs = cropStyles(media.crop);
    const imgTag = `<img src="${escapeHtml(media.src)}" alt="${escapeHtml(media.title || media.id || "")}" loading="lazy" decoding="async" style="${cs ? cs.img : ""}"${expandAttrs} />`;
    const mediaHtml = cs ? `<div class="media-crop" style="${cs.wrap}">${imgTag}</div>` : imgTag;
    // 用户 2.3：补充/细节图勾了「显示天气」时，详情页图注左边也放一个「拍摄当时」的天气图例
    // （和放大灯箱角标题里一样，之前只在放大时出现）。插图不显示。
    const wIcon = media.showWeather ? singleWeatherIconFor(media) : "";
    const capInner = `${wIcon ? `<span class="fw-single">${wIcon}</span>` : ""}${caption ? `<span class="fw-cap-text">${escapeHtml(caption)}</span>` : ""}`;
    return `<figure class="${figClass}">
      ${mediaHtml}
      ${zoomBtn}
      ${wIcon || caption ? `<figcaption>${capInner}</figcaption>` : ""}
    </figure>`;
  }

  // Editor live-preview only: a single-column render of all content blocks in their
  // on-disk order (the two-column split is for the real detail page).
  function renderFocusArticle(item) {
    const mediaByFile = {};
    (item.media || []).forEach((m) => {
      mediaByFile[m.file] = m;
    });
    const opts = { isContributed: item.submissionType === "contributed" };
    const blocksHtml = effectiveBlocks(item)
      .filter((block) => block.type !== "photo" || mediaByFile[block.file]?.role !== "primary")
      .map((block) => renderFocusBlockHtml(block, mediaByFile, opts))
      .filter(Boolean)
      .join("");
    return `
    <div class="focus-caption-inner">
      ${blocksHtml}
    </div>
  `;
  }

  function renderFocusImage() {
    const item = state.umbrellas.find((entry) => entry.id === state.selectedId);
    if (!item || !els.focusImage || !els.focusCaption) {
      return;
    }

    const cover = (item.media || []).find((m) => m.role === "primary") || item.media?.[0];
    // Everything except illustrations can be enlarged (cover + supplement + detail).
    state.focusMediaList = getExpandableMedia(item);

    els.focusPanel?.classList.add("is-loading");
    // 切到另一把伞时先收起上一把可能展开着的 (i) 图片信息浮层。
    els.focusPanel?.querySelectorAll(".focus-overlay-info.is-open").forEach((el) => el.classList.remove("is-open"));
    els.focusPanel?.querySelectorAll("[aria-expanded='true']").forEach((btn) => btn.setAttribute("aria-expanded", "false"));
    reserveFocusCoverFrame(cover);
    els.focusImage.src = cover?.src || item.image;
    els.focusImage.alt = localize(item.title) || item.id;
    // 用户 #8: the cover shows its cropped region too (was only in the editor preview).
    applyFocusCrop(cover?.crop);
    if (els.focusHeader) {
      els.focusHeader.innerHTML = renderFocusHeader(item);
    }
    // Single-column detail (v109): A1 (id/title) floats top-left over the cover, the
    // merged A2+C info block floats over it too; below the image flows D1+D2 in their
    // original on-disk order (用户要求 #4/#5).
    if (els.focusInfoBlock) {
      // 主图天气横轴（用户 2.4）现在由 renderFocusInfo 直接拼在覆盖信息块底部（图片之上）。
      els.focusInfoBlock.innerHTML = renderFocusInfo(item);
    }
    els.focusCaption.innerHTML = renderFocusArticle(item);
    renderFocusLink(item);
    if (els.focusImage.complete && els.focusImage.naturalWidth > 0) {
      finalizeFocusImageLoad();
    }
    closeExpandedImage();
    // Defer one frame so the new content has laid out before measuring overflow (#5).
    requestAnimationFrame(updateFocusScrollHint);
  }

  return {
    formatMediaCaptionTime,
    applyDesktopFocusPanelWidth,
    reserveFocusCoverFrame,
    syncFocusCoverFrameSize,
    finalizeFocusImageLoad,
    renderFocusImage,
    updateFocusScrollHint,
    renderFocusLink,
    renderFocusHeader,
    renderFocusInfo,
    applyFocusCrop,
    renderFocusBlockHtml,
    renderFocusArticle,
  };
}
