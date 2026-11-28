// ============================================================================
// popover-bubble.js — 全站气泡浮层一体 SVG 轮廓封装（零色差 + 精准 1px 内缩描边）
//
// 以后想统一调整气泡的圆角、尖角大小或关闭小三角，只需改本文件顶部的常量。
// ============================================================================

const DEFAULT_RADIUS = 16;
const DEFAULT_ARROW_W = 14;
const DEFAULT_ARROW_H = 7;

// 生成一体气泡路径：inset = 0 用于 clip-path 裁切，inset = 0.5 用于 1px 精准内描边（不裁半、不发粗）
function buildBubblePath(w, h, { side = "top", radius = DEFAULT_RADIUS, arrowW = DEFAULT_ARROW_W, arrowH = DEFAULT_ARROW_H, arrowX, inset = 0 } = {}) {
  const x0 = inset;
  const y0 = inset;
  const x1 = w - inset;
  const y1 = h - inset;
  const r = Math.max(4, Math.min(radius - inset, (x1 - x0) / 2, (y1 - y0 - arrowH) / 2));
  const half = arrowW / 2;
  const minAx = x0 + r + half + 4;
  const maxAx = Math.max(minAx, x1 - r - half - 4);
  const ax = Math.max(minAx, Math.min(maxAx, arrowX ?? w - 24));
  const tipR = 1.5;

  if (side === "bottom") {
    const b = y1 - arrowH;
    return [
      `M ${x0 + r},${y0}`,
      `H ${x1 - r}`,
      `A ${r},${r} 0 0 1 ${x1},${y0 + r}`,
      `V ${b - r}`,
      `A ${r},${r} 0 0 1 ${x1 - r},${b}`,
      `H ${ax + half}`,
      `L ${ax + tipR},${y1 - tipR}`,
      `Q ${ax},${y1} ${ax - tipR},${y1 - tipR}`,
      `L ${ax - half},${b}`,
      `H ${x0 + r}`,
      `A ${r},${r} 0 0 1 ${x0},${b - r}`,
      `V ${y0 + r}`,
      `A ${r},${r} 0 0 1 ${x0 + r},${y0}`,
      "Z",
    ].join(" ");
  }

  // side === "top"
  const t = y0 + arrowH;
  return [
    `M ${x0 + r},${t}`,
    `H ${ax - half}`,
    `L ${ax - tipR},${y0 + tipR}`,
    `Q ${ax},${y0} ${ax + tipR},${y0 + tipR}`,
    `L ${ax + half},${t}`,
    `H ${x1 - r}`,
    `A ${r},${r} 0 0 1 ${x1},${t + r}`,
    `V ${y1 - r}`,
    `A ${r},${r} 0 0 1 ${x1 - r},${y1}`,
    `H ${x0 + r}`,
    `A ${r},${r} 0 0 1 ${x0},${y1 - r}`,
    `V ${t + r}`,
    `A ${r},${r} 0 0 1 ${x0 + r},${t}`,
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
  if (options.align === "left") return 26;
  if (options.align === "center") return w / 2;
  return w - 26;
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
    const clipD = buildBubblePath(w, h, { ...options, side, arrowX, inset: 0 });
    const strokeD = buildBubblePath(w, h, { ...options, side, arrowX, inset: 0.5 });
    el.style.clipPath = `path("${clipD}")`;
    el.style.webkitClipPath = `path("${clipD}")`;
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    path.setAttribute("d", strokeD);
  };

  el._fuBubbleUpdate = update;
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(update).observe(el);
  }
  requestAnimationFrame(update);
  return update;
}
