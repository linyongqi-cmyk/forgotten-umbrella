// Local editor Gemini translation workflow:
// - Collects untranslated fields from the active record editor or marker group editor
// - Calls local POST /api/translate (backed by scripts/translate-gemini.mjs)
// - Presents an editable "Original -> Translation" review modal with per-item & apply-all actions

const NON_ENGLISH_RE = /[\u3000-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]|@@/;

export function hasNonEnglish(text) {
  return typeof text === "string" && NON_ENGLISH_RE.test(text);
}

export const EDITOR_ICON_TRANSLATE =
  `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-languages" aria-hidden="true"><path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></svg>`;

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Collect untranslated items from the current editor state.
 */
function collectUntranslatedItems(deps) {
  const { editor, state, collectLevelsForSave, getEditorCountValue, renderFlow, renderEditorUnits, markDirty } = deps;
  const items = [];
  const context = {};

  // 1) Manual marker group editor mode
  if (editor.groupEditorId) {
    const jaInput = editor.groupSettingsPanel?.querySelector('[data-group-name="ja"]');
    const enInput = editor.groupSettingsPanel?.querySelector('[data-group-name="en"]');
    const ja = (jaInput?.value || "").trim();
    const en = (enInput?.value || "").trim();
    if (ja && (!en || hasNonEnglish(en))) {
      items.push({
        key: "groupName",
        label: "集合名称（English）",
        mode: "group-name",
        source: ja,
        apply(val) {
          if (!enInput) return;
          enInput.value = val;
          enInput.dispatchEvent(new Event("input", { bubbles: true }));
        },
      });
    } else if (!ja && en && hasNonEnglish(en)) {
      items.push({
        key: "groupNameEn",
        label: "集合名称（English）",
        mode: "group-name",
        source: en,
        apply(val) {
          if (!enInput) return;
          enInput.value = val;
          enInput.dispatchEvent(new Event("input", { bubbles: true }));
        },
      });
    }
    return { items, context: { isGroupEditor: true } };
  }

  // 2) Single record editor mode
  if (!state.editingId) return { items, context };

  const levels = typeof collectLevelsForSave === "function" ? collectLevelsForSave() : null;
  if (levels) context.locationLevels = levels;
  if (editor.titleJa?.value?.trim()) context.titleJa = editor.titleJa.value.trim();

  // Title (bilingual)
  if (editor.titleToggle?.checked) {
    const ja = (editor.titleJa?.value || "").trim();
    const en = (editor.titleEn?.value || "").trim();
    if (ja && (!en || hasNonEnglish(en))) {
      items.push({
        key: "title.en",
        label: "标题（English）",
        mode: "ja-to-en",
        source: ja,
        apply(val) {
          if (editor.titleEn) editor.titleEn.value = val;
          markDirty();
        },
      });
    }
  }

  // Display ID (single-language English)
  if (editor.displayIdToggle?.checked) {
    const val = (editor.displayIdInput?.value || "").trim();
    if (val && hasNonEnglish(val)) {
      items.push({
        key: "displayId",
        label: "对外显示名",
        mode: "to-en",
        source: val,
        apply(next) {
          if (editor.displayIdInput) editor.displayIdInput.value = next;
          markDirty();
        },
      });
    }
  }

  // Location text (Romaji address)
  const locInput = editor.fields?.locationText;
  const locVal = (locInput?.value || "").trim();
  if (locVal && hasNonEnglish(locVal)) {
    items.push({
      key: "locationText",
      label: "显示地址（Romaji）",
      mode: "location",
      source: locVal,
      apply(next) {
        if (locInput) locInput.value = next;
        markDirty();
      },
    });
  }

  // Blur label
  const blurVal = (editor.blurLabel?.value || "").trim();
  if (blurVal && hasNonEnglish(blurVal)) {
    items.push({
      key: "blurLabel",
      label: "模糊位置标签",
      mode: "to-en",
      source: blurVal,
      apply(next) {
        if (editor.blurLabel) editor.blurLabel.value = next;
        markDirty();
      },
    });
  }

  // Flow items: text paragraphs, dialogues, photo titles
  let textIdx = 0;
  let dlgIdx = 0;
  let photoIdx = 0;
  (editor.flow || []).forEach((item, flowIndex) => {
    if (item.kind === "text") {
      textIdx += 1;
      const ja = (item.textJa || "").trim();
      const en = (item.textEn || "").trim();
      if (ja && (!en || hasNonEnglish(en))) {
        const labelIdx = textIdx;
        items.push({
          key: `flow.${flowIndex}.text`,
          label: `正文段落 #${labelIdx}（English）`,
          mode: "ja-to-en",
          source: ja,
          apply(next) {
            item.textEn = next;
            renderFlow();
            markDirty();
          },
        });
      }
    } else if (item.kind === "dialogue") {
      dlgIdx += 1;
      const blockIdx = dlgIdx;
      (item.lines || []).forEach((ln, lineIdx) => {
        const ja = (ln.ja || "").trim();
        const en = (ln.en || "").trim();
        if (ja && (!en || hasNonEnglish(en))) {
          const speakerTag = ln.speaker === "editor" ? "Editor" : ln.speaker === "sender" ? "Sender" : "台词";
          items.push({
            key: `flow.${flowIndex}.line.${lineIdx}`,
            label: `对话 #${blockIdx} · ${speakerTag} #${lineIdx + 1}`,
            mode: "dialogue",
            source: ja,
            apply(next) {
              ln.en = next;
              renderFlow();
              markDirty();
            },
          });
        }
      });
    } else if (item.kind === "photo") {
      photoIdx += 1;
      const title = (item.title || "").trim();
      if (title && hasNonEnglish(title)) {
        const pIdx = photoIdx;
        items.push({
          key: `flow.${flowIndex}.photoTitle`,
          label: `图片标题 #${pIdx}`,
          mode: "to-en",
          source: title,
          apply(next) {
            item.title = next;
            renderFlow();
            markDirty();
          },
        });
      }
    }
  });

  // Umbrella units: colorDetail & statusOther
  if (editor.umbrellaCheck?.checked) {
    const n = Number(typeof getEditorCountValue === "function" ? getEditorCountValue() : 0);
    const units = Array.isArray(editor.unitsDraft) && Number.isInteger(n) && n > 0
      ? editor.unitsDraft.slice(0, n)
      : [];
    units.forEach((unit, idx) => {
      const cd = (unit.colorDetail || "").trim();
      if (cd && hasNonEnglish(cd)) {
        items.push({
          key: `unit.${idx}.colorDetail`,
          label: `第 ${idx + 1} 把伞 · 颜色补充`,
          mode: "to-en",
          source: cd,
          apply(next) {
            unit.colorDetail = next;
            renderEditorUnits();
            markDirty();
          },
        });
      }
      const so = (unit.statusOther || "").trim();
      if (so && hasNonEnglish(so)) {
        items.push({
          key: `unit.${idx}.statusOther`,
          label: `第 ${idx + 1} 把伞 · 状态补充`,
          mode: "to-en",
          source: so,
          apply(next) {
            unit.statusOther = next;
            renderEditorUnits();
            markDirty();
          },
        });
      }
    });
  }

  // Submitter (optional — default not included in "Apply All")
  const subVal = (editor.submitter?.value || "").trim();
  if (subVal && hasNonEnglish(subVal)) {
    items.push({
      key: "submitter",
      label: "投稿者署名",
      mode: "to-en",
      source: subVal,
      optional: true,
      note: "人名/网名，默认不随「应用全部」覆盖，可按需单独点应用",
      apply(next) {
        if (editor.submitter) editor.submitter.value = next;
        markDirty();
      },
    });
  }

  return { items, context };
}

/**
 * Show floating loading indicator while waiting for Gemini.
 */
function showTranslatingBanner(count) {
  let banner = document.getElementById("ed-translate-loading");
  if (!banner) {
    banner = document.createElement("div");
    banner.id = "ed-translate-loading";
    banner.className = "ed-translate-loading";
    banner.setAttribute("role", "status");
    banner.setAttribute("aria-live", "polite");
    document.body.appendChild(banner);
  }
  banner.innerHTML = `
    <span class="ed-translate-spinner" aria-hidden="true"></span>
    <span class="ed-translate-loading-text">正在请求 Gemini 翻译 ${count} 项内容<span class="ed-translate-dots"></span></span>
  `;
  banner.hidden = false;
  requestAnimationFrame(() => banner.classList.add("is-visible"));
  return () => {
    banner.classList.remove("is-visible");
    setTimeout(() => {
      if (!banner.classList.contains("is-visible")) banner.hidden = true;
    }, 220);
  };
}

/**
 * Open the review modal showing Original -> Editable Translation.
 */
function openTranslateReviewModal({ items, resultsByKey, model, isGroupEditor, showEditorToast }) {
  const existing = document.getElementById("ed-translate-modal-backdrop");
  if (existing) existing.remove();

  const backdrop = document.createElement("div");
  backdrop.id = "ed-translate-modal-backdrop";
  backdrop.className = "ed-translate-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-label", "翻译结果确认");

  const defaultApplyCount = items.filter((it) => !it.optional).length;

  backdrop.innerHTML = `
    <div class="ed-translate-modal">
      <header class="ed-translate-modal-head">
        <div>
          <h3 class="ed-translate-modal-title">翻译结果确认</h3>
          <p class="ed-translate-modal-sub">共 ${items.length} 项（${escapeHtml(model || "Gemini")}）· 译文可直接修改，确认后再应用</p>
        </div>
        <button type="button" class="ed-translate-close" aria-label="关闭" title="关闭">
          <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
        </button>
      </header>
      <div class="ed-translate-list"></div>
      <footer class="ed-translate-modal-foot">
        <button type="button" class="ed-translate-btn-cancel">取消</button>
        <button type="button" class="ed-translate-btn-apply-all">一键应用全部${defaultApplyCount < items.length ? `（${defaultApplyCount} 项）` : `（${items.length} 项）`}</button>
      </footer>
    </div>
  `;

  const listEl = backdrop.querySelector(".ed-translate-list");
  const rowStates = [];

  items.forEach((item) => {
    const translated = resultsByKey.get(item.key) || "";
    const card = document.createElement("div");
    card.className = "ed-translate-card" + (item.optional ? " is-optional" : "");

    const rows = Math.min(5, Math.max(1, translated.split("\n").length, Math.ceil(translated.length / 46)));
    card.innerHTML = `
      <div class="ed-translate-card-head">
        <span class="ed-translate-badge">${escapeHtml(item.label)}</span>
        ${item.note ? `<span class="ed-translate-note">${escapeHtml(item.note)}</span>` : ""}
        <button type="button" class="ed-translate-item-apply">应用</button>
      </div>
      <div class="ed-translate-pair">
        <div class="ed-translate-source">${escapeHtml(item.source)}</div>
        <div class="ed-translate-arrow" aria-hidden="true">→</div>
        <textarea class="ed-translate-target" rows="${rows}" spellcheck="true"></textarea>
      </div>
    `;

    const textarea = card.querySelector(".ed-translate-target");
    textarea.value = translated;
    const applyBtn = card.querySelector(".ed-translate-item-apply");

    const rowState = { item, textarea, applyBtn, card, applied: false };
    rowStates.push(rowState);

    const applyOne = () => {
      const val = textarea.value.trim();
      item.apply(val);
      rowState.applied = true;
      card.classList.add("is-applied");
      applyBtn.textContent = "已应用 ✓";
    };

    applyBtn.addEventListener("click", () => {
      applyOne();
      showEditorToast(`已应用「${item.label}」`);
    });

    textarea.addEventListener("input", () => {
      if (rowState.applied) {
        rowState.applied = false;
        card.classList.remove("is-applied");
        applyBtn.textContent = "重新应用";
      }
    });

    listEl.appendChild(card);
  });

  const closeModal = () => {
    backdrop.classList.remove("is-open");
    document.removeEventListener("keydown", onKeyDown);
    setTimeout(() => backdrop.remove(), 180);
  };

  const onKeyDown = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      closeModal();
    }
  };
  document.addEventListener("keydown", onKeyDown);

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closeModal();
  });
  backdrop.querySelector(".ed-translate-close").addEventListener("click", closeModal);
  backdrop.querySelector(".ed-translate-btn-cancel").addEventListener("click", closeModal);

  backdrop.querySelector(".ed-translate-btn-apply-all").addEventListener("click", () => {
    let appliedCount = 0;
    rowStates.forEach((st) => {
      if (st.item.optional) return;
      if (st.applied) return;
      const val = st.textarea.value.trim();
      st.item.apply(val);
      st.applied = true;
      appliedCount += 1;
    });
    closeModal();
    if (appliedCount > 0) {
      showEditorToast(
        isGroupEditor
          ? `已应用集合名称翻译 ✓`
          : `已应用 ${appliedCount} 项翻译（记得点保存）`
      );
    } else {
      showEditorToast("所有默认项已应用 ✓");
    }
  });

  document.body.appendChild(backdrop);
  requestAnimationFrame(() => backdrop.classList.add("is-open"));
}

/**
 * Trigger translation for the currently open record or marker group.
 */
export async function triggerEditorTranslate(deps) {
  const { button, apiPost, showEditorToast } = deps;
  if (button?.classList.contains("is-translating")) return;

  const { items, context } = collectUntranslatedItems(deps);
  if (items.length === 0) {
    showEditorToast("当前没有需要翻译的字段 ✓");
    return;
  }

  button?.classList.add("is-translating");
  if (button) button.disabled = true;
  const hideBanner = showTranslatingBanner(items.length);

  try {
    const resp = await apiPost("/api/translate", {
      context,
      items: items.map(({ key, label, mode, source }) => ({ key, label, mode, source })),
    });
    const resultsByKey = new Map();
    for (const r of resp?.results || []) {
      resultsByKey.set(r.key, r.translated || "");
    }
    hideBanner();
    openTranslateReviewModal({
      items,
      resultsByKey,
      model: resp?.model,
      isGroupEditor: Boolean(context.isGroupEditor),
      showEditorToast,
    });
  } catch (err) {
    hideBanner();
    showEditorToast(`翻译失败：${err.message}`, true);
  } finally {
    button?.classList.remove("is-translating");
    if (button) button.disabled = false;
  }
}
