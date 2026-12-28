import { escapeHtml } from "../record-format.mjs";

// 用户 #8: non-destructive crop editor. Pick an aspect (原图/free + standard ratios),
// drag to pan, slider to zoom. Saves { aspect, scale, posX, posY, (ar for free) } onto
// the flow item — the original file is never touched; only the site display changes.
export const CROP_ASPECT_OPTIONS = [
  ["free", "原图"],
  ["custom", "自由"],
  ["1:1", "1:1"],
  ["4:3", "4:3"],
  ["3:4", "3:4"],
  ["16:9", "16:9"],
  ["9:16", "9:16"],
];

export function openCropModal(item, { isVideoFile, afterFlowEdit }) {
  if (!item || isVideoFile(item.file)) {
    return;
  }
  const draft = item.crop
    ? { aspect: item.crop.aspect || "free", scale: item.crop.scale || 1, posX: item.crop.posX ?? 50, posY: item.crop.posY ?? 50 }
    : { aspect: "free", scale: 1, posX: 50, posY: 50 };
  // 用户 T4: 自由比例 remembers its chosen box ratio (w/h) across re-opens.
  let customAR = item.crop && item.crop.aspect === "custom" && Number.isFinite(item.crop.ar) ? item.crop.ar : null;
  const overlay = document.createElement("div");
  overlay.className = "crop-modal";
  overlay.innerHTML = `
    <div class="crop-modal-inner">
      <div class="crop-stage" id="crop-stage">
        <img class="crop-img" id="crop-img" src="${escapeHtml(item.src || item.thumb || "")}" alt="" draggable="false" />
        <span class="crop-resize-handle" id="crop-resize" aria-hidden="true" hidden></span>
      </div>
      <div class="crop-ratios">${CROP_ASPECT_OPTIONS.map(([v, l]) => `<button type="button" data-aspect="${v}">${l}</button>`).join("")}</div>
      <label class="crop-zoom-row">缩放<input type="range" class="crop-zoom" min="1" max="4" step="0.01" value="${draft.scale}"></label>
      <div class="crop-actions">
        <button type="button" class="crop-reset" aria-label="还原原图" title="还原原图"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-undo preview-icon" aria-hidden="true"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg></button>
        <button type="button" class="crop-cancel" aria-label="取消" title="取消"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x preview-icon" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
        <button type="button" class="crop-save" aria-label="保存" title="保存"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-save preview-icon" aria-hidden="true"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/></svg></button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const stage = overlay.querySelector("#crop-stage");
  const img = overlay.querySelector("#crop-img");
  const resizeHandle = overlay.querySelector("#crop-resize");
  let naturalAR = 1;
  let lastMax = { maxW: 360, maxH: 300 }; // remembered for the free-resize handle
  const apply = () => {
    const isCustom = draft.aspect === "custom";
    let arNum;
    if (isCustom) {
      arNum = customAR || naturalAR;
    } else if (draft.aspect !== "free") {
      const [w, h] = draft.aspect.split(":");
      arNum = Number(w) / Number(h);
    } else {
      arNum = naturalAR;
    }
    // Explicit px dims (not aspect-ratio) so a tall/wide crop always fits the box.
    const inner = overlay.querySelector(".crop-modal-inner");
    const maxW = Math.min((inner?.clientWidth || 360) - 32, 360);
    const maxH = window.innerHeight * 0.52;
    lastMax = { maxW, maxH };
    let W = maxW;
    let H = W / arNum;
    if (H > maxH) {
      H = maxH;
      W = H * arNum;
    }
    stage.style.width = `${Math.round(W)}px`;
    stage.style.height = `${Math.round(H)}px`;
    img.style.cssText = `width:100%;height:100%;object-fit:cover;object-position:${draft.posX}% ${draft.posY}%;transform:scale(${draft.scale});transform-origin:${draft.posX}% ${draft.posY}%;`;
    overlay.querySelectorAll("[data-aspect]").forEach((b) => b.classList.toggle("is-active", b.dataset.aspect === draft.aspect));
    // The free-resize corner handle only appears in 自由 mode.
    if (resizeHandle) {
      resizeHandle.hidden = !isCustom;
    }
    stage.classList.toggle("is-custom", isCustom);
  };
  const onReady = () => {
    naturalAR = (img.naturalWidth || 1) / (img.naturalHeight || 1);
    if (!customAR) {
      customAR = naturalAR; // 自由 starts from the image's own ratio
    }
    apply();
  };
  if (img.complete && img.naturalWidth) {
    onReady();
  } else {
    img.onload = onReady;
  }
  overlay.querySelectorAll("[data-aspect]").forEach((b) => b.addEventListener("click", () => {
    draft.aspect = b.dataset.aspect;
    apply();
  }));
  overlay.querySelector(".crop-zoom").addEventListener("input", (e) => {
    draft.scale = parseFloat(e.target.value);
    apply();
  });
  // 用户 T4: 自由 mode — drag the bottom-right handle to set an arbitrary crop-box
  // ratio. The box always refits the available area, so only the SHAPE follows the
  // drag (width vs height), keeping it on-screen.
  let resizing = null;
  resizeHandle?.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    e.preventDefault();
    const rect = stage.getBoundingClientRect();
    resizing = { left: rect.left, top: rect.top };
    resizeHandle.setPointerCapture(e.pointerId);
  });
  resizeHandle?.addEventListener("pointermove", (e) => {
    if (!resizing) {
      return;
    }
    const W = Math.max(60, Math.min(lastMax.maxW, e.clientX - resizing.left));
    const H = Math.max(60, Math.min(lastMax.maxH, e.clientY - resizing.top));
    customAR = W / H;
    draft.aspect = "custom";
    apply();
  });
  const endResize = (e) => {
    if (resizing) {
      resizing = null;
      resizeHandle.releasePointerCapture?.(e.pointerId);
    }
  };
  resizeHandle?.addEventListener("pointerup", endResize);
  resizeHandle?.addEventListener("pointercancel", endResize);
  let dragging = null;
  stage.addEventListener("pointerdown", (e) => {
    if (e.target === resizeHandle) {
      return; // the resize handle manages its own drag
    }
    dragging = { x: e.clientX, y: e.clientY, px: draft.posX, py: draft.posY };
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener("pointermove", (e) => {
    if (!dragging) {
      return;
    }
    const r = stage.getBoundingClientRect();
    const dx = ((e.clientX - dragging.x) / r.width) * 100;
    const dy = ((e.clientY - dragging.y) / r.height) * 100;
    draft.posX = Math.min(100, Math.max(0, dragging.px - dx));
    draft.posY = Math.min(100, Math.max(0, dragging.py - dy));
    apply();
  });
  const endDrag = () => {
    dragging = null;
  };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);
  const close = () => {
    document.removeEventListener("keydown", onCropKeyDown, true);
    overlay.remove();
  };
  const onCropKeyDown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    }
  };
  document.addEventListener("keydown", onCropKeyDown, true);
  overlay.querySelector(".crop-cancel").addEventListener("click", close);
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) {
      close();
    }
  });
  overlay.querySelector(".crop-reset").addEventListener("click", () => {
    item.crop = null;
    afterFlowEdit();
    close();
  });
  overlay.querySelector(".crop-save").addEventListener("click", () => {
    if (draft.aspect === "free" && draft.scale === 1 && draft.posX === 50 && draft.posY === 50) {
      item.crop = null;
    } else {
      const out = { aspect: draft.aspect, scale: draft.scale, posX: draft.posX, posY: draft.posY };
      if (draft.aspect === "free") {
        out.ar = naturalAR;
      } else if (draft.aspect === "custom") {
        out.ar = customAR || naturalAR; // 用户 T4: remember the free-form box ratio
      }
      item.crop = out;
    }
    afterFlowEdit();
    close();
  });
}
