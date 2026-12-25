# 交接（最新进度）

- **当前前端版本号**：`v872`
- **最近完成智能体**：Antigravity
- **未推送/未动项**：本地 `main` 已完成 `v872` 本地提交（未 push，等用户明确说「上线/同步」），本地 `server.js` 正常运行于 `http://127.0.0.1:4173/`。

## 最近 5 轮改动
1. **2026-12-25（Antigravity，`v868`～`v872`）**：将地图彩点色系轻提示升级为常驻可点击的标点筛选按钮（`index.html`、`js/map-legend-hint.mjs`、`styles/06-map-legend-hint.css`、`app.js`、`editor.js`），保留纯彩点与文字极简胶囊并同步筛选彩点暗化状态，与顶栏及筛选气泡共享完全一致的浅/深色毛玻璃色值；桌面端本机与线上统一 `bottom: 70px` 与右下定位箭头中心齐平，本地非编辑态编辑圆钮移至左下角对称避让（`styles/editor/04-cards-dock.css`）；非编辑态隐藏顶栏原筛选按钮并放宽顶栏折叠阈值（`styles/05-motion-topbar.css`、`js/topbar-about.mjs`），进入本地编辑模式自动隐藏底部图例并恢复顶栏原筛选钮；扩展 `js/popover-bubble.js` 与 `styles/04-theme-polish.css` 支持三方向尖角气泡（桌面非编辑态向上弹出、手机端左边缘 90° 竖排共享 `fixed bottom` 向右弹出对齐底边、编辑态顶栏向下弹出）。
2. **2026-12-20（Antigravity，`v867`）**：修复档案页顶栏左侧（`Stats / Time / Place / Type`）选中态漏写 `font-weight: 500` 及深色模式未同步 `#ffffff` 高亮的问题（`styles/05-motion-topbar.css`、`styles/04-theme-polish.css`），与右侧主导航选中特效完全对齐。
3. **2026-12-20（Antigravity，`v866`）**：全站统一自托管开源字体 `IBM Plex Sans JP`（`assets/fonts/ibm-plex-sans-jp/` 共 369 个按字频切片 `.woff2` + 官方 `OFL.txt`，新建 `styles/00-fonts.css`），将公开网站、本地编辑器与书籍选片台统一换上该字体并将基础字重由 `300` 调为 `400`（加粗 `500`），同时在「视觉设定」前后端（`data/theme.json`、`js/data-loaders.mjs`、`scripts/editor-api/settings.mjs`）开放 `300 / 400 / 500` 三档可调；补齐 `server.js`（`.woff2` 类型与缓存）、`scripts/public-files.cjs`、`scripts/stage-public-site.mjs` 与 `sw.js` 字体按需离线缓存，清理临时采样页 `docs/font-preview.html`，重启本地服务并通过 81/81 单测与上线打包验证。
4. **2026-12-20（Antigravity，`v865`）**：编辑模式新增顶栏快速切点与多选叠加筛选（文本/多图/插图/视频/待改，按时间新→旧，地图全显、档案同步过滤），并根因修复档案页缩略图被左右编辑面板遮挡（新增 `js/editor/record-switcher.mjs`、`styles/editor/06-record-switcher.css`、`scripts/record-switcher.test.mjs` 等）。
5. **2026-12-19（Antigravity，`v864`）**：全站三语写作校对、术语统一与伞对象复数根因修复（改 `data/texts.json`、`js/record-format.mjs`、`js/ui-constants.mjs`、`js/geo-navigation.mjs` 及 65 条 `filebox/records/**/record.json` 并重建 `data/umbrellas.json`，同步完成实体书 `KASA26.12.16.indd` 全书校对）。
