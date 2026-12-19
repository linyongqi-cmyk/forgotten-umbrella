// 本地编辑器：顶部胶囊栏左侧的标点筛选与快速切换条（仅本机编辑模式打开标点时展开）
import { escapeHtml } from "../record-format.mjs";
import { formatDateOnly, looseDateKey } from "../contributed-archive.mjs";

const ICON_FILTER =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M7 12h10"/><path d="M10 18h4"/></svg>';
const ICON_CHEVRON_LEFT =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
const ICON_CHEVRON_RIGHT =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
const ICON_CHEVRON_DOWN =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const ICON_CHECK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
const ICON_SEARCH =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>';
const ICON_CLEAR =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

// 与档案卡片右下角和编辑器待改按钮保持完全一致的 Lucide 图标
const ICON_TEXT =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5h6"/><path d="M15 12h6"/><path d="M3 19h18"/><path d="m3 12 3.553-7.724a.5.5 0 0 1 .894 0L11 12"/><path d="M3.92 10h6.16"/></svg>';
const ICON_MULTI =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 11-1.296-1.296a2.4 2.4 0 0 0-3.408 0L11 16"/><path d="M4 8a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2"/><circle cx="13" cy="7" r="1" fill="currentColor"/><rect x="8" y="2" width="14" height="14" rx="2"/></svg>';
const ICON_ILLUSTRATION =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3H8"/><path d="m15.007 5.008 3.987 3.986"/><path d="M20 15v4"/><path d="M21.174 6.813a2.82 2.82 0 0 0-3.986-3.987L3.842 16.175a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="M22 17h-4"/><path d="M4 5v4"/><path d="M6 7H2"/><path d="M9 2v2"/></svg>';
const ICON_VIDEO =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/></svg>';
const ICON_FLAG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/></svg>';

export const EDIT_FILTER_TAGS = [
  { key: "text", label: "文本", icon: ICON_TEXT },
  { key: "multi", label: "多图", icon: ICON_MULTI },
  { key: "illustration", label: "插图", icon: ICON_ILLUSTRATION },
  { key: "video", label: "视频", icon: ICON_VIDEO },
  { key: "flag", label: "待改", icon: ICON_FLAG },
];

function defaultIsVideoFile(file) {
  return /\.(mp4|mov|webm|m4v)$/i.test(String(file || ""));
}

export function recordHasNarrativeText(item) {
  const blocks = Array.isArray(item?.blocks) ? item.blocks : [];
  const hasBlockText = blocks.some((block) => {
    if (block?.type !== "text" && block?.type !== "dialogue") {
      return false;
    }
    return block.text && typeof block.text === "object"
      ? Boolean(String(block.text.ja || "").trim() || String(block.text.en || "").trim())
      : Boolean(String(block.text || "").trim());
  });
  return hasBlockText || Boolean(String(item?.story || "").trim());
}

export function recordFeatureFlags(item, isVideoFile = defaultIsVideoFile) {
  const media = Array.isArray(item?.media) ? item.media : [];
  return {
    text: recordHasNarrativeText(item),
    multi: media.some((m) => m?.role !== "primary" && !isVideoFile(m?.file) && m?.showBorder !== false),
    illustration: media.some((m) => m?.role !== "primary" && !isVideoFile(m?.file) && m?.showBorder === false),
    video: media.some((m) => isVideoFile(m?.file)),
    flag: Boolean(item?.editFlag),
  };
}

export function matchesEditFilters(item, activeTags, isVideoFile = defaultIsVideoFile, retainedIds = null) {
  if (!activeTags || activeTags.size === 0) {
    return true;
  }
  const features = recordFeatureFlags(item, isVideoFile);
  for (const tag of activeTags) {
    if (tag === "flag" && !features.flag && retainedIds?.has(item?.id)) {
      continue;
    }
    if (!features[tag]) {
      return false;
    }
  }
  return true;
}

export function sortRecordsNewestFirst(items) {
  return [...items].sort((a, b) => {
    const ka = looseDateKey(a?.time || a?.photoTime);
    const kb = looseDateKey(b?.time || b?.photoTime);
    if (ka !== kb) {
      if (ka === 0) return 1;
      if (kb === 0) return -1;
      return kb - ka;
    }
    return String(a?.id || "").localeCompare(String(b?.id || ""));
  });
}

export function filterAndSortEditRecords(items, activeTags, isVideoFile = defaultIsVideoFile, retainedIds = null) {
  const filtered = (Array.isArray(items) ? items : []).filter((item) =>
    matchesEditFilters(item, activeTags, isVideoFile, retainedIds),
  );
  return sortRecordsNewestFirst(filtered);
}

export function stepRecordQueueId(queueIds, currentId, delta) {
  if (!Array.isArray(queueIds) || !queueIds.length) {
    return { targetId: null, atBoundary: false };
  }
  const idx = queueIds.indexOf(currentId);
  if (idx === -1) {
    return { targetId: delta >= 0 ? queueIds[0] : queueIds[queueIds.length - 1], atBoundary: false };
  }
  const nextIdx = idx + delta;
  if (nextIdx < 0 || nextIdx >= queueIds.length) {
    return { targetId: null, atBoundary: true };
  }
  return { targetId: queueIds[nextIdx], atBoundary: false };
}

export function createRecordSwitcherController({
  state,
  isVideoFile = defaultIsVideoFile,
  displayUmbrellaId,
  localize,
  openEditor,
  showEditorToast,
  attachBubbleShape,
  onFiltersChanged,
}) {
  const activeTags = new Set();
  const retainedUnflaggedIds = new Set();
  let filterPopoverOpen = false;
  let listPopoverOpen = false;
  let searchQuery = "";

  let barEl = null;
  let filterBtn = null;
  let filterBadgesEl = null;
  let prevBtn = null;
  let nextBtn = null;
  let listBtn = null;
  let countEl = null;
  let filterPopover = null;
  let filterOptionsEl = null;
  let filterClearBtn = null;
  let filterSummaryEl = null;
  let listPopover = null;
  let listSearchInput = null;
  let listSearchClearBtn = null;
  let listFilterChipsEl = null;
  let listItemsEl = null;

  function isRecordOpen() {
    return Boolean(state.editMode && state.editingId);
  }

  function getQueue() {
    return filterAndSortEditRecords(state.umbrellas || [], activeTags, isVideoFile, retainedUnflaggedIds);
  }

  function filterArchiveItems(items) {
    if (!isRecordOpen() || activeTags.size === 0) {
      return items;
    }
    return (Array.isArray(items) ? items : []).filter((item) =>
      matchesEditFilters(item, activeTags, isVideoFile, retainedUnflaggedIds),
    );
  }

  function positionPopover(popoverEl, anchorBtn) {
    if (!popoverEl || popoverEl.hidden || !anchorBtn) {
      return;
    }
    const anchorRect = anchorBtn.getBoundingClientRect();
    const top = Math.round(anchorRect.bottom + 8);
    popoverEl.style.top = `${top}px`;
    const width = popoverEl.offsetWidth || 260;
    const maxLeft = Math.max(12, window.innerWidth - width - 12);
    const left = Math.max(12, Math.min(Math.round(anchorRect.left), maxLeft));
    popoverEl.style.left = `${left}px`;
    if (attachBubbleShape) {
      const updateBubble = attachBubbleShape(popoverEl, { side: "top", radius: 16, anchor: anchorBtn });
      updateBubble();
    }
  }

  function closePopovers() {
    if (filterPopoverOpen) {
      filterPopoverOpen = false;
      if (filterPopover) filterPopover.hidden = true;
      filterBtn?.setAttribute("aria-expanded", "false");
    }
    if (listPopoverOpen) {
      listPopoverOpen = false;
      if (listPopover) listPopover.hidden = true;
      listBtn?.setAttribute("aria-expanded", "false");
    }
  }

  function isPopoverOpen() {
    return filterPopoverOpen || listPopoverOpen;
  }

  function openFilterPopover() {
    if (listPopoverOpen) {
      listPopoverOpen = false;
      if (listPopover) listPopover.hidden = true;
      listBtn?.setAttribute("aria-expanded", "false");
    }
    filterPopoverOpen = !filterPopoverOpen;
    if (!filterPopover) return;
    filterPopover.hidden = !filterPopoverOpen;
    filterBtn?.setAttribute("aria-expanded", String(filterPopoverOpen));
    if (filterPopoverOpen) {
      renderFilterPopover();
      requestAnimationFrame(() => positionPopover(filterPopover, filterBtn));
    }
  }

  function openListPopover() {
    if (filterPopoverOpen) {
      filterPopoverOpen = false;
      if (filterPopover) filterPopover.hidden = true;
      filterBtn?.setAttribute("aria-expanded", "false");
    }
    listPopoverOpen = !listPopoverOpen;
    if (!listPopover) return;
    listPopover.hidden = !listPopoverOpen;
    listBtn?.setAttribute("aria-expanded", String(listPopoverOpen));
    if (listPopoverOpen) {
      renderListPopover();
      requestAnimationFrame(() => {
        positionPopover(listPopover, listBtn);
        listSearchInput?.focus();
        const activeRow = listItemsEl?.querySelector(".editor-switch-row.is-current");
        activeRow?.scrollIntoView({ block: "center" });
      });
    }
  }

  function renderFilterPopover() {
    if (!filterOptionsEl) return;
    const allItems = state.umbrellas || [];
    const queue = getQueue();
    const counts = {};
    EDIT_FILTER_TAGS.forEach(({ key }) => {
      counts[key] = 0;
    });
    allItems.forEach((item) => {
      const f = recordFeatureFlags(item, isVideoFile);
      EDIT_FILTER_TAGS.forEach(({ key }) => {
        if (f[key]) counts[key] += 1;
      });
    });

    filterOptionsEl.innerHTML = EDIT_FILTER_TAGS.map(({ key, label, icon }) => {
      const active = activeTags.has(key);
      return `<button type="button" class="editor-switch-filter-opt${key === "flag" ? " is-flag" : ""}" data-filter-tag="${key}" aria-pressed="${active}">
        <span class="editor-switch-opt-ico">${icon}</span>
        <span class="editor-switch-opt-label">${label}</span>
        <span class="editor-switch-opt-count">${counts[key]}</span>
        <span class="editor-switch-opt-check" aria-hidden="true">${active ? ICON_CHECK : ""}</span>
      </button>`;
    }).join("");

    if (filterClearBtn) {
      filterClearBtn.hidden = activeTags.size === 0;
    }
    if (filterSummaryEl) {
      filterSummaryEl.textContent =
        activeTags.size === 0
          ? `全部 ${allItems.length} 条（可多选叠加）`
          : `同时满足 ${activeTags.size} 项 · 共 ${queue.length} 条`;
    }
    if (filterPopoverOpen) {
      requestAnimationFrame(() => positionPopover(filterPopover, filterBtn));
    }
  }

  function filterListByQuery(items, rawQuery) {
    const q = String(rawQuery || "").trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const hay = [
        item.id,
        item.displayId,
        item.title?.ja,
        item.title?.en,
        item.locationText,
        item.category,
        item.time,
        item.photoTime,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }

  function renderListPopover() {
    if (!listItemsEl) return;
    const queue = getQueue();
    const shown = filterListByQuery(queue, searchQuery);

    if (listSearchClearBtn) {
      listSearchClearBtn.hidden = !searchQuery;
    }
    if (listFilterChipsEl) {
      if (activeTags.size === 0) {
        listFilterChipsEl.hidden = true;
        listFilterChipsEl.innerHTML = "";
      } else {
        listFilterChipsEl.hidden = false;
        const chipsHtml = EDIT_FILTER_TAGS.filter((t) => activeTags.has(t.key))
          .map(
            (t) =>
              `<button type="button" class="editor-switch-chip${t.key === "flag" ? " is-flag" : ""}" data-remove-tag="${t.key}" title="移除筛选：${t.label}">${t.icon}<span>${t.label}</span>${ICON_CLEAR}</button>`,
          )
          .join("");
        listFilterChipsEl.innerHTML = `${chipsHtml}<button type="button" class="editor-switch-chip-reset" data-clear-tags>全部清除</button>`;
      }
    }

    if (!shown.length) {
      listItemsEl.innerHTML = `<div class="editor-switch-empty">${searchQuery ? "没有找到匹配的标点" : "当前筛选条件下没有标点"}</div>`;
      if (listPopoverOpen) {
        requestAnimationFrame(() => positionPopover(listPopover, listBtn));
      }
      return;
    }

    listItemsEl.innerHTML = shown
      .map((item) => {
        const isCurrent = item.id === state.editingId;
        const displayId = displayUmbrellaId ? displayUmbrellaId(item) : item.displayId || item.id;
        const title = localize ? localize(item.title) : item.title?.ja || item.title?.en || "";
        const dateStr = formatDateOnly(item.time || item.photoTime);
        const sub = [dateStr, item.locationText].filter(Boolean).join(" · ");
        const f = recordFeatureFlags(item, isVideoFile);
        const retainedUnflagged = retainedUnflaggedIds.has(item.id) && !f.flag;
        const badges = [];
        if (f.text) badges.push(`<span class="editor-switch-mini-ico" title="文本">${ICON_TEXT}</span>`);
        if (f.multi) badges.push(`<span class="editor-switch-mini-ico" title="多图">${ICON_MULTI}</span>`);
        if (f.illustration) badges.push(`<span class="editor-switch-mini-ico" title="插图">${ICON_ILLUSTRATION}</span>`);
        if (f.video) badges.push(`<span class="editor-switch-mini-ico" title="视频">${ICON_VIDEO}</span>`);
        if (f.flag) badges.push(`<span class="editor-switch-mini-ico is-flag" title="待改">${ICON_FLAG}</span>`);
        const thumbHtml = item.thumb
          ? `<img class="editor-switch-thumb" src="${escapeHtml(item.thumb)}" alt="" loading="lazy" decoding="async" />`
          : `<span class="editor-switch-thumb is-empty" aria-hidden="true"></span>`;
        return `<button type="button" class="editor-switch-row${isCurrent ? " is-current" : ""}${retainedUnflagged ? " is-unflagged" : ""}" data-switch-id="${escapeHtml(item.id)}">
          ${thumbHtml}
          <span class="editor-switch-row-text">
            <span class="editor-switch-row-main">
              <span class="editor-switch-row-id">${escapeHtml(displayId)}</span>
              ${title ? `<span class="editor-switch-row-title">${escapeHtml(title)}</span>` : ""}
              ${retainedUnflagged ? `<span class="editor-switch-row-note">已取消待改</span>` : ""}
            </span>
            ${sub ? `<span class="editor-switch-row-sub">${escapeHtml(sub)}</span>` : ""}
          </span>
          ${badges.length ? `<span class="editor-switch-row-badges">${badges.join("")}</span>` : ""}
        </button>`;
      })
      .join("");

    if (listPopoverOpen) {
      requestAnimationFrame(() => positionPopover(listPopover, listBtn));
    }
  }

  function syncActiveArchiveCard({ scroll = false } = {}) {
    const archiveRoot = document.getElementById("archive-view");
    if (!archiveRoot) return;
    archiveRoot.querySelectorAll(".photo-card.is-editing").forEach((el) => el.classList.remove("is-editing"));
    if (!isRecordOpen()) return;
    const card = archiveRoot.querySelector(`.photo-card[data-id="${CSS.escape(state.editingId)}"]`);
    if (card) {
      card.classList.add("is-editing");
      if (scroll && document.body.classList.contains("view-archive")) {
        card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
  }

  function syncBar() {
    const open = isRecordOpen();
    document.body.classList.toggle("editor-record-open", open);
    if (!barEl) return;
    barEl.hidden = !open;
    if (!open) {
      closePopovers();
      retainedUnflaggedIds.clear();
      syncActiveArchiveCard();
      return;
    }

    const queue = getQueue();
    const queueIds = queue.map((item) => item.id);
    const idx = queueIds.indexOf(state.editingId);
    const total = queueIds.length;

    if (countEl) {
      countEl.textContent = total === 0 ? "0 / 0" : idx === -1 ? `— / ${total}` : `${idx + 1} / ${total}`;
    }

    const prevDisabled = total === 0 || idx === 0;
    const nextDisabled = total === 0 || idx === total - 1;
    if (prevBtn) {
      prevBtn.disabled = prevDisabled;
      prevBtn.setAttribute("aria-disabled", String(prevDisabled));
    }
    if (nextBtn) {
      nextBtn.disabled = nextDisabled;
      nextBtn.setAttribute("aria-disabled", String(nextDisabled));
    }

    const hasFilters = activeTags.size > 0;
    filterBtn?.classList.toggle("is-active", hasFilters);
    if (filterBadgesEl) {
      if (!hasFilters) {
        filterBadgesEl.innerHTML = "";
        filterBadgesEl.hidden = true;
      } else {
        filterBadgesEl.hidden = false;
        filterBadgesEl.innerHTML = EDIT_FILTER_TAGS.filter((t) => activeTags.has(t.key))
          .map((t) => `<span class="editor-switch-active-ico${t.key === "flag" ? " is-flag" : ""}">${t.icon}</span>`)
          .join("");
      }
    }

    if (filterPopoverOpen) {
      renderFilterPopover();
    }
    if (listPopoverOpen) {
      renderListPopover();
    }
    syncActiveArchiveCard();
  }

  function navigateByStep(delta, { viaKeyboard = false } = {}) {
    if (!isRecordOpen()) return false;
    const queue = getQueue();
    const queueIds = queue.map((item) => item.id);
    if (!queueIds.length) {
      showEditorToast?.("当前筛选条件下没有可切换的标点");
      return false;
    }
    const { targetId, atBoundary } = stepRecordQueueId(queueIds, state.editingId, delta);
    if (atBoundary) {
      if (viaKeyboard) {
        showEditorToast?.(delta < 0 ? "已经是第一条了" : "已经是最后一条了");
      }
      return false;
    }
    if (!targetId) return false;
    closePopovers();
    openEditor(targetId, { centerMap: true, scrollArchiveCard: true });
    return true;
  }

  function toggleFilterTag(tag) {
    if (!EDIT_FILTER_TAGS.some((t) => t.key === tag)) return;
    if (activeTags.has(tag)) {
      activeTags.delete(tag);
    } else {
      activeTags.add(tag);
    }
    retainedUnflaggedIds.clear();
    syncBar();
    onFiltersChanged?.();
  }

  function clearFilters({ silent = false } = {}) {
    if (activeTags.size === 0) return;
    activeTags.clear();
    retainedUnflaggedIds.clear();
    syncBar();
    if (!silent) {
      onFiltersChanged?.();
    }
  }

  function onRecordFlagChanged(id, isFlagged) {
    if (!id) return;
    if (activeTags.has("flag") && !isFlagged) {
      retainedUnflaggedIds.add(id);
    } else {
      retainedUnflaggedIds.delete(id);
    }
    syncBar();
  }

  function setup() {
    const topbarLeft = document.getElementById("topbar-left");
    if (!topbarLeft || barEl) return;

    barEl = document.createElement("div");
    barEl.id = "editor-record-switcher";
    barEl.className = "editor-record-switcher";
    barEl.setAttribute("role", "toolbar");
    barEl.setAttribute("aria-label", "编辑标点筛选与快速切换");
    barEl.hidden = true;
    barEl.innerHTML = `
      <button type="button" class="topbar-pill-btn editor-switch-filter-btn" id="editor-switch-filter-btn" aria-expanded="false" aria-controls="editor-switch-filter-popover" title="按内容类型与待改筛选（可多选叠加）">
        <span class="editor-switch-btn-ico" aria-hidden="true">${ICON_FILTER}</span>
        <span class="editor-switch-filter-label">筛选</span>
        <span class="editor-switch-filter-badges" hidden aria-hidden="true"></span>
        <span class="editor-switch-caret" aria-hidden="true">${ICON_CHEVRON_DOWN}</span>
      </button>
      <div class="editor-switch-nav" role="group" aria-label="切换上下标点">
        <button type="button" class="topbar-pill-btn editor-switch-step" data-step="-1" aria-label="上一条" title="上一条 (Option + ←)">${ICON_CHEVRON_LEFT}</button>
        <button type="button" class="topbar-pill-btn editor-switch-progress" id="editor-switch-list-btn" aria-expanded="false" aria-controls="editor-switch-list-popover" title="展开时间序标点列表与快捷搜索">
          <span class="editor-switch-count">0 / 0</span>
          <span class="editor-switch-caret" aria-hidden="true">${ICON_CHEVRON_DOWN}</span>
        </button>
        <button type="button" class="topbar-pill-btn editor-switch-step" data-step="1" aria-label="下一条" title="下一条 (Option + →)">${ICON_CHEVRON_RIGHT}</button>
      </div>
    `;
    topbarLeft.prepend(barEl);

    filterBtn = barEl.querySelector("#editor-switch-filter-btn");
    filterBadgesEl = barEl.querySelector(".editor-switch-filter-badges");
    prevBtn = barEl.querySelector('[data-step="-1"]');
    nextBtn = barEl.querySelector('[data-step="1"]');
    listBtn = barEl.querySelector("#editor-switch-list-btn");
    countEl = barEl.querySelector(".editor-switch-count");

    filterPopover = document.createElement("div");
    filterPopover.id = "editor-switch-filter-popover";
    filterPopover.className = "editor-switch-popover editor-switch-filter-popover";
    filterPopover.hidden = true;
    filterPopover.innerHTML = `
      <div class="editor-switch-pop-head">
        <span class="editor-switch-pop-title">编辑筛选</span>
        <button type="button" class="editor-switch-pop-clear" hidden>清空</button>
      </div>
      <div class="editor-switch-filter-options" role="group" aria-label="编辑筛选条件"></div>
      <div class="editor-switch-pop-foot"></div>
    `;
    document.body.appendChild(filterPopover);
    filterOptionsEl = filterPopover.querySelector(".editor-switch-filter-options");
    filterClearBtn = filterPopover.querySelector(".editor-switch-pop-clear");
    filterSummaryEl = filterPopover.querySelector(".editor-switch-pop-foot");

    listPopover = document.createElement("div");
    listPopover.id = "editor-switch-list-popover";
    listPopover.className = "editor-switch-popover editor-switch-list-popover";
    listPopover.hidden = true;
    listPopover.innerHTML = `
      <div class="editor-switch-search-wrap">
        <span class="editor-switch-search-ico" aria-hidden="true">${ICON_SEARCH}</span>
        <input type="search" class="editor-switch-search-input" placeholder="搜索编号、标题或地点…" autocomplete="off" spellcheck="false" />
        <button type="button" class="editor-switch-search-clear" aria-label="清空搜索" hidden>${ICON_CLEAR}</button>
      </div>
      <div class="editor-switch-chips" hidden></div>
      <div class="editor-switch-list" role="group" aria-label="按时间从新到旧排序的标点列表"></div>
    `;
    document.body.appendChild(listPopover);
    listSearchInput = listPopover.querySelector(".editor-switch-search-input");
    listSearchClearBtn = listPopover.querySelector(".editor-switch-search-clear");
    listFilterChipsEl = listPopover.querySelector(".editor-switch-chips");
    listItemsEl = listPopover.querySelector(".editor-switch-list");

    filterBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      openFilterPopover();
    });
    listBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      openListPopover();
    });
    prevBtn.addEventListener("click", () => navigateByStep(-1));
    nextBtn.addEventListener("click", () => navigateByStep(1));

    filterClearBtn.addEventListener("click", () => clearFilters());
    filterOptionsEl.addEventListener("click", (event) => {
      const btn = event.target.closest?.("[data-filter-tag]");
      if (btn) toggleFilterTag(btn.dataset.filterTag);
    });

    listSearchInput.addEventListener("input", () => {
      searchQuery = listSearchInput.value;
      renderListPopover();
    });
    listSearchInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        const first = listItemsEl?.querySelector("[data-switch-id]");
        if (first?.dataset.switchId) {
          event.preventDefault();
          closePopovers();
          openEditor(first.dataset.switchId, { centerMap: true, scrollArchiveCard: true });
        }
      }
    });
    listSearchClearBtn.addEventListener("click", () => {
      searchQuery = "";
      listSearchInput.value = "";
      renderListPopover();
      listSearchInput.focus();
    });
    listFilterChipsEl.addEventListener("click", (event) => {
      if (event.target.closest?.("[data-clear-tags]")) {
        clearFilters();
        return;
      }
      const btn = event.target.closest?.("[data-remove-tag]");
      if (btn) toggleFilterTag(btn.dataset.removeTag);
    });
    listItemsEl.addEventListener("click", (event) => {
      const row = event.target.closest?.("[data-switch-id]");
      if (!row?.dataset.switchId) return;
      closePopovers();
      openEditor(row.dataset.switchId, { centerMap: true, scrollArchiveCard: true });
    });

    document.addEventListener("click", (event) => {
      if (!isPopoverOpen()) return;
      if (
        event.target.closest?.("#editor-record-switcher") ||
        event.target.closest?.("#editor-switch-filter-popover") ||
        event.target.closest?.("#editor-switch-list-popover")
      ) {
        return;
      }
      closePopovers();
    });

    window.addEventListener("resize", () => {
      if (filterPopoverOpen) positionPopover(filterPopover, filterBtn);
      if (listPopoverOpen) positionPopover(listPopover, listBtn);
    });
  }

  return {
    setup,
    syncBar,
    syncActiveArchiveCard,
    filterArchiveItems,
    navigateByStep,
    onRecordFlagChanged,
    closePopovers,
    clearFilters,
    isPopoverOpen,
    hasActiveFilters: () => activeTags.size > 0,
  };
}
