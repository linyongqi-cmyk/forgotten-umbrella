import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "umbrella-maintenance-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function loadServer(dir = root) {
  const watchers = new Map();
  let handle;
  const require = (name) => {
    if (name === "fs") return { ...fs, watch: (folder, callback) => watchers.set(folder, callback) };
    if (name === "http") return { createServer: (callback) => {
      handle = callback;
      return { listen() {} };
    } };
    if (name === "path") return path;
    if (name === "os") return os;
    if (name === "./scripts/public-files.cjs") return createRequire(import.meta.url)(name.replace("./scripts/", "./"));
    throw new Error(`Unexpected require: ${name}`);
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, "server.js"), "utf8"), {
    require, __dirname: dir, URL, setTimeout, clearTimeout, process: { env: { DEV_LIVE_RELOAD: "1" } },
  });
  return { handle, watchers };
}

function status(handle, url, remoteAddress) {
  return new Promise((resolve) => {
    const request = Object.assign(new EventEmitter(), { url, headers: { host: "preview" }, socket: { remoteAddress } });
    const response = { statusCode: 200, writeHead(code) { this.statusCode = code; }, setHeader() {}, end() { resolve(this.statusCode); } };
    handle(request, response);
  });
}

test("LAN preview serves public assets and blocks local-only files and aliases", async (t) => {
  const dir = fixture(t);
  fs.mkdirSync(path.join(dir, "assets/icons"), { recursive: true });
  fs.mkdirSync(path.join(dir, "filebox/hidden"), { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), "<body>preview</body>");
  fs.mkdirSync(path.join(dir, "js/editor"), { recursive: true });
  fs.writeFileSync(path.join(dir, "editor.js"), "// local editor");
  fs.writeFileSync(path.join(dir, "js/editor/inbox.mjs"), "// local inbox");
  fs.writeFileSync(path.join(dir, "filebox/hidden/private.png"), "private fixture");
  fs.symlinkSync(path.join(dir, "filebox/hidden/private.png"), path.join(dir, "assets/icons/alias.png"));
  const { handle } = loadServer(dir);
  assert.equal(await status(handle, "/", "192.168.1.5"), 200);
  assert.equal(await status(handle, "/editor.js", "192.168.1.5"), 403);
  assert.equal(await status(handle, "/js/editor/inbox.mjs", "192.168.1.5"), 403);
  assert.equal(await status(handle, "/filebox/hidden/private.png", "192.168.1.5"), 403);
  assert.equal(await status(handle, "/assets/icons/alias.png", "192.168.1.5"), 403);
  assert.equal(await status(handle, "/editor.js", "127.0.0.1"), 200);
  assert.equal(await status(handle, "/js/editor/inbox.mjs", "127.0.0.1"), 200);
});

test("the js directory watcher accepts a filename and notifies reload clients", async () => {
  const { handle, watchers } = loadServer();
  const message = new Promise((resolve, reject) => {
    const deadline = setTimeout(() => reject(new Error("No reload event")), 500);
    const request = Object.assign(new EventEmitter(), { url: "/__dev_reload", headers: { host: "preview" }, socket: { remoteAddress: "127.0.0.1" } });
    handle(request, { writeHead() {}, write(data) {
      if (data.startsWith("data:")) {
        clearTimeout(deadline);
        resolve(data);
      }
    } });
  });
  await Promise.all([message, Promise.resolve().then(() => watchers.get(path.join(root, "js"))("change", "focus-sheet.mjs"))]);
  assert.equal(await message, "data: reload\n\n");
});

test("dev live-reload ignores data/ writes and non-allowlisted root files", async () => {
  const realRoot = fs.realpathSync(root);
  const { handle, watchers } = loadServer();
  assert.equal(watchers.has(path.join(realRoot, "data")), false);
  const events = [];
  const request = Object.assign(new EventEmitter(), { url: "/__dev_reload", headers: { host: "preview" }, socket: { remoteAddress: "127.0.0.1" } });
  handle(request, { writeHead() {}, write(data) {
    if (data.startsWith("data:")) events.push(data);
  } });
  const rootWatcher = watchers.get(realRoot);
  assert.equal(typeof rootWatcher, "function");
  rootWatcher("change", "CHANGELOG.md");
  rootWatcher("change", "");
  rootWatcher("change", null);
  await new Promise((resolve) => setTimeout(resolve, 140));
  assert.deepEqual(events, []);
  rootWatcher("change", "app.js");
  await new Promise((resolve) => setTimeout(resolve, 140));
  assert.deepEqual(events, ["data: reload\n\n"]);
});

async function batchFixture(t) {
  const dir = fixture(t);
  fs.mkdirSync(path.join(dir, "scripts"));
  for (const file of fs.readdirSync(path.join(root, "scripts")).filter((name) => name.endsWith(".mjs"))) {
    fs.copyFileSync(path.join(root, "scripts", file), path.join(dir, "scripts", file));
  }
  fs.cpSync(path.join(root, "scripts", "editor-api"), path.join(dir, "scripts", "editor-api"), { recursive: true });
  fs.symlinkSync(path.join(root, "js"), path.join(dir, "js"), "dir");
  fs.symlinkSync(path.join(root, "node_modules"), path.join(dir, "node_modules"), "dir");
  const record = path.join(dir, "filebox/records/test/first/record.json");
  fs.mkdirSync(path.dirname(record), { recursive: true });
  const original = '{\n  // keep this comment\n  "markerGroupId": "before"\n}\n';
  fs.writeFileSync(record, original);
  const { handleEditorApi } = await import(pathToFileURL(path.join(dir, "scripts/editor-api.mjs")));
  const saveMarkerGroups = (payload) => handleEditorApi("/api/save-marker-groups", payload);
  return { dir, record, original, saveMarkerGroups, handleEditorApi };
}

test("an unknown ID leaves the whole collection batch untouched", async (t) => {
  const { record, original, saveMarkerGroups } = await batchFixture(t);
  await assert.rejects(saveMarkerGroups({ assignments: [
    { id: "first", markerGroupId: "after" }, { id: "missing", markerGroupId: "after" },
  ] }), { statusCode: 404 });
  assert.equal(fs.readFileSync(record, "utf8"), original);
});

test("a failed database rebuild restores the exact original record bytes", async (t) => {
  const { record, original, saveMarkerGroups } = await batchFixture(t);
  await assert.rejects(saveMarkerGroups({ assignments: [{ id: "first", markerGroupId: "after" }] }));
  assert.equal(fs.readFileSync(record, "utf8"), original);
  assert.deepEqual(fs.readdirSync(path.dirname(record)), ["record.json"]);
});

test("failure replacing the second record rolls back the first and preserves the database", async (t) => {
  const { dir, record, original, saveMarkerGroups } = await batchFixture(t);
  const second = path.join(dir, "filebox/records/test/second/record.json");
  fs.mkdirSync(path.dirname(second));
  fs.writeFileSync(second, original);
  fs.mkdirSync(path.join(dir, "data"));
  const database = path.join(dir, "data/umbrellas.json");
  fs.writeFileSync(database, "[]\n");
  const rename = fsPromises.rename;
  t.mock.method(fsPromises, "rename", async (from, to) => {
    if (to === fs.realpathSync(second) && from.endsWith(".pending")) throw new Error("Simulated replacement failure");
    return rename(from, to);
  });

  await assert.rejects(saveMarkerGroups({ assignments: [
    { id: "first", markerGroupId: "after" }, { id: "second", markerGroupId: "after" },
  ] }), /Simulated replacement failure/);
  for (const file of [record, second]) {
    assert.equal(fs.readFileSync(file, "utf8"), original);
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ["record.json"]);
  }
  assert.equal(fs.readFileSync(database, "utf8"), "[]\n");
});

test("overlapping collection saves leave the record and rebuilt database in agreement", async (t) => {
  const { dir, record, saveMarkerGroups } = await batchFixture(t);
  fs.mkdirSync(path.join(dir, "data"));
  fs.writeFileSync(path.join(path.dirname(record), "photo.jpg"), "");
  const results = await Promise.all([
    saveMarkerGroups({ assignments: [{ id: "first", markerGroupId: "earlier" }] }),
    saveMarkerGroups({ assignments: [{ id: "first", markerGroupId: "later" }] }),
  ]);
  assert.deepEqual(results, [{ ok: true, updated: 1 }, { ok: true, updated: 1 }]);
  assert.match(fs.readFileSync(record, "utf8"), /"markerGroupId": "later"/);
  const items = JSON.parse(fs.readFileSync(path.join(dir, "data/umbrellas.json")));
  assert.equal(items[0].markerGroupId, "later");
});

test("the Pages bundle contains the app shell and excludes local editor and record files", async (t) => {
  const dir = fixture(t);
  const { stagePublicSite } = await import("./stage-public-site.mjs");
  const { publicFiles } = (await import("./public-files.cjs")).default;
  const source = path.join(dir, "source");
  const dest = path.join(dir, "_site");
  for (const file of [
    ...publicFiles,
    "assets/icons/icon-192.png",
    "assets/icons/icon-512.png",
    "assets/icons/icon-maskable-512.png",
    "assets/icons/apple-touch-icon.png",
    "assets/fonts/ibm-plex-sans-jp/OFL.txt",
    "assets/fonts/ibm-plex-sans-jp/ibm-plex-sans-jp-400-123.woff2",
    "filebox/welcome-pic/2.png",
  ]) {
    const target = path.join(source, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(root, file), target);
  }
  const media = "filebox/records/test/first/photo";
  fs.mkdirSync(path.join(source, path.dirname(media)), { recursive: true });
  for (const suffix of [".jpg", ".thumb.webp", ".web.webp"]) fs.writeFileSync(path.join(source, media + suffix), "");
  fs.writeFileSync(path.join(source, "filebox/records/test/first/record.json"), "{}");
  fs.writeFileSync(path.join(source, "editor.js"), "");
  fs.writeFileSync(path.join(source, "data/umbrellas.json"), JSON.stringify([{
    image: media + ".web.webp",
    imageOriginal: media + ".jpg",
    media: [{ thumb: media + ".thumb.webp", src: media + ".web.webp", original: media + ".jpg" }],
  }]));

  // Keep the verification fixture independent of the production media collection.
  for (const name of ["favicon.png", "favicon-dark.png"]) {
    fs.copyFileSync(path.join(root, "assets/icons", name), path.join(source, "assets/icons", name));
  }
  await stagePublicSite(source, dest);
  assert.ok(fs.existsSync(path.join(dest, "js/marker-groups.mjs")));
  assert.ok(fs.existsSync(path.join(dest, "styles/00-fonts.css")));
  assert.ok(fs.existsSync(path.join(dest, "styles/01-tokens.css")));
  assert.ok(fs.existsSync(path.join(dest, "styles/23-map-legend-hint.css")));
  assert.ok(fs.existsSync(path.join(dest, "assets/fonts/ibm-plex-sans-jp/ibm-plex-sans-jp-400-123.woff2")));
  assert.ok(fs.existsSync(path.join(dest, "assets/fonts/ibm-plex-sans-jp/OFL.txt")));
  for (const file of ["editor.js", "filebox/records/test/first/record.json", media + ".jpg"]) {
    assert.ok(!fs.existsSync(path.join(dest, file)));
  }
  const [item] = JSON.parse(fs.readFileSync(path.join(dest, "data/umbrellas.json")));
  assert.equal(item.imageOriginal, media + ".web.webp");
  assert.equal(item.media[0].original, media + ".web.webp");

  fs.appendFileSync(path.join(source, "app.js"), '\nimport "./js/missing.mjs";\n');
  await assert.rejects(stagePublicSite(source, path.join(dir, "_broken")), /js\/missing\.mjs/);
});

test("HEIC create-record and upload-image convert to JPG while preserving GPS and capture time EXIF", { skip: process.platform !== "darwin" }, async (t) => {
  const { dir, handleEditorApi } = await batchFixture(t);
  fs.mkdirSync(path.join(dir, "data"), { recursive: true });
  t.mock.method(globalThis, "fetch", async () => ({ ok: false, status: 503 }));

  const { default: sharp } = await import("sharp");
  const synthJpg = await sharp({ create: { width: 16, height: 16, channels: 3, background: { r: 200, g: 120, b: 80 } } })
    .withExif({
      IFD2: { DateTimeOriginal: "2026:06:28 17:16:41" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "34/1 59/1 2093/100", GPSLongitudeRef: "E", GPSLongitude: "135/1 47/1 3233/100" },
    })
    .jpeg()
    .toBuffer();
  const srcJpg = path.join(dir, "seed.jpg");
  const srcHeic = path.join(dir, "seed.heic");
  fs.writeFileSync(srcJpg, synthJpg);
  execFileSync("sips", ["-s", "format", "heic", srcJpg, "--out", srcHeic], { stdio: "pipe" });
  const heicDataUrl = "data:image/heic;base64," + fs.readFileSync(srcHeic).toString("base64");

  const created = await handleEditorApi("/api/create-record", {
    filename: "HEIC_TEST.HEIC",
    category: "unknown",
    dataBase64: heicDataUrl,
    coordinates: null,
  });
  assert.equal(created.ok, true);
  assert.equal(created.id, "HEIC_TEST");
  assert.equal(created.file, "HEIC_TEST.jpg");
  assert.equal(created.convertedFromHeic, true);
  assert.equal(created.fromExif, true);
  assert.ok(Math.abs(created.coordinates.lat - 34.989147) < 0.0001);
  assert.ok(Math.abs(created.coordinates.lng - 135.792314) < 0.0001);

  const createdDir = path.join(dir, "filebox/records/unknown/HEIC_TEST");
  assert.ok(fs.existsSync(path.join(createdDir, "HEIC_TEST.jpg")));
  assert.ok(!fs.existsSync(path.join(createdDir, "HEIC_TEST.HEIC")));
  assert.ok(fs.existsSync(path.join(createdDir, "HEIC_TEST.thumb.webp")));
  assert.ok(fs.existsSync(path.join(createdDir, "HEIC_TEST.web.webp")));
  const savedRec = fs.readFileSync(path.join(createdDir, "record.json"), "utf8");
  assert.match(savedRec, /"photoTime": "2026-06-28T17:16:41\+09:00"/);

  const uploaded = await handleEditorApi("/api/upload-image", {
    id: "HEIC_TEST",
    filename: "HEIC_EXTRA.heif",
    dataBase64: heicDataUrl,
  });
  assert.equal(uploaded.ok, true);
  assert.equal(uploaded.file, "HEIC_EXTRA.jpg");
  assert.equal(uploaded.convertedFromHeic, true);
  assert.ok(fs.existsSync(path.join(createdDir, "HEIC_EXTRA.jpg")));
  assert.ok(!fs.existsSync(path.join(createdDir, "HEIC_EXTRA.heif")));
  assert.ok(fs.existsSync(path.join(createdDir, "HEIC_EXTRA.thumb.webp")));
  const extraEntry = uploaded.media.find((m) => m.file === "HEIC_EXTRA.jpg");
  assert.equal(extraEntry?.photoTime, "2026-06-28T17:16:41+09:00");
});

test("theme weight clamping supports 300, 400, and 500 on both frontend and backend", async (t) => {
  const { clampThemeValue, THEME_RANGES } = await import("../js/data-loaders.mjs");
  assert.deepEqual(THEME_RANGES.paraWeight, { min: 300, max: 500, step: 100 });
  assert.equal(clampThemeValue("paraWeight", 300), 300);
  assert.equal(clampThemeValue("paraWeight", 400), 400);
  assert.equal(clampThemeValue("paraWeight", 500), 500);
  assert.equal(clampThemeValue("paraWeight", 360), 400);
  assert.equal(clampThemeValue("paraWeight", 200), 300);
  assert.equal(clampThemeValue("paraWeight", 700), 500);

  const { dir, handleEditorApi } = await batchFixture(t);
  fs.mkdirSync(path.join(dir, "data"), { recursive: true });
  const saved = await handleEditorApi("/api/save-theme", {
    overlayWeight: 300,
    dialogueWeight: 400,
    paraWeight: 500,
    idWeight: 400,
  });
  assert.equal(saved.ok, true);
  const persisted = JSON.parse(fs.readFileSync(path.join(dir, "data/theme.json"), "utf8"));
  assert.equal(persisted.overlayWeight, 300);
  assert.equal(persisted.dialogueWeight, 400);
  assert.equal(persisted.paraWeight, 500);
  assert.equal(persisted.idWeight, 400);
});
