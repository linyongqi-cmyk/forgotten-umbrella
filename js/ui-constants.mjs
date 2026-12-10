// 公开站与本地工作台共享的纯静态文案/选项常量与段落拆分工具

export const UI_TEXT = {
  approxPrefix: { ja: "約 ", en: "approx. " },
  statsScopeOwn: { ja: "Fieldwork", en: "Fieldwork" },
  statsScopeContributed: { ja: "Contributed", en: "Contributed" },
  submitTooltip: { ja: "Googleフォームから投稿", en: "Submit via Google Form" },
  themeToLight: { ja: "ライトモードに切替", en: "Switch to light mode" },
  themeToDark: { ja: "ダークモードに切替", en: "Switch to dark mode" },
  locateMeTooltip: { ja: "現在地へ移動", en: "Go to my location" },
  resetMapTooltip: { ja: "すべての傘を表示", en: "Show all umbrellas" },
  sheetHandleTooltip: { ja: "詳細を開閉", en: "Expand / collapse detail" },
  closeDetailTooltip: { ja: "詳細を閉じる", en: "Close detail" },
  enlargeImageTooltip: { ja: "画像を拡大", en: "Enlarge image" },
  searchClearTooltip: { ja: "クリア", en: "Clear" },
  badgeMultiPhoto: { ja: "複数写真", en: "Multiple photos" },
  badgeIllustration: { ja: "イラスト", en: "Illustration" },
  badgeText: { ja: "テキストあり", en: "Has text" },
  badgeVideo: { ja: "動画あり", en: "Has video" },
  badgeContributed: { ja: "投稿", en: "Contributed" },
};

export const SUBMIT_FORM_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLSdca3Q8kyjlI849oubzUUFnoco6Om5eX0stZW--pUDeH51VKw/viewform";

export const I18N = {
  sortTime: { ja: "時間", en: "Time" },
  sortType: { ja: "タイプ", en: "Type" },
  sortPlace: { ja: "場所", en: "Place" },
  aboutStatLocations: { ja: "記録された地点", en: "Locations" },
  aboutStatFieldwork: { ja: "フィールド数", en: "Fieldwork" },
  aboutStatSubmissions: { ja: "投稿数", en: "Submissions" },
  aboutStatSince: { ja: "記録開始", en: "Recording since" },
  aboutAuthorBio: {
    ja: "LIN YONGQI による観察プロジェクト。\n都市の日常に潜む、人とモノの微かな痕跡を記録しています。",
    en: "An observation project by LIN YONGQI, exploring quiet traces between people and everyday objects in the city.",
  },
  randomMarker: { ja: "ランダム", en: "Random" },
  listLabel: { ja: "検索", en: "Search" },
  mapFilterLabel: { ja: "絞り込み", en: "Filter" },
  nearestMarker: { ja: "最寄りへ", en: "Nearest" },
  photoInfoHint: { ja: "写真情報", en: "Photo info" },
  archiveStats: { ja: "統計", en: "Stats" },
};

// 空行分段，段内的单个换行保留为普通换行。
export function splitTextParagraphs(input) {
  const arr = Array.isArray(input) ? input : [input];
  const out = [];
  for (const item of arr) {
    if (item == null) continue;
    const parts = String(item).replace(/\r\n?/g, "\n").split(/\n[ \t]*\n+/);
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed) out.push(trimmed);
    }
  }
  return out;
}

export const UMBRELLA_COUNT_OPTIONS = ["1", "2", "more", "unknown"];
export const COUNT_WORDS = { 1: "one", 2: "two", 3: "three", 4: "four", 5: "five" };
export const UMBRELLA_COLOR_OPTIONS = [
  { value: "transparent", label: "transparent 透明" },
  { value: "translucent", label: "translucent 半透明" },
  { value: "colored", label: "colored 彩色" },
  { value: "patterned", label: "patterned 花纹" },
  { value: "other", label: "other 其他" },
  { value: "unknown", label: "unknown 未知" },
];
export const UMBRELLA_KIND_OPTIONS = [
  { value: "long umbrella", label: "long umbrella 长柄伞" },
  { value: "folding", label: "folding 折叠伞" },
  { value: "unknown", label: "unknown 未知" },
];
export const UMBRELLA_STATUS_OPTIONS = [
  { value: "fastened", label: "fastened 收拢" },
  { value: "unfastened", label: "unfastened 张开" },
  { value: "broken", label: "broken 损坏" },
  { value: "worn", label: "worn 磨损" },
  { value: "deteriorated", label: "deteriorated 老化" },
  { value: "unknown", label: "unknown 未知" },
  { value: "other", label: "other 其他" },
];
export const COLOR_NEEDS_DETAIL = new Set(["colored", "patterned", "other"]);
