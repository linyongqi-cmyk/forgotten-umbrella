// ---- 左上角毛玻璃气泡搜索框（替代原展开列表） -----------------------------------
import { UI_TEXT } from "./ui-constants.mjs";

export function createMapSearchPopover({
  state,
  els,
  MARKER_COLORS,
  getMarkerSettings,
  syncMarkerFilter,
  attachBubbleShape,
  escapeHtml,
  selectUmbrella,
  markerCategory,
  closeNavMenu,
  closeMarkerFilterMenu,
}) {
  const mapSearchState = { popover: null, input: null, list: null, clearBtn: null, open: false };

  function searchDotColor(cat) {
    const cfg = getMarkerSettings?.()?.categories?.[cat];
    return (
      cfg?.regionColors?.region1 ||
      cfg?.lineColors?.line2 ||
      cfg?.lineColors?.line1 ||
      MARKER_COLORS[cat] ||
      "#d95d42"
    );
  }

  function extractNarrativeTexts(u) {
    const out = [];
    const blocks = Array.isArray(u?.blocks) ? u.blocks : [];
    const preferEn = state.lang === "en";
    for (const b of blocks) {
      if (b?.type !== "text" && b?.type !== "dialogue") continue;
      if (b.text && typeof b.text === "object") {
        const ordered = preferEn ? [b.text.en, b.text.ja] : [b.text.ja, b.text.en];
        for (const t of ordered) {
          const clean = String(t || "").trim();
          if (clean) out.push(clean);
        }
      } else {
        const clean = String(b?.text || "").trim();
        if (clean) out.push(clean);
      }
    }
    const legacy = String(u?.story || "").trim();
    if (legacy && !out.includes(legacy)) out.push(legacy);
    return out;
  }

  function highlightSearchSnippet(text, query, maxBefore = 18) {
    const raw = String(text || "");
    if (!raw || !query) return escapeHtml(raw);
    const lower = raw.toLowerCase();
    const idx = lower.indexOf(query);
    if (idx === -1) return escapeHtml(raw);
    let slice = raw;
    let offset = idx;
    if (idx > maxBefore) {
      const start = Math.max(0, idx - maxBefore);
      slice = `…${raw.slice(start)}`;
      offset = idx - start + 1;
    }
    const before = slice.slice(0, offset);
    const hit = slice.slice(offset, offset + query.length);
    const after = slice.slice(offset + query.length);
    return `${escapeHtml(before)}<mark class="map-search-hit">${escapeHtml(hit)}</mark>${escapeHtml(after)}`;
  }

  function ensureMapSearchPopover() {
    if (mapSearchState.popover) return;
    const pop = document.createElement("div");
    pop.id = "map-search-popover";
    pop.className = "map-search-popover";
    pop.hidden = true;
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", state.lang === "ja" ? "傘の記録を検索" : "Search umbrella records");
    const clearLabel = UI_TEXT.searchClearTooltip[state.lang] || UI_TEXT.searchClearTooltip.ja;
    pop.innerHTML = `
      <div class="map-search-input-wrap">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        <input type="search" class="map-search-input" name="umbrella-search" autocomplete="off" spellcheck="false" />
        <button type="button" class="map-search-clear" aria-label="${escapeHtml(clearLabel)}" title="${escapeHtml(clearLabel)}" hidden><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
      </div>
      <div class="map-search-results"></div>`;
    document.body.appendChild(pop);
    attachBubbleShape(pop);
    mapSearchState.popover = pop;
    mapSearchState.input = pop.querySelector(".map-search-input");
    mapSearchState.list = pop.querySelector(".map-search-results");
    mapSearchState.clearBtn = pop.querySelector(".map-search-clear");

    mapSearchState.input.addEventListener("input", () => {
      mapSearchState.clearBtn.hidden = !mapSearchState.input.value;
      renderMapSearchResults();
    });
    mapSearchState.clearBtn.addEventListener("click", () => {
      mapSearchState.input.value = "";
      mapSearchState.clearBtn.hidden = true;
      renderMapSearchResults();
      mapSearchState.input.focus();
    });
    mapSearchState.list.addEventListener("click", (event) => {
      const row = event.target.closest?.("[data-search-id]");
      if (!row) return;
      const id = row.dataset.searchId;
      closeMapSearchPopover();
      const item = state.umbrellas.find((u) => u.id === id);
      if (item) {
        const cat = markerCategory(item);
        if (state.markerFilter[cat] === false) {
          state.markerFilter[cat] = true;
          syncMarkerFilter?.();
        }
      }
      selectUmbrella(id, { focus: true });
    });
    document.addEventListener("click", (event) => {
      if (!mapSearchState.open) return;
      if (pop.contains(event.target) || els.toggleList?.contains(event.target)) return;
      closeMapSearchPopover();
    });
  }

  function positionMapSearchPopover() {
    if (!mapSearchState.popover || !els.toggleList) return;
    const rect = els.toggleList.getBoundingClientRect();
    const topbarRect = document.querySelector(".topbar")?.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const width = mapSearchState.popover.offsetWidth || mapSearchState.popover.getBoundingClientRect().width;
    const left = Math.round(Math.max(12, Math.min(window.innerWidth - width - 12, topbarRect?.left ?? rect.left)));
    const top = Math.round((topbarRect ? topbarRect.bottom : rect.bottom) + 4);
    mapSearchState.popover.style.left = `${left}px`;
    mapSearchState.popover.style.top = `${top}px`;
    mapSearchState.popover.style.setProperty("--caret-left", `${centerX - left}px`);
    attachBubbleShape(mapSearchState.popover);
  }

  function syncSearchPopoverLanguage() {
    const isJa = state.lang === "ja";
    const clearLabel = UI_TEXT.searchClearTooltip[state.lang] || UI_TEXT.searchClearTooltip.ja;
    if (mapSearchState.popover) {
      mapSearchState.popover.setAttribute("aria-label", isJa ? "傘の記録を検索" : "Search umbrella records");
    }
    if (mapSearchState.clearBtn) {
      mapSearchState.clearBtn.setAttribute("aria-label", clearLabel);
      mapSearchState.clearBtn.setAttribute("title", clearLabel);
    }
    if (mapSearchState.input) {
      mapSearchState.input.setAttribute("aria-label", isJa ? "傘の記録を検索" : "Search umbrella records");
      mapSearchState.input.placeholder = isJa ? "ID・場所・種類・色などで検索…" : "Search ID, place, type, color…";
    }
  }

  function renderMapSearchResults() {
    if (!mapSearchState.list) return;
    const q = (mapSearchState.input?.value || "").trim().toLowerCase();
    const isJa = state.lang === "ja";
    syncSearchPopoverLanguage();
    if (!q) {
      mapSearchState.list.replaceChildren();
      mapSearchState.list.hidden = true;
      return;
    }
    mapSearchState.list.hidden = false;
    const visible = state.umbrellas.filter((u) => !u.hidden);
    const matches = visible.filter((u) => {
      const unitsText = (u.umbrellaUnits || [])
        .map((unit) => [unit.color, unit.colorDetail, unit.kind, ...(unit.status || []), unit.statusOther].join(" "))
        .join(" ");
      const narrativeTexts = extractNarrativeTexts(u);
      const hay = [
        u.id,
        u.displayId,
        u.title?.ja,
        u.title?.en,
        u.locationText,
        u.prefecture,
        u.adminArea,
        u.category,
        ...narrativeTexts,
        unitsText,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });

    if (!matches.length) {
      mapSearchState.list.innerHTML = `<div class="map-search-empty">${isJa ? "一致する記録がありません" : "No matching umbrellas"}</div>`;
      return;
    }

    const shown = matches.slice(0, 24);
    mapSearchState.list.innerHTML = shown
      .map((u) => {
        const cat = markerCategory(u);
        const color = searchDotColor(cat);
        const title = (isJa ? u.title?.ja : u.title?.en) || u.title?.ja || u.title?.en || "";
        const primary = title ? `${u.displayId || u.id} · ${title}` : u.displayId || u.id;
        const unitsText = (u.umbrellaUnits || [])
          .map((unit) => [unit.color, unit.colorDetail, unit.kind, ...(unit.status || []), unit.statusOther].filter(Boolean).join(" "))
          .filter(Boolean)
          .join(" / ");
        const narrativeTexts = extractNarrativeTexts(u);
        const matchedNarrative = narrativeTexts.find((t) => t.toLowerCase().includes(q));
        const dateStr = (u.submissionTime || u.time || "").slice(0, 10);
        const subDefault = [u.locationText, dateStr].filter(Boolean).join(" · ");
        let subHtml = "";
        if (u.locationText && u.locationText.toLowerCase().includes(q)) {
          subHtml = highlightSearchSnippet(u.locationText, q, 18);
        } else if (matchedNarrative) {
          subHtml = highlightSearchSnippet(matchedNarrative.replace(/\s+/g, " "), q, 16);
        } else if (unitsText && unitsText.toLowerCase().includes(q)) {
          subHtml = highlightSearchSnippet(unitsText, q, 16);
        } else if (u.category && u.category.toLowerCase().includes(q)) {
          subHtml = highlightSearchSnippet(u.category, q, 16);
        } else if (subDefault) {
          subHtml = escapeHtml(subDefault);
        }
        return `<button type="button" class="map-search-row" data-search-id="${escapeHtml(u.id)}">
          <span class="map-search-dot" style="background:${escapeHtml(color)}"></span>
          <span class="map-search-text">
            <span class="map-search-title">${escapeHtml(primary)}</span>
            ${subHtml ? `<span class="map-search-sub">${subHtml}</span>` : ""}
          </span>
        </button>`;
      })
      .join("");
  }

  function toggleMapSearchPopover() {
    ensureMapSearchPopover();
    if (mapSearchState.open) {
      closeMapSearchPopover();
      return;
    }
    closeNavMenu();
    closeMarkerFilterMenu();
    mapSearchState.open = true;
    mapSearchState.popover.hidden = false;
    els.toggleList?.setAttribute("aria-expanded", "true");
    els.toggleList?.classList.add("is-active");
    renderMapSearchResults();
    positionMapSearchPopover();
    requestAnimationFrame(() => mapSearchState.input?.focus());
  }

  function closeMapSearchPopover() {
    if (!mapSearchState.popover) return;
    mapSearchState.open = false;
    mapSearchState.popover.hidden = true;
    els.toggleList?.setAttribute("aria-expanded", "false");
    els.toggleList?.classList.remove("is-active");
  }

  return {
    mapSearchState,
    positionMapSearchPopover,
    toggleMapSearchPopover,
    closeMapSearchPopover,
    syncSearchPopoverLanguage,
    renderMapSearchResults,
  };
}
