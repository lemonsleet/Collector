# UI 视觉规范（SPEC）

> Owner: UI。范围：**仅 M1（P1–P7）**。技术底座：Expo SDK 57 / RN 0.86.3 / NativeWind v4。
> 本文件是 `docs/ui/` 三个文件的**唯一取色取尺处**：页面与组件规格只引用 token 名，不写十六进制。

---

## 0. 结论（先看这八行）

| 项 | 结论 |
|---|---|
| 视觉方向 | **极简克制 + 信息优先**（PRD Q2/D3 的 (a) 提案）。卡片素、留白稳、靠层级与对比度取胜，不用装饰渐变、不用大插画、不用品牌色 |
| 颜色 | 语义 token **22 个**，明/暗各一套；正文对比度 **全部 ≥4.5:1**（实测 4.67–17.35） |
| 字号 | 正文 **16**，标题 17，页面标题 22，引导大标题 28；13 只给元信息，12 只给角标/chip；**没有 11 及以下** |
| 间距 | 4 的倍数，页面水平边距 **16**，卡片内边距 12，卡片间距 12，分段之间 24 |
| 圆角 | chip 全圆、按钮/输入框 8、卡片 16、封面 8、弹层顶部 16 |
| 层级 | 4 级（flat / card / float / modal）；**暗色下阴影失效，改用 1px 描边** |
| 动效 | 只允许 4 条：按下反馈、Toast 进出、展开折叠、骨架脉冲。时长 120/180/240ms，**无页面转场动画** |
| 落法 | token → NativeWind className **一一对应**（§11 表），页面里出现十六进制即视为违规 |

**违反本规范时的判定**：页面源码出现十六进制颜色、出现 <16 的正文字号、出现本文件未登记的组件变体、出现任何 M2/M3 的 UI 痕迹 —— 任一条都算 M1 验收不通过。

---

## 1. 设计原则（每条都带可判定的红线）

由 PRD 三条硬约束推导：`§3.4 不靠好看取胜`、`§7.7.1 四态文案原则`、`§9 冷启动 1.5s / 滚动 60fps`。

| # | 原则 | 意味着 | 违反的样子 |
|---|---|---|---|
| 1 | **速度即视觉** | 任何视觉元素先回答"它会不会拖慢首屏"。骨架卡固定高度、图片固定占位框、无布局跳动 | 用全屏 spinner 取代骨架；图片到达后撑高卡片导致列表抖动 |
| 2 | **内容优先于容器** | 卡片是"内容的边框"，不是"作品"。不用渐变、不用毛玻璃、不用装饰性图标堆叠 | 给卡片加渐变描边；给空态加大插画 |
| 3 | **一屏只有一个主操作** | 每页至多 1 个实心主按钮；其余是次要按钮或文字动作 | Feed 同时出现"粘贴""去配置""重试"三个实心按钮 |
| 4 | **状态用文字说清，颜色只做加强** | 低可信 = ⚠️ **加**「AI 推测」文字，不是只变黄；离线 = 「离线 · 3 条待整理」，不是只变灰 | 只用颜色区分状态，色弱用户无法分辨 |
| 5 | **暗色不是反色** | 暗色降低纯白对比（用 `#F2F2F4` 不用纯白）、用抬升面代替阴影、强调色提亮而非提饱和 | 暗色下纯黑底纯白字，长时间阅读刺眼 |

---

## 2. 颜色

### 2.1 语义 token（明 / 暗）

命名规则：`<用途>-<层级>`。**页面只认语义名，不认色相**，所以换色不改页面。

| token | className | Light | Dark | 用途（唯一合法场景） |
|---|---|---|---|---|
| `bg.canvas` | `bg-canvas` | `#F6F6F7` | `#0E0E10` | 页面底色、状态栏区域、列表空白区 |
| `bg.surface` | `bg-surface` | `#FFFFFF` | `#1A1A1E` | 卡片、设置行、输入框、弹层 |
| `bg.sunken` | `bg-sunken` | `#EFEFF2` | `#26262B` | 封面占位、骨架块、搜索框底、内嵌块、离线横幅 |
| `bg.overlay` | `bg-overlay` | `rgba(26,26,30,0.40)` | `rgba(0,0,0,0.60)` | 弹层遮罩、全屏看图背景 |
| `ink.primary` | `text-ink` | `#1A1A1E` | `#F2F2F4` | 标题、正文、按钮文字 |
| `ink.secondary` | `text-ink-muted` | `#55555E` | `#B4B4BC` | 摘要、辅助说明、meta 行 |
| `ink.tertiary` | `text-ink-subtle` | `#65656F` | `#9A9AA4` | 时间、域名、计数、placeholder |
| `ink.disabled` | `text-ink-disabled` | `#A6A6AE` | `#6B6B74` | **仅**禁用态文字（对比度 <4.5，适用 WCAG 禁用控件豁免） |
| `ink.inverse` | `text-ink-inverse` | `#FFFFFF` | `#0B1020` | 实心按钮文字、反色 Toast 文字 |
| `line.default` | `border-line` | `#E3E3E7` | `#33333A` | 分割线、卡片描边（暗色下卡片靠它，不靠阴影） |
| `line.strong` | `border-line-strong` | `#D2D2D8` | `#4A4A53` | 输入框描边、次要按钮描边 |
| `accent.default` | `bg-accent` / `text-accent` / `border-accent` | `#2563EB` | `#7EA6FF` | 主按钮底、链接文字、FAB、聚焦态 |
| `accent.pressed` | `bg-accent-pressed` | `#1D4ED8` | `#A8C2FF` | 主按钮按下 |
| `accent.soft` | `bg-accent-soft` | `#EFF4FE` | `#1E2A44` | 选中态底、软强调块 |
| `accent.inverse` | `text-accent-inverse` | `#A9C4FF` | `#1D4ED8` | **仅**反色 Toast 上的「撤销」动作 |
| `danger.default` | `bg-danger` / `text-danger` / `border-danger` | `#C0261E` | `#FF8A80` | 错误文字、删除动作、失败提示 |
| `danger.soft` | `bg-danger-soft` | `#FBEAE8` | `#3A1F1D` | 错误行背景、行内报错底 |
| `success.default` | `text-success` | `#1F6B3B` | `#7BD69B` | 自检通过、保存成功 |
| `success.soft` | `bg-success-soft` | `#E4F1E8` | `#172E20` | 自检通过行底 |
| `warn.default` | `text-warn` | `#8A4B00` | `#F0B429` | ⚠️ AI 推测角标文字、待整理计数 |
| `warn.soft` | `bg-warn-soft` | `#FBF1DE` | `#3A2E14` | 角标底、AI 未配置横幅底 |
| `focus.ring` | `border-accent` + 2px 描边 | = accent | = accent | 键盘/读屏聚焦（M1 仅外接键盘可见） |

### 2.2 对比度实测（本项目已核算，不是"应该没问题"）

| 前景 / 背景 | Light | Dark | 判定 |
|---|---|---|---|
| `ink` / `surface` | **17.35** | **15.52** | ✅ |
| `ink` / `canvas` | 16.06 | 17.25 | ✅ |
| `ink-muted` / `surface` | 7.38 | 8.42 | ✅ |
| `ink-muted` / `canvas` | 6.83 | 9.36 | ✅ |
| `ink-subtle` / `surface` | 5.76 | 6.22 | ✅ |
| `ink-subtle` / `canvas` | 5.34 | 6.92 | ✅ |
| `ink-subtle` / `sunken` | 5.02 | 5.40 | ✅ |
| `accent` / `surface` | 5.17 | 7.26 | ✅ |
| `accent` / `canvas` | 4.79 | 8.07 | ✅ |
| `accent` / `accent-soft` | 4.69 | 5.98 | ✅ |
| `ink-inverse` / `accent` | 5.17 | 7.92 | ✅ |
| `ink-inverse` / `accent-pressed` | 6.70 | 10.66 | ✅ |
| `danger` / `surface` | 5.94 | 7.60 | ✅ |
| `danger` / `danger-soft` | 5.10 | 6.60 | ✅ |
| `warn` / `warn-soft` | 6.07 | 7.13 | ✅ |
| `warn` / `surface` | 6.80 | 9.31 | ✅ |
| `success` / `success-soft` | 5.60 | 8.24 | ✅ |
| `accent-inverse` / `ink`（反色 Toast） | 9.94 | 5.99 | ✅ |
| `ink-disabled` / `surface` | 2.42 | 3.29 | ⚠️ **仅禁用态允许**，且禁用文案不得是唯一信息载体 |

> 边界（描边、分割线、`sunken` 与 `surface` 的差异）对比度仅 1.15–1.54，属 WCAG 1.4.11 允许的"非文字装饰"，**不得用来传递状态**。

### 2.3 使用规则（这五条会直接卡住 review）

1. **颜色不单独承载信息**：低可信 = `⚠️` + 「AI 推测」文字 + `warn-soft` 底；离线 = 「离线 · N 条待整理」文字；错误 = 人话句子 + 折叠的错误码。删掉颜色仍可读。
2. **一屏强调色最多 1 处**：主按钮或 FAB 二选一。Feed 页有 FAB 时，顶栏不得再出现 accent 文字按钮。
3. **平台色一律不用**：B站/YouTube 品牌色在暗色下对比度不可控（且涉及商标），平台 chip 用 `bg-sunken + text-ink-muted` 中性方案。
4. **禁用态三重表达**：`text-ink-disabled` + `bg-sunken` + `accessibilityState.disabled`，且点击必须无响应且不报错。
5. **暗色禁止用阴影分层**：一律 `border border-line` 或抬升到 `bg-surface`。

---

## 3. 字体与字号阶梯

系统中文字体（iOS PingFang SC / Android Noto Sans CJK），**不打包字体**（体积 + 授权 + 首屏）。

| token | className | 字号 | 行高 | 字重 | 用途 |
|---|---|---|---|---|---|
| `display` | `text-display font-semibold` | 28 | 36 | 600 | 仅 P1 屏 1 大标题 |
| `title` | `text-title font-semibold` | 22 | 30 | 600 | 详情页标题、页面级标题 |
| `heading` | `text-heading font-semibold` | 17 | 24 | 600 | 卡片标题、分区标题、弹层标题 |
| `body` | `text-body` | 16 | 24 | 400 | 摘要、笔记正文、备注输入 |
| `label` | `text-label font-medium` | 16 | 22 | 500 | 按钮文字、表单标签、设置行主文 |
| `meta` | `text-meta` | 13 | 18 | 400 | 作者、时间、域名、计数、「AI 摘要」标记 |
| `caption` | `text-caption font-medium` | 12 | 16 | 500 | 角标、chip、进度点标注 |

**硬规则**

- **正文字号 ≥16**：摘要、备注、笔记正文、设置项主文、按钮文字都不低于 16。
- **13 只出现在 meta 行**（时间/作者/域名/计数），**12 只出现在角标与 chip**。同一个信息不得同时存在 13 和 12 两个版本。
- **中文不加 letterSpacing**；条数、剩余天数等数字加 `tabular-nums` 防抖。
- **不靠字重区分层级**：Android 中文 `font-medium` 与 `font-semibold` 常落到同一字重，层级必须靠**字号 + 颜色**同时给出。
- 动态字号：`allowFontScaling` 默认开。**只有** `caption` 角标与固定高度 chip 限制 `maxFontSizeMultiplier={1.3}`，其余组件**禁止**设上限；含文字的固定高度容器一律改 `minHeight`，放大到 130% 不得截断。
- 截断：标题 `numberOfLines={2}`，摘要 `numberOfLines={2}`（详情页 6 行 + 展开）。**禁止** `ellipsizeMode="clip"` 硬切。

---

## 4. 间距与布局刻度

基础单位 **4**，用 Tailwind 默认 spacing（`p-4` = 16）。

| 刻度 | className | 典型用途 |
|---|---|---|
| 2 | `p-0.5` | 角标内边距微调 |
| 4 | `gap-1` | chip 内图标与文字 |
| 8 | `gap-2` | 标题与摘要、行内元素 |
| 12 | `p-3` / `gap-3` | 卡片内边距、卡片间距、图标与文字 |
| 16 | `px-4` | **页面水平边距（唯一值）**、按钮内边距 |
| 20 | `p-5` | 空态/错误态容器水平内边距 |
| 24 | `mt-6` | 分段之间、区块之间、设置分组之间 |
| 32 | `mt-8` | 空态与顶栏之间 |
| 44 | `h-touch` | **最小点击区** |
| 56 | `h-14` | 设置行、顶栏高度 |
| 96 | `pb-24` | 列表底部留白（FAB / Toast 不被遮挡） |

**布局常量**

| 常量 | 值 | 说明 |
|---|---|---|
| 页面水平安全边距 | 16 | 左右一致，不做"卡片贴边" |
| 内容最大宽度 | 600 | 横屏/大屏时居中；M1 只针对手机竖屏，不专门适配平板 |
| 顶栏高度 | 56 + 状态栏 inset | 内含 44 点击区 |
| 底部固定区 | 内容高 + 安全区 inset | 按钮可视高不低于 44 |
| 卡片间距 | 12 | 列表 `gap-3` |
| 列表底部内边距 | 96 | FAB 56 + 16 + 24 |

---

## 5. 圆角

| token | className | 值 | 用途 |
|---|---|---|---|
| `radius.xs` | `rounded-xs` | 4 | 角标（AI 推测）、小 chip |
| `radius.sm` | `rounded-sm` | 6 | 进度点、内嵌小框 |
| `radius.md` | `rounded-md` | 8 | 按钮、输入框、封面缩略图 |
| `radius.lg` | `rounded-lg` | 12 | 大封面、Toast |
| `radius.xl` | `rounded-xl` | 16 | 卡片、弹层顶部、分组容器 |
| `radius.full` | `rounded-full` | 9999 | FAB、IconButton、平台 chip、进度点 |

规则：**嵌套圆角 = 外层 − 内边距**（外层 16、内边距 12 → 内层 4）。不做"全站一个圆角"，但同层只用一种。

---

## 6. 阴影与层级

NativeWind v4 在原生端对 `shadow-*` 的支持有限（Android 只认 `elevation`），**阴影不走 className**，统一由 `src/ui/tokens.ts` 的 `elevation` 对象通过 `style` 注入（见 §11.3）。

| 层级 | 名称 | Light | Dark | 用于 |
|---|---|---|---|---|
| 0 | flat | 无阴影，`border-line` 1px | 同 | 列表卡片、设置分组 |
| 1 | card | `elevation:1`，shadowOpacity .06 / radius 8 / offset (0,2) | **阴影关闭**，改 `border-line` | 需与 `sunken` 底分离的卡片 |
| 2 | float | `elevation:3`，shadowOpacity .10 / radius 12 / offset (0,4) | 阴影关闭，改 `border-line-strong` | FAB、UndoToast |
| 3 | modal | `elevation:8`，shadowOpacity .16 / radius 20 / offset (0,8) | 阴影关闭 | 底部弹层 |

**z-index 层级（固定，不临时调）**：`content 0 < fab 10 < toast 20 < banner 30 < modal 40 < fullscreen-image 50`。

---

## 7. 动效

原则：动效只用于**解释状态变化**，不用于装饰；列表滚动路径上不做任何动画。

| token | 时长 | 缓动 | 用于 |
|---|---|---|---|
| `motion.fast` | 120ms | `Easing.bezier(0.2, 0, 0, 1)` | 按下反馈（opacity 或底色切换） |
| `motion.base` | 180ms | `Easing.bezier(0.2, 0, 0, 1)` | Toast 进出、横幅出现/收起、展开折叠、FAB 位移 |
| `motion.slow` | 240ms | `Easing.bezier(0.4, 0, 1, 1)` | 「已保存」提示淡出 |
| `motion.pulse` | 1200ms 循环 | ease-in-out，opacity 0.55 ↔ 1.0 | 骨架脉冲、"正在生成摘要"三点 |

**允许清单（白名单，只有这 4 条）**

| # | 场景 | 实现 |
|---|---|---|
| 1 | 按下反馈 | `opacity-70` 120ms，用 `Pressable` 的 `pressed` 状态；不用 `transform: scale`（与阴影/裁剪冲突） |
| 2 | Toast 出现/消失 | `translateY(0 ↔ 12)` + opacity，180ms |
| 3 | 展开摘要 / 收起横幅 | `LayoutAnimation`（Android 需先 `UIManager.setLayoutAnimationEnabledExperimental(true)`）或直接切换布局，同页只用一种 |
| 4 | 骨架脉冲 / 三点 | `Animated.loop` opacity |

**禁止清单**：页面 push/pop 自定义转场、共享元素过渡、视差滚动、手势驱动的拖拽（下拉刷新、侧滑删除、拖动关闭弹层）、弹簧回弹、Lottie、任何循环装饰动画。

**Reduce Motion**：`AccessibilityInfo.isReduceMotionEnabled()` 为真时 —— 骨架脉冲改**静态** `opacity-60`；Toast 直接出现不位移；展开折叠不做高度动画。三条必须实现（QA 用系统"移除动画"开关验证）。

---

## 8. 图标

**语义清单（M1 全部图标，只有这些）**

| 语义 | 位置 | 尺寸 | 说明 |
|---|---|---|---|
| `back` | P4 / P6 / P7 顶栏 | 24 | 返回 |
| `settings` | P2 顶栏 | 24 | 齿轮 |
| `search` | P2 / P3 搜索框 | 20 | 放大镜（装饰，不单独可点） |
| `clear` | 搜索框内 | 20（点击区 44） | 清除输入 |
| `plus` | P2 FAB | 28 | 新建 / 粘贴 |
| `clipboard` | P5 | 20 | 读取剪贴板 |
| `external` | P4 原文入口 | 20 | 打开原文 |
| `retry` | P4 / ErrorState | 20 | 重试 |
| `trash` | P4 删除 | 20 | 删除 |
| `copy` | P4 复制链接 | 20 | 复制 |
| `chevron-right` | SettingsRow | 20 | 可进入 |
| `chevron-down` | 整理进度 / 展开 | 20 | 展开折叠 |
| `check` | 自检通过 | 16 | 成功 |
| `eye` | P7 Key 显形切换 | 20 | 显示 / 隐藏密钥 |
| `warning` | ConfidenceBadge | 12 | ⚠️ 的矢量替代；也可直接用 ⚠️ 字符（PRD 文案如此写） |

**规则**

- 图标**一律配文字或 `accessibilityLabel`**，不出现"只有图标"的动作（P2 齿轮、P4 返回是唯二例外，二者都有 label）。
- 图标不参与信息传递：状态角标必须有文字。
- 尺寸只允许 **12 / 16 / 20 / 24 / 28**；颜色只允许 `ink` / `ink-muted` / `ink-subtle` / `accent` / `danger` / `ink-inverse`。
- **来源留阶段 6 决定**：`@expo/vector-icons` 未随 SDK 57 安装，M1 建议只引入 **Ionicons 单族**（按需 import，避免全量字体）；若一个图标库都不引入，则用文字字形兜底（`‹` `+` `⋯` `🔍`），但必须双端核对字形一致。本规范只约束语义与尺寸，不约束来源。

---

## 9. 组件清单与契约总表

详细规格见 `docs/ui/COMPONENTS.md`；本表是**索引与硬指标**。所有可点组件最小点击区 **44×44**（视觉尺寸可以更小，用 `hitSlop` 补足）。

| 组件 | Variants | 状态 | 尺寸 | 最小点击区 | 页面 |
|---|---|---|---|---|---|
| `ItemCard` | 6 种条目状态（见 §9.1） | default / pressed | 高 144，宽 = 屏宽 − 32 | 整卡 | P2 / P3 |
| `ConfidenceBadge` | `low`（M1 唯一） | — | h18 | 不交互 | P2 / P4 |
| `SkeletonCard` | `card` / `detail` | pulse / static | 与目标同高 | 不交互 | P2 / P4 |
| `EmptyState` | `feed` / `search` | — | 撑满剩余高度 | 含 1–2 个按钮 | P2 / P3 |
| `ErrorState` | `full` / `inline` | — | full 撑满 / inline 自适应 | 含重试 | P2 / P3 / P6 |
| `SearchBar` | `idle` / `active` | default / focused | h44 | 输入区全宽 | P2 / P3 |
| `OfflineBanner` | `offline` / `ai-missing` / `jobs` | visible / dismissed | 32 / 44 / 32 | 关闭按钮 44 | P2 |
| `UndoToast` | `undo` | visible / leaving | h48 | 撤销 44 | P2 / P4 |
| `UrlInputModal` | `link` | 见 COMPONENTS | 半屏 sheet | 全屏按钮 44 | P5 |
| `SettingsRow` | `nav` / `value` / `toggle` / `action` / `select` | default / pressed / disabled / loading | h56 | 整行 | P6 / P7 / P4 操作区 / P1 自检行 |
| `KeyInput` | `masked` / `revealed` | default / focused / error | h44 | 显示切换 44 | P7 |
| `PrimaryButton` | `primary` | default / pressed / disabled / loading | h44（弹层 h48） | 44 | 全部 |
| `SecondaryButton` | `secondary` | 同上 | h44 | 44 | 全部 |
| `DestructiveButton` | `text` / `filled` | default / pressed / disabled / loading | h44 | 44 | P4 / P6 |
| `SectionHeader` | `plain` | — | h24 | 不交互 | P4 / P6 / P7 |
| `IconButton` | `ghost` | default / pressed / disabled | 44×44 | 44 | 全部 |
| `PlatformChip` | `bilibili` / `youtube` / `web` / `image` / `note` | — | h20 | 不交互 | P2 / P3 / P4 |
| `StatusPill` | `enriching` / `unorganized` / `retry` | — | h20 | 可点时 44 | P2 / P4 |
| `StepDots` | — | — | h8 | 不交互 | P1 |
| `TextField` | `single` / `multiline` | default / focused / error | 单行 44 / 多行 ≥96 | 全宽 | P4 / P5 / P7 |
| `Fab` | `add` | default / pressed | 56×56 | 56 | P2 |

### 9.1 ItemCard 六种状态（唯一权威映射，对应 PRD §6.2）

| # | 状态 | 封面区 | 标题区 | 摘要区 | 角标 | 可点 |
|---|---|---|---|---|---|---|
| 1 | 整理中·无元数据 | `sunken` 灰块 + 域名居中（13sp `ink-subtle`） | 2 条骨架条（60% / 40%） | 2 条骨架条（90% / 70%） | `StatusPill enriching`「整理中」 | 是 |
| 2 | 整理中·有元数据 | 真封面 | 真标题（2 行） | 一行「正在生成摘要」+ 三点脉冲 | `StatusPill enriching` | 是 |
| 3 | 有摘要·高可信 | 真封面 | 真标题 | 摘要 2 行 `ink-muted` | 无角标 | 是 |
| 4 | 有摘要·低可信 | 真封面 | 真标题 | ⚠️ AI 推测 + 摘要 2 行 | `ConfidenceBadge low` | 是 |
| 5 | 未整理 | 真封面 | 真标题 | 「未整理」+「配置 AI」文字动作 | `StatusPill unorganized` | 是 |
| 6 | 仅标题 | `sunken` 灰块 + 域名居中 | 域名或裸 URL（2 行） | 「无法获取 · 重试」 | `StatusPill retry` | 是 |

> 状态 5 的「配置 AI」是卡片内**唯一的次级文字动作**，点击不进详情、直接进 P7；它不改变整卡点击行为。
> 状态 1/2 的卡片**禁止长按、禁止左滑**（M1 无批量、无手势）。

---

## 10. 可访问性

| 项 | 要求 | 验收方式 |
|---|---|---|
| 正文对比度 | ≥4.5:1（§2.2 已全部满足，最低 4.67） | 抽查 7 个页面文案 |
| 字号下限 | 正文 ≥16，角标 ≥12 | 源码 grep `text-[10px]` / `text-[11px]` |
| 触摸目标 | 所有可点元素 ≥44×44（含 `hitSlop`） | 真机逐按钮点 |
| 动态字号 | 系统字号 130% 不截断、不重叠；200% 时页面可滚动 | 系统设置改字号 |
| 屏幕阅读器 | 每张卡片一个 `accessibilityLabel`：`标题，平台，时间，摘要状态`；装饰图标 `accessible={false}` | TalkBack + VoiceOver 各走一遍 |
| 状态播报 | Toast 用 `accessibilityLiveRegion="polite"`（Android）+ `announceForAccessibility`（iOS） | 删除一条听播报 |
| 状态不靠颜色 | 见 §2.3-1 | 灰度截图检查 |
| 焦点顺序 | 顶栏 → 横幅 → 列表 → FAB → Toast；弹层打开后 `accessibilityViewIsModal` | 外接键盘 Tab |
| Reduce Motion | §7 三条全部生效 | 系统"移除动画" |

**暗色对应关系**：不单独设计"暗色版页面"。所有页面只用语义 token，明暗由 token 映射（§11.2）自动切换。暗色下必须复核三处：① 封面占位 `sunken` 与页面 `canvas` 的差异是否可辨（1.15:1，可辨而不刺眼）；② 卡片描边 `line` 在 `canvas` 上是否可见（1.54:1 ✅）；③ 主按钮**按下色比默认色更亮**（`#A8C2FF` 比 `#7EA6FF` 亮）——这是刻意的，暗色里"更亮 = 更近"。

---

## 11. NativeWind 落地

### 11.1 token → className 映射表（可直接抄）

**颜色**

| 语义 | className |
|---|---|
| 页面底 | `bg-canvas` |
| 卡片 / 弹层底 | `bg-surface` |
| 占位 / 骨架 / 搜索框底 | `bg-sunken` |
| 遮罩 | `bg-overlay` |
| 主文字 | `text-ink` |
| 次文字（摘要 / 说明） | `text-ink-muted` |
| 三级文字（时间 / 域名 / 占位符） | `text-ink-subtle` |
| 禁用文字 | `text-ink-disabled` |
| 反色文字 | `text-ink-inverse` |
| 链接 / 强调文字 | `text-accent` |
| 主按钮底 | `bg-accent`（按下 `bg-accent-pressed`） |
| 选中 / 软强调底 | `bg-accent-soft` |
| 反色 Toast 上的撤销 | `text-accent-inverse` |
| 错误文字 | `text-danger` |
| 错误软底 | `bg-danger-soft` |
| 成功文字 | `text-success` |
| 成功软底 | `bg-success-soft` |
| 警示文字 | `text-warn` |
| 警示软底 | `bg-warn-soft` |
| 分割线 / 卡片描边 | `border-line` |
| 输入框 / 次要按钮描边 | `border-line-strong` |
| 聚焦描边 | `border-accent`（2px） |

**排版 / 尺寸 / 圆角**

| 语义 | className |
|---|---|
| 引导大标题 | `text-display font-semibold` |
| 页面 / 详情标题 | `text-title font-semibold` |
| 卡片标题 / 分区标题 | `text-heading font-semibold` |
| 正文 / 摘要 / 备注 | `text-body` |
| 按钮文字 / 表单标签 | `text-label font-medium` |
| 元信息 | `text-meta` |
| 角标 / chip | `text-caption font-medium` |
| 截断两行 | `numberOfLines={2}`（RN prop，不是 className） |
| 最小点击区 | `min-h-touch min-w-touch`（44） |
| 顶栏 / 设置行 | `h-14`（56） |
| 页面水平边距 | `px-4` |
| 卡片内边距 | `p-3` |
| 卡片间距 | `gap-3` |
| 列表底留白 | `pb-24` |
| 角标圆角 | `rounded-xs` |
| 按钮 / 输入框 / 缩略圆角 | `rounded-md` |
| 卡片 / 弹层圆角 | `rounded-xl` |
| FAB / chip | `rounded-full` |

### 11.2 主题机制（CSS 变量为主，`dark:` 为兜底）

**主方案**：颜色全部走 CSS 变量，页面只写一个 className（`bg-surface` 在明暗下自动不同），暗色跟随系统，不做主题切换（PRD §6.4 P6 明确 M1 不做）。

```js
// tailwind.config.js —— 逐字可用
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  darkMode: 'media',
  theme: {
    extend: {
      colors: {
        canvas:  'rgb(var(--c-canvas) / <alpha-value>)',
        surface: 'rgb(var(--c-surface) / <alpha-value>)',
        sunken:  'rgb(var(--c-sunken) / <alpha-value>)',
        overlay: 'var(--c-overlay)',
        ink: {
          DEFAULT:  'rgb(var(--c-ink) / <alpha-value>)',
          muted:    'rgb(var(--c-ink-muted) / <alpha-value>)',
          subtle:   'rgb(var(--c-ink-subtle) / <alpha-value>)',
          disabled: 'rgb(var(--c-ink-disabled) / <alpha-value>)',
          inverse:  'rgb(var(--c-ink-inverse) / <alpha-value>)',
        },
        line: {
          DEFAULT: 'rgb(var(--c-line) / <alpha-value>)',
          strong:  'rgb(var(--c-line-strong) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'rgb(var(--c-accent) / <alpha-value>)',
          pressed: 'rgb(var(--c-accent-pressed) / <alpha-value>)',
          soft:    'rgb(var(--c-accent-soft) / <alpha-value>)',
          inverse: 'rgb(var(--c-accent-inverse) / <alpha-value>)',
        },
        danger:  { DEFAULT: 'rgb(var(--c-danger) / <alpha-value>)',  soft: 'rgb(var(--c-danger-soft) / <alpha-value>)' },
        success: { DEFAULT: 'rgb(var(--c-success) / <alpha-value>)', soft: 'rgb(var(--c-success-soft) / <alpha-value>)' },
        warn:    { DEFAULT: 'rgb(var(--c-warn) / <alpha-value>)',    soft: 'rgb(var(--c-warn-soft) / <alpha-value>)' },
      },
      fontSize: {
        display: ['28px', { lineHeight: '36px' }],
        title:   ['22px', { lineHeight: '30px' }],
        heading: ['17px', { lineHeight: '24px' }],
        body:    ['16px', { lineHeight: '24px' }],
        label:   ['16px', { lineHeight: '22px' }],
        meta:    ['13px', { lineHeight: '18px' }],
        caption: ['12px', { lineHeight: '16px' }],
      },
      borderRadius: { xs: '4px', sm: '6px', md: '8px', lg: '12px', xl: '16px' },
      spacing: { touch: '44px', fab: '56px' },
    },
  },
};
```

```css
/* global.css —— 与 §2.1 一一对应，改色只改这里 */
@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  :root {
    --c-canvas: 246 246 247;  --c-surface: 255 255 255;  --c-sunken: 239 239 242;
    --c-overlay: rgba(26,26,30,0.40);
    --c-ink: 26 26 30;  --c-ink-muted: 85 85 94;  --c-ink-subtle: 101 101 111;
    --c-ink-disabled: 166 166 174;  --c-ink-inverse: 255 255 255;
    --c-line: 227 227 231;  --c-line-strong: 210 210 216;
    --c-accent: 37 99 235;  --c-accent-pressed: 29 78 216;
    --c-accent-soft: 239 244 254;  --c-accent-inverse: 169 196 255;
    --c-danger: 192 38 30;   --c-danger-soft: 251 234 232;
    --c-success: 31 107 59;  --c-success-soft: 228 241 232;
    --c-warn: 138 75 0;      --c-warn-soft: 251 241 222;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --c-canvas: 14 14 16;  --c-surface: 26 26 30;  --c-sunken: 38 38 43;
      --c-overlay: rgba(0,0,0,0.60);
      --c-ink: 242 242 244;  --c-ink-muted: 180 180 188;  --c-ink-subtle: 154 154 164;
      --c-ink-disabled: 107 107 116;  --c-ink-inverse: 11 16 32;
      --c-line: 51 51 58;  --c-line-strong: 74 74 83;
      --c-accent: 126 166 255;  --c-accent-pressed: 168 194 255;
      --c-accent-soft: 30 42 68;  --c-accent-inverse: 29 78 216;
      --c-danger: 255 138 128;  --c-danger-soft: 58 31 29;
      --c-success: 123 214 155; --c-success-soft: 23 46 32;
      --c-warn: 240 180 41;     --c-warn-soft: 58 46 20;
    }
  }
}
```

**兜底方案（若 `prefers-color-scheme` 在原生端不生效）**：token 名不变，改成双色族 + `dark:` 变体，页面只多一个前缀：

| 语义 | 兜底 className |
|---|---|
| 页面底 | `bg-canvas dark:bg-canvas-dark` |
| 卡片底 | `bg-surface dark:bg-surface-dark` |
| 主文字 | `text-ink dark:text-ink-dark` |
| 次文字 | `text-ink-muted dark:text-ink-muted-dark` |
| 描边 | `border-line dark:border-line-dark` |
| 主按钮底 | `bg-accent dark:bg-accent-dark` |

> 两套方案**只允许存在一种**。阶段 6 第一天用真机验证 `prefers-color-scheme`，一天内定死，不许"半个页面用变量、半个页面用 `dark:`"。

### 11.3 无法用 className 表达的 token（放 `src/ui/tokens.ts`）

| token | 形态 | 为什么不能用 className |
|---|---|---|
| `elevation.flat/card/float/modal` | `ViewStyle` 对象 | Android 用 `elevation`、iOS 用 `shadow*`，双端取值不同，且暗色要整体关闭 |
| `motion.*` | `{ duration, easing }` | `Animated.timing` 的参数 |
| `iconSize.*` | 12 / 16 / 20 / 24 / 28 | 图标组件的 `size` prop |
| `layout.*` | `{ headerHeight: 56, cardHeight: 144, coverWidth: 104, coverHeight: 59 }` | 参与计算的数值（`getItemLayout`、骨架对齐） |
| `hitSlop` | `{ top: 12, bottom: 12, left: 12, right: 12 }` | RN prop |

**单一真相源**：`global.css` 的变量是颜色的唯一来源；`tokens.ts` 只放"className 表达不了的东西"，不重复定义颜色。需要原生颜色值的地方（`ActivityIndicator color`、`placeholderTextColor`、`StatusBar`）走 `src/ui/useColors.ts`（`useColorScheme()` + `palette.ts`），`palette.ts` 与 `global.css` 的一致性由阶段 6 的一个单测（读 css 文本做比对）保证。

---

## 12. 与 PRD 的偏差 / 本规范的未定项

### 12.1 偏差（已上报 MAIN，未改 PRD）

| # | PRD 原文 | 本规范 | 理由 |
|---|---|---|---|
| 1 | §6.4 P2「卡片：封面 16:9」 | 卡片为**横向布局**：封面 104×59（16:9 裁切）作缩略图，不是通栏 16:9 | 通栏 16:9 在 375pt 宽屏下封面高约 193，单卡约 340，一屏仅 2.2 条，与 §3.4「不能慢」和 §9「1000 条 60fps」相悖。**封面 16:9、标题 2 行、摘要 2 行三条全部保留**，只把封面从通栏改为缩略 |
| 2 | §6.7「离线横幅…可点开看队列」 | M1 横幅**不可点**，只显示「离线 · N 条待整理」 | M1 没有"队列页"，做成可点就得造一个 M2 页面（§6.6 明确禁止） |
| 3 | §7.7.2「高可信…标『AI 摘要』」 | 卡片不标，**详情页**摘要块标「AI 摘要」 | 每张卡都标会污染 meta 行；PRD 该行属于"角标"列，卡片侧要求是"无角标"，已满足 |
| 4 | §7.2 主流程第 8 步「自动归入平台收藏夹视图」 | M1 无任何收藏夹/平台视图 UI | 与 §6.6「平台收藏夹视图属 M2」直接冲突；以禁建清单为准 |
| 5 | AC-21「详情页显示…分类标签」 | M1 详情页**不显示**分类标签 | 与 §6.6「分类/标签在 M2、M1 条目无分类可见」冲突，且 M1 数据模型无此字段 |
| 6 | §6.4 P1 屏 3「去分享一条」按钮 | 改为**文案说明 + 折叠项**「分享面板里找不到？」，不做按钮 | App 无法主动唤出别的 App 的分享面板，这个按钮点了没有可执行结果，属 §6.6 禁止的空壳按钮 |
| 7 | §6.7「AI 未配置提示…可在设置重新触发」 | M1 不加设置入口：横幅关闭后 **7 天到期**且仍无摘要则自动重现，配置成功后永久消失 | 加一个只为横幅服务的设置行，收益低于噪声；7 天自动重现已覆盖需求 |

### 12.2 未定项（留给阶段 6 / 实现决定，不阻塞）

| # | 项 | UI 的建议 |
|---|---|---|
| 1 | 图标来源（`@expo/vector-icons` 单族 / 文字字形 / SVG） | Ionicons 单族按需 import，避免全量字体 |
| 2 | `prefers-color-scheme` 在 RN 原生端是否生效 | 阶段 6 第一天真机验证，二选一后删掉另一套 |
| 3 | 列表组件（FlatList / FlashList） | PRD §9 写的是"FlashList Masonry"，M1 是单列、无瀑布流，**不需要 Masonry**；FlatList 即可，不必新增依赖 |
| 4 | 触感反馈（`expo-haptics`） | M1 不做，避免新增依赖 |
| 5 | 是否引入 `twMerge` / 组件库 | 不引入；组件手写，`className` 直接透传 |
