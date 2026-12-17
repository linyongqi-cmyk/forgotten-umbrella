import { showLeftPanelOverlay } from "../editor-panel-utils.js";
import { submissionReadErrorMessage } from "../../scripts/editor-feedback.mjs";
import { escapeHtml } from "../record-format.mjs";

// ---- 投稿收件箱（仅本机）：拉 Google 表单投稿 → 审核/改信息/定坐标 → 增加为正式标点 ----

// 投稿时间戳 → 年月（分组用）/ 年月日（显示用）。Google 时间戳含「下午」等本地化词，
// new Date 认不了，所以直接正则抽前面的「四位年 + 月 + 日」。都抽不到就回退原文。
function inboxSubmissionDate(sub) {
  const raw = String(sub.timestamp || "").trim();
  const m = raw.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  if (m) {
    const mo = String(m[2]).padStart(2, "0");
    const day = String(m[3]).padStart(2, "0");
    return { month: `${m[1]}-${mo}`, ymd: `${m[1]}-${mo}-${day}` };
  }
  return { month: raw || "未知时间", ymd: raw || "?" };
}

function inboxSubmitterName(sub) {
  const s = (sub.submitter || "").trim();
  return s || "Anonymous";
}

// 内容段落默认文字（和后端 buildBlocks 一致：观察/环境/追加メモ + 记忆天气）。
function inboxDefaultBlocksText(sub) {
  const parts = [];
  [sub.observation, sub.surroundings, sub.additionalNotes].forEach((t) => {
    if (t && t.trim()) {
      parts.push(t.trim());
    }
  });
  const w = (sub.weather || "").trim();
  if (w && !/覚えていない|don'?t remember/i.test(w)) {
    parts.push(`（投稿者记忆的天气 / Weather as recalled: ${w}）`);
  }
  return parts.join("\n\n");
}

export function createInboxController({
  state,
  loadUmbrellaData,
  render,
  openEditor,
  switchToMapView,
  centerInEditorGap,
  closeOtherWorkbenchTools,
  apiPost,
  showEditorToast,
}) {
  const inboxState = {
    modal: null,
    listEl: null,
    detailEl: null,
    submissions: [],
    currentKey: null,
    collapsed: new Set(),
    thumbCache: new Map(),
    thumbPending: new Set(),
    thumbQueue: [],
    thumbActive: 0,
  };

  function pumpInboxThumbQueue() {
    const MAX_CONCURRENCY = 4;
    while (inboxState.thumbActive < MAX_CONCURRENCY && inboxState.thumbQueue.length > 0) {
      const fileId = inboxState.thumbQueue.shift();
      if (!fileId || inboxState.thumbCache.has(fileId)) {
        inboxState.thumbPending.delete(fileId);
        continue;
      }
      inboxState.thumbActive += 1;
      apiPost("/api/submissions/photo", { fileId })
        .then((res) => {
          if (res?.dataUrl) {
            inboxState.thumbCache.set(fileId, res.dataUrl);
            const escaped = typeof CSS !== "undefined" && typeof CSS.escape === "function"
              ? CSS.escape(fileId)
              : String(fileId).replace(/["\\]/g, "\\$&");
            const liveSlot = inboxState.listEl?.querySelector(`[data-inbox-thumb="${escaped}"]`);
            if (liveSlot) {
              liveSlot.innerHTML = `<img src="${escapeHtml(res.dataUrl)}" alt="" />`;
            }
          }
        })
        .catch(() => {
          // 忽略单张缩略图加载失败，详情页会单独提示
        })
        .finally(() => {
          inboxState.thumbPending.delete(fileId);
          inboxState.thumbActive -= 1;
          pumpInboxThumbQueue();
        });
    }
  }

  function buildInboxModal() {
    const modal = document.createElement("div");
    modal.className = "editor-inbox-modal";
    modal.hidden = true;
    modal.innerHTML = `
    <div class="editor-inbox-card" role="dialog" aria-label="投稿收件箱">
      <header class="editor-inbox-head">
        <div class="editor-inbox-head-left">
          <button type="button" class="editor-inbox-back editor-icon-btn" aria-label="返回列表" title="返回列表" hidden><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg></button>
          <strong class="editor-inbox-title">投稿收件箱</strong>
        </div>
        <div class="editor-inbox-head-actions">
          <button type="button" class="editor-inbox-refresh editor-icon-btn" aria-label="刷新" title="刷新"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M3 21v-5h5"/></svg></button>
          <button type="button" class="editor-inbox-close" aria-label="关闭"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x preview-icon" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
        </div>
      </header>
      <div class="editor-inbox-body">
        <div class="editor-inbox-list"></div>
        <div class="editor-inbox-detail"></div>
      </div>
    </div>`;
    document.body.appendChild(modal);
    inboxState.modal = modal;
    inboxState.cardEl = modal.querySelector(".editor-inbox-card");
    inboxState.backBtn = modal.querySelector(".editor-inbox-back");
    inboxState.titleEl = modal.querySelector(".editor-inbox-title");
    inboxState.listEl = modal.querySelector(".editor-inbox-list");
    inboxState.detailEl = modal.querySelector(".editor-inbox-detail");
    inboxState.backBtn.addEventListener("click", () => setInboxView("list"));
    modal.querySelector(".editor-inbox-close").addEventListener("click", closeInbox);
    modal.querySelector(".editor-inbox-refresh").addEventListener("click", loadInbox);
    modal.addEventListener("click", (event) => {
      if (event.target === modal) {
        closeInbox();
      }
    });
  }

  function openInbox() {
    closeOtherWorkbenchTools("inbox");
    if (!inboxState.modal) {
      buildInboxModal();
    }
    showLeftPanelOverlay(inboxState.modal);
    loadInbox();
  }

  function closeInbox() {
    if (inboxState.modal) {
      inboxState.modal.hidden = true;
    }
  }

  function setInboxView(mode, titleText) {
    const isDetail = mode === "detail";
    inboxState.cardEl?.classList.toggle("is-detail-view", isDetail);
    if (inboxState.backBtn) inboxState.backBtn.hidden = !isDetail;
    if (inboxState.titleEl) inboxState.titleEl.textContent = isDetail ? (titleText || "投稿详情") : "投稿收件箱";
  }

  async function loadInbox() {
    setInboxView("list");
    inboxState.listEl.innerHTML = `<p class="editor-inbox-empty">读取中…</p>`;
    inboxState.detailEl.replaceChildren();
    inboxState.currentKey = null;
    try {
      const res = await apiPost("/api/submissions/list", {});
      inboxState.submissions = res.submissions || [];
      renderInboxList();
    } catch (error) {
      inboxState.listEl.innerHTML = `<p class="editor-inbox-empty">读取失败：${escapeHtml(submissionReadErrorMessage(error.message))}</p>`;
    }
  }

  function inboxItemHtml(s) {
    const badge = s.imported ? `<span class="editor-inbox-badge">已导入</span>` : "";
    const done = s.imported ? " is-imported" : "";
    const subParts = [inboxSubmitterName(s), inboxSubmissionDate(s).ymd, (s.location || "").trim()].filter(Boolean);
    const firstPhotoId = s.mainPhotoIds?.[0] || s.additionalPhotoIds?.[0] || "";
    const cachedSrc = firstPhotoId ? inboxState.thumbCache.get(firstPhotoId) : "";
    const thumbInner = cachedSrc
      ? `<img src="${escapeHtml(cachedSrc)}" alt="" />`
      : firstPhotoId
        ? `<span class="editor-inbox-thumb-ph"></span>`
        : `<span class="editor-inbox-thumb-ph">无图</span>`;
    return `<button type="button" class="editor-inbox-item${done}" data-key="${escapeHtml(s.rowKey)}">
      <span class="editor-inbox-item-thumb" data-inbox-thumb="${escapeHtml(firstPhotoId)}">${thumbInner}</span>
      <div class="editor-inbox-item-main">
        <span class="editor-inbox-item-title">${escapeHtml(s.folderId || "(待定 id)")}${badge}</span>
        <span class="editor-inbox-item-sub">${escapeHtml(subParts.join(" · "))}</span>
      </div>
      <span class="editor-inbox-item-arrow" aria-hidden="true">›</span>
    </button>`;
  }

  function renderInboxList() {
    const subs = inboxState.submissions;
    const listEl = inboxState.listEl;
    if (subs.length === 0) {
      listEl.innerHTML = `<p class="editor-inbox-empty">表单里还没有投稿。</p>`;
      return;
    }
    // 按投稿月份分组（用户 1.2），每组可折叠。
    const groups = new Map();
    subs.forEach((s) => {
      const key = inboxSubmissionDate(s).month;
      if (!groups.has(key)) {
        groups.set(key, []);
      }
      groups.get(key).push(s);
    });
    const collapsed = inboxState.collapsed;
    listEl.innerHTML = [...groups.entries()]
      .map(([month, items]) => {
        const isCollapsed = collapsed.has(month);
        return `<div class="editor-inbox-group${isCollapsed ? " is-collapsed" : ""}">
        <button type="button" class="editor-inbox-group-head" data-month="${escapeHtml(month)}">
          <span class="editor-inbox-group-caret">▾</span>
          <span class="editor-inbox-group-title">${escapeHtml(month)}</span>
          <span class="editor-inbox-group-count">${items.length}</span>
        </button>
        <div class="editor-inbox-group-body">${items.map(inboxItemHtml).join("")}</div>
      </div>`;
      })
      .join("");
    listEl.querySelectorAll(".editor-inbox-group-head").forEach((head) => {
      head.addEventListener("click", () => {
        const m = head.dataset.month;
        if (collapsed.has(m)) {
          collapsed.delete(m);
        } else {
          collapsed.add(m);
        }
        renderInboxList();
      });
    });
    listEl.querySelectorAll(".editor-inbox-item").forEach((btn) => {
      btn.addEventListener("click", () => openInboxDetail(btn.dataset.key));
    });
    listEl.querySelectorAll("[data-inbox-thumb]").forEach((slot) => {
      const fileId = slot.dataset.inboxThumb;
      if (!fileId || inboxState.thumbCache.has(fileId) || inboxState.thumbPending.has(fileId)) return;
      inboxState.thumbPending.add(fileId);
      inboxState.thumbQueue.push(fileId);
    });
    pumpInboxThumbQueue();
  }

  // 收件箱右侧「只看信息、不编辑」（用户 1.3）。所有修改进编辑器做。
  function openInboxDetail(key) {
    const sub = inboxState.submissions.find((s) => s.rowKey === key);
    if (!sub) {
      return;
    }
    inboxState.currentKey = key;
    renderInboxList();
    setInboxView("detail", sub.folderId || "投稿详情");
    const d = inboxState.detailEl;
    const content = inboxDefaultBlocksText(sub);
    const row = (label, val) =>
      val ? `<div class="editor-inbox-info-row"><dt>${label}</dt><dd>${escapeHtml(val)}</dd></div>` : "";
    d.innerHTML = `
    <div class="editor-inbox-photos"></div>
    <dl class="editor-inbox-info">
      ${row("文件夹 ID", sub.folderId || "(导入时生成)")}
      ${row("投稿者", inboxSubmitterName(sub))}
      ${row("投稿时间", inboxSubmissionDate(sub).ymd)}
      ${row("发现时间", sub.dateFound)}
      ${row("地点", sub.location)}
    </dl>
    ${
      content
        ? `<div class="editor-inbox-content"><dt>内容</dt><p>${escapeHtml(content).replace(/\n/g, "<br>")}</p></div>`
        : ""
    }
    <div class="editor-inbox-actions">
      <button type="button" class="ib-import">导入并编辑</button>
      <span class="ib-status"></span>
    </div>
    <p class="editor-inbox-hint">点击将生成待审核草稿并打开编辑器，主图若有 GPS 会自动定位。</p>`;

    // 主图若有 GPS，记下来当导入时的初始坐标（不再让用户手填）。
    const picked = { coords: null };
    renderInboxPhotos(sub, d.querySelector(".editor-inbox-photos"), (lat, lng) => {
      if (!picked.coords && Number.isFinite(lat) && Number.isFinite(lng)) {
        picked.coords = { lat, lng };
      }
    });

    const importBtn = d.querySelector(".ib-import");
    const status = d.querySelector(".ib-status");
    if (sub.imported) {
      importBtn.disabled = true;
      importBtn.textContent = "已导入";
      status.textContent = "这条已经导入过了。";
    }
    importBtn.addEventListener("click", () => doInboxImport(sub, d, picked));
  }

  async function renderInboxPhotos(sub, container, onMainCoords) {
    const ids = [...sub.mainPhotoIds, ...sub.additionalPhotoIds];
    container.innerHTML = ids.map(() => `<div class="editor-inbox-photo is-loading">加载中…</div>`).join("");
    const slots = container.querySelectorAll(".editor-inbox-photo");
    ids.forEach(async (fileId, i) => {
      const slot = slots[i];
      if (!slot) {
        return;
      }
      try {
        const res = await apiPost("/api/submissions/photo", { fileId });
        if (res.heic) {
          slot.className = "editor-inbox-photo is-heic";
          slot.innerHTML = `<span>HEIC 自动转换失败<br>浏览器打不开<br>导入后请手动转 jpg</span>`;
          return;
        }
        slot.className = "editor-inbox-photo";
        // 照片 + 它的 EXIF（拍摄时间 / GPS 坐标）。读不到就显示「无 EXIF」。
        const exif = res.exif || {};
        const gps = exif.coordinates;
        const hasGps = gps && Number.isFinite(gps.lat) && Number.isFinite(gps.lng);
        const parts = [];
        const inlineIco = (inner) =>
          `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width:1em;height:1em;vertical-align:-0.15em">${inner}</svg>`;
        if (res.convertedFromHeic) {
          parts.push("HEIC→JPG");
        }
        if (exif.dateTime) {
          parts.push(`${inlineIco('<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>')} ${escapeHtml(exif.dateTime)}`);
        }
        if (hasGps) {
          parts.push(
            `${inlineIco('<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>')} ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}`,
          );
        }
        const metaHtml = parts.length
          ? `<div class="editor-inbox-photo-exif">${parts.join(" · ")}</div>`
          : `<div class="editor-inbox-photo-exif is-empty">无 EXIF</div>`;
        slot.innerHTML = `<img src="${res.dataUrl}" alt="" />${metaHtml}`;
        // 主图（第一张）的 GPS 回报给详情，导入时当初始坐标。
        if (hasGps && i === 0 && typeof onMainCoords === "function") {
          onMainCoords(gps.lat, gps.lng);
        }
      } catch {
        slot.className = "editor-inbox-photo is-error";
        slot.textContent = "加载失败";
      }
    });
  }

  async function doInboxImport(sub, d, picked) {
    const importBtn = d.querySelector(".ib-import");
    const status = d.querySelector(".ib-status");
    const coords = picked && picked.coords ? picked.coords : null;
    importBtn.disabled = true;
    status.textContent = "导入中…";
    try {
      // 只传 rowKey + 主图 GPS（若有）；署名/时间/地点/内容用投稿原值（后端回退），进编辑器再改。
      const res = await apiPost("/api/submissions/import", { rowKey: sub.rowKey, coords });
      sub.imported = true;
      // 刷新数据 → 关收件箱 → 直接打开完整编辑器继续改。
      state.umbrellas = await loadUmbrellaData();
      render();
      closeInbox();
      openEditor(res.id);
      switchToMapView();
      const targetCoords = coords || res.coordinates || null;
      if (targetCoords) {
        centerInEditorGap(targetCoords);
      }
      const notes = [];
      if (res.convertedHeicCount) {
        notes.push(`${res.convertedHeicCount} 张 HEIC 已自动转 jpg`);
      }
      if (res.heicCount) {
        notes.push(`${res.heicCount} 张 HEIC 转换失败待手动转 jpg`);
      }
      const heicNote = notes.length ? `（${notes.join("；")}）` : "";
      showEditorToast(`已导入草稿 ${res.id}，继续编辑吧 ✓${heicNote}`);
    } catch (error) {
      status.textContent = "导入失败：" + error.message;
      importBtn.disabled = false;
    }
  }

  return {
    open: openInbox,
    close: closeInbox,
    isOpen() {
      return Boolean(inboxState.modal && !inboxState.modal.hidden);
    },
  };
}
