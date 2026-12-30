# UI 按钮与图标规范（全站统一）

> 凡是在本网站（特别是本地编辑模式、工作台、弹窗、预览栏）中实现相同功能的按钮，**必须使用下表规定的同一个 Lucide SVG 图标与按钮样式**，不得混用文字按钮或其他变体图标。
> 所有 SVG 图标的 `stroke-width` 一律绑定 `var(--icon-stroke, 1.7)`，`stroke-linecap="round"`，`stroke-linejoin="round"`。

## 常用功能图标对照表

| 功能 | 图标名（Lucide） | 按钮形态与配色 | 适用位置示例 |
| :--- | :--- | :--- | :--- |
| **保存** | `save` | `28×28` 正圆，黑底 `#202020` + 白图标（禁止用 `textContent` 覆盖成文字，状态变化只改 `title` / `aria-label`） | 详细编辑、标点设定、视觉设定、文案编辑、裁剪弹窗 |
| **关闭 / 取消** | `x` | `28×28` 正圆，白底 `#ffffff` + `#d5d5d2` 细边框 | 所有弹窗、左侧抽屉、裁剪弹窗 |
| **恢复默认 / 还原原图** | `undo` | `28×28` 正圆，白底 `#ffffff` + `#d5d5d2` 细边框 | 聚焦模糊度、裁剪弹窗 |
| **添加 / 新增** | `plus` | 图标 `12px` 与文字水平垂直居中对齐 | 预览底栏（段落/对话/媒体）、对话加一句、工具栏新增标点 |
| **上移 / 下移** | `arrow-up` / `arrow-down` | `24×24` 正圆（`flex: 0 0 24px; aspect-ratio: 1/1`） | 排序小面板 |
| **排序** | `arrow-up-down` | 底栏圆角按钮（激活时黑底白字） | 预览底栏 |
| **刷新** | `refresh-cw` | `28×28` 正圆，白底 `#ffffff` + `#d5d5d2` 细边框 | 投稿收件箱、已隐藏标点 |
| **删除 / 移除** | `trash-2` | 悬停红底 `#fce8e6` + `#c5221f` 图标 | 标点删除、预览图片悬停工具条 |
| **裁剪** | `crop` | 透明圆角按钮（悬停浅灰底） | 预览图片悬停工具条 |
| **媒体属性设置** | `sliders-horizontal` | 透明圆角按钮（激活时黑底白图标） | 预览图片悬停工具条 |
| **天气开关** | `cloud` | 透明圆角按钮（开启时黑底白图标） | 预览图片悬停工具条 |
| **黑白背景切换** | `contrast` | `22×22` 正圆（黑底/白底切换） | 标点设定实时预览表左上角 |

## 标准 SVG 片段参考

- **保存（`save`）**：`<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/>`
- **关闭 / 取消（`x`）**：`<path d="M18 6 6 18"/><path d="m6 6 12 12"/>`
- **恢复默认 / 还原原图（`undo`）**：`<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>`
- **添加 / 加号（`plus`）**：`<path d="M5 12h14"/><path d="M12 5v14"/>`
- **上移（`arrow-up`）**：`<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>`
- **下移（`arrow-down`）**：`<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>`

## 字体与图标垂直居中规范（`IBM Plex Sans JP`）

全站已确定统一使用自托管字体 `IBM Plex Sans JP`（`styles/00-fonts.css`）。该字体原生 `hhea` / `OS/2` 纵向度量为 `ascent 1060 / descent -440`（相对于汉字框 `880 / -120`，上留白仅 `180`、下留白达 `320`），常规 `align-items: center` 会让文字肉眼比圆点、图标或胶囊中线偏高约 `1~1.5px`。以后新增或修改带文字的按钮/标签时，须遵守以下两条：

1. **源头度量校准（已全局生效）**：`styles/00-fonts.css` 所有 `@font-face` 已统一声明 `ascent-override: 113%; descent-override: 37%;`（保持 `150%` 总行框不变，使汉字上下留白 `250/250` 严格对称）。**不要随意移除或重新生成覆盖掉这两条声明**；它会自动覆盖 Chrome / Firefox / 新版 Safari，以及所有带 `text-overflow: ellipsis` 的省略文本与输入框。
2. **单行胶囊与图标配文补 `text-box`（兼容旧版 iOS Safari 18.2+）**：凡在公开前台新增「图标/圆点 + 单行文字」或「紧凑胶囊按钮/Tab」，给**承载文字的节点**加 `text-box: trim-both cap alphabetic;`，并注意三点避坑：
   - **不要加在 `display: flex / inline-flex` 容器本身**：`text-box` 不继承，加在 flex 容器上不会裁剪里面的裸文字；带图标按钮要加在文字 `<span>` 上，纯文字胶囊可改用 `display: inline-block; align-content: center;`。
   - **不要加在带 `overflow: hidden` / `text-overflow: ellipsis` 的元素上**：汉字上下边缘与英文 `g/p/y` 下伸部分会略超出 `cap/alphabetic` 盒体，遇到 `overflow: hidden` 会被裁掉半截；若按钮仅在折叠态收起文字，请把 `overflow: hidden` 放到折叠态类里。
   - **靠 `padding` 撑高的胶囊要补 `min-height`**：`text-box` 会把文字盒高压到字形实际高度，补上原高度对应的 `min-height` 可确保 Chrome/Safari 与暂不支持 `text-box` 的 Firefox 外框高度完全一致。
   - **正文段落与多行说明不要加 `text-box`**，保持正常行距节奏即可。
