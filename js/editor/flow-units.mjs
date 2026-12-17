// 本地编辑器：图文流（照片/正文/对话）与每把伞属性明细表单（仅本机可用）
import { parseDialogueLines, openDialogueModal } from "./dialogue-modal.mjs";

export function createFlowUnitsController({
  editor,
  COLOR_NEEDS_DETAIL,
  UMBRELLA_COLOR_OPTIONS,
  UMBRELLA_KIND_OPTIONS,
  UMBRELLA_STATUS_OPTIONS,
  escapeHtml,
  isVideoFile,
  markEditorDirty,
  renderEditorPreview,
  fetchWeatherForMedia,
  deleteMediaFile,
  openCropForIndex,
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

  function renderFlowTextBlock(item, row, moveButtons) {
    if (item.collapsed === undefined) {
      item.collapsed = true;
    }
    const collapsed = item.collapsed ? " is-collapsed" : "";
    const foldGlyph = item.collapsed ? "▸" : "▾";
    const readonlyAttr = item.collapsed ? " readonly" : "";
    const moreLabel = item.collapsed ? "more" : "收起";
    row.innerHTML = `
      <div class="editor-block-langs">
        <textarea class="editor-block-text-ja${collapsed}" placeholder="段落（日本語）"${readonlyAttr}>${escapeHtml(item.textJa || "")}</textarea>
        <textarea class="editor-block-text-en${collapsed}" placeholder="Paragraph (English)"${readonlyAttr}>${escapeHtml(item.textEn || "")}</textarea>
        <button type="button" class="editor-text-more-btn" data-fact="fold-text">${moreLabel}</button>
      </div>
      <div class="editor-block-buttons editor-block-buttons-vertical">
        <button type="button" data-fact="fold-text" title="折叠/展开">${foldGlyph}</button>
        ${moveButtons}
        <button type="button" data-fact="del-text" title="删除">✕</button>
      </div>`;
    row.querySelector(".editor-block-text-ja").addEventListener("input", (event) => {
      item.textJa = event.target.value;
    });
    row.querySelector(".editor-block-text-en").addEventListener("input", (event) => {
      item.textEn = event.target.value;
    });
  }

  function renderFlowDialogueBlock(item, row, moveButtons, onDone) {
    if (!Array.isArray(item.lines) || !item.lines.length) {
      item.lines = [{ speaker: "sender", ja: "", en: "" }];
    }
    const preview = item.lines
      .slice(0, 2)
      .map((ln) => `${ln.speaker === "editor" ? "編者" : ln.speaker === "sender" ? "投稿者" : "旁白"}: ${(ln.ja || ln.en || "（空白）").slice(0, 28)}`)
      .join(" / ");
    row.innerHTML = `
      <div class="editor-dlg-summary-card">
        <div class="editor-dlg-summary-head">
          <span class="editor-block-tag">对话 · ${item.lines.length} 句</span>
          <button type="button" class="editor-dlg-open-btn">编辑对话</button>
        </div>
        <div class="editor-dlg-summary-preview">${escapeHtml(preview)}</div>
      </div>
      <div class="editor-block-buttons editor-block-buttons-vertical">
        ${moveButtons}
        <button type="button" data-fact="del-text" title="删除整段">✕</button>
      </div>`;
    row.querySelector(".editor-dlg-open-btn").addEventListener("click", () => {
      openDialogueModal(item, onDone);
    });
  }

  function renderFlowMediaBlock(item, row, moveButtons) {
    const isPrimary = item.role === "primary";
    const showFile = true;
    const showTitle = !isPrimary;
    const showTime = !isPrimary;
    const isImg = !isVideoFile(item.file);
    const hasWeather = Boolean(item.weather && item.weather.hourly && item.weather.hourly.length);
    const weatherControls = isVideoFile(item.file)
      ? ""
      : `<div class="editor-media-weather">
          <label class="editor-media-weather-show">
            <input type="checkbox" class="editor-media-weather-toggle"${item.showWeather ? " checked" : ""} />
            <span>显示天气</span>
            ${hasWeather ? `<span class="editor-weather-done">已获取</span>` : ""}
          </label>
        </div>`;
    const c = item.crop;
    const thumbCropStyle = isImg && c
      ? `object-position:${c.posX ?? 50}% ${c.posY ?? 50}%;transform:scale(${c.scale ?? 1});transform-origin:${c.posX ?? 50}% ${c.posY ?? 50}%;`
      : "";
    const mediaPreview = isVideoFile(item.file)
      ? `<video src="${escapeHtml(item.src || "")}" muted preload="metadata" playsinline disablepictureinpicture disableremoteplayback></video>`
      : `<img src="${escapeHtml(item.thumb || item.src || "")}" alt="" loading="lazy" style="${thumbCropStyle}" />`;
    const cropBtn = isImg
      ? `<button type="button" class="editor-media-crop editor-media-action-btn${c ? " is-active" : ""}" data-fact="crop" title="裁剪（不改原文件）"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/></svg><span>裁剪</span></button>`
      : "";
    const settingsOpen = Boolean(item._settingsOpen);
    const settingsBtn = `<button type="button" class="editor-media-settings-btn${settingsOpen ? " is-active" : ""}" data-fact="toggle-settings" title="图片设置" aria-expanded="${settingsOpen}"><svg viewBox="0 0 24 24" aria-hidden="true"><line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/></svg></button>`;

    if (isPrimary) {
      row.innerHTML = `
        <div class="editor-media-thumb">${mediaPreview}</div>
        <div class="editor-media-controls">
          <div class="editor-media-top">
            <span class="editor-media-badge">封面</span>
            <span class="editor-media-file" title="${escapeHtml(item.file || "")}">${escapeHtml(item.file || "")}</span>
            ${cropBtn ? `<div class="editor-media-toolbar">${settingsBtn}</div>` : ""}
          </div>
          ${cropBtn ? `<div class="editor-media-settings-bar"${settingsOpen ? "" : " hidden"}>${cropBtn}</div>` : ""}
          ${weatherControls}
        </div>`;
      return;
    }

    row.innerHTML = `
      <div class="editor-media-thumb">${mediaPreview}</div>
      <div class="editor-media-controls">
        <div class="editor-media-top">
          ${showFile ? `<span class="editor-media-file" title="${escapeHtml(item.file || "")}">${escapeHtml(item.file || "")}</span>` : ""}
          <div class="editor-media-toolbar">
            ${settingsBtn}
            ${moveButtons}
            <button type="button" class="editor-media-del" data-fact="del-photo" title="删除图片">✕</button>
          </div>
        </div>
        <div class="editor-media-settings-bar"${settingsOpen ? "" : " hidden"}>
          <button type="button" class="editor-media-action-btn" data-fact="primary" title="设为封面">★ 设为封面</button>
          ${cropBtn}
        </div>
        ${showTitle ? `<label class="editor-media-field">标题<input class="editor-flow-title" value="${escapeHtml(item.title || "")}" placeholder="默认则空白" /></label>` : ""}
        ${showTime ? `<label class="editor-media-field">时间<input class="editor-flow-time" value="${escapeHtml(item.timeOverride || "")}" placeholder="${escapeHtml(item.photoTime || "默认用照片EXIF")}" /></label>` : ""}
        ${weatherControls}
      </div>`;
    row.querySelector(".editor-flow-role")?.addEventListener("change", (event) => {
      item.role = event.target.value;
      renderFlow();
    });
    row.querySelector(".editor-flow-title")?.addEventListener("input", (event) => {
      item.title = event.target.value;
    });
    row.querySelector(".editor-flow-time")?.addEventListener("input", (event) => {
      item.timeOverride = event.target.value;
    });
  }

  function renderFlow() {
    const wrap = editor.flowList;
    if (!wrap) {
      return;
    }
    const flow = editor.flow || [];
    wrap.replaceChildren();
    if (!flow.length) {
      wrap.innerHTML = `<p class="editor-hint">还没有内容。点「＋ 上传图片」或「＋ 加段落」。</p>`;
      return;
    }
    flow.forEach((item, index) => {
      const row = document.createElement("div");
      row.className = `editor-block editor-block-${item.kind}`;
      const moveButtons = `
        <button type="button" data-fact="up" title="上移" ${index === 0 ? "disabled" : ""}>↑</button>
        <button type="button" data-fact="down" title="下移" ${index === flow.length - 1 ? "disabled" : ""}>↓</button>`;

      if (item.kind === "text") {
        renderFlowTextBlock(item, row, moveButtons);
      } else if (item.kind === "dialogue") {
        renderFlowDialogueBlock(item, row, moveButtons, afterFlowEdit);
      } else {
        renderFlowMediaBlock(item, row, moveButtons);
      }

      // 「显示天气」勾选框（每张图各自一个）——勾选时若尚未获取天气，自动触发抓取。
      row.querySelector(".editor-media-weather-toggle")?.addEventListener("change", (event) => {
        item.showWeather = event.target.checked;
        markEditorDirty();
        renderEditorPreview();
        if (item.showWeather && !(item.weather && item.weather.hourly && item.weather.hourly.length)) {
          fetchWeatherForMedia(item.id);
        }
      });

      row.querySelectorAll("[data-fact]").forEach((btn) => {
        btn.addEventListener("click", () => onFlowAction(btn.dataset.fact, index));
      });
      wrap.appendChild(row);
    });
  }

  // Re-render the content list, mark unsaved (item 13) + refresh preview (item 10).
  function afterFlowEdit() {
    renderFlow();
    markEditorDirty();
    renderEditorPreview();
  }

  function onFlowAction(action, index) {
    const flow = editor.flow || [];
    const item = flow[index];
    if (!item) {
      return;
    }
    if (action === "up" && index > 0) {
      flow.splice(index - 1, 0, flow.splice(index, 1)[0]);
      afterFlowEdit();
    } else if (action === "down" && index < flow.length - 1) {
      flow.splice(index + 1, 0, flow.splice(index, 1)[0]);
      afterFlowEdit();
    } else if (action === "del-text") {
      flow.splice(index, 1);
      afterFlowEdit();
    } else if (action === "fold-text") {
      item.collapsed = !item.collapsed;
      renderFlow(); // local-only fold state; no need to mark dirty / re-preview
    } else if (action === "primary") {
      flow.forEach((entry) => {
        if (entry.kind === "photo" && entry.role === "primary") {
          entry.role = "detail";
        }
      });
      item.role = "primary";
      afterFlowEdit();
    } else if (action === "del-photo") {
      deleteMediaFile(item.file);
    } else if (action === "toggle-settings") {
      item._settingsOpen = !item._settingsOpen;
      renderFlow();
    } else if (action === "crop") {
      openCropForIndex(index);
    } else if (action === "weather") {
      fetchWeatherForMedia(item.id);
    }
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

  // 状态已合并进每把伞的折叠卡片（renderEditorUnits），此处保留空函数兼容既有调用。
  function renderEditorStatuses() {
    if (editor.statusesWrap) {
      const row = editor.statusesWrap.closest(".editor-row");
      if (row) row.hidden = true;
      editor.statusesWrap.replaceChildren();
    }
  }

  return {
    photoItem,
    buildFlow,
    renderFlow,
    onFlowAction,
    afterFlowEdit,
    getEditorCountValue,
    syncUnitsToCount,
    renderEditorUnits,
    collectUnitsForSave,
    renderEditorStatuses,
  };
}
