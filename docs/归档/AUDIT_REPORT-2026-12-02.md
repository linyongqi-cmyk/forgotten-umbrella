# Forgotten Umbrella 代码冗余与健康度体检报告

> **体检日期**：2026-12-02  
> **基准提交**：`272bd1b`（`main`，前端缓存版本 `v626`）  
> **体检范围**：全仓库静态只读分析（**未修改任何业务代码、`package.json` 或真实数据**）  
> **使用工具**：Node 静态扫描脚本、`npx knip`、`npx jscpd`、`npx madge`、`node --test`、`git ls-files`

---

## 一眼看懂：整体体检结论

本项目是一个**纯原生静态网站（HTML + 原生 ES 模块 JS + 单文件 CSS + PWA）+ 本机 Node 编辑后端**，不经过 Webpack/Vite 打包，直接由 GitHub Pages 发布。

整体健康度可以用一句话概括：**「后端脚本与依赖非常干净，没有循环依赖和废弃第三方库；但前端单文件严重膨胀，且线上发布包夹带了大量仅本机使用的代码与非公开资源。」**

| 体检指标 | 实测结果 | 评级 | 一句话说明 |
| :--- | :--- | :---: | :--- |
| 代码总规模（排除数据/文档） | 37,387 行（30+ 源码文件） | 偏重 | `styles.css` + `app.js` 占总代码量 **83%** |
| 本地专用代码混入线上前端 | `app.js` **41.8%** / `styles.css` **~34.8%** | 高关注 | 每个线上访客都在下载约 400 KB（gzip 约 100 KB）用不到的编辑后台代码 |
| 循环依赖（`madge`） | **0 个**（31 文件） | 优秀 | 模块依赖方向清晰 |
| 无用 / 重复 npm 依赖 | **0 个**（仅 `googleapis`、`sharp` 2 个） | 优秀 | 两个库均仅用于本地脚本，零冗余 |
| 跨文件与文件内重复代码（`jscpd`） | **69 处 / 748 行（2.00%）** | 中等 | 含 9 处跨文件重复 + `styles.css` 连续 3 遍复制粘贴 |
| CSS `!important` 数量 | **2,011 处**（130 个 `@media`） | 高风险 | 样式优先级“军备竞赛”是近期改布局频繁打架的根因 |
| 前端 `console.log` / `TODO` / `debugger` | **0 / 0 / 0** | 优秀 | 浏览器端无调试垃圾残留 |
| GitHub Pages 发布包体积 | **~1.43 GB**（`path: .` 整库上传） | 高关注 | 超过 GitHub Pages 1 GB 软限制，且把 `filebox/hidden/`（93.5 MB）也传上了公网 |
| 本地单元测试（`node --test`） | **54 通过 / 10 失败** | 需同步 | 10 条失败均为近期 UI 与聚合改版后测试预期未更新 |

---

## 1. 大文件与巨型组件扫描

### 1.1 源码文件行数 Top 20（排除 `node_modules`、`filebox`、`data`、`导出表格`、`package-lock.json`）

| 排名 | 文件路径 | 行数 | 体积 | 角色说明 |
| :---: | :--- | ---: | ---: | :--- |
| 1 | `styles.css` | **15,892** | 370.3 KB | 全站 + 本地编辑器的全部样式（单文件） |
| 2 | `app.js` | **15,286** | 638.8 KB | 全站前台交互 + 完整本地编辑后台（单文件） |
| 3 | `scripts/editor-api.mjs` | **1,405** | 57.3 KB | 本地编辑器全部 `/api/*` 后端接口 |
| 4 | `scripts/export-book.mjs` | **606** | 32.7 KB | 出版物/画册打包导出脚本 |
| 5 | `scripts/marker-groups.test.mjs` | **498** | 20.7 KB | 手动集合标点单元测试 |
| 6 | `index.html` | **423** | 26.7 KB | 单页应用完整 HTML 骨架 |
| 7 | `scripts/submissions-core.mjs` | 385 | 13.0 KB | Google 表单投稿拉取核心逻辑 |
| 8 | `marker-groups.mjs` | 310 | 11.7 KB | 手动集合标点纯逻辑模块 |
| 9 | `scripts/record-utils.mjs` | 280 | 13.6 KB | `record.json` 读写与规范化工具 |
| 10 | `scripts/scan-untranslated.mjs` | 275 | 12.9 KB | 未翻译文案扫描 CLI |
| 11 | `scripts/import-collected.mjs` | 261 | 10.3 KB | 一次性历史投稿表格导入脚本 |
| 12 | `scripts/export-tables.mjs` | 247 | 9.7 KB | 导出 `导出表格/*.csv` 总览表 |
| 13 | `scripts/build-umbrellas.mjs` | 212 | 8.6 KB | 汇总 `record.json` 生成 `data/umbrellas.json` |
| 14 | `auto-marker-groups.mjs` | 211 | 7.5 KB | 地图自动聚合纯逻辑模块 |
| 15 | `scripts/exif.mjs` | 172 | 5.5 KB | 照片 EXIF 拍摄时间/经纬度解析 |
| 16 | `scripts/auto-marker-groups.test.mjs` | 171 | 7.2 KB | 自动聚合单元测试 |
| 17 | `server.js` | 171 | 5.9 KB | 本机开发静态服务器 + API 入口 |
| 18 | `scripts/google-auth.mjs` | 161 | 6.0 KB | Google OAuth 授权登录脚本 |
| 19 | `scripts/indesign/fill-index-page-numbers.jsx` | 144 | 5.3 KB | Adobe InDesign 目录页码回填脚本 |
| 20 | `scripts/fetch-all-weather.mjs` | 134 | 4.5 KB | 一次性历史天气批量补抓与迁移脚本 |

> **补充（巨型 JSON 数据文件，不计入源码但影响读写/传输）**：
> - `data/umbrellas.json`：**59,179 行 / 1,473.1 KB**（由 `records:build` 自动生成，线上每次打开必加载）
> - `data/japan-areas.json`：**10,986 行 / 177.9 KB**（日本地址级联下拉数据，仅本机编辑时按需加载）
> - `data/.edit-history.json`：**6,950 行 / 218.9 KB**（本机修改记录，已在 `.gitignore`，不上公网）

### 1.2 超过 400 行的模块职责分析（共 6 个）

1. **`styles.css`（15,892 行 / 370.3 KB）—— 严重超载**
   - 同时承担访客前台（欢迎屏、地图、详情聚焦、Archive、统计、Type、About、深浅色主题、移动端适配）和本地编辑后台（抽屉、工作台、视觉设定、标点设定、文案编辑、投稿收件箱等）全部样式。
   - 本地编辑相关样式约占 **5,531 行（34.8%）**；全文累积 **2,011 处 `!important`**、**130 个 `@media` 区块**，26 个顶层选择器被重复定义了 3–5 次（例如 `.editor-preview` 出现 5 次、`.topbar .view-tabs` 与 `.editor-drawer` 各 4 次），导致后续样式修改被迫堆在文件最末尾硬覆盖。

2. **`app.js`（15,286 行 / 638.8 KB / 566 个顶层函数）—— 严重超载**
   - **前半段（L1–L9348，9,348 行 / 371.9 KB，占 58.2%）**：所有线上访客功能（Google Maps 初始化、标点渲染与动画、手动集合与自动聚合、模糊聚焦详情页、Archive 网格、统计图表、Type/About 页、日英切换、PWA 注册）。
   - **后半段（L9349–L15286，5,938 行 / 266.9 KB，占 41.8%）**：仅 `IS_LOCAL` 本机运行的整套 CMS 编辑系统（记录编辑表单、图片裁剪弹窗、日本地址级联、文案编辑器、视觉设定面板、标点样式编辑器、投稿收件箱、已隐藏面板、修改记录撤回）。
   - **最长单函数 Top 5**：`setupEditor`（~816 行）、`bindEvents`（~483 行）、`buildThemeEditor`（~255 行）、`renderMapMarkers`（~216 行）、`bindArchiveCardActions`（~204 行）。

3. **`scripts/editor-api.mjs`（1,405 行 / 57.3 KB / 20 个导出函数）—— 职责偏多**
   - 单文件集中了全部本地后端能力：记录增删改/隐藏/回收站撤回、图片上传删图与衍生图生成、天气抓取、文案/主题/标点/站点配置写入、修改记录读写；并且与 `app.js` 重复维护了一套配置校验（`sanitizeTheme` / `sanitizeMarkerSettings` / `DEFAULT_MARKER_SVG`），容易两边不同步。

4. **`scripts/export-book.mjs`（606 行 / 32.7 KB / 16 个函数）—— 职责略杂，尚可接受**
   - 混合了记录读取排序、图片缩图处理（`sharp` + macOS `sips` 兜底）、多维度目录 CSV 输出和打包目录写入，但属于低频离线脚本，结构相对独立。

5. **`scripts/marker-groups.test.mjs`（498 行 / 20.7 KB）—— 正常**
   - 覆盖手动集合标点 37 个场景的单元测试集（全部通过），测试文件偏长属于健康现象。

6. **`index.html`（423 行 / 26.7 KB）—— 职责合理，轻微偏长**
   - 承载 5 个视图骨架、弹窗容器和 27 个内联 Lucide `<svg>`（合计 10.2 KB），整体结构清晰，无明显拆分紧迫性。

---

## 2. 死代码、孤儿文件与无用依赖（核心）

> **关于 `npx knip` 的人工复核说明**：  
> 直接运行 `npx --yes knip` 时，由于本项目使用原生 `<script src="app.js?v=626">`、带版本号参数的 ES import（如 `?v=510`）以及未写入 `package.json` 的 `node --test`，`knip` 产生了 11 个入口文件误报（`app.js`、`config.js`、`editor-panel-utils.js`、`popover-bubble.js`、`scripts/editor-feedback.mjs`、`sw.js` 及 5 个 `*.test.mjs`）。以下结论均已通过全仓 AST/引用图二次交叉核验，**剔除了全部误报**。

### 2.1 孤儿 / 独立脚本文件（未被任何代码引用，也未挂载在 `package.json`）

| 文件 | 行数 | 真实性质 | 处理建议 |
| :--- | ---: | :--- | :--- |
| `scripts/import-collected.mjs` | 261 | 一次性历史迁移脚本（导入 `filebox/collected/*.xlsx`） | 若不再需要旧表重导，可归档或删除 |
| `scripts/fetch-all-weather.mjs` | 134 | 一次性历史迁移脚本（把旧记录级天气迁到主图并补抓） | 迁移已完成，可归档或删除 |
| `scripts/export-indexes-local.mjs` | 127 | 临时本地目录 CSV 生成脚本（硬编码了 `IMG_8622`/`IMG_8245`/`IMG_8621` 特例） | 与 `export-book.mjs` / `export-tables.mjs` 功能重叠，确认不再手跑后可清理 |
| `scripts/indesign/fill-index-page-numbers.jsx` | 144 | Adobe InDesign 外部排版脚本（非 Node 运行） | **保留（并非死代码）** |

### 2.2 确认未调用的死函数与空占位函数（位于 `app.js`）

全仓扫描 `app.js` 共 566 个顶层函数，交叉核对 `index.html` 与所有测试后，确认以下 **7 个函数完全无调用者 + 1 个空事件监听**（合计约 65 行）：

| 位置 | 函数名 | 约行数 | 来源与风险提示 |
| :--- | :--- | ---: | :--- |
| `app.js:2321` | `formatBlurValue(key, value)` | 4 | 聚焦模糊度旧格式化辅助函数，无调用 |
| `app.js:3159` | `togglePanel()` | 10 | 旧版日文列表折叠按钮逻辑，无调用 |
| `app.js:12667` | `markerSvgFromSettings(settings, cat)` | 3 | 标点编辑器改版残留，无调用 |
| `app.js:12671` | `markerPartSummary(svgText)` | 7 | 标点编辑器改版残留，无调用 |
| `app.js:12679` | `markerPartLabel(type, index)` | 9 | 仅被上面死函数 `markerPartSummary` 调用；**注意**：`scripts/editor-ux.test.mjs:85` 会扫描源码里是否出现 `"外部线段/内部线段/外部填充/中心填充"` 字符串 |
| `app.js:12835` | `markerOpacityRow(key, label, value)` | 4 | 标点透明度旧控件渲染函数，无调用 |
| `app.js:13060` | `readSvgFile(file)` | 19 | 旧版自定义上传 SVG 功能残留，无调用 |
| `app.js:13058` | `handleMarkerEditorClick()` | 1 | 完全空函数 `{}`，仍在 `app.js:12650` 注册了无意义的 `click` 监听 |

### 2.3 导出但生产代码未使用的符号

| 文件 | 导出符号 | 真实状态 |
| :--- | :--- | :--- |
| `marker-groups.mjs:45` | `markerGroupPresentation` | **已退出生产**：`v613` 改用 SVG 内嵌数字后前端不再调用，目前仅被 `scripts/marker-groups.test.mjs` 测试引用 |
| `marker-groups.mjs:196` | `DEFAULT_MARKER_GROUP_SETTINGS` | 仅在模块内与测试中使用 |
| `auto-marker-groups.mjs:1` | `DEFAULT_AUTO_MARKER_CLUSTER_MAX_ZOOM` | 仅模块内部使用，无需 `export` |
| `editor-panel-utils.js` | `CLOSE_ICON_SVG` | 仅模块内部使用，无需 `export` |
| `scripts/editor-api.mjs` | `saveRecord` 等 19 个接口函数 + `ApiError` | `server.js:94` 仅通过动态 `import()` 调用统一入口 `handleEditorApi`，其余 20 个 `export` 无外部引用 |
| `scripts/image-derivatives.mjs` | `THUMB_WIDTH`, `WEB_WIDTH` | 仅模块内部使用 |
| `scripts/record-utils.mjs` | `isDerivativeFile`, `listRecordImageFiles` | 仅模块内部使用 |
| `scripts/submissions-core.mjs` | `COLUMN_KEYWORDS`, `findColumn`, `extractDriveIds`, `buildBlocks` | 仅模块内部使用 |

### 2.4 `package.json` 依赖体检

| 依赖名 | 版本 | 使用位置 | 体检结论 |
| :--- | :--- | :--- | :--- |
| `googleapis` | `^144.0.0` | `scripts/google-auth.mjs`、`scripts/submissions-core.mjs` | 正常使用（仅本机投稿拉取） |
| `sharp` | `^0.35.3` | `scripts/image-derivatives.mjs`、`scripts/export-book.mjs` | 正常使用（仅本机缩略图/出书） |

- **无用依赖**：**0 个**。
- **同类重复库**（多个日期库/请求库/图标库）：**0 个**（前端零第三方 npm 依赖，图标全为手写内联 Lucide SVG，网络请求统一用原生 `fetch`/`XMLHttpRequest`）。
- **隐式外部命令依赖**（`knip` 检出）：`scripts/export-book.mjs` 调用了 macOS 系统命令 `sips`，跨平台（Windows/Linux）运行时需注意。

---

## 3. 重复代码检测

使用 `npx --yes jscpd --min-lines 6 --min-tokens 50` 扫描全部 30 个源码文件（37,387 行，287,469 tokens）：
- **总计检出**：**69 处精确重复代码块**（9 处跨文件 + 60 处同文件）
- **重复规模**：**748 行（2.00%）** / 5,900 tokens（2.05%）

### 3.1 跨文件重复代码清单（全部 9 处，按主题归类）

| 类别 | 重复位置 | 重复规模 | 问题与维护风险 |
| :--- | :--- | :--- | :--- |
| **1. 详情页展示格式化（地点 / 伞数量描述 / 宽松时间）** | `app.js:6872-6921` ↔ `scripts/export-tables.mjs:23-66`<br>`app.js:5956-5962` ↔ `scripts/export-tables.mjs:93-97` | **53 行**（3 组克隆） | 导出脚本里甚至留着注释「勿单独改，改要两边一起」。且 `scripts/export-indexes-local.mjs:19-52` 又写了第 3 份略有差异的 `buildObject`/`date` 实现。 |
| **2. 递归扫描 `record.json`（`getRecordFiles`）** | `scripts/build-umbrellas.mjs:45-55`<br>↔ `scripts/editor-api.mjs:147-158`<br>↔ `scripts/record-maintenance.mjs:5-15` | **33 行**（3 份完全一致） | 完全一样的目录递归函数在 3 个脚本里各复制了一遍，可直接收口进 `scripts/record-utils.mjs`。 |
| **3. 标点状态默认配置与清洗逻辑** | `app.js:679-695` ↔ `scripts/editor-api.mjs:1026-1041`（另含外围 `sanitizeMarkerSettings`、`sanitizeTheme`、`DEFAULT_MARKER_SVG`） | **17+ 行**（核心配置） | 前后端各写一份，正是之前出现「前端换新水滴 SVG / 加 `autoClusterStyle`，后端漏同步」的根源。 |
| **4. 书籍/索引目录对象拼装** | `scripts/export-book.mjs:117-124` ↔ `scripts/export-indexes-local.mjs:19-24` | **8 行** | `export-indexes-local.mjs` 复刻了 `export-book.mjs` 的编号与对象拼接逻辑。 |

### 3.2 同文件高密度重复重点

- **`styles.css` 连续 3 遍完全复制粘贴（最典型冗余）**：`styles.css:379-427`、`L463-511`、`L518-566` 将长达 **49 行**的 `editor-toolbar` 桌面端规则**紧挨着重复写了三遍**，仅这一处就有约 **98 行**纯无效重复 CSS。
- **`styles.css` 其余 56 处同文件克隆**：占全部同文件克隆（60 处）的 **93%**，集中在浮层头部、按钮圆角与媒体查询补丁。
- **`app.js:7406-7420` ↔ `L7496-7507`**（15 行）与 **`scripts/editor-api.mjs:208-222` ↔ `L861-871`**（15 行，记录路径查找重复）。
- **重复内联 SVG 图标**：`app.js` 内共有 82 处内联 `<svg>`（合计 24.9 KB），其中 7 个完全相同的 Lucide 图标字符串被原样复制了 2–4 次（如保存/重置/关闭按钮图标）。

---

## 4. 构建产物体积与静态资源分析

### 4.1 生产构建与部署机制说明

本项目**无前端打包器**（不生成 `dist/`）。查阅 `.github/workflows/deploy.yml` 可知，上线流程为：
`npm ci` → `npm run records:build`（由 `filebox/records/**/record.json` 重建 `data/umbrellas.json`）→ `actions/upload-pages-artifact@v3` 直接打包上传**整个仓库根目录（`path: .`）**。
> 为严格遵守“不修改任何业务代码与数据”，本次未执行会原地改写 `data/umbrellas.json` 的 `records:build`，而是直接统计当前真实发布的静态文件与 gzip 传输体积。

### 4.2 浏览器端核心资源体积排行（原始体积 vs Gzip 传输体积）

| 文件 | 原始体积 | Gzip 体积 | 加载时机 | 说明 |
| :--- | ---: | ---: | :--- | :--- |
| `data/umbrellas.json` | **1,473.1 KB** | **111.9 KB** | 首屏必加载 | 186 条记录 / 300 媒体项；格式化缩进占 ~645 KB（压缩后 827.4 KB）；其中 `weather.hourly` 占压缩体积 **23.4%（193.5 KB）**（前端天气折线图实际使用，不可盲删） |
| `app.js` | **638.8 KB** | **178.0 KB** | 首屏必加载 | 未压缩、未拆分；其中 **266.9 KB（41.8%）** 为仅本机使用的编辑器代码 |
| `styles.css` | **370.3 KB** | **75.2 KB** | 首屏必加载 | 未压缩、未拆分；约 **34.8%** 为仅本机使用的编辑器样式 |
| `data/japan-areas.json` | 177.9 KB | 25.2 KB | **仅编辑模式按需加载** | 良好实践：普通线上访客不会下载（`app.js:11665`） |
| `filebox/welcome-pic/2.png` | 120.5 KB | — | 欢迎屏 + PWA 预缓存 | 可转为 WebP 进一步减小 |
| `index.html` | 26.7 KB | 6.7 KB | 首屏必加载 | 含 27 个内联 SVG（10.2 KB） |
| `data/texts.json` | 23.1 KB | 9.8 KB | 首屏必加载 | 日英 UI 文案 |
| `marker-groups.mjs` + `auto-marker-groups.mjs` | 19.2 KB | 5.8 KB | 首屏必加载 | 集合与自动聚合逻辑模块 |
| `data/site-settings.json` + `marker-settings.json` + `theme.json` | 13.0 KB | 2.3 KB | 首屏必加载 | 站内视觉/标点配置 |
| 其余小模块（`popover-bubble.js`、`sw.js`、`editor-panel-utils.js`、`editor-feedback.mjs` 等） | 10.0 KB | 4.3 KB | 首屏/编辑加载 | 体积健康 |

- **线上首屏代码+配置总传输**（不含图片与 Google Maps SDK）：原始约 **2.57 MB**，Gzip 后约 **397 KB**。若将仅本机用的编辑器代码与样式拆出按 `IS_LOCAL` 动态加载，首屏 JS+CSS 原始体积可直接下降 **~38%**（减少 ~400 KB raw / ~95–110 KB gzip）。

### 4.3 内联 Base64、Mock 数据与未引用静态资源盘点

- **内联 Base64 / 大体积 Mock 数据**：**极干净**。全仓无大段内联 Mock 数据；`index.html` 0 个、`app.js` 1 个（<0.1 KB）、`styles.css` 2 个（<0.1 KB）Data URI。
- **`assets/` 未引用图标（共 4 个文件，2 个已废弃）**：
  - `assets/icons/favicon.svg`（0.5 KB）—— 在用
  - `assets/icons/icon.svg`（0.5 KB）—— 在用
  - **`assets/icons/contributed-envelope.svg`（0.4 KB）** —— **完全未被任何代码引用**（仅出现在归档日志）
  - **`assets/icons/linyongqi-logo.svg`（0.3 KB）** —— **完全未被任何代码引用**（仅出现在修改记录）
- **Git 跟踪并随 GitHub Pages 整包上传的目录体积分布（合计 ~1.43 GB）**：

| 目录（Git 已跟踪） | 文件数 | 磁盘体积 | 是否被线上代码引用 | 风险与说明 |
| :--- | ---: | ---: | :---: | :--- |
| `filebox/records/` | 1,078 | **1,330.81 MB** | **全部在用**（0 个孤儿媒体） | 含 296 张高分辨率原图（**1,206.0 MB**）+ 592 张 `.thumb/.web.webp`（98.2 MB）+ 4 个视频（25.2 MB）。**注意**：原图被详情页高清渐进升级（`app.js:7826` 读取 `media.original`）使用，并非死文件，但已推高 Pages 部署包超过 1 GB 软限制 |
| `filebox/hidden/` | 86 | **93.46 MB** | **线上不展示**（仅本机隐藏面板） | **隐患**：因 `deploy.yml` 直接上传 `path: .`，这 93.46 MB 已隐藏标点（含 3 条临时测试标点）的照片与记录会被一起传上公网 GitHub Pages |
| `filebox/thumbs/` | 70 | **3.16 MB** | **线上 0 引用**（历史兜底遗留） | `data/umbrellas.json` 中已无任何条目指向 `filebox/thumbs/`（全部记录均已有 `.thumb.webp`），仅 40+ 条旧 `record.json` 的 `legacyThumb` 字段还留着路径作缺失兜底 |
| `data/` | 6 | 1.65 MB | 在用 | 全部前端数据文件 |
| 根目录 + `scripts/` + `docs/` + `.claude/` | 48+ | 1.32 MB | 部分仅本机用 | `scripts/`、`server.js`、`docs/`、`AGENTS.md` 等开发文档也会随 `path: .` 暴露在公网静态路径下 |
| `filebox/welcome-pic/` | 1 | 0.12 MB | 在用 | `2.png` |
| `filebox/collected/` | 1 | 0.01 MB | **线上 0 引用** | 历史 Excel（`collected_from_others_data.xlsx`），仅被一次性脚本 `import-collected.mjs` 使用 |

---

## 5. 代码坏味道与调试残留

| 检查项 | 实测数量 | 分布与详情 |
| :--- | ---: | :--- |
| `console.log`（浏览器端 `app.js` 等） | **0 处** | 线上浏览器零调试日志残留 |
| `console.log`（CLI 脚本与 `server.js`） | 60 处 | 全部分布在 `scripts/*.mjs`（58 处）与 `server.js`（2 处启动地址提示），属正常命令行输出 |
| `console.warn` / `console.error` | 17 处 | `app.js` 8 处（均为配置/数据加载保存失败的必要告警）、`scripts/*.mjs` 9 处 |
| `TODO` / `FIXME` / `HACK` / `XXX` | **0 处** | 无悬挂待办标记 |
| `@ts-ignore` / `@ts-nocheck` / `any` | **0 处** | 纯原生 JavaScript 项目，未引入 TypeScript |
| `debugger` 语句 | **0 处** | 无断点残留 |
| 挂在 `window.__*` 的全局状态 | **1 个（5 处引用）** | `app.js:1292-1303`：`window.__fuViewLeaveTimer`（页面切走定时器挂在了全局 `window` 上，应放进模块内变量） |
| 空的 `catch` 块 | **28 处**（其中 **7 处无任何注释**） | 21 处带有明确意图注释（如隐私模式下 `localStorage` 失败兜底）；其余 **7 处完全静默空 `catch {}`** 位于：`app.js:9422`、`app.js:13455`、`scripts/export-book.mjs:223/305/317/438`、`server.js:149`，容易吞掉真实报错 |
| 循环依赖（`madge --circular`） | **0 个** | 扫描 31 个 JS/MJS 文件通过（仅 4 条因原生 ES import 携带 `?v=510`/`?v=517` 产生的路径解析提示） |
| 样式坏味道（`styles.css`） | **2,011 处 `!important`** | 叠加 130 个 `@media` 与 26 个重复定义的顶层选择器，维护成本极高 |
| 自动化测试漂移（`node --test`） | **10 / 64 失败** | `scripts/editor-ux.test.mjs` 6 条（匹配旧版标点预览表与旧文案分组标题）+ `scripts/auto-marker-groups.test.mjs` 4 条（自动聚合逻辑演进后未同步用例） |

---

## 6. 整改优先级清单（P0 / P1 / P2）

### P0：风险极低、可安全清理（建议最先做）

| 编号 | 整改项 | 目标位置 | 预估缩减 | 动态引用 / 回归风险点 |
| :---: | :--- | :--- | :--- | :--- |
| **P0-1** | 删除 `styles.css` 连续 3 遍复制的 `editor-toolbar` 重复块 | `styles.css:379-566`（保留最后 1 份） | **-98 行**（~2.2 KB） | 极低；注意保留 `L516-520` 中 `.topbar .tab, .topbar .language-toggle` 的合并选择器及 `L567-573` 的字体颜色规则 |
| **P0-2** | 删除 `app.js` 中确认无调用的 6 个死函数与 1 个空监听 | `app.js`：`formatBlurValue`、`togglePanel`、`markerSvgFromSettings`、`markerPartSummary`、`markerOpacityRow`、`readSvgFile`、`handleMarkerEditorClick` | **~58 行**（~1.9 KB） | 极低；**注意** `markerPartLabel`（9 行）暂需与 `scripts/editor-ux.test.mjs:85` 联动处理，否则该测试会因字符串匹配报错 |
| **P0-3** | 删除 `assets/icons/` 中 2 个完全废弃的 SVG 图标 | `assets/icons/contributed-envelope.svg`、`assets/icons/linyongqi-logo.svg` | **-2 文件**（0.7 KB） | 极低；全仓代码与 HTML/CSS 均 0 引用 |
| **P0-4** | 收口 `window.__fuViewLeaveTimer` 为模块私有变量，并给 7 处静默空 `catch {}` 补上注释或错误日志 | `app.js:1292-1303, 9422, 13455`、`scripts/export-book.mjs`、`server.js:149` | 0 行（提升可调试性） | 极低；不改变现有行为，防止静默吞错 |
| **P0-5** | 将 `.codebuddy/`、`.workbuddy/` 加入 `.gitignore`，并归档/删除确认不再用的一次性迁移脚本与旧 Excel | `scripts/import-collected.mjs`、`scripts/fetch-all-weather.mjs`、`filebox/collected/collected_from_others_data.xlsx` | **-395 行** / 3 文件 | 低；删除前请确认今后不再需要重跑旧 Excel 导入或旧天气迁移 |

---

### P1：中低风险整理、收益明显（建议第二批做）

| 编号 | 整改项 | 目标位置 | 预估缩减 / 收益 | 动态引用 / 回归风险点 |
| :---: | :--- | :--- | :--- | :--- |
| **P1-1** | **上线发布目录白名单化**（不再把 `filebox/hidden/`、`scripts/`、`docs/` 等整库传上 GitHub Pages） | `.github/workflows/deploy.yml` | 公网部署包直减 **~95 MB**（`filebox/hidden` 93.5 MB + 开发脚本/文档），消除隐藏内容外泄风险 | 中低；需在 CI 里把静态网站白名单（`index.html`, `app.js`, `styles.css`, `sw.js`, `manifest.json`, `config.js`, `*.js/*.mjs`, `assets/`, `data/`, `filebox/records/`, `filebox/welcome-pic/`）复制到临时发布目录再上传，注意不要漏掉 `scripts/editor-feedback.mjs`（前台 `app.js:4` 有 import！） |
| **P1-2** | **按 `IS_LOCAL` 懒加载本地编辑器 JS 与 CSS**（相当于给“管理后台路由”做懒加载） | `app.js`（L9349–15286 拆为 `editor.js` 动态 `import()`）、`styles.css`（本地编辑样式拆为 `editor.css` 动态插 `<link>`） | 线上普通访客首屏直减 **~400 KB raw（~95–110 KB gzip）**，减少约 **38%** 解析开销 | 中；`app.js` 内部编辑器函数大量直接读写 `state`、`els`、`THEME`、`MARKER_SETTINGS` 等模块作用域变量，拆出时需传上下文对象（`ctx`）或共享状态模块；且需同步检查 `sw.js` 预缓存清单 |
| **P1-3** | **抽取跨文件共享工具模块**（消除 9 处跨文件重复） | 1) 抽 `record-format.mjs` 供 `app.js` 与 `scripts/export-tables.mjs` 共用；<br>2) 抽 `getRecordFiles` 进 `scripts/record-utils.mjs`；<br>3) 抽 `marker-defaults.mjs` 供 `app.js` 与 `scripts/editor-api.mjs` 共用 | **-110+ 行**重复代码，彻底杜绝前后端配置漂移 | 中低；浏览器端引入的新 `.mjs` 需同步放进 `sw.js` 缓存列表与部署白名单 |
| **P1-4** | **清理历史 `filebox/thumbs/`（70 文件 / 3.16 MB）** | `filebox/thumbs/` + 清理 `record.json` 中 `legacyThumb` 字段与 `scripts/editor-api.mjs:755` 注释 | **-70 文件 / -3.16 MB** | 中；需先确认 `npm run images:build` 已保证每条记录（含 `filebox/hidden/` 内记录）都有 `.thumb.webp`，再移除 `filebox/thumbs/` |
| **P1-5** | **精简 `data/umbrellas.json` 线上输出格式（去缩进）** | `scripts/build-umbrellas.mjs`（改为紧凑 JSON 或仅在 CI 压缩） | 原始下载体积 **1,473 KB → 827 KB（-43.8%）** | 低；会减少 JSON 可读性（仅在 CI `deploy.yml` 阶段压缩则兼顾本地可读与线上体积） |
| **P1-6** | **同步修复 10 条过时单元测试** + 决定是否移除仅测试引用的 `markerGroupPresentation` | `scripts/editor-ux.test.mjs`、`scripts/auto-marker-groups.test.mjs`、`marker-groups.mjs` | 恢复 `node --test` **100% 全绿** | 低；修改测试前需先和当前预期交互行为逐条确认 |
| **P1-7** | 清理 `scripts/editor-api.mjs` 等脚本的冗余 `export`（26 处仅内部使用） | `scripts/editor-api.mjs`、`scripts/record-utils.mjs`、`scripts/submissions-core.mjs` 等 | 减少模块暴露面 | 极低；仅在外部脚本或测试确实不导入时去掉 `export` |

---

### P2：高风险架构重构（需按阶段谨慎推进，切勿一次性重写）

| 编号 | 整改项 | 目标位置 | 预估收益 | 风险与前置条件 |
| :---: | :--- | :--- | :--- | :--- |
| **P2-1** | **按业务域拆分 `app.js` 前台巨型单文件**（地图与聚合 / 详情聚焦与手势 / Archive 筛选 / 统计页 / i18n） | `app.js`（9,348 行前台部分） | 将 15,000+ 行单文件拆成 6–8 个 500–1,500 行的清晰模块，大幅降低改动误伤率 | **高**：当前 566 个函数共享同一闭包的 `state` 与 `els`，需先在 **P1-6** 把测试补齐并做关键流程回归清单，再逐模块拆分 |
| **P2-2** | **治理 `styles.css` 架构与 2,011 处 `!important`**（按页面/组件分文件，建立 `@layer` 优先级层级） | `styles.css`（15,892 行） | 预计可消除 **2,000–3,500 行**历史覆盖/死样式，终结样式互相打架问题 | **高**：桌面端/移动端/深浅色/编辑态/毛玻璃浮层交织，必须逐区域拆并逐屏对比截图 + 真机验证 |
| **P2-3** | **原图资产与静态站点解耦（解决 1.33 GB 仓库膨胀）** | `filebox/records/`（1,206 MB 原图）+ `app.js:7826` 高清升级逻辑 | Git 仓库与 GitHub Pages 体积从 **1.43 GB 降至 ~130 MB（-90%）**，避免触发 GitHub Pages 1 GB 限制 | **高**：当前详情页点击/停留后会通过 `media.original` 拉取原图升级画质；若剥离原图，需将原图托管至对象存储/CDN（如 Cloudflare R2）或改为仅展示高质量 `.web.webp`（1280px） |
| **P2-4** | **拆分 `scripts/editor-api.mjs`**（按记录 CRUD / 媒体与天气 / 站点视觉配置 拆为 3–4 个子模块） | `scripts/editor-api.mjs`（1,405 行） | 提升后端维护清晰度，方便加接口单测 | **中**：仅影响本机编辑服务，按路由组拆分后重启 `server.js` 逐接口回归即可 |

---

## 附：明确「不应盲目删除」的防踩坑提示

1. **`filebox/records/` 下 296 张原图（1.2 GB）**：虽然地图卡片和列表只加载 `.thumb.webp` / `.web.webp`，但详情页高清升级逻辑（`app.js:7826`）会请求 `media.original`，**不能直接删**。
2. **`data/umbrellas.json` 中的 `weather.hourly`（193.5 KB）**：`app.js` 中有 8 处引用 `.hourly` 用于渲染天气变化，**不能直接剥离**。
3. **`scripts/indesign/fill-index-page-numbers.jsx`**：`knip` 报孤儿文件，实际是给 Adobe InDesign 排版用的外部脚本，**不要删**。
4. **`scripts/editor-feedback.mjs`**：虽在 `scripts/` 目录下，但被浏览器端 `app.js:4` 直接 `import`，将来做部署白名单（P1-1）时**必须保留在发布包中**。
