# 交接（最新进度）

- **当前前端版本号**：`v878`
- **最近完成智能体**：Antigravity
- **未推送/未动项**：本地 `main` 已完成 `v872`～`v878` 本地提交（未 push，等用户明确说「上线/同步」），本地 `server.js` 正常运行于 `http://127.0.0.1:4173/`；工作区保留用户新收到的待审投稿记录未擅动。

## 最近 5 轮改动
1. **2026-12-29（Antigravity，`v878`）**：根因修复地图标点点击闪烁与模糊标点退出后偶尔消失的问题——移除 `js/marker-icons.mjs` 中逐帧轰炸 17 张未解码 SVG 的过渡动画，改为离屏预光栅化高清 Retina PNG 并预解码驻留内存，未就绪时等解码完成后一次性切换，同时仅在 `zIndex` 实际变化时更新标点层级（`js/marker-icons.mjs`、`js/map-markers.mjs`、`js/focus-mode.mjs`、`app.js`）。
2. **2026-12-29（Antigravity，`v877`）**：完成 `app.js` 瘦身收官——拆出 `js/map-controls-panel.mjs`（标点筛选、地图图层与模糊面板）和 `js/app-events.mjs`（全站交互事件与快捷键绑定），同步登记 `scripts/public-files.cjs` 与 `sw.js`，`app.js` 由 2,080 行压至 1,366 行（从最初 3,505 行累计瘦身超 60%，进入 1,500 行上限以内）。
3. **2026-12-29（Antigravity，`v876`）**：完成方案 A 第 2 阶段——将 `app.js` 拆出 `js/map-camera.mjs`（地图镜头动画、聚焦遮罩与坐标投影）和 `js/focus-mode.mjs`（详情聚焦控制与手机端防误触手势），同步登记 `scripts/public-files.cjs` 与 `sw.js`，`app.js` 由 2,748 行进一步瘦身至 2,080 行。
4. **2026-12-29（Antigravity，`v875`）**：完成方案 A 第 1 阶段——将 `app.js` 中 780 余行地图标点渲染、手工集合展开/收起、自动聚合与动画拆出为独立模块 `js/map-markers.mjs`（同步登记 `scripts/public-files.cjs` 与 `sw.js`），`app.js` 由 3,505 行瘦身至 2,748 行，并在两份全局规则文件补充 JS 主总控（600～1,200 行，上限 1,500 行）与子模块（300～600 行）行数规范。
5. **2026-12-29（Antigravity，`v874`）**：清理历史遗留的 770 余行僵尸 CSS 与死代码——公开前台移除旧版对话弹窗（`.dlg-modal*`）、旧版档案分组卡片（`.archive-group*`）与旧排序箭头（`.sort-arrow`）样式（`styles/01-base-welcome-map.css`、`styles/03-archive-about.css`、`styles/04-theme-polish.css`、`styles/05-motion-topbar.css`）；本地编辑器移除旧版右侧图文列表与旧预览布局样式（`styles/editor/01-toolbar-forms.css`、`styles/editor/02-panels-preview.css`、`styles/editor/03-layout-skeleton.css`）；移除空壳函数 `renderFlow()` 及其全部 28 处空调用（`js/editor/flow-units.mjs`、`js/editor/preview.mjs`、`js/editor-translate.mjs`、`editor.js`），以及零引用导出 `MARKER_STATE_LABELS`（`js/data-loaders.mjs`）和 `rewriteAndRebuild`（`scripts/editor-api/shared.mjs`）。
