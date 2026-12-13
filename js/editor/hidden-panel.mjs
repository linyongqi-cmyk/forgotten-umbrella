import { showLeftPanelOverlay } from "../editor-panel-utils.js?v=510";
import { escapeHtml } from "../record-format.mjs";

// ---- 已隐藏面板 / hidden-records panel (local-only) --------------------------
// 列出 filebox/hidden 里所有被隐藏的标点，每条一个「恢复显示」按钮：点了搬回原
// 分类 + rebuild，标点重新出现在地图/档案/统计/列表里。

export function createHiddenPanelController({
  state,
  loadUmbrellaData,
  render,
  recordEditHistory,
  closeOtherWorkbenchTools,
  apiPost,
  showEditorToast,
}) {
  const hiddenState = { modal: null, listEl: null, items: [] };

  function buildHiddenModal() {
    const modal = document.createElement("div");
    modal.className = "editor-inbox-modal editor-hidden-modal";
    modal.hidden = true;
    modal.innerHTML = `
    <div class="editor-inbox-card editor-hidden-card" role="dialog" aria-label="已隐藏的标点">
      <header class="editor-inbox-head">
        <strong>已隐藏的标点</strong>
        <div class="editor-inbox-head-actions">
          <button type="button" class="editor-hidden-refresh editor-icon-btn" aria-label="刷新" title="刷新"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M3 21v-5h5"/></svg></button>
          <button type="button" class="editor-hidden-close" aria-label="关闭"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x preview-icon" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
        </div>
      </header>
      <div class="editor-hidden-body">
        <div class="editor-hidden-list"></div>
      </div>
    </div>`;
    document.body.appendChild(modal);
    hiddenState.modal = modal;
    hiddenState.listEl = modal.querySelector(".editor-hidden-list");
    modal.querySelector(".editor-hidden-close").addEventListener("click", closeHiddenPanel);
    modal.querySelector(".editor-hidden-refresh").addEventListener("click", loadHiddenList);
    modal.addEventListener("click", (event) => {
      if (event.target === modal) {
        closeHiddenPanel();
      }
    });
    hiddenState.listEl.addEventListener("click", (event) => {
      const img = event.target.closest?.("[data-hidden-photo]");
      if (img) {
        const src = img.getAttribute("data-hidden-photo");
        if (src) {
          const box = document.createElement("div");
          box.style.cssText =
            "position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,0.82);display:flex;align-items:center;justify-content:center;padding:24px;cursor:zoom-out;";
          box.innerHTML = `<img src="${escapeHtml(src)}" alt="" style="max-width:100%;max-height:100%;object-fit:contain;border-radius:6px;box-shadow:0 8px 32px rgba(0,0,0,0.4);" />`;
          box.addEventListener("click", () => box.remove());
          document.body.appendChild(box);
        }
        return;
      }
      const btn = event.target.closest(".editor-hidden-restore");
      if (btn) {
        unhideFromPanel(btn.dataset.rel);
      }
    });
  }

  function openHiddenPanel() {
    closeOtherWorkbenchTools("hidden");
    if (!hiddenState.modal) {
      buildHiddenModal();
    }
    showLeftPanelOverlay(hiddenState.modal);
    loadHiddenList();
  }

  function closeHiddenPanel() {
    if (hiddenState.modal) {
      hiddenState.modal.hidden = true;
    }
  }

  async function loadHiddenList() {
    hiddenState.listEl.innerHTML = `<p class="editor-inbox-empty">读取中…</p>`;
    try {
      const res = await apiPost("/api/hidden-list", {});
      hiddenState.items = res.items || [];
      renderHiddenList();
    } catch (error) {
      hiddenState.listEl.innerHTML = `<p class="editor-inbox-empty">读取失败：${escapeHtml(error.message)}</p>`;
    }
  }

  function renderHiddenList() {
    const items = hiddenState.items;
    if (!items.length) {
      hiddenState.listEl.innerHTML = `<p class="editor-inbox-empty">还没有隐藏任何标点。</p>`;
      return;
    }
    hiddenState.listEl.innerHTML = items
      .map((it) => {
        const label = it.title ? `${escapeHtml(it.id)}（${escapeHtml(it.title)}）` : escapeHtml(it.id);
        const sub = [it.category, it.time || it.date, it.locationText].filter(Boolean).map(escapeHtml).join(" · ");
        const thumb = it.photo
          ? `<img class="editor-hidden-thumb" src="${escapeHtml(it.photo)}" data-hidden-photo="${escapeHtml(it.photo)}" title="点击查看大图" alt="" loading="lazy" style="cursor:zoom-in" />`
          : `<span class="editor-hidden-thumb is-empty"></span>`;
        return `<div class="editor-hidden-item">
          ${thumb}
          <span class="editor-hidden-meta">
            <span class="editor-hidden-item-title">${label}</span>
            <span class="editor-hidden-item-sub">${sub || "&nbsp;"}</span>
          </span>
          <button type="button" class="editor-hidden-restore editor-icon-btn" data-rel="${escapeHtml(it.relDir)}" aria-label="恢复显示" title="恢复显示"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-folder-sync preview-icon" aria-hidden="true"><path d="M9 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v.5"/><path d="M12 10v4h4"/><path d="m12 14 1.535-1.605a5 5 0 0 1 8 1.5"/><path d="M22 22v-4h-4"/><path d="m22 18-1.535 1.605a5 5 0 0 1-8-1.5"/></svg></button>
        </div>`;
      })
      .join("");
  }

  async function unhideFromPanel(relDir) {
    if (!relDir) {
      return;
    }
    const target = hiddenState.items.find((it) => it.relDir === relDir);
    try {
      await apiPost("/api/unhide-record", { relDir });
      hiddenState.items = hiddenState.items.filter((it) => it.relDir !== relDir);
      renderHiddenList();
      state.umbrellas = await loadUmbrellaData();
      if (target?.id) {
        recordEditHistory(target.id, "unhide", {
          label: target.title ? `${target.id}（${target.title}）` : target.id,
        });
      }
      render();
      showEditorToast("已恢复显示 ✓");
    } catch (error) {
      showEditorToast(`恢复失败：${error.message}`, true);
    }
  }

  return {
    open: openHiddenPanel,
    close: closeHiddenPanel,
    isOpen() {
      return Boolean(hiddenState.modal && !hiddenState.modal.hidden);
    },
  };
}
