// Shared by the LAN preview and the GitHub Pages packager.
const publicFiles = new Set([
  "index.html",
  "app.js",
  "config.js",
  "sw.js",
  "manifest.json",
  "styles/00-fonts.css",
  "styles/01-base-welcome-map.css",
  "styles/02-detail-lightbox.css",
  "styles/03-archive-about.css",
  "styles/04-theme-polish.css",
  "styles/05-motion-topbar.css",
  "styles/06-map-legend-hint.css",
  "js/app-events.mjs",
  "js/archive.mjs",
  "js/auto-marker-groups.mjs",
  "js/blur-adjust.mjs",
  "js/contributed-archive.mjs",
  "js/data-loaders.mjs",
  "js/focus-content.mjs",
  "js/focus-mode.mjs",
  "js/focus-sheet.mjs",
  "js/geo-navigation.mjs",
  "js/lightbox.mjs",
  "js/map-camera.mjs",
  "js/map-controls-panel.mjs",
  "js/map-legend-hint.mjs",
  "js/map-markers.mjs",
  "js/map-styles.mjs",
  "js/marker-groups.mjs",
  "js/marker-icons.mjs",
  "js/popover-bubble.js",
  "js/record-format.mjs",
  "js/search-popover.mjs",
  "js/stats.mjs",
  "js/topbar-about.mjs",
  "js/ui-constants.mjs",
  "js/weather.mjs",
  "data/umbrellas.json",
  "data/texts.json",
  "data/site-settings.json",
  "data/marker-settings.json",
  "data/theme.json",
]);

function isPublicFile(name) {
  if (name.split("/").some((part) => !part || part.startsWith("."))) return false;
  return publicFiles.has(name)
    || /^(?:assets\/icons|filebox\/welcome-pic)\/[^/]+\.(?:svg|png|jpe?g|webp|gif|avif)$/i.test(name)
    || /^assets\/fonts\/.+\.(?:woff2|txt)$/i.test(name)
    || /^filebox\/records\/.+\.(?:thumb\.webp|web\.webp|mp4|mov|webm|m4v)$/i.test(name);
}

module.exports = { publicFiles, isPublicFile };
