# AGENTS.md — Forgotten Umbrella（AI 常驻指南，`CLAUDE.md` 只指向这里）

> 新会话先读本文件，再读 `HANDOVER.md`（当前进度/版本号，每次交接重写，只留最近 5 轮，并写明由哪个智能体完成）。`CHANGELOG.md` 只在查历史时才读。做新功能前可翻 `docs/未来可能需要注意的事.md`。
> 用户是**非技术小白**：全程用大白话中文，提到文件/命令先说它是干嘛的。
> 用户说「翻译」：先读 `docs/翻译流程.md`，**先问**「翻译改动/新增的，还是全库扫描？」再动手；检测用 `npm run i18n:scan`（`-- --all` 为全库），别现写脚本。

## 项目
「被遗忘的伞 / Forgotten Umbrella」：城市里被遗忘雨伞的艺术地图网站 + PWA。纯前端静态站，Google Maps，中/日/英三语，GitHub Pages 发布，原型阶段。

## 运行与构建
- `npm start` → http://127.0.0.1:4173/（不能 `file://`；Node 20+；新机器先 `npm install`）。
- 手改 `filebox/records/**/record.json` 后：`npm run records:build`（生成 `data/umbrellas.json`，**勿手改**）。本地编辑器 API 保存会自动重建。`npm run records:format` 可规范化 record.json。
- 图片：每张原图旁有生成物 `.thumb.webp`(400px)/`.web.webp`(1280px)，补齐用 `npm run images:build`；`record-utils.mjs` 靠 `isDerivativeFile` 排除它们，别让它们进 media。
- 预览用 Preview MCP，`.claude/launch.json` 里 node 是 Mac 绝对路径，升级 Node 要改。改了 `scripts/editor-api.mjs` 或 `scripts/editor-api/*.mjs` 要重启：`pkill -f "node server.js"`。

## 架构
- 前端 `index.html` + `app.js` + `js/*.mjs` + `styles/01~06*.css`（均走原生 ES 模块）；PWA 是 `sw.js` + `manifest.json`；上线白名单在 `scripts/public-files.cjs`（新增前台文件必须同步登记到白名单与 `sw.js` 的 `ASSETS`）。
- 真源 `filebox/records/<category>(<group>)/<id>/record.json`（约 187 条）→ `scripts/build-umbrellas.mjs` → `data/umbrellas.json`。
- 本地编辑器只在 127.0.0.1 出现（`IS_LOCAL`，不进上线白名单）：前端在 `editor.js` + `js/editor/*.mjs` + `styles/editor/01~05*.css`，后端 `server.js` + `scripts/editor-api.mjs` + `scripts/editor-api/*.mjs`（`/api/*` 仅本机 POST）；序列化在 `scripts/record-utils.mjs`。独立本地选书台在 `book-studio/` + `scripts/book-api.mjs`。
- `data/japan-areas.json`：日本地址级联下拉数据。`data/texts.json`：可编辑 UI 文案（ja/en，直接改即源，不需 build，**别在 app.js 硬编码这些文案**）。
- `config.js`：Google Maps Key（已限域名）。

## record.json 要点
- 地址 `locationText` **纯英文罗马字**；`title` 双语 `{ja,en}`；`media[].title` 单语纯英文。
- `umbrellaUnits`：每把伞一个对象 `{color,colorDetail,kind,status[],statusOther}`，是后期统计的核心。
- `markerGroupId/Name`：集合；记录仍独立，空编号=不属于集合。
- `blocks` 决定详情页图文顺序；`media[].role` ∈ primary/extra（按文件后缀区分图片/视频；无描边 `showBorder: false` 视为插图，不可放大且触发卡片插图角标）；天气在每张图自己的 `weather/showWeather`（新上传默认关闭）。
- 其余字段（坐标、时间、editFlag 等）直接看现有 record.json。
- 详情页展示：固定头部 + 可滚动文章；`object` = 数量+颜色+种类（count=1 不写 one）；类型直接显示文件夹名。字体行距可在 `styles/` 搜 `--detail-`。

## 版本号
改前端要同步 +1：`index.html` 的 `styles/*.css?v=NN` 与 `app.js?v=NN`，`app.js` 里 `styles/editor/*.css?v=NN`、`editor.js?v=NN`、`sw.js?v=NN`，以及 `sw.js` 的 `CACHE_NAME`。改完 grep `v=` 核对。当前版本见 `HANDOVER.md`；纯数据改动不 bump。

## 工作约定
- 开工前先用人话说：我理解要改什么、可能的坑、会动哪些文件/数据；方案不合理或有更小做法要先说。用户说「讨论一下」就先给 2-3 个方案等选择。
- 大任务分 2-4 阶段，每阶段验证并 commit，不顺手加功能；「推倒重写」先说明边界，别变成打补丁。
- 在检查点直接本地 `git commit`（main，单人不开分支）；**只有用户说「上线/同步」才 push**。
- 每次改文件都在 `CHANGELOG.md` 最上面追加（绝对日期，大白话，简短）。
- **主动更新 `HANDOVER.md` 的触发条件**（满足任一即自动重写，无需用户提醒，只留最近 5 轮并注明智能体）：① 本轮改动较多、较复杂（非简单小修）；② 前端版本号达到整 10（如 `v340`、`v350`、`v360`）。
- **真实数据绝不随意删除/清空**。批量改 record.json/外部抓取前，先说明影响范围、是否动照片、怎么回退，先 dry-run。外部数据（天气/地址/地图）要说明来源和失败/跳过条件，不能给只有日期的数据硬编小时。
- 验证只说实际验证过的，并写明环境；动画/真机/地图加载等需写「还需真机确认」。调试代码（如 `window.__fu`）提交前清掉。
- 图标用 lucide，`stroke-width` 绑 `var(--icon-stroke, 1.7)`，相同功能按钮必须遵循 `docs/UI按钮与图标规范.md`（回复里说明「图标线宽已适配视觉设定」）。
- **字体纵向对齐（`IBM Plex Sans JP` 永久约定）**：该字体原生上下留白不对称（`106%/44%`），已在 `styles/00-fonts.css` 用 `ascent-override: 113%; descent-override: 37%` 从源头校准；新增公开前台**单行胶囊按钮或图标/圆点配文**时，需按 `docs/UI按钮与图标规范.md` 同步给无 `overflow: hidden` 的文字节点加 `text-box: trim-both cap alphabetic`（勿加在 flex 容器或 `text-overflow: ellipsis` 裁切元素上）。
- 前端任务结束要确认 http://127.0.0.1:4173/ 能打开（没开就 `npm start`），并给出地址。
- 最终回复短：改了什么 / 验证了什么 / 还需你看什么。

## 文档地图
根目录只放 `README.md`、`AGENTS.md`、`CLAUDE.md`、`HANDOVER.md`、`CHANGELOG.md`；其余在 `docs/`（操作手册、翻译流程与对照表、写作指南、修改记录归档等）。`docs/翻译对照表.md` 被 `scripts/scan-untranslated.mjs` 读取，挪动要改脚本。
