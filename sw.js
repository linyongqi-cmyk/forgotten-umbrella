const CACHE_NAME = "forgotten-umbrella-v885";
const ASSETS = [
  ".",
  "index.html",
  "styles/00-fonts.css",
  "styles/01-tokens.css",
  "styles/02-base.css",
  "styles/03-welcome.css",
  "styles/04-topbar.css",
  "styles/05-topbar-detail.css",
  "styles/06-topbar-nav.css",
  "styles/07-topbar-popover.css",
  "styles/08-map-controls.css",
  "styles/09-map-layer-panel.css",
  "styles/10-map-filter.css",
  "styles/11-map-search.css",
  "styles/12-focus-blur.css",
  "styles/13-focus-panel.css",
  "styles/14-focus-sheet.css",
  "styles/15-focus-info-weather.css",
  "styles/16-focus-content.css",
  "styles/17-lightbox.css",
  "styles/18-archive-layout.css",
  "styles/19-archive-cards.css",
  "styles/20-archive-place.css",
  "styles/21-archive-stats-type.css",
  "styles/22-about.css",
  "styles/23-map-legend-hint.css",
  "app.js",
  "js/ui-constants.mjs",
  "js/weather.mjs",
  "js/stats.mjs",
  "js/topbar-about.mjs",
  "js/focus-content.mjs",
  "js/focus-mode.mjs",
  "js/focus-sheet.mjs",
  "js/geo-navigation.mjs",
  "js/lightbox.mjs",
  "js/map-camera.mjs",
  "js/map-controls-panel.mjs",
  "js/map-legend-hint.mjs",
  "js/map-markers.mjs",
  "js/app-events.mjs",
  "js/search-popover.mjs",
  "js/blur-adjust.mjs",
  "js/record-format.mjs",
  "js/archive.mjs",
  "js/contributed-archive.mjs",
  "js/data-loaders.mjs",
  "js/map-styles.mjs",
  "js/marker-icons.mjs",
  "js/popover-bubble.js",
  "js/marker-groups.mjs",
  "js/auto-marker-groups.mjs",
  "config.js",
  "data/umbrellas.json",
  "data/texts.json",
  "data/site-settings.json",
  "data/marker-settings.json",
  "data/theme.json",
  "manifest.json",
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "assets/icons/icon-maskable-512.png",
  "assets/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") {
    return;
  }

  const requestUrl = new URL(event.request.url);
  // 跨站请求（如 Google Maps API / 瓦片）与视频分段请求直接放行给浏览器原生处理，不拦截。
  if (requestUrl.origin !== self.location.origin || event.request.headers.has("range")) {
    return;
  }
  if (
    requestUrl.pathname.startsWith("/book-studio") ||
    requestUrl.pathname.startsWith("/api/") ||
    /\.(?:mp4|mov|webm|m4v)$/i.test(requestUrl.pathname)
  ) {
    return;
  }
  const isAppShellRequest =
    event.request.mode === "navigate" ||
    requestUrl.pathname.endsWith("/") ||
    requestUrl.pathname.endsWith(".html") ||
    requestUrl.pathname.endsWith(".css") ||
    requestUrl.pathname.endsWith(".js") ||
    requestUrl.pathname.endsWith(".mjs") ||
    requestUrl.pathname.endsWith(".json");

  if (isAppShellRequest) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response.ok) {
            const cloned = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, cloned));
          }
          return response;
        })
        .catch(() => caches.match(event.request, { ignoreSearch: true })),
    );
    return;
  }

  const isSameOriginFont =
    requestUrl.origin === self.location.origin &&
    requestUrl.pathname.endsWith(".woff2");

  if (isSameOriginFont) {
    // 自托管字体按需切片缓存：不放进首屏 ASSETS 预缓存，首次用到自动写入离线缓存，后续直读。
    event.respondWith(
      caches.match(event.request).then(
        (cached) =>
          cached ||
          fetch(event.request).then((response) => {
            if (response.ok) {
              const cloned = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, cloned));
            }
            return response;
          }),
      ),
    );
    return;
  }

  const isSameOriginImage =
    requestUrl.origin === self.location.origin &&
    (requestUrl.pathname.endsWith(".png") ||
      requestUrl.pathname.endsWith(".jpg") ||
      requestUrl.pathname.endsWith(".jpeg") ||
      requestUrl.pathname.endsWith(".webp") ||
      requestUrl.pathname.endsWith(".gif") ||
      requestUrl.pathname.endsWith(".avif"));

  if (isSameOriginImage) {
    // 只离线缓存小体积的生成图（NAME.thumb.webp / NAME.web.webp）；几 MB 的原图
    // （放大时才按需下载）不进缓存，避免把几百 MB 原图塞满用户设备（用户 #5）。
    const isDerivative =
      requestUrl.pathname.endsWith(".thumb.webp") || requestUrl.pathname.endsWith(".web.webp");
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (isDerivative && response.ok) {
            const cloned = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, cloned));
          }
          return response;
        })
        .catch(() => caches.match(event.request)),
    );
    return;
  }

  event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request)));
});
