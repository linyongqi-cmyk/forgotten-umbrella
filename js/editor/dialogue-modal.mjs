import { escapeHtml } from "../record-format.mjs";

// ---- Dialogue blocks (item 9 / T10) -----------------------------------------
// In the editor a dialogue is edited as a list of lines, each with a speaker
// (投稿者 / 編者, plus a "none" marker line like a date divider) and a bilingual
// ja/en body. On disk it stays the SAME text format as before — ja/en multiline
// strings with "投稿者：…" / "Sender: …" prefixes — so the detail page renderer
// (renderDialogueLines) and the build/api code don't change. We only parse on
// load and re-serialize on save.
export const DIALOGUE_SPEAKERS = {
  sender: { ja: "投稿者", en: "Sender" },
  editor: { ja: "編者", en: "Editor" },
};

export function dialogueSpeakerFromLabel(label) {
  const s = String(label || "").trim();
  if (/編|编|editor/i.test(s)) return "editor";
  if (/投稿|sender/i.test(s)) return "sender";
  return null;
}

// Split one language's multiline text into classified lines: speaker-prefixed
// lines become {speaker, body}; everything else (e.g. a "[2026.04.24]" marker)
// becomes a {speaker:"none", body} line.
export function splitDialogueRaw(text) {
  return String(text || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^([^：:]{1,12})[：:]\s*(.*)$/);
      if (m) {
        const sp = dialogueSpeakerFromLabel(m[1]);
        if (sp) return { speaker: sp, body: m[2] };
      }
      return { speaker: "none", body: line };
    });
}

// Pair the ja and en lines into structured {speaker, ja, en} entries. They are
// normally 1:1 in order, but one language can carry an extra marker line (the
// ja-only "[date]" divider) — a "none" line consumes only its own language so
// the rest stays aligned.
export function parseDialogueLines(textJa, textEn) {
  const ja = splitDialogueRaw(textJa);
  const en = splitDialogueRaw(textEn);
  const lines = [];
  let i = 0;
  let j = 0;
  while (i < ja.length || j < en.length) {
    const a = ja[i];
    const b = en[j];
    if (a && a.speaker === "none" && (!b || b.speaker !== "none")) {
      lines.push({ speaker: "none", ja: a.body, en: "" });
      i += 1;
    } else if (b && b.speaker === "none" && (!a || a.speaker !== "none")) {
      lines.push({ speaker: "none", ja: "", en: b.body });
      j += 1;
    } else if (a && b) {
      lines.push({ speaker: a.speaker !== "none" ? a.speaker : b.speaker, ja: a.body, en: b.body });
      i += 1;
      j += 1;
    } else if (a) {
      lines.push({ speaker: a.speaker, ja: a.body, en: "" });
      i += 1;
    } else {
      lines.push({ speaker: b.speaker, ja: "", en: b.body });
      j += 1;
    }
  }
  if (!lines.length) {
    lines.push({ speaker: "sender", ja: "", en: "" });
  }
  return lines;
}

// Structured lines → the on-disk {ja, en} text (with speaker prefixes).
export function serializeDialogueLines(lines) {
  const jaParts = [];
  const enParts = [];
  (lines || []).forEach((ln) => {
    const ja = (ln.ja || "").trim();
    const en = (ln.en || "").trim();
    if (ln.speaker === "none") {
      if (ja) jaParts.push(ja);
      if (en) enParts.push(en);
    } else {
      const lbl = DIALOGUE_SPEAKERS[ln.speaker] || DIALOGUE_SPEAKERS.sender;
      if (ja) jaParts.push(`${lbl.ja}：${ja}`);
      if (en) enParts.push(`${lbl.en}: ${en}`);
    }
  });
  return { ja: jaParts.join("\n"), en: enParts.join("\n") };
}

// The {ja, en} text for any text-like flow item (paragraph or dialogue).
export function flowTextLike(item) {
  if (item.kind === "dialogue") {
    return serializeDialogueLines(item.lines);
  }
  return { ja: (item.textJa || "").trim(), en: (item.textEn || "").trim() };
}

export function openDialogueModal(item, afterFlowEdit) {
  const overlay = document.createElement("div");
  overlay.className = "dlg-modal";
  const renderLines = () => {
    const body = overlay.querySelector(".dlg-modal-body");
    if (!body) return;
    body.innerHTML = item.lines
      .map(
        (ln, li) => `
      <div class="dlg-modal-line" data-li="${li}">
        <div class="dlg-modal-line-head">
          <select class="editor-dlg-speaker">
            <option value="sender" ${ln.speaker === "sender" ? "selected" : ""}>投稿者</option>
            <option value="editor" ${ln.speaker === "editor" ? "selected" : ""}>編者</option>
            <option value="none" ${ln.speaker === "none" ? "selected" : ""}>—（旁白）</option>
          </select>
          <div class="dlg-modal-line-actions">
            <button type="button" class="dlg-line-up" title="上移" ${li === 0 ? "disabled" : ""}>↑</button>
            <button type="button" class="dlg-line-down" title="下移" ${li === item.lines.length - 1 ? "disabled" : ""}>↓</button>
            ${item.lines.length > 1 ? `<button type="button" class="dlg-line-del" title="删除">✕</button>` : ""}
          </div>
        </div>
        <div class="dlg-modal-line-inputs">
          <textarea class="editor-dlg-ja" placeholder="日本語">${escapeHtml(ln.ja || "")}</textarea>
          <textarea class="editor-dlg-en" placeholder="English">${escapeHtml(ln.en || "")}</textarea>
        </div>
      </div>`,
      )
      .join("");
    body.querySelectorAll(".dlg-modal-line").forEach((lineEl, li) => {
      const ln = item.lines[li];
      lineEl.querySelector(".editor-dlg-speaker").addEventListener("change", (e) => {
        ln.speaker = e.target.value;
      });
      lineEl.querySelector(".editor-dlg-ja").addEventListener("input", (e) => {
        ln.ja = e.target.value;
      });
      lineEl.querySelector(".editor-dlg-en").addEventListener("input", (e) => {
        ln.en = e.target.value;
      });
      lineEl.querySelector(".dlg-line-up")?.addEventListener("click", () => {
        if (li > 0) {
          [item.lines[li - 1], item.lines[li]] = [item.lines[li], item.lines[li - 1]];
          renderLines();
        }
      });
      lineEl.querySelector(".dlg-line-down")?.addEventListener("click", () => {
        if (li < item.lines.length - 1) {
          [item.lines[li + 1], item.lines[li]] = [item.lines[li], item.lines[li + 1]];
          renderLines();
        }
      });
      lineEl.querySelector(".dlg-line-del")?.addEventListener("click", () => {
        if (item.lines.length > 1) {
          item.lines.splice(li, 1);
          renderLines();
        }
      });
    });
  };
  overlay.innerHTML = `
    <div class="dlg-modal-card" role="dialog" aria-label="编辑对话">
      <div class="dlg-modal-head">
        <span>编辑对话（共 ${item.lines.length} 句）</span>
        <div class="dlg-modal-head-actions">
          <button type="button" class="dlg-modal-add">＋ 添加一句</button>
          <button type="button" class="dlg-modal-done">完成</button>
        </div>
      </div>
      <div class="dlg-modal-body"></div>
    </div>`;
  document.body.appendChild(overlay);
  renderLines();
  const close = () => {
    overlay.remove();
    afterFlowEdit();
  };
  overlay.querySelector(".dlg-modal-add").addEventListener("click", () => {
    const lastReal = item.lines.findLast((l) => l.speaker !== "none");
    const next = lastReal && lastReal.speaker === "sender" ? "editor" : "sender";
    item.lines.push({ speaker: next, ja: "", en: "" });
    overlay.querySelector(".dlg-modal-head span").textContent = `编辑对话（共 ${item.lines.length} 句）`;
    renderLines();
  });
  overlay.querySelector(".dlg-modal-done").addEventListener("click", close);
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });
}
