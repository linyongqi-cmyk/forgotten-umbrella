// 共用气泡轮廓：毛玻璃裁切与描边使用同一条路径。

const DEFAULT_RADIUS = 16;
const DEFAULT_ARROW_W = 14;
const DEFAULT_ARROW_H = 7;

function buildBubblePath(w, h, { side, radius, arrowH, arrowX, arrowY }) {
  const x0 = 0;
  const y0 = 0;
  const x1 = w;
  const y1 = h;
  const half = DEFAULT_ARROW_W / 2;
  const tipR = 1.5;

  if (side === "left") {
    const l = x0 + arrowH;
    const r = Math.max(4, Math.min(radius, (x1 - l) / 2, (y1 - y0) / 2));
    const minAy = y0 + r + half + 4;
    const maxAy = Math.max(minAy, y1 - r - half - 4);
    const ay = Math.max(minAy, Math.min(maxAy, arrowY ?? (y0 + y1) / 2));
    return [
      `M ${l + r},${y0}`,
      `H ${x1 - r}`,
      `A ${r},${r} 0 0 1 ${x1},${y0 + r}`,
      `V ${y1 - r}`,
      `A ${r},${r} 0 0 1 ${x1 - r},${y1}`,
      `H ${l + r}`,
      `A ${r},${r} 0 0 1 ${l},${y1 - r}`,
      `V ${ay + half}`,
      `L ${x0 + tipR},${ay + tipR}`,
      `Q ${x0},${ay} ${x0 + tipR},${ay - tipR}`,
      `L ${l},${ay - half}`,
      `V ${y0 + r}`,
      `A ${r},${r} 0 0 1 ${l + r},${y0}`,
      "Z",
    ].join(" ");
  }

  const r = Math.max(4, Math.min(radius, (x1 - x0) / 2, (y1 - y0 - arrowH) / 2));
  const minAx = x0 + r + half + 4;
  const maxAx = Math.max(minAx, x1 - r - half - 4);
  const ax = Math.max(minAx, Math.min(maxAx, arrowX ?? w - 24));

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

export function attachBubbleShape(el, { side = "top", radius = DEFAULT_RADIUS, anchor } = {}) {
  el.classList.add("fu-bubble-shaped");
  el.dataset.bubbleSide = side;
  el._fuBubbleOpts = { side, radius, anchor };
  if (el._fuBubbleUpdate) {
    el._fuBubbleUpdate();
    return el._fuBubbleUpdate;
  }

  el.style.setProperty("--bubble-arrow-height", `${DEFAULT_ARROW_H}px`);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "fu-bubble-stroke-svg");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("fill", "none");
  svg.appendChild(path);
  el.appendChild(svg);

  const update = () => {
    if (!el.classList.contains("fu-bubble-shaped") || !el.getClientRects().length) return;
    const style = getComputedStyle(el);
    const w = parseFloat(style.width);
    const h = parseFloat(style.height);
    if (w < 20 || h < 20) return;
    const opts = el._fuBubbleOpts || { side: "top", radius: DEFAULT_RADIUS, anchor: null };
    let arrowX;
    let arrowY;
    if (opts.side === "left") {
      const cssAnchorY = parseFloat(style.getPropertyValue("--caret-top"));
      arrowY = Number.isFinite(cssAnchorY) ? cssAnchorY : h / 2;
      if (opts.anchor) {
        const rect = opts.anchor.getBoundingClientRect();
        arrowY = rect.top + rect.height / 2 - el.getBoundingClientRect().top;
      }
    } else {
      const cssAnchorX = parseFloat(style.getPropertyValue("--caret-left"));
      arrowX = Number.isFinite(cssAnchorX) ? cssAnchorX : w / 2;
      if (opts.anchor) {
        const rect = opts.anchor.getBoundingClientRect();
        arrowX = rect.left + rect.width / 2 - el.getBoundingClientRect().left;
      }
    }
    const outline = buildBubblePath(w, h, {
      side: opts.side,
      radius: opts.radius,
      arrowH: DEFAULT_ARROW_H,
      arrowX,
      arrowY,
    });
    el.style.setProperty("--bubble-clip", `path("${outline}")`);
    path.setAttribute("d", outline);
  };

  el._fuBubbleUpdate = update;
  if (typeof ResizeObserver !== "undefined") {
    const observer = new ResizeObserver(update);
    observer.observe(el);
    if (anchor) observer.observe(anchor);
  }
  update();
  return update;
}
