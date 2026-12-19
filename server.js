const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
let { isPublicFile } = require("./scripts/public-files.cjs");
const publicFilesModulePath = typeof require.resolve === "function"
  ? require.resolve("./scripts/public-files.cjs")
  : null;
let publicFilesMtime = publicFilesModulePath && fs.existsSync(publicFilesModulePath)
  ? fs.statSync(publicFilesModulePath).mtimeMs
  : 0;

function checkIsPublicFile(relPath) {
  if (publicFilesModulePath && require.cache) {
    try {
      const mtime = fs.statSync(publicFilesModulePath).mtimeMs;
      if (mtime !== publicFilesMtime) {
        delete require.cache[publicFilesModulePath];
        ({ isPublicFile } = require("./scripts/public-files.cjs"));
        publicFilesMtime = mtime;
      }
    } catch {
      // 文件瞬时写入失败时保留上一份白名单
    }
  }
  return isPublicFile(relPath);
}

const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "0.0.0.0";
const root = fs.realpathSync(__dirname);
const isDevReload = process.env.DEV_LIVE_RELOAD === "1";
const reloadClients = new Set();

if (isDevReload) {
  let reloadTimer = null;
  const watchedByDir = new Map([
    [root, new Set(["index.html", "app.js", "editor.js"])],
    [path.join(root, "js"), null],
    [path.join(root, "js", "editor"), null],
    [path.join(root, "book-studio"), null],
    [
      path.join(root, "styles"),
      new Set([
        "00-fonts.css",
        "01-base-welcome-map.css",
        "02-detail-lightbox.css",
        "03-archive-about.css",
        "04-theme-polish.css",
        "05-motion-topbar.css",
        "06-map-legend-hint.css",
      ]),
    ],
    [
      path.join(root, "styles", "editor"),
      new Set([
        "01-toolbar-forms.css",
        "02-panels-preview.css",
        "03-layout-skeleton.css",
        "04-cards-dock.css",
        "05-translate-modal.css",
      ]),
    ],
    [path.join(root, "data"), new Set(["texts.json", "umbrellas.json"])],
  ]);
  const triggerReload = () => {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => {
      for (const client of reloadClients) {
        if (client.writableEnded || client.destroyed) {
          reloadClients.delete(client);
          continue;
        }
        try {
          client.write("data: reload\n\n");
        } catch {
          reloadClients.delete(client);
        }
      }
    }, 80);
  };
  for (const [dirPath, allowedFiles] of watchedByDir) {
    if (!fs.existsSync(dirPath)) continue;
    fs.watch(dirPath, (_, filename) => {
      if (filename && allowedFiles && !allowedFiles.has(String(filename))) return;
      triggerReload();
    });
  }
}

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml; charset=utf-8",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".m4v": "video/mp4",
};

// Only requests coming from this machine may use the editing API.
function isLocalRequest(request) {
  const remote = request.socket.remoteAddress || "";
  return (
    remote === "127.0.0.1" ||
    remote === "::1" ||
    remote === "::ffff:127.0.0.1"
  );
}

function isAllowedLocalApiOrigin(request) {
  const secFetchSite = String(request.headers["sec-fetch-site"] || "").toLowerCase();
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return false;
  }
  const origin = request.headers.origin;
  if (!origin) {
    return true;
  }
  try {
    const parsed = new URL(origin);
    const isLocalHost = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost" || parsed.hostname === "[::1]";
    const expectedPort = String(port);
    const actualPort = parsed.port || (parsed.protocol === "https:" ? "443" : "80");
    return parsed.protocol === "http:" && isLocalHost && actualPort === expectedPort;
  } catch {
    return false;
  }
}

async function handleEditorRequest(request, response, url) {
  if (!isLocalRequest(request)) {
    response.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: "Editing is only available on the local machine." }));
    return;
  }
  if (!isAllowedLocalApiOrigin(request)) {
    response.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: "Forbidden cross-origin API request." }));
    return;
  }
  if (request.method !== "POST") {
    response.writeHead(405, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: "Use POST for editor requests." }));
    return;
  }

  const chunks = [];
  let totalBytes = 0;
  let abortedTooLarge = false;
  request.on("data", (chunk) => {
    if (abortedTooLarge) return;
    totalBytes += chunk.length;
    if (totalBytes > 40_000_000) {
      abortedTooLarge = true;
      response.writeHead(413, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "Request body too large (max 40 MB)." }));
      request.destroy();
      return;
    }
    chunks.push(chunk);
  });
  request.on("end", async () => {
    if (abortedTooLarge || response.writableEnded) return;
    try {
      const body = chunks.length ? Buffer.concat(chunks).toString("utf8") : "";
      const payload = body ? JSON.parse(body) : {};
      let result;
      if (url.pathname.startsWith("/api/book/")) {
        const { handleBookApi } = await import("./scripts/book-api.mjs");
        result = await handleBookApi(url.pathname, payload);
      } else {
        const { handleEditorApi } = await import("./scripts/editor-api.mjs");
        result = await handleEditorApi(url.pathname, payload);
      }
      response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify(result));
    } catch (error) {
      const statusCode = Number(error?.statusCode) || 500;
      response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: String(error?.message || error) }));
    }
  });
}

const server = http.createServer((request, response) => {
  let url;
  try {
    url = new URL(request.url || "/", `http://${request.headers.host || `127.0.0.1:${port}`}`);
  } catch {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Bad Request");
    return;
  }

  if (isDevReload && url.pathname === "/__dev_reload") {
    response.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    response.write(": connected\n\n");
    reloadClients.add(response);
    request.on("close", () => reloadClients.delete(response));
    return;
  }

  if (url.pathname === "/api/book/origin-media" && request.method === "GET") {
    if (!isLocalRequest(request)) {
      response.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "Origin media is only available on the local machine." }));
      return;
    }
    import("./scripts/book-origin.mjs")
      .then(({ resolveOriginMediaBuffer }) =>
        resolveOriginMediaBuffer(url.searchParams.get("file"), url.searchParams.get("size"))
      )
      .then(({ buffer, contentType }) => {
        response.writeHead(200, {
          "Content-Type": contentType,
          "Cache-Control": "private, max-age=86400",
        });
        response.end(buffer);
      })
      .catch((error) => {
        const statusCode = Number(error?.statusCode) || 500;
        response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
        response.end(JSON.stringify({ error: String(error?.message || error) }));
      });
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    handleEditorRequest(request, response, url);
    return;
  }

  let route;
  try {
    route = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
    if (route === "/book-studio" || route === "/book-studio/") {
      route = "/book-studio/index.html";
    }
  } catch {
    response.writeHead(400);
    response.end("Invalid path");
    return;
  }
  const filePath = path.normalize(path.join(root, route));

  if (!filePath.startsWith(root + path.sep) && filePath !== root) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  const local = isLocalRequest(request);
  if (!local && !checkIsPublicFile(path.relative(root, filePath).split(path.sep).join("/"))) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  // Resolve LAN paths before reading so a symlink cannot expose local files.
  function sendFile(resolvedPath) {
    fs.readFile(resolvedPath, (error, body) => {
      if (error) {
        response.writeHead(404);
        response.end("Not found");
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      response.setHeader("Content-Type", types[ext] || "application/octet-stream");
      if ([".html", ".css", ".js", ".mjs", ".json"].includes(ext) || path.basename(filePath) === "sw.js") {
        response.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
        response.setHeader("Pragma", "no-cache");
        response.setHeader("Expires", "0");
      } else if (ext === ".woff2") {
        response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      }
      if (isDevReload && filePath === path.join(root, "index.html")) {
        const inject = `<script>(function(){try{var es=new EventSource("/__dev_reload");es.onmessage=function(e){if(e.data==="reload")location.reload();};}catch(_){/* 忽略本地热更新连接异常 */}})();</script></body>`;
        response.end(body.toString("utf8").replace("</body>", inject));
        return;
      }
      response.end(body);
    });
  }

  if (local) {
    sendFile(filePath);
    return;
  }
  fs.realpath(filePath, (error, resolvedPath) => {
    if (error) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }
    if (resolvedPath !== filePath) {
      response.writeHead(403);
      response.end("Forbidden");
      return;
    }
    sendFile(resolvedPath);
  });
});

// 监听所有网卡（0.0.0.0），这样同一 Wi-Fi 下的手机/平板也能用 http://<Mac 局域网IP>:端口 打开测试。
// 安全性：编辑器接口 /api/* 另有本机 IP 关卡（isLocalRequest），只认 127.0.0.1，
// 手机访问看到的是普通访客版（IS_LOCAL 为 false，编辑器不渲染），改不了数据。
// 需要只供本机查看时，可用 HOST=127.0.0.1 启动；默认仍允许同 Wi-Fi 手机访问。
server.listen(port, host, () => {
  const lanIps = Object.values(os.networkInterfaces())
    .flat()
    .filter((net) => net && net.family === "IPv4" && !net.internal)
    .map((net) => net.address);
  console.log(`Forgotten Umbrella is running at http://127.0.0.1:${port}${isDevReload ? " [live-reload]" : ""}`);
  if (host === "0.0.0.0" && lanIps.length) {
    console.log(`手机同 Wi-Fi 预览: ${lanIps.map((ip) => `http://${ip}:${port}`).join(" / ")}`);
  }
});
