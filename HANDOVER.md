# 交接（最新进度）

- **当前前端版本号**：`v883`
- **最近完成智能体**：Antigravity
- **未推送/未动项**：本地 `main` 已完成 `v872`～`v883` 本地提交（未 push，等用户明确说「上线/同步」），本地 `server.js` 正常运行于 `http://127.0.0.1:4173/`；工作区保留用户新收到的待审投稿记录与本地数据修改未擅动。

## 最近 5 轮改动
1. **2026-12-29（Antigravity，`v881`～`v883`）**：完成本地编辑器 `editor.js` 三阶段纯结构拆分——将左侧预览与修改记录面板搭建分别归位至 `js/editor/preview.mjs`（531 行）与 `js/editor/edit-history.mjs`（344 行），新拆出集合编辑（`js/editor/group-editor.mjs` 413 行）、记录操作（`js/editor/record-actions.mjs` 357 行）、右侧表单抽屉（`js/editor/record-drawer.mjs` 438 行）与单条记录编辑会话及坐标拖动（`js/editor/record-session.mjs` 577 行）4 个模块，清掉死代码 `addField`，`editor.js` 由 2,685 行压缩至 1,045 行（瘦身超 61%），行为逻辑不变。
2. **2026-12-29（Antigravity，`v880`）**：修复本地编辑器 8 项隐蔽小 Bug——翻译/裁剪弹窗捕获拦截 `Esc` 不再误关背后编辑器、深色模式翻译弹窗锁浅色解决白底白字、退出编辑模式彻底收起模糊/氛围与工作台面板、切点与修改记录居中补齐 `photoCoordinates`、地址框支持删空并防 `⌘S` 静默清空、放弃修改还原标点位置、左侧预览补齐封面裁剪/排序索引/滚顶/显示名投稿日同步、模糊恢复默认不冲掉氛围设定、恢复后再编辑升级为 `modify`、修复视觉设定误挤档案页左侧及集合态错留预览/历史按钮（`editor.js`、`js/blur-adjust.mjs`、`js/editor/preview.mjs`、`js/editor/edit-history.mjs`、`js/editor-translate.mjs`、`js/editor/crop-modal.mjs`、`scripts/editor-feedback.mjs`、`styles/editor/01-toolbar-forms.css`、`styles/editor/05-translate-modal.css`）。
3. **2026-12-29（Antigravity，`v879`）**：修复公开前台 8 项隐蔽小 Bug——手机端退出模糊标点/全屏抽屉彻底解绑锁图、用 CSS `touch-action: manipulation` 替代 `touchend preventDefault` 解决快点吞点击、详情态点集合/自动聚合后正确恢复底部筛选胶囊、缩放动画触发 `zoom_changed` 不再误关搜索/筛选或掐断进场缩放、桌面档案页关 About 返回不再闪退跳顶、集合收起竞态与聚焦成员点空白保展、窗口缩放同步灯箱/清晰圆并补封面视频加载失败兜底与切伞收 `(i)`、手机抽屉退场竞态及档案 `Place` 排序与 `Type` 工具栏定时器清理（`js/focus-mode.mjs`、`js/focus-sheet.mjs`、`js/geo-navigation.mjs`、`js/map-markers.mjs`、`js/marker-groups.mjs`、`js/topbar-about.mjs`、`js/lightbox.mjs`、`js/focus-content.mjs`、`js/archive.mjs`、`js/app-events.mjs`、`app.js`、`styles/01-base-welcome-map.css`）。
4. **2026-12-29（Antigravity，`v878`）**：根因修复地图标点点击闪烁与模糊标点退出后偶尔消失的问题——移除 `js/marker-icons.mjs` 中逐帧轰炸 17 张未解码 SVG 的过渡动画，改为离屏预光栅化高清 Retina PNG 并预解码驻留内存，未就绪时等解码完成后一次性切换，同时仅在 `zIndex` 实际变化时更新标点层级（`js/marker-icons.mjs`、`js/map-markers.mjs`、`js/focus-mode.mjs`、`app.js`）。
5. **2026-12-29（Antigravity，`v875`～`v877`）**：完成方案 A 前台 `app.js` 全部拆分——将地图标点与聚合（`js/map-markers.mjs`）、地图镜头与投影（`js/map-camera.mjs`）、详情聚焦与手势（`js/focus-mode.mjs`）、地图控制面板（`js/map-controls-panel.mjs`）和全站事件绑定（`js/app-events.mjs`）抽成 5 个清晰模块并同步登记白名单与离线缓存，`app.js` 由 3,505 行压缩至 1,364 行（瘦身超 60%），同时在两份全局规则文件补充 JS 主总控（600～1,200 行，上限 1,500 行）与子模块（300～600 行）行数规范。
