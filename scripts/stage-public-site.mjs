import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { isPublicFile, publicFiles } from "./public-files.cjs";

export async function stagePublicSite(source, destination) {
  await fs.mkdir(destination, { recursive: true });
  const staged = new Set();

  async function copy(file) {
    const target = path.join(destination, file);
    const input = path.join(source, file);
    if (!(await fs.lstat(input)).isFile()) throw new Error(`Expected a regular public file: ${file}`);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(input, target);
    staged.add(file);
  }

  async function copyMedia(directory) {
    for (const entry of await fs.readdir(path.join(source, directory), { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const file = path.posix.join(directory, entry.name);
      if (entry.isDirectory()) await copyMedia(file);
      else if (entry.isFile() && isPublicFile(file)) await copy(file);
    }
  }

  await fs.writeFile(path.join(destination, ".nojekyll"), "");
  try {
    await copy("CNAME");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  for (const file of publicFiles) await copy(file);
  for (const dir of ["assets/icons", "assets/fonts", "filebox/welcome-pic", "filebox/records"]) {
    await copyMedia(dir);
  }

  const text = (file) => fs.readFile(path.join(destination, file), "utf8");
  const missing = new Set();
  function requireReference(reference, from = "index.html") {
    if (!reference || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(reference)) return;
    const file = path.posix.normalize(path.posix.join(path.posix.dirname(from), reference.split(/[?#]/, 1)[0]));
    if (file !== "." && !staged.has(file)) missing.add(file);
  }

  for (const [, ref] of (await text("index.html")).matchAll(/<(?:link|script)\b[^>]*?\b(?:href|src)=["']([^"']+)["']/gi)) {
    requireReference(ref);
  }
  const cacheList = (await text("sw.js")).match(/const ASSETS\s*=\s*\[([^\]]*)\]/)?.[1];
  if (!cacheList) throw new Error("Could not read the service worker asset list");
  for (const [, ref] of cacheList.matchAll(/["']([^"']+)["']/g)) requireReference(ref);
  for (const file of publicFiles) {
    if (!/\.m?js$/.test(file)) continue;
    for (const [, ref] of (await text(file)).matchAll(/(?:\bfrom\s*|^\s*import\s*)["'](\.[^"']+)["']/gm)) {
      requireReference(ref, file);
    }
  }
  for (const icon of JSON.parse(await text("manifest.json")).icons) requireReference(icon.src);

  const database = "data/umbrellas.json";
  const items = JSON.parse(await text(database));
  for (const item of items) {
    if (item.image && item.imageOriginal) item.imageOriginal = item.image;
    requireReference(item.image);
    requireReference(item.imageOriginal);
    for (const media of item.media || []) {
      if (media.src && media.original) media.original = media.src;
      for (const ref of [media.src, media.thumb, media.original]) requireReference(ref);
    }
  }
  if (missing.size) {
    throw new Error(`Missing public references: ${[...missing].slice(0, 10).join(", ")}`);
  }
  await fs.writeFile(path.join(destination, database), JSON.stringify(items));
  return { files: staged.size, records: items.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const destination = path.resolve("_site");
  await fs.rm(destination, { recursive: true, force: true });
  const { files, records } = await stagePublicSite(process.cwd(), destination);
  console.log(`GitHub Pages: staged ${files} files and verified references for ${records} records.`);
}
