import { COLOR_NEEDS_DETAIL } from "./ui-constants.mjs";

// ---- 統計 (statistics) page (#5) -------------------------------------------

// The dimensions you can put on either axis of the cross-tab. `object` merges the
// umbrella's colour and kind into one descriptor (#3). Labels are always English,
// regardless of the site language (#2).
const STATS_DIMS = ["type", "object", "state", "month", "place"];
const STATS_DIM_LABELS = {
  type: "type",
  object: "object",
  state: "state",
  month: "month",
  place: "place",
};
export const STATS_TYPE_ORDER = [
  "hookable(affordance)",
  "drop(behavior)",
  "disposal(behavior)",
  "placement(behavior)",
  "payment(behavior)",
  "restroom(place)",
  "corner(affordance)",
  "transit(place)",
  "unknown",
];

function objectKindWord(u) {
  return u.kind === "folding" ? "folding umbrella" : u.kind === "long umbrella" ? "long umbrella" : "unknown";
}

function statsObjectValue(u) {
  let color = u.color || "unknown";
  if (COLOR_NEEDS_DETAIL.has(u.color)) {
    color = String(u.colorDetail || "").trim() || u.color;
  }
  return `${color} ${objectKindWord(u)}`;
}

function statsObjectCategory(u) {
  return `${u.color || "unknown"} ${objectKindWord(u)}`;
}

function statsDimValues(unit, dim) {
  return dim === "state" ? unit.state : [unit[dim]];
}

// Short label for an axis value (a type drops its "(group)" suffix).
function statsValueLabel(dim, value) {
  return dim === "type" ? String(value).replace(/\(.*\)$/, "") : value;
}

function statsOrderValues(values, dim) {
  if (dim === "type") {
    const order = (v) => {
      const idx = STATS_TYPE_ORDER.indexOf(v);
      return idx === -1 ? STATS_TYPE_ORDER.length : idx;
    };
    return values.sort((a, b) => order(a) - order(b) || String(a).localeCompare(String(b)));
  }
  if (dim === "month") {
    return values.sort();
  }
  const trailing = (v) => {
    const low = String(v || "").toLowerCase();
    return low === "unknown" || low === "no-time" ? 1 : 0;
  };
  return values.sort((a, b) => trailing(a) - trailing(b) || String(a).localeCompare(String(b)));
}

// Canonical status flags of a unit ("other" kept as "other", never expanded to
// the statusOther free text like "in umbrella sleeve" — item 4.7). Empty -> unknown.
function normalizeStateValues(unit) {
  const list = unit && Array.isArray(unit.status) ? unit.status.filter(Boolean) : [];
  return list.length ? list.slice() : ["unknown"];
}

export function createStatsRenderer({
  state,
  els,
  escapeHtml,
  statsMonthKey,
  applyUnitInheritance,
  renderChevronIcon,
  formatDateTime,
  getTimeValue,
  displayUmbrellaId,
  getArchiveUmbrellas = () => state.umbrellas,
}) {
  // Items belonging to a stats scope: own (作者自己拍的) vs contributed (投稿).
  function statsScopeItems(scope) {
    return getArchiveUmbrellas().filter((item) =>
      scope === "contributed" ? item.submissionType === "contributed" : item.submissionType !== "contributed",
    );
  }

  function buildStatsUnits(items) {
    const units = [];
    (items || state.umbrellas).forEach((item) => {
      if (item.umbrellaCount === "unknown") {
        return;
      }
      const month = statsMonthKey(item.time);
      const place = item.prefecture || "unknown";
      const raw = Array.isArray(item.umbrellaUnits) ? item.umbrellaUnits : [];
      const first = raw[0] || {};
      const n = Number(item.umbrellaCount);
      const desc =
        Number.isInteger(n) && n >= 1 ? applyUnitInheritance(item.umbrellaCount, raw) : raw.length ? raw : [{}];
      desc.forEach((u, i) => {
        const rawUnit = raw[i] || {};
        const ownStatus = Array.isArray(rawUnit.status) ? rawUnit.status.filter(Boolean) : [];
        const inheritedBlank = i > 0 && !rawUnit.color && !rawUnit.kind && !ownStatus.length;
        const src = inheritedBlank ? first : rawUnit;
        const status = normalizeStateValues(src);
        units.push({
          type: item.type || "unknown",
          object: statsObjectCategory(u),
          state: status,
          month,
          place,
        });
      });
    });
    return units;
  }

  // The open overview filter dropdown is position:fixed (item 3), so place it right
  // under its header button. Re-run on scroll/resize so it tracks the button.
  function positionOverviewMenu() {
    const btn = els.archiveContent?.querySelector(".overview-filter-head.is-open .overview-filter-btn");
    const menu = els.archiveContent?.querySelector(".overview-filter-head.is-open .overview-filter-menu");
    if (!btn || !menu) {
      return;
    }
    const rect = btn.getBoundingClientRect();
    const viewportW = document.documentElement.clientWidth;
    const viewportH = document.documentElement.clientHeight;
    const margin = 8;
    const naturalH = menu.scrollHeight;
    const spaceBelow = viewportH - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    if (spaceBelow < Math.min(naturalH, 160) && spaceAbove > spaceBelow) {
      menu.style.top = "auto";
      menu.style.bottom = `${viewportH - rect.top + 2}px`;
      menu.style.maxHeight = `${Math.min(260, spaceAbove)}px`;
    } else {
      menu.style.bottom = "auto";
      menu.style.top = `${rect.bottom + 2}px`;
      menu.style.maxHeight = `${Math.min(260, spaceBelow)}px`;
    }
    const menuW = menu.offsetWidth || 160;
    menu.style.left = `${Math.max(8, Math.min(rect.left, viewportW - menuW - 8))}px`;
  }

  function renderStatsAxisSelect(axis, current) {
    const options = STATS_DIMS.map(
      (dim) => `<option value="${dim}"${dim === current ? " selected" : ""}>${STATS_DIM_LABELS[dim]}</option>`,
    ).join("");
    return `<span class="stats-axis-field"><select class="stats-axis" data-stats-axis="${axis}" aria-label="${axis} axis">${options}</select>${renderChevronIcon(true)}</span>`;
  }

  // The interactive cross-tab: pick a dimension for rows and one for columns; each
  // cell counts umbrellas, with totals along the bottom and right edge (#5).
  function renderStatsPivot(units) {
    const xDim = state.statsX;
    const yDim = state.statsY;
    const matrix = new Map();
    const xSet = new Set();
    const ySet = new Set();
    units.forEach((u) => {
      const xs = statsDimValues(u, xDim);
      const ys = statsDimValues(u, yDim);
      xs.forEach((x) => xSet.add(x));
      ys.forEach((y) => ySet.add(y));
      ys.forEach((y) => {
        if (!matrix.has(y)) {
          matrix.set(y, new Map());
        }
        const row = matrix.get(y);
        xs.forEach((x) => row.set(x, (row.get(x) || 0) + 1));
      });
    });
    const xVals = statsOrderValues([...xSet], xDim);
    const yVals = statsOrderValues([...ySet], yDim);

    const colTotals = xVals.map(() => 0);
    let grand = 0;
    const bodyRows = yVals.map((y) => {
      const row = matrix.get(y) || new Map();
      let rowTotal = 0;
      const cells = xVals.map((x, i) => {
        const n = row.get(x) || 0;
        rowTotal += n;
        colTotals[i] += n;
        return `<td>${n || ""}</td>`;
      });
      grand += rowTotal;
      return `<tr><th scope="row">${escapeHtml(statsValueLabel(yDim, y))}</th>${cells.join("")}<td class="stats-total">${rowTotal}</td></tr>`;
    });

    const headCells = xVals.map((x) => `<th scope="col">${escapeHtml(statsValueLabel(xDim, x))}</th>`).join("");
    const totalCells = colTotals.map((n) => `<td class="stats-total">${n}</td>`).join("");

    return `
      <section class="stats-block">
        <div class="stats-axis-controls">
          <label>rows ${renderStatsAxisSelect("y", yDim)}</label>
          <label>columns ${renderStatsAxisSelect("x", xDim)}</label>
        </div>
        <div class="stats-table-wrap">
          <table class="stats-table">
            <thead>
              <tr><th class="stats-corner">${STATS_DIM_LABELS[yDim]} \\ ${STATS_DIM_LABELS[xDim]}</th>${headCells}<th class="stats-total">TOTAL</th></tr>
            </thead>
            <tbody>
              ${bodyRows.join("")}
              <tr class="stats-total-row"><th scope="row">TOTAL</th>${totalCells}<td class="stats-total">${grand}</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function overviewRowsForItem(item) {
    const dateText = formatDateTime(item.time) || "";
    const base = {
      id: item.id,
      dateText,
      timeValue: getTimeValue(item),
      type: statsValueLabel("type", item.type || ""),
      area: item.location || "",
    };
    const single = (object, objectCategory, stateValues) => ({
      ...base,
      idLabel: displayUmbrellaId(item),
      object,
      objectCategory,
      stateValues,
      stateText: stateValues.join(", "),
    });
    if (item.umbrellaCount === "unknown") {
      return [single("unknown", "unknown", ["unknown"])];
    }
    const raw = Array.isArray(item.umbrellaUnits) ? item.umbrellaUnits : [];
    const n = Number(item.umbrellaCount);
    if (!(Number.isInteger(n) && n >= 1)) {
      return [single(statsObjectValue(raw[0] || {}), statsObjectCategory(raw[0] || {}), normalizeStateValues(raw[0]))];
    }
    const desc = applyUnitInheritance(item.umbrellaCount, raw);
    const first = raw[0] || {};
    return desc.map((u, i) => {
      const rawUnit = raw[i] || {};
      const ownStatus = Array.isArray(rawUnit.status) ? rawUnit.status.filter(Boolean) : [];
      const inheritedBlank = i > 0 && !rawUnit.color && !rawUnit.kind && !ownStatus.length;
      const src = inheritedBlank ? first : rawUnit;
      const stateValues = normalizeStateValues(src);
      return {
        ...base,
        idLabel: n >= 2 ? `${displayUmbrellaId(item)}(${i + 1})` : displayUmbrellaId(item),
        object: statsObjectValue(u),
        objectCategory: statsObjectCategory(u),
        stateValues,
        stateText: stateValues.join(", "),
      };
    });
  }

  function overviewSortArrow(key) {
    if (state.overviewSortKey !== key) {
      return "";
    }
    return state.overviewSortDir === "asc" ? " ↑" : " ↓";
  }

  function overviewFilterHead(field, label, values) {
    const current = state.overviewFilters[field];
    const btnLabel = current === "all" ? label : current;
    const open = state.overviewMenuOpen === field;
    const options = ["all", ...values];
    const menu = open
      ? `<div class="overview-filter-menu">${options
          .map(
            (v) =>
              `<button type="button" class="overview-filter-option${v === current ? " is-active" : ""}" data-overview-filter-set="${field}" data-value="${escapeHtml(v)}">${escapeHtml(v)}</button>`,
          )
          .join("")}</div>`
      : "";
    return `<th class="overview-filter-head${open ? " is-open" : ""}">
      <button type="button" class="overview-filter-btn" data-overview-filter-toggle="${field}">${escapeHtml(btnLabel)}<span class="overview-caret" aria-hidden="true">▾</span></button>
      ${menu}
    </th>`;
  }

  function renderStatsOverview(items) {
    const allRows = (items || state.umbrellas).flatMap(overviewRowsForItem);

    const filters = state.overviewFilters;
    const filtered = allRows.filter(
      (r) =>
        (filters.object === "all" || r.objectCategory === filters.object) &&
        (filters.state === "all" || r.stateValues.includes(filters.state)),
    );

    const dir = state.overviewSortDir === "asc" ? 1 : -1;
    const keyFns = {
      date: (a, b) => a.timeValue - b.timeValue,
      type: (a, b) => String(a.type).localeCompare(String(b.type)),
      area: (a, b) => String(a.area).localeCompare(String(b.area)),
      img: (a, b) => String(a.id).localeCompare(String(b.id)),
    };
    const cmp = keyFns[state.overviewSortKey] || keyFns.img;
    filtered.sort((a, b) => {
      const primary = cmp(a, b) || String(a.idLabel).localeCompare(String(b.idLabel));
      return primary * dir;
    });

    const objectValues = [...new Set(allRows.map((r) => r.objectCategory))].sort((a, b) => a.localeCompare(b));
    const stateValues = [...new Set(allRows.flatMap((r) => r.stateValues))].sort((a, b) => a.localeCompare(b));

    const rows = filtered
      .map((r) => {
        const idCell = `<td class="overview-id" data-overview-id="${escapeHtml(r.id)}">${escapeHtml(r.idLabel)}</td>`;
        const rest = [r.dateText, r.type, r.area, r.object, r.stateText];
        return `<tr>${idCell}${rest.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`;
      })
      .join("");

    const isFiltered = filters.object !== "all" || filters.state !== "all";
    const countLabel = isFiltered ? `${filtered.length}/${allRows.length}` : `${allRows.length}`;

    return `
      <section class="stats-block">
        <h3 class="stats-heading">${state.lang === "ja" ? "総覧" : "overview"} (${countLabel})</h3>
        <div class="stats-table-wrap">
          <table class="stats-table stats-overview">
            <thead>
              <tr>
                <th class="overview-sort" data-overview-sort="img">IMG${overviewSortArrow("img")}</th>
                <th class="overview-sort" data-overview-sort="date">date${overviewSortArrow("date")}</th>
                <th class="overview-sort" data-overview-sort="type">type${overviewSortArrow("type")}</th>
                <th class="overview-sort" data-overview-sort="area">area${overviewSortArrow("area")}</th>
                ${overviewFilterHead("object", "object", objectValues)}
                ${overviewFilterHead("state", "state", stateValues)}
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderStats() {
    const scrollPositions = Array.from(
      els.archiveContent.querySelectorAll(".stats-table-wrap"),
      (table) => table.scrollLeft,
    );
    const ownItems = statsScopeItems("own");
    els.archiveContent.innerHTML = `
      ${renderStatsPivot(buildStatsUnits(ownItems))}
      ${renderStatsOverview(ownItems)}
    `;
    els.archiveContent.querySelectorAll(".stats-table-wrap").forEach((table, index) => {
      table.scrollLeft = scrollPositions[index] ?? 0;
    });
    positionOverviewMenu();
  }

  return { renderStats, positionOverviewMenu };
}
