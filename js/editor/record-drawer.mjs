// 本地编辑器：右侧记录编辑抽屉的 DOM 搭建与基础表单控件绑定（仅本机可用）
import { attachBubbleShape } from "../popover-bubble.js";
import {
  EDITOR_ICON_TRANSLATE,
  triggerEditorTranslate,
} from "../editor-translate.mjs";

export function buildRecordDrawer({
  state,
  editor,
  UMBRELLA_COUNT_OPTIONS,
  EDITOR_ICON_HIDE,
  setupGroupEditor,
  onCategoryChange,
  onFlagToggle,
  placeOnMapCenter,
  onLevel1Change,
  onLevel2Change,
  onLevel3Change,
  loadAreas,
  syncSourceVisibility,
  syncUnitsToCount,
  renderEditorUnits,
  closeEditor,
  saveEditor,
  apiPost,
  showEditorToast,
  collectLevelsForSave,
  getEditorCountValue,
  markEditorDirty,
  renderEditorPreview,
  deleteCurrentRecord,
  hideCurrentRecord,
  renderMapMarkers,
  filteredUmbrellas,
  updateCoordReadout,
  getRawById,
  onEditorInput,
}) {
  const drawer = document.createElement("aside");
  drawer.className = "editor-drawer";
  drawer.setAttribute("aria-label", "record editor");
  drawer.innerHTML = `
    <header class="editor-head">
      <strong id="editor-title">编辑记录</strong>
      <div class="editor-head-actions">
        <label class="editor-icon-btn editor-flag-btn" title="标记此点后续需要修改（仅编辑模式地图显示）" aria-label="标记待改"><input type="checkbox" id="editor-flag-toggle" /><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/></svg></label>
        <button type="button" class="editor-icon-btn editor-hide-record" title="隐藏此标点（从地图/档案/统计/列表移除，数据保留，可在「已隐藏」面板恢复）" aria-label="隐藏此标点">${EDITOR_ICON_HIDE}</button>
        <button type="button" class="editor-icon-btn editor-delete-record" title="删除此标点" aria-label="删除此标点"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
        <button type="button" class="editor-icon-btn editor-translate-btn" title="通过 Gemini 自动翻译未完成字段（中文→日/英、日↔英）" aria-label="翻译">${EDITOR_ICON_TRANSLATE}</button>
        <button type="button" class="editor-icon-btn editor-save" aria-label="保存" title="保存"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-save preview-icon" aria-hidden="true"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/></svg></button>
        <button type="button" class="editor-icon-btn editor-close" aria-label="关闭" title="关闭"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x preview-icon" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
      </div>
    </header>
    <div class="editor-body">
      <div class="editor-col editor-col-left">
        <div class="editor-head-checks editor-optional-pills">
          <span class="editor-pill-bubble-wrap" data-pill-wrap="title">
            <label class="editor-head-check" title="开启后悬停填写标题"><span>标题</span><input type="checkbox" id="editor-title-toggle" /></label>
            <div class="editor-pill-bubble" data-pill-bubble="title"></div>
          </span>
          <span class="editor-pill-bubble-wrap" data-pill-wrap="displayid">
            <label class="editor-head-check" title="开启后悬停填写对外显示名"><span>显示名</span><input type="checkbox" id="editor-displayid-toggle" /></label>
            <div class="editor-pill-bubble" data-pill-bubble="displayid"></div>
          </span>
          <span class="editor-pill-bubble-wrap" data-pill-wrap="linked">
            <label class="editor-head-check" title="开启后悬停选择关联标点"><span>关联</span><input type="checkbox" id="editor-linked-toggle" /></label>
            <div class="editor-pill-bubble" data-pill-bubble="linked"></div>
          </span>
          <button type="button" class="editor-head-check editor-collection-check editor-group-picker-toggle" id="editor-group-picker-toggle" aria-expanded="false" hidden>集合设置</button>
          <span class="editor-pill-bubble-wrap" data-pill-wrap="group">
            <label class="editor-head-check editor-collection-check editor-group-join-check" title="开启后悬停选择集合"><span>加入集合</span><input type="checkbox" id="editor-group-toggle" aria-label="加入集合" /></label>
            <div class="editor-pill-bubble" data-pill-bubble="group">
              <div class="editor-group-picker" id="editor-group-picker" hidden>
                <select id="editor-group-select" aria-label="选择集合"></select>
                <input id="editor-group-name" type="text" maxlength="80" placeholder="给新集合起名" aria-label="新集合名称" hidden />
              </div>
            </div>
          </span>
        </div>
      </div>
      <div class="editor-col editor-col-right"></div>
    </div>
    <section class="editor-group-editor" id="editor-group-editor" hidden>
      <h2 class="editor-group-editor-name" hidden></h2>
      <p class="editor-group-editor-note">拖动地图标点可调位置，参数与位置均自动保存。</p>
    </section>
    <footer class="editor-actions" hidden>
      <button type="button" class="editor-cancel" aria-label="关闭" title="关闭"></button>
    </footer>`;
  document.body.appendChild(drawer);
  editor.root = drawer;
  editor.titleEl = drawer.querySelector("#editor-title");
  editor.groupToggle = drawer.querySelector("#editor-group-toggle");
  editor.groupPickerToggle = drawer.querySelector("#editor-group-picker-toggle");
  editor.groupPicker = drawer.querySelector("#editor-group-picker");
  editor.groupSelect = drawer.querySelector("#editor-group-select");
  editor.groupName = drawer.querySelector("#editor-group-name");
  editor.groupEditorPanel = drawer.querySelector("#editor-group-editor");
  editor.groupEditorName = drawer.querySelector(".editor-group-editor-name");
  editor.body = drawer.querySelector(".editor-body");
  editor.headChecks = drawer.querySelector(".editor-head-checks");
  editor.hideRecordButton = drawer.querySelector(".editor-hide-record");
  setupGroupEditor();

  const body = drawer.querySelector(".editor-col-left");

  // ① 来源 Source: 自己拍的 (own) vs 投稿的伞 (contributed).
  const sourceRow = document.createElement("div");
  sourceRow.className = "editor-row";
  sourceRow.innerHTML = `
    <span>来源</span>
    <div class="editor-source">
      <label><span>own</span><input type="radio" name="editor-source" value="own" checked /></label>
      <label><span>con</span><input type="radio" name="editor-source" value="contributed" /></label>
    </div>`;
  const cardBasic = document.createElement("div");
  cardBasic.className = "editor-card-group";
  body.appendChild(cardBasic);
  cardBasic.appendChild(sourceRow);
  editor.sourceRadios = sourceRow.querySelectorAll('input[name="editor-source"]');

  // ② 类型 / type (the whole folder name) — only shown for 自己拍的; contributed
  // umbrellas don't take part in the type classification (item 6).
  const catRow = document.createElement("label");
  catRow.className = "editor-row editor-type-row";
  catRow.innerHTML = `<span>类型</span>`;
  editor.category = document.createElement("select");
  catRow.appendChild(editor.category);
  cardBasic.appendChild(catRow);
  editor.typeRow = catRow;
  editor.category.addEventListener("change", onCategoryChange);

  // ③ 标题 Title — bilingual; gated by the 标题 checkbox in the header (item 8).
  const titleRow = document.createElement("div");
  titleRow.className = "editor-row editor-title-row";
  titleRow.hidden = true;
  titleRow.innerHTML = `
    <span>标题（日本語 / English）</span>
    <input class="editor-title-ja" placeholder="日本語タイトル（默认空白）" />
    <input class="editor-title-en" placeholder="English title（可留空，英文系统会回退日文）" />`;
  drawer.querySelector('[data-pill-bubble="title"]').appendChild(titleRow);
  editor.titleRow = titleRow;
  editor.titleJa = titleRow.querySelector(".editor-title-ja");
  editor.titleEn = titleRow.querySelector(".editor-title-en");

  // ③b 显示名 Display name — 替换页面上显示的 ID，但不改文件夹/文件名。
  // 行内始终显示「原文件：真实 ID」作为提醒，避免忘了底层文件叫什么。
  const displayIdRow = document.createElement("div");
  displayIdRow.className = "editor-row editor-displayid-row";
  displayIdRow.hidden = true;
  displayIdRow.innerHTML = `
    <span>显示名（替换对外显示的 ID）</span>
    <input class="editor-displayid-input" placeholder="留空则显示原文件名" />
    <small class="editor-displayid-hint">原文件：<code>—</code></small>`;
  drawer.querySelector('[data-pill-bubble="displayid"]').appendChild(displayIdRow);
  editor.displayIdRow = displayIdRow;
  editor.displayIdInput = displayIdRow.querySelector(".editor-displayid-input");
  editor.displayIdHint = displayIdRow.querySelector(".editor-displayid-hint code");

  // ④ 关联标点 Linked point — gated by the 关联 checkbox in the header (item 7).
  const linkRow = document.createElement("label");
  linkRow.className = "editor-row editor-linked-row";
  linkRow.hidden = true;
  linkRow.innerHTML = `<span>关联标点</span>`;
  editor.linkedId = document.createElement("select");
  linkRow.appendChild(editor.linkedId);
  drawer.querySelector('[data-pill-bubble="linked"]').appendChild(linkRow);
  editor.linkedRow = linkRow;

  // Header checkboxes: 待改 flag (saves immediately), 关联/标题 reveal their rows.
  editor.flagToggle = drawer.querySelector("#editor-flag-toggle");
  editor.flagToggle.addEventListener("change", onFlagToggle);
  editor.linkedToggle = drawer.querySelector("#editor-linked-toggle");
  editor.titleToggle = drawer.querySelector("#editor-title-toggle");
  editor.linkedToggle.addEventListener("change", () => {
    linkRow.hidden = !editor.linkedToggle.checked;
  });
  editor.titleToggle.addEventListener("change", () => {
    titleRow.hidden = !editor.titleToggle.checked;
  });
  editor.displayIdToggle = drawer.querySelector("#editor-displayid-toggle");
  editor.displayIdToggle.addEventListener("change", () => {
    displayIdRow.hidden = !editor.displayIdToggle.checked;
  });

  drawer.querySelectorAll(".editor-pill-bubble").forEach((bubble) => {
    attachBubbleShape(bubble, { radius: 12, anchor: bubble.previousElementSibling });
  });

  const cardPlace = document.createElement("div");
  cardPlace.className = "editor-card-group";
  body.appendChild(cardPlace);

  // ⑤ Coordinates (用户要求：放在显示地址前面).
  const coordRow = document.createElement("div");
  coordRow.className = "editor-row";
  coordRow.innerHTML = `
    <div class="editor-coord-head"><span>坐标：</span><code class="editor-coord-readout">—</code></div>
    <div class="editor-coord">
      <div class="editor-coord-actions">
        <button type="button" class="editor-coord-place" aria-label="放到地图上" title="放到地图上"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-map-pin-plus-inside preview-icon" aria-hidden="true"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><path d="M12 7v6"/><path d="M9 10h6"/></svg></button>
        <button type="button" class="editor-coord-reset" title="恢复用照片原始坐标"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-undo preview-icon" aria-hidden="true"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg><span class="editor-coord-reset-text">No GPS Information in EXIF</span></button>
      </div>
    </div>`;
  cardPlace.appendChild(coordRow);
  editor.coordReadout = coordRow.querySelector(".editor-coord-readout");
  editor.coordResetBtn = coordRow.querySelector(".editor-coord-reset");
  editor.coordResetText = coordRow.querySelector(".editor-coord-reset-text");
  coordRow.querySelector(".editor-coord-place").addEventListener("click", placeOnMapCenter);

  // ⑥ Display address + 「大概」checkbox in the label row so the input spans full width.
  const locRow = document.createElement("div");
  locRow.className = "editor-row";
  locRow.innerHTML = `
    <div class="editor-label-row">
      <span>显示地址</span>
      <span class="editor-label-pills">
        <label class="editor-mini-check editor-blur-pill" title="聚焦时用白色模糊、清晰圈更大，让位置更含糊"><span>模糊地址</span><input type="checkbox" class="editor-blur-approx" /></label>
        <label class="editor-mini-check" title="地点只是大概（详情页地点前加「约」）"><span>大概</span><input type="checkbox" class="editor-loc-approx" /></label>
      </span>
    </div>
    <textarea class="editor-loc-input" rows="2"></textarea>
    <div class="editor-blur-extra" hidden>
      <div class="editor-contrib-grid">
        <label class="editor-contrib-field"><span>聚焦缩放</span><input class="editor-approx-zoom" type="number" min="3" max="21" step="1" placeholder="留空=18" /></label>
        <label class="editor-contrib-field"><span>标点下文字</span><input class="editor-blur-label" type="text" placeholder="留空用显示地址" /></label>
      </div>
    </div>`;
  cardPlace.appendChild(locRow);
  editor.fields.locationText = locRow.querySelector(".editor-loc-input");
  editor.locApprox = locRow.querySelector(".editor-loc-approx");
  editor.blurApprox = locRow.querySelector(".editor-blur-approx");
  editor.approxZoom = locRow.querySelector(".editor-approx-zoom");
  editor.blurLabel = locRow.querySelector(".editor-blur-label");
  editor.blurExtra = locRow.querySelector(".editor-blur-extra");
  editor.blurApprox.addEventListener("change", () => {
    editor.blurExtra.hidden = !editor.blurApprox.checked;
  });

  // ⑦ Location levels — cascading dropdowns built from data/japan-areas.json.
  const levelsRow = document.createElement("div");
  levelsRow.className = "editor-row editor-levels-row";
  levelsRow.innerHTML = `
    <span>地址层级</span>
    <select class="lvl1">
      <option value="japan">日本 Japan</option>
      <option value="other">其他 Other（手填）</option>
      <option value="unknown">未知 Unknown</option>
    </select>
    <input class="lvl-other" placeholder="手动填写地址" hidden />
    <input class="lvl2" list="dl-lvl2" placeholder="都道府县 Prefecture（可输入筛选）" hidden />
    <input class="lvl3" list="dl-lvl3" placeholder="市 / 区 City" hidden />
    <input class="lvl4" list="dl-lvl4" placeholder="区 Ward" hidden />
    <datalist id="dl-lvl2"></datalist>
    <datalist id="dl-lvl3"></datalist>
    <datalist id="dl-lvl4"></datalist>`;
  cardPlace.appendChild(levelsRow);
  editor.lvl1 = levelsRow.querySelector(".lvl1");
  editor.lvlOther = levelsRow.querySelector(".lvl-other");
  editor.lvl2 = levelsRow.querySelector(".lvl2");
  editor.lvl3 = levelsRow.querySelector(".lvl3");
  editor.lvl4 = levelsRow.querySelector(".lvl4");
  editor.dl2 = levelsRow.querySelector("#dl-lvl2");
  editor.dl3 = levelsRow.querySelector("#dl-lvl3");
  editor.dl4 = levelsRow.querySelector("#dl-lvl4");
  editor.lvl1.addEventListener("change", onLevel1Change);
  editor.lvl2.addEventListener("change", onLevel2Change);
  editor.lvl3.addEventListener("change", onLevel3Change);
  // A datalist input filters its options by the current text, so a previous
  // selection would hide every other option. Clear on focus to show the full
  // list again, and restore the prior pick if nothing new is chosen.
  // 若用户真的输入或按退格/删除主动清空，则标记 dataset.edited="1"，不再强行填回旧值。
  [editor.lvl2, editor.lvl3, editor.lvl4].forEach((input) => {
    input.addEventListener("focus", () => {
      input.dataset.prev = input.value;
      input.dataset.edited = "";
      input.value = "";
    });
    input.addEventListener("input", () => {
      input.dataset.edited = "1";
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Backspace" || event.key === "Delete") {
        input.dataset.edited = "1";
      }
    });
    input.addEventListener("blur", () => {
      if (!input.value && !input.dataset.edited) {
        input.value = input.dataset.prev || "";
      }
      delete input.dataset.prev;
      delete input.dataset.edited;
    });
  });
  loadAreas();

  // ⑧ 拍摄时间 Time + 「大概」checkbox in the label row.
  const timeRow = document.createElement("div");
  timeRow.className = "editor-row";
  timeRow.innerHTML = `
    <div class="editor-label-row">
      <span>拍摄时间</span>
      <label class="editor-mini-check" title="时间只是大概（详情页时间前加「约」）"><span>大概</span><input type="checkbox" class="editor-time-approx" /></label>
    </div>
    <input class="editor-time-input" />`;
  cardPlace.appendChild(timeRow);
  editor.fields.time = timeRow.querySelector(".editor-time-input");
  editor.timeApprox = timeRow.querySelector(".editor-time-approx");

  // ⑨ 投稿信息 Submission — standalone white card, only shown for 投稿的伞.
  const contribRow = document.createElement("div");
  contribRow.className = "editor-card editor-contrib-card";
  contribRow.hidden = true;
  contribRow.innerHTML = `
    <div class="editor-contrib-grid">
      <label class="editor-contrib-field"><span>投稿人</span><input class="editor-submitter" placeholder="署名（可留空）" /></label>
      <label class="editor-contrib-field"><span class="editor-contrib-label-row"><span>投稿日期</span><button type="button" class="editor-sync-date-btn" title="同步上方拍摄时间的日期（只取年月日）">同拍摄</button></span><input class="editor-submission-time" placeholder="如 2026/05/03" /></label>
    </div>`;
  body.appendChild(contribRow);
  editor.contribRow = contribRow;
  editor.submitter = contribRow.querySelector(".editor-submitter");
  editor.submissionTime = contribRow.querySelector(".editor-submission-time");
  contribRow.querySelector(".editor-sync-date-btn")?.addEventListener("click", (e) => {
    e.preventDefault();
    const rawTime = String(editor.fields?.time?.value || "").trim();
    const m = rawTime.match(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
    if (!m) {
      showEditorToast("拍摄时间里没有可提取的日期", true);
      return;
    }
    const formatted = `${m[1]}/${m[2].padStart(2, "0")}/${m[3].padStart(2, "0")}`;
    editor.submissionTime.value = formatted;
    editor.submissionTime.dispatchEvent(new Event("input", { bubbles: true }));
  });
  // Source toggle reveals/hides 投稿信息 and the 类型 row (contributed = no type).
  editor.sourceRadios.forEach((radio) => {
    radio.addEventListener("change", syncSourceVisibility);
  });

  // ⑩ Umbrella attributes (count + colour/kind + status), one collapsible block.
  const umbSection = document.createElement("div");
  umbSection.className = "editor-row editor-umbrella-section";
  umbSection.innerHTML = `
    <label class="editor-umbrella-toggle"><span class="editor-umbrella-title-wrap"><span>伞的属性</span><span class="editor-umbrella-help" aria-label="中英对照">?<span class="editor-umbrella-tooltip" role="tooltip"><b>颜色</b>：transparent 透明 / translucent 半透明 / colored 彩色 / patterned 花纹 / other 其他 / unknown 未知<br><b>种类</b>：long umbrella 长柄伞 / folding 折叠伞 / unknown 未知<br><b>状态</b>：fastened 收拢 / unfastened 张开 / broken 损坏 / worn 磨损 / deteriorated 老化 / unknown 未知 / other 其他</span></span></span><input type="checkbox" class="editor-umbrella-check" /></label>
    <div class="editor-umbrella-body"></div>`;
  body.appendChild(umbSection);
  editor.umbrellaCheck = umbSection.querySelector(".editor-umbrella-check");
  const umbBody = umbSection.querySelector(".editor-umbrella-body");
  editor.umbrellaBody = umbBody;
  editor.umbrellaCheck.addEventListener("change", () => {
    umbBody.hidden = !editor.umbrellaCheck.checked;
  });

  const countRow = document.createElement("label");
  countRow.className = "editor-row";
  countRow.innerHTML = `<span>数量</span>`;
  editor.count = document.createElement("select");
  editor.count.innerHTML = UMBRELLA_COUNT_OPTIONS.map(
    (value) => `<option value="${value}">${value}</option>`,
  ).join("");
  editor.countCustom = document.createElement("input");
  editor.countCustom.type = "number";
  editor.countCustom.className = "editor-count-custom";
  editor.countCustom.min = "3";
  editor.countCustom.max = "99";
  editor.countCustom.step = "1";
  editor.countCustom.placeholder = "输入数量";
  editor.countCustom.hidden = true;
  const onCountChanged = () => {
    const isMore = editor.count.value === "more";
    editor.countCustom.hidden = !isMore;
    if (isMore && (!editor.countCustom.value || Number(editor.countCustom.value) < 3)) {
      editor.countCustom.value = "3";
    }
    syncUnitsToCount();
    renderEditorUnits();
  };
  editor.count.addEventListener("change", onCountChanged);
  editor.countCustom.addEventListener("input", onCountChanged);
  const countControlWrap = document.createElement("div");
  countControlWrap.className = "editor-count-wrap";
  countControlWrap.append(editor.count, editor.countCustom);
  countRow.appendChild(countControlWrap);
  umbBody.appendChild(countRow);

  const unitsRow = document.createElement("div");
  unitsRow.className = "editor-row";
  unitsRow.innerHTML = `<span>每把伞属性</span><div class="editor-units"></div>`;
  editor.unitsWrap = unitsRow.querySelector(".editor-units");
  umbBody.appendChild(unitsRow);

  // 备注 Remarks — internal note, sits in the single-column drawer when 待改 is checked.
  const remarksRow = document.createElement("label");
  remarksRow.className = "editor-row";
  remarksRow.innerHTML = `<span>备注（仅内部）</span><textarea class="editor-remarks" rows="2" placeholder="内部备注，可留空"></textarea>`;
  remarksRow.hidden = true; // only shown when 待改 is checked (item 13)
  body.appendChild(remarksRow);
  editor.remarksRow = remarksRow;
  editor.remarks = remarksRow.querySelector(".editor-remarks");

  drawer.querySelector(".editor-close").addEventListener("click", () => closeEditor());
  drawer.querySelector(".editor-cancel").addEventListener("click", () => closeEditor());
  drawer.querySelector(".editor-save").addEventListener("click", saveEditor);
  const translateBtn = drawer.querySelector(".editor-translate-btn");
  translateBtn.addEventListener("click", () => {
    triggerEditorTranslate({
      button: translateBtn,
      editor,
      state,
      apiPost,
      showEditorToast,
      collectLevelsForSave,
      getEditorCountValue,
      renderEditorUnits,
      markDirty: () => {
        markEditorDirty();
        renderEditorPreview();
      },
    });
  });
  drawer.querySelector(".editor-delete-record").addEventListener("click", deleteCurrentRecord);
  drawer.querySelector(".editor-hide-record").addEventListener("click", hideCurrentRecord);
  coordRow.querySelector(".editor-coord-reset").addEventListener("click", () => {
    editor.draftCoords = null;
    if (state.editingId) {
      delete state.pendingCoords[state.editingId];
      renderMapMarkers(filteredUmbrellas());
    }
    updateCoordReadout(getRawById(state.editingId));
    markEditorDirty();
  });

  // Any input/change inside the drawer marks it dirty (item 13) and live-updates
  // the left preview (item 10).
  drawer.addEventListener("input", onEditorInput);
  drawer.addEventListener("change", onEditorInput);
}
