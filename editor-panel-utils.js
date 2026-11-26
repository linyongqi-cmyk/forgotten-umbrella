// 左侧弹出面板与工作台抽屉的公共工具模块（供 app.js 复用，避免各面板重复写外壳与开关逻辑）

export const CLOSE_ICON_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x preview-icon" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;

export function showLeftPanelOverlay(el) {
  if (!el) return;
  void el.offsetWidth;
  el.hidden = false;
}

export function createWorkbenchDrawer(panelEl, title, onClose, extraActions = []) {
  if (!panelEl) return null;
  const overlay = document.createElement("div");
  overlay.className = "texts-editor-overlay workbench-drawer-overlay";
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="texts-editor workbench-drawer" role="dialog" aria-label="${title}">
      <header class="texts-editor-head">
        <strong>${title}</strong>
        <div class="workbench-drawer-actions">
          <button type="button" class="texts-editor-close" aria-label="close">${CLOSE_ICON_SVG}</button>
        </div>
      </header>
      <div class="texts-editor-body workbench-drawer-body"></div>
    </div>`;

  const actionsEl = overlay.querySelector(".workbench-drawer-actions");
  const closeBtn = overlay.querySelector(".texts-editor-close");
  for (const action of extraActions) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = action.className || "editor-icon-btn";
    if (action.label) {
      btn.setAttribute("aria-label", action.label);
      btn.title = action.label;
    }
    btn.innerHTML = action.iconSvg || "";
    if (typeof action.onClick === "function") {
      btn.addEventListener("click", action.onClick);
    }
    actionsEl.insertBefore(btn, closeBtn);
  }

  overlay.querySelector(".workbench-drawer-body").appendChild(panelEl);
  closeBtn.addEventListener("click", onClose);
  document.body.appendChild(overlay);
  return overlay;
}
