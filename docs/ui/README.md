# UI 设计文档

> Owner: UI（`docs/ui/` 整体）。DEV / QA **只读**。
> 范围：**M1 的 7 个页面（P1–P7）**。不为 M2/M3 设计任何页面、Tab 位、置灰入口（PRD §6.6 禁建清单）。

## 导航

| 文件 | 内容 | 什么时候看 |
|---|---|---|
| [SPEC.md](./SPEC.md) | 视觉规范：设计令牌（颜色/字号/间距/圆角/阴影/动效）、组件契约总表、可访问性、**NativeWind token → className 映射表**、与 PRD 的偏差 | 写第一行 UI 代码之前；改配色/字号之前；review 页面时 |
| [SCREENS.md](./SCREENS.md) | 页面规格 P1–P7：分区布局、组件与变体、四态（加载/空/错误/离线）、交互与转场、Android 与 iOS 差异 | 实现某一页之前；联调双端差异时 |
| [COMPONENTS.md](./COMPONENTS.md) | 组件规格：每个组件的 API、结构、variants、状态机、无障碍、双端差异、禁止项 | 实现/复用一个组件之前 |
| [mockups/](./mockups/README.md) | **设计图**（9 张 PNG，390×844 真尺寸，含明暗两套与四态板） | 想先看效果、评审视觉时 |

**推荐阅读顺序**：SPEC §0（结论）→ SPEC §2.1（颜色 token）→ SPEC §11.1（className 映射）→ SCREENS 对应页 → COMPONENTS 对应组件。只想看效果：直接开 [mockups/](./mockups/README.md)。

## 与任务清单的对应

`docs/TASKS.md` 阶段 4 原计划四个文件（`design-tokens.md` / `screens.md` / `components.md` / `adaptive.md`），实际按"一个概念一个文件"合并为三个：

| TASKS 4.x | 实际文件 | 说明 |
|---|---|---|
| 4.1 设计令牌 | SPEC.md §2–§8 | 颜色、字号、间距、圆角、阴影、动效 |
| 4.2 页面清单与布局骨架 | SCREENS.md | P1–P7 全部 |
| 4.3 组件规格（含四态） | COMPONENTS.md | 21 个组件 |
| 4.4 深色模式与双端适配 | SPEC.md §2/§10/§11.2 + SCREENS.md §0.5 与各页「双端差异」 | 不单列文件，避免同一结论两处维护 |

> `docs/TASKS.md` 的文件名尚未更新（该文件归 MAIN），此处登记为准。

## 快速索引

| 我要… | 看 |
|---|---|
| 知道某个颜色/字号叫什么、对应哪个 className | SPEC §11.1 |
| 直接抄 `tailwind.config.js` 与 `global.css` | SPEC §11.2 |
| 知道卡片在六种条目状态下长什么样 | SPEC §9.1（权威）+ COMPONENTS §1 |
| 知道某页的加载/空/错误/离线怎么画 | SCREENS 对应页的「四态」表 |
| 知道 Android / iOS 差在哪 | SCREENS §0.5 + 各页「双端差异」 |
| 知道哪个组件有哪些 variant、多大、能不能点 | SPEC §9 |
| 知道为什么某个设计和 PRD 不一样 | SPEC §12.1 |

## 落地检查清单（DEV 自检 / QA 抽检）

- [ ] 页面源码中没有十六进制颜色（`grep -n "#[0-9A-Fa-f]\{6\}" src/app src/ui`）
- [ ] 没有 <16 的正文字号；12 只出现在角标/chip
- [ ] 所有可点元素 ≥44×44（含 `hitSlop`）
- [ ] 明暗两套下，七个页面各截一张图，正文可读、无"白底白字"
- [ ] 四态齐全：加载用等高骨架、空态有动作、错误有人话+重试、离线不出现"网络错误"
- [ ] 无 M2/M3 痕迹：无 Tab bar、无收藏夹/分类/标签入口、无批量选择、无回收站、无账号/扫码
- [ ] 无自定义手势、无页面转场动画、无下拉刷新
- [ ] Reduce Motion 打开后：骨架不再脉冲、Toast 不位移

## 未定项

见 [SPEC.md §12.2](./SPEC.md)（图标来源、`prefers-color-scheme` 真机验证、列表组件、触感、是否引入 twMerge）。这些**不阻塞**实现，但需在阶段 6 第一天拍死。
