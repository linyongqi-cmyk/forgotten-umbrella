// 本地编辑器：图文流（照片/正文/对话）与每把伞属性明细表单（仅本机可用）
import { parseDialogueLines } from "./dialogue-modal.mjs";

export function createFlowUnitsController({
  editor,
  COLOR_NEEDS_DETAIL,
  UMBRELLA_COLOR_OPTIONS,
  UMBRELLA_KIND_OPTIONS,
  UMBRELLA_STATUS_OPTIONS,
  escapeHtml,
  markEditorDirty,
  renderEditorPreview,
}) {
  function photoItem(media) {
    return {
      kind: "photo",
      file: media.file || (media.src || "").split("/").pop() || "",
      id: media.id || "",
      role: media.role || "detail",
      title: media.title || "",
      // photoTime = the stored/EXIF time (shown as placeholder); timeOverride is
      // what the user types to replace it (item 15). Blank override keeps photoTime.
      photoTime: media.photoTime || "",
      timeOverride: "",
      thumb: media.thumb || media.src || "",
      src: media.src || "",
      crop: media.crop || null, // 用户 #8: non-destructive crop.
      // 每张图自己的天气 + 是否显示（主图默认显示，补充/细节默认不显示）。
      weather: media.weather || null,
      showWeather:
        typeof media.showWeather === "boolean" ? media.showWeather : (media.role || "detail") === "primary",
      ...(typeof media.showFileName === "boolean" ? { showFileName: media.showFileName } : {}),
      ...(typeof media.showTime === "boolean" ? { showTime: media.showTime } : {}),
      ...(typeof media.showBorder === "boolean" ? { showBorder: media.showBorder } : {}),
    };
  }

  // Build the single ordered flow from a record's media + blocks: cover photo
  // first, then the saved block order (text + non-cover photos), then any photos
  // not yet placed.
  function buildFlow(raw) {
    const media = Array.isArray(raw.media) ? raw.media : [];
    const mediaByFile = {};
    media.forEach((m) => {
      mediaByFile[m.file] = m;
    });
    const flow = [];
    const used = new Set();
    const primary = media.find((m) => m.role === "primary");
    if (primary) {
      flow.push(photoItem(primary));
      used.add(primary.file);
    }
    const blocks = Array.isArray(raw.blocks) ? raw.blocks : [];
    if (blocks.length) {
      blocks.forEach((b) => {
        if (b.type === "dialogue") {
          const t = b.text;
          const ja = t && typeof t === "object" ? t.ja || "" : t || "";
          const en = t && typeof t === "object" ? t.en || "" : "";
          flow.push({ kind: "dialogue", lines: parseDialogueLines(ja, en) });
        } else if (b.type === "text") {
          const t = b.text;
          flow.push({
            kind: "text",
            textJa: t && typeof t === "object" ? t.ja || "" : t || "",
            textEn: t && typeof t === "object" ? t.en || "" : "",
          });
        } else if (b.type === "photo" && mediaByFile[b.file] && !used.has(b.file)) {
          flow.push(photoItem(mediaByFile[b.file]));
          used.add(b.file);
        }
      });
    } else if (raw.story && raw.story.trim()) {
      raw.story
        .split(/\n+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((text) => flow.push({ kind: "text", textJa: text, textEn: "" }));
    }
    media.forEach((m) => {
      if (!used.has(m.file)) {
        flow.push(photoItem(m));
        used.add(m.file);
      }
    });
    editor.flow = flow;
  }

  // 旧隐藏图文列表已由左侧实时预览原地编辑接管，保留空函数兼容既有调用点。
  function renderFlow() {}

  // 内容变更后标记未保存并刷新左侧实时预览（供裁剪弹窗等调用）。
  function afterFlowEdit() {
    markEditorDirty();
    renderEditorPreview();
  }

  function getEditorCountValue() {
    const value = editor.count?.value || "";
    if (value === "more") {
      const n = parseInt(editor.countCustom?.value, 10);
      return String(Number.isFinite(n) && n >= 3 ? Math.min(n, 99) : 3);
    }
    return value;
  }

  // Make the units draft length match the chosen count (1-99). Blank/"unknown"
  // leaves it untouched (rendering handles the disabled state).
  function syncUnitsToCount() {
    const n = Number(getEditorCountValue());
    if (!Number.isInteger(n) || n < 1) {
      return;
    }
    const draft = editor.unitsDraft;
    while (draft.length < n) {
      // New umbrellas default to a transparent long umbrella (the common case).
      draft.push({ color: "transparent", colorDetail: "", kind: "long umbrella", status: [], statusOther: "" });
    }
    draft.length = n;
    draft.forEach((unit) => {
      if (!Array.isArray(unit.status)) {
        unit.status = [];
      }
      if (typeof unit.statusOther !== "string") {
        unit.statusOther = "";
      }
    });
  }

  function formatUnitSummary(unit, index) {
    const parts = [`${index + 1}`];
    if (unit.color) parts.push(unit.color);
    if (unit.kind) parts.push(unit.kind);
    if (Array.isArray(unit.status) && unit.status.length) {
      parts.push(unit.status.join(", "));
    }
    return parts.join(" · ");
  }

  function onUnitStatusChange(unit, event, statusWrap, otherInput) {
    const box = event.target;
    if (box?.value === "other" && box.checked) {
      statusWrap.querySelectorAll('input[type="checkbox"]').forEach((b) => {
        if (b.value !== "other") {
          b.checked = false;
        }
      });
    } else if (box?.checked && box.value !== "other") {
      const otherBox = statusWrap.querySelector('input[value="other"]');
      if (otherBox) {
        otherBox.checked = false;
      }
    }
    const otherOn = !!statusWrap.querySelector('input[value="other"]')?.checked;
    statusWrap.querySelectorAll('input[type="checkbox"]').forEach((b) => {
      if (b.value !== "other") {
        b.disabled = otherOn;
      }
    });
    otherInput.hidden = !otherOn;
    unit.status = Array.from(statusWrap.querySelectorAll('input[type="checkbox"]:checked')).map((b) => b.value);
  }

  function renderEditorUnits() {
    const wrap = editor.unitsWrap;
    if (!wrap) {
      return;
    }
    wrap.replaceChildren();
    const value = getEditorCountValue();
    if (value === "") {
      wrap.innerHTML = `<p class="editor-hint">先选择数量</p>`;
      return;
    }
    if (value === "unknown") {
      wrap.innerHTML = `<p class="editor-hint">数量未知，暂不可填写属性</p>`;
      return;
    }
    editor.unitsDraft.forEach((unit, index) => {
      if (!Array.isArray(unit.status)) {
        unit.status = [];
      }
      const card = document.createElement("details");
      card.className = "editor-unit-card";
      const needDetail = COLOR_NEEDS_DETAIL.has(unit.color);
      const otherOn = unit.status.includes("other");
      card.innerHTML = `
        <summary class="editor-unit-summary">
          <span class="editor-unit-summary-text">${escapeHtml(formatUnitSummary(unit, index))}</span>
        </summary>
        <div class="editor-unit-body">
          <div class="editor-unit">
            <select class="unit-color">
              <option value="">颜色（未填）</option>
              ${UMBRELLA_COLOR_OPTIONS.map((o) => `<option value="${o.value}" ${unit.color === o.value ? "selected" : ""}>${o.value}</option>`).join("")}
            </select>
            <select class="unit-kind">
              <option value="">种类（未填）</option>
              ${UMBRELLA_KIND_OPTIONS.map((o) => `<option value="${o.value}" ${unit.kind === o.value ? "selected" : ""}>${o.value}</option>`).join("")}
            </select>
            <input class="unit-detail" placeholder="颜色说明（如 blue）" value="${escapeHtml(unit.colorDetail || "")}" ${needDetail ? "" : "hidden"} />
          </div>
          <div class="editor-unit-status-block">
            <div class="editor-unit-sublabel">状态</div>
            <div class="editor-status">
              ${UMBRELLA_STATUS_OPTIONS.map(
                (o) =>
                  `<label class="editor-status-item"><span>${o.value}</span><input type="checkbox" value="${o.value}" ${unit.status.includes(o.value) ? "checked" : ""} ${otherOn && o.value !== "other" ? "disabled" : ""} /></label>`,
              ).join("")}
            </div>
            <input class="editor-status-other" placeholder="other 的说明" value="${escapeHtml(unit.statusOther || "")}" ${otherOn ? "" : "hidden"} />
          </div>
        </div>`;
      const summaryText = card.querySelector(".editor-unit-summary-text");
      const updateSummary = () => {
        summaryText.textContent = formatUnitSummary(unit, index);
      };
      const detailInput = card.querySelector(".unit-detail");
      card.querySelector(".unit-color").addEventListener("change", (event) => {
        unit.color = event.target.value;
        detailInput.hidden = !COLOR_NEEDS_DETAIL.has(unit.color);
        updateSummary();
      });
      card.querySelector(".unit-kind").addEventListener("change", (event) => {
        unit.kind = event.target.value;
        updateSummary();
      });
      detailInput.addEventListener("input", (event) => {
        unit.colorDetail = event.target.value;
      });
      const statusWrap = card.querySelector(".editor-status");
      const otherInput = card.querySelector(".editor-status-other");
      statusWrap.addEventListener("change", (event) => {
        onUnitStatusChange(unit, event, statusWrap, otherInput);
        updateSummary();
      });
      otherInput.addEventListener("input", (event) => {
        unit.statusOther = event.target.value;
      });
      wrap.appendChild(card);
    });
  }

  function collectUnitsForSave() {
    const n = Number(getEditorCountValue());
    if (!Number.isInteger(n) || n < 1) {
      return [];
    }
    return editor.unitsDraft.slice(0, n).map((unit) => ({
      color: unit.color || "",
      colorDetail: unit.colorDetail || "",
      kind: unit.kind || "",
      status: Array.isArray(unit.status) ? unit.status : [],
      statusOther: unit.statusOther || "",
    }));
  }

  return {
    photoItem,
    buildFlow,
    renderFlow,
    afterFlowEdit,
    getEditorCountValue,
    syncUnitsToCount,
    renderEditorUnits,
    collectUnitsForSave,
  };
}
