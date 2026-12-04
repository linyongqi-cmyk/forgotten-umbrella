// --- 天气联动 (用户 T3) --------------------------------------------------------
// WMO 天气代码 → 我们用的粗分类（决定显示哪个极简线条图标）。
export function weatherCategory(code) {
  if (code === null || code === undefined || !Number.isFinite(Number(code))) {
    return null;
  }
  const c = Number(code);
  if (c === 0) return "clear"; // 晴
  if (c === 1 || c === 2) return "partly"; // 多云间晴
  if (c === 3 || c === 45 || c === 48) return "cloudy"; // 阴（雾也归这里，用户定）
  // 雨四级（按 WMO 标准重新分级，用户 2026-07-05 定）：
  //   小雨 = 毛毛雨(51/53/55) + 小雨(61) + 小阵雨(80) → cloud-hail
  if (c === 51 || c === 53 || c === 55 || c === 61 || c === 80) return "light-rain";
  //   中雨 = 中雨(63) + 中阵雨(81) → cloud-rain
  if (c === 63 || c === 81) return "rain";
  //   大雨 = 大雨(65) + 强阵雨(82) → cloud-rain-wind
  if (c === 65 || c === 82) return "heavy-rain";
  //   暴雨 = 雷暴(95/96/99) → cloud-lightning
  if (c === 95 || c === 96 || c === 99) return "thunder";
  // 小雪（云+雪花）：含雨夹雪(56/57/66/67)、小雪(71)、中雪(73，用户定归入小雪)、雪粒(77)、小阵雪(85)
  if (c === 56 || c === 57 || c === 66 || c === 67 || c === 71 || c === 73 || c === 77 || c === 85) return "light-snow";
  if (c === 75 || c === 86) return "snow"; // 大雪（只雪花）：大雪(75)、强阵雪(86)
  return "cloudy";
}

// 夜里判断：时间字符串「YYYY-MM-DDTHH:00」取小时，18:00~翌6:00 算夜。用户定：只有
// 晴/多云间晴分昼夜（换成月亮版），其他天气不分。日本日落随季节有出入，这是近似值。
export function isNightHour(timeStr) {
  const m = /T(\d{2}):/.exec(String(timeStr || ""));
  if (!m) return false;
  const h = Number(m[1]);
  return h >= 18 || h < 6;
}

// 结合时间的分类：晴/多云间晴在夜里返回 -night 变体，其余原样。
export function weatherCategoryAt(code, timeStr) {
  const base = weatherCategory(code);
  if ((base === "clear" || base === "partly") && isNightHour(timeStr)) {
    return `${base}-night`;
  }
  return base;
}

// 极简线条图标（stroke=currentColor，无填充）。天气图标统一采用 Lucide 线条图标
// （ISC 许可，直接内嵌，不走 CDN 以保证 PWA 离线可用）；小雪是用户手绘的 7 点版。
// Lucide 官方路径，viewBox 24、stroke=currentColor。
const WEATHER_ICON_INNER = {
  // 晴·昼 = sun，晴·夜 = moon
  clear: `<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>`,
  "clear-night": `<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/>`,
  // 多云间晴·昼 = cloud-sun，多云间晴·夜 = cloud-moon
  partly: `<path d="M12 2v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="M20 12h2"/><path d="m19.07 4.93-1.41 1.41"/><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"/>`,
  "partly-night": `<path d="M13 16a3 3 0 0 1 0 6H7a5 5 0 1 1 4.9-6z"/><path d="M18.376 14.512a6 6 0 0 0 3.461-4.127c.148-.625-.659-.97-1.248-.714a4 4 0 0 1-5.259-5.26c.255-.589-.09-1.395-.716-1.248a6 6 0 0 0-4.594 5.36"/>`,
  // 阴 = cloud
  cloudy: `<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>`,
  // 雨四级：小雨 cloud-hail / 中雨 cloud-rain / 大雨 cloud-rain-wind / 暴雨 cloud-lightning
  "light-rain": `<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M16 14v2"/><path d="M8 14v2"/><path d="M16 20h.01"/><path d="M8 20h.01"/><path d="M12 16v2"/><path d="M12 22h.01"/>`,
  rain: `<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M16 14v6"/><path d="M8 14v6"/><path d="M12 16v6"/>`,
  "heavy-rain": `<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="m9.2 22 3-7"/><path d="m9 13-3 7"/><path d="m17 13-3 7"/>`,
  thunder: `<path d="M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973"/><path d="m13 12-3 5h4l-3 5"/>`,
  // 小雪：用户手绘 = 云 + 6 点围一圈 + 中心 1 点；大雪 = snowflake
  "light-snow": `<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M8 15h.01"/><path d="M8 19h.01"/><path d="M12 13h.01"/><path d="M12 17h.01"/><path d="M12 21h.01"/><path d="M16 15h.01"/><path d="M16 19h.01"/>`,
  snow: `<path d="m10 20-1.25-2.5L6 18"/><path d="M10 4 8.75 6.5 6 6"/><path d="m14 20 1.25-2.5L18 18"/><path d="m14 4 1.25 2.5L18 6"/><path d="m17 21-3-6h-4"/><path d="m17 3-3 6 1.5 3"/><path d="M2 12h6.5L10 9"/><path d="m20 10-1.5 2 1.5 2"/><path d="M22 12h-6.5L14 15"/><path d="m4 10 1.5 2L4 14"/><path d="m7 21 3-6-1.5-3"/><path d="m7 3 3 6h4"/>`,
};

export function weatherIconSvg(category) {
  const inner = WEATHER_ICON_INNER[category];
  if (!inner) {
    return "";
  }
  const open = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="var(--icon-stroke, 1.7)" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  return `${open}${inner}</svg>`;
}

// 把逐时天气压成「只留头、尾、和每次变化点」（用户 2.5：中间只放变化点图例）。
// 例：-24h晴…-11h多云…-3h雨…0h → 只 4 个点。
function weatherChangePoints(hourly) {
  if (!Array.isArray(hourly) || !hourly.length) {
    return [];
  }
  const last = hourly.length - 1;
  const pts = [];
  let prevCat = Symbol("none");
  hourly.forEach((h, i) => {
    // 用户定：晴/多云间晴的「夜间版」只在 now 出现，中间不因昼夜切换分段——所以这里用不带
    // 昼夜的基础分类 weatherCategory 划分变化段；now 点的月亮版在渲染时(renderFocusWeatherAxis)单独处理。
    const cat = weatherCategory(h.code);
    const isEdge = i === 0 || i === last;
    if (isEdge || cat !== prevCat) {
      pts.push({ index: i, cat, code: h.code, offset: -(last - i) });
    }
    prevCat = cat;
  });
  const deduped = pts.filter((p, i) => i === 0 || p.index !== pts[i - 1].index);
  // 合并相邻同类：当最后一小时(now)的天气恰好和上一个变化点相同时，强制加进来的「尾点」
  // 会和它前面的点撞成相邻重复（IMG_8508 的 rain@16→rain@17）。这里把连续同类并成一段，
  // 并保留后一个的 index/code/time，让这段一直延伸到 now，尾标签仍锚在真正的最后一点。
  const merged = [];
  for (const p of deduped) {
    const prev = merged[merged.length - 1];
    if (prev && prev.cat === p.cat) {
      prev.index = p.index;
      prev.code = p.code;
      prev.offset = p.offset;
    } else {
      merged.push({ ...p });
    }
  }
  return merged;
}

// 用户定：除头尾外，中间图例最多 3 个（24h 变化太频繁时图例太多很丑）。
// 取舍规则：反复找「持续时间最短」的中间那段天气(=最不有代表性)删掉，删完若相邻两段变成同一类
// 就合并；直到中间 ≤ maxMiddle。头(−24h)和尾(now)永远保留、位置不动。
// points 每个点的「这段持续时长」= 下一个点的 index − 自己的 index。
function reduceWeatherPoints(points, hourlyLen, maxMiddle) {
  let pts = points.map((p) => ({ ...p }));
  const collapse = (arr) => {
    const out = [];
    for (const p of arr) {
      const prev = out[out.length - 1];
      if (prev && prev.cat === p.cat) {
        // 相邻同类合并：默认保留前一个（含头 index 0）；若后一个是尾(now)，把尾的 index 接过来，
        // 让这段延伸到 now、尾标签仍锚在最后一点。
        if (p.index === hourlyLen - 1) {
          prev.index = p.index;
          prev.code = p.code;
          prev.offset = p.offset;
        }
      } else {
        out.push(p);
      }
    }
    return out;
  };
  pts = collapse(pts);
  while (pts.length - 2 > maxMiddle) {
    let minI = -1;
    let minLen = Infinity;
    for (let i = 1; i < pts.length - 1; i += 1) {
      const len = pts[i + 1].index - pts[i].index; // 这段天气持续多少小时
      if (len < minLen) {
        minLen = len;
        minI = i;
      }
    }
    if (minI < 0) break;
    pts.splice(minI, 1);
    pts = collapse(pts);
  }
  return pts;
}

// 主图天气横轴（用户 2.3/2.5/2.6/2.7）：拍摄前 24 小时，只在变化点+头尾放极简线条图标。
// - 位置按真实时间百分比放，但强制最小间距，挨太近就往两边推开（2.3）；实在放不下就退化成等距。
// - 不显示温度；时间只在两端显示「-24」和「now」，中间只有图例（2.5）。
// - 图例之间用一条「和图例同样粗」的线段连接，线段只在图例之间的空隙里（图例处断开=遮挡关系，
//   镂空图例中间不会有线穿过）（2.6）。整块放在主图下方（2.7，由 #focus-weather 承载）。
export function renderFocusWeatherAxis(weather) {
  const hourly = weather?.hourly;
  if (!Array.isArray(hourly) || !hourly.some((h) => h && h.code !== null)) {
    return "";
  }
  const rawPoints = weatherChangePoints(hourly).filter((p) => p.cat);
  if (!rawPoints.length) {
    return "";
  }
  const last = hourly.length - 1;
  // 用户定：除头尾外中间最多 3 个图例（删最短的中间段，见 reduceWeatherPoints）。
  const points = reduceWeatherPoints(rawPoints, hourly.length, 3);
  // 24h 天气完全没变时（如 IMG_0101 全程阴），合并/collapse 逻辑会把头尾两点并成一个点，
  // 结果 -24h 和 now 两个时间标签叠在同一位置（右端 94%）→ 文字重影发糊。这里保底：
  // 只剩 1 个点就补回头尾两个端点（同一天气），让两端标签各归各位。
  if (points.length === 1) {
    const only = points[0];
    points.length = 0;
    points.push({ ...only, index: 0, offset: -last });
    points.push({ ...only, index: last, offset: 0 });
  }

  // 1) 真实时间 → [6,94] 的百分比（两端留 6% 边距，图标 translateX(-50%) 不出血）。
  const LO = 6;
  const HI = 94;
  const spanW = HI - LO;
  // 两个图例中心至少差 MIN_GAP%。线段两端各让开 LET_OFF px（见下）。当两图例正好挨到
  // MIN_GAP 时，线段实宽 = MIN_GAP%×轨宽 − 2×LET_OFF px。轨道(.focus-weather)只有信息栏的
  // 65% 宽、手机上更窄，13% 时中间线会被 2×18px 让开吃到几乎为零（用户 item3：晴天↔多云间晴
  // 线看不见）。把让开缩到 18、最短距离提到 19%，保证窄轨上也留得下一段可见的线。
  const MIN_GAP = 19; // 百分比
  const LET_OFF = 18; // px，线段两端各让开这么多，避免压到图标
  const tOf = (p) => (last > 0 ? LO + (p.index / last) * spanW : (LO + HI) / 2);

  // 2) 用户「问题X」方案：不丢点。所有变化点（`weatherChangePoints` 保证相邻天气一定不同）
  //    全保留，只把挨太近的整体往两边推开，留出最小间距；位置不再精准=真实时间，但保证不重叠、
  //    也不会出现相邻同图标。这样修掉了老算法「丢中间点→前后两个相同类相邻重复」的 bug。
  const chosen = points;
  const raw = chosen.map(tOf);
  const n = raw.length;
  const pos = raw.slice();
  // 从左往右：把每个点顶到「上一个 + MIN_GAP」以外。
  for (let i = 1; i < n; i += 1) {
    if (pos[i] < pos[i - 1] + MIN_GAP) pos[i] = pos[i - 1] + MIN_GAP;
  }
  // 若右端顶出去了：把最后一点（now）钉回真实位置(=HI)，再从右往左回推，保证 now 始终在最右端。
  if (n > 0 && pos[n - 1] > HI) {
    pos[n - 1] = raw[n - 1];
    for (let i = n - 2; i >= 0; i -= 1) {
      if (pos[i] > pos[i + 1] - MIN_GAP) pos[i] = pos[i + 1] - MIN_GAP;
    }
  }
  // 极端保险：变化太多，推开后仍越过左端 → 退化成等距（依旧保留所有点，只是位置全变均匀）。
  if (n > 0 && pos[0] < LO) {
    const step = n > 1 ? (HI - LO) / (n - 1) : 0;
    for (let i = 0; i < n; i += 1) pos[i] = LO + step * i;
  }

  // 线段：只画在相邻图例之间的空隙里，各让开 LET_OFF px（图标半宽约 14px + 约 4px 空隙），
  // 让图标和线段之间有明显间隙、不会几乎连在一起（用户 item3/item4）。
  const segs = [];
  for (let i = 1; i < pos.length; i += 1) {
    const wPct = pos[i] - pos[i - 1];
    segs.push(
      `<span class="fw-seg" style="left:calc(${pos[i - 1].toFixed(2)}% + ${LET_OFF}px);width:calc(${wPct.toFixed(2)}% - ${LET_OFF * 2}px)"></span>`,
    );
  }

  const marks = chosen
    .map((p, i) => {
      const isNow = p.index === last;
      // 用户定：晴/多云间晴的夜间版（月亮）只在 now 出现——只有最后一点按拍摄当时的钟点判昼夜，
      // 其余点一律用白天版（基础分类）。
      const cat = isNow ? weatherCategoryAt(hourly[last].code, hourly[last].time) : p.cat;
      return `<div class="fw-mark${isNow ? " is-now" : ""}" style="left:${pos[i].toFixed(2)}%">
          <span class="fw-icon">${weatherIconSvg(cat)}</span>
        </div>`;
    })
    .join("");

  // 两端时间标签（用户 2.2）：各自对齐到端点图例的正下方（不再贴容器最左/最右）。
  // -24 改成 -24h；用第一个/最后一个图例的百分比定位，translateX(-50%) 居中在图例下。
  const startPct = pos[0];
  const nowPct = pos[pos.length - 1];
  return `<div class="fw-track">${segs.join("")}${marks}</div>
      <div class="fw-axis"><span class="fw-axis-start" style="left:${startPct.toFixed(2)}%">-24h</span><span class="fw-axis-now" style="left:${nowPct.toFixed(2)}%">now</span></div>`;
}

// 补充/细节图的单个天气图例（用户 2.4）：这张图「拍摄当时」那一点的天气，一个图标。
// media.weather.hourly 最后一点 = 拍摄当时。没抓到或没勾「显示天气」则返回空。
export function singleWeatherIconFor(media) {
  const hourly = media?.weather?.hourly;
  if (!Array.isArray(hourly) || !hourly.length) {
    return "";
  }
  const last = hourly[hourly.length - 1];
  const cat = weatherCategoryAt(last?.code, last?.time);
  return cat ? weatherIconSvg(cat) : "";
}
