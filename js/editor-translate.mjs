// Local editor Gemini translation workflow:
// - Collects untranslated fields from the active record editor or marker group editor
// - Calls local POST /api/translate (backed by scripts/translate-gemini.mjs)
// - Presents an editable "Original -> Translation" review modal with per-item & apply-all actions

const NON_ENGLISH_RE = /[\u3000-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]|@@/;
const KANA_RE = /[\u3040-\u30FF]/;
const HANZI_RE = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;
// Simplified Chinese-only characters (excluded all modern Japanese Joyo/common kanji).
// Used to detect Chinese even when mixed with Japanese katakana brand names (e.g. "在ローソン门口").
const STRICT_SIMPLIFIED_ZH_RE = /[这们么怎呢吗观编过时东车图员应认极长门问场边样记录伞买卖见觉话语让给现发对开关题归块链还虽经该级结继续纸纪约纷纵综绿维绝统丝贝贵费资质账购贴赛轮软转较进远运连选适递邮鸡鸭鸟龙齿齐龟庆队际陆险难页顺须顾颜风飞饭饮饿馆验鲜华单卫厂厅历压县变听启响嘛团园围圆坏坚执扩护报拟挂损换摄敌显术杀杂权构枪标栏树档检欢毕汉污济测涂润涨渐满滚灵炼热爱环电畅疮盏盐监盖盘矿码砖础确弯丢捡俩仅值种谁请谢闭实从头气乐无岁师帮张惊惯愿找挡挣挤撑摆摊桥沟浓离积稳窝简篮紧红纲纳纹纺线练组细终绑绕绘缓缘缝缩网罗罢联脏脸腾胶蓝裤规视览计讨议讲许论设访证评识诉词译试诗详误说诸读课调谈谨负贡财责贤败货贩贪贫贯贷贸贺贼赏赔赖赚赞赠赢赶赵跃轨轩轻载辅辆辈辉辑输达迁迈违迟逊逻遗邻郑钟钢钥钩钱钻铁铃铅铜铝铭销锁锅锋错锡锦键镜闪闲间闷闹闻阁阅阶陈隐项顽顿预领颇颈频颗额颠飘饰饱饼马驾驶骑骗骚骤鱼鸣鸦鹅鹤龄]/;

export function hasNonEnglish(text) {
  return typeof text === "string" && NON_ENGLISH_RE.test(text);
}

/**
 * Determine whether a `ja` field likely needs Japanese translation (Chinese, English,
 * pure-kanji candidate for Gemini verification, or explicit @@ marker).
 */
export function needsJapaneseTranslation(text) {
  if (typeof text !== "string") return false;
  const s = text.trim();
  if (!s) return false;
  if (s.includes("@@")) return true;
  if (STRICT_SIMPLIFIED_ZH_RE.test(s)) return true;
  if (HANZI_RE.test(s) && !KANA_RE.test(s)) return true;
  if (!KANA_RE.test(s) && !HANZI_RE.test(s) && /[A-Za-z]{2,}/.test(s) && /\s/.test(s)) return true;
  return false;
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

  const pushBilingualItems = ({ keyPrefix, labelBase, ja, en, jaMode, enMode, applyJa, applyEn }) => {
    if (ja) {
      if (needsJapaneseTranslation(ja)) {
        items.push({
          key: `${keyPrefix}.ja`,
          label: `${labelBase}（日本語）`,
          targetLang: "ja",
          mode: jaMode,
          source: ja,
          apply: applyJa,
        });
      }
      if (!en || hasNonEnglish(en)) {
        items.push({
          key: `${keyPrefix}.en`,
          label: `${labelBase}（English）`,
          targetLang: "en",
          mode: enMode,
          source: ja,
          apply: applyEn,
        });
      }
    } else if (en) {
      items.push({
        key: `${keyPrefix}.ja`,
        label: `${labelBase}（日本語）`,
        targetLang: "ja",
        mode: jaMode,
        source: en,
        apply: applyJa,
      });
      if (hasNonEnglish(en)) {
        items.push({
          key: `${keyPrefix}.en`,
          label: `${labelBase}（English）`,
          targetLang: "en",
          mode: enMode,
          source: en,
          apply: applyEn,
        });
      }
    }
  };

  // 1) Manual marker group editor mode
  if (editor.groupEditorId) {
    const jaInput = editor.groupSettingsPanel?.querySelector('[data-group-name="ja"]');
    const enInput = editor.groupSettingsPanel?.querySelector('[data-group-name="en"]');
    const ja = (jaInput?.value || "").trim();
    const en = (enInput?.value || "").trim();
    pushBilingualItems({
      keyPrefix: "groupName",
      labelBase: "集合名称",
      ja,
      en,
      jaMode: "group-name-ja",
      enMode: "group-name",
      applyJa(val) {
        if (!jaInput) return;
        jaInput.value = val;
        jaInput.dispatchEvent(new Event("input", { bubbles: true }));
      },
      applyEn(val) {
        if (!enInput) return;
        enInput.value = val;
        enInput.dispatchEvent(new Event("input", { bubbles: true }));
      },
    });
    return { items, context: { isGroupEditor: true } };
  }

  // 2) Single record editor mode
  if (!state.editingId) return { items, context };

  const levels = typeof collectLevelsForSave === "function" ? collectLevelsForSave() : null;
  if (levels) context.locationLevels = levels;
  if (editor.titleJa?.value?.trim()) context.titleJa = editor.titleJa.value.trim();

  // Title (bilingual: Japanese & English)
  if (editor.titleToggle?.checked) {
    const ja = (editor.titleJa?.value || "").trim();
    const en = (editor.titleEn?.value || "").trim();
    pushBilingualItems({
      keyPrefix: "title",
      labelBase: "标题",
      ja,
      en,
      jaMode: "title-ja",
      enMode: "ja-to-en",
      applyJa(val) {
        if (editor.titleJa) editor.titleJa.value = val;
        markDirty();
      },
      applyEn(val) {
        if (editor.titleEn) editor.titleEn.value = val;
        markDirty();
      },
    });
  }

  // Display ID (single-language English)
  if (editor.displayIdToggle?.checked) {
    const val = (editor.displayIdInput?.value || "").trim();
    if (val && hasNonEnglish(val)) {
      items.push({
        key: "displayId",
        label: "对外显示名",
        targetLang: "en",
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
      targetLang: "en",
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
      targetLang: "en",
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
      const labelIdx = textIdx;
      pushBilingualItems({
        keyPrefix: `flow.${flowIndex}.text`,
        labelBase: `正文段落 #${labelIdx}`,
        ja,
        en,
        jaMode: "to-ja",
        enMode: "ja-to-en",
        applyJa(next) {
          item.textJa = next;
          renderFlow();
          markDirty();
        },
        applyEn(next) {
          item.textEn = next;
          renderFlow();
          markDirty();
        },
      });
    } else if (item.kind === "dialogue") {
      dlgIdx += 1;
      const blockIdx = dlgIdx;
      (item.lines || []).forEach((ln, lineIdx) => {
        const ja = (ln.ja || "").trim();
        const en = (ln.en || "").trim();
        const speakerTag = ln.speaker === "editor" ? "Editor" : ln.speaker === "sender" ? "Sender" : "台词";
        pushBilingualItems({
          keyPrefix: `flow.${flowIndex}.line.${lineIdx}`,
          labelBase: `对话 #${blockIdx} · ${speakerTag} #${lineIdx + 1}`,
          ja,
          en,
          jaMode: "dialogue-ja",
          enMode: "dialogue",
          applyJa(next) {
            ln.ja = next;
            renderFlow();
            markDirty();
          },
          applyEn(next) {
            ln.en = next;
            renderFlow();
            markDirty();
          },
        });
      });
    } else if (item.kind === "photo") {
      photoIdx += 1;
      const title = (item.title || "").trim();
      if (title && hasNonEnglish(title)) {
        const pIdx = photoIdx;
        items.push({
          key: `flow.${flowIndex}.photoTitle`,
          label: `图片标题 #${pIdx}`,
          targetLang: "en",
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
          targetLang: "en",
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
          targetLang: "en",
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
      targetLang: "en",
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
function openTranslateReviewModal({ items, resultsByKey, model, isGroupEditor, showEditorToast, isTargetStillActive }) {
  const existing = document.getElementById("ed-translate-modal-backdrop");
  if (existing) existing.remove();

  const backdrop = document.createElement("div");
  backdrop.id = "ed-translate-modal-backdrop";
  backdrop.className = "ed-translate-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-label", "翻译结果确认");

  const defaultApplyCount = items.filter((it) => !it.optional).length;
  const jaCount = items.filter((it) => it.targetLang === "ja").length;
  const enCount = items.length - jaCount;
  const langBreakdown = [
    jaCount ? `日本語 ${jaCount}` : "",
    enCount ? `English ${enCount}` : "",
  ].filter(Boolean).join(" · ");

  backdrop.innerHTML = `
    <div class="ed-translate-modal">
      <header class="ed-translate-modal-head">
        <div>
          <h3 class="ed-translate-modal-title">翻译结果确认</h3>
          <p class="ed-translate-modal-sub">共 ${items.length} 项（${langBreakdown ? `${langBreakdown} · ` : ""}${escapeHtml(model || "Gemini")}）· 译文可直接修改，确认后再应用</p>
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
    const isJa = item.targetLang === "ja";
    const card = document.createElement("div");
    card.className = "ed-translate-card" + (item.optional ? " is-optional" : "");

    const charsPerLine = isJa ? 24 : 46;
    const rows = Math.min(6, Math.max(1, translated.split("\n").length, Math.ceil(translated.length / charsPerLine)));
    card.innerHTML = `
      <div class="ed-translate-card-head">
        <span class="ed-translate-badge">${escapeHtml(item.label)}</span>
        <span class="ed-translate-lang ${isJa ? "is-ja" : "is-en"}">${isJa ? "→ 日本語" : "→ English"}</span>
        ${item.note ? `<span class="ed-translate-note">${escapeHtml(item.note)}</span>` : ""}
        <button type="button" class="ed-translate-item-apply">应用</button>
      </div>
      <div class="ed-translate-pair">
        <div class="ed-translate-source">${escapeHtml(item.source)}</div>
        <div class="ed-translate-arrow" aria-hidden="true">→</div>
        <textarea class="ed-translate-target" rows="${rows}" lang="${isJa ? "ja" : "en"}" spellcheck="${isJa ? "false" : "true"}"></textarea>
      </div>
    `;

    const textarea = card.querySelector(".ed-translate-target");
    textarea.value = translated;
    const applyBtn = card.querySelector(".ed-translate-item-apply");

    const rowState = { item, textarea, applyBtn, card, applied: false };
    rowStates.push(rowState);

    const applyOne = () => {
      if (isTargetStillActive && !isTargetStillActive()) {
        closeModal();
        showEditorToast("已切换标点，取消应用旧翻译以免写串", true);
        return false;
      }
      const val = textarea.value.trim();
      if (!val) {
        showEditorToast(`「${item.label}」译文为空，未覆盖原文`, true);
        return false;
      }
      item.apply(val);
      rowState.applied = true;
      card.classList.add("is-applied");
      applyBtn.textContent = "已应用 ✓";
      return true;
    };

    applyBtn.addEventListener("click", () => {
      if (applyOne()) {
        showEditorToast(`已应用「${item.label}」`);
      }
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
    if (isTargetStillActive && !isTargetStillActive()) {
      closeModal();
      showEditorToast("已切换标点，取消应用旧翻译以免写串", true);
      return;
    }
    let appliedCount = 0;
    rowStates.forEach((st) => {
      if (st.item.optional) return;
      if (st.applied) return;
      const val = st.textarea.value.trim();
      if (!val) return;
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
  const { button, apiPost, showEditorToast, state, editor } = deps;
  if (button?.classList.contains("is-translating")) return;

  const { items, context } = collectUntranslatedItems(deps);
  if (items.length === 0) {
    showEditorToast("当前没有需要翻译的字段 ✓");
    return;
  }

  const startEditingId = state?.editingId || null;
  const startGroupId = editor?.groupEditorId || null;
  const isTargetStillActive = () =>
    (state?.editingId || null) === startEditingId &&
    (editor?.groupEditorId || null) === startGroupId;

  button?.classList.add("is-translating");
  if (button) button.disabled = true;
  const hideBanner = showTranslatingBanner(items.length);

  try {
    const resp = await apiPost("/api/translate", {
      context,
      items: items.map(({ key, label, targetLang, mode, source }) => ({ key, label, targetLang, mode, source })),
    });
    if (!isTargetStillActive()) {
      hideBanner();
      showEditorToast("已切换标点，已忽略上一条的翻译结果");
      return;
    }
    const resultsByKey = new Map();
    const unchangedKeys = new Set();
    for (const r of resp?.results || []) {
      resultsByKey.set(r.key, r.translated || "");
      if (r.unchanged || r.missing) unchangedKeys.add(r.key);
    }
    const effectiveItems = items.filter((it) => !unchangedKeys.has(it.key));
    hideBanner();
    if (effectiveItems.length === 0) {
      showEditorToast("当前所有内容已是规范的日/英文，无需翻译 ✓");
      return;
    }
    openTranslateReviewModal({
      items: effectiveItems,
      resultsByKey,
      model: resp?.model,
      isGroupEditor: Boolean(context.isGroupEditor),
      showEditorToast,
      isTargetStillActive,
    });
  } catch (err) {
    hideBanner();
    showEditorToast(`翻译失败：${err.message}`, true);
  } finally {
    button?.classList.remove("is-translating");
    if (button) button.disabled = false;
  }
}
