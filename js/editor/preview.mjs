// 本地编辑器：左侧详情页实时预览与行内编辑、排序浮层（仅本机可用）
import { flowTextLike } from "./dialogue-modal.mjs";
import { cropStyles } from "../focus-content.mjs";

export function createEditorPreviewController({
  state,
  editor,
  escapeHtml,
  formatLocationLevels,
  collectLevelsForSave,
  getEditorSource,
  renderFocusHeader,
  renderFocusInfo,
  renderFocusArticle,
  markEditorDirty,
  uploadAccept,
  onUploadImages,
  fetchWeatherForMedia,
  openCropForIndex,
  deleteMediaFile,
  showEditorToast,
}) {
  // Build a draft item from the editor's CURRENT (unsaved) field values so the
  // preview reflects edits live (item 10). Overlays the editable fields onto the
  // last-saved record; object/state info lines stay as last saved (they only
  // recompute on save).
  function buildPreviewDraft() {
    const id = state.editingId;
    const saved = state.umbrellas.find((entry) => entry.id === id) || {};
    const flow = editor.flow || [];
    const photos = flow.filter((i) => i.kind === "photo");
    const media = photos.map((p) => ({
      file: p.file,
      id: p.id,
      role: p.role,
      title: p.title,
      photoTime: p.timeOverride && p.timeOverride.trim() ? p.timeOverride.trim() : p.photoTime,
      src: p.src || p.thumb || "",
      crop: p.crop || null, // 用户 #8: live-preview the crop.
      showWeather: Boolean(p.showWeather),
      ...(typeof p.showFileName === "boolean" ? { showFileName: p.showFileName } : {}),
      ...(typeof p.showTime === "boolean" ? { showTime: p.showTime } : {}),
      ...(typeof p.showBorder === "boolean" ? { showBorder: p.showBorder } : {}),
      weather: p.weather || null,
    }));
    const isTextLike = (i) => i.kind === "text" || i.kind === "dialogue";
    const blocks = flow
      .filter((i) => isTextLike(i) || (i.kind === "photo" && i.role !== "primary"))
      .map((i) =>
        isTextLike(i)
          ? { type: i.kind, text: flowTextLike(i) }
          : { type: "photo", file: i.file },
      );
    const submissionType = getEditorSource();
    const title = editor.titleToggle?.checked
      ? { ja: editor.titleJa.value.trim(), en: editor.titleEn.value.trim() }
      : { ja: "", en: "" };
    const location =
      editor.fields.locationText.value.trim() ||
      formatLocationLevels(collectLevelsForSave()) ||
      saved.location ||
      "";
    const displayId = editor.displayIdToggle?.checked ? (editor.displayIdInput?.value.trim() || "") : "";
    const submissionTime = editor.submissionTime?.value.trim() || "";
    return {
      ...saved,
      id,
      displayId,
      title,
      location,
      time: editor.fields.time.value.trim() || saved.time || "",
      submissionType,
      submissionTime,
      submitter: editor.submitter.value.trim(),
      submitterNote: "",
      locationApprox: editor.locApprox.checked,
      timeApprox: editor.timeApprox.checked,
      media,
      blocks,
    };
  }

  function previewMediaToolbarHtml(flowIndex) {
    const block = editor.flow[flowIndex];
    if (!block || block.kind !== "photo") return "";
    const isCover = block.role === "primary";
    const photoCount = (editor.flow || []).filter((item) => item?.kind === "photo").length;
    const canDelete = !isCover && photoCount > 1;
    const isVideo = /\.(mp4|mov|webm|m4v)$/i.test(block.file || block.src || "");
    const weatherOn = Boolean(block.showWeather);
    const fileOn = block.showFileName === true;
    const timeOn = block.showTime === true;
    const borderOn = isCover ? true : block.showBorder !== false;
    const titleOn = typeof block._showTitle === "boolean" ? block._showTitle : Boolean((block.title || "").trim());
    const timeVal = block.timeOverride || block.photoTime || "";
    return `<div class="editor-preview-img-bar">
      <div class="editor-preview-img-row">
        ${isCover
          ? `<span class="editor-preview-img-pill is-cover">封面</span>`
          : `<button type="button" class="editor-preview-img-btn" data-preview-action="cover" data-flow-index="${flowIndex}" title="设为封面">设为封面</button>`}
        ${isVideo ? "" : `<button type="button" class="editor-preview-img-btn" data-preview-action="crop" data-flow-index="${flowIndex}" title="裁剪图片"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/></svg></button>`}
        ${canDelete ? `<button type="button" class="editor-preview-img-btn is-danger" data-preview-action="delete" data-flow-index="${flowIndex}" title="永久删除"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg></button>` : ""}
      </div>
      <div class="editor-preview-img-row">
        ${isCover ? "" : `
        <span class="editor-img-bubble-wrap${titleOn ? " is-enabled" : ""}">
          <button type="button" class="editor-preview-img-btn${titleOn ? " is-on" : ""}" data-preview-action="toggle-title" data-flow-index="${flowIndex}" title="显示/隐藏小标题（开启后悬停可修改）"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg></button>
          ${titleOn ? `<div class="editor-img-bubble"><input type="text" data-bubble-field="title" data-flow-index="${flowIndex}" value="${escapeHtml(block.title || "")}" placeholder="输入英文小标题…" /></div>` : ""}
        </span>
        <span class="editor-img-bubble-wrap${timeOn ? " is-enabled" : ""}">
          <button type="button" class="editor-preview-img-btn${timeOn ? " is-on" : ""}" data-preview-action="toggle-time" data-flow-index="${flowIndex}" title="显示/隐藏时间（开启后悬停可修改）"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg></button>
          ${timeOn ? `<div class="editor-img-bubble"><input type="text" data-bubble-field="time" data-flow-index="${flowIndex}" value="${escapeHtml(timeVal)}" placeholder="如 2026-04-24T18:14:04+09:00" /></div>` : ""}
        </span>
        <button type="button" class="editor-preview-img-btn${fileOn ? " is-on" : ""}" data-preview-action="toggle-file" data-flow-index="${flowIndex}" title="显示/隐藏文件名"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 7 4 4 20 4 20 7"/><line x1="9" x2="15" y1="20" y2="20"/><line x1="12" x2="12" y1="4" y2="20"/></svg></button>`}
        <button type="button" class="editor-preview-img-btn${weatherOn ? " is-on" : ""}" data-preview-action="weather" data-flow-index="${flowIndex}" title="显示/隐藏天气"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg></button>
        ${isCover || isVideo ? "" : `<button type="button" class="editor-preview-img-btn${borderOn ? " is-on" : ""}" data-preview-action="toggle-border" data-flow-index="${flowIndex}" title="显示/隐藏描边与阴影"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="3"/></svg></button>`}
      </div>
    </div>`;
  }

  function renderSortPopover() {
    if (!editor.sortPopoverList) return;
    if (!editor.flow.length) {
      editor.sortPopoverList.innerHTML = `<p class="editor-sort-empty">暂无内容块</p>`;
      return;
    }
    editor.sortPopoverList.innerHTML = editor.flow.map((block, idx) => {
      let thumbHtml = "";
      let label = "";
      if (block.kind === "photo") {
        const src = block.thumb || block.src || "";
        const isPng = block.showBorder === false;
        thumbHtml = src
          ? `<img class="editor-sort-thumb${isPng ? " is-png-preview" : ""}" src="${escapeHtml(src)}" alt="" />`
          : `<span class="editor-sort-badge">图</span>`;
        label = `${block.role === "primary" ? "[封面] " : ""}${block.file || "媒体"}`;
      } else if (block.kind === "dialogue") {
        thumbHtml = `<span class="editor-sort-badge">对话</span>`;
        const firstLine = (block.lines || []).find((l) => l.ja || l.en);
        label = firstLine ? (firstLine.ja || firstLine.en) : `对话（${(block.lines || []).length} 句）`;
      } else {
        thumbHtml = `<span class="editor-sort-badge">段落</span>`;
        label = (block.textJa || block.textEn || "空段落").replace(/\s+/g, " ").trim();
      }
      return `<div class="editor-sort-row">
        ${thumbHtml}
        <span class="editor-sort-label" title="${escapeHtml(label)}">${escapeHtml(label)}</span>
        <div class="editor-sort-btns">
          <button type="button" class="editor-icon-btn" data-sort-move="-1" data-sort-idx="${idx}" ${idx === 0 ? "disabled" : ""} aria-label="上移" title="上移"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-up preview-icon" aria-hidden="true"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg></button>
          <button type="button" class="editor-icon-btn" data-sort-move="1" data-sort-idx="${idx}" ${idx === editor.flow.length - 1 ? "disabled" : ""} aria-label="下移" title="下移"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-down preview-icon" aria-hidden="true"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg></button>
        </div>
      </div>`;
    }).join("");
    editor.sortPopoverList.querySelectorAll("[data-sort-move]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.sortIdx);
        const delta = Number(btn.dataset.sortMove);
        const target = idx + delta;
        if (target < 0 || target >= editor.flow.length) return;
        const [moved] = editor.flow.splice(idx, 1);
        editor.flow.splice(target, 0, moved);
        // 同步更新正在打开的行内编辑块索引，避免移动顺序后编辑框跳到别的段落或消失。
        if (editor.inlineEditIdx === idx) {
          editor.inlineEditIdx = target;
        } else if (editor.inlineEditIdx === target) {
          editor.inlineEditIdx = idx;
        }
        renderEditorPreview();
        renderSortPopover();
        markEditorDirty();
      });
    });
  }

  function renderInlineBlockEditor(flowIdx) {
    const block = editor.flow[flowIdx];
    if (!block) return null;
    const lang = editor.inlineEditLang === "en" ? "en" : "ja";
    const wrap = document.createElement("div");
    wrap.className = "editor-inline-editor";

    const head = `
      <div class="editor-inline-head">
        <div class="editor-inline-langs">
          <button type="button" class="editor-inline-lang${lang === "ja" ? " is-active" : ""}" data-inline-lang="ja">Ja</button>
          <button type="button" class="editor-inline-lang${lang === "en" ? " is-active" : ""}" data-inline-lang="en">En</button>
        </div>
        <div class="editor-inline-ops">
          ${block.kind === "dialogue" ? `<button type="button" class="editor-inline-btn" data-inline-add-line><svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-plus preview-icon" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg><span>加一句</span></button>` : ""}
          <button type="button" class="editor-inline-btn is-danger" data-inline-delete>删除</button>
          <button type="button" class="editor-inline-btn is-done" data-inline-done>完成</button>
        </div>
      </div>`;

    if (block.kind === "text") {
      const val = lang === "en" ? (block.textEn || "") : (block.textJa || "");
      wrap.innerHTML = `${head}<textarea class="editor-inline-textarea" rows="4" placeholder="${lang === "en" ? "输入英文段落…" : "输入日文段落…"}">${escapeHtml(val)}</textarea>`;
      const ta = wrap.querySelector("textarea");
      ta.addEventListener("input", () => {
        if (lang === "en") block.textEn = ta.value;
        else block.textJa = ta.value;
        markEditorDirty();
      });
    } else if (block.kind === "dialogue") {
      const lines = block.lines || [];
      wrap.innerHTML = `${head}<div class="editor-inline-lines">${lines.map((line, li) => `
        <div class="editor-inline-line">
          <select class="editor-inline-speaker" data-line-idx="${li}">
            <option value="sender"${line.speaker === "sender" ? " selected" : ""}>投稿者</option>
            <option value="editor"${line.speaker === "editor" ? " selected" : ""}>编者</option>
            <option value="none"${line.speaker === "none" ? " selected" : ""}>无</option>
          </select>
          <input type="text" class="editor-inline-input" data-line-idx="${li}" value="${escapeHtml(lang === "en" ? (line.en || "") : (line.ja || ""))}" placeholder="${lang === "en" ? "English…" : "日本語…"}" />
          <button type="button" class="editor-inline-del-line" data-del-line="${li}" aria-label="删除此句">×</button>
        </div>`).join("")}</div>`;
      wrap.querySelectorAll(".editor-inline-speaker").forEach((sel) => {
        sel.addEventListener("change", () => {
          lines[Number(sel.dataset.lineIdx)].speaker = sel.value;
          markEditorDirty();
        });
      });
      wrap.querySelectorAll(".editor-inline-input").forEach((inp) => {
        inp.addEventListener("input", () => {
          const li = Number(inp.dataset.lineIdx);
          if (lang === "en") lines[li].en = inp.value;
          else lines[li].ja = inp.value;
          markEditorDirty();
        });
      });
      wrap.querySelectorAll("[data-del-line]").forEach((btn) => {
        btn.addEventListener("click", () => {
          lines.splice(Number(btn.dataset.delLine), 1);
          renderEditorPreview();
          markEditorDirty();
        });
      });
    }

    wrap.querySelectorAll("[data-inline-lang]").forEach((btn) => {
      btn.addEventListener("click", () => {
        editor.inlineEditLang = btn.dataset.inlineLang;
        renderEditorPreview();
      });
    });
    wrap.querySelector("[data-inline-add-line]")?.addEventListener("click", () => {
      block.lines = block.lines || [];
      block.lines.push({ speaker: "sender", ja: "", en: "" });
      renderEditorPreview();
      markEditorDirty();
    });
    wrap.querySelector("[data-inline-delete]")?.addEventListener("click", () => {
      editor.flow.splice(flowIdx, 1);
      editor.inlineEditIdx = null;
      renderEditorPreview();
      markEditorDirty();
    });
    wrap.querySelector("[data-inline-done]")?.addEventListener("click", () => {
      editor.inlineEditIdx = null;
      renderEditorPreview();
    });
    return wrap;
  }

  function renderEditorPreview() {
    if (!state.editingId || !editor.previewInner) {
      return;
    }
    const item = buildPreviewDraft();
    const cover = (item.media || []).find((m) => m.role === "primary") || item.media?.[0];
    const coverFlowIdx = cover
      ? editor.flow.findIndex((b) => b.kind === "photo" && (b.file === cover.file || b.src === cover.src))
      : -1;
    const coverCs = cover ? cropStyles(cover.crop) : null;
    const coverImgTag = cover
      ? `<img src="${escapeHtml(cover.src || item.image || "")}" alt=""${coverCs ? ` style="${coverCs.img}"` : ""} />`
      : "";
    const coverMediaHtml = coverCs ? `<div class="media-crop" style="${coverCs.wrap}">${coverImgTag}</div>` : coverImgTag;
    editor.previewInner.innerHTML = `
      <header class="focus-header">${renderFocusHeader(item)}</header>
      ${cover
        ? `<div class="editor-preview-cover editor-preview-media-wrap">${coverMediaHtml}<div class="editor-preview-cover-overlay">${renderFocusInfo(item)}</div>${coverFlowIdx >= 0 ? previewMediaToolbarHtml(coverFlowIdx) : ""}</div>`
        : renderFocusInfo(item)}
      ${renderFocusArticle(item)}`;

    // 如果封面图对应的天气条渲染在正文开头，把它一并移到封面图左下角叠加层里（与真实详情页一致）
    const coverOverlay = editor.previewInner.querySelector(".editor-preview-cover-overlay");
    const firstWeather = editor.previewInner.querySelector(".focus-caption-inner > .weather-strip, .focus-caption-inner > .weather-timeline, .editor-preview-inner > .weather-strip, .editor-preview-inner > .weather-timeline");
    if (coverOverlay && firstWeather) {
      coverOverlay.appendChild(firstWeather);
    }

    // 给正文里的每张补充图片也挂上悬停工具条
    const nonCoverMediaIndices = editor.flow
      .map((b, i) => (b.kind === "photo" && i !== coverFlowIdx ? i : -1))
      .filter((i) => i >= 0);
    const inlineFigures = editor.previewInner.querySelectorAll("figure.focus-photo, .focus-inline-figure, .focus-media-block");

    inlineFigures.forEach((fig, i) => {
      const fIdx = nonCoverMediaIndices[i];
      if (fIdx == null) return;
      const block = editor.flow[fIdx];
      fig.classList.add("editor-preview-media-wrap");
      if (block && block.showBorder === false) {
        fig.classList.add("is-png-preview");
      }
      fig.insertAdjacentHTML("beforeend", previewMediaToolbarHtml(fIdx));
    });

    // 给正文里的所有段落（含单块内多自然段）和对话挂上「点击原地编辑」能力
    const textFlowBlocks = editor.flow
      .map((b, i) => ({ block: b, idx: i }))
      .filter(({ block }) => block.kind === "text" || block.kind === "dialogue");
    const textNodes = Array.from(editor.previewInner.querySelectorAll(".item-story, .focus-dialogue"));
    let nodeCursor = 0;
    let renderedInline = false;
    for (const { block, idx: fIdx } of textFlowBlocks) {
      let expectedCount = 1;
      if (block.kind === "text") {
        const text = state.lang === "en" ? (block.textEn || block.textJa || "") : (block.textJa || block.textEn || "");
        const paras = String(text).split(/\n+/).map((s) => s.trim()).filter(Boolean);
        expectedCount = paras.length;
      } else if (block.kind === "dialogue") {
        const hasLines = (block.lines || []).some((l) => (l.ja || l.en || "").trim());
        expectedCount = hasLines ? 1 : 0;
      }
      if (expectedCount === 0) continue;
      const matchedNodes = textNodes.slice(nodeCursor, nodeCursor + expectedCount);
      nodeCursor += expectedCount;
      if (!matchedNodes.length) continue;
      if (editor.inlineEditIdx === fIdx) {
        const box = renderInlineBlockEditor(fIdx);
        if (box) {
          matchedNodes[0].replaceWith(box);
          for (let k = 1; k < matchedNodes.length; k += 1) {
            matchedNodes[k].remove();
          }
          renderedInline = true;
        }
      } else if (matchedNodes.length === 1) {
        matchedNodes[0].classList.add("editor-preview-editable");
        matchedNodes[0].dataset.previewFlowIdx = String(fIdx);
        matchedNodes[0].title = "点击原地编辑";
      } else {
        const groupWrap = document.createElement("div");
        groupWrap.className = "editor-preview-editable editor-preview-text-group";
        groupWrap.dataset.previewFlowIdx = String(fIdx);
        groupWrap.title = "点击原地编辑";
        matchedNodes[0].before(groupWrap);
        matchedNodes.forEach((node) => groupWrap.appendChild(node));
      }
    }
    // 如果是刚新增的空段落/空对话（预览里尚未渲染出节点），直接把原地编辑框追加到预览底部
    if (
      !renderedInline &&
      Number.isInteger(editor.inlineEditIdx) &&
      editor.flow[editor.inlineEditIdx] &&
      (editor.flow[editor.inlineEditIdx].kind === "text" || editor.flow[editor.inlineEditIdx].kind === "dialogue")
    ) {
      const box = renderInlineBlockEditor(editor.inlineEditIdx);
      if (box) {
        editor.previewInner.appendChild(box);
      }
    }

    if (editor.sortPopover && !editor.sortPopover.hidden) {
      renderSortPopover();
    }
  }

  function setupPreviewPanel() {
    // Live detail-page preview shown on the left while editing. Its height was
    // reduced to ~40vh (用户) so the 修改记录 (edit-history) panel can sit below it.
    const PLUS_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-plus preview-icon" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg>`;
    const preview = document.createElement("aside");
    preview.className = "editor-preview";
    preview.setAttribute("aria-label", "detail preview");
    preview.innerHTML = `
      <div class="editor-preview-inner"></div>
      <div class="editor-sort-popover" hidden>
        <div class="editor-sort-popover-head">
          <strong>调整顺序</strong>
          <button type="button" class="editor-sort-popover-close editor-icon-btn" aria-label="关闭"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
        </div>
        <div class="editor-sort-popover-list"></div>
      </div>
      <div class="editor-preview-dock">
        <button type="button" class="editor-dock-btn editor-add-para">${PLUS_ICON_SVG}<span>段落</span></button>
        <button type="button" class="editor-dock-btn editor-add-dialogue">${PLUS_ICON_SVG}<span>对话</span></button>
        <label class="editor-dock-btn editor-upload">${PLUS_ICON_SVG}<span>媒体</span><input type="file" accept="${uploadAccept}" multiple hidden /></label>
        <button type="button" class="editor-dock-btn editor-preview-sort-btn" aria-expanded="false" title="调整图文顺序">
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/></svg>
          <span>排序</span>
        </button>
      </div>`;
    document.body.appendChild(preview);
    editor.preview = preview;
    editor.previewInner = preview.querySelector(".editor-preview-inner");
    editor.sortPopover = preview.querySelector(".editor-sort-popover");
    editor.sortPopoverList = preview.querySelector(".editor-sort-popover-list");
    editor.sortBtn = preview.querySelector(".editor-preview-sort-btn");
    preview.querySelector(".editor-preview-dock .editor-add-para").addEventListener("click", () => {
      editor.flow.push({ kind: "text", textJa: "", textEn: "" });
      editor.inlineEditIdx = editor.flow.length - 1;
      editor.inlineEditLang = state.lang === "en" ? "en" : "ja";
      renderEditorPreview();
      markEditorDirty();
      editor.previewInner.scrollTop = editor.previewInner.scrollHeight;
      editor.previewInner?.querySelector(".editor-inline-editor textarea")?.focus();
    });
    preview.querySelector(".editor-preview-dock .editor-add-dialogue").addEventListener("click", () => {
      editor.flow.push({ kind: "dialogue", lines: [{ speaker: "sender", ja: "", en: "" }] });
      editor.inlineEditIdx = editor.flow.length - 1;
      editor.inlineEditLang = state.lang === "en" ? "en" : "ja";
      renderEditorPreview();
      markEditorDirty();
      editor.previewInner.scrollTop = editor.previewInner.scrollHeight;
      editor.previewInner?.querySelector(".editor-inline-editor input")?.focus();
    });
    preview.querySelector(".editor-preview-dock .editor-upload input").addEventListener("change", onUploadImages);
    editor.sortBtn.addEventListener("click", () => {
      const next = editor.sortPopover.hidden;
      editor.sortPopover.hidden = !next;
      editor.sortBtn.setAttribute("aria-expanded", String(next));
      editor.sortBtn.classList.toggle("is-active", next);
      if (next) renderSortPopover();
    });
    preview.querySelector(".editor-sort-popover-close").addEventListener("click", () => {
      editor.sortPopover.hidden = true;
      editor.sortBtn.setAttribute("aria-expanded", "false");
      editor.sortBtn.classList.remove("is-active");
    });
    editor.previewInner.addEventListener("input", (event) => {
      const inp = event.target.closest?.("[data-bubble-field]");
      if (!inp) return;
      const idx = Number(inp.dataset.flowIndex);
      const block = editor.flow[idx];
      if (!block || block.kind !== "photo") return;
      if (inp.dataset.bubbleField === "title") {
        block.title = inp.value;
      } else if (inp.dataset.bubbleField === "time") {
        block.timeOverride = inp.value;
      }
      markEditorDirty();
    });
    editor.previewInner.addEventListener("change", (event) => {
      if (event.target.closest?.("[data-bubble-field]")) {
        renderEditorPreview();
      }
    });
    editor.previewInner.addEventListener("click", (event) => {
      const btn = event.target.closest?.("[data-preview-action]");
      if (btn) {
        event.preventDefault();
        event.stopPropagation();
        const action = btn.dataset.previewAction;
        const idx = Number(btn.dataset.flowIndex);
        const block = editor.flow[idx];
        if (!block || block.kind !== "photo") return;
        if (action === "cover") {
          editor.flow.forEach((b) => {
            if (b.kind === "photo" && b.role === "primary") b.role = "extra";
          });
          block.role = "primary";
          delete block.showBorder;
          renderEditorPreview();
          markEditorDirty();
        } else if (action === "weather") {
          block.showWeather = !block.showWeather;
          if (block.showWeather && !block.weather && block.id) {
            fetchWeatherForMedia(block.id);
          }
          renderEditorPreview();
          markEditorDirty();
        } else if (action === "toggle-file") {
          block.showFileName = block.showFileName !== true;
          renderEditorPreview();
          markEditorDirty();
        } else if (action === "toggle-time") {
          block.showTime = block.showTime !== true;
          renderEditorPreview();
          markEditorDirty();
        } else if (action === "toggle-border") {
          if (block.role === "primary") return;
          block.showBorder = block.showBorder === false ? true : false;
          renderEditorPreview();
          markEditorDirty();
        } else if (action === "toggle-title") {
          const cur = typeof block._showTitle === "boolean" ? block._showTitle : Boolean((block.title || "").trim());
          block._showTitle = !cur;
          if (!block._showTitle) {
            block.title = "";
          }
          renderEditorPreview();
          markEditorDirty();
        } else if (action === "crop") {
          openCropForIndex(idx);
        } else if (action === "delete") {
          const photoCount = (editor.flow || []).filter((item) => item?.kind === "photo").length;
          if (block.role === "primary") {
            showEditorToast("无法直接删除封面主图，请先将其他图片设为封面。", true);
            return;
          }
          if (photoCount <= 1) {
            showEditorToast("无法删除最后一张图片：每条记录至少需保留一张图片。", true);
            return;
          }
          deleteMediaFile(block.file);
        }
        return;
      }

      const editable = event.target.closest?.("[data-preview-flow-idx]");
      if (editable && !event.target.closest(".editor-inline-editor")) {
        const idx = Number(editable.dataset.previewFlowIdx);
        if (Number.isInteger(idx) && editor.flow[idx]) {
          editor.inlineEditIdx = idx;
          editor.inlineEditLang = editor.inlineEditLang || (state.lang === "en" ? "en" : "ja");
          renderEditorPreview();
          editor.previewInner?.querySelector(".editor-inline-editor textarea, .editor-inline-editor input")?.focus();
        }
      }
    });
  }

  return {
    setup: setupPreviewPanel,
    buildPreviewDraft,
    renderSortPopover,
    renderEditorPreview,
  };
}
