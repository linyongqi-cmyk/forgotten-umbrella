# 交接（最新进度）

- **当前前端版本号**：`v874`
- **最近完成智能体**：Antigravity
- **未推送/未动项**：本地 `main` 已完成 `v872`～`v874` 本地提交（未 push，等用户明确说「上线/同步」），本地 `server.js` 正常运行于 `http://127.0.0.1:4173/`；工作区保留用户新收到的待审投稿记录未擅动。

## 最近 5 轮改动
1. **2026-12-29（Antigravity，`v874`）**：清理历史遗留的 770 余行僵尸 CSS 与死代码——公开前台移除旧版对话弹窗（`.dlg-modal*`）、旧版档案分组卡片（`.archive-group*`）与旧排序箭头（`.sort-arrow`）样式（`styles/01-base-welcome-map.css`、`styles/03-archive-about.css`、`styles/04-theme-polish.css`、`styles/05-motion-topbar.css`）；本地编辑器移除旧版右侧图文列表与旧预览布局样式（`styles/editor/01-toolbar-forms.css`、`styles/editor/02-panels-preview.css`、`styles/editor/03-layout-skeleton.css`）；移除空壳函数 `renderFlow()` 及其全部 28 处空调用（`js/editor/flow-units.mjs`、`js/editor/preview.mjs`、`js/editor-translate.mjs`、`editor.js`），以及零引用导出 `MARKER_STATE_LABELS`（`js/data-loaders.mjs`）和 `rewriteAndRebuild`（`scripts/editor-api/shared.mjs`）。
2. **2026-12-25（Antigravity，`v873`）**：将本地「编辑模式」开关按钮移至右上角紧贴缩放比例尺（`z 13`）正下方组成超迷你贴边角标（`.local-corner-tools`、`editor.js`、`styles/editor/01-toolbar-forms.css`、`styles/editor/03-layout-skeleton.css`、`styles/03-archive-about.css`），非编辑态彻底隐藏底部 `.editor-toolbar` 并清理旧避让规则（`styles/editor/04-cards-dock.css`）；进出编辑模式新增屏幕正中央 1.5 秒毛玻璃轻提示（`.editor-mode-toast`：「进入编辑模式」/「退出编辑模式」）。
3. **2026-12-25（Antigravity，`v868`～`v872`）**：将地图彩点色系轻提示升级为常驻可点击的标点筛选按钮（`index.html`、`js/map-legend-hint.mjs`、`styles/06-map-legend-hint.css`、`app.js`、`editor.js`），保留纯彩点与文字极简胶囊并同步筛选彩点暗化状态，与顶栏及筛选气泡共享完全一致的浅/深色毛玻璃色值；桌面端统一 `bottom: 70px` 与右下定位箭头中心齐平；非编辑态隐藏顶栏原筛选按钮并放宽顶栏折叠阈值（`styles/05-motion-topbar.css`、`js/topbar-about.mjs`），进入本地编辑模式自动隐藏底部图例并恢复顶栏原筛选钮；扩展 `js/popover-bubble.js` 与 `styles/04-theme-polish.css` 支持三方向尖角气泡（桌面向上、手机左边缘 90° 竖排共享 `fixed bottom` 向右弹出对齐底边、编辑态顶栏向下弹出）。
4. **2026-12-20（Antigravity，`v867`）**：修复档案页顶栏左侧（`Stats / Time / Place / Type`）选中态漏写 `font-weight: 500` 及深色模式未同步 `#ffffff` 高亮的问题（`styles/05-motion-topbar.css`、`styles/04-theme-polish.css`），与右侧主导航选中特效完全对齐。
5. **2026-12-20（Antigravity，`v866`）**：全站统一自托管开源字体 `IBM Plex Sans JP`（`assets/fonts/ibm-plex-sans-jp/` 共 369 个按字频切片 `.woff2` + 官方 `OFL.txt`，新建 `styles/00-fonts.css`），将公开网站、本地编辑器与书籍选片台统一换上该字体并将基础字重由 `300` 调为 `400`（加粗 `500`），同时在「视觉设定」前后端（`data/theme.json`、`js/data-loaders.mjs`、`scripts/editor-api/settings.mjs`）开放 `300 / 400 / 500` 三档可调；补齐 `server.js`（`.woff2` 类型与缓存）、`scripts/public-files.cjs`、`scripts/stage-public-site.mjs` 与 `sw.js` 字体按需离线缓存，清理临时采样页 `docs/font-preview.html`，重启本地服务并通过 81/81 单测与上线打包验证。
