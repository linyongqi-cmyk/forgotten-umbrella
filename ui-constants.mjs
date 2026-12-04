// 公开站与本地工作台共享的纯静态文案/选项常量与段落拆分工具

export const UI_TEXT = {
  aboutTitle: {
    ja: "短い滞在を、戻れる座標に",
    en: "Turning a brief pause into a coordinate you can return to",
  },
  aboutBody: {
    ja: "このプロトタイプは、忘れられた傘を場所・時間・天気・素材の四つの手がかりに分解します。現在の画像にはまだ仮の内容が含まれていますが、地図・アーカイブ・絞り込みの仕組みはすでに拡張でき、今後は実際の写真・取材テキスト・音声記録を直接組み込めます。",
    en: "This prototype breaks a forgotten umbrella down into four threads — place, time, weather and material. The images are still placeholders, but the map, archive and filtering are ready to grow, so real photos, interview notes or audio can be plugged in later.",
  },
  archiveHeading: { ja: "アーカイブ", en: "Archive" },
  contributedHeading: { ja: "アーカイブ（投稿）", en: "Archive (contributed)" },
  mapToMap: { ja: "地図", en: "Map" },
  mapToSatellite: { ja: "衛星", en: "Satellite" },
  mapHintToMap: { ja: "普通の地図に切り替え", en: "Switch to map" },
  mapHintToSatellite: { ja: "衛星写真に切り替え", en: "Switch to satellite" },
  labelsOn: { ja: "文字オン", en: "Labels on" },
  labelsOff: { ja: "文字オフ", en: "Labels off" },
  labelsHintShow: { ja: "衛星写真に文字を表示", en: "Show satellite labels" },
  labelsHintHide: { ja: "衛星写真の文字を非表示", en: "Hide satellite labels" },
  contributedBadge: { ja: "投稿", en: "Contributed" },
  submitterCredit: { ja: "投稿者", en: "Contributed by" },
  approxPrefix: { ja: "約 ", en: "approx. " },
  statsScopeOwn: { ja: "Fieldwork", en: "Fieldwork" },
  statsScopeContributed: { ja: "Contributed", en: "Contributed" },
  submitTooltip: { ja: "Googleフォームから投稿", en: "Submit via Google Form" },
};

export const SUBMIT_FORM_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLSdca3Q8kyjlI849oubzUUFnoco6Om5eX0stZW--pUDeH51VKw/viewform";

export const I18N = {
  sortBy: { ja: "並び替え", en: "Sort by" },
  sortTime: { ja: "時間", en: "Time" },
  sortType: { ja: "タイプ", en: "Type" },
  sortPlace: { ja: "場所", en: "Place" },
  statsTab: { ja: "統計", en: "Stats" },
  aboutStatLocations: { ja: "記録された地点", en: "Locations" },
  aboutStatFieldwork: { ja: "フィールド数", en: "Fieldwork" },
  aboutStatSubmissions: { ja: "投稿数", en: "Submissions" },
  aboutStatSince: { ja: "記録開始", en: "Recording since" },
  aboutAuthorTitle: { ja: "作者", en: "Author" },
  aboutAuthorBio: {
    ja: "LIN YONGQI による観察プロジェクト。\n都市の日常に潜む、人とモノの微かな痕跡を記録しています。",
    en: "An observation project by LIN YONGQI, exploring quiet traces between people and everyday objects in the city.",
  },
  welcomeTapHint: { ja: "どこでもタップして地図へ", en: "Tap anywhere to enter the map" },
  randomMarker: { ja: "ランダム", en: "Random" },
  listLabel: { ja: "検索", en: "Search" },
  mapTypeLabel: { ja: "地図", en: "Map" },
  mapFilterLabel: { ja: "絞り込み", en: "Filter" },
  nearestMarker: { ja: "最寄りへ", en: "Nearest" },
  photoInfoHint: { ja: "写真情報", en: "Photo info" },
  archiveStats: { ja: "統計", en: "Stats" },
  archiveStatsFw: { ja: "統計 (Fieldwork)", en: "Stats (Fieldwork)" },
  archiveStatsContrib: { ja: "統計 (Contributed)", en: "Stats (Contributed)" },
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
