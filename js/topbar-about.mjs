// 前台顶栏折叠/汉堡气泡、日英语言切换、关于页弹窗、欢迎页文案与浅/深色主题控制
import { escapeHtml } from "./record-format.mjs";
import { I18N, SUBMIT_FORM_URL, UI_TEXT, splitTextParagraphs } from "./ui-constants.mjs";
import { attachBubbleShape } from "./popover-bubble.js";

const LANG_STORAGE_KEY = "fu-lang";
const COLOR_THEME_STORAGE_KEY = "fu-color-theme";

function normalizeLangCode(value) {
  return String(value || "").trim().toLowerCase().replace("_", "-");
}

function inferInitialLang() {
  const browserLangs = Array.isArray(navigator.languages) && navigator.languages.length
    ? navigator.languages
    : [navigator.language || navigator.userLanguage || ""];
  const normalized = browserLangs.map(normalizeLangCode).filter(Boolean);

  if (normalized.some((lang) => lang === "ja" || lang.startsWith("ja-"))) {
    return "ja";
  }
  if (normalized.some((lang) => lang === "en" || lang.startsWith("en-"))) {
    return "en";
  }
  if (normalized.some((lang) => /(^|-)jp$/.test(lang))) {
    return "ja";
  }

  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    if (timeZone === "Asia/Tokyo") {
      return "ja";
    }
  } catch {
    // If timezone detection is blocked, fall through to the public default.
  }
  return "en";
}

export function getStoredLang() {
  try {
    const stored = localStorage.getItem(LANG_STORAGE_KEY);
    if (stored === "ja" || stored === "en") {
      return stored;
    }
  } catch {
    // Storage can be unavailable in private/restricted browsers; detection still works.
  }
  return inferInitialLang();
}

export function renderCopyParagraph(text) {
  return escapeHtml(text).replace(/\n/g, "<br>");
}

export function createTopbarAboutController({
  state,
  els,
  isMobileViewport,
  getTexts,
  getMapLegendHint,
  getMapSearchState,
  positionMapSearchPopover,
  closeMapSearchPopover,
  syncSearchPopoverLanguage,
  renderMapSearchResults,
  syncMarkerFilter,
  positionMarkerFilter,
  closeExpandedImage,
  closeFocusMode,
  applyExpandedMarkerGroupAction,
  goToNextNearestUmbrella,
  syncMapTypeButton,
  render,
  renderArchive,
}) {
  let topbarCompactLevel = 0;
  let topbarLastHasNearest = false;
  let topbarLastLang = "";
  let topbarLastEditorRecordOpen = false;
  let topbarLastEditMode = false;
  let navPopoverCloseTimer = 0;
  let viewLeaveTimer = 0;
  let aboutModalOpen = false;
  let aboutModalReturnView = "map";

  function localize(value) {
    if (value == null) {
      return "";
    }
    if (typeof value === "string") {
      return value;
    }
    if (typeof value === "object") {
      return value[state.lang] || value.ja || value.en || "";
    }
    return String(value);
  }

  function renderWelcomeCopy() {
    const root = document.getElementById("welcome-intro");
    if (!root) {
      return;
    }
    const texts = getTexts();
    const welcome = texts.welcomeIntro;
    const hasWelcome = welcome && ((welcome.en && welcome.en.length) || (welcome.ja && welcome.ja.length));
    const enArr = hasWelcome ? welcome.en : texts.about?.section1?.bodyEn;
    const jaArr = hasWelcome ? welcome.ja : texts.about?.section1?.bodyJa;
    const renderGroup = (arr, lang) => {
      const paras = splitTextParagraphs(arr);
      if (!paras.length) {
        return "";
      }
      const cls = lang === "ja" ? "welcome-para is-justify" : "welcome-para";
      return `<div class="welcome-intro-group" lang="${lang}">${paras
        .map((p) => `<p class="${cls}">${renderCopyParagraph(p)}</p>`)
        .join("")}</div>`;
    };
    root.innerHTML = renderGroup(enArr, "en") + renderGroup(jaArr, "ja");
  }

  function renderAbout() {
    const root = document.getElementById("about-copy");
    if (!root) {
      return;
    }
    const about = getTexts().about || {};
    const lang = state.lang;
    const justify = lang === "ja" ? " is-justify" : "";
    const sections = [about.section1, about.section2].filter(Boolean);
    root.innerHTML = sections
      .map((sec) => {
        const title = (lang === "ja" ? sec.titleJa : sec.titleEn) || sec.titleJa || "";
        const bodyArr = lang === "ja" ? sec.bodyJa : sec.bodyEn?.length ? sec.bodyEn : sec.bodyJa;
        const bodyHtml = splitTextParagraphs(bodyArr)
          .map((p) => `<p class="about-para${justify}">${renderCopyParagraph(p)}</p>`)
          .join("");
        return `<section class="about-section">
            ${title ? `<h3 class="about-section-title">${escapeHtml(title)}</h3>` : ""}
            ${bodyHtml}
          </section>`;
      })
      .join("");
    renderWelcomeCopy();
  }

  function resolveSystemColorTheme() {
    return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light";
  }

  function syncColorThemeTooltip() {
    const btn = document.querySelector("#color-mode-toggle");
    if (!btn) return;
    const resolved = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    const lang = state.lang === "en" ? "en" : "ja";
    const tip = (resolved === "dark" ? UI_TEXT.themeToLight : UI_TEXT.themeToDark)[lang];
    btn.title = tip;
    btn.setAttribute("aria-label", tip);
  }

  function applyColorTheme(theme) {
    const resolved = theme === "dark" || theme === "light" ? theme : resolveSystemColorTheme();
    document.documentElement.dataset.theme = resolved;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", resolved === "dark" ? "#141515" : "#e6e7dd");
    }
    const btn = document.querySelector("#color-mode-toggle");
    if (btn) {
      btn.setAttribute("aria-pressed", String(resolved === "dark"));
    }
    syncColorThemeTooltip();
  }

  function initColorTheme() {
    let saved = "";
    try {
      saved = localStorage.getItem(COLOR_THEME_STORAGE_KEY) || "";
    } catch {
      saved = "";
    }
    applyColorTheme(saved);

    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    mq?.addEventListener?.("change", () => {
      let currentSaved = "";
      try {
        currentSaved = localStorage.getItem(COLOR_THEME_STORAGE_KEY) || "";
      } catch {
        currentSaved = "";
      }
      if (!currentSaved) {
        applyColorTheme("");
      }
    });

    document.querySelector("#color-mode-toggle")?.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(COLOR_THEME_STORAGE_KEY, next);
      } catch {
        /* ignore storage errors */
      }
      applyColorTheme(next);
    });
  }

  function applyLanguage() {
    document.documentElement.lang = state.lang;
    renderAbout();
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const entry = I18N[el.dataset.i18n];
      if (entry) {
        el.textContent = entry[state.lang] || entry.ja;
      }
    });
    const lang = state.lang === "en" ? "en" : "ja";
    const submitTab = document.querySelector(".tab-submit");
    if (submitTab) {
      submitTab.title = UI_TEXT.submitTooltip[lang];
    }
    const setTip = (el, textObj) => {
      if (!el || !textObj) return;
      const text = textObj[lang] || textObj.ja;
      el.setAttribute("title", text);
      el.setAttribute("aria-label", text);
    };
    setTip(els.locateMe, UI_TEXT.locateMeTooltip);
    setTip(els.resetMap, UI_TEXT.resetMapTooltip);
    setTip(els.focusSheetHandle, UI_TEXT.sheetHandleTooltip);
    setTip(els.focusSheetClose, UI_TEXT.closeDetailTooltip);
    setTip(els.focusZoomHint, UI_TEXT.enlargeImageTooltip);
    syncColorThemeTooltip();
    syncSearchPopoverLanguage();
    if (getMapSearchState()?.open) {
      renderMapSearchResults();
    }
    syncMapTypeButton();
    getMapLegendHint()?.render();
    render();
  }

  function syncLanguageMenu() {
    document.querySelectorAll("#language-toggle .lang-opt, #about-lang-toggle .lang-opt").forEach((opt) => {
      const isActive = opt.dataset.lang === state.lang;
      opt.classList.toggle("is-active", isActive);
      opt.setAttribute("aria-current", isActive ? "true" : "false");
    });
  }

  function isDesktopAboutModal() {
    return !isMobileViewport();
  }

  function syncNavPopoverMount(open) {
    const nav = document.querySelector("#view-tabs");
    if (!nav || !els.topbar) return;
    open = open && (document.body.classList.contains("view-map") || document.body.classList.contains("view-archive") || document.body.classList.contains("view-about"))
      && els.topbar.classList.contains("is-nav-collapsed");
    els.topbar.classList.toggle("is-nav-open", open);
    els.navToggle?.setAttribute("aria-expanded", String(open));
    if (navPopoverCloseTimer) {
      clearTimeout(navPopoverCloseTimer);
      navPopoverCloseTimer = 0;
    }
    if (open) {
      nav.classList.remove("is-nav-popover-closing");
      if (nav.parentElement !== document.body) {
        document.body.appendChild(nav);
      }
      const rect = els.topbar.getBoundingClientRect();
      const navRight = Math.max(8, Math.round(window.innerWidth - rect.right));
      nav.style.top = `${Math.round(rect.bottom + 4)}px`;
      nav.style.right = `${navRight}px`;
      nav.classList.add("is-nav-popover-open");
      const updateBubble = attachBubbleShape(nav);
      const toggle = els.navToggle.getBoundingClientRect();
      const navLeft = window.innerWidth - navRight - nav.offsetWidth;
      nav.style.setProperty("--caret-left", `${toggle.left + toggle.width / 2 - navLeft}px`);
      updateBubble();
    } else if (nav.classList.contains("is-nav-popover-open") && nav.parentElement === document.body) {
      nav.classList.add("is-nav-popover-closing");
      navPopoverCloseTimer = setTimeout(() => {
        navPopoverCloseTimer = 0;
        nav.classList.remove("is-nav-popover-open", "is-nav-popover-closing", "fu-bubble-shaped");
        nav.style.top = "";
        nav.style.right = "";
        if (nav.parentElement !== els.topbar) {
          els.topbar.appendChild(nav);
        }
      }, 140);
    } else {
      nav.classList.remove("is-nav-popover-open", "is-nav-popover-closing", "fu-bubble-shaped");
      nav.style.top = "";
      nav.style.right = "";
      if (nav.parentElement !== els.topbar) {
        els.topbar.appendChild(nav);
      }
    }
  }

  function closeNavMenu() {
    syncNavPopoverMount(false);
  }

  function closeMarkerFilterMenu() {
    if (!state.markerFilterOpen) return;
    state.markerFilterOpen = false;
    syncMarkerFilter();
  }

  function closeMobileMapMenus() {
    closeNavMenu();
    closeMarkerFilterMenu();
  }

  function syncTopbarCollapse() {
    if (!els.topbar) return;
    const avail = Math.max(0, els.topbar.clientWidth - 32);
    const inMap = document.body.classList.contains("view-map");
    const inArchive = document.body.classList.contains("view-archive");
    const inAbout = document.body.classList.contains("view-about");
    const inFocus = document.body.classList.contains("is-focus-mode");
    const navLabel = document.querySelector("#nav-toggle-label");
    if (navLabel) {
      navLabel.textContent = state.lang === "ja" ? "メニュー" : "Menu";
    }

    if (inAbout && !isDesktopAboutModal()) {
      topbarCompactLevel = 1;
      els.topbar.classList.add("is-nav-collapsed");
      els.topbar.classList.remove("is-compact-menu", "is-compact-search", "is-compact-layer", "is-compact-filter", "is-compact-type", "is-back-compact");
      els.topbar.dataset.langMode = "full";
      return;
    }

    if ((inMap && !inFocus) || inArchive) {
      const isEn = state.lang === "en";
      const editorRecordOpen = document.body.classList.contains("editor-record-open");
      const editMode = document.body.classList.contains("edit-mode");
      const hasTopbarFilter = inMap && editMode;
      const nearestBtn = document.querySelector("#nearest-marker");
      const hasNearest = inMap && !editorRecordOpen && Boolean(nearestBtn && !nearestBtn.hidden);
      const baseLeft = inArchive
        ? (isEn ? 262 : 246) + (editorRecordOpen ? 235 : 0)
        : editorRecordOpen
          ? 240
          : hasTopbarFilter
            ? (isEn ? 328 : 310)
            : (isEn ? 256 : 226);
      const extraNearest = hasNearest ? (isEn ? 102 : 98) : 0;
      const t1 = baseLeft + extraNearest + 465;
      const t2 = baseLeft + extraNearest + 100;
      const t3 = baseLeft + extraNearest + 52;
      const t4 = t3 - 42;
      const t5 = t4 - 36;
      const t6 = t5 - 36;
      const thresholds = inArchive
        ? [t1, t2, t3, t4, t5, t6]
        : hasTopbarFilter
          ? [t1, t2, t3, t4, t5]
          : [t1, t2, t3, t4];
      const maxLevel = thresholds.length;
      const thresholdChanged =
        hasNearest !== topbarLastHasNearest ||
        state.lang !== topbarLastLang ||
        editorRecordOpen !== topbarLastEditorRecordOpen ||
        editMode !== topbarLastEditMode;
      topbarLastHasNearest = hasNearest;
      topbarLastLang = state.lang;
      topbarLastEditorRecordOpen = editorRecordOpen;
      topbarLastEditMode = editMode;
      const hyst = thresholdChanged ? 0 : 10;

      let level = Math.min(topbarCompactLevel, maxLevel);
      while (level < maxLevel && avail < thresholds[level]) level += 1;
      while (level > 0 && avail > thresholds[level - 1] + hyst) level -= 1;
      topbarCompactLevel = level;

      const shouldCollapse = level >= 1;
      els.topbar.classList.toggle("is-nav-collapsed", shouldCollapse);
      els.topbar.classList.toggle("is-compact-menu", level >= 2);
      els.topbar.classList.toggle("is-compact-search", level >= 3);
      els.topbar.classList.toggle("is-compact-layer", level >= 4);
      els.topbar.classList.toggle("is-compact-filter", (inArchive || hasTopbarFilter) && level >= 5);
      els.topbar.classList.toggle("is-compact-type", inArchive && level >= 6);
      els.topbar.classList.remove("is-back-compact");
      const langMode = shouldCollapse
        ? "full"
        : avail >= t1 + 64
          ? "full"
          : avail >= t1 + 28
            ? "single"
            : "icon";
      els.topbar.dataset.langMode = langMode;
      if (!shouldCollapse) {
        closeNavMenu();
      }
      return;
    }

    topbarCompactLevel = 0;
    closeNavMenu();
    els.topbar.classList.remove("is-nav-collapsed", "is-compact-menu", "is-compact-search", "is-compact-layer", "is-compact-filter", "is-compact-type");
    els.topbar.classList.remove("is-back-compact");
    if (inMap && inFocus && isMobileViewport()) {
      const titleEl = document.querySelector("#topbar-detail-title");
      const titleTextEl = titleEl?.querySelector(".topbar-detail-title-text");
      const overflowed = Boolean(
        (titleEl && titleEl.scrollWidth > titleEl.clientWidth + 1) ||
        (titleTextEl && titleTextEl.scrollWidth > titleTextEl.clientWidth + 1),
      );
      if (overflowed) {
        els.topbar.classList.add("is-back-compact");
      }
    }
    els.topbar.dataset.langMode = avail >= 470 ? "full" : avail >= 390 ? "single" : "icon";
  }

  function closeAllOverlaysForAbout() {
    closeMobileMapMenus();
    closeMapSearchPopover();
    if (state.imageExpanded) {
      closeExpandedImage(false);
    }
    if (els.mapView?.classList.contains("is-focus-mode")) {
      closeFocusMode({ resetZoom: false, reason: "view-change" });
    }
    applyExpandedMarkerGroupAction({ type: "view-change" });
  }

  function openAboutModal() {
    const aboutView = document.getElementById("about-view");
    if (!aboutView) return;
    const currentActive = Array.from(els.views).find((s) => s.classList.contains("is-active") && s.id !== "about-view");
    aboutModalReturnView = currentActive?.id === "archive-view" ? "archive" : "map";

    closeAllOverlaysForAbout();
    if (viewLeaveTimer) {
      clearTimeout(viewLeaveTimer);
      viewLeaveTimer = 0;
    }
    aboutView.classList.remove("is-leaving");
    aboutView.setAttribute("role", "dialog");
    aboutView.setAttribute("aria-modal", "true");
    aboutView.classList.add("is-active");
    document.body.classList.add("is-about-modal-open");
    aboutModalOpen = true;

    const panel = document.getElementById("about-modal-panel");
    if (panel) panel.scrollTop = 0;

    els.tabs.forEach((item) => item.classList.toggle("is-active", item.dataset.view === "about"));
    getMapLegendHint()?.onContextChange();
  }

  function clearAboutModalState({ deactivateView = true } = {}) {
    const aboutView = document.getElementById("about-view");
    aboutModalOpen = false;
    document.body.classList.remove("is-about-modal-open");
    if (aboutView) {
      if (deactivateView) {
        aboutView.classList.remove("is-active", "is-leaving");
      }
      aboutView.removeAttribute("role");
      aboutView.removeAttribute("aria-modal");
    }
  }

  function closeAboutModal({ restoreTab = true } = {}) {
    if (!aboutModalOpen) return;
    clearAboutModalState({ deactivateView: true });
    if (restoreTab) {
      els.tabs.forEach((item) => item.classList.toggle("is-active", item.dataset.view === aboutModalReturnView));
    }
    getMapLegendHint()?.onContextChange();
  }

  function bindNavigationEvents() {
    document.querySelector("#topbar-back-to-map")?.addEventListener("click", () => {
      closeFocusMode({ resetZoom: true });
    });

    document.querySelector("#topbar-detail-random")?.addEventListener("click", () => {
      els.randomMarker?.click();
    });

    document.querySelector("#topbar-detail-nearest")?.addEventListener("click", () => {
      goToNextNearestUmbrella();
    });

    const infoToggle = document.querySelector("#focus-info-toggle");
    const infoBlock = document.querySelector("#focus-info-block");
    const infoHint = infoToggle?.querySelector(".focus-info-hint");
    infoToggle?.addEventListener("click", (event) => {
      event.stopPropagation();
      const open = !infoBlock?.classList.contains("is-open");
      if (open && infoHint) infoHint.hidden = true;
      infoBlock?.classList.toggle("is-open", open);
      infoToggle.setAttribute("aria-expanded", String(open));
    });

    els.navToggle?.addEventListener("click", (event) => {
      event.stopPropagation();
      const open = !els.topbar.classList.contains("is-nav-open");
      if (open) {
        closeMarkerFilterMenu();
        closeMapSearchPopover();
      }
      syncNavPopoverMount(open);
    });

    document.getElementById("about-view")?.addEventListener("click", (event) => {
      if (aboutModalOpen && event.target === event.currentTarget) {
        closeAboutModal();
      }
    });

    window.addEventListener("resize", () => {
      syncTopbarCollapse();
      if (els.topbar?.classList.contains("is-nav-open")) {
        syncNavPopoverMount(true);
      }
      if (state.markerFilterOpen) positionMarkerFilter();
      if (getMapSearchState()?.open) positionMapSearchPopover();
      if (aboutModalOpen && !isDesktopAboutModal()) {
        clearAboutModalState({ deactivateView: false });
        els.views.forEach((section) => section.classList.toggle("is-active", section.id === "about-view"));
        document.body.classList.remove("view-map", "view-archive");
        document.body.classList.add("view-about");
        syncTopbarCollapse();
      } else if (!aboutModalOpen && isDesktopAboutModal() && document.body.classList.contains("view-about")) {
        const returnView = aboutModalReturnView === "archive" ? "archive" : "map";
        els.views.forEach((section) => section.classList.toggle("is-active", section.id === `${returnView}-view`));
        document.body.classList.remove("view-about");
        document.body.classList.toggle("view-map", returnView === "map");
        document.body.classList.toggle("view-archive", returnView === "archive");
        openAboutModal();
      }
    });
    requestAnimationFrame(syncTopbarCollapse);
    if (els.topbar && typeof ResizeObserver !== "undefined") {
      new ResizeObserver(() => syncTopbarCollapse()).observe(els.topbar);
    }
    const nearestBtn = document.querySelector("#nearest-marker");
    if (nearestBtn && typeof MutationObserver !== "undefined") {
      new MutationObserver(() => syncTopbarCollapse()).observe(nearestBtn, { attributes: true, attributeFilter: ["hidden"] });
    }

    document.addEventListener("click", (event) => {
      const navEl = document.querySelector("#view-tabs");
      if (els.topbar?.classList.contains("is-nav-open") && !els.topbar.contains(event.target) && !navEl?.contains(event.target)) {
        closeNavMenu();
      }
      if (
        state.markerFilterOpen &&
        !els.mapFilter?.contains(event.target) &&
        !els.mapLegendFilterToggle?.contains(event.target) &&
        !els.mapFilterPanel?.contains(event.target)
      ) {
        closeMarkerFilterMenu();
      }
    });

    els.tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        closeMobileMapMenus();
        closeMapSearchPopover();
        const view = tab.dataset.view;
        if (!view) return;

        if (view === "submit") {
          window.open(SUBMIT_FORM_URL, "_blank", "noopener");
          return;
        }

        if (view === "about" && isDesktopAboutModal()) {
          if (aboutModalOpen) {
            closeAboutModal();
          } else {
            openAboutModal();
          }
          return;
        }

        if (aboutModalOpen) {
          closeAboutModal({ restoreTab: false });
        }

        if (els.mapView?.classList.contains("is-focus-mode")) {
          closeFocusMode({ resetZoom: false, reason: "view-change" });
        }

        const targetViewEl = document.getElementById(`${view}-view`);
        const prevView = Array.from(els.views).find((s) => s.classList.contains("is-active"));
        const switchingActualView = Boolean(prevView && prevView !== targetViewEl);
        applyExpandedMarkerGroupAction({ type: "view-change" });
        if (viewLeaveTimer) {
          clearTimeout(viewLeaveTimer);
          viewLeaveTimer = 0;
        }
        els.views.forEach((section) => section.classList.remove("is-leaving"));
        els.tabs.forEach((item) => item.classList.toggle("is-active", item === tab));
        els.views.forEach((section) => section.classList.toggle("is-active", section.id === `${view}-view`));
        if (switchingActualView && (prevView.id === "archive-view" || prevView.id === "about-view")) {
          prevView.classList.add("is-leaving");
          viewLeaveTimer = setTimeout(() => {
            prevView.classList.remove("is-leaving");
            viewLeaveTimer = 0;
          }, 200);
        }
        document.body.classList.toggle("view-map", view === "map");
        document.body.classList.toggle("view-archive", view === "archive");
        document.body.classList.toggle("view-about", view === "about");
        if (view === "archive" && state.archiveDirty) {
          state.archiveDirty = false;
          renderArchive?.();
        }
        syncTopbarCollapse();
        getMapLegendHint()?.onContextChange();
        if (switchingActualView) window.scrollTo({ top: 0, behavior: "instant" });

        if (view === "map" && state.googleReady) {
          setTimeout(() => google.maps.event.trigger(state.map, "resize"), 80);
        }
      });
    });

    document.querySelector("#about-lang-toggle")?.addEventListener("click", () => {
      els.languageToggle?.click();
    });

    els.languageToggle?.addEventListener("click", () => {
      state.lang = state.lang === "ja" ? "en" : "ja";
      try {
        localStorage.setItem(LANG_STORAGE_KEY, state.lang);
      } catch {
        /* ignore storage errors */
      }
      applyLanguage();
      syncLanguageMenu();
      syncTopbarCollapse();
    });

    initColorTheme();
  }

  return {
    localize,
    renderAbout,
    renderWelcomeCopy,
    applyLanguage,
    syncLanguageMenu,
    syncTopbarCollapse,
    syncNavPopoverMount,
    closeNavMenu,
    closeMarkerFilterMenu,
    closeMobileMapMenus,
    isAboutModalOpen: () => Boolean(aboutModalOpen),
    closeAboutModal,
    bindNavigationEvents,
  };
}
