import { escapeHtml } from "./record-format.mjs";

// Parse a loose date string (ISO, "2026.04.23 22:36", "2024.10",
// "2026.04.23, around 18:00", …) into its parts. Used for both display and sort.
export function parseLooseDateParts(value) {
  const m = String(value || "").match(/(\d{4})[.\-/](\d{1,2})(?:[.\-/](\d{1,2}))?(?:[^\d]+(\d{1,2}):(\d{2}))?/);
  if (!m) {
    return null;
  }
  const [, y, mo, da, hh, mm] = m;
  return { y: Number(y), mo: Number(mo), da: da ? Number(da) : 0, hh: hh != null ? Number(hh) : null, mm: mm != null ? Number(mm) : 0 };
}

// Return one stable YYYY-MM bucket for the stats cross-tab, including dates
// whose month/day are not zero-padded (e.g. "2026.5.29").
export function statsMonthKey(value) {
  const parts = parseLooseDateParts(value);
  return parts ? `${parts.y}-${String(parts.mo).padStart(2, "0")}` : "no-time";
}

// Display a loose date with "/" separators; drop a meaningless 00:00 and any
// "around"/text noise (用户要求：投稿伞时间统一格式). Falls back to the raw text.
export function formatLooseDate(value) {
  const parts = parseLooseDateParts(value);
  if (!parts) {
    return String(value || "").trim();
  }
  const p = (n) => String(n).padStart(2, "0");
  let out = `${parts.y}/${p(parts.mo)}`;
  if (parts.da) {
    out += `/${p(parts.da)}`;
  }
  if (parts.hh != null && !(parts.hh === 0 && parts.mm === 0)) {
    out += ` ${p(parts.hh)}:${p(parts.mm)}`;
  }
  return out;
}

// Year/month/day only — drop any hour:minute (item 8, 投稿时间). Falls back to
// the raw trimmed text if it can't be parsed.
export function formatDateOnly(value) {
  const parts = parseLooseDateParts(value);
  if (!parts) {
    return String(value || "").trim();
  }
  const p = (n) => String(n).padStart(2, "0");
  return parts.da ? `${parts.y}/${p(parts.mo)}/${p(parts.da)}` : `${parts.y}/${p(parts.mo)}`;
}

// A sortable numeric key from a loose date string (earlier = smaller).
export function looseDateKey(value) {
  const parts = parseLooseDateParts(value);
  if (!parts) {
    return 0;
  }
  return parts.y * 1e8 + parts.mo * 1e6 + parts.da * 1e4 + (parts.hh || 0) * 100 + parts.mm;
}

// Build "Name" / "Name（k）" labels for contributed records — same submitter with
// multiple submissions gets a numbered suffix (item 3). Numbered by submission
// time then id for stability.
export function contributedSubmitterLabels(items) {
  const byName = {};
  items.forEach((it) => {
    // 投稿者留空默认「Anonymous」，与详情页 by: 一致（用户要求）。
    const n = (it.submitter || "").trim() || "Anonymous";
    (byName[n] = byName[n] || []).push(it);
  });
  const labels = new Map();
  Object.entries(byName).forEach(([name, list]) => {
    // 编号顺序：投稿时间 → 同一天再按拍摄时间细分 → 最后才用 id 兜底。
    list.sort(
      (a, b) =>
        looseDateKey(a.submissionTime) - looseDateKey(b.submissionTime) ||
        looseDateKey(a.time || a.photoTime) - looseDateKey(b.time || b.photoTime) ||
        String(a.id).localeCompare(b.id),
    );
    list.forEach((it, i) => labels.set(it.id, list.length > 1 ? `${name}(${i + 1})` : name));
  });
  return labels;
}

export function createContributedArchiveRenderer({ state, els, getArchiveUmbrellas = () => state.umbrellas }) {
  // Contributed stats overview: contributor / submitted / taken / place. English
  // labels regardless of site language (item 3/9). Default order = contributor
  // alphabetical; submitted/taken/place toggle direction; contributor resets.
  function renderContributedOverview(items) {
    const labels = contributedSubmitterLabels(items);
    const key = state.contribOverviewSortKey || "submitter";
    const dir = state.contribOverviewSortDir === "desc" ? -1 : 1;
    const keyFns = {
      submitter: (it) => labels.get(it.id) || "",
      submitted: (it) => looseDateKey(it.submissionTime),
      taken: (it) => looseDateKey(it.time || it.photoTime),
      place: (it) => (it.location || "").toLowerCase(),
    };
    const kf = keyFns[key] || keyFns.submitter;
    // 名字里带 (n) 的按数字感知排序，让 yueliang(2) 排在 yueliang(10) 前面（不是字符串序 1,10,2）。
    // 同名之间用投稿时间兜底，等同「按投稿时间」。
    const natural = (x, y) => String(x).localeCompare(String(y), undefined, { numeric: true });
    const sorted = items.toSorted((a, b) => {
      const ka = kf(a);
      const kb = kf(b);
      let d = 0;
      if (typeof ka === "number") {
        d = ka - kb;
      } else {
        d = natural(ka, kb);
      }
      if (!d) d = looseDateKey(a.submissionTime) - looseDateKey(b.submissionTime);
      return (d || natural(labels.get(a.id), labels.get(b.id))) * dir;
    });
    // Same arrow glyphs as the Fieldwork overview (item 9).
    const arrow = (k) => (key === k ? (dir === 1 ? " ↑" : " ↓") : "");
    const head = (k, label) => `<th class="overview-sort" data-contrib-overview-sort="${k}">${label}${arrow(k)}</th>`;
    const rows = sorted
      .map(
        (it) =>
          `<tr>` +
          `<td class="overview-id" data-overview-id="${escapeHtml(it.id)}">${escapeHtml(labels.get(it.id) || "")}</td>` +
          `<td>${escapeHtml(formatDateOnly(it.submissionTime))}</td>` +
          `<td>${escapeHtml(formatLooseDate(it.time || it.photoTime))}</td>` +
          `<td>${escapeHtml(it.location || "")}</td>` +
          `</tr>`,
      )
      .join("");
    return `
    <section class="stats-block">
      <h3 class="stats-heading">${state.lang === "ja" ? "総覧" : "overview"} (${sorted.length})</h3>
      <div class="stats-table-wrap">
        <table class="stats-table stats-overview">
          <thead><tr>
            ${head("submitter", "contributor")}
            ${head("submitted", "submitted")}
            ${head("taken", "taken")}
            ${head("place", "place")}
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </section>`;
  }

  // Contributed Archive stats overview table (driven by Stats(Contributed) tab).
  function renderContributedArchive() {
    if (!els.contributedContent) {
      return;
    }
    els.contributedContent.classList.remove("is-mobile-place");
    const items = getArchiveUmbrellas().filter((item) => item.submissionType === "contributed");
    els.contributedContent.innerHTML = renderContributedOverview(items);
  }

  return {
    renderContributedArchive,
    renderContributedOverview,
  };
}
