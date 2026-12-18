// 选书工作台（独立本地单页应用，不参与线上构建）
const META_ICONS = {
  date: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/></svg>`,
  type: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/></svg>`,
  location: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>`,
  umbrella: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 12a10.06 10.06 1 0 0-20 0Z"/><path d="M12 12v8a2 2 0 0 0 4 0"/><path d="M12 2v1"/></svg>`,
  state: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`,
  user: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
  group: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/></svg>`,
  play: `<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="6 3 20 12 6 21 6 3"/></svg>`,
  check: `<svg class="bs-menu-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`,
  heart: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>`,
};

const NONE_KEY = "__none__";
const SORT_LABELS = { time: "时间", location: "地点", type: "分类", stars: "星级" };
const STAR_OPTIONS = [
  { value: "all", label: "全部", shortLabel: "星级" },
  { value: "rated", label: "已标星 (★+)", shortLabel: "已标星" },
  { value: "unrated", label: "未标记", shortLabel: "未标记" },
  { value: "1", label: "★ 1 星", shortLabel: "★" },
  { value: "2", label: "★★ 2 星", shortLabel: "★★" },
  { value: "3", label: "★★★ 3 星", shortLabel: "★★★" },
];
const TYPE_GROUP_ORDER = ["affordance", "behavior", "place", "pending", "other"];
const TYPE_GROUP_TITLES = {
  affordance: "affordance",
  behavior: "behavior",
  place: "place",
  pending: "投稿",
  other: "其他",
};

const state = {
  nodes: { own: [], contributed: [], hidden: [] },
  items: {},
  currentNode: "all", // 默认停在「全部」（= 自己拍 + 投稿，绝不含隐藏）
  sortBy: "time",
  sortDir: "asc",
  filters: {
    query: "",
    times: new Set(),
    locations: new Set(),
    types: new Set(),
    star: "all",
    likedOnly: false,
  },
  locationQuery: "",
  filtered: [],
  currentIndex: 0,
  activeMediaIndex: 0,
  exportConfig: {
    minStars: 1,
    onlyLiked: false,
    sortBy: "time",
    nodes: new Set(["own", "contributed"]),
    includeAllIndexes: false,
  },
  lastExportDir: "",
  indesignFitMode: localStorage.getItem("bs_id_fit_mode") || "fill",
  indesignActivate: localStorage.getItem("bs_id_activate") !== "0",
  placingInDesign: false,
  toastTimer: null,
  noteTimer: null,
  preloadCache: new Set(),
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const els = {
  nodeTabs: $$(".bs-nodes .bs-seg-btn"),
  hiddenNodeBtn: $("#bs-node-hidden-btn"),
  searchInput: $("#bs-search-input"),
  searchClearBtn: $("#bs-search-clear"),
  filterTimeBtn: $("#bs-filter-time-btn"),
  filterTimeLabel: $("#bs-filter-time-label"),
  filterLocBtn: $("#bs-filter-loc-btn"),
  filterLocLabel: $("#bs-filter-loc-label"),
  filterTypeBtn: $("#bs-filter-type-btn"),
  filterTypeLabel: $("#bs-filter-type-label"),
  filterStarBtn: $("#bs-filter-star-btn"),
  filterStarLabel: $("#bs-filter-star-label"),
  filterLikeBtn: $("#bs-filter-like-btn"),
  filterResetBtn: $("#bs-filter-reset-btn"),
  sortBtn: $("#bs-sort-btn"),
  sortLabel: $("#bs-sort-label"),
  sortDirBtn: $("#bs-sort-dir-btn"),
  popTime: $("#bs-pop-time"),
  popTimeBody: $("#bs-pop-time-body"),
  popLocation: $("#bs-pop-location"),
  popLocationBody: $("#bs-pop-location-body"),
  locSearchWrap: $("#bs-loc-search-wrap"),
  locSearch: $("#bs-loc-search"),
  popType: $("#bs-pop-type"),
  popTypeBody: $("#bs-pop-type-body"),
  popStar: $("#bs-pop-star"),
  popStarBody: $("#bs-pop-star-body"),
  popSort: $("#bs-pop-sort"),
  popSortBody: $("#bs-pop-sort-body"),
  progress: $("#bs-progress"),
  selectedPill: $("#bs-selected-pill"),
  selectedCount: $("#bs-selected-count"),
  likedCount: $("#bs-liked-count"),
  refreshBtn: $("#bs-refresh-btn"),
  exportOpenBtn: $("#bs-export-open-btn"),
  prevBtn: $("#bs-prev-btn"),
  nextBtn: $("#bs-next-btn"),
  mediaViewport: $("#bs-media-viewport"),
  empty: $("#bs-empty"),
  emptyText: $("#bs-empty-text"),
  emptyResetBtn: $("#bs-empty-reset-btn"),
  stageImg: null,
  stageVideo: null,
  submedia: $("#bs-submedia"),
  stageTag: $("#bs-stage-tag"),
  recId: $("#bs-rec-id"),
  sourceBadge: $("#bs-source-badge"),
  mediaBadge: $("#bs-media-badge"),
  originBadge: $("#bs-origin-badge"),
  titleJa: $("#bs-title-ja"),
  titleEn: $("#bs-title-en"),
  starBtns: $$(".bs-star-btn"),
  likeBtn: $("#bs-like-btn"),
  clearStarBtn: $("#bs-clear-star-btn"),
  idPlaceBtn: $("#bs-id-place-btn"),
  idPlaceLabel: $("#bs-id-place-label"),
  idFitSelect: $("#bs-id-fit-select"),
  idActivateCb: $("#bs-id-activate-cb"),
  idLastStatus: $("#bs-id-last-status"),
  metaList: $("#bs-meta-list"),
  storyBlock: $("#bs-story-block"),
  storyJa: $("#bs-story-ja"),
  storyEn: $("#bs-story-en"),
  noteInput: $("#bs-note-input"),
  stripTrack: $("#bs-filmstrip-track"),
  stripToggle: $("#bs-strip-toggle"),
  exportDialog: $("#bs-export-dialog"),
  exportClose: $("#bs-export-close"),
  exportNodes: $("#bs-export-nodes"),
  exportStars: $("#bs-export-stars"),
  exportSort: $("#bs-export-sort"),
  exportOnlyLiked: $("#bs-export-only-liked"),
  exportAllIndexes: $("#bs-export-all-indexes"),
  exportPreview: $("#bs-export-preview"),
  exportResult: $("#bs-export-result"),
  exportRunBtn: $("#bs-export-run-btn"),
  openFolderBtn: $("#bs-open-folder-btn"),
  toast: $("#bs-toast"),
};

const POPOVER_PAIRS = [
  { key: "time", btn: els.filterTimeBtn, pop: els.popTime },
  { key: "location", btn: els.filterLocBtn, pop: els.popLocation },
  { key: "type", btn: els.filterTypeBtn, pop: els.popType },
  { key: "star", btn: els.filterStarBtn, pop: els.popStar },
  { key: "sort", btn: els.sortBtn, pop: els.popSort },
];

async function apiPost(endpoint, payload = {}) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
  return data;
}

function showToast(msg, { isError = false, duration = 2200 } = {}) {
  els.toast.textContent = msg;
  els.toast.classList.toggle("is-error", Boolean(isError));
  els.toast.hidden = false;
  if (typeof document.ariaNotify === "function") {
    try {
      document.ariaNotify(msg);
    } catch {
      // 忽略不支持或权限受限情况
    }
  }
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, duration);
}

function getStars(key) {
  return Number(state.items[key]?.stars) || 0;
}

function getLiked(key) {
  return Boolean(state.items[key]?.liked);
}

function getNote(key) {
  return String(state.items[key]?.note || "");
}

function isUnknownVal(v) {
  const s = String(v || "").trim().toLowerCase();
  return !s || s === "unknown" || s === "(unknown)";
}

function cmpText(a, b) {
  return String(a || "").localeCompare(String(b || ""), undefined, { numeric: true });
}

// 「全部」= 自己拍 + 投稿，绝不包含隐藏。
function getNodeRecords(node = state.currentNode) {
  if (node === "all") {
    return [...(state.nodes.own || []), ...(state.nodes.contributed || [])];
  }
  return state.nodes[node] || [];
}

function timeKeyOf(rec) {
  return rec.dateYm ? rec.dateYm : NONE_KEY;
}

function locationKeyOf(rec) {
  return isUnknownVal(rec.prefecture) ? NONE_KEY : rec.prefecture;
}

function typeKeyOf(rec) {
  return isUnknownVal(rec.typeLabel) ? NONE_KEY : rec.typeLabel;
}

function shortTypeLabel(typeKey) {
  if (typeKey === NONE_KEY) return "未分类";
  const m = String(typeKey).match(/^(.+?)\(([^)]+)\)$/);
  if (!m) return typeKey;
  if (m[2] === "pending") return "投稿待分类";
  return m[1];
}

function hasActiveFilters() {
  return (
    Boolean(state.filters.query.trim()) ||
    state.filters.times.size > 0 ||
    state.filters.locations.size > 0 ||
    state.filters.types.size > 0 ||
    state.filters.star !== "all" ||
    state.filters.likedOnly
  );
}

function matchesSearchQuery(rec, rawQuery) {
  const terms = String(rawQuery || "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!terms.length) return true;
  const mediaText = Array.isArray(rec.media)
    ? rec.media.map((m) => `${m.file || ""} ${m.title || ""}`).join(" ")
    : "";
  const haystack = [
    rec.id,
    rec.displayId,
    rec.labelId,
    rec.titleJa,
    rec.titleEn,
    rec.locationText,
    ...(Array.isArray(rec.locationLevels) ? rec.locationLevels : []),
    rec.objectText,
    rec.stateText,
    rec.typeLabel,
    rec.dateDisplay,
    rec.dateYm,
    rec.markerGroupName,
    rec.submitter,
    rec.storyJa,
    rec.storyEn,
    mediaText,
    getNote(rec.key),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return terms.every((t) => haystack.includes(t));
}

function matchesStarValue(rec, starVal) {
  const s = getStars(rec.key);
  if (starVal === "all") return true;
  if (starVal === "rated") return s > 0;
  if (starVal === "unrated") return s === 0;
  return s === Number(starVal);
}

function matchesFilters(rec, excludeFacet = null) {
  if (excludeFacet !== "query" && state.filters.query.trim()) {
    if (!matchesSearchQuery(rec, state.filters.query)) return false;
  }
  if (excludeFacet !== "time" && state.filters.times.size > 0) {
    if (!state.filters.times.has(timeKeyOf(rec))) return false;
  }
  if (excludeFacet !== "location" && state.filters.locations.size > 0) {
    if (!state.filters.locations.has(locationKeyOf(rec))) return false;
  }
  if (excludeFacet !== "type" && state.filters.types.size > 0) {
    if (!state.filters.types.has(typeKeyOf(rec))) return false;
  }
  if (excludeFacet !== "star" && state.filters.star !== "all") {
    if (!matchesStarValue(rec, state.filters.star)) return false;
  }
  if (excludeFacet !== "like" && state.filters.likedOnly) {
    if (!getLiked(rec.key)) return false;
  }
  return true;
}

  const flushPendingNote = () => {
    if (!state.noteTimer || !state.pendingNote) return;
    clearTimeout(state.noteTimer);
    state.noteTimer = null;
    const { rec: pendingRec, val } = state.pendingNote;
    state.pendingNote = null;
    persistRecordState(pendingRec, getStars(pendingRec.key), getLiked(pendingRec.key), val);
  };

  function sortList(list) {
    const dir = state.sortDir === "desc" ? -1 : 1;
    const cmpTs = (aTs, bTs, d) => {
      const av = Number.isFinite(aTs);
      const bv = Number.isFinite(bTs);
      if (!av && !bv) return 0;
      if (!av) return 1;
      if (!bv) return -1;
      return (aTs - bTs) * d;
    };
    const cmpOptText = (aVal, bVal, d) => {
      const au = isUnknownVal(aVal);
      const bu = isUnknownVal(bVal);
      if (au && bu) return 0;
      if (au) return 1;
      if (bu) return -1;
      return cmpText(aVal, bVal) * d;
    };
    return list.toSorted((a, b) => {
      let c = 0;
      if (state.sortBy === "stars") {
        c = (getStars(a.key) - getStars(b.key)) * dir;
      } else if (state.sortBy === "location") {
        c = cmpOptText(a.prefecture, b.prefecture, dir);
      } else if (state.sortBy === "type") {
        c = cmpOptText(a.typeLabel, b.typeLabel, dir);
      } else {
        c = cmpTs(a.timestamp, b.timestamp, dir);
      }
      if (c !== 0) return c;
      const tCmp = cmpTs(a.timestamp, b.timestamp, 1);
      if (tCmp !== 0) return tCmp;
      if (a.sourceIndex !== b.sourceIndex) return a.sourceIndex - b.sourceIndex;
      return cmpText(a.labelId, b.labelId);
    });
  }

function pruneFiltersForCurrentNode() {
  const records = getNodeRecords();
  const availTimes = new Set(records.map(timeKeyOf));
  const availLocs = new Set(records.map(locationKeyOf));
  const availTypes = new Set(records.map(typeKeyOf));
  let pruned = false;
  for (const v of [...state.filters.times]) {
    if (!availTimes.has(v)) {
      state.filters.times.delete(v);
      pruned = true;
    }
  }
  for (const v of [...state.filters.locations]) {
    if (!availLocs.has(v)) {
      state.filters.locations.delete(v);
      pruned = true;
    }
  }
  for (const v of [...state.filters.types]) {
    if (!availTypes.has(v)) {
      state.filters.types.delete(v);
      pruned = true;
    }
  }
  return pruned;
}

function rebuildFiltered(preserveKey = null) {
  const source = getNodeRecords();
  state.filtered = sortList(source.filter((r) => matchesFilters(r)));
  if (preserveKey) {
    const idx = state.filtered.findIndex((r) => r.key === preserveKey);
    if (idx >= 0) {
      state.currentIndex = idx;
      return;
    }
  }
  state.currentIndex = Math.max(0, Math.min(state.currentIndex, state.filtered.length - 1));
}

function currentRecord() {
  return state.filtered[state.currentIndex] || null;
}

function applyTheme(theme) {
  if (!theme) return;
  const root = document.documentElement;
  if (theme.iconStroke) root.style.setProperty("--icon-stroke", String(theme.iconStroke));
  if (theme.lightBg) root.style.setProperty("--bs-bg-light", theme.lightBg);
  if (theme.darkBg) root.style.setProperty("--bs-bg-dark", theme.darkBg);
}

// ---------- 顶栏状态与筛选摘要 ----------
function summarizeTimeSelection() {
  const sel = state.filters.times;
  if (!sel.size) return { label: "时间", title: "按时间筛选" };
  const allTimes = [...new Set(getNodeRecords().map(timeKeyOf))];
  const years = new Set([...sel].filter((k) => k !== NONE_KEY).map((k) => k.slice(0, 4)));
  if (years.size === 1 && !sel.has(NONE_KEY)) {
    const [y] = years;
    const monthsInYear = allTimes.filter((k) => k.startsWith(`${y}.`));
    if (monthsInYear.length > 1 && monthsInYear.every((k) => sel.has(k))) {
      return { label: `${y}年`, title: `时间：${y} 全年` };
    }
  }
  const readable = [...sel].sort().map((k) => (k === NONE_KEY ? "无日期" : k));
  if (readable.length === 1) return { label: readable[0], title: `时间：${readable[0]}` };
  return { label: `时间 · ${readable.length}`, title: `时间：${readable.join("、")}` };
}

function summarizeSetSelection(set, defaultLabel, formatItem) {
  if (!set.size) return { label: defaultLabel, title: `按${defaultLabel}筛选` };
  const readable = [...set].map(formatItem);
  if (readable.length === 1) return { label: readable[0], title: `${defaultLabel}：${readable[0]}` };
  return { label: `${defaultLabel} · ${readable.length}`, title: `${defaultLabel}：${readable.join("、")}` };
}

function updateTopbarCounts() {
  const counts = {
    all: (state.nodes.own || []).length + (state.nodes.contributed || []).length,
    own: (state.nodes.own || []).length,
    contributed: (state.nodes.contributed || []).length,
    hidden: (state.nodes.hidden || []).length,
  };
  for (const [node, num] of Object.entries(counts)) {
    const el = document.querySelector(`[data-node-count="${node}"]`);
    if (el) el.textContent = String(num);
  }

  els.nodeTabs.forEach((b) => {
    const active = b.dataset.node === state.currentNode;
    b.classList.toggle("is-active", active);
    b.setAttribute("aria-selected", String(active));
  });
  const isHidden = state.currentNode === "hidden";
  els.hiddenNodeBtn.setAttribute("aria-pressed", String(isHidden));

  const curList = getNodeRecords();
  const ratedCount = curList.filter((r) => getStars(r.key) > 0).length;
  const likedCount = curList.filter((r) => getLiked(r.key)).length;
  els.selectedCount.textContent = String(ratedCount);
  els.likedCount.textContent = String(likedCount);
  els.selectedPill.title =
    state.currentNode === "all"
      ? "当前「全部」已标星与喜欢数量（不含隐藏）"
      : "当前节点已标星与喜欢数量";

  // 筛选按钮摘要与高亮
  const timeSum = summarizeTimeSelection();
  els.filterTimeLabel.textContent = timeSum.label;
  els.filterTimeBtn.title = timeSum.title;
  els.filterTimeBtn.classList.toggle("is-filtered", state.filters.times.size > 0);

  const locSum = summarizeSetSelection(state.filters.locations, "地点", (k) => (k === NONE_KEY ? "无地点" : k));
  els.filterLocLabel.textContent = locSum.label;
  els.filterLocBtn.title = locSum.title;
  els.filterLocBtn.classList.toggle("is-filtered", state.filters.locations.size > 0);

  const typeSum = summarizeSetSelection(state.filters.types, "分类", shortTypeLabel);
  els.filterTypeLabel.textContent = typeSum.label;
  els.filterTypeBtn.title = typeSum.title;
  els.filterTypeBtn.classList.toggle("is-filtered", state.filters.types.size > 0);

  const starOpt = STAR_OPTIONS.find((o) => o.value === state.filters.star) || STAR_OPTIONS[0];
  els.filterStarLabel.textContent = starOpt.shortLabel;
  els.filterStarBtn.title = state.filters.star === "all" ? "按星级筛选" : `星级：${starOpt.label}`;
  els.filterStarBtn.classList.toggle("is-filtered", state.filters.star !== "all");

  els.filterLikeBtn.setAttribute("aria-pressed", String(state.filters.likedOnly));
  els.filterLikeBtn.title = state.filters.likedOnly
    ? "已筛选：仅看喜欢（点击取消）"
    : "仅看已喜欢 (♥)";

  els.filterResetBtn.hidden = !hasActiveFilters();

  // 排序组合按钮状态
  els.sortLabel.textContent = SORT_LABELS[state.sortBy] || "时间";
  const isDesc = state.sortDir === "desc";
  els.sortDirBtn.classList.toggle("is-desc", isDesc);
  els.sortDirBtn.title = isDesc ? "当前降序，点击切换升序" : "当前升序，点击切换降序";

  // 浮层内清空按钮显隐
  updateClearButtons();
}

function updateClearButtons() {
  const activeMap = {
    time: state.filters.times.size > 0,
    location: state.filters.locations.size > 0,
    type: state.filters.types.size > 0,
    star: state.filters.star !== "all",
  };
  $$(".bs-pop-clear").forEach((btn) => {
    btn.hidden = !activeMap[btn.dataset.clearFacet];
  });
}

// ---------- 筛选与排序浮层渲染 ----------
function applyFilterChange(preserveKey = currentRecord()?.key || null) {
  rebuildFiltered(preserveKey);
  updateTopbarCounts();
  renderFilmstrip();
  renderCurrent();
  refreshOpenPopover();
}

function renderTimePopover() {
  const nodeRecs = getNodeRecords();
  const ctxRecs = nodeRecs.filter((r) => matchesFilters(r, "time"));
  const ctxCounts = new Map();
  for (const r of ctxRecs) {
    const k = timeKeyOf(r);
    ctxCounts.set(k, (ctxCounts.get(k) || 0) + 1);
  }

  const byYear = new Map();
  let hasNone = false;
  for (const r of nodeRecs) {
    const k = timeKeyOf(r);
    if (k === NONE_KEY) {
      hasNone = true;
      continue;
    }
    const y = k.slice(0, 4);
    if (!byYear.has(y)) byYear.set(y, new Set());
    byYear.get(y).add(k);
  }

  els.popTimeBody.innerHTML = "";
  const years = [...byYear.keys()].sort((a, b) => b.localeCompare(a));

  for (const year of years) {
    const months = [...byYear.get(year)].sort();
    const yearTotal = months.reduce((sum, m) => sum + (ctxCounts.get(m) || 0), 0);
    const allSelected = months.every((m) => state.filters.times.has(m));

    const group = document.createElement("div");
    group.className = "bs-facet-group";

    const head = document.createElement("button");
    head.type = "button";
    head.className = "bs-facet-group-head" + (allSelected ? " is-selected" : "");
    head.title = allSelected ? `取消勾选 ${year} 全年` : `全选 ${year} 年`;
    head.innerHTML = `<span>${year} 年</span><span class="bs-facet-num">${yearTotal}</span>`;
    head.addEventListener("click", () => {
      if (allSelected) months.forEach((m) => state.filters.times.delete(m));
      else months.forEach((m) => state.filters.times.add(m));
      applyFilterChange();
    });
    group.appendChild(head);

    const grid = document.createElement("div");
    grid.className = "bs-time-months";
    for (const ym of months) {
      const n = ctxCounts.get(ym) || 0;
      const selected = state.filters.times.has(ym);
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "bs-facet-chip" + (selected ? " is-selected" : "") + (n === 0 ? " is-zero" : "");
      chip.innerHTML = `<span>${Number(ym.slice(5))}月</span><span class="bs-facet-num">${n}</span>`;
      chip.addEventListener("click", () => {
        if (state.filters.times.has(ym)) state.filters.times.delete(ym);
        else state.filters.times.add(ym);
        applyFilterChange();
      });
      grid.appendChild(chip);
    }
    group.appendChild(grid);
    els.popTimeBody.appendChild(group);
  }

  if (hasNone) {
    const n = ctxCounts.get(NONE_KEY) || 0;
    const selected = state.filters.times.has(NONE_KEY);
    const wrap = document.createElement("div");
    wrap.className = "bs-facet-chips bs-time-none";
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "bs-facet-chip" + (selected ? " is-selected" : "") + (n === 0 ? " is-zero" : "");
    chip.innerHTML = `<span>无日期</span><span class="bs-facet-num">${n}</span>`;
    chip.addEventListener("click", () => {
      if (state.filters.times.has(NONE_KEY)) state.filters.times.delete(NONE_KEY);
      else state.filters.times.add(NONE_KEY);
      applyFilterChange();
    });
    wrap.appendChild(chip);
    els.popTimeBody.appendChild(wrap);
  }

  if (!years.length && !hasNone) {
    els.popTimeBody.innerHTML = `<div class="bs-pop-empty">暂无时间数据</div>`;
  }
  updateClearButtons();
}

function renderLocationPopover() {
  const nodeRecs = getNodeRecords();
  const baseCounts = new Map();
  for (const r of nodeRecs) {
    const k = locationKeyOf(r);
    baseCounts.set(k, (baseCounts.get(k) || 0) + 1);
  }

  const ctxRecs = nodeRecs.filter((r) => matchesFilters(r, "location"));
  const ctxCounts = new Map();
  for (const r of ctxRecs) {
    const k = locationKeyOf(r);
    ctxCounts.set(k, (ctxCounts.get(k) || 0) + 1);
  }

  const keys = [...baseCounts.keys()].sort((a, b) => {
    if (a === NONE_KEY) return 1;
    if (b === NONE_KEY) return -1;
    const diff = (baseCounts.get(b) || 0) - (baseCounts.get(a) || 0);
    return diff !== 0 ? diff : cmpText(a, b);
  });

  els.locSearchWrap.hidden = keys.length < 8;
  const q = state.locationQuery.trim().toLowerCase();
  const visibleKeys = q
    ? keys.filter((k) => (k === NONE_KEY ? "无地点" : k).toLowerCase().includes(q))
    : keys;

  els.popLocationBody.innerHTML = "";
  if (!visibleKeys.length) {
    els.popLocationBody.innerHTML = `<div class="bs-pop-empty">${q ? "没有匹配的地区" : "暂无地点数据"}</div>`;
    updateClearButtons();
    return;
  }

  const wrap = document.createElement("div");
  wrap.className = "bs-facet-chips";
  for (const k of visibleKeys) {
    const n = ctxCounts.get(k) || 0;
    const selected = state.filters.locations.has(k);
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "bs-facet-chip" + (selected ? " is-selected" : "") + (n === 0 ? " is-zero" : "");
    const label = document.createElement("span");
    label.textContent = k === NONE_KEY ? "无地点" : k;
    const num = document.createElement("span");
    num.className = "bs-facet-num";
    num.textContent = String(n);
    chip.append(label, num);
    chip.addEventListener("click", () => {
      if (state.filters.locations.has(k)) state.filters.locations.delete(k);
      else state.filters.locations.add(k);
      applyFilterChange();
    });
    wrap.appendChild(chip);
  }
  els.popLocationBody.appendChild(wrap);
  updateClearButtons();
}

function renderTypePopover() {
  const nodeRecs = getNodeRecords();
  const groupMap = new Map();
  for (const r of nodeRecs) {
    const k = typeKeyOf(r);
    const g = k === NONE_KEY ? "other" : TYPE_GROUP_TITLES[r.categoryGroup] ? r.categoryGroup : "other";
    if (!groupMap.has(g)) groupMap.set(g, new Set());
    groupMap.get(g).add(k);
  }

  const ctxRecs = nodeRecs.filter((r) => matchesFilters(r, "type"));
  const ctxCounts = new Map();
  for (const r of ctxRecs) {
    const k = typeKeyOf(r);
    ctxCounts.set(k, (ctxCounts.get(k) || 0) + 1);
  }

  els.popTypeBody.innerHTML = "";
  const groups = TYPE_GROUP_ORDER.filter((g) => groupMap.has(g));
  if (!groups.length) {
    els.popTypeBody.innerHTML = `<div class="bs-pop-empty">暂无分类数据</div>`;
    updateClearButtons();
    return;
  }

  for (const g of groups) {
    const items = [...groupMap.get(g)].sort((a, b) => {
      if (a === NONE_KEY) return 1;
      if (b === NONE_KEY) return -1;
      return cmpText(a, b);
    });
    const groupTotal = items.reduce((sum, k) => sum + (ctxCounts.get(k) || 0), 0);
    const allSelected = items.every((k) => state.filters.types.has(k));

    const sec = document.createElement("div");
    sec.className = "bs-facet-group";

    const head = document.createElement("button");
    head.type = "button";
    head.className = "bs-facet-group-head" + (allSelected ? " is-selected" : "");
    head.title = allSelected ? `取消勾选 ${TYPE_GROUP_TITLES[g]}` : `全选 ${TYPE_GROUP_TITLES[g]}`;
    head.innerHTML = `<span>${TYPE_GROUP_TITLES[g]}</span><span class="bs-facet-num">${groupTotal}</span>`;
    head.addEventListener("click", () => {
      if (allSelected) items.forEach((k) => state.filters.types.delete(k));
      else items.forEach((k) => state.filters.types.add(k));
      applyFilterChange();
    });
    sec.appendChild(head);

    const wrap = document.createElement("div");
    wrap.className = "bs-facet-chips";
    for (const k of items) {
      const n = ctxCounts.get(k) || 0;
      const selected = state.filters.types.has(k);
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "bs-facet-chip" + (selected ? " is-selected" : "") + (n === 0 ? " is-zero" : "");
      const label = document.createElement("span");
      label.textContent = shortTypeLabel(k);
      const num = document.createElement("span");
      num.className = "bs-facet-num";
      num.textContent = String(n);
      chip.append(label, num);
      chip.addEventListener("click", () => {
        if (state.filters.types.has(k)) state.filters.types.delete(k);
        else state.filters.types.add(k);
        applyFilterChange();
      });
      wrap.appendChild(chip);
    }
    sec.appendChild(wrap);
    els.popTypeBody.appendChild(sec);
  }
  updateClearButtons();
}

function renderStarPopover() {
  const ctxRecs = getNodeRecords().filter((r) => matchesFilters(r, "star"));
  els.popStarBody.innerHTML = "";
  const list = document.createElement("div");
  list.className = "bs-menu-list";

  for (const opt of STAR_OPTIONS) {
    const n = ctxRecs.filter((r) => matchesStarValue(r, opt.value)).length;
    const selected = state.filters.star === opt.value;
    const row = document.createElement("button");
    row.type = "button";
    row.className = "bs-menu-row" + (selected ? " is-selected" : "");
    row.innerHTML = `<span class="bs-menu-row-main">${META_ICONS.check}<span>${opt.label}</span></span><span class="bs-facet-num">${n}</span>`;
    row.addEventListener("click", () => {
      state.filters.star = opt.value;
      els.popStar.hidePopover?.();
      applyFilterChange();
    });
    list.appendChild(row);
  }
  els.popStarBody.appendChild(list);
  updateClearButtons();
}

function renderSortPopover() {
  els.popSortBody.innerHTML = "";
  const list = document.createElement("div");
  list.className = "bs-menu-list";
  for (const [val, label] of Object.entries(SORT_LABELS)) {
    const selected = state.sortBy === val;
    const row = document.createElement("button");
    row.type = "button";
    row.className = "bs-menu-row" + (selected ? " is-selected" : "");
    row.innerHTML = `<span class="bs-menu-row-main">${META_ICONS.check}<span>按${label}</span></span>`;
    row.addEventListener("click", () => {
      const keepKey = currentRecord()?.key || null;
      if (state.sortBy !== val) {
        state.sortBy = val;
        state.sortDir = val === "stars" ? "desc" : "asc";
      }
      els.popSort.hidePopover?.();
      applyFilterChange(keepKey);
    });
    list.appendChild(row);
  }
  els.popSortBody.appendChild(list);

  const dirLabels =
    state.sortBy === "time"
      ? ["从早到晚 ↑", "从晚到早 ↓"]
      : state.sortBy === "stars"
        ? ["从低到高 ↑", "从高到低 ↓"]
        : ["升序 ↑", "降序 ↓"];

  const dirRow = document.createElement("div");
  dirRow.className = "bs-pop-sort-dir-row";
  [
    ["asc", dirLabels[0]],
    ["desc", dirLabels[1]],
  ].forEach(([dirVal, text]) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "bs-pop-dir-opt" + (state.sortDir === dirVal ? " is-selected" : "");
    btn.textContent = text;
    btn.addEventListener("click", () => {
      if (state.sortDir === dirVal) return;
      state.sortDir = dirVal;
      els.popSort.hidePopover?.();
      applyFilterChange();
    });
    dirRow.appendChild(btn);
  });
  els.popSortBody.appendChild(dirRow);
}

function renderPopoverByKey(key) {
  if (key === "time") renderTimePopover();
  else if (key === "location") renderLocationPopover();
  else if (key === "type") renderTypePopover();
  else if (key === "star") renderStarPopover();
  else if (key === "sort") renderSortPopover();
}

function refreshOpenPopover() {
  for (const { key, pop } of POPOVER_PAIRS) {
    if (pop?.matches(":popover-open")) renderPopoverByKey(key);
  }
}

function hasOpenPopover() {
  return POPOVER_PAIRS.some(({ pop }) => pop?.matches(":popover-open"));
}

function positionPopoverFallback(btn, pop) {
  if (CSS.supports("position-area", "block-end")) return;
  const r = btn.getBoundingClientRect();
  const pw = pop.offsetWidth || 280;
  const ph = pop.offsetHeight || 240;
  const below = r.bottom + 6 + ph <= window.innerHeight - 12;
  const top = below ? r.bottom + 6 : Math.max(12, r.top - ph - 6);
  const left = Math.max(12, Math.min(r.left, window.innerWidth - pw - 12));
  pop.style.top = `${top}px`;
  pop.style.left = `${left}px`;
}

function clearAllFilters() {
  state.filters.query = "";
  if (els.searchInput) els.searchInput.value = "";
  if (els.searchClearBtn) els.searchClearBtn.hidden = true;
  state.filters.times.clear();
  state.filters.locations.clear();
  state.filters.types.clear();
  state.filters.star = "all";
  state.filters.likedOnly = false;
  state.locationQuery = "";
  if (els.locSearch) els.locSearch.value = "";
  applyFilterChange();
}

// ---------- 大图舞台与右侧详情 ----------
function ensureStageImg() {
  if (!els.stageImg) {
    const img = document.createElement("img");
    img.id = "bs-stage-img";
    img.className = "bs-stage-img";
    img.alt = "";
    els.mediaViewport.appendChild(img);
    els.stageImg = img;
  }
  return els.stageImg;
}

function ensureStageVideo() {
  if (!els.stageVideo) {
    const video = document.createElement("video");
    video.id = "bs-stage-video";
    video.className = "bs-stage-video";
    video.controls = true;
    video.playsInline = true;
    els.mediaViewport.appendChild(video);
    els.stageVideo = video;
  }
  return els.stageVideo;
}

function renderStageMedia(rec) {
  const media = rec?.media || [];
  const active = media[state.activeMediaIndex] || media[0] || null;

  els.stageVideo?.pause();
  if (!active) {
    if (els.stageImg) els.stageImg.hidden = true;
    if (els.stageVideo) els.stageVideo.hidden = true;
    els.empty.hidden = false;
    const filteredEmpty = !rec && hasActiveFilters();
    els.emptyText.textContent = rec
      ? "无图片文件"
      : filteredEmpty
        ? "当前筛选条件下暂无记录"
        : "暂无记录";
    els.emptyResetBtn.hidden = !filteredEmpty;
    els.submedia.hidden = true;
    els.stageTag.hidden = true;
    return;
  }

  els.empty.hidden = true;
  if (active.isVideo) {
    if (els.stageImg) els.stageImg.hidden = true;
    const video = ensureStageVideo();
    video.hidden = false;
    if (video.getAttribute("src") !== active.srcUrl) {
      video.src = active.srcUrl;
    }
  } else {
    if (els.stageVideo) els.stageVideo.hidden = true;
    const img = ensureStageImg();
    img.hidden = false;
    img.classList.toggle("is-illustration", Boolean(active.isIllustration));
    if (img.getAttribute("src") !== active.srcUrl) {
      img.style.opacity = "0.65";
      img.onload = () => {
        img.style.opacity = "1";
      };
      img.onerror = () => {
        img.style.opacity = "1";
      };
      img.src = active.srcUrl;
    }
    img.alt = rec.labelId;
  }

  // 舞台左下角来源标签：有多种图或正在看 origin 原片时清晰标明来源与序号
  const activeIdx = Math.max(0, media.indexOf(active));
  if (media.length > 1 || active.isOrigin) {
    els.stageTag.hidden = false;
    els.stageTag.classList.toggle("is-origin", Boolean(active.isOrigin));
    if (active.isOrigin) {
      els.stageTag.textContent = `原片库 · ${active.file} · ${activeIdx + 1}/${media.length}`;
      els.stageTag.title = active.exifDisplay
        ? `来自 010-Photos/origin（拍摄于 ${active.exifDisplay}），仅在选书工作台展示`
        : "来自 010-Photos/origin，仅在选书工作台展示";
    } else {
      const roleLabel = active.role === "primary" ? "网站主图" : "网站补充";
      els.stageTag.textContent = `${roleLabel} · ${activeIdx + 1}/${media.length}`;
      els.stageTag.title = active.file;
    }
  } else {
    els.stageTag.hidden = true;
  }

  if (media.length > 1) {
    const prevKey = els.submedia.dataset.recKey;
    els.submedia.hidden = false;
    els.submedia.innerHTML = "";
    let addedOriginDivider = false;
    let activeThumbBtn = null;
    media.forEach((m, idx) => {
      if (m.isOrigin && !addedOriginDivider) {
        addedOriginDivider = true;
        const div = document.createElement("div");
        div.className = "bs-sub-divider";
        div.setAttribute("aria-hidden", "true");
        div.textContent = "原片";
        els.submedia.appendChild(div);
      }
      const btn = document.createElement("button");
      btn.type = "button";
      const isAct = idx === state.activeMediaIndex;
      btn.className =
        "bs-sub-thumb" + (m.isOrigin ? " is-origin" : "") + (isAct ? " is-active" : "");
      btn.title = m.isOrigin
        ? `原片库 · ${m.title || m.file}`
        : `网站 · ${m.title || m.file}`;
      if (m.isVideo) {
        btn.innerHTML = `<span class="bs-sub-video-tag">${META_ICONS.play}</span>`;
      } else {
        const img = document.createElement("img");
        img.src = m.thumbUrl;
        img.alt = "";
        img.loading = "lazy";
        btn.appendChild(img);
      }
      if (m.isOrigin) {
        const dot = document.createElement("span");
        dot.className = "bs-sub-origin-dot";
        dot.setAttribute("aria-hidden", "true");
        btn.appendChild(dot);
      }
      btn.addEventListener("click", () => {
        state.activeMediaIndex = idx;
        renderStageMedia(rec);
        updateInDesignActionUI(rec);
      });
      if (isAct) activeThumbBtn = btn;
      els.submedia.appendChild(btn);
    });
    if (prevKey !== rec.key) {
      els.submedia.dataset.recKey = rec.key;
      els.submedia.scrollTop = 0;
    } else if (activeThumbBtn) {
      activeThumbBtn.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    preloadCurrentRecordMedia(rec);
  } else {
    els.submedia.hidden = true;
    els.submedia.innerHTML = "";
    delete els.submedia.dataset.recKey;
  }
}

function preloadCurrentRecordMedia(rec) {
  const media = rec?.media || [];
  if (media.length <= 1) return;
  for (const offset of [-1, 1]) {
    const idx = (state.activeMediaIndex + offset + media.length) % media.length;
    const item = media[idx];
    const url = item && !item.isVideo ? item.srcUrl : "";
    if (url && !state.preloadCache.has(url)) {
      state.preloadCache.add(url);
      const img = new Image();
      img.src = url;
    }
  }
}

function renderStarsUI(stars) {
  els.starBtns.forEach((btn) => {
    const n = Number(btn.dataset.star);
    btn.classList.toggle("is-filled", n <= stars);
    btn.setAttribute("aria-pressed", String(n === stars));
  });
  els.clearStarBtn.hidden = stars === 0;
}

function renderLikeUI(liked) {
  const active = Boolean(liked);
  els.likeBtn.setAttribute("aria-pressed", String(active));
  els.likeBtn.title = active ? "取消喜欢 (L)" : "喜欢 / Like (L)";
}

function activeMediaOf(rec) {
  const media = rec?.media || [];
  return media[state.activeMediaIndex] || media[0] || null;
}

function updateInDesignActionUI(rec) {
  const media = activeMediaOf(rec);
  const isVideo = Boolean(media?.isVideo);
  const disabled = !rec || !media || isVideo || state.placingInDesign;
  els.idPlaceBtn.disabled = disabled;
  if (state.placingInDesign) {
    els.idPlaceLabel.textContent = "置入中…";
    els.idPlaceBtn.title = "正在向 InDesign 置入当前图片…";
  } else if (isVideo) {
    els.idPlaceLabel.textContent = "视频不可置入";
    els.idPlaceBtn.title = "当前选中的是视频附件，无法直接置入 InDesign 印刷页面";
  } else {
    els.idPlaceLabel.textContent = "置入 InDesign";
    els.idPlaceBtn.title = "将当前图片置入 InDesign 选中的图片框 (P)";
  }
}

async function placeCurrentInInDesign() {
  if (state.placingInDesign) return;
  const rec = currentRecord();
  const media = activeMediaOf(rec);
  if (!rec || !media) {
    showToast("当前没有可置入的图片", { isError: true });
    return;
  }
  if (media.isVideo) {
    showToast("视频附件无法直接置入 InDesign 印刷页面", { isError: true });
    return;
  }

  state.placingInDesign = true;
  updateInDesignActionUI(rec);
  showToast("正在置入到 InDesign…", { duration: 4000 });

  try {
    const res = await apiPost("/api/book/place-in-indesign", {
      key: rec.key,
      mediaIndex: state.activeMediaIndex,
      mediaSource: media.isOrigin ? "origin" : "site",
      mediaFile: media.isOrigin ? media.originFile : media.file,
      fitMode: state.indesignFitMode,
      activateApp: state.indesignActivate,
    });
    const docText = res.docName ? `《${res.docName}》` : "InDesign ";
    const okMsg = `已置入 ${docText}${res.pageLabel} · ${res.fileName}`;
    els.idLastStatus.hidden = false;
    els.idLastStatus.classList.remove("is-error");
    els.idLastStatus.textContent = `已置入 ${res.pageLabel}`;
    els.idLastStatus.title = okMsg;
    showToast(okMsg, { duration: 3200 });
  } catch (err) {
    els.idLastStatus.hidden = false;
    els.idLastStatus.classList.add("is-error");
    els.idLastStatus.textContent = "置入失败";
    els.idLastStatus.title = err.message;
    showToast(err.message, { isError: true, duration: 3800 });
  } finally {
    state.placingInDesign = false;
    updateInDesignActionUI(currentRecord());
  }
}

function addMetaRow(iconKey, text) {
  if (!text) return;
  const row = document.createElement("div");
  row.className = "bs-meta-row";
  row.innerHTML = META_ICONS[iconKey];
  const dd = document.createElement("dd");
  dd.className = "bs-meta-val";
  dd.textContent = text;
  row.appendChild(dd);
  els.metaList.appendChild(row);
}

function renderInspector(rec) {
  if (!rec) {
    els.recId.textContent = "—";
    els.sourceBadge.hidden = true;
    els.mediaBadge.hidden = true;
    els.originBadge.hidden = true;
    els.titleJa.hidden = true;
    els.titleEn.hidden = true;
    renderStarsUI(0);
    renderLikeUI(false);
    els.likeBtn.disabled = true;
    updateInDesignActionUI(null);
    els.metaList.innerHTML = "";
    els.storyBlock.hidden = true;
    els.noteInput.value = "";
    els.noteInput.disabled = true;
    return;
  }

  els.recId.textContent = rec.labelId;

  // 在「全部」或「隐藏」视图中标注来源，方便区分自己拍 / 投稿 / 隐藏
  if (state.currentNode === "all") {
    els.sourceBadge.hidden = false;
    els.sourceBadge.classList.remove("is-hidden-src");
    els.sourceBadge.textContent = rec.submissionType === "contributed" ? "投稿" : "自己拍";
  } else if (state.currentNode === "hidden") {
    els.sourceBadge.hidden = false;
    els.sourceBadge.classList.add("is-hidden-src");
    els.sourceBadge.textContent = rec.submissionType === "contributed" ? "隐藏 · 投稿" : "隐藏";
  } else {
    els.sourceBadge.hidden = true;
  }

  const siteCount =
    Number.isFinite(rec.siteMediaCount)
      ? rec.siteMediaCount
      : (rec.media || []).filter((m) => !m.isOrigin).length;
  const originCount =
    Number.isFinite(rec.originMediaCount)
      ? rec.originMediaCount
      : (rec.media || []).filter((m) => m.isOrigin).length;

  const extraCount = Math.max(0, siteCount - 1);
  if (extraCount > 0) {
    els.mediaBadge.hidden = false;
    els.mediaBadge.textContent = `+${extraCount} 补充`;
  } else {
    els.mediaBadge.hidden = true;
  }

  if (originCount > 0) {
    els.originBadge.hidden = false;
    els.originBadge.textContent = `+${originCount} 原片`;
    els.originBadge.title = "来自 010-Photos/origin 的额外多角度原片（仅在选书工作台显示，不进网站）";
  } else {
    els.originBadge.hidden = true;
  }

  els.titleJa.hidden = !rec.titleJa;
  els.titleJa.textContent = rec.titleJa;
  els.titleEn.hidden = !rec.titleEn;
  els.titleEn.textContent = rec.titleEn;

  renderStarsUI(getStars(rec.key));
  els.likeBtn.disabled = false;
  renderLikeUI(getLiked(rec.key));
  updateInDesignActionUI(rec);

  els.metaList.innerHTML = "";
  addMetaRow("date", rec.dateDisplay);
  addMetaRow("type", rec.typeLabel);
  addMetaRow("location", rec.locationText);
  if (rec.objectText) addMetaRow("umbrella", rec.objectText);
  if (rec.stateText) addMetaRow("state", rec.stateText);
  if (rec.submitter) addMetaRow("user", rec.submitter);
  if (rec.markerGroupName) addMetaRow("group", rec.markerGroupName);

  const hasStory = Boolean(rec.storyJa || rec.storyEn);
  els.storyBlock.hidden = !hasStory;
  els.storyJa.hidden = !rec.storyJa;
  els.storyJa.textContent = rec.storyJa;
  els.storyEn.hidden = !rec.storyEn;
  els.storyEn.textContent = rec.storyEn;

  els.noteInput.disabled = false;
  els.noteInput.value = getNote(rec.key);
}

function buildStripDots(stars) {
  if (!stars) return "";
  return `<span class="bs-strip-dots">${'<span class="bs-strip-dot"></span>'.repeat(stars)}</span>`;
}

function buildStripLike(liked) {
  if (!liked) return "";
  return `<span class="bs-strip-like" aria-hidden="true">${META_ICONS.heart}</span>`;
}

function renderFilmstrip() {
  els.stripTrack.innerHTML = "";
  const frag = document.createDocumentFragment();
  state.filtered.forEach((rec, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "bs-strip-item" + (idx === state.currentIndex ? " is-active" : "");
    btn.dataset.key = rec.key;
    btn.dataset.index = String(idx);
    btn.title = rec.labelId;
    const thumb = rec.media?.[0]?.thumbUrl || "";
    if (thumb) {
      const img = document.createElement("img");
      img.src = thumb;
      img.alt = "";
      img.loading = "lazy";
      btn.appendChild(img);
    }
    const stars = getStars(rec.key);
    if (stars > 0) btn.insertAdjacentHTML("beforeend", buildStripDots(stars));
    if (getLiked(rec.key)) btn.insertAdjacentHTML("beforeend", buildStripLike(true));
    btn.addEventListener("click", () => goToIndex(idx));
    frag.appendChild(btn);
  });
  els.stripTrack.appendChild(frag);
  scrollActiveStripIntoView("auto");
}

function updateStripItemBadges(key) {
  const btn = els.stripTrack.querySelector(`.bs-strip-item[data-key="${CSS.escape(key)}"]`);
  if (!btn) return;
  btn.querySelector(".bs-strip-dots")?.remove();
  btn.querySelector(".bs-strip-like")?.remove();
  const stars = getStars(key);
  if (stars > 0) btn.insertAdjacentHTML("beforeend", buildStripDots(stars));
  if (getLiked(key)) btn.insertAdjacentHTML("beforeend", buildStripLike(true));
}

function scrollActiveStripIntoView(behavior = "smooth") {
  const active = els.stripTrack.querySelector(".bs-strip-item.is-active");
  if (active) active.scrollIntoView({ behavior, block: "nearest", inline: "center" });
}

function preloadNeighbors() {
  for (const offset of [-1, 1, 2]) {
    const r = state.filtered[state.currentIndex + offset];
    const url = r?.media?.[0]?.isVideo ? "" : r?.media?.[0]?.srcUrl;
    if (url && !state.preloadCache.has(url)) {
      state.preloadCache.add(url);
      const img = new Image();
      img.src = url;
    }
  }
}

function renderCurrent() {
  const rec = currentRecord();
  state.activeMediaIndex = 0;

  const total = state.filtered.length;
  els.progress.textContent = total ? `${state.currentIndex + 1} / ${total}` : "0 / 0";
  els.prevBtn.disabled = total <= 1;
  els.nextBtn.disabled = total <= 1;

  renderStageMedia(rec);
  renderInspector(rec);

  const prevActive = els.stripTrack.querySelector(".bs-strip-item.is-active");
  prevActive?.classList.remove("is-active");
  const curBtn = els.stripTrack.children[state.currentIndex];
  curBtn?.classList.add("is-active");
  scrollActiveStripIntoView("smooth");
  preloadNeighbors();
}

function goToIndex(idx) {
  if (!state.filtered.length) return;
  const clamped = Math.max(0, Math.min(idx, state.filtered.length - 1));
  if (clamped === state.currentIndex) return;
  flushPendingNote();
  state.currentIndex = clamped;
  renderCurrent();
}

function step(delta) {
  const total = state.filtered.length;
  if (total <= 1) return;
  flushPendingNote();
  state.currentIndex = (state.currentIndex + delta + total) % total;
  renderCurrent();
}

function stepMedia(delta) {
  const rec = currentRecord();
  const len = rec?.media?.length || 0;
  if (len <= 1) return;
  state.activeMediaIndex = (state.activeMediaIndex + delta + len) % len;
  renderStageMedia(rec);
  updateInDesignActionUI(rec);
}

async function persistRecordState(rec, stars, liked, note) {
  const isLiked = Boolean(liked);
  if (stars === 0 && !isLiked && !note.trim()) {
    delete state.items[rec.key];
  } else {
    state.items[rec.key] = { stars, liked: isLiked, note };
  }
  if (currentRecord()?.key === rec.key) {
    renderStarsUI(stars);
    renderLikeUI(isLiked);
  }
  updateTopbarCounts();
  updateStripItemBadges(rec.key);
  refreshOpenPopover();

  try {
    await apiPost("/api/book/save-selection", { key: rec.key, stars, liked: isLiked, note });
  } catch (err) {
    showToast(`保存失败：${err.message}`, { isError: true });
  }
}

function setCurrentStars(nextStars) {
  const rec = currentRecord();
  if (!rec) return;
  const stars = Math.min(3, Math.max(0, nextStars));
  persistRecordState(rec, stars, getLiked(rec.key), getNote(rec.key));
}

function toggleCurrentLike() {
  const rec = currentRecord();
  if (!rec) return;
  persistRecordState(rec, getStars(rec.key), !getLiked(rec.key), getNote(rec.key));
}

function cycleCurrentStars() {
  const rec = currentRecord();
  if (!rec) return;
  const cur = getStars(rec.key);
  setCurrentStars((cur + 1) % 4);
}

// ---------- 节点切换 ----------
function switchNode(node) {
  if (node === state.currentNode) return;
  const keepKey = currentRecord()?.key || null;
  state.currentNode = node;
  state.locationQuery = "";
  if (els.locSearch) els.locSearch.value = "";
  const pruned = pruneFiltersForCurrentNode();
  state.currentIndex = 0;
  rebuildFiltered(keepKey);
  updateTopbarCounts();
  renderFilmstrip();
  renderCurrent();
  refreshOpenPopover();
  if (pruned) showToast("已自动清理当前节点不存在的筛选条件");
}

// ---------- 导出弹窗 ----------
function countMatchingForExport(node, minStars, onlyLiked) {
  return (state.nodes[node] || []).filter((r) =>
    onlyLiked ? getLiked(r.key) : getStars(r.key) >= minStars
  ).length;
}

function updateExportDialogSummary() {
  const { minStars, onlyLiked, nodes, includeAllIndexes } = state.exportConfig;
  els.exportStars.classList.toggle("is-disabled", onlyLiked);
  let total = 0;
  const files = [];

  for (const node of ["own", "contributed", "hidden"]) {
    const n = countMatchingForExport(node, minStars, onlyLiked);
    const numEl = els.exportNodes.querySelector(`[data-exp-count="${node}"]`);
    if (numEl) numEl.textContent = String(n);
    if (nodes.has(node) && n > 0) {
      total += n;
      files.push(`book-${node}.csv`);
    }
  }

  if (total > 0) {
    if (includeAllIndexes) {
      files.push("index-by-time.csv", "index-by-location.csv", "index-by-type.csv");
    } else {
      files.push("index.csv");
    }
    els.exportPreview.textContent = `将生成 ${files.length} 个文件：${files.join("、")}（共 ${total} 条）`;
    els.exportRunBtn.disabled = false;
  } else {
    els.exportPreview.textContent = onlyLiked
      ? "当前节点下暂无已标 ♥ 喜欢记录"
      : "当前条件下暂无已标星记录";
    els.exportRunBtn.disabled = true;
  }
}

function openExportDialog() {
  // 在「全部」视图打开导出时，默认勾选「自己拍 + 投稿」，不勾选「隐藏」。
  state.exportConfig.nodes =
    state.currentNode === "all"
      ? new Set(["own", "contributed"])
      : new Set([state.currentNode]);
  state.exportConfig.sortBy = state.sortBy;
  els.exportNodes.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
    cb.checked = state.exportConfig.nodes.has(cb.value);
  });
  els.exportOnlyLiked.checked = state.exportConfig.onlyLiked;
  els.exportSort.querySelectorAll(".bs-seg-btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.expSort === state.exportConfig.sortBy);
  });
  els.exportResult.hidden = true;
  els.exportResult.classList.remove("is-error");
  els.openFolderBtn.hidden = !state.lastExportDir;
  updateExportDialogSummary();
  els.exportDialog.showModal();
}

async function runExport() {
  els.exportRunBtn.disabled = true;
  els.exportRunBtn.textContent = "导出中…";
  els.exportResult.hidden = true;
  els.exportResult.classList.remove("is-error");

  const exportSortDir =
    state.exportConfig.sortBy === "stars"
      ? state.sortBy === "stars" && state.sortDir === "asc"
        ? "desc"
        : "asc"
      : state.sortDir;

  try {
    const res = await apiPost("/api/book/export", {
      nodes: [...state.exportConfig.nodes],
      minStars: state.exportConfig.minStars,
      onlyLiked: state.exportConfig.onlyLiked,
      sortBy: state.exportConfig.sortBy,
      sortDir: exportSortDir,
      includeAllIndexes: state.exportConfig.includeAllIndexes,
    });
    state.lastExportDir = res.outputDir;
    els.exportResult.hidden = false;
    els.exportResult.textContent = `已导出到 selected/${res.folderName}/（${res.files.join("、")}，共 ${res.total} 条）`;
    els.openFolderBtn.hidden = false;
  } catch (err) {
    els.exportResult.hidden = false;
    els.exportResult.classList.add("is-error");
    els.exportResult.textContent = err.message;
  } finally {
    els.exportRunBtn.textContent = "导出到 iCloud";
    updateExportDialogSummary();
  }
}

// ---------- 事件绑定 ----------
function bindEvents() {
  els.nodeTabs.forEach((btn) => {
    btn.addEventListener("click", () => {
      switchNode(btn.dataset.node);
      btn.blur();
    });
  });

  els.hiddenNodeBtn.addEventListener("click", () => {
    switchNode(state.currentNode === "hidden" ? "all" : "hidden");
    els.hiddenNodeBtn.blur();
  });

  POPOVER_PAIRS.forEach(({ key, btn, pop }) => {
    pop.addEventListener("toggle", (e) => {
      const open = e.newState === "open";
      btn.setAttribute("aria-expanded", String(open));
      if (open) {
        renderPopoverByKey(key);
        positionPopoverFallback(btn, pop);
      }
    });
  });

  $$(".bs-pop-clear").forEach((btn) => {
    btn.addEventListener("click", () => {
      const facet = btn.dataset.clearFacet;
      if (facet === "time") state.filters.times.clear();
      else if (facet === "location") state.filters.locations.clear();
      else if (facet === "type") state.filters.types.clear();
      else if (facet === "star") state.filters.star = "all";
      applyFilterChange();
    });
  });

  els.locSearch.addEventListener("input", () => {
    state.locationQuery = els.locSearch.value;
    renderLocationPopover();
  });

  if (els.searchInput) {
    els.searchInput.addEventListener("input", () => {
      state.filters.query = els.searchInput.value;
      if (els.searchClearBtn) els.searchClearBtn.hidden = !els.searchInput.value;
      applyFilterChange();
    });
    els.searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (els.searchInput.value) {
          els.searchInput.value = "";
          state.filters.query = "";
          if (els.searchClearBtn) els.searchClearBtn.hidden = true;
          applyFilterChange();
        }
        els.searchInput.blur();
      }
    });
  }

  if (els.searchClearBtn) {
    els.searchClearBtn.addEventListener("click", () => {
      if (els.searchInput) els.searchInput.value = "";
      state.filters.query = "";
      els.searchClearBtn.hidden = true;
      applyFilterChange();
      els.searchInput?.focus();
    });
  }

  els.filterLikeBtn.addEventListener("click", () => {
    state.filters.likedOnly = !state.filters.likedOnly;
    applyFilterChange();
    els.filterLikeBtn.blur();
  });

  els.filterResetBtn.addEventListener("click", () => {
    clearAllFilters();
    els.filterResetBtn.blur();
  });

  els.emptyResetBtn.addEventListener("click", () => {
    clearAllFilters();
    els.emptyResetBtn.blur();
  });

  els.sortDirBtn.addEventListener("click", () => {
    state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
    applyFilterChange();
    els.sortDirBtn.blur();
  });

  els.prevBtn.addEventListener("click", () => step(-1));
  els.nextBtn.addEventListener("click", () => step(1));

  els.starBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const rec = currentRecord();
      if (!rec) return;
      const clicked = Number(btn.dataset.star);
      const cur = getStars(rec.key);
      setCurrentStars(cur === clicked ? 0 : clicked);
    });
  });

  els.likeBtn.addEventListener("click", () => {
    toggleCurrentLike();
    els.likeBtn.blur();
  });

  els.clearStarBtn.addEventListener("click", () => setCurrentStars(0));

  const validFits = new Set(["fill", "fit", "keep", "frame"]);
  if (!validFits.has(state.indesignFitMode)) state.indesignFitMode = "fill";
  els.idFitSelect.value = state.indesignFitMode;
  els.idActivateCb.checked = state.indesignActivate;

  els.idPlaceBtn.addEventListener("click", () => {
    placeCurrentInInDesign();
    els.idPlaceBtn.blur();
  });

  els.idFitSelect.addEventListener("change", () => {
    state.indesignFitMode = els.idFitSelect.value;
    localStorage.setItem("bs_id_fit_mode", state.indesignFitMode);
    els.idFitSelect.blur();
  });

  els.idActivateCb.addEventListener("change", () => {
    state.indesignActivate = els.idActivateCb.checked;
    localStorage.setItem("bs_id_activate", state.indesignActivate ? "1" : "0");
    els.idActivateCb.blur();
  });

  els.noteInput.addEventListener("input", () => {
    const rec = currentRecord();
    if (!rec) return;
    if (state.pendingNote && state.pendingNote.rec.key !== rec.key) {
      flushPendingNote();
    }
    clearTimeout(state.noteTimer);
    const val = els.noteInput.value;
    state.pendingNote = { rec, val };
    state.noteTimer = setTimeout(() => {
      state.noteTimer = null;
      const pending = state.pendingNote;
      state.pendingNote = null;
      if (pending) {
        persistRecordState(pending.rec, getStars(pending.rec.key), getLiked(pending.rec.key), pending.val);
      }
    }, 360);
  });

  els.noteInput.addEventListener("blur", () => {
    flushPendingNote();
  });

  els.noteInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape" || e.key === "Enter") {
      e.preventDefault();
      els.noteInput.blur();
    }
  });

  els.stripToggle.addEventListener("click", () => {
    const collapsed = document.body.classList.toggle("is-strip-collapsed");
    els.stripToggle.title = collapsed ? "展开缩略图条" : "折叠缩略图条";
    els.stripToggle.setAttribute("aria-label", els.stripToggle.title);
  });

  els.refreshBtn.addEventListener("click", async () => {
    await loadData(currentRecord()?.key || null, { refreshOrigin: true });
    showToast("已刷新（含原片库索引）");
  });

  els.exportOpenBtn.addEventListener("click", openExportDialog);
  els.exportClose.addEventListener("click", () => els.exportDialog.close());
  els.exportRunBtn.addEventListener("click", runExport);

  els.openFolderBtn.addEventListener("click", async () => {
    if (!state.lastExportDir) return;
    try {
      await apiPost("/api/book/open-folder", { dir: state.lastExportDir });
    } catch (err) {
      showToast(err.message, { isError: true });
    }
  });

  els.exportNodes.addEventListener("change", (e) => {
    const cb = e.target;
    if (!(cb instanceof HTMLInputElement)) return;
    if (cb.checked) state.exportConfig.nodes.add(cb.value);
    else state.exportConfig.nodes.delete(cb.value);
    updateExportDialogSummary();
  });

  els.exportStars.addEventListener("click", (e) => {
    const btn = e.target.closest(".bs-seg-btn");
    if (!btn) return;
    state.exportConfig.minStars = Number(btn.dataset.minStars);
    els.exportStars.querySelectorAll(".bs-seg-btn").forEach((b) => {
      b.classList.toggle("is-active", b === btn);
    });
    updateExportDialogSummary();
  });

  els.exportSort.addEventListener("click", (e) => {
    const btn = e.target.closest(".bs-seg-btn");
    if (!btn) return;
    state.exportConfig.sortBy = btn.dataset.expSort;
    els.exportSort.querySelectorAll(".bs-seg-btn").forEach((b) => {
      b.classList.toggle("is-active", b === btn);
    });
  });

  els.exportOnlyLiked.addEventListener("change", () => {
    state.exportConfig.onlyLiked = els.exportOnlyLiked.checked;
    updateExportDialogSummary();
  });

  els.exportAllIndexes.addEventListener("change", () => {
    state.exportConfig.includeAllIndexes = els.exportAllIndexes.checked;
    updateExportDialogSummary();
  });

  // Safari 不支持 <dialog closedby="any"> 时的点击外部关闭兜底
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    let pressedOutside = false;
    const isOutside = (e) => {
      const r = els.exportDialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    els.exportDialog.addEventListener("pointerdown", (e) => {
      pressedOutside = isOutside(e);
    });
    els.exportDialog.addEventListener("pointerup", (e) => {
      if (pressedOutside && isOutside(e)) els.exportDialog.close();
    });
  }

  // 全局键盘操作：Cmd/Ctrl+K 或 / 聚焦搜索，←/→(A/D) 循环切换标点，↑/↓(W/S) 循环切换当前标点图片，Space/C/1/2/3/L/P
  document.addEventListener("keydown", (e) => {
    if (els.exportDialog.open || hasOpenPopover()) return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key === "k" || e.key === "K")) {
      if (els.searchInput) {
        e.preventDefault();
        els.searchInput.focus();
        els.searchInput.select();
      }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

    const key = e.key;
    if (key === "/") {
      if (els.searchInput) {
        e.preventDefault();
        els.searchInput.focus();
        els.searchInput.select();
      }
      return;
    }
    if (key === "ArrowLeft" || key === "a" || key === "A") {
      e.preventDefault();
      step(-1);
    } else if (key === "ArrowRight" || key === "d" || key === "D") {
      e.preventDefault();
      step(1);
    } else if (key === "ArrowUp" || key === "w" || key === "W") {
      e.preventDefault();
      stepMedia(-1);
    } else if (key === "ArrowDown" || key === "s" || key === "S") {
      e.preventDefault();
      stepMedia(1);
    } else if (e.code === "Space" || key === " ") {
      e.preventDefault();
      cycleCurrentStars();
    } else if (key === "c" || key === "C") {
      e.preventDefault();
      setCurrentStars(0);
    } else if (key === "1" || key === "2" || key === "3") {
      e.preventDefault();
      setCurrentStars(Number(key));
    } else if (key === "l" || key === "L") {
      e.preventDefault();
      toggleCurrentLike();
    } else if (key === "p" || key === "P") {
      e.preventDefault();
      placeCurrentInInDesign();
    }
  });
}

async function loadData(preserveKey = null, { refreshOrigin = false } = {}) {
  try {
    const data = await apiPost("/api/book/state", refreshOrigin ? { refreshOrigin: true } : {});
    applyTheme(data.theme);
    state.nodes = data.nodes || { own: [], contributed: [], hidden: [] };
    state.items = data.selection?.items || {};
    state.lastExportDir = data.selection?.lastExport?.outputDir || "";
    pruneFiltersForCurrentNode();
    rebuildFiltered(preserveKey);
    updateTopbarCounts();
    renderFilmstrip();
    renderCurrent();
    refreshOpenPopover();
  } catch (err) {
    els.empty.hidden = false;
    els.emptyText.textContent = `加载失败：${err.message}`;
    els.emptyResetBtn.hidden = true;
  }
}

bindEvents();
loadData();
