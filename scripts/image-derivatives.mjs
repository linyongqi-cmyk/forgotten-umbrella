// 图片分级生成（缩略图 + 网页高清版），供 build / 编辑器后端 / 批量脚本共用。
// 设计目标：线上不再上传或下载几 MB 的相机原图。每张原图旁边生成两个 webp：
//   NAME.thumb.webp —— 400px 宽，地图/列表/小图用（~30KB）
//   NAME.web.webp   —— 长边 2400px（q75），详情页与全屏放大共用（~540KB）
// 相机原图仅保留在本地（供出书 book:export 与重算衍生图使用）。
import path from "node:path";
import fs from "node:fs/promises";
import sharp from "sharp";

// 尺寸/质量：第一档 400px 宽（q70），第二档长边 2400px（q75），兼顾 2K/Retina 放大锐度与加载速度。
export const THUMB_WIDTH = 400;
export const WEB_WIDTH = 2400;
const THUMB_QUALITY = 70;
const WEB_QUALITY = 75;

// 能生成分级图的原图格式（视频不在此列，前端另行处理）。
const IMAGE_RE = /\.(jpe?g|png|webp|tiff?|gif|avif|heic|heif)$/i;

export function isDerivableImage(file) {
  return IMAGE_RE.test(String(file || ""));
}

// 生成物自身（避免把 .thumb.webp / .web.webp 又拿去生成一遍）。
export function isDerivativeFile(file) {
  return /\.(thumb|web)\.webp$/i.test(String(file || ""));
}

// 给定原图文件名 "NAME.ext"，返回同目录下两个生成物的文件名。
export function derivativeNames(file) {
  const base = path.parse(String(file)).name;
  return { thumb: `${base}.thumb.webp`, web: `${base}.web.webp` };
}

async function fileExists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

// 为一张原图生成缩略图 + 网页版（同目录）。已存在则跳过（force=true 时强制重生）。
// 返回 { thumb, web }（文件名，相对其所在目录）。视频/非图片返回 null。
export async function generateDerivatives(srcAbsPath, { force = false } = {}) {
  const file = path.basename(srcAbsPath);
  if (!isDerivableImage(file) || isDerivativeFile(file)) {
    return null;
  }
  const dir = path.dirname(srcAbsPath);
  const names = derivativeNames(file);
  const jobs = [
    {
      out: path.join(dir, names.web),
      resize: { width: WEB_WIDTH, height: WEB_WIDTH, fit: "inside", withoutEnlargement: true },
      quality: WEB_QUALITY,
    },
    {
      out: path.join(dir, names.thumb),
      resize: { width: THUMB_WIDTH, withoutEnlargement: true },
      quality: THUMB_QUALITY,
    },
  ];
  for (const job of jobs) {
    if (!force && (await fileExists(job.out))) {
      continue;
    }
    await sharp(srcAbsPath)
      // .rotate() 把 EXIF 方向烘进像素（webp 不留方向标签）。原图靠浏览器读 EXIF
      // 自动转向，两者显示方向一致，裁剪百分比也能对上。
      .rotate()
      .resize(job.resize)
      .webp({ quality: job.quality })
      .toFile(job.out);
  }
  return names;
}

// 删除一张原图对应的两个生成物（删图片时用）。忽略不存在的。
export async function removeDerivatives(srcAbsPath) {
  const dir = path.dirname(srcAbsPath);
  const names = derivativeNames(path.basename(srcAbsPath));
  await Promise.all([
    fs.rm(path.join(dir, names.thumb), { force: true }),
    fs.rm(path.join(dir, names.web), { force: true }),
  ]);
}
