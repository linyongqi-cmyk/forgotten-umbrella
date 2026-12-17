// ---- Archive 档案页分组、卡片与 Place 树渲染模块（从 app.js 拆出） ------------
import { UI_TEXT, splitTextParagraphs } from "./ui-constants.mjs";
import { escapeHtml, groupByPlace, sortByTime } from "./record-format.mjs";

export function renderChevronIcon(expanded) {
  const path = expanded ? "m18 15-6-6-6 6" : "m6 9 6 6 6-6";
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${path}" /></svg>`;
}

export function createArchiveRenderer({
  state,
  els,
  getTexts,
  renderStats,
  isMobileSheet,
  isMobileViewport,
  localize,
  renderCopyParagraph,
  syncArchiveControls,
  archiveTapHintText,
  isVideoFile,
  displayUmbrellaId,
  parseLooseDateParts,
  looseDateKey,
  renderContributedArchive,
}) {
  function renderArchive() {
    if (!els.archiveContent) {
      return;
    }
    const mode = state.archiveMode;
    // Stats(投稿) 渲染进 #contributed-content，复用它已有的总览/排序处理器；
    // 其余渲染进 #archive-content。两个面板互斥显示。
    const useContributed = mode === "statsContrib";
    els.archiveContent.hidden = useContributed;
    if (els.contributedContent) {
      els.contributedContent.hidden = !useContributed;
    }
    syncArchiveControls();

    if (useContributed) {
      renderArchiveSecondary([]);
      updateArchiveModeIntro(document.getElementById("archive-mode-intro"), mode, false);
      state.contributedMode = "stats";
      renderContributedArchive();
      return;
    }

    els.archiveContent.classList.remove("is-mobile-place");

    // Type / Stats(FW) 只看 fieldwork（作者自己拍的）。
    const fieldwork = state.umbrellas.filter((item) => item.submissionType !== "contributed");
    renderArchiveSecondary(fieldwork);

    const toolbarEl = document.getElementById("archive-own-toolbar");
    const wasTypeLayout = Boolean(toolbarEl?.classList.contains("is-type-layout"));
    const prevToolbarHeight = wasTypeLayout && mode === "type" ? toolbarEl.getBoundingClientRect().height : 0;
    toolbarEl?.classList.toggle("is-type-layout", mode === "type");

    const modeIntroEl = document.getElementById("archive-mode-intro");
    const typeDescChanged = updateArchiveModeIntro(modeIntroEl, mode, wasTypeLayout);

    if (mode === "statsFw") {
      renderStats();
      return;
    }

    if (mode === "type") {
      const sorted = sortArchiveItems(filterArchiveItems(fieldwork));
      els.archiveContent.innerHTML = `
        <div class="photo-grid${typeDescChanged ? " is-type-entering" : ""}">
          ${sorted.map((item) => renderPhotoCard(item)).join("")}
        </div>
      `;
      syncTypeDescUnifiedWidth();
      if (typeDescChanged && toolbarEl && prevToolbarHeight > 0) {
        animateTypeToolbarHeight(toolbarEl, prevToolbarHeight);
        const descEl = modeIntroEl?.querySelector(".archive-type-desc");
        if (descEl) descEl.classList.add("is-type-entering");
      }
      return;
    }

    // Time / Place 合并 fieldwork + contributed。
    const merged = state.umbrellas.slice();

    if (mode === "time") {
      const groups = groupMergedByMonth(merged, state.archiveOrder);
      els.archiveContent.innerHTML = groups.map((group) => renderArchivePlainGroup(group, "merged-time")).join("");
      bindArchivePlainGroupToggles(els.archiveContent, renderArchive);
      return;
    }

    // place（合并进完整层级）
    const groups = groupByPlace(merged);
    const mobilePlace = isMobileSheet();
    els.archiveContent.classList.toggle("is-mobile-place", mobilePlace);
    if (!mobilePlace) {
      renderArchivePlaceDesktop(groups, {
        root: els.archiveContent,
        selectedKeyName: "archivePlaceSelectedKey",
        collapsedKeyName: "archivePlaceCollapsedKeys",
        renderAgain: renderArchive,
      });
      return;
    }
    els.archiveContent.innerHTML = groups.map((group) => renderMobilePlaceGroup(group)).join("");
    bindMobilePlaceGroupToggles(els.archiveContent, renderArchive);
  }

  function renderStatsIntroHtml(text) {
    const introJustify = state.lang === "ja" ? " is-justify" : "";
    const paras = splitTextParagraphs(text);
    return paras.map((p) => `<p class="stats-intro${introJustify}">${renderCopyParagraph(p)}</p>`).join("");
  }

  function updateArchiveModeIntro(modeIntroEl, mode, wasTypeLayout) {
    if (!modeIntroEl) return false;
    let html = "";
    if (mode === "statsFw" || mode === "statsContrib") {
      const intro = getTexts().statsIntro[state.lang] || getTexts().statsIntro.ja || getTexts().statsIntro.en || "";
      html = renderStatsIntroHtml(intro);
    } else if (mode === "time") {
      const tpl = getTexts().timeIntro?.[state.lang] || getTexts().timeIntro?.ja || getTexts().timeIntro?.en || "";
      const range = getArchiveTimeRange(state.umbrellas);
      const intro = tpl
        .replace("{earliest}", range.earliest)
        .replace("{latest}", range.latest)
        .replace("{count}", String(state.umbrellas.length));
      html = renderStatsIntroHtml(intro);
    } else if (mode === "type") {
      const desc = state.archiveSubfilter === "all"
        ? getTexts().typeAllIntro
        : getTexts().typeDescriptions[state.archiveSubfilter];
      html = renderTypeIntro(desc);
    }
    const typeDescChanged = mode === "type" && wasTypeLayout && modeIntroEl.innerHTML !== html;
    modeIntroEl.innerHTML = html;
    modeIntroEl.hidden = !html;
    return typeDescChanged;
  }

  // 类型说明文渲染（all 总说明 / 单个 type 说明共用）。日语两端对齐、英语左对齐。
  function renderTypeIntro(desc) {
    const raw = desc ? desc[state.lang] || desc.ja || desc.en || [] : [];
    const paras = splitTextParagraphs(raw);
    if (!paras.length) {
      return "";
    }
    const justifyClass = state.lang === "ja" ? " is-justify" : "";
    return `<div class="archive-type-desc${justifyClass}">${paras.map((p) => `<p>${renderCopyParagraph(p)}</p>`).join("")}</div>`;
  }

  // 方案1：切换 type 时平滑过渡顶部工具区高度（避免下方照片网格瞬间上下跳位），支持快速连点打断。
  let typeToolbarHeightTimer = 0;
  function animateTypeToolbarHeight(toolbarEl, prevHeight) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    if (typeToolbarHeightTimer) {
      clearTimeout(typeToolbarHeightTimer);
      typeToolbarHeightTimer = 0;
    }
    toolbarEl.style.transition = "none";
    toolbarEl.style.height = "auto";
    const nextHeight = toolbarEl.getBoundingClientRect().height;
    if (Math.abs(nextHeight - prevHeight) <= 1) {
      toolbarEl.style.height = "";
      toolbarEl.style.transition = "";
      toolbarEl.style.overflow = "";
      return;
    }
    toolbarEl.style.height = `${prevHeight}px`;
    toolbarEl.style.overflow = "hidden";
    void toolbarEl.offsetHeight;
    toolbarEl.style.transition = "height 240ms cubic-bezier(0.23, 1, 0.32, 1)";
    toolbarEl.style.height = `${nextHeight}px`;
    typeToolbarHeightTimer = setTimeout(() => {
      toolbarEl.style.height = "";
      toolbarEl.style.transition = "";
      toolbarEl.style.overflow = "";
      typeToolbarHeightTimer = 0;
    }, 260);
  }

  // 方案1：实测左侧筛选栏高度，二分反推当前语言下所有 type 说明都能不超过该高度的最小统一宽度。
  let lastTypeDescMeasureKey = "";
  function syncTypeDescUnifiedWidth(force = false) {
    const toolbarEl = document.getElementById("archive-own-toolbar");
    const modeIntroEl = document.getElementById("archive-mode-intro");
    if (!toolbarEl || !modeIntroEl || !els.archiveSecondary || !toolbarEl.classList.contains("is-type-layout")) {
      return;
    }
    if (isMobileViewport()) {
      toolbarEl.style.removeProperty("--type-desc-width");
      lastTypeDescMeasureKey = "";
      return;
    }
    const filterHeight = Math.floor(els.archiveSecondary.getBoundingClientRect().height);
    const availWidth = Math.floor(modeIntroEl.getBoundingClientRect().width);
    if (filterHeight <= 0 || availWidth <= 0) return;

    const key = `${state.lang}|${filterHeight}|${availWidth}`;
    if (!force && key === lastTypeDescMeasureKey) return;

    const allDescs = [getTexts().typeAllIntro, ...Object.values(getTexts().typeDescriptions || {})]
      .map((d) => {
        const paras = splitTextParagraphs(d ? d[state.lang] || d.ja || d.en || [] : []);
        return paras.length ? paras : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.join("").length - a.join("").length);

    if (!allDescs.length) return;

    const probe = document.createElement("div");
    probe.className = `archive-type-desc${state.lang === "ja" ? " is-justify" : ""}`;
    probe.style.cssText = "position:absolute;top:0;left:0;visibility:hidden;pointer-events:none;max-width:none;";
    const prevPos = modeIntroEl.style.position;
    if (getComputedStyle(modeIntroEl).position === "static") {
      modeIntroEl.style.position = "relative";
    }
    modeIntroEl.appendChild(probe);

    const htmlList = allDescs.map((paras) => paras.map((p) => `<p>${renderCopyParagraph(p)}</p>`).join(""));
    const fits = (w) => {
      probe.style.width = `${w}px`;
      for (const html of htmlList) {
        probe.innerHTML = html;
        if (probe.getBoundingClientRect().height > filterHeight + 1) {
          return false;
        }
      }
      return true;
    };

    let lo = Math.min(260, availWidth);
    let hi = availWidth;
    let best = hi;
    if (fits(lo)) {
      best = lo;
    } else if (fits(hi)) {
      while (hi - lo > 4) {
        const mid = Math.floor((lo + hi) / 2);
        if (fits(mid)) {
          best = mid;
          hi = mid;
        } else {
          lo = mid;
        }
      }
      best = Math.min(availWidth, best + 4);
    }

    probe.remove();
    modeIntroEl.style.position = prevPos;
    toolbarEl.style.setProperty("--type-desc-width", `${best}px`);
    lastTypeDescMeasureKey = key;
  }

  window.addEventListener("resize", () => {
    if (state.archiveMode === "type" && document.body.classList.contains("view-archive")) {
      syncTypeDescUnifiedWidth();
    }
  });
  document.fonts?.ready?.then(() => {
    if (state.archiveMode === "type" && document.body.classList.contains("view-archive")) {
      syncTypeDescUnifiedWidth(true);
    }
  });

  // 时间页引言用：扫描全部记录，找出最早与最新日期（优先 YYYY/MM/DD，缺失则降级为 YYYY/MM 或 YYYY）。
  function getArchiveTimeRange(items) {
    const parsed = [];
    for (const item of items || []) {
      const raw = String(item.time || item.photoTime || "").trim();
      if (!raw) continue;
      const m = raw.match(/(\d{4})(?:[\/.\-年](\d{1,2})(?:[\/.\-月](\d{1,2}))?)?/);
      if (!m) continue;
      const y = Number(m[1]);
      const mo = m[2] ? Number(m[2]) : null;
      const d = m[3] ? Number(m[3]) : null;
      if (!Number.isFinite(y) || y < 2000 || y > 2100) continue;
      const pad2 = (n) => String(n).padStart(2, "0");
      const label = d != null ? `${y}/${pad2(mo)}/${pad2(d)}` : mo != null ? `${y}/${pad2(mo)}` : String(y);
      const sortKey = y * 10000 + (mo ?? 0) * 100 + (d ?? 0);
      parsed.push({ sortKey, label });
    }
    if (!parsed.length) return { earliest: "—", latest: "—" };
    parsed.sort((a, b) => a.sortKey - b.sortKey);
    return { earliest: parsed[0].label, latest: parsed[parsed.length - 1].label };
  }

  // 任务6：Time 合并分组 —— fieldwork(ISO time) 和 contributed(宽松 time) 用同一个
  // 宽松解析器分月；解析不出时间的统一落到底部「unknown」组（用户决定2）。
  function groupMergedByMonth(items, order = "desc") {
    const groups = new Map();
    items.forEach((item) => {
      const parts = parseLooseDateParts(item.time || item.photoTime);
      const sortKey = parts ? `${parts.y}-${String(parts.mo).padStart(2, "0")}` : "unknown";
      const label = parts ? `${parts.y}/${String(parts.mo).padStart(2, "0")}` : "unknown";
      if (!groups.has(sortKey)) {
        groups.set(sortKey, { key: `mt-${sortKey}`, sortKey, label, items: [] });
      }
      groups.get(sortKey).items.push(item);
    });
    const arr = Array.from(groups.values());
    // unknown 永远排在最底部；其余按年月升/降序。
    arr.sort((a, b) => {
      if (a.sortKey === "unknown") return 1;
      if (b.sortKey === "unknown") return -1;
      return order === "asc" ? a.sortKey.localeCompare(b.sortKey) : b.sortKey.localeCompare(a.sortKey);
    });
    // 组内也按时间同向排序（unknown 组内保持原顺序）。
    arr.forEach((group) => {
      if (group.sortKey === "unknown") return;
      group.items.sort((a, b) => {
        const ka = looseDateKey(a.time || a.photoTime);
        const kb = looseDateKey(b.time || b.photoTime);
        return order === "asc" ? ka - kb : kb - ka;
      });
    });
    return arr;
  }

  function bindMobilePlaceGroupToggles(root, renderAgain) {
    root.querySelectorAll("[data-place-group-toggle]").forEach((button) => {
      button.addEventListener("click", () => {
        const key = button.dataset.placeGroupToggle;
        if (state.archiveOpenPlaceGroups.has(key)) {
          state.archiveOpenPlaceGroups.delete(key);
        } else {
          state.archiveOpenPlaceGroups.add(key);
        }
        renderAgain();
      });
    });
  }

  function bindArchivePlainGroupToggles(root, renderAgain) {
    root.querySelectorAll("[data-plain-group-toggle]").forEach((button) => {
      button.addEventListener("click", () => {
        const key = button.dataset.plainGroupToggle;
        if (state.archiveCollapsedGroups.has(key)) {
          state.archiveCollapsedGroups.delete(key);
        } else {
          state.archiveCollapsedGroups.add(key);
        }
        renderAgain();
      });
    });
  }

  function renderArchivePlaceDesktop(groups, options = {}) {
    const root = options.root || els.archiveContent;
    const selectedKeyName = options.selectedKeyName || "archivePlaceSelectedKey";
    const renderAgain = options.renderAgain || renderArchive;
    const orderedGroups = sortPlaceGroups(groups);
    const allGroup = {
      key: "all",
      label: "All",
      items: flattenPlaceGroups(orderedGroups),
    };
    const selected =
      state[selectedKeyName] === "all"
        ? allGroup
        : findPlaceGroupByKey(orderedGroups, state[selectedKeyName]) || allGroup;
    if (selected) {
      state[selectedKeyName] = selected.key;
    }
    // 右侧网格 HTML（选中「全部」时是分组网格，否则是单个地点网格）。
    const gridHTML = (sel) =>
      sel?.key === "all"
        ? renderArchivePlaceAllGrid(orderedGroups)
        : sel
          ? `
            <div class="archive-place-grid-head">
              <h3>${escapeHtml(sel.label)}</h3>
              <p>${sel.items.length} item</p>
            </div>
            <div class="photo-grid">${sel.items.map((item) => renderPhotoCard(item)).join("")}</div>
          `
          : "";
    const html = `
      <div class="archive-place-desktop ${orderedGroups.every((group) => !group.children?.length) ? "is-flat-tree" : ""}">
        <aside class="archive-place-tree" aria-label="place hierarchy">
          ${renderArchivePlaceTreeRow(allGroup, selected?.key, 0)}
          ${orderedGroups.map((group) => renderArchivePlaceTreeRow(group, selected?.key, 0)).join("")}
        </aside>
        <section class="archive-place-grid" aria-label="place records">
          ${gridHTML(selected)}
        </section>
      </div>
    `;
    if (options.append) {
      root.insertAdjacentHTML("beforeend", html);
    } else {
      root.innerHTML = html;
    }
    // 点地点筛选时只替换右侧网格 + 更新左侧高亮，不整块重渲染——否则
    // sticky 的地址树会重建、滚动条与页面都被顶回顶部（用户反馈的 bug）。
    const desktopRoot = root.querySelector(".archive-place-desktop");
    const gridSection = desktopRoot?.querySelector(".archive-place-grid");
    const syncPlaceTreeExpansion = (activeKey, toggleKey = "") => {
      if (!desktopRoot) return;
      const ancestorKeys = new Set();
      if (activeKey && activeKey !== "all") {
        // Expand the active node itself (if it has children) and all of its ancestors.
        let cur = desktopRoot.querySelector(`.archive-place-tree-row[data-row-key="${CSS.escape(activeKey)}"]`);
        while (cur) {
          const k = cur.dataset.rowKey;
          if (k) ancestorKeys.add(k);
          const parentBox = cur.parentElement?.closest?.(".archive-place-tree-children");
          cur = parentBox
            ? desktopRoot.querySelector(`.archive-place-tree-row[data-row-key="${CSS.escape(parentBox.dataset.childrenOf || "")}"]`)
            : null;
        }
      }
      desktopRoot.querySelectorAll(".archive-place-tree-children").forEach((box) => {
        const ownerKey = box.dataset.childrenOf || "";
        let isOpen;
        if (toggleKey && ownerKey === toggleKey) {
          isOpen = !box.classList.contains("is-open");
        } else {
          isOpen = ancestorKeys.has(ownerKey);
        }
        box.classList.toggle("is-open", isOpen);
        box.setAttribute("aria-hidden", String(!isOpen));
        if ("inert" in box) box.inert = !isOpen;
        const ownerRow = desktopRoot.querySelector(`.archive-place-tree-row[data-row-key="${CSS.escape(ownerKey)}"]`);
        ownerRow?.classList.toggle("is-expanded", isOpen);
      });
    };

    syncPlaceTreeExpansion(selected?.key);

    desktopRoot?.querySelectorAll("[data-place-desktop-key]").forEach((button) => {
      button.addEventListener("click", () => {
        const key = button.dataset.placeDesktopKey;
        const isSame = state[selectedKeyName] === key;
        if (isSame) {
          if (key !== "all") syncPlaceTreeExpansion(key, key);
          return;
        }
        state[selectedKeyName] = key;
        const nextSelected =
          key === "all" ? allGroup : findPlaceGroupByKey(orderedGroups, key) || allGroup;
        if (gridSection) {
          gridSection.innerHTML = gridHTML(nextSelected);
          gridSection.scrollTop = 0;
        }
        desktopRoot.querySelectorAll(".archive-place-tree-row").forEach((row) => {
          const select = row.querySelector(".archive-place-tree-select");
          const active = select.dataset.placeDesktopKey === key;
          row.classList.toggle("is-active", active);
          select.setAttribute("aria-pressed", String(active));
        });
        syncPlaceTreeExpansion(key);
      });
    });
  }

  function renderArchivePlaceTreeRow(group, selectedKey, depth) {
    const active = group.key === selectedKey;
    const children = group.children || [];
    const childrenHtml = children.length
      ? `<div class="archive-place-tree-children" data-children-of="${escapeHtml(group.key)}" aria-hidden="true"><div class="archive-place-tree-children-inner">${children
          .map((child) => renderArchivePlaceTreeRow(child, selectedKey, depth + 1))
          .join("")}</div></div>`
      : "";
    return `
      <div class="archive-place-tree-row ${active ? "is-active" : ""}" data-row-key="${escapeHtml(group.key)}" data-depth="${depth}" style="--tree-depth:${depth}">
        <button class="archive-place-tree-select" data-place-desktop-key="${escapeHtml(group.key)}" type="button" aria-pressed="${active}">
          <span class="archive-place-tree-label">${escapeHtml(group.label)}</span>
          <span class="archive-place-tree-count">${group.items.length}</span>
        </button>
      </div>
      ${childrenHtml}
    `;
  }

  function renderArchivePlaceAllGrid(groups) {
    return groups
      .map(
        (group) => `
          <section class="archive-place-all-group">
            <div class="archive-place-grid-head">
              <h3>${escapeHtml(group.label)}</h3>
              <p>${group.items.length} item</p>
            </div>
            <div class="photo-grid">${group.items.map((item) => renderPhotoCard(item)).join("")}</div>
          </section>
        `,
      )
      .join("");
  }

  function placeGroupSortValue(label) {
    const order = ["Kyoto", "Chiba", "Tokyo"];
    const index = order.indexOf(label);
    if (index >= 0) return index;
    if (label === "Overseas") return 9000;
    if (label === "Unknown") return 9001;
    return 100 + String(label || "").localeCompare("~~~");
  }

  function sortPlaceGroups(groups) {
    return groups
      .map((group) => ({
        ...group,
        children: group.children ? sortPlaceGroups(group.children) : group.children,
      }))
      .sort(
        (a, b) =>
          placeGroupSortValue(a.label) - placeGroupSortValue(b.label) ||
          b.items.length - a.items.length ||
          String(a.label).localeCompare(String(b.label)),
      );
  }

  function flattenPlaceGroups(groups) {
    const seen = new Set();
    const items = [];
    const visit = (group) => {
      group.items.forEach((item) => {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          items.push(item);
        }
      });
    };
    groups.forEach(visit);
    return items;
  }

  function findPlaceGroupByKey(groups, key) {
    if (!key) return null;
    for (const group of groups) {
      if (group.key === key) return group;
      const child = findPlaceGroupByKey(group.children || [], key);
      if (child) return child;
    }
    return null;
  }

  function firstPlaceGroup(groups) {
    const first = groups[0];
    if (!first) return null;
    return first.children?.length ? firstPlaceGroup(first.children) : first;
  }

  function renderArchiveSecondary(items) {
    if (!els.archiveSecondary) {
      return;
    }

    if (state.archiveStatsCompact && (state.archiveMode === "statsFw" || state.archiveMode === "statsContrib")) {
      const statsOptions = [
        { mode: "statsFw", label: UI_TEXT.statsScopeOwn[state.lang] || "Fieldwork" },
        { mode: "statsContrib", label: UI_TEXT.statsScopeContributed[state.lang] || "Contributed" },
      ];
      els.archiveSecondary.hidden = false;
      els.archiveSecondary.innerHTML = statsOptions
        .map(
          (option) => `
            <button class="archive-subcontrol ${option.mode === state.archiveMode ? "is-active" : ""}" data-archive-stats-sub="${option.mode}" type="button" aria-pressed="${option.mode === state.archiveMode}">
              ${option.label}
            </button>
          `,
        )
        .join("");
      return;
    }

    if (state.archiveMode === "time") {
      const timeOptions = [
        {
          order: "desc",
          label: state.lang === "ja" ? "新しい順" : "Newest",
          icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg>',
        },
        {
          order: "asc",
          label: state.lang === "ja" ? "古い順" : "Oldest",
          icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg>',
        },
      ];
      els.archiveSecondary.hidden = false;
      els.archiveSecondary.innerHTML = timeOptions
        .map(
          (option) => `
            <button class="archive-subcontrol has-sort-ico ${option.order === state.archiveOrder ? "is-active" : ""}" data-archive-time-order="${option.order}" type="button" aria-pressed="${option.order === state.archiveOrder}">
              <span>${option.label}</span>${option.icon}
            </button>
          `,
        )
        .join("");
      return;
    }

    if (state.archiveMode !== "type") {
      els.archiveSecondary.hidden = true;
      els.archiveSecondary.replaceChildren();
      return;
    }

    const field = "type";
    const counts = countByField(items, field);
    const options = [
      { key: "all", name: "All", count: items.length },
      ...Array.from(counts.entries()).map(([key, count]) => ({ key, name: key, count })),
    ];

    els.archiveSecondary.hidden = false;
    els.archiveSecondary.innerHTML = options
      .map(
        (option) => `
          <button class="archive-subcontrol ${option.key === state.archiveSubfilter ? "is-active" : ""}" data-archive-subfilter="${option.key}" type="button">
            <span class="archive-type-filter-label">${escapeHtml(option.name)}</span>
            <span class="archive-type-filter-count">${option.count}</span>
          </button>
        `,
      )
      .join("");
  }

  function filterArchiveItems(items) {
    if (state.archiveMode !== "type" || state.archiveSubfilter === "all") {
      return items;
    }

    return items.filter((item) => item.type === state.archiveSubfilter);
  }

  function sortArchiveItems(items) {
    if (state.archiveMode === "time") {
      return sortByTime(items, state.archiveOrder);
    }

    if (state.archiveMode === "type") {
      return sortByCount(items, "type");
    }

    if (state.archiveMode === "place") {
      return sortByCount(items, "prefecture");
    }

    return [...items];
  }

  function sortByCount(items, field) {
    const counts = countByField(items, field);
    return items.toSorted((a, b) => {
      const countDelta = counts.get(b[field]) - counts.get(a[field]);
      if (countDelta !== 0) {
        return countDelta;
      }
      return String(a[field]).localeCompare(String(b[field]));
    });
  }

  function countByField(items, field) {
    const counts = new Map();
    items.forEach((item) => counts.set(item[field], (counts.get(item[field]) ?? 0) + 1));
    return new Map([...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
  }

  function renderArchivePlainGroup(group, scope = "archive") {
    const collapseKey = `${scope}:${group.key}`;
    const collapsed = state.archiveCollapsedGroups.has(collapseKey);
    return `
      <section class="archive-plain-group ${collapsed ? "is-collapsed" : ""}" data-group-key="${group.key}">
        <div class="archive-plain-group-header">
          <div>
            <h3>${group.label}</h3>
            <p>${group.items.length} item</p>
          </div>
          <button class="archive-plain-group-toggle" type="button" data-plain-group-toggle="${escapeHtml(collapseKey)}" aria-label="${collapsed ? "expand" : "collapse"}" aria-expanded="${!collapsed}">
            ${renderChevronIcon(!collapsed)}
          </button>
        </div>
        <div class="archive-plain-group-body">
          <div class="photo-grid">${group.items.map((item) => renderPhotoCard(item)).join("")}</div>
        </div>
      </section>
    `;
  }

  function renderArchiveGroup(group) {
    const collapsed = state.archiveCollapsedGroups.has(group.key);
    return `
      <section class="archive-group ${collapsed ? "is-collapsed" : ""}" data-group-key="${group.key}">
        <div class="archive-group-header">
          <div>
            <h3>${group.label}</h3>
            <p>${group.items.length} item</p>
          </div>
          <button class="archive-group-toggle" type="button" data-group-toggle="${group.key}" aria-label="${collapsed ? "expand" : "collapse"}">
            ${renderChevronIcon(!collapsed)}
          </button>
        </div>
        <div class="archive-group-body">
          ${group.children ? group.children.map((child) => renderArchiveGroup(child)).join("") : `<div class="photo-grid">${group.items.map((item) => renderPhotoCard(item)).join("")}</div>`}
        </div>
      </section>
    `;
  }

  function renderMobilePlaceGroup(group) {
    return buildMobilePlaceGroup(group).html;
  }

  function buildMobilePlaceGroup(group) {
    const open = state.archiveOpenPlaceGroups.has(group.key);
    const hasChildren = Array.isArray(group.children) && group.children.length > 0;
    const childNodes = hasChildren ? group.children.map((child) => buildMobilePlaceGroup(child)) : [];
    const childPreviewIds = new Set(childNodes.flatMap((child) => child.previewIds));
    const previewItems = pickPlacePreviewItems(group.items, group.key, childPreviewIds);
    const previewIds = previewItems.map((item) => item.id);
    const previews = previewItems.map((item) => renderPlacePreviewThumb(item)).join("");
    const body = hasChildren
      ? childNodes.map((child) => child.html).join("")
      : `<div class="photo-grid">${group.items.map((item) => renderPhotoCard(item)).join("")}</div>`;
    return {
      previewIds,
      html: `
      <section class="archive-place-node ${open ? "is-open" : ""}" data-place-group-key="${escapeHtml(group.key)}">
        <button class="archive-place-row" type="button" data-place-group-toggle="${escapeHtml(group.key)}" aria-expanded="${open}">
          <span class="archive-place-main">
            <span class="archive-place-title">${escapeHtml(group.label)}</span>
            <span class="archive-place-count">${group.items.length} item</span>
          </span>
          <span class="archive-place-preview" aria-hidden="true">${previews}</span>
          ${renderChevronIcon(open)}
        </button>
        <div class="archive-place-body">
          ${body}
        </div>
      </section>
    `,
    };
  }

  function renderPlacePreviewThumb(item) {
    const media = item.media?.[0];
    const src = media?.thumb || media?.src || item.image || "";
    return src ? `<img src="${escapeHtml(src)}" alt="" loading="lazy" />` : "<span></span>";
  }

  function stableHash(value) {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i += 1) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function pickPlacePreviewItems(items, key, excludedIds = new Set()) {
    const ranked = items.toSorted((a, b) => {
      const aHash = stableHash(`${key}:${a.id}`);
      const bHash = stableHash(`${key}:${b.id}`);
      return aHash - bHash || a.id.localeCompare(b.id);
    });
    const picked = ranked.filter((item) => !excludedIds.has(item.id)).slice(0, 3);
    if (picked.length >= 3) {
      return picked;
    }
    for (const item of ranked) {
      if (picked.some((pickedItem) => pickedItem.id === item.id)) continue;
      picked.push(item);
      if (picked.length >= 3) break;
    }
    return picked;
  }

  // Small inline logos shown on the corner of an archive card.
  // 卡片角标图标（Lucide）：多图 images / 插图 pencil-sparkles / 有文本 letter-text / 有视频 video。
  const CARD_ICON_MULTI =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 11-1.296-1.296a2.4 2.4 0 0 0-3.408 0L11 16"/><path d="M4 8a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2"/><circle cx="13" cy="7" r="1" fill="currentColor"/><rect x="8" y="2" width="14" height="14" rx="2"/></svg>';
  const CARD_ICON_ILLUSTRATION =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3H8"/><path d="m15.007 5.008 3.987 3.986"/><path d="M20 15v4"/><path d="M21.174 6.813a2.82 2.82 0 0 0-3.986-3.987L3.842 16.175a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="M22 17h-4"/><path d="M4 5v4"/><path d="M6 7H2"/><path d="M9 2v2"/></svg>';
  const CARD_ICON_TEXT =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5h6"/><path d="M15 12h6"/><path d="M3 19h18"/><path d="m3 12 3.553-7.724a.5.5 0 0 1 .894 0L11 12"/><path d="M3.92 10h6.16"/></svg>';
  // 用户: shown on a card's bottom-right corner when the record has a video.
  const CARD_ICON_VIDEO =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/></svg>';

  // A record "has text" if any of its content blocks is a non-empty paragraph or
  // dialogue (blocks store {ja,en}); fall back to the legacy joined story string.
  function recordHasText(item) {
    const blocks = Array.isArray(item.blocks) ? item.blocks : [];
    const hasBlockText = blocks.some((b) => {
      if (b?.type !== "text" && b?.type !== "dialogue") {
        return false;
      }
      return b.text && typeof b.text === "object"
        ? Boolean(String(b.text.ja || "").trim() || String(b.text.en || "").trim())
        : Boolean(String(b.text || "").trim());
    });
    return hasBlockText || Boolean((item.story || "").trim());
  }

  // Archive card: just the photo + id(+title) and corner logos. No address/time/
  // status/colour text (that lives on the detail page now).
  function renderPhotoCard(item) {
    const media = item.media || [];
    const extraPhotos = media.filter((m) => m.role !== "primary" && !isVideoFile(m.file) && m.showBorder !== false).length;
    const hasIllustration = media.some((m) => m.role !== "primary" && !isVideoFile(m.file) && m.showBorder === false);

    const lang = state.lang === "en" ? "en" : "ja";
    const badges = [];
    if (extraPhotos > 0) {
      badges.push(`<span class="card-badge" title="${escapeHtml(UI_TEXT.badgeMultiPhoto[lang])}">${CARD_ICON_MULTI}</span>`);
    }
    if (hasIllustration) {
      badges.push(`<span class="card-badge" title="${escapeHtml(UI_TEXT.badgeIllustration[lang])}">${CARD_ICON_ILLUSTRATION}</span>`);
    }
    if (recordHasText(item)) {
      badges.push(`<span class="card-badge" title="${escapeHtml(UI_TEXT.badgeText[lang])}">${CARD_ICON_TEXT}</span>`);
    }
    // 用户: a video logo when the record carries a video clip.
    if (media.some((m) => isVideoFile(m.file))) {
      badges.push(`<span class="card-badge" title="${escapeHtml(UI_TEXT.badgeVideo[lang])}">${CARD_ICON_VIDEO}</span>`);
    }

    const cardTitle = localize(item.title);
    const titleHtml = cardTitle ? `<span class="card-title">${escapeHtml(cardTitle)}</span>` : "";
    const pendingJump = isMobileSheet() && state.mobileArchivePendingCardId === item.id;
    const tapHint = archiveTapHintText();
    // 用户 T5 (v122): a red dot on cards flagged 待改 (editFlag). Internal reminder, so
    // it only shows in edit mode — the same rule as the map markers' 待改 colouring.
    const flagDot = state.editMode && item.editFlag ? `<span class="card-flag-dot" title="待改（这个标点后续需要修改）"></span>` : "";
    // 任务6：合并档案里，投稿伞的卡片左上角打一个标记（与详情页 ID 左上角同一枚 icon）。
    const contributedTip = escapeHtml(UI_TEXT.badgeContributed[lang]);
    const contributedMark =
      item.submissionType === "contributed"
        ? `<span class="card-contributed" role="img" aria-label="${contributedTip}" title="${contributedTip}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/><path d="m16 19 2 2 4-4"/></svg></span>`
        : "";

    return `
      <article class="photo-card ${pendingJump ? "is-mobile-card-pending" : ""}" data-id="${escapeHtml(item.id)}">
        <div class="card-photo">
          <img src="${item.thumb}" alt="${escapeHtml(displayUmbrellaId(item))}" loading="lazy" decoding="async" />
          <span class="card-tap-hint">${tapHint}</span>
          ${contributedMark}
          ${flagDot}
          ${badges.length ? `<div class="card-badges">${badges.join("")}</div>` : ""}
        </div>
        <div class="card-bar">
          <span class="card-id">${escapeHtml(displayUmbrellaId(item))}</span>
          ${titleHtml}
        </div>
      </article>
    `;
  }

  return {
    renderArchive,
    bindMobilePlaceGroupToggles,
    bindArchivePlainGroupToggles,
    renderArchivePlaceDesktop,
    placeGroupSortValue,
    sortByCount,
    countByField,
    renderArchivePlainGroup,
    renderMobilePlaceGroup,
  };
}
