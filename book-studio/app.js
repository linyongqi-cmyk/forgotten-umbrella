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
};

const state = {
  nodes: { own: [], contributed: [], hidden: [] },
  items: {},
  currentNode: "own",
  sortBy: "time",
  sortDir: "asc",
  starFilter: "all",
  filtered: [],
  currentIndex: 0,
  activeMediaIndex: 0,
  exportConfig: {
    minStars: 1,
    sortBy: "time",
    nodes: new Set(["own"]),
    includeAllIndexes: false,
  },
  lastExportDir: "",
  toastTimer: null,
  noteTimer: null,
  preloadCache: new Set(),
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const els = {
  starFilter: $("#bs-star-filter"),
  progress: $("#bs-progress"),
  selectedCount: $("#bs-selected-count"),
  refreshBtn: $("#bs-refresh-btn"),
  exportOpenBtn: $("#bs-export-open-btn"),
  prevBtn: $("#bs-prev-btn"),
  nextBtn: $("#bs-next-btn"),
  mediaViewport: $("#bs-media-viewport"),
  empty: $("#bs-empty"),
  stageImg: null,
  stageVideo: null,
  submedia: $("#bs-submedia"),
  recId: $("#bs-rec-id"),
  mediaBadge: $("#bs-media-badge"),
  titleJa: $("#bs-title-ja"),
  titleEn: $("#bs-title-en"),
  starBtns: $$(".bs-star-btn"),
  clearStarBtn: $("#bs-clear-star-btn"),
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
  exportAllIndexes: $("#bs-export-all-indexes"),
  exportPreview: $("#bs-export-preview"),
  exportResult: $("#bs-export-result"),
  exportRunBtn: $("#bs-export-run-btn"),
  openFolderBtn: $("#bs-open-folder-btn"),
  toast: $("#bs-toast"),
};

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

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2000);
}

function getStars(key) {
  return Number(state.items[key]?.stars) || 0;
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

function sortList(list) {
  const dir = state.sortDir === "desc" ? -1 : 1;
  return list.toSorted((a, b) => {
    let c = 0;
    if (state.sortBy === "location") {
      const la = isUnknownVal(a.prefecture) ? "\uffff" : a.prefecture;
      const lb = isUnknownVal(b.prefecture) ? "\uffff" : b.prefecture;
      c = cmpText(la, lb) * dir;
    } else if (state.sortBy === "type") {
      const ta = isUnknownVal(a.typeLabel) ? "\uffff" : a.typeLabel;
      const tb = isUnknownVal(b.typeLabel) ? "\uffff" : b.typeLabel;
      c = cmpText(ta, tb) * dir;
    } else {
      const ta = a.timestamp ?? Number.POSITIVE_INFINITY;
      const tb = b.timestamp ?? Number.POSITIVE_INFINITY;
      c = (ta - tb) * dir;
    }
    if (c !== 0) return c;
    const ta = a.timestamp ?? Number.POSITIVE_INFINITY;
    const tb = b.timestamp ?? Number.POSITIVE_INFINITY;
    if (ta !== tb) return ta - tb;
    if (a.sourceIndex !== b.sourceIndex) return a.sourceIndex - b.sourceIndex;
    return cmpText(a.labelId, b.labelId);
  });
}

function matchesStarFilter(rec) {
  const s = getStars(rec.key);
  if (state.starFilter === "all") return true;
  if (state.starFilter === "rated") return s > 0;
  if (state.starFilter === "unrated") return s === 0;
  return s === Number(state.starFilter);
}

function rebuildFiltered(preserveKey = null) {
  const source = state.nodes[state.currentNode] || [];
  state.filtered = sortList(source.filter(matchesStarFilter));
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

function updateTopbarCounts() {
  for (const node of ["own", "contributed", "hidden"]) {
    const el = document.querySelector(`[data-node-count="${node}"]`);
    if (el) el.textContent = String((state.nodes[node] || []).length);
  }
  const curList = state.nodes[state.currentNode] || [];
  const ratedCount = curList.filter((r) => getStars(r.key) > 0).length;
  els.selectedCount.textContent = String(ratedCount);

  $$(".bs-sort .bs-seg-btn").forEach((btn) => {
    const active = btn.dataset.sort === state.sortBy;
    btn.classList.toggle("is-active", active);
    const dirEl = btn.querySelector(".bs-sort-dir");
    if (dirEl) dirEl.textContent = active ? (state.sortDir === "asc" ? "↑" : "↓") : "";
  });
}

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
    els.empty.textContent = rec ? "无图片文件" : "暂无符合条件的记录";
    els.submedia.hidden = true;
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
      img.src = active.srcUrl;
    }
    img.alt = rec.labelId;
  }

  if (media.length > 1) {
    els.submedia.hidden = false;
    els.submedia.innerHTML = "";
    media.forEach((m, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "bs-sub-thumb" + (idx === state.activeMediaIndex ? " is-active" : "");
      btn.title = m.title || m.file;
      if (m.isVideo) {
        btn.innerHTML = `<span class="bs-sub-video-tag">${META_ICONS.play}</span>`;
      } else {
        const img = document.createElement("img");
        img.src = m.thumbUrl;
        img.alt = "";
        img.loading = "lazy";
        btn.appendChild(img);
      }
      btn.addEventListener("click", () => {
        state.activeMediaIndex = idx;
        renderStageMedia(rec);
      });
      els.submedia.appendChild(btn);
    });
  } else {
    els.submedia.hidden = true;
    els.submedia.innerHTML = "";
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
    els.mediaBadge.hidden = true;
    els.titleJa.hidden = true;
    els.titleEn.hidden = true;
    renderStarsUI(0);
    els.metaList.innerHTML = "";
    els.storyBlock.hidden = true;
    els.noteInput.value = "";
    els.noteInput.disabled = true;
    return;
  }

  els.recId.textContent = rec.labelId;
  const extraCount = Math.max(0, (rec.media?.length || 0) - 1);
  if (extraCount > 0) {
    els.mediaBadge.hidden = false;
    els.mediaBadge.textContent = `+${extraCount} 补充`;
  } else {
    els.mediaBadge.hidden = true;
  }

  els.titleJa.hidden = !rec.titleJa;
  els.titleJa.textContent = rec.titleJa;
  els.titleEn.hidden = !rec.titleEn;
  els.titleEn.textContent = rec.titleEn;

  renderStarsUI(getStars(rec.key));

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
    btn.addEventListener("click", () => goToIndex(idx));
    frag.appendChild(btn);
  });
  els.stripTrack.appendChild(frag);
  scrollActiveStripIntoView("auto");
}

function updateStripItemStars(key) {
  const btn = els.stripTrack.querySelector(`.bs-strip-item[data-key="${CSS.escape(key)}"]`);
  if (!btn) return;
  btn.querySelector(".bs-strip-dots")?.remove();
  const stars = getStars(key);
  if (stars > 0) btn.insertAdjacentHTML("beforeend", buildStripDots(stars));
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
  els.prevBtn.disabled = state.currentIndex <= 0;
  els.nextBtn.disabled = state.currentIndex >= total - 1;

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
  state.currentIndex = clamped;
  renderCurrent();
}

function step(delta) {
  if (!state.filtered.length) return;
  const next = state.currentIndex + delta;
  if (next < 0 || next >= state.filtered.length) return;
  state.currentIndex = next;
  renderCurrent();
}

async function persistRecordState(rec, stars, note) {
  if (stars === 0 && !note.trim()) {
    delete state.items[rec.key];
  } else {
    state.items[rec.key] = { stars, note };
  }
  renderStarsUI(stars);
  updateTopbarCounts();
  updateStripItemStars(rec.key);

  try {
    await apiPost("/api/book/save-selection", { key: rec.key, stars, note });
  } catch (err) {
    showToast(`保存失败：${err.message}`);
  }
}

function setCurrentStars(nextStars) {
  const rec = currentRecord();
  if (!rec) return;
  const stars = Math.min(3, Math.max(0, nextStars));
  persistRecordState(rec, stars, getNote(rec.key));
}

function cycleCurrentStars() {
  const rec = currentRecord();
  if (!rec) return;
  const cur = getStars(rec.key);
  setCurrentStars((cur + 1) % 4);
}

// ---------- 导出弹窗 ----------
function countMatchingForExport(node, minStars) {
  return (state.nodes[node] || []).filter((r) => getStars(r.key) >= minStars).length;
}

function updateExportDialogSummary() {
  const { minStars, nodes, includeAllIndexes } = state.exportConfig;
  let total = 0;
  const files = [];

  for (const node of ["own", "contributed", "hidden"]) {
    const n = countMatchingForExport(node, minStars);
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
    els.exportPreview.textContent = "当前条件下暂无已标星记录";
    els.exportRunBtn.disabled = true;
  }
}

function openExportDialog() {
  state.exportConfig.nodes = new Set([state.currentNode]);
  state.exportConfig.sortBy = state.sortBy;
  els.exportNodes.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
    cb.checked = state.exportConfig.nodes.has(cb.value);
  });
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

  try {
    const res = await apiPost("/api/book/export", {
      nodes: [...state.exportConfig.nodes],
      minStars: state.exportConfig.minStars,
      sortBy: state.exportConfig.sortBy,
      sortDir: state.sortDir,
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
  $$(".bs-nodes .bs-seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const node = btn.dataset.node;
      if (node === state.currentNode) return;
      state.currentNode = node;
      $$(".bs-nodes .bs-seg-btn").forEach((b) => {
        const active = b.dataset.node === node;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-selected", String(active));
      });
      state.currentIndex = 0;
      rebuildFiltered();
      updateTopbarCounts();
      renderFilmstrip();
      renderCurrent();
    });
  });

  $$(".bs-sort .bs-seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextSort = btn.dataset.sort;
      const keepKey = currentRecord()?.key || null;
      if (state.sortBy === nextSort) {
        state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
      } else {
        state.sortBy = nextSort;
        state.sortDir = "asc";
      }
      rebuildFiltered(keepKey);
      updateTopbarCounts();
      renderFilmstrip();
      renderCurrent();
    });
  });

  els.starFilter.addEventListener("change", () => {
    const keepKey = currentRecord()?.key || null;
    state.starFilter = els.starFilter.value;
    els.starFilter.blur();
    rebuildFiltered(keepKey);
    renderFilmstrip();
    renderCurrent();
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

  els.clearStarBtn.addEventListener("click", () => setCurrentStars(0));

  els.noteInput.addEventListener("input", () => {
    const rec = currentRecord();
    if (!rec) return;
    clearTimeout(state.noteTimer);
    const val = els.noteInput.value;
    state.noteTimer = setTimeout(() => {
      persistRecordState(rec, getStars(rec.key), val);
    }, 360);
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
    await loadData(currentRecord()?.key || null);
    showToast("已刷新");
  });

  els.exportOpenBtn.addEventListener("click", openExportDialog);
  els.exportClose.addEventListener("click", () => els.exportDialog.close());
  els.exportRunBtn.addEventListener("click", runExport);

  els.openFolderBtn.addEventListener("click", async () => {
    if (!state.lastExportDir) return;
    try {
      await apiPost("/api/book/open-folder", { dir: state.lastExportDir });
    } catch (err) {
      showToast(err.message);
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

  // 全局键盘操作（方向键 + WASD + Space + C + 1/2/3）
  document.addEventListener("keydown", (e) => {
    if (els.exportDialog.open) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

    const key = e.key;
    if (key === "ArrowLeft" || key === "ArrowUp" || key === "a" || key === "A" || key === "w" || key === "W") {
      e.preventDefault();
      step(-1);
    } else if (key === "ArrowRight" || key === "ArrowDown" || key === "d" || key === "D" || key === "s" || key === "S") {
      e.preventDefault();
      step(1);
    } else if (e.code === "Space" || key === " ") {
      e.preventDefault();
      cycleCurrentStars();
    } else if (key === "c" || key === "C") {
      e.preventDefault();
      setCurrentStars(0);
    } else if (key === "1" || key === "2" || key === "3") {
      e.preventDefault();
      setCurrentStars(Number(key));
    }
  });
}

async function loadData(preserveKey = null) {
  try {
    const data = await apiPost("/api/book/state");
    applyTheme(data.theme);
    state.nodes = data.nodes || { own: [], contributed: [], hidden: [] };
    state.items = data.selection?.items || {};
    state.lastExportDir = data.selection?.lastExport?.outputDir || "";
    rebuildFiltered(preserveKey);
    updateTopbarCounts();
    renderFilmstrip();
    renderCurrent();
  } catch (err) {
    els.empty.hidden = false;
    els.empty.textContent = `加载失败：${err.message}`;
  }
}

bindEvents();
loadData();
