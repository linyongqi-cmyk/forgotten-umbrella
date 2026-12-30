## 2026-12-30（Antigravity）全站校准 IBM Plex Sans JP 字体纵向对齐并写入永久规范（v887）

- 源头度量校准：为 `styles/00-fonts.css` 全部 369 条 `@font-face` 统一加入 `ascent-override: 113%; descent-override: 37%;`（保持原 `150%` 行框高度不变，将汉字上下留白由不对称的 `180/320` 校准为 `250/250` 严格对称），全站（含带省略裁切的标题、输入框与本地编辑器）在 Chrome/Firefox/新版 Safari 自动居中且不裁字。
- 公开前台单行控件补齐 `text-box: trim-both cap alphabetic` 兼容旧版 Safari 18.2+：覆盖欢迎页 `Enter`（`03-welcome.css`）、顶栏左右按钮与导航/折叠气泡（`04-topbar.css`、`05-topbar-detail.css`、`06-topbar-nav.css`、`07-topbar-popover.css`）、标点筛选气泡（`10-map-filter.css`）、详情抽屉提示/图注/关联链接（`14-focus-sheet.css`、`15-focus-info-weather.css`、`16-focus-content.css`）、档案二级胶囊（`18-archive-layout.css`）及 About 外链行（`22-about.css`）；同步将原本用 `inline-flex` 阻断 `text-box` 生效的纯文字节点改用 `inline-block` + `align-content: center`，并把 `overflow: hidden` 收敛到折叠态以防裁字。
- 将该字体纵向对齐规范与避坑要点永久写入 `AGENTS.md` 与 `docs/UI按钮与图标规范.md`；版本号升至 `v887` 并更新 `HANDOVER.md`。

## 2026-12-30（Antigravity）修复地图底部图例胶囊文字与圆点垂直未居中对齐（v886）

- 排查发现自托管字体 `IBM Plex Sans JP` 的字形纵向度量上下不对称（底部留白 320 单位、顶部留白 180 单位），导致 `align-items: center` 时文字比圆点和胶囊中线偏高约 1.25px。
- 在 `styles/23-map-legend-hint.css` 给 `.map-legend-hint-label` 启用 `text-box: trim-both cap alphabetic` 裁去字体上下多余留白，并为 `.map-legend-hint-pill` 固定最小高度（桌面 `29px`、手机 `26px`）以保持胶囊高度与 Firefox 兼容；同步更新版本号至 `v886`。

## 2026-12-30（Antigravity）修复编辑模式新增/保存图片后整页强制刷新的问题

- 定位根因：通过 FlowDeck 以 `npm run dev`（开启热更新 `DEV_LIVE_RELOAD=1`）启动本地服务时，`server.js` 把 `data/umbrellas.json` 和 `data/texts.json` 也纳入了自动刷新监听；而在编辑模式下新增标点、上传/删除图片、编辑保存记录或保存文案时，后台重建这两个数据文件会立刻触发浏览器整页重载并踢出编辑模式（实际上编辑器前端保存后本就会自行无刷新更新界面）。
- 从 `server.js` 热更新监听清单中移除 `data/` 目录（仅保留前端代码与样式文件的自动刷新），同时收紧根目录监听白名单校验防止空文件名误触刷新；在 `scripts/maintenance.test.mjs` 补齐防回归单测并重启本地服务。不涉及公开前台静态文件，版本号保持 `v885`。

## 2026-12-29（Antigravity）方案 A 第二批：重构公开前台样式表 styles/（v885）

- 抽出 `styles/01-tokens.css`（193 行）集中收纳全站 `:root` 设计变量（色板、毛玻璃、详情排版、聚焦模糊、水平对齐标尺、动效曲线）、浅深色 `color-scheme` 与 10 项 `@property` 动画属性注册，并为 `index.html` 补齐 `<meta name="color-scheme" content="light dark" />` 防首屏闪白；正文中硬编码颜色由 330 处压缩至 138 处（减少 58%）。
- 消解原 `01-base-welcome-map.css`～`06-map-legend-hint.css`（含 4 份超千行补丁大文件与 119 组完全重复选择器），按页面与功能拆分为 `01-tokens.css`～`23-map-legend-hint.css`（连同未动的 `00-fonts.css` 共 24 份，每份 193～377 行、全部 ≤400 行，重复选择器清零，总行数由 7,899 行降至 6,876 行，净减 1,023 行；仅保留原 4 处带注释的 Google Maps 第三方 `!important` 覆盖）。
- 同步更新 `index.html`、`scripts/public-files.cjs`（上线白名单）、`sw.js`（离线预缓存 `ASSETS` 与 `CACHE_NAME`）、`server.js`（`styles/` 目录全量热更新监听）、`app.js` 与 `scripts/maintenance.test.mjs` 公网打包断言，全站版本号升至 `v885` 并更新交接文档。

## 2026-12-29（Antigravity）方案 A 第一批：重构本地编辑器样式表 styles/editor/（v884）

- 抽出 `styles/editor/00-tokens.css`（116 行）统一本地编辑器浅色工作室变量、面板定位总控与浅色模式锁定，将原散落在 `01`～`04` 四个大文件里的 930 处硬编码颜色大幅收拢至设计变量（硬编码颜色降至 318 处，减少 66%）。
- 消解 `01-toolbar-forms.css`～`04-cards-dock.css`（共 6,732 行）四代历史叠补丁，按职责合并去重为 20 个单一职责样式表（`00-tokens.css`～`19-record-switcher.css`，每份严格在 73～382 行，全部 ≤400 行，0 个 `!important`），本地编辑器样式总行数由 7,469 行压缩至 5,757 行（净减 1,712 行）。
- 同步更新 `app.js` 懒加载清单、`server.js` 编辑器样式目录全量热更新监听、全站版本号（`v884`）与交接文档；公开前台 `styles/` 与线上打包白名单保持不变。

## 2026-12-29（Antigravity）编辑器拆分第 3 阶段：拆出单条记录编辑会话与坐标拖动模块，editor.js 压至 1,045 行（v883）

- 新建 `js/editor/record-session.mjs`（577 行），集中管理单条记录的打开填表（`openEditor`）、脏状态同步、保存落盘（`saveEditor`）、关闭确认（`closeEditor`）、`⌘S` 地址层级防误清保存快捷键，以及地图标点拖动与坐标回显/居中逻辑。
- `editor.js` 由 1,527 行进一步压缩至 1,045 行（三阶段累计从 2,685 行瘦身超 61%，稳落主总控 600～1,200 行推荐区间），新增与更新的 6 个子模块均在 300～600 行内；行为逻辑不变，同步更新交接文档，版本号升至 `v883`。

## 2026-12-29（Antigravity）编辑器拆分第 2 阶段：拆出记录操作与右侧表单抽屉模块（v882）

- 新建 `js/editor/record-actions.mjs`（357 行），集中管理媒体格式校验、上传/删除媒体、抓取天气、分类下拉与移动分类、待改标记及删除/隐藏标点。
- 新建 `js/editor/record-drawer.mjs`（438 行），集中承载右侧记录编辑抽屉 `.editor-drawer` 的表单界面搭建与控件事件绑定，并移除无调用的死代码 `addField`；`editor.js` 由 2,196 行缩减至 1,527 行，行为逻辑不变，版本号升至 `v882`。

## 2026-12-29（Antigravity）编辑器拆分第 1 阶段：归位预览/历史面板搭建并拆出集合编辑模块（v881）

- 将 `editor.js` 中左侧详情预览面板的界面搭建与图片操作事件归位到 `js/editor/preview.mjs`（531 行），将左下角「修改记录」面板搭建归位到 `js/editor/edit-history.mjs`（344 行）。
- 新建 `js/editor/group-editor.mjs`（413 行），集中承载集合下拉选择、集合聚焦模糊与环绕文字调节、预览聚焦、打开/解散集合与清理空集合逻辑；`editor.js` 由 2,685 行缩减至 2,196 行，行为逻辑不变，版本号升至 `v881`。

## 2026-12-29（Antigravity）修复本地编辑器 8 项隐蔽交互与同步小 Bug（v880）

- 弹窗与退出修复：翻译确认弹窗与图片裁剪弹窗改为捕获阶段拦截 `Esc` 并纳入 `editorEscapeAction` 最高优先级，不再误关背后标点编辑器（`scripts/editor-feedback.mjs`、`js/editor-translate.mjs`、`js/editor/crop-modal.mjs`、`editor.js`）；给 `.ed-translate-backdrop` 补 `color-scheme: light` 解决深色模式下白底白字（`styles/editor/05-translate-modal.css`）；「聚焦模糊度 / 氛围设定」绑定 `state.editMode` 且退出编辑模式时统一关闭全部工作台面板与新增弹窗，不再残留遮罩（`js/blur-adjust.mjs`、`editor.js`）。
- 表单、地图与历史修复：顶栏切点条与「修改记录」居中逻辑补齐 `photoCoordinates`（`editor.js`、`js/editor/edit-history.mjs`）；改进地址层级 `lvl2/lvl3/lvl4` 聚焦暂空逻辑，支持手动删空市/区并防止光标停留时按 `⌘S` 静默清零地址（`editor.js`）；放弃未保存修改时清除 `pendingCoords` 并还原内存坐标让标点弹回原位（`editor.js`）；从「已隐藏」恢复后再编辑保存时将历史记录升级为 `modify` 并记入编辑前基线（`js/editor/edit-history.mjs`）。
- 预览与面板串台修复：左侧实时预览补齐封面裁剪渲染、排序同步更新 `inlineEditIdx`、切换标点重置 `.editor-preview-inner` 滚动顶部、同步 `displayId` 与 `submissionTime`（`js/editor/preview.mjs`、`editor.js`）；「聚焦模糊度」恢复默认仅重置 `normal/approx` 到代码默认值，不冲掉「氛围设定」（`js/blur-adjust.mjs`）；排除右侧停靠视觉设定对档案页左侧的误挤压，编辑集合时隐藏底部预览/修改记录按钮（`styles/editor/01-toolbar-forms.css`、`editor.js`）；前端版本号升至 `v880`。

## 2026-12-29（Antigravity）修复公开前台 8 项隐蔽交互小 Bug（v879）

- 手机端修复：退出模糊标点或全屏抽屉时清掉选中态与全屏类名且仅在聚焦态锁图（`js/focus-mode.mjs`），解决回到自由地图拖不动的问题；用 CSS `touch-action: manipulation` 替代 `touchend preventDefault`，解决 360ms 内快点按钮第二下被吞的问题（`styles/01-base-welcome-map.css`、`js/focus-mode.mjs`）；退出抽屉时取消 260ms 退场与回弹定时器防竞态（`js/focus-sheet.mjs`）；手机端档案 `Place` 列表补齐与桌面端一致的地区排序（`js/archive.mjs`）。
- 地图与导航修复：详情态点击集合点或自动聚合点后正确恢复底部常驻筛选胶囊（`app.js`、`js/map-markers.mjs`）；进场/聚焦/退出缩放动画自身触发 `zoom_changed` 时不再误关搜索框/筛选气泡或掐断进场缩放（`js/geo-navigation.mjs`、`js/focus-mode.mjs`）；桌面端档案页打开 About 再点 Archive 返回不再对当前页播退场动画或跳回顶部（`js/topbar-about.mjs`）；详情聚焦集合成员时点空白地图不再把清晰圆内标点收起，收起动画中途点成员立即中止并恢复透明度（`js/map-markers.mjs`、`js/marker-groups.mjs`）。
- 灯箱与细节修复：窗口缩放时同步重排灯箱大图、缩略图条、模糊清晰圆并在关灯箱后恢复桌面面板宽度，修复淡出期按 Esc/再点图与右键/中断拖拽粘手（`js/lightbox.mjs`、`js/app-events.mjs`）；封面图与灯箱视频补 `error` 兜底防止永远隐身，切伞自动收起 `(i)` 信息浮层，切离档案 `Type` 时清理高度过渡定时器（`js/focus-content.mjs`、`js/archive.mjs`）；前端版本号升至 `v879`。

## 2026-12-29（Antigravity）根因修复标点点击闪烁及模糊标点退出消失问题（v878）

- 移除 `js/marker-icons.mjs` 中点击/退出标点时在 280ms 内逐帧生成 17 张未解码 SVG 图标反复 `setIcon` 的过渡动画（该机制会导致 Google Maps Canvas 标点异步解码闪空，且在退出模糊标点地图静止无重绘时偶发整颗标点消失）；改为启动时将 5 类标点的普通/聚焦图标在离屏画布预光栅化为高清 Retina PNG 并预解码驻留内存，未就绪图标待解码完成后再一次性切换。
- 优化 `js/map-markers.mjs` 与 `js/marker-icons.mjs` 仅在 `zIndex` 实际变化时才更新标点层级，避免点击单点时重刷全部标点；同步清理 `js/focus-mode.mjs` 与 `app.js` 中多余过渡参数，前端版本号升至 `v878`。

## 2026-12-29（Antigravity）拆出地图控制面板与全站事件模块，app.js 压至 1,400 行以内（v877）

- 将 `app.js` 剩余的两大业务区块抽为两个子模块：`js/map-controls-panel.mjs`（标点筛选气泡、地图图层显示调整与模糊面板的渲染和交互）与 `js/app-events.mjs`（欢迎页、工具栏、详情/灯箱、档案统计与 ESC 快捷键事件总绑定），`app.js` 体积由 2,080 行压缩至约 1,370 行（累计从 3,505 行瘦身超 60%），稳稳落在主总控 1,500 行上限以内。
- 同步登记两个新模块到上线白名单（`scripts/public-files.cjs`）与离线缓存（`sw.js`），前端版本号升至 `v877`。

## 2026-12-29（Antigravity）拆出地图镜头与详情聚焦模块 js/map-camera.mjs、js/focus-mode.mjs（v876）

- 完成方案 A 第 2 阶段：按子模块 300～600 行标准，将 `app.js` 中的地图镜头动画/聚焦模糊遮罩/坐标投影换算/手机手势提示抽为 `js/map-camera.mjs`，将详情聚焦进出控制/重新居中/地图交互收起/手机端防误触手势抽为 `js/focus-mode.mjs`，`app.js` 体积由 2,748 行进一步瘦身至约 2,080 行，所有行为逻辑保持不变。
- 同步登记两个新模块到上线白名单（`scripts/public-files.cjs`）与离线缓存（`sw.js`），前端版本号升至 `v876`。

## 2026-12-29（Antigravity）拆出地图标点与集合聚合模块 js/map-markers.mjs（v875）

- 将 `app.js` 中 780 余行地图标点渲染、手工集合展开/收起、缩放自动聚合与相关过渡动画抽离为独立模块 `js/map-markers.mjs`（`createMapMarkersController`），并将对应依赖与常量迁入该模块，`app.js` 体积由 3,505 行缩减至约 2,750 行，行为逻辑保持完全不变。
- 同步登记 `js/map-markers.mjs` 到上线白名单（`scripts/public-files.cjs`）与离线缓存（`sw.js`），前端版本号升至 `v875`。

## 2026-12-29（Antigravity）清理历史遗留僵尸样式与死代码（v874）

- 清理 7 个样式表中已废弃旧界面的 770 余行僵尸 CSS：公开前台移除旧版对话弹窗（`.dlg-modal*`）、旧版档案分组卡片（`.archive-group*`）与旧排序箭头（`.sort-arrow`）样式（`styles/01-base-welcome-map.css`、`styles/03-archive-about.css`、`styles/04-theme-polish.css`、`styles/05-motion-topbar.css`）；本地编辑器移除旧版右侧图文列表与旧预览行内布局样式（`styles/editor/01-toolbar-forms.css`、`styles/editor/02-panels-preview.css`、`styles/editor/03-layout-skeleton.css`）。
- 移除本地编辑器历史遗留空壳函数 `renderFlow()` 及其全部空调用（`js/editor/flow-units.mjs`、`js/editor/preview.mjs`、`js/editor-translate.mjs`、`editor.js`），同步删除零引用导出 `MARKER_STATE_LABELS`（`js/data-loaders.mjs`）与 `rewriteAndRebuild`（`scripts/editor-api/shared.mjs`）；前端版本号升至 `v874`。

## 2026-12-25（Antigravity）本地编辑按钮移至右上角比例尺下方，进出编辑模式增加屏幕中央轻提示（v873）

- 将本地「编辑模式」切换钮从底部工具栏迁出，与右上角缩放比例尺（`#scale-readout`）组合为贴边迷你角标组 `.local-corner-tools`（`editor.js`、`styles/editor/01-toolbar-forms.css`、`styles/editor/03-layout-skeleton.css`、`styles/03-archive-about.css`）：编辑按钮紧贴比例尺正下方、迷你 20px 高、11px Lucide 铅笔图标（线宽绑 `--icon-stroke`），激活态高亮暖红；非编辑态彻底隐藏底部 `.editor-toolbar`，顺带清理此前本机避让底部圆钮的多余样式（`styles/editor/04-cards-dock.css`）。
- 新增进出编辑模式的屏幕正中央毛玻璃轻提示 `.editor-mode-toast`（`进入编辑模式` / `退出编辑模式`），停留 1.5 秒后自动柔和淡出，全程穿透不阻断操作，支持浅/深色自适应与减少动态效果降级；版本号升至 `v873`。

## 2026-12-25（Antigravity）桌面端底部筛选栏与右下角定位箭头水平中心对齐（v872）

- 移除 `styles/06-map-legend-hint.css` 中本机预览把桌面端底部筛选栏抬高到 `92px` 的规则，使本机与线上一致固定在 `bottom: 70px`，与右下角定位小箭头（`#locate-me`）严格水平中心对齐；同时在 `styles/editor/04-cards-dock.css` 中将桌面地图浏览态的本地编辑圆钮挪至左下角（`left: 28px; bottom: 46px`，中心同为 `70px`）避让居中筛选栏，进入编辑模式时照旧回到底中展开；版本号升至 `v872`。

## 2026-12-25（Antigravity）根因修复手机端筛选面板与左侧竖条底部错位（v871）

- 修改 `app.js` 中手机端 `positionMarkerFilter()` 的垂直锚定策略：不再用 `window.innerHeight` 与 `top` 反推底边（iOS Safari 悬浮工具栏下易与 `fixed bottom` 产生偏差），改为直接与 `.map-legend-hint` 共享同一条 `position: fixed; bottom` 基准，并按未受点击缩放影响的布局尺寸计算左侧尖角垂直中心与水平间距；版本号升至 `v871`。

## 2026-12-25（Antigravity）移除底部彩点筛选栏右侧向上箭头（v870）

- 移除 `index.html` 与 `styles/06-map-legend-hint.css` 中底部/左侧彩点筛选胶囊里的 `.map-legend-hint-chevron` 向上箭头及相关过渡样式，恢复左右对称内边距的纯彩点与文字极简外观；版本号升至 `v870`。

## 2026-12-25（Antigravity）统一底部彩点筛选栏与筛选面板的浅/深色毛玻璃色值（v869）

- 移除 `styles/06-map-legend-hint.css` 中 `.map-legend-hint-pill` 在悬停和展开态（`.is-active`）硬编码覆盖的高不透明度白底/深灰底与边框，改为与顶栏及 `#map-filter-panel` 100% 共享 `--capsule-glass-bg` / `--capsule-glass-border` / `--capsule-glass-filter`（仅保留阴影轻抬与箭头旋转反馈），彻底消除浅色与深色模式下的底色色差；版本号升至 `v869`。

## 2026-12-25（Antigravity）底部彩点图例升级为常驻筛选按钮，编辑态保留顶栏筛选（v868）

- 将原本首次浏览后飞入顶栏消失的彩点色系轻提示改造为常驻可点击的标点筛选按钮（`index.html`、`js/map-legend-hint.mjs`、`styles/06-map-legend-hint.css`、`app.js`）：右侧新增 Lucide 向上箭头（线宽绑 `--icon-stroke`，展开时翻转 180°），关闭某类标点时对应彩点与文字实时变淡反馈；移除原有 600 行飞行引导动画代码。
- 非编辑态隐藏顶栏左侧原「絞り込み / Filter」按钮并同步放宽顶栏折叠阈值（`styles/05-motion-topbar.css`、`js/topbar-about.mjs`）；进入本地编辑模式时自动隐藏底部彩点图例并恢复顶栏原筛选按钮（`editor.js`）。
- 扩展共用气泡组件 `js/popover-bubble.js` 与 `styles/04-theme-polish.css` / `styles/05-motion-topbar.css` 支持三方向动态尖角：桌面非编辑态从底部图例胶囊向上弹出（尖角朝下），手机端（≤820px）保持左边缘顺时针 90° 竖排并从右侧弹出（尖角朝左、扩大触控热区），编辑态维持顶栏向下弹出（尖角朝上）；前端版本号升至 `v868`。

## 2026-12-20（Antigravity）修复档案页顶栏左侧选中按钮漏加粗与深色高亮（v867）

- 补齐 `styles/05-motion-topbar.css` 中 `.topbar-left .archive-topbar-btn.is-active` 遗漏的 `font-weight: 500`，并在 `styles/04-theme-polish.css` 深色模式同步高亮为 `#ffffff`，使左侧 `Stats / Time / Place / Type` 选中态与右侧 `Umbrella map / Archive / About` 完全一致；版本号升至 `v867`。

## 2026-12-20（Antigravity）全站统一自托管 IBM Plex Sans JP 字体并默认常规字重 400（v866）

- 自托管 `IBM Plex Sans JP`（`300 / 400 / 500` 按字频切片共 369 个 `.woff2`，附官方 SIL OFL 1.1 协议至 `assets/fonts/ibm-plex-sans-jp/`），新增 `styles/00-fonts.css`（374 行）集中声明 `@font-face`，彻底解决 Windows 1080p 默认系统字体发细发糊与安卓手写体覆盖问题，且无外部 CDN 依赖。
- 将公开网站（`styles/01~06*.css`、`index.html`）、本地编辑器（`styles/editor/01~02*.css`）与书籍选片台（`book-studio/index.html`、`book-studio/tokens.css`）全站统一切换为 `IBM Plex Sans JP`，基础字重由 `300` 调整为更清晰的 `400`（加粗保留 `500`），并删除导航栏原针对系统字体的独立拉丁字体栈覆盖规则。
- 更新 `data/theme.json` 默认字重为 `400`，在 `js/data-loaders.mjs` 与 `scripts/editor-api/settings.mjs` 同步开放「视觉设定」面板字重 `300 / 400 / 500` 三档调节（步进 `100`）；更新 `server.js`（`.woff2` MIME 与长缓存）、`scripts/public-files.cjs`、`scripts/stage-public-site.mjs`、`sw.js`（字体按需缓存供离线复读，版本号升至 `v866`）与单测 `scripts/maintenance.test.mjs`；同步删除临时字体采样页 `docs/font-preview.html`。

## 2026-12-20（Antigravity）编辑模式新增顶栏快速切点筛选条并修复档案页缩略图遮挡（v865）

- 新增顶栏左侧「编辑筛选 + 快速切换条」（`js/editor/record-switcher.mjs`、`styles/editor/06-record-switcher.css`、`editor.js`、`app.js`、`js/topbar-about.mjs`、`scripts/editor-feedback.mjs`）：仅在点开单个标点进入编辑时展开，关闭标点即恢复原顶栏按钮；地图页暂时收起原左侧按钮但地图仍显示全部标点，档案页则保留并向右顺移 `Stats / Time / Place / Type` 且缩略图同步按编辑筛选展示。
- 筛选按钮独立于地图分类筛选，支持按「文本 / 多图 / 插图 / 视频 / 待改」多选叠加；标点默认按时间从新到旧排序，支持 `‹` / `›` 按钮、`Option + ← / →` 快捷键与下拉快捷搜索列表切换，并联动地图居中与档案卡片高亮。
- 根因修复档案页在编辑模式被左右面板遮挡的问题（`styles/editor/01-toolbar-forms.css`、`js/archive.mjs`、`js/stats.mjs`、`js/contributed-archive.mjs`）：删除写死的 `padding-right: 420px`，改为根据右侧编辑抽屉与左侧任意面板（预览、修改记录、工作台抽屉）的真实打开状态动态留白，同时让中间 `.photo-grid` 列数自适应剩余宽度。前端版本号升至 `v865`（`index.html`、`app.js`、`sw.js`），新增单测 `scripts/record-switcher.test.mjs`。

## 2026-12-19（Antigravity）全站文案、日语自然度、术语统一与对象复数根因修复（v864）

- 修复网站固定文案与界面细节（`data/texts.json`、`js/ui-constants.mjs`、`js/geo-navigation.mjs`、`index.html`）：修正 About 页英文主谓不一致（`on this site consist`）、`hookable` 结尾中文句号、9 类英文定义统一为 `“X” type` 与弯引号；清理日语中式词（`随身品`→`持ち物`、`欄杆`→`手すり`、`物件`→`モノ`），统一 About 页作者简介为常体、`フィールド数`→`観察記録`、`show umbrella`→`Show umbrella`，以及底图切换提示改用自然双语说明。
- 源头修复伞对象文案逻辑（`js/record-format.mjs`、`scripts/book-format.test.mjs`）：将 `folding` 统一展开为 `folding umbrella`（与统计页对齐），多把伞（`count >= 2`）自动补复数 `umbrellas`，并补充单测。
- 批量修正 65 条记录真源（`filebox/records/**/record.json`）并重建 `data/umbrellas.json`：修复多处高危日文 OCR 错别字（`全は`→`傘は`、`拿袋`→`傘袋`、`上看`→`上着`、`画で`→`風で`、`にこに`→`ここに`、`積算機`→`精算機`、`戻り返って`→`反り返って`、`ほども`→`少しも` 等）与日语中式词/敬体混用（`IMG_6637`、`IMG_8229`、`IMG_8476`），修复英文拼写/漏主语/漏空格/误译（`IMG_6651/6753`、`IMG_8622`、`rednote_sanponimabi`、`IMG_6529/6617`、`IMG_6393`、`IMG_6637`、`IMG_6761`、`IMG_5917`、`IMG_5956`、`WQD` 等），并按 `docs/翻译对照表.md` 统一罗马字、自行车场称呼、标题大小写与地点首字母规范。前端版本号升至 `v864`（`index.html`、`app.js`、`sw.js`），全量 75 项单测与 `i18n:scan` 均通过。

## 2026-12-19（Antigravity）更换 PWA 安装图标为浅色底黑线挂伞版（v863）

- 基于 `assets/icons/favicon.png`（黑线手绘挂伞）生成 `#fafafa` 浅色直角满铺底、留安全边距的 `icon-192.png`、`icon-512.png`、`icon-maskable-512.png` 与 `apple-touch-icon.png`（180×180）；更新 `manifest.json`（替换已删除的旧 `icon.svg`）、`index.html`（补充 iOS 主屏图标）、`sw.js`（更新离线预缓存列表）与 `scripts/maintenance.test.mjs`（移除旧 `icon.svg`/`favicon.svg` 依赖）；前端版本号升至 `v863`。

## 2026-12-19（Antigravity）选书工作台新增顶栏实时搜索功能

- 在选书工作台顶栏筛选区最左侧新增实时搜索框（`book-studio/index.html`、`book-studio/components.css`、`book-studio/app.js`）：支持按编号/文件名、日英标题、地点、伞特征与状态、分类、日期、集合名、投稿人、正文及选书台备注实时过滤，支持空格分词多词匹配，与时间/地点/分类/星级/喜欢筛选叠加，支持 `/` 或 `Cmd+K` 聚焦、`Esc` 清空并退出。

## 2026-12-18（Antigravity）修复选书工作室一键置入 InDesign 报 `nodes is not defined`

- 修复 `scripts/book-api.mjs` 中 `placeImageInInDesign` 函数把已定义的 `allRecs` 误写成未定义的 `nodes` 导致一键置入 InDesign 失败的笔误，重启本地 `server.js` 使修改生效。

## 2026-12-18（Antigravity）第 4 批体检清理：移除冗余死代码与无用预缓存（v862）

- 公开前台与缓存瘦身（`sw.js`、`app.js`、`js/contributed-archive.mjs`、`js/archive.mjs`）：从 `sw.js` 离线预缓存移除不再在页面显示的 `filebox/welcome-pic/2.png`（省去约 121 KB 首访无效预加载，硬盘文件保留不动）；删除 `app.js` 7 个未用导入及旧面板残留监听（`data-blur-save/stop/reset`、`data-stats-scope`、`data-contrib-mode`、`.sort-arrow` 与空壳 `syncEditingBadgeMarker`）；清理 `js/contributed-archive.mjs` 不可达的旧宫格分组代码与 `js/archive.mjs` 2 个未用函数。
- 编辑器与脚本瘦身（`editor.js`、`js/editor/flow-units.mjs`、`js/editor/dialogue-modal.mjs`、`js/editor/preview.mjs`、`js/editor/marker-editor.mjs`、`book-studio/app.js`、`scripts/book-origin.mjs`、`scripts/record-utils.mjs`、`scripts/build-umbrellas.mjs`）：移除编辑器永久隐藏的旧内容列表 DOM 空转（`flow-units.mjs`、`dialogue-modal.mjs`、`editor.js`）、旧内联字段编辑器（`preview.mjs`）及 4 组已无对应按钮的标点编辑器事件（`marker-editor.mjs`）；清理选片台无用 class 切换、`book-origin.mjs` 未调用函数及 2 处过时注释；并修复实测发现的 `book-origin.mjs` 扫描 iCloud `dataless` 云端占位文件会同步阻塞卡死整台 `server.js` 的隐患（改为复用逐文件 EXIF 缓存 + 跳过未下载的 `dataless` 文件）。版本号升至 `v862`，已重启本地 `server.js` 并完成全量验证。

## 2026-12-18（Antigravity）第 3 批体检修复：统一做书导出/选片台规则、修复 InDesign 页码与翻译扫描

- 新建公共模块 `scripts/book-format.mjs`（直接复用前台 `js/record-format.mjs` 的 `buildObjectGroups` / `statusTextFromUnits`），消除 `scripts/book-api.mjs`、`scripts/export-book.mjs`、`scripts/export-indexes-local.mjs` 三份重复代码：统一修好 `IMG_8317`/`IMG_8476`/`IMG_8508` 多把伞继承少算数量、`IMG_8729` 多出 `other, `、`IMG_8056` 等 6 条记录漏出 `unknown` 颜色、`aaa(1)` 投稿英文段被日文覆盖，以及 3 条 `around HH:MM` 投稿丢小时分钟的问题；并新增 6 项自动化单测 `scripts/book-format.test.mjs` 与 `package.json` 的 `npm test`。
- 修复选片台与做书导出隐患：`book-studio/app.js` 切图/失焦自动落盘未提交备注、防异步回写覆盖当前伞星级/红心、修时间/地点/类型排序 `NaN` 与倒序把未知顶到最前、补坏图 `onerror` 与错误提示样式；`scripts/book-api.mjs` 防止未核验旧图污染 `.book-export-manifest.json`、补齐缩略图失效重算与 HEIC 兜底、并按全库撞名去重规则防止部分导出或 InDesign 置入覆盖同名文件夹；`scripts/export-book.mjs` 修空图误写 `..\\..\\` 与 `changes-*.csv` 漏含隐藏/按展示名冲突；`scripts/book-origin.mjs` 升级缓存签名、原子写缓存、文件名哈希防碰撞与 Pass 3 `9999→0001` 绕回。
- 修复外围工具脚本：`scripts/indesign/fill-index-page-numbers.jsx` 修正表格单元格索引错位、调整为先更已有标记再换新占位符避免首次运行双倍处理并误删 `p.`/`第` 前缀、加 `try/finally` 保底隐藏条件文本；`scripts/scan-untranslated.mjs` 增量扫描改读 `data/site-settings.json` 消除已翻译集合（如西千叶站周边）的误报；并修复 `scripts/submissions-core.mjs` 双语对象写入、`scripts/pull-submissions.mjs` 逐条落盘防重复、`scripts/exif.mjs` IFD0 时间兜底、`scripts/image-derivatives.mjs` HEIC 兜底与原子落盘、`scripts/export-tables.mjs` 东京时区与跨路径入口、`scripts/google-auth.mjs` 安全打开浏览器与最新 token 合并。

## 2026-12-18（Antigravity）第 2 批体检修复：本地编辑器防丢修改与本机后端加固（v861）

- 修复本地编辑器 3 个高危预览与媒体 Bug（`editor.js`、`js/editor/preview.mjs`、`js/editor/flow-units.mjs`、`scripts/editor-api/media-weather.mjs`）：预览区删除图片改为调用 `/api/delete-image` 真删原图与缩略图并同步清理 `blocks`（且禁止删封面主图和最后一张图）；气泡修改补充图时间改为正确读写 `timeOverride`/`photoTime`；载入图片补齐 `showBorder` 恢复 17 条插图无描边状态；上传新图自动追加进已有 `blocks` 防止公开详情页漏图。
- 补齐未保存保护与编辑器子模块隐患（`editor.js`、`js/editor-translate.mjs`、`scripts/translate-gemini.mjs`、`js/editor/theme-editor.mjs`、`js/editor/texts-editor.mjs`、`js/editor/area-levels.mjs`、`js/editor/inbox.mjs`）：切换标点/集合（修正 `editor.editingId` 笔误）、拖动/定位/重置坐标、保存失败、上传/删图/改分类、获取天气全链路守住未保存修改；Gemini 翻译增加切标点防串台、漏返键防清空原文及 60s 超时；视觉设定保留未渲染字段不再重置 `idWeight`；文案编辑保留自定义分类简介；地址数据加载完毕自动重填未改动记录；投稿收件箱缩略图去重并限并发为 4。
- 加固本机后端与基础工具（`server.js`、`scripts/editor-api.mjs`、`scripts/editor-api/*.mjs`、`scripts/weather.mjs`、`scripts/build-umbrellas.mjs`）：POST 请求体改用 `Buffer.concat` 彻底杜绝大中文快照跨分片乱码，增加本机 `Origin`/`Sec-Fetch-Site` 防护、异常 URL 容错、413 超限响应与大小写不敏感 `Content-Type`；设置类写入串行队列与原子落盘、全库 ID 查重、严格路径前缀校验、`deleteImage` 禁止删 `record.json`、投稿对账兼容已移分类与已隐藏记录；天气抓取改 `timezone=auto` 适配海外记录并加 20s 超时；`build-umbrellas.mjs` 保留 `sourceIndex` 并修正 `approxZoom: null` 误转 0。版本号升至 `v861`。

## 2026-12-18（Antigravity）第 1 批体检修复：公开前台搜索/筛选/滚动/统计/PWA 与动画稳定性（v860）

- 修复搜索弹窗 3 项 Bug（`js/search-popover.mjs`、`app.js`）：点搜索结果直接走 `selectUmbrella` 不再提前飞到 18 级导致退出详情缩不回原视野；索引 `blocks` 全量日/英正文解决 42 条英文段落搜不到问题；结果圆点改读实时 `MARKER_SETTINGS` 配色并补齐自拍拍摄日期；手机端放行 `.map-search-results` 滑动（欢迎页保持禁止滑动）。
- 修复筛选/详情/统计/缓存核心隐患：`filteredUmbrellas()` 纳入 `markerFilter` 使随机/最近按钮与计数同步（点搜索/档案卡跳转隐藏类会自动打开筛选）；`js/stats.mjs` 修正多把伞第 2 把显式状态被覆盖（如 `IMG_8476` 的 `unfastened`）及 `Unknown`/新类型排序；`sw.js` 支持 GitHub Pages 子路径首页网络优先并放行跨站请求与视频 Range 请求；`js/focus-content.mjs` 清理过期滚动判断选择器；`js/archive.mjs` 统一有文字角标并修复投稿统计切语言简介不刷新。
- 修复交互稳定性与性能：`js/marker-icons.mjs` 缓存配置快照且不再把过渡动画中间帧无限写入 `markerIconCache`；`js/geo-navigation.mjs` 使 1.6s 进站缩放可随时打断、样式未变时不每帧调 `map.setOptions`、修复欢迎页定位竞态；`js/lightbox.mjs` 清理 `transitionend` 监听、防连按两下 Esc 关详情并支持视频滚动恢复；`js/focus-sheet.mjs` 可取消退出定时器；地图点标点时跳过隐藏档案页重画（切到档案页再按需渲染）；并修 `app.js` 悬停防复活、弹窗自动收起、`hasCoordinates` 严谨校验、同坐标聚合点击缩放与桌面/手机 About 窗口切换。版本号升至 `v860`。

## 2026-12-18（Antigravity）修复自拍标点添加正文段落后地图未变深红色的 Bug（v859）

- 根因定位：`js/marker-icons.mjs` 中 `markerCategory()` 对自拍观察标点（`own`）沿用早期仅检查「标题（`itemHasTitle`）」的旧规则，未检查正文段落，导致 `IMG_6931`、`IMG_0162` 这类有文字段落但没填标题的标点仍显示普通红色。
- 根因修复：调整 `js/marker-icons.mjs` 的 `markerCategory()` 为「有标题或有正文（段落/对话，日/英任一语言非空）」即显示深红（`own-title` / `観察・小文`），同步升级 `itemHasStory()` 直接检查 `blocks` 避免仅填英文段落时漏判；前端缓存版本号升至 `v859`（`index.html`、`app.js`、`sw.js`），未改动任何真实伞记录与照片。

## 2026-12-17（Antigravity）修复书籍选片台补充图置入 InDesign 错位重复 Bug（`_2` 起编与 `_1` 起编不一致）

- 根因定位：全量导出脚本 `scripts/export-book.mjs` 一直按 `_1 / _2 / _3 / _4` 给补充图编号（iCloud `book-export/images/` 中全部 79 个多图文件夹均按 `_1` 起编），而 `scripts/book-api.mjs` 此前误照旧注释从 `extraK = 2` 起编，且同名文件已存在就直接复用，导致置入「补充 4/12」时错用了旧的 `_4`（实际是第 5 张），置入「补充 5/12」时又新建了重复的 `_5`，造成 4 和 5 导出来完全一样。
- 根因修复：将 `scripts/book-api.mjs` 两处 `extraK` 统一改为 `1` 并同步更正 `scripts/export-book.mjs` 注释；`book-studio/app.js` 置入请求新增显式传入 `mediaSource` + `mediaFile` 精准匹配原图；新增 `data/.book-export-manifest.json`（已加入 `.gitignore`）与置入前内容比对防错图机制，即便将来在编辑器里删改或调换补充图顺序，置入时也能自动刷新不会误用旧缓存图。
- 全库核查 `book-export/images/` 195 个文件夹确认仅有 `IMG_8618` 产生了 1 张多余重复导出图 `IMG_8618_5.jpeg`（与 `_4` 完全一致），已核验哈希后清理；重启本地 `server.js` 生效（原图与网站记录均未动）。

## 2026-12-17（Antigravity）修复编辑器预览封面信息黑字 Bug，并升级本地翻译支持中文同时翻成日语与英语（v858）

- 根因修复编辑器左侧预览封面叠加层（`.editor-preview-cover-overlay`）右侧信息值变黑的问题：此前 `v850` 去掉 `!important` 后，公用样式 `.focus-info-value p`（权重 `0,1,1`）覆盖了 `.editor-preview-cover-overlay *`（权重 `0,1,0`），叠加 `.editor-preview` 浅色 `--ink` 导致文字与天气连接线变黑；现直接在 `.editor-preview-cover-overlay` 覆写 `--ink: #ffffff` / `--muted: #ffffff`，并把废弃的 `.item-detail` 选择器替换为真实的 `.focus-info-*` / `.focus-weather` / `.fw-axis` 选择器，零 `!important` 实现封面信息与天气轴全白统一。
- 升级本地编辑器 Gemini 翻译（`js/editor-translate.mjs`、`scripts/translate-gemini.mjs`、`styles/editor/05-translate-modal.css`、`editor.js`）：所有双语字段（标题、正文段落、对话台词、集合名称）现在支持自动识别中文（含混有片假名店名的中文）并**一次生成「日本語」与「English」两份译文**；若中文写在 `Ja` 栏且英文早已填好，仍会自动补翻日语；若 `Ja` 为空仅填了英文，也会反翻日语；同时对纯汉字正规日语（如 `閉店清掃`、`初回記録`）由 Gemini 自动判定 `unchanged: true` 跳过不误改。
- 翻译确认弹窗新增 `→ 日本語` / `→ English` 语言标签与数量统计（日语输入框关闭英文拼写检查红线），前端版本号升至 `v858`（`index.html`、`app.js`、`sw.js`）并重启本地 `server.js` 生效；未改动任何真实标点记录数据。

## 2026-12-17（Antigravity）书籍选片台接入 `010-Photos/origin` 多角度原片、新增来源标记与上下/左右循环切图

- 新建 `scripts/book-origin.mjs` 并在 `server.js` 新增仅本机可访问的只读代理 `GET /api/book/origin-media`（按需缓存 `.webp` 缩略图与预览图，路径严格防穿越）；以「编号 + EXIF 拍摄时间 + 特殊后缀」双重规则将 `010-Photos/origin` 中 329 张额外多角度原片关联到 105 把伞（自动去重 212 张已入站图，绝不改动任何网站 `record.json`、`umbrellas.json` 或原片），索引缓存至 `data/.book-origin-index.json`（已加入 `.gitignore`），点选片台顶栏「刷新」可重新扫描。
- 将未自动匹配的 34 张照片安全复制到 `010-Photos/origin-unmatched/`（分为 `01_缺拍摄时间` 8 张、`02_未录入网站` 26 张并附 `未匹配清单.txt`，原 `origin` 文件夹一张未动）；同步打通「一键置入 InDesign（`P` 键）」支持直接将任意原片库照片以高清印刷版置入选中图框，同时 CSV 导出仍只包含网站图片不受污染。
- 在 `book-studio/` 中清晰区分网站图与原片库：新增冷青色变量 `--bs-origin`、右侧标题旁 `+N 原片` 虚线徽章、舞台左下角来源与序号浮标、右侧竖列缩略条「原片」分隔线与右上角标识点；快捷键重构为 `←`/`→`（`A`/`D`）循环切换标点、`↑`/`↓`（`W`/`S`）循环切换当前标点内不同图片并自动预加载相邻图，重启本地 `server.js` 生效。

## 2026-12-16（Antigravity）书籍选片台新增「一键置入 InDesign 选中图片框」功能与 `P` 快捷键

- 在 `scripts/book-api.mjs` 新增仅本机可用的 `/api/book/place-in-indesign` 接口：自动复用或生成高清印刷图到 `book-export/images/<ID>/`（含 `.webp`/`.heic` 自动转正方向 `.jpg`），通过 AppleScript 桥接本机运行中的 Adobe InDesign 将当前主图或补充图置入所选图片框（兼容黑箭头选框与白箭头选框内图片，置入后保持图片框选中便于连续试换图，并打包为单步 `Cmd+Z` 撤销）。
- 支持 4 种置入适配方式（`铺满画框` / `完整显示` / `保持原适配` / `框随图变`，自动记住上次选择）与「置入后切回 InDesign」开关（开启时自动激活 InDesign 前台并触发 macOS 右上角系统轻提示显示置入页码与文件名）；未选框、选文本框、选编组、选多个对象或视频附件均给中文友好拦截提示。
- 在 `book-studio/` 右侧星级栏下方新增置入操作条（Lucide `image-plus` 图标，线宽适配 `--icon-stroke`）与全局 `P` 快捷键及浮层说明，新增独立样式表 `book-studio/indesign.css` 保持全部 CSS 单文件严格 <400 行，并重启本地 `server.js` 生效。

## 2026-12-16（Antigravity）新增并重构本地字体对比采样页（不改动正式网站）

- 新增独立本地采样页 `docs/font-preview.html`，按人机交互对比流程拆为「1. 同屏速比（原生/开源明确分组，同句紧邻一屏全看完）」「2. 原位瞬切（键盘 `1–6`/`↑↓` 零延迟切换 + 按住空格闪回现状对比）」「3. 左右双拼（二选一逐行细看）」三个模式，便于在 Mac 与 Windows 1080p 下快速挑选最接近苹果观感的字体。

## 2026-12-16（Antigravity）书籍选片台新增 Like（爱心）标记功能与 `L` 快捷键

- 在 `scripts/book-api.mjs` 扩展 `data/.book-selection.json` 支持 `liked` 布尔字段（完全兼容已有星级记录，只标爱心不标星也会正常持久化保存），导出 CSV 新增 `Like` 列并支持 `onlyLiked`（仅导出 ♥ 喜欢，不限星级）；已重启本地 `server.js` 生效。
- 在 `book-studio/` 右侧详情星级栏旁新增 Lucide `heart` 爱心按钮（线宽适配 `--icon-stroke`），支持点击或按 `L` 键即时切换（快捷键浮层同步补齐说明，输入框与浮层打开时自动屏蔽防误触）；底部缩略图右上角显示小红心角标，顶栏右上角并排显示 `★ / ♥` 实时计数，筛选组新增一键 `♥` 筛选开关。
- 按单文件 <400 行 CSS 规范，将原 `book-studio/components.css` 底部的弹窗/浮层/提示样式拆出至独立 `book-studio/dialogs.css`，在 `tokens.css` 新增浅/深色暖红变量 `--bs-like`。

## 2026-12-16（Antigravity）书籍选片台补充图缩略条改置右侧竖列以消除主图高度跳动

- 将 `book-studio/layout.css` 的补充图缩略条（`.bs-submedia`）由主图下方横条改为舞台右上侧独立竖列（与右侧翻页箭头同中轴线且永不重叠），主图容器 `.bs-media-viewport` 始终占满舞台全高，在有无补充图的记录间切换时主图高度与居中位置保持完全稳定。
- 在 `book-studio/app.js` 切换不同多图记录时自动将补充图竖列复位至顶部，点选同记录内补充图则保持滚动位置。

## 2026-12-16（Antigravity）书籍选片台新增「全部」视图、独立「隐藏」入口与多维筛选排序

- 左上角拆为「全部 / 自己拍 / 投稿」三段式主节点（默认停在「全部」，仅汇总自己拍 + 投稿、绝不含隐藏）与独立虚线边框「隐藏」按钮（Lucide `eye-off` 图标 + 分隔线）；在「全部 / 隐藏」视图下右侧详情新增来源小标，且「全部」下点导出默认仅勾选自己拍 + 投稿、不勾隐藏。
- 顶栏中间重构为 4 枚统一筛选胶囊（时间 / 地点 / 分类 / 星级，均使用原生 Popover 浮层与交叉筛选实时计数）+ 1 枚独立排序组合胶囊（支持按时间 / 地点 / 分类 / 星级升降序切换）；时间按年份分组支持整年/月份多选、地点按数量排序并支持搜索、分类按大组支持组选/单选，切节点自动清理不兼容筛选项，打开浮层时自动暂停选片快捷键避免误触。
- 新增独立样式表 `book-studio/filters.css`（全套选片台 CSS 单文件均严格控制在 400 行内），清理 `layout.css` 旧 `.bs-select`/`.bs-sort-dir` 规则，并顺手根因修复 `book-studio` 中多个 `[hidden]` 按钮（重置、清空星级、补充图条、正文块）被 `display: flex` 盖住无法隐藏的问题；所有真实伞记录、照片与已标星数据均未动。

## 2026-12-16（Antigravity）本地工作台互换「书籍选片」与「文案编辑」并区分外链入口样式（v857）

- 将本地工作台中的「书籍选片」与「文案编辑」位置互换：8 个站内抽屉工具组成整齐的 4×2 网格，「书籍选片」独占底部整行并加顶部分割线与低饱和深底状态以区别于站内面板按钮。
- 在「书籍选片」右侧新增 Lucide `external-link` 外部跳转小图标（线宽绑定 `var(--icon-stroke, 1.7)`，悬停时微动加深），方便一眼识别为新标签页跳转入口；前端版本号升至 `v857`。

## 2026-12-14（Antigravity）新增全链路 HEIC/HEIF 自动转 JPG 并完整保留 EXIF（v856）

- 在 `scripts/image-derivatives.mjs` 新增基于 macOS 原生 `sips` 的 `convertHeicBufferToJpg` / `normalizeUploadedImage`，无新增 npm 依赖，转换后完整保留原始 GPS 坐标、拍摄时间与方向标签。
- 全链路接入 4 个入口：新建标点（`scripts/editor-api/records.mjs`）、上传补充图（`scripts/editor-api/media-weather.mjs`）、投稿收件箱预览与读 EXIF（`scripts/editor-api/submissions.mjs`、`js/editor/inbox.mjs`）以及收件箱/CLI 导入投稿（`scripts/submissions-core.mjs`、`scripts/pull-submissions.mjs`，顺手补齐了导入投稿时自动写入照片 EXIF 坐标与拍摄时间）。
- 放开 `editor.js` / `js/editor/create-dialog.mjs` 的 `.heic` / `.heif` 文件选择并补齐转换提示；在 `scripts/maintenance.test.mjs` 新增端到端自动测试；同步更新 `docs/投稿导入-使用说明.md`、`docs/未来可能需要注意的事.md`（划掉已完成的 HEIC 项并更新天气图标现状），前端版本号升至 `v856` 并重启本地服务。

## 2026-12-14（Antigravity）清理过期缓存与历史归档并翻新全套说明文档

- 删除已无用的旧 AI 工具隐藏目录与临时缓存（`.codebuddy/`、`.workbuddy/`、`.impeccable/`、`.claude/settings.local.json`），以及 `docs/归档/` 中已完成整改的旧体检报告（`AUDIT_REPORT-2026-12-02.md`）和 10 月集合功能临时设计草稿（`superpowers-2026-10-03/`）。
- 翻新重写严重过期的 `README.md`、`docs/更新操作手册.md` 与 `docs/开发与上线流程.md`，修正 `docs/未来可能需要注意的事.md`、`AGENTS.md` 与 `.gitignore` 中的旧文件路径与目录说明（保留 3 行路标 `CLAUDE.md` 与所有真实数据/本地回收站未动）。

## 2026-12-13（Antigravity）第二轮模块瘦身与全站 CSS 死规则/重复代码清理（v853 → v855）

- **阶段 1（`v853`）本地后台 `editor.js` 再瘦身（3,489 → 2,551 行）**：拆出 3 个模块至 `js/editor/`（`create-dialog.mjs` 新建标点弹窗、`preview.mjs` 详情实时预览与行内编辑、`flow-units.mjs` 图文流与伞明细），仅限本机编辑模式、不进上线白名单。
- **阶段 2 本地后端 `scripts/editor-api.mjs` 拆模块（1,510 → 131 行）**：按接口职责拆分为 `scripts/editor-api/` 下 5 个子模块（`shared.mjs`、`media-weather.mjs`、`records.mjs`、`settings.mjs`、`submissions.mjs`），同步更新 `scripts/maintenance.test.mjs` 的临时测试夹具，并重启本地 `server.js` 生效。
- **阶段 3（`v854`）前台 `app.js` 再瘦身（4,592 → 3,451 行）**：拆出 `js/topbar-about.mjs`（顶栏折叠、汉堡菜单、日英切换、欢迎页文案、About 弹窗、深浅色切换）与 `js/geo-navigation.mjs`（开站定位、回到我的位置、最近伞/随机伞导航、底图切换），同步登记上线白名单 `scripts/public-files.cjs`（36 项公开文件）与离线缓存 `sw.js`。
- **阶段 4（`v855`）全站 11 份 CSS 深度清理（15,558 → 15,182 行，净减 376 行）**：逐条核对 HTML/JS 动态类名，删除已废弃选择器、无用 `@keyframes locate-spin` 及跨文件重复覆盖（前台 5 份 -55 行，后台 4 份 -321 行）；全站仅保留 4 处覆盖 Google Maps 第三方注入样式的 `!important`。前端版本号升至 `v855`。
- **阶段 5 归档历史记录**：将 `修改记录.md` 中 2026-12-06 之前（2026-12-01～12-05，860 行）的历史条目完整移入 `docs/修改记录-归档.md`，根目录 `修改记录.md` 瘦身至 200 行；真源记录与照片均未改动。

## 2026-12-13（Antigravity）修复筛选气泡首次点击偏移及手机局域网白名单热更新（v852）

- 修复顶栏 3 个毛玻璃气泡面板（`#map-filter-panel`、`#map-search-popover`、`#view-tabs`）在 `@starting-style` 入场 `scale(0.95)` 阶段误用 `getBoundingClientRect()` 测量宽度导致位置偏斜、首次点击筛选图标发生位移的问题，改为读取不受缩放影响的 `offsetWidth`（`app.js`、`js/search-popover.mjs`）；点击筛选项时改为原地切换 `.is-on` 类名避免重建 DOM；清理 `styles/03-archive-about.css` 中已废弃的手机端 `.map-filter-panel` 下滑旧动画。
- 修复 `server.js` 仅在启动时缓存 `scripts/public-files.cjs` 导致拆分新增公开模块后手机局域网预览返回 `403` 卡在欢迎页的问题，改为监听文件修改时间自动热刷新白名单并重启本地服务；前端版本号升至 `v852`。

## 2026-12-13（Antigravity）从源头清理全站 CSS `!important` 与废弃重复规则（v850 → v851）

- **后台样式清理（`v850`）**：清理 `styles/editor/01~04*.css` 中早期顶部/右侧工具栏残留死规则（净删约 210 行），理顺底部悬浮 Dock、抽屉与预览面板的选择器层级，**189 处 `!important` 全部清零**（顺带修复了表单输入框 `:focus` 高亮被旧 `!important` 盖住的问题）。
- **前台样式清理（`v851`）**：在 `styles/01~05*.css` 中合并删除重复的无描边插画规则（`.focus-photo.is-borderless`）、重复的旧聚焦关闭按钮与废弃 `:focus-visible` 规则，理顺无障碍减动效/降透明查询与媒体断点顺序；**83 处前台 `!important` 清理掉 79 处**，仅保留 4 处覆盖 Google Maps 第三方注入样式（`.gm-style [role="button"]`）并补充同行注释。
- 全站 11 份样式表累计净减 244 行，总计 **272 处实质 `!important` 降至 4 处**；前端版本号同步升至 `v851`。

## 2026-12-13（Antigravity）修复 5 项小隐患：撤回接口、离线缓存、版本参数与表格去重（v849）

- 修复 `js/editor/edit-history.mjs` 撤回缺路径隐藏记录时误用 `GET fetch("/api/hidden-list")` 触发 405 的 Bug，改为 `apiPost("/api/hidden-list", {})`。
- 补齐 `sw.js` 离线缓存清单（补入 `data/site-settings.json`、`data/marker-settings.json`、`data/theme.json`），增加 `response.ok` 判断防止缓存错误响应，并为离线回退查询加上 `{ ignoreSearch: true }` 以正确匹配带 `?v=` 的静态资源。
- 统一陈旧缓存参数：将 `app.js` 里停留在 `v=808` 的两份后台 CSS 同步到 `v=849`，清掉 `app.js` / `editor.js` / `js/editor/*.mjs` 内部模块引用的旧 `?v=510`、`?v=517` 尾缀。
- `scripts/export-tables.mjs` 改为直接复用 `js/record-format.mjs`、`js/contributed-archive.mjs` 与 `js/ui-constants.mjs` 的纯函数，消除重复格式化代码（导出 CSV 逐字节一致）；同步更新 `AGENTS.md` 中的最新目录结构与版本号规范，前端版本号升至 `v849`。

## 2026-12-13（Antigravity）分三阶段拆分精简 `editor.js` 与 `app.js` 模块结构（v846 → v848）

- **阶段 1（`v846`）拆分本地后台 `editor.js`（5,853 行 → 3,489 行）**：将 9 个独立抽屉/弹窗与辅助功能拆入 `js/editor/`（`texts-editor.mjs` 文案编辑、`theme-editor.mjs` 视觉设定、`marker-editor.mjs` 标点样式、`inbox.mjs` 投稿收件箱、`hidden-panel.mjs` 已隐藏面板、`edit-history.mjs` 修改记录与撤销、`crop-modal.mjs` 裁图弹窗、`dialogue-modal.mjs` 对话弹窗、`area-levels.mjs` 日本地址级联）；同步更新 `server.js` 热重载监听、`scripts/editor-ux.test.mjs` 与 `scripts/maintenance.test.mjs`（确认局域网与线上仍严格屏蔽 `js/editor/`）。
- **阶段 2（`v847`）拆分前台 `app.js` 外围数据与绘制模块（7,154 行 → 5,678 行）**：抽出 `js/data-loaders.mjs`（记录/配置读取与清洗）、`js/marker-icons.mjs`（标点 SVG 绘制与状态外观）、`js/map-styles.mjs`（底图样式与图层筛选规则）、`js/contributed-archive.mjs`（投稿归档分组与总览表）。
- **阶段 3（`v848`）拆分前台 `app.js` 详情内容与大图灯箱（5,678 行 → 4,589 行）**：抽出 `js/focus-content.mjs`（详情页头部、信息卡、图文正文与裁图样式）和 `js/lightbox.mjs`（大图放大、切换、缩放与缩略图条）；地图核心与聚焦动画保留在 `app.js` 未强拆。同步登记上线白名单 `scripts/public-files.cjs` 与离线缓存 `sw.js`，全站前端版本号升至 `v848`。

## 2026-12-12（Antigravity）新增本地独立「书籍选片工作台」与精简 InDesign CSV 导出（v845）

- 新增独立本地页面 `book-studio/`（`index.html`、`tokens.css`、`layout.css`、`components.css`、`app.js`，未进发布白名单、绝不上线）与独立本地后台 `scripts/book-api.mjs`；在 `server.js` 挂载 `/book-studio/` 与 `/api/book/*`（仅 `127.0.0.1` 本机开放），在 `sw.js` 跳过其缓存。
- 选片台支持「自己拍 / 投稿 / 隐藏」三个独立节点隔离查看与计数，支持按时间 / 地点 / 分类正倒序、星级筛选、查看完整伞资料与切换补充图/插画/视频；快捷键支持方向键 / `WASD` 切图、`Space` 三星循环、`C` 清空、`1~3` 直设星级；选片数据独立存至本机 `data/.book-selection.json`（已加 `.gitignore`，不改任何 `record.json`）。
- 导出链路打通精简版方案 A：一键导出到 iCloud `book-export/selected/<日期_vN>/`，默认只生成「勾选节点对应 CSV + 1 份 `index.csv`」（可选附带三份目录），复用共享 `images/` 与 `thumbs/`、保留 UTF-16LE 与 Windows 相对路径及 `{{PAGE:ID}}` 自动页码标记。
- 在本地编辑器的「本地工作台」新增 Lucide `book-open`「书籍选片」快捷跳转按钮（线宽绑定 `var(--icon-stroke, 1.7)`）；前端版本号升至 `v845`。

## 2026-12-12（Antigravity）收尾优化：源头修正对话翻译指令并补齐坐标复位闭环（v844）

- 在 `scripts/translate-gemini.mjs` 从源头明确 `mode='dialogue'` 提示词：仅当原文带 `投稿者：/編者：` 时保留 `Sender:/Editor:`，单行台词不自行添加前缀。
- 在 `editor.js` 的「复位坐标」按钮同步清理 `state.pendingCoords[state.editingId]` 并重绘地图标点，与拖动暂存坐标形成完整闭环；前端版本号升至 `v844`。

## 2026-12-12（Antigravity）修复编辑模式下拖动标点后移动地图标点弹回原位的 Bug（v843）

- 排查发现 `app.js` 的 `renderMapMarkers` 每次地图重绘时只读取已保存的 `item.coordinates`，忽略了编辑模式暂存的新坐标 `state.pendingCoords[item.id]`，导致拖动标点未保存时一移动/缩放地图就被拉回原位。
- 已在 `renderMapMarkers` 优先使用 `(state.editMode && state.pendingCoords[item.id]) || item.coordinates`，方便长距离分步拖动标点；前端版本号升至 `v843`。

## 2026-12-12（Antigravity）修复翻译对照弹窗透明看不清及对话前缀重复问题（v842）

- 排查发现 `--paper` 在主题中为 `transparent`，导致 `.ed-translate-modal`、译文输入框及主按钮文字变透明；已在 `styles/editor/05-translate-modal.css` 改为高对比度不透明白底（`rgba(255,255,255,0.97)` / `#ffffff`）与清晰卡片底色 `#f7f7f5`。
- 在 `scripts/translate-gemini.mjs` 修正单条对话行翻译时多余的 `Sender:` / `Editor:` 前缀，避免与编辑器自带说话人字段重复；前端版本号升至 `v842`。

## 2026-12-12（Antigravity）本地编辑模式接入 Gemini 一键翻译与对照确认弹窗（v841）

- 新增本机翻译后台模块 `scripts/translate-gemini.mjs` 并在 `scripts/editor-api.mjs` 挂载 `/api/translate`：读取根目录 `.env` 中的 `GEMINI_API_KEY`，自动载入 `docs/翻译对照表.md` 与项目地址罗马字/对话规则，并对结果执行去音调符号、东京 `Ward → City` 与空格清理兜底。
- 新增前端翻译交互模块 `js/editor-translate.mjs` 与独立样式 `styles/editor/05-translate-modal.css`，并在 `editor.js` 编辑页右上角圆形按钮排接入 Lucide `languages` 图标按钮（覆盖单条记录编辑页与手动聚合标点编辑页，图标线宽绑定 `var(--icon-stroke, 1.7)`）。
- 点击后展示按钮旋转脉冲与底部「正在请求 Gemini 翻译…」动态提示，仅翻译未到位字段（已填英文不动，`submitter` 默认不随一键全部覆盖），翻完弹出「原文 → 可编辑译文」对照窗，支持单条微调应用与一键应用全部；全站前端版本号升至 `v841`。

## 2026-12-12（Antigravity）投稿箱接入 Google 服务账号永久授权支持

- 升级 `scripts/google-auth.mjs` 与 `scripts/submissions-core.mjs`：优先读取 `scripts/google-service-account.json`（Google 服务账号私钥，永久有效、告别 OAuth 测试态 7 天过期），未配置时自动回退旧 OAuth 流程；补齐表格/Drive 文件夹未共享给服务账号时的中文友好报错提示，并让 `npm run submissions:auth` 真正校验令牌可用性。
- 将 `scripts/google-service-account.json` 加入 `.gitignore` 防止误传仓库，同步更新 `docs/投稿导入-使用说明.md`（纯本机工具改动，前端版本号维持 `v840`）。

## 2026-12-11（Antigravity）单向收缩图例动效、手机端底部三件套齐平并缩小 GPS 箭头（v840）

- 标点色系轻提示收缩动效（`js/map-legend-hint.mjs`）由两边向中间收拢改为单向收卷（文字与彩点柔和淡出）：桌面端从右端向左收缩至胶囊最左端聚成圆点再飞入 Filter，手机端从顶部向下收缩至竖条最下端聚成圆点再向上弧线飞入 Filter。
- 手机端右下角 GPS 箭头与计数比例调和（`styles/01-base-welcome-map.css`）：保持无底色轻盈质感，将 `.locate-ico` 缩至 `17×17px`（通过伪元素保留大触控热区，线宽继续绑定 `var(--icon-stroke, 1.7)`），计数文字微调至 `12px`。
- 手机端 `.map-toast` 定位提示改为贴底齐平（`≤560px` 为 `bottom: 28px; left: calc(50% - 15px)`，`561–820px` 为 `bottom: 34px; left: calc(50% - 21px)`），底边与左侧旋转图例条及右下 `186 item` 三者齐平，并在两者空隙中左右视觉居中。前端版本号升至 `v840`。

## 2026-12-11（Antigravity）手机端左侧图例改为顺时针从上往下读，并统一瘦身全站轻提示弹窗（v839）

- 手机端左侧标点色系轻提示（`styles/06-map-legend-hint.css`）由逆时针 `-90°` 改为顺时针 `+90°`（`rotate(90deg) translateX(-100%)`），整体从上往下阅读（`観察 → 投稿 → 集合`），底边仍与右下角 `186 item` 齐平，折叠与起飞动画兼容无异常。
- 统一瘦身全站同类轻提示弹窗：
  - 公开站 `.map-toast`（`styles/01-base-welcome-map.css`）收紧字号、内边距与圆角（桌面端 `12px / 6px 16px` 置于底中图例上方 `bottom: 100px`；手机端 `11px / 6px 14px / max-width: calc(100vw - 124px)` 底部居中、清晰避开左侧图例与右下定位/计数按钮），并加入 `text-wrap: balance` 与减少动态效果兜底。
  - 开站定位提示 `flashEntryNotice()`（`app.js`）由硬拼日英两行改为跟随当前界面语言单行显示，与定位失败提示保持一致。
  - 本机编辑态 `.editor-toast`（`styles/editor/01-toolbar-forms.css`）同步收紧至相同紧凑比例（`12px / 6px 15px`）。前端版本号升至 `v839`。

## 2026-12-11（Antigravity）手机端标点色系轻提示改为左侧旋转 90° 竖条并底部对齐计数（v838）

- 手机端（≤820px）标点色系轻提示（`styles/06-map-legend-hint.css`、`js/map-legend-hint.mjs`）改为逆时针旋转 90° 贴左侧边缘（≤560px 为 `left: 14px; bottom: 28px`，561–820px 为 `left: 16px; bottom: 34px`），底边与右下角 `186 item`（`.map-toolbar`）底边严格齐平。
- 适配旋转元素折叠坐标：`js/map-legend-hint.mjs` 改用元素未旋转本地宽高（`offsetWidth`/`offsetHeight`）计算 `clip-path` 收拢成圆点的尺寸，并优化左侧边起飞飞向顶栏筛选按钮的微弧轨迹。前端版本号升至 `v838`。

## 2026-12-11（Antigravity）统一手机端图例为横向胶囊并补回深色模式圆点细白边（v837）

- 手机端（≤820px）标点色系轻提示（`styles/06-map-legend-hint.css`、`js/map-legend-hint.mjs`）取消左下角三行竖排，改为与桌面端统一的底中单行横向胶囊（窄屏适度紧凑并在 ≤560px 对齐距底 64px 的定位图标中心，375px 英文也不换行、不撞右下角按钮），并简化了起飞动画坐标逻辑。
- 圆点边缘线改为按主题区分：浅色模式保持纯色无白边，深色模式恢复细白外描边（`0 0 0 1px rgba(255, 255, 255, 0.36)`），确保炭黑「集合」圆点在深色毛玻璃上清晰可辨。前端版本号升至 `v837`。

## 2026-12-11（Antigravity）微调桌面端标点色系轻提示位置、圆点样式与悬停透出效果（v836）

- 桌面端色系轻提示（`styles/06-map-legend-hint.css`、`js/map-legend-hint.mjs`）垂直中心对齐到右下角定位图标（`#locate-me`）中心（距底 70px），同步更新退标点复现动画基准位移，保证无缝起飞不跳动。
- 拉大圆点间距（`3px → 5px`，同步微调组内与组间间距），并去掉圆点浅色/深色模式下的白色外框/内描边，仅保留纯色主点。
- 新增桌面端悬停透出效果：在保持 `pointer-events: none` 完全穿透不阻挡地图操作的前提下，通过轻量指针坐标命中检测在鼠标滑过图例条时将其柔和淡化至 `opacity: 0.28`，移开恢复，收拢动画或淡出后自动解绑监听。前端版本号升至 `v836`。

## 2026-12-11（Antigravity）新增地图初访色系轻提示与首次退标点收纳进筛选按钮动效（v835）

- 新增标点色系轻提示条（`styles/06-map-legend-hint.css`、`js/map-legend-hint.mjs`）：进站进入地图后自动浮现，按当前标点配色实时显示「●● 観察 / ●●● 投稿 / ● 集合」（英文「Fieldwork / Contributed / Group」）；桌面端居中贴底横排（本机预览自动避让底部编辑模式圆钮），手机端（≤820px）改为左下角三行竖排；全程完全穿透不阻断地图操作，进入详情页、切换视图或进入编辑模式时自动隐藏。
- 首次退出标点收纳动效：仅在访客第一次真正退出详情页回到地图时触发（详情页内连点随机/最寄りへ或搜伞直切、以及从详情页直切 Archive/About 均不误触发），底条从容折叠成圆点并沿微弧飞入顶栏「絞り込み / Filter」按钮，按钮保持原样外观轻弹接住后消失；提前手动点开筛选则缓慢淡出并结束引导；每次新访问仅演一次、刷新重置，并兼容系统减少动态效果。
- 同步登记新样式/脚本到 `index.html`、`app.js`、`sw.js`、`server.js` 与 `scripts/public-files.cjs`，前端版本号升至 `v835`。

## 2026-12-11（Antigravity）清理旧版图例/列表/工具栏死代码并统一全站悬停提示双语（v834）

- 清理旧残留代码：删掉 About 页已废弃的 `renderLegend()`、旧左侧列表残留的 7 个无效页面查询与 5 个无用函数、旧 Archive 标题切换残留（`syncArchiveScope`）、`js/focus-sheet.mjs` 中约 100 行旧列表下拉关闭手势、`js/ui-constants.mjs` 中 21 条无用旧文案，以及 5 个 CSS 文件共约 274 行死样式（含修复 `styles/01-base-welcome-map.css` 一处残缺注释，并给 `#map-layer-tools` 暂存容器加 `hidden`）。
- 修复搜索气泡语言 Bug：将 `js/search-popover.mjs` 拼写错误的 `state.language` 改为 `state.lang`，日文模式下搜索框提示字、空结果提示与清空按钮提示现可正常跟随日/英切换。
- 统一全站悬停小标签（Tooltip）：去掉顶栏/详情页已有明确文字按钮的多余原生小标签（根治搜索按钮悬停显示旧日文「リストを開く」的问题）；为纯图标及功能不直观的公开按钮（深浅色切换、定位、数量重置、搜索清空、详情抽屉/关闭/放大、Archive 卡片角标）补齐日/英双语提示，去掉统计表头 `IMG` 的中文提示；地图标点与聚合提示保持原样。全站版本号升至 `v834`。

## 2026-12-06（Antigravity）统一编辑模式左右面板与顶部胶囊栏对齐（v833）

- 将 `styles/editor/04-cards-dock.css` 中控制编辑模式左右面板边距的 `--editor-panel-inset-x` 从固定范围 `clamp(12px, 4vw, 42px)` 改为直接复用顶部胶囊栏的边距变量 `var(--topbar-inset-x, clamp(12px, 4vw, 42px))`，让左右所有编辑面板在不同屏幕宽度下都与顶栏左右边缘严格对齐，全站版本号升至 `v833`。

## 2026-12-06（Codex）修复发布打包、局域网预览、集合保存和自动刷新（v824）

- GitHub Pages 按现在的 `js/`、`styles/` 目录打包。上传前检查首页、前端模块、离线缓存清单和记录媒体引用，发布流程也会先跑自动测试。
- 手机同 Wi-Fi 预览复用发布的公开文件清单。本机仍可使用编辑器。修正开发服务监听整个 `js/` 目录时遇到文件变更会退出的问题。
- 批量修改地图集合时，先核对整批记录再写入。遇到替换或重建失败会恢复已修改的记录，同一服务里的记录写入按顺序处理。
- 隔离验证覆盖路径缺失、局域网权限、真实文件变更、批量写入失败恢复及重叠保存。用全部 186 条公开记录跑过构建和发布包检查。

## 2026-12-06（Antigravity）清理本机编辑器 CSS 中 87 条已废弃死样式规则

- 安全删除 `styles/editor/` 4 个样式文件中无任何 HTML/JS 引用的 87 条死样式规则（共净删 628 行：`01-toolbar-forms.css` -242 行、`02-panels-preview.css` -295 行、`03-layout-skeleton.css` -75 行、`04-cards-dock.css` -16 行），68 项单元测试全部通过。

## 2026-12-06（Antigravity）删除 filebox/hidden/ 下 3 条 TEMP_TEST 测试记录

- 删除 `filebox/hidden/` 中的 3 个测试目录（`TEMP_TEST_IMG_8618`、`TEMP_TEST_IMG_8622`、`TEMP_TEST_LYUCHEN_1`，共 56 个文件），其余 6 条真实隐藏记录完整保留。

## 2026-12-06（Antigravity）清理 js/archive.mjs 中 6 个未使用的导入（v832）

- 移除 `js/archive.mjs` 顶部未使用的 6 个 `./record-format.mjs` 导入，仅保留 `escapeHtml`、`groupByPlace`、`sortByTime`，全站版本号升至 `v832`。

## 2026-12-06（Antigravity）清理旧列表面板的 25 条 CSS 死样式与无用函数 formatListDate（v831）

- 删除 `styles/01-base-welcome-map.css`（18 条，-141 行）与 `styles/03-archive-about.css`（7 条，-42 行）中已废弃的 `.side-panel`、`.panel-heading`、`.search-shell`、`.location-button`、`.location-meta*` 等死样式规则。
- 删除 `app.js` 中不再被调用的 `formatListDate` 函数，全站版本号升至 `v831`。

## 2026-12-06（Antigravity）移除已废弃的地图「展开列表」面板与渲染死代码（v830）

- 确认地图左侧滑出的旧版「展开列表」已改为顶部气泡搜索功能，删除 `index.html` 中 27 行 `<aside id="list-panel">` 与 `app.js` 中不再使用的 `renderList`、`filterListItems`、`sortListItems`（每次渲染省去 186 个隐藏列表项 DOM 构建），同步移除 `AGENTS.md` 中的过时提醒，全站版本号升至 `v830`。

## 2026-12-06（Antigravity）修复 js/archive.mjs 漏导入 UI_TEXT 与 splitTextParagraphs（v829）

- 定位根因：`js/archive.mjs` 拆出时漏从 `js/ui-constants.mjs` 导入 `UI_TEXT` 和 `splitTextParagraphs`，导致 `init()` 首次 `render()` 抛错中断，进而引发地图未初始化、卫星按钮失效与档案页空白。
- 补齐 `import { UI_TEXT, splitTextParagraphs } from "./ui-constants.mjs"`，全站版本号升至 `v829`。

## 2026-12-06（Antigravity）从 app.js 拆出 Archive 档案页渲染模块 js/archive.mjs（v828）

- 将 `app.js` 中 33 个 Archive 档案页分组、卡片、Place 树折叠与移动端分组渲染函数（约 830 行）拆出为独立模块 `js/archive.mjs`，`app.js` 从 8,241 行降至 7,440 行；同步更新 `sw.js` 离线缓存与 `scripts/public-files.cjs` 公开文件白名单，版本号升至 `v828`。

## 2026-12-06（Antigravity）从 app.js 拆出记录格式化与排序分组纯函数模块 js/record-format.mjs（v827）

- 将 `app.js` 中约 185 行记录格式化、地点层级处理、伞对象描述、时间排序与地点分组纯函数拆出为 `js/record-format.mjs`（为下一步拆分 Archive 渲染模块铺路），同步更新 `sw.js` 离线缓存，版本号升至 `v827`。

## 2026-12-06（Antigravity）合并 .topbar 跨文件重复基础样式并清理残留选择器（v826）

- 将 `.topbar-left .topbar-pill-btn` 与 `.topbar .tab / .language-toggle` 的最终基础样式合并回 `styles/01-base-welcome-map.css`，删除 `styles/04-theme-polish.css` 中对应的重复覆盖块，并移除深色模式中残留的 `.topbar-search-popover` 死选择器，全站版本号升至 `v826`。

## 2026-12-06（Antigravity）启动时 5 份数据与配置文件改为并行加载（v825）

- 将 `app.js` 中 `init()` 启动时的 5 个串行加载请求（`umbrellas.json`、`site-settings.json`、`marker-settings.json`、`texts.json`、`theme.json`）改为 `Promise.all` 并行加载，减少手机端与慢网下的首屏等待时间，版本号升至 `v825`。

## 2026-12-06（Antigravity）将 10 个前端子模块统一整理进 js/ 目录（v824）

- 将根目录散落的 10 个前端子模块（`ui-constants.mjs`、`weather.mjs`、`stats.mjs`、`focus-sheet.mjs`、`search-popover.mjs`、`blur-adjust.mjs`、`marker-groups.mjs`、`auto-marker-groups.mjs`、`popover-bubble.js`、`editor-panel-utils.js`）统一移入 `js/` 目录，根目录仅保留 `app.js`、`editor.js`、`sw.js`、`server.js`、`config.js` 五个入口/配置文件。
- 同步更新 `app.js`、`editor.js`、`sw.js`、`server.js`（改为直接监听整个 `js/` 目录）、`scripts/editor-api.mjs` 及单元测试路径，全站版本号升至 `v824`。

## 2026-12-06（Antigravity）简化 blur-adjust.mjs 冗余封装与重复渲染（v823）

- 移除 `blur-adjust.mjs` 与 `app.js` 中的空壳函数 `saveBlurSettings` 和薄包装 `loadBlurSettings`（统一直接用 `defaultBlurSettings()`），合并两处重复的滑块行渲染为 `renderSliderRows`，全站版本号升至 `v823`。

## 2026-12-06（Antigravity）删除旧版缩略图目录 filebox/thumbs 并清理 66 条访客端 CSS 死样式（v822）

- 确认 `data/umbrellas.json` 中 186 条记录已 0 处引用 `filebox/thumbs/`（全部改用原图旁 `.thumb.webp`），删除整个 `filebox/thumbs/` 目录（69 张旧图，约 3.3 MB），不动 `filebox/records/` 真源数据。
- 安全清理访客端 CSS 中 66 条已确认无任何 HTML/JS 引用的死样式规则（`01-base-welcome-map.css` 删 13 条、`03-archive-about.css` 删 47 条、`04-theme-polish.css` 删 6 条，共净删约 396 行），全站版本号升至 `v822`。

## 2026-12-06（Antigravity）清理 3 批已废弃幽灵元素与死代码（v821）

- 清理 `app.js` 中已不存在的 5 个旧元素查询（`welcomeTapHint`、`titleText/titleLines`、`listOrderToggle`、`archiveOrderToggle`、`archiveTabRow`）及对应的死函数 `initWelcomeTitleLayout()`、`updateArchiveStatsCompact()` 与 `ResizeObserver`。
- 删除 `styles/01-base-welcome-map.css` 中 38 行已废弃的 `.welcome-tap-hint` 与 `@keyframes welcome-tap-breathe` 样式，全站版本号升至 `v821`。

## 2026-12-06（Antigravity）彻底删除已废弃的欢迎页十字准星与噪点滤镜死代码（v820）

- 确认欢迎页早已改版、HTML 中已无十字准星与噪点滤镜元素，彻底删除 `welcome-crosshair.mjs`（约 140 行）、`app.js` 中相关调用与 6 个无效 DOM 查询、`styles/01-base-welcome-map.css` 中约 70 行 `.welcome-crosshair` / `.crosshair-*` 死样式，同步更新 `sw.js`、`server.js`，版本号升至 `v820`。

## 2026-12-06（Antigravity）从 app.js 拆出欢迎页十字准星模块 welcome-crosshair.mjs（v819）

- 将 `app.js` 中约 140 行欢迎页十字准星与标题噪点跟随动画代码拆出为独立模块 `welcome-crosshair.mjs`，同步更新 `sw.js` 离线缓存、`server.js` 热更新监听，版本号升至 `v819`。

## 2026-12-06（Antigravity）清理 2 个废弃一次性脚本并修复 editor-ux.test.mjs

- 删除不再使用的一次性历史脚本 `scripts/import-collected.mjs` 与 `scripts/fetch-all-weather.mjs`。
- 修复 `scripts/editor-ux.test.mjs` 读取已拆分的 `styles/editor/*.css` 路径，全库单元测试全部通过。

## 2026-12-06（Antigravity）从 app.js 拆出模糊度调节模块 blur-adjust.mjs（v818）

- 将 `app.js` 中约 350 行聚焦模糊度调节器、欢迎页雾面调节与圆形环绕标签代码拆出为独立模块 `blur-adjust.mjs`，在 `app.js` 末尾 `init()` 前统一初始化，同步更新 `sw.js` 离线缓存、`server.js` 热更新监听，版本号升至 `v818`。

## 2026-12-06（Antigravity）精简 umbrellas.json 天气冗余数据并归档旧修改记录

- 优化 `scripts/build-umbrellas.mjs`：移除顶层与主图重复的 `item.weather`（前端已统一读 `media[].weather`），不显示天气的附图不再打包天气数据，并仅保留前端渲染所需的 `hourly[].time/code`，真源 `record.json` 不变；重新打包后 `data/umbrellas.json` 从 798 KB 降至 520 KB（缩小约 35%）。
- 将 `修改记录.md` 中 2026-12-01 之前的旧记录归档至 `docs/修改记录-归档.md`（2,236 行 → 861 行），同步更新 `交接.md` 至当前版本号 `v817`。
