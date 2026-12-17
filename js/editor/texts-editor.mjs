import { showLeftPanelOverlay } from "../editor-panel-utils.js";
import { draftCloseAction } from "../../scripts/editor-feedback.mjs";
import { escapeHtml } from "../record-format.mjs";

// ---- 文案編集: edit the bilingual UI copy in data/texts.json (item 12) -------
// Local-only. Edits existing copy only (no "add paragraph" — paragraphs are kept
// in sync with what's already there, separated by a blank line in the textareas).

export function createTextsEditorController({
  ctx,
  editor,
  STATS_TYPE_ORDER,
  EDITOR_ICON_TEXTS,
  renderChevronIcon,
  renderAbout,
  render,
  closeOtherWorkbenchTools,
  snapshotEditorFields,
  confirmSaveEditorDraftOnClose,
  apiPost,
  showEditorToast,
}) {
  const textsEditor = { overlay: null, savedSnapshot: "" };

  function handleCopyParagraphEnter(event) {
    const field = event.target;
    if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229 ||
        event.altKey || event.ctrlKey || event.metaKey || !field.matches("textarea[data-texts-field]")) return;

    event.preventDefault();
    // Native insertion preserves the textarea's undo history where supported.
    if (document.execCommand?.("insertText", false, "\n\n")) return;
    field.setRangeText("\n\n", field.selectionStart, field.selectionEnd, "end");
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function setupTextsEditor() {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "texts-toggle";
    // Reuse .editor-toggle so it's the exact same size/style as the 编辑模式 button
    // (icon-only, item 11).
    btn.className = "editor-toggle texts-toggle";
    btn.innerHTML = EDITOR_ICON_TEXTS;
    btn.title = "文案編集（类型说明文 / 统计页说明文，日英双语）";
    btn.setAttribute("aria-label", "文案編集");
    btn.addEventListener("click", openTextsEditor);
    (editor.toolbar || document.body).appendChild(btn);
  }

  // Paragraph array <-> textarea: paragraphs are separated by a blank line.
  function parasToText(value) {
    return (Array.isArray(value) ? value : []).join("\n\n");
  }
  function textToParas(text) {
    return String(text || "")
      .replace(/\r\n?/g, "\n")
      .split(/\n[ \t]*\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
  }

  function openTextsEditor() {
    closeOtherWorkbenchTools("texts");
    if (!textsEditor.overlay) {
      buildTextsEditor();
    }
    fillTextsEditor();
    textsEditor.overlay.querySelectorAll("[data-texts-section-toggle]").forEach((button) => {
      const section = button.closest(".texts-section");
      section.classList.add("is-collapsed");
      button.setAttribute("aria-expanded", "false");
      button.innerHTML = `${renderChevronIcon(false)}<span>${button.textContent}</span>`;
    });
    textsEditor.savedSnapshot = snapshotEditorFields(textsEditor.overlay);
    showLeftPanelOverlay(textsEditor.overlay);
  }

  function closeTextsEditor() {
    if (textsEditor.overlay) {
      const action = draftCloseAction(
        snapshotEditorFields(textsEditor.overlay) !== textsEditor.savedSnapshot,
        confirmSaveEditorDraftOnClose("文案", snapshotEditorFields(textsEditor.overlay) !== textsEditor.savedSnapshot),
      );
      if (action === "save") {
        saveTextsEditor();
        return;
      }
      textsEditor.overlay.hidden = true;
    }
  }

  function buildTextsEditor() {
    const overlay = document.createElement("div");
    overlay.className = "texts-editor-overlay";
    overlay.hidden = true;

    // The type sections, in the same order as the stats cross-tab.
    const typeSections = STATS_TYPE_ORDER.map(
      (key) => `
      <fieldset class="texts-section is-collapsed" data-texts-type="${escapeHtml(key)}">
        <legend><button type="button" class="texts-section-toggle" data-texts-section-toggle aria-expanded="false">${renderChevronIcon(false)}<span>${escapeHtml(key)}</span></button></legend>
        <div class="texts-section-body">
          <label data-texts-lang="ja"><span>日本語</span><textarea data-texts-field="type-ja" rows="4"></textarea></label>
          <label data-texts-lang="en"><span>English</span><textarea data-texts-field="type-en" rows="4"></textarea></label>
        </div>
      </fieldset>`,
    ).join("");

    const langCycleOrder = [
      {
        mode: "both",
        title: "当前：双语（点击切换日语）",
        icon: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-languages preview-icon" aria-hidden="true"><path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></svg>`,
      },
      {
        mode: "ja",
        title: "当前：仅日语（点击切换英语）",
        icon: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-letter-j preview-icon" aria-hidden="true"><path d="M17 4v11a5 5 0 01-10 0"/></svg>`,
      },
      {
        mode: "en",
        title: "当前：仅英语（点击切换双语）",
        icon: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-letter-e preview-icon" aria-hidden="true"><path d="M18 4H7a1 1 0 00-1 1v14a1 1 0 001 1h11"/><path d="M6 12h8"/></svg>`,
      },
    ];

    overlay.innerHTML = `
    <div class="texts-editor texts-copy-editor" role="dialog" aria-label="文案編集" data-lang-mode="both">
      <header class="texts-editor-head marker-panel-head">
        <strong>文案</strong>
        <div class="marker-panel-actions"><button type="button" class="texts-lang-cycle" data-texts-lang-cycle title="${langCycleOrder[0].title}" aria-label="切换语言视图">${langCycleOrder[0].icon}</button><button type="button" class="texts-editor-save" aria-label="保存" title="保存"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-save preview-icon" aria-hidden="true"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/></svg></button><button type="button" class="texts-editor-close" aria-label="关闭" title="关闭"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x preview-icon" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></div>
      </header>
      <div class="texts-controls-wrap">
        <p class="texts-editor-hint">回车分段，Shift + 回车只换行。</p>
        <div class="texts-page-filter" role="tablist" aria-label="页面筛选">
          <button type="button" class="texts-page-tab is-active" data-texts-filter="welcome">Welcome</button>
          <button type="button" class="texts-page-tab" data-texts-filter="stats">Archive</button>
          <button type="button" class="texts-page-tab" data-texts-filter="type">Type</button>
          <button type="button" class="texts-page-tab" data-texts-filter="about">About</button>
        </div>
      </div>
      <div class="texts-editor-body">
        <section class="texts-page-group" data-texts-page="welcome">
          <fieldset class="texts-section" data-texts-welcome>
            <legend><button type="button" class="texts-section-toggle" data-texts-section-toggle aria-expanded="true">${renderChevronIcon(true)}<span>欢迎页简介</span></button></legend>
            <div class="texts-section-body">
              <label data-texts-lang="ja"><span>日本語</span><textarea data-texts-field="welcome-ja" rows="6"></textarea></label>
              <label data-texts-lang="en"><span>English</span><textarea data-texts-field="welcome-en" rows="6"></textarea></label>
            </div>
          </fieldset>
        </section>
        <section class="texts-page-group" data-texts-page="stats" hidden>
          <fieldset class="texts-section" data-texts-stats>
            <legend><button type="button" class="texts-section-toggle" data-texts-section-toggle aria-expanded="true">${renderChevronIcon(true)}<span>state own</span></button></legend>
            <div class="texts-section-body">
              <label data-texts-lang="ja"><span>日本語</span><textarea data-texts-field="stats-ja" rows="4"></textarea></label>
              <label data-texts-lang="en"><span>English</span><textarea data-texts-field="stats-en" rows="4"></textarea></label>
            </div>
          </fieldset>
        </section>
        <section class="texts-page-group" data-texts-page="type" hidden>
          <fieldset class="texts-section is-collapsed" data-texts-typeall>
            <legend><button type="button" class="texts-section-toggle" data-texts-section-toggle aria-expanded="false">${renderChevronIcon(false)}<span>type intro</span></button></legend>
            <div class="texts-section-body">
              <label data-texts-lang="ja"><span>日本語</span><textarea data-texts-field="typeall-ja" rows="4"></textarea></label>
              <label data-texts-lang="en"><span>English</span><textarea data-texts-field="typeall-en" rows="4"></textarea></label>
            </div>
          </fieldset>
          ${typeSections}
        </section>
        <section class="texts-page-group" data-texts-page="about" hidden>
          <fieldset class="texts-section is-collapsed" data-texts-about="section1">
            <legend><button type="button" class="texts-section-toggle" data-texts-section-toggle aria-expanded="false">${renderChevronIcon(false)}<span>観察のきっかけ</span></button></legend>
            <div class="texts-section-body">
              <label data-texts-lang="ja"><span>標題 日本語</span><input type="text" data-texts-field="about-title-ja" /></label>
              <label data-texts-lang="en"><span>Title English</span><input type="text" data-texts-field="about-title-en" /></label>
              <label data-texts-lang="ja"><span>本文 日本語</span><textarea data-texts-field="about-body-ja" rows="6"></textarea></label>
              <label data-texts-lang="en"><span>Body English</span><textarea data-texts-field="about-body-en" rows="6"></textarea></label>
            </div>
          </fieldset>
          <fieldset class="texts-section is-collapsed" data-texts-about="section2">
            <legend><button type="button" class="texts-section-toggle" data-texts-section-toggle aria-expanded="false">${renderChevronIcon(false)}<span>記録の作法</span></button></legend>
            <div class="texts-section-body">
              <label data-texts-lang="ja"><span>標題 日本語</span><input type="text" data-texts-field="about-title-ja" /></label>
              <label data-texts-lang="en"><span>Title English</span><input type="text" data-texts-field="about-title-en" /></label>
              <label data-texts-lang="ja"><span>本文 日本語</span><textarea data-texts-field="about-body-ja" rows="6"></textarea></label>
              <label data-texts-lang="en"><span>Body English</span><textarea data-texts-field="about-body-en" rows="6"></textarea></label>
            </div>
          </fieldset>
        </section>
      </div>
      
    </div>`;

    document.body.appendChild(overlay);
    textsEditor.overlay = overlay;
    overlay.addEventListener("keydown", handleCopyParagraphEnter);
    let langCycleIdx = 0;
    overlay.querySelector("[data-texts-lang-cycle]")?.addEventListener("click", (event) => {
      langCycleIdx = (langCycleIdx + 1) % langCycleOrder.length;
      const next = langCycleOrder[langCycleIdx];
      const dialog = overlay.querySelector(".texts-copy-editor");
      if (dialog) dialog.setAttribute("data-lang-mode", next.mode);
      event.currentTarget.innerHTML = next.icon;
      event.currentTarget.title = next.title;
    });
    overlay.querySelectorAll("[data-texts-filter]").forEach((tab) => {
      tab.addEventListener("click", () => {
        const filter = tab.getAttribute("data-texts-filter") || "all";
        overlay.querySelectorAll("[data-texts-filter]").forEach((t) => {
          t.classList.toggle("is-active", t === tab);
        });
        overlay.querySelectorAll(".texts-page-group").forEach((group) => {
          group.hidden = filter !== "all" && group.getAttribute("data-texts-page") !== filter;
        });
      });
    });

    overlay.querySelector(".texts-editor-close").addEventListener("click", closeTextsEditor);
    overlay.querySelector(".texts-editor-save").addEventListener("click", saveTextsEditor);
    overlay.querySelectorAll("[data-texts-section-toggle]").forEach((button) => {
      button.addEventListener("click", () => {
        const section = button.closest(".texts-section");
        const collapsed = section.classList.toggle("is-collapsed");
        if (!collapsed) {
          overlay.querySelectorAll(".texts-section:not(.is-collapsed)").forEach((other) => {
            if (other === section) return;
            other.classList.add("is-collapsed");
            const otherBtn = other.querySelector("[data-texts-section-toggle]");
            if (otherBtn) {
              otherBtn.setAttribute("aria-expanded", "false");
              otherBtn.innerHTML = `${renderChevronIcon(false)}<span>${otherBtn.textContent}</span>`;
            }
          });
        }
        button.setAttribute("aria-expanded", collapsed ? "false" : "true");
        button.innerHTML = `${renderChevronIcon(!collapsed)}<span>${button.textContent}</span>`;
      });
    });
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) {
        closeTextsEditor();
      }
    });
  }

  function fillTextsEditor() {
    const overlay = textsEditor.overlay;
    overlay.querySelector('[data-texts-field="welcome-ja"]').value = parasToText(ctx.TEXTS?.welcomeIntro?.ja);
    overlay.querySelector('[data-texts-field="welcome-en"]').value = parasToText(ctx.TEXTS?.welcomeIntro?.en);
    overlay.querySelector('[data-texts-field="stats-ja"]').value = ctx.TEXTS?.statsIntro?.ja || "";
    overlay.querySelector('[data-texts-field="stats-en"]').value = ctx.TEXTS?.statsIntro?.en || "";
    overlay.querySelector('[data-texts-field="typeall-ja"]').value = parasToText(ctx.TEXTS?.typeAllIntro?.ja);
    overlay.querySelector('[data-texts-field="typeall-en"]').value = parasToText(ctx.TEXTS?.typeAllIntro?.en);
    overlay.querySelectorAll("[data-texts-about]").forEach((section) => {
      const sec = (ctx.TEXTS?.about || {})[section.dataset.textsAbout] || {};
      section.querySelector('[data-texts-field="about-title-ja"]').value = sec.titleJa || "";
      section.querySelector('[data-texts-field="about-title-en"]').value = sec.titleEn || "";
      section.querySelector('[data-texts-field="about-body-ja"]').value = parasToText(sec.bodyJa);
      section.querySelector('[data-texts-field="about-body-en"]').value = parasToText(sec.bodyEn);
    });
    overlay.querySelectorAll("[data-texts-type]").forEach((section) => {
      const key = section.dataset.textsType;
      const desc = (ctx.TEXTS?.typeDescriptions || {})[key] || {};
      section.querySelector('[data-texts-field="type-ja"]').value = parasToText(desc.ja);
      section.querySelector('[data-texts-field="type-en"]').value = parasToText(desc.en);
    });
  }

  async function saveTextsEditor() {
    const overlay = textsEditor.overlay;
    const payload = {
      welcomeIntro: {
        ja: textToParas(overlay.querySelector('[data-texts-field="welcome-ja"]').value),
        en: textToParas(overlay.querySelector('[data-texts-field="welcome-en"]').value),
      },
      statsIntro: {
        ja: overlay.querySelector('[data-texts-field="stats-ja"]').value.trim(),
        en: overlay.querySelector('[data-texts-field="stats-en"]').value.trim(),
      },
      typeAllIntro: {
        ja: textToParas(overlay.querySelector('[data-texts-field="typeall-ja"]').value),
        en: textToParas(overlay.querySelector('[data-texts-field="typeall-en"]').value),
      },
      about: {},
      // 保留不在默认分类清单里的自定义分类简介，避免保存时被意外清空。
      typeDescriptions: { ...(ctx.TEXTS?.typeDescriptions || {}) },
    };
    overlay.querySelectorAll("[data-texts-about]").forEach((section) => {
      payload.about[section.dataset.textsAbout] = {
        titleJa: section.querySelector('[data-texts-field="about-title-ja"]').value.trim(),
        titleEn: section.querySelector('[data-texts-field="about-title-en"]').value.trim(),
        bodyJa: textToParas(section.querySelector('[data-texts-field="about-body-ja"]').value),
        bodyEn: textToParas(section.querySelector('[data-texts-field="about-body-en"]').value),
      };
    });
    overlay.querySelectorAll("[data-texts-type]").forEach((section) => {
      const key = section.dataset.textsType;
      payload.typeDescriptions[key] = {
        ja: textToParas(section.querySelector('[data-texts-field="type-ja"]').value),
        en: textToParas(section.querySelector('[data-texts-field="type-en"]').value),
      };
    });

    showEditorToast("保存中…");
    try {
      const result = await apiPost("/api/save-texts", payload);
      ctx.TEXTS = result.texts ?? { ...ctx.TEXTS, ...payload };
      textsEditor.savedSnapshot = snapshotEditorFields(overlay);
      renderAbout();
      render();
      closeTextsEditor();
      showEditorToast("文案已保存 ✓");
    } catch (error) {
      showEditorToast(`保存失败：${error.message}`, true);
    }
  }

  return {
    setup: setupTextsEditor,
    open: openTextsEditor,
    close: closeTextsEditor,
    hide() {
      if (textsEditor.overlay) textsEditor.overlay.hidden = true;
    },
    isOpen() {
      return Boolean(textsEditor.overlay && !textsEditor.overlay.hidden);
    },
  };
}
