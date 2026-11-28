// ============================================================================
// popover-bubble.js — 全站气泡浮层一体 SVG 轮廓封装（零色差 + 连续 1px 描边）
//
// 以后想统一调整气泡的圆角、尖角大小或关闭小三角，只需改本文件顶部的常量。
// ============================================================================

const DEFAULT_RADIUS = 16;
const DEFAULT_ARROW_W = 14;
const DEFAULT_ARROW_H = 7;

function buildBubblePath(w, h, { side = "top", radius = DEFAULT_RADIUS, arrowW = DEFAULT_ARROW_W, arrowH = DEFAULT_ARROW_H, arrowX } = {}) {
  const r = Math.min(radius, w / 2, (h - arrowH) / 2);
  const half = arrowW / 2;
  const minAx = r + half + 4;
  const maxAx = Math.max(minAx, w - r - half - 4);
  const ax = Math.max(minAx, Math.min(maxAx, arrowX ?? w - 24));

  if (side === "bottom") {
    const b = h - arrowH;
    return [
      `M ${r},0`,
      `H ${w - r}`,
      `A ${r},${r} 0 0 1 ${w},${r}`,
      `V ${b - r}`,
      `A ${r},${r} 0 0 1 ${w - r},${b}`,
      `H ${ax + half}`,
      `L ${ax},${h}`,
      `L ${ax - half},${b}`,
      `H ${r}`,
      `A ${r},${r} 0 0 1 0,${b - r}`,
      `V ${r}`,
      `A ${r},${r} 0 0 1 ${r},0`,
      "Z",
    ].join(" ");
  }

  // side === "top"
  const t = arrowH;
  return [
    `M ${r},${t}`,
    `H ${ax - half}`,
    `L ${ax},0`,
    `L ${ax + half},${t}`,
    `H ${w - r}`,
    `A ${r},${r} 0 0 1 ${w},${t + r}`,
    `V ${h - r}`,
    `A ${r},${r} 0 0 1 ${w - r},${h}`,
    `H ${r}`,
    `A ${r},${r} 0 0 1 0,${h - r}`,
    `V ${t + r}`,
    `A ${r},${r} 0 0 1 ${r},${t}`,
    "Z",
  ].join(" ");
}

function resolveArrowX(el, w, options) {
  if (typeof options.getArrowX === "function") {
    const val = options.getArrowX(el, w);
    if (Number.isFinite(val)) return val;
  }
  const style = getComputedStyle(el);
  const arrowLeft = parseFloat(style.getPropertyValue("--arrow-left"));
  if (Number.isFinite(arrowLeft) && arrowLeft > 0) return arrowLeft;
  if (options.align === "left") return 24;
  if (options.align === "center") return w / 2;
  return w - 24;
}

export function attachBubbleShape(el, options = {}) {
  if (!el) return null;
  if (el._fuBubbleUpdate) {
    el._fuBubbleUpdate();
    return el._fuBubbleUpdate;
  }

  const side = options.side || "top";
  el.classList.add("fu-bubble-shaped", `fu-bubble-${side}`);

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "fu-bubble-stroke-svg");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("fill", "none");
  svg.appendChild(path);
  el.appendChild(svg);

  const update = () => {
    const w = Math.round(el.offsetWidth);
    const h = Math.round(el.offsetHeight);
    if (w < 20 || h < 20) return;
    const arrowX = resolveArrowX(el, w, options);
    const d = buildBubblePath(w, h, { ...options, side, arrowX });
    el.style.clipPath = `path("${d}")`;
    el.style.webkitClipPath = `path("${d}")`;
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    path.setAttribute("d", d);
  };

  el._fuBubbleUpdate = update;
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(update).observe(el);
  }
  requestAnimationFrame(update);
  return update;
}
