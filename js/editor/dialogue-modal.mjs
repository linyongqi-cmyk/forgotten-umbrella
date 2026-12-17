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
