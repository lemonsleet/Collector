# 组件规格（COMPONENTS）

> Owner: UI。实现位置：`apps/mobile/src/ui/components/`。
> 颜色/字号/间距一律引用 `docs/ui/SPEC.md`；本文件给 **API、结构、状态、双端差异**。

---

## 0. 通用约定（所有组件都适用）

| # | 约定 |
|---|---|
| 1 | 每个组件一个目录 + `index.ts` 统一导出；**不引入**组件库、`twMerge`、`clsx` |
| 2 | props 必须显式声明类型，禁止 `any`；`className?: string` 放最后，由使用方覆盖布局，**不允许**覆盖颜色 |
| 3 | 可点组件一律基于 `Pressable`，不用 `TouchableOpacity`；`pressed` 态统一 `opacity-70`（120ms） |
| 4 | 最小点击区 **44×44**：视觉可以更小，用 `hitSlop={{top:12,bottom:12,left:12,right:12}}` 补 |
| 5 | 所有图标 `accessible={false}`；所有纯图标按钮必须有 `accessibilityLabel` |
| 6 | 禁用态 = `accessibilityState={{disabled:true}}` + `disabled` prop + 视觉三重（见 SPEC §2.3-4） |
| 7 | 组件内**不写死颜色**，只写 className；需要原生颜色值时读 `useColors()`（SPEC §11.3） |
| 8 | 组件**不发起数据请求**，只受 props 驱动（容器页负责取数），便于单测 |

**道具名约定**：`variant`（形态）、`tone`（语义色，仅当 variant 不够时）、`size`（尺寸）、`state`（业务状态）、`loading`（异步中）。

---

## 1. ItemCard

**目的**：Feed / 搜索结果里的一条收藏。**唯一需要处理 6 种业务状态的组件**，状态判定来自数据层，组件只管渲染。

### API

```ts
type ItemCardState =
  | 'enriching_placeholder'   // 1 整理中·无元数据
  | 'enriching_titled'        // 2 整理中·有元数据
  | 'summary_high'            // 3 有摘要·高可信
  | 'summary_low'             // 4 有摘要·低可信
  | 'unorganized'             // 5 未整理
  | 'title_only';             // 6 仅标题

interface ItemCardProps {
  state: ItemCardState;
  title: string;              // 已按兜底顺序算好：平台标题 → 分享文本 → IDN 域名 → '无标题'
  domain?: string;            // 状态 1/6 显示
  coverUrl?: string | null;   // 状态 1/6 为空
  summary?: string | null;
  snippet?: React.ReactNode;  // 搜索命中片段（P3 用，优先于 summary）
  platform: 'bilibili' | 'youtube' | 'web' | 'image' | 'note';
  savedAt: number;            // 相对时间由组件格式化
  onPress: () => void;
  onConfigureAi?: () => void; // 状态 5 的文字动作
  className?: string;
}
```

### 结构（横向布局，固定高 144）

| 区 | 尺寸 | 内容 |
|---|---|---|
| 卡片容器 | 宽 = 屏宽 − 32，`min-h-[144] p-3 rounded-xl bg-surface border border-line` | 横向 `flex-row` |
| 封面 | 104×59，`rounded-md bg-sunken` | `:cover`，无图时显示灰块 + 域名（`text-meta text-ink-subtle`，居中，2 行截断） |
| 文本列 | `flex-1 ml-3` | 标题块 / 摘要块 / meta 行，`justify-between` |
| 标题 | `text-heading text-ink`，`numberOfLines={2}` | 高 48 |
| 摘要区 | `text-body text-ink-muted`，`numberOfLines={2}` | 高 48（低可信时上方多一行 18 的 badge，卡片整体不变高，摘要压到 1 行） |
| meta 行 | h18 | `PlatformChip` + 「·」+ 相对时间 `text-meta text-ink-subtle`；右侧状态角标 |

> **固定高 144 是硬约束**：`getItemLayout` 与骨架对齐依赖它；任何状态不得改变卡片高度（状态 4 用"摘要从 2 行压到 1 行"腾出角标位，而不是加高）。

### 六态渲染差异（对应 SPEC §9.1）

| 状态 | 封面 | 标题 | 摘要区 | 角标 |
|---|---|---|---|---|
| 1 `enriching_placeholder` | 灰块 + 域名 | 两条骨架条（60%/40%，`bg-sunken rounded-xs h-4`） | 两条骨架条（90%/70%，h-3） | `StatusPill enriching` |
| 2 `enriching_titled` | 真图（未到则灰块） | 真标题 | 「正在生成摘要」+ 三点脉冲 | `StatusPill enriching` |
| 3 `summary_high` | 真图 | 真标题 | 摘要 2 行 | 无 |
| 4 `summary_low` | 真图 | 真标题 | `ConfidenceBadge low` + 摘要 1 行 | `ConfidenceBadge low` |
| 5 `unorganized` | 真图 | 真标题 | 「未整理」`text-ink-subtle` + 「配置 AI」文字动作 | `StatusPill unorganized` |
| 6 `title_only` | 灰块 + 域名 | 域名或裸 URL（`text-heading`） | 「无法获取 · 重试」`text-meta text-ink-muted` | `StatusPill retry` |

### 状态与交互

| 状态 | 行为 |
|---|---|
| default | 整卡可点 → `onPress` |
| pressed | `opacity-70`，120ms |
| disabled | **不存在**（所有状态都可进详情；整理中也可以看骨架） |
| loading | 无（状态 1/2 就是加载态，不再叠加 spinner） |
| error | 状态 6 即"元数据失败"，重试入口在详情页，卡片上不放重试按钮 |

- 「配置 AI」（状态 5）是卡内唯一独立可点区域：点击 `onConfigureAi` 且**不触发** `onPress`（用嵌套 `Pressable` + `stopPropagation` 不可靠，改为把该区域包在卡片 Pressable 之外的同级层，或让父级判断 `event.target`）。
- **禁止**长按菜单、左滑动作、拖动。

### 无障碍

- `accessibilityRole="button"`。
- `accessibilityLabel` = `${title}，${平台中文名}，${相对时间}，${状态短语}`。状态短语：整理中 / 有摘要 / AI 推测 / 未整理 / 无法获取。
- 骨架条 `accessible={false}`，不朗读。
- 角标文字本身会被朗读，label 里不重复拼角标文案（避免读两遍）。

### 双端

- 图片 `resizeMode="cover"`；Android 需显式 `bg-sunken` 兜底（避免透明底闪黑）。
- 阴影：light 用 `elevation.card`；dark **不加阴影**，靠 `border-line`（SPEC §6）。
- iOS 长按标题复制**不在此组件**（只在详情页），避免卡片手势冲突。

### 禁止

在卡片上显示分类/标签（M2）、批量选择框、收藏夹图标、播放按钮、渐变遮罩。

---

## 2. ConfidenceBadge

**目的**：把"这条摘要是 AI 猜的"说清楚。**M1 只有 `low` 一档**（高可信无角标，无摘要不显示）。

### API

```ts
interface ConfidenceBadgeProps {
  variant?: 'low';        // M1 唯一值，预留扩展
  size?: 'sm' | 'md';     // sm=卡片内(12/16)，md=详情页(12/18 有底)
  className?: string;
}
```

### 结构

| size | 高 | 内边距 | 圆角 | 内容 |
|---|---|---|---|---|
| `sm` | 18 | `px-1.5` | `rounded-xs` | ⚠️（12）+ 空格 + 「AI 推测」`text-caption text-warn`，底 `bg-warn-soft` |
| `md` | 22 | `px-2` | `rounded-xs` | 同上，额外 1px `border-warn/30` |

- 卡片内（`sm`）与摘要同列，**占一行**，此时摘要显示 1 行。
- 详情页（`md`）独立一行，位于 meta 行下方。
- 文字 **必须**同时包含「AI」与「推测」——不能只写「⚠️」（图标/emoji 不是文字信息）。

### 状态

不交互、不可点、无 pressed/disabled。若后续需要解释（"为什么是推测"），**不做** popover（M1 无此交互），原因写在详情摘要块下方一行 `text-meta`。

### 无障碍

- `accessibilityRole="text"`，`accessibilityLabel="AI 推测，摘要依据不足"`。
- 对比度：`text-warn` / `bg-warn-soft` = 6.07（light）/ 7.13（dark）✅。
- `maxFontSizeMultiplier={1.3}`（固定高度容器，唯一允许限制缩放的地方之一）。

### 双端

⚠️ emoji 在 Android 12 以下与 iOS 渲染宽度不同：**用矢量图标替代 emoji** 时尺寸固定 12×12，读屏 label 不变。两端都必须核对不换行（`numberOfLines={1}`）。

---

## 3. StatusPill

**目的**：卡片右侧的状态短语（整理中 / 未整理 / 重试）。与 `ConfidenceBadge` 分工：**Pill 说"处理到哪了"，Badge 说"摘要可信度"**。

### API

```ts
interface StatusPillProps {
  state: 'enriching' | 'unorganized' | 'retry';
  className?: string;
}
```

| state | 文案 | 样式 |
|---|---|---|
| `enriching` | 「整理中」 | `bg-sunken text-ink-subtle text-caption rounded-xs px-1.5 h18` |
| `unorganized` | 「未整理」 | `bg-sunken text-ink-subtle` |
| `retry` | 「无法获取」 | `bg-danger-soft text-danger` |

不交互。整理中的三点动画放在摘要区，**不在 Pill 内**（Pill 保持静态，避免列表内多处动画）。

---

## 4. PlatformChip

**目的**：一眼看出条目来自哪个平台。

### API

```ts
interface PlatformChipProps {
  platform: 'bilibili' | 'youtube' | 'web' | 'image' | 'note';
  size?: 'sm' | 'md';
  className?: string;
}
```

| platform | 文案 | 图标（可选） |
|---|---|---|
| `bilibili` | 「B站」 | 无 |
| `youtube` | 「YouTube」 | 无 |
| `web` | 「网页」 | 无 |
| `image` | 「图片」 | 无 |
| `note` | 「笔记」 | 无 |

- 样式：`bg-sunken text-ink-muted text-caption rounded-full px-2 h20`（`sm` = h18）。
- **不用平台品牌色、不用平台 logo**（暗色对比度 + 商标）。
- 不交互；详情页 meta 行与卡片 meta 行同一组件同一尺寸。

---

## 5. SkeletonCard

**目的**：加载态的唯一视觉形式。**尺寸必须与真卡完全一致**，否则数据到达会跳。

### API

```ts
interface SkeletonCardProps {
  variant: 'card' | 'detail';
  /** 关闭时用静态 opacity-60（Reduce Motion） */
  animate?: boolean;
}
```

| variant | 尺寸 | 结构 |
|---|---|---|
| `card` | 与 `ItemCard` 同：高 144，宽 = 屏宽 − 32 | 封面灰块 104×59 + 3 条文字条（h4 / h3 / h3，宽 70% / 90% / 40%） |
| `detail` | 自适应 | 封面灰块（宽 × 9/16）+ 标题条 h6（80%）+ meta 条 h3（40%）+ 摘要条 3 条（100% / 90% / 60%） |

### 状态

| 状态 | 表现 |
|---|---|
| pulse | `Animated.loop` opacity 0.55 ↔ 1.0，`motion.pulse`（1200ms） |
| static | Reduce Motion 或首次渲染禁用动画时：`opacity-60` 固定 |

- 骨架块一律 `bg-sunken rounded-md`，**不做** shimmer 扫光（成本高、暗色下刺眼）。
- Feed 首屏渲染 **3–5 张**（按屏高算，至少铺满可视区）。

### 无障碍

`accessible={false}` + 容器 `accessibilityLabel="正在加载"`（只读一次）。列表整体 `accessibilityState={{busy:true}}`。

### 禁止

全屏 spinner、白屏、骨架高与真卡不一致、骨架数量随数据变化（会跳动）。

---

## 6. EmptyState

**目的**：把"没有"变成"下一步做什么"。**禁止只有插画、禁止只有"暂无数据"**。

### API

```ts
interface EmptyAction { label: string; onPress: () => void; variant?: 'primary' | 'text' }

interface EmptyStateProps {
  variant: 'feed' | 'search';
  title: string;                 // ≤14 字
  description?: string;          // ≤30 字/行，最多 2 行
  actions: EmptyAction[];        // 1–2 个，第一个是主按钮，其余为文字动作
  /** 就地展开的补充说明（"分享面板里没有？"），不跳页 */
  collapsible?: { label: string; content: string };
}
```

### 结构

| 区 | 样式 |
|---|---|
| 容器 | `flex-1 items-center justify-center px-5`（撑满列表区剩余高度） |
| 标题 | `text-heading text-ink text-center` |
| 说明 | `text-body text-ink-muted text-center mt-2`，2 行 |
| 主按钮 | `PrimaryButton`，`mt-6`，宽度 `min-w-[160]` |
| 文字动作 | `text-label text-accent`，`mt-4`，44 点击区 |
| 折叠说明 | 展开后 `text-meta text-ink-subtle mt-4` 左对齐 3 行 |

**两种变体的文案（照抄 PRD）**

| variant | 标题 | 说明 | 动作 |
|---|---|---|---|
| `feed` | 「还没有收藏」 | 「在 B站 / YouTube 点分享，选 Collector」 | 主「粘贴链接」/ 文字「分享面板里没有？」（就地展开） |
| `search` | 「没有找到「索引」」 | 「换个更短的词」 | 主「看看最近 20 条」/ 文字「换个更短的词」（回填输入框） |

### 四态中的位置

空态即"空"，无加载/错误叠加。若空态与错误同时可能（DB 打不开且列表为空），**错误优先**，绝不显示空态。

### 无障碍

标题 `accessibilityRole="header"`。整个容器 `accessible={false}`（让读屏逐个读按钮）。

### 禁止

插画、emoji 大图标、"空空如也"/"哎呀"/"oops"、无动作的空态。

---

## 7. ErrorState

**目的**：说清"哪坏了 + 一句原因 + 怎么办"，**不许弹窗、不许白屏、不许"未知错误"**。

### API

```ts
interface ErrorStateProps {
  variant: 'full' | 'inline';
  title: string;          // ≤14 字，人话
  reason?: string;        // ≤30 字，人话
  detail?: string;        // 错误码/技术信息，默认折叠
  retry?: { label?: string; onPress: () => void };
  secondaryAction?: { label: string; onPress: () => void };
}
```

### 结构

| variant | 布局 |
|---|---|
| `full` | 撑满页面：居中，标题 `text-heading`、原因 `text-body text-ink-muted`、`PrimaryButton`「重试」、折叠「详细信息」（`text-meta text-ink-subtle`，展开显示 `detail`，`selectable` 可复制） |
| `inline` | 行内：`bg-danger-soft rounded-md p-3`，左 `warning` 图标 16，右标题 + 原因 + 「重试」文字动作；高自适应，最小 44 |

### 状态

无 loading；`retry` 按下后由调用方切换成 loading 文案（组件不内建）。

**M1 的 `full` 错误只有两处**：① P2 数据库打不开；② P4 条目已删除/不存在。其余错误一律 `inline` 或 Toast——**不允许把局部失败渲染成整页错误**。

### 无障碍

`accessibilityRole="alert"`（full）/ `"text"`（inline）；`detail` 折叠按钮 `accessibilityState={{expanded}}`。

### 禁止

「操作失败」「未知错误」「网络异常，请稍后重试」这类无信息文案；失败原因里出现 `pending_enrich` / job / token / FTS 等实现词（PRD §7.7.1-④）。

---

## 8. SearchBar

**目的**：进搜索、显示搜索词、退出搜索。**同屏模式切换的核心控件**。

### API

```ts
interface SearchBarProps {
  mode: 'idle' | 'active';
  value: string;
  onChangeText: (t: string) => void;
  onFocus: () => void;      // idle 下点一下 → 进入 active
  onCancel: () => void;     // active 下的「取消」
  onClear: () => void;
  placeholder?: string;     // 默认「搜索标题、摘要、备注」
  autoFocus?: boolean;
  className?: string;
}
```

### 结构

| 模式 | 布局 |
|---|---|
| `idle` | `flex-row items-center h-11 rounded-md bg-sunken px-3`：`search` 图标 20（`text-ink-subtle`）+ 输入区（`text-body`，placeholder `text-ink-subtle`）|
| `active` | 同上 + 右侧「取消」`text-label text-accent`（44 点击区）+ 有内容时显示 `clear` 按钮（20 图标，44 点击区） |

- `idle` 下输入框 **不可编辑**（`editable={false}`），点击整条进入 `active` 并聚焦——避免两个入口行为不一致。
- `active` 下输入框 `editable`、`autoFocus`、`returnKeyType="search"`。
- 高度固定 44，**不做展开动画**（避免与"无过场"冲突）。

### 状态

| 状态 | 表现 |
|---|---|
| default | `bg-sunken`，无描边 |
| focused | `bg-surface border border-accent`（2px 用 `border-2` 会改变内尺寸 → 改用 `border` + 内阴影方案：**固定 2px 透明边框**，聚焦时只改颜色，避免跳动） |
| disabled | 不存在（搜索永远可用，离线也可用） |

### 无障碍

`accessibilityLabel="搜索"`，`accessibilityHint="搜索标题、摘要和备注"`；「取消」`accessibilityRole="button"`。

### 双端

- Android：`autoCorrect={false}`，`importantForAutofill="no"`（不要系统填充）。
- iOS：`clearButtonMode="never"`（用自绘 clear，双端一致）；`returnKeyType="search"` 收起键盘。
- 键盘 `keyboardDismissMode="on-drag"` 由列表容器设置。

---

## 9. OfflineBanner

**目的**：说明"现在能干什么、什么在排队"，**不制造焦虑**。

### API

```ts
interface OfflineBannerProps {
  variant: 'offline' | 'ai-missing' | 'jobs';
  /** offline: '离线 · 3 条待整理'；jobs: '12 条整理中' */
  text: string;
  action?: { label: string; onPress: () => void };  // ai-missing → '去配置'
  onDismiss?: () => void;                            // 仅 ai-missing
  expanded?: boolean;                                // 仅 jobs
  onToggleExpand?: () => void;                       // 仅 jobs
}
```

### 结构

| variant | 高 | 底 | 内容 | 右侧 |
|---|---|---|---|---|
| `offline` | 32 | `bg-sunken` | `text-meta text-ink-muted px-4`，单行截断 | 无 |
| `jobs` | 32 | `bg-canvas` + `border-b border-line` | `text-meta text-ink-muted` | `chevron-down/up` 20（44 点击区） |
| `ai-missing` | 44 | `bg-warn-soft` | `text-meta text-warn` + 「去配置」`text-meta text-ink`（44 点击区） | 关闭 ×（44 点击区） |

- `jobs` 展开后追加 3 行（`text-meta`）：「处理中 2 条」「待处理 8 条」「失败 2 条」——**就地展开，不跳页**（M1 无队列页）。
- **不可点开队列**：`offline` 变体无点击行为（与 PRD §6.7 的差异已在 SPEC §12 记录）。

### 状态

| 状态 | 表现 |
|---|---|
| visible | 显示 |
| leaving | 离线恢复后 2s 内消失（`motion.base` 高度收起 + 淡出） |
| dismissed | `ai-missing` 关闭后 7 天内不再渲染（状态存数据层，组件不存） |

### 文案规则

- 离线：「离线 · 3 条待整理」。**禁止**「网络连接失败，请检查网络」。
- AI 未配置：「未整理：配置 AI 后自动生成摘要」。**禁止**「AI 服务不可用」。
- 同时最多 2 条；**离线时隐藏 `ai-missing`**（离线时让用户去配 AI 是坏建议）。

### 无障碍

`accessibilityLiveRegion="polite"`（Android）；出现时 `announceForAccessibility`（iOS）**只播报一次**（用 ref 去重，避免列表刷新反复播报）。

---

## 10. UndoToast

**目的**：L0 可逆操作的唯一反馈形式（删除 / 已保存 / 已在收藏里 / 失败）。

### API

```ts
interface UndoToastProps {
  kind: 'saved' | 'already' | 'deleted' | 'failed';
  text: string;                                  // '已删除' / '已保存' / '已在收藏里' / '没存上'
  action?: { label: string; onPress: () => void }; // 通常是 '撤销' 或 '查看'
  durationMs?: number;                           // 默认 5000
  onHide: () => void;
}
```

### 结构

| 区 | 样式 |
|---|---|
| 容器 | 左右 16，`h-12 rounded-lg px-4`，`bg-ink`（反色：light 深底浅字 / dark 浅底深字），`elevation.float` |
| 文本 | `text-label text-ink-inverse flex-1`，1 行截断 |
| 动作 | `text-label text-accent-inverse`（light 9.94 / dark 5.99 ✅），44 点击区 |

- **同时只保留一条**：新的顶掉旧的，旧的视为已确认（PRD §7.7.3）。
- 位置：`bottom = insets.bottom + 16`；显示时 FAB 上移到 `insets.bottom + 76`（`motion.base`）。
- 进出：`translateY(12→0)` + opacity，180ms。

### 状态

| 状态 | 行为 |
|---|---|
| visible | 计时 `durationMs` |
| leaving | 到点或点击动作 → 淡出 180ms → `onHide` |
| 已存在另一条 | 旧的立刻结算（不清除其动作，按"已确认"处理） |

- `deleted` 必须带「撤销」；`saved` 可带「查看」；`failed` 带「重试」；`already` 带「查看」。
- **禁止**弹 Alert/Modal 做撤销（L0 不弹框）。

### 无障碍

`accessibilityLiveRegion="polite"` + `announceForAccessibility(text)`。动作按钮 `accessibilityLabel="撤销删除"`（比"撤销"更可懂）。

### 双端

- Android：Toast 位置与手势条冲突时以 `insets.bottom` 为准，不用系统 `ToastAndroid`（样式不可控、iOS 无对应）。
- iOS：不用系统 `ActionSheet`。

---

## 11. UrlInputModal

**目的**：P5 的全部交互。它既是组件也是唯一使用它的页面形态——**双端同一套自绘 sheet**（不用系统 ActionSheet、不做拖拽关闭）。

### API

```ts
type ValidationState =
  | { kind: 'idle' }                                  // 空
  | { kind: 'invalid_text'; message: string }         // 非 URL 文本
  | { kind: 'note_offer'; message: string }           // ≥10 字非 URL，给"改为保存为笔记"
  | { kind: 'duplicate'; existingId: string }         // 已在收藏里
  | { kind: 'valid'; platform: Platform; canonical: string };

interface UrlInputModalProps {
  visible: boolean;
  onClose: () => void;
  onSaveLink: (url: string) => Promise<{ ok: true; id: string } | { ok: false; code: string }>;
  onSaveNote: (text: string) => Promise<{ ok: true; id: string } | { ok: false; code: string }>;
  onOpenExisting: (id: string) => void;
  onReadClipboard: () => Promise<string | null>;
}
```

### 结构

见 `SCREENS.md P5`（遮罩 / 抓手 / 标题 / 输入 / 读取剪贴板 / 预览行 / 错误行 / 按钮区）。要点：

| 部分 | 规格 |
|---|---|
| 容器 | `Modal transparent animationType="slide"`，内层 `bg-surface rounded-t-xl`，`maxHeight: 85%`，`minHeight: 45%` |
| 遮罩 | `bg-overlay`，`Pressable onPress={onClose}` |
| 输入 | `TextField multiline autoFocus`，`min-h-96`，`text-body`，`textAlignVertical="top"`（Android） |
| 底部按钮 | 「取消」`SecondaryButton` + 「保存」`PrimaryButton`，`flex-row gap-3`，各 `flex-1` |

### 状态矩阵

| 输入 | 保存按钮 | 错误行 | 额外动作 |
|---|---|---|---|
| 空 / 空格 | disabled（`bg-sunken text-ink-disabled`） | 不显示 | 无 |
| <10 字非 URL | disabled | 「这看起来不是链接」 | 无 |
| ≥10 字非 URL | disabled | 说明一行 | 次要按钮「改为保存为笔记」 |
| 合法 URL | enabled | 不显示 | 预览行 |
| 已存在 | enabled | 「已在收藏里」 | 行内「查看那条」 |
| 写入失败 | enabled（恢复） | 「没存上（E_DB）· 重试」 | 行内「重试」 |
| 保存中 | loading（文案「保存中」） | 不显示 | 按钮禁用 |

### 交互与转场

- 打开：系统 `slide_from_bottom`；`autoFocus` 让键盘立即弹出；sheet 上移。
- 保存成功：**先关闭 sheet，再 push 详情**（`onClose()` → `router.replace('/item/'+id)`），避免"页面跳了但弹层还在"。
- 「读取剪贴板」：一次性读，结果填入输入框（覆盖，不追加）；空/无权限 → 错误行「剪贴板里没有链接」。
- 关闭：`onClose`（点遮罩 / 取消 / Android 返回），**不二次确认**。

### 无障碍

- 容器 `accessibilityViewIsModal`（iOS）+ `importantForAccessibility="yes"`。
- 标题 `accessibilityRole="header"`。
- 错误行 `accessibilityLiveRegion="polite"`（输入变化时播报，但需防抖 500ms，避免逐字播报）。

### 双端

- **不做** iOS 下拉关闭、不做键盘上方浮动按钮。
- Android：`windowSoftInputMode=adjustResize`（已由全局配置），sheet 用 `KeyboardAvoidingView behavior="height"`。
- iOS：`behavior="padding"`，注意底部安全区叠加。

### 禁止

全屏页面、拖拽、自动读剪贴板、"确定放弃"确认、成功后停在原地。

---

## 12. SettingsRow

**目的**：设置 / 详情操作区 / 引导自检行的统一行容器。

### API

```ts
interface SettingsRowProps {
  variant: 'nav' | 'value' | 'toggle' | 'action' | 'select';
  label: string;                  // 主文 text-label
  value?: string;                 // 右侧值 text-label text-ink-muted
  description?: string;           // 次行说明 text-meta text-ink-subtle（1–2 行）
  leadingIcon?: React.ReactNode;  // 20，可选
  onPress?: () => void;           // nav/action/select 必填
  toggle?: { value: boolean; onChange: (v: boolean) => void };  // toggle 必填
  selected?: boolean;             // select 用
  destructive?: boolean;          // 文字用 text-danger
  disabled?: boolean;
  className?: string;
}
```

### 结构

| variant | 左 | 右 |
|---|---|---|
| `nav` | label（+ description） | value（可选）+ `chevron-right` 20 |
| `value` | label | value（`text-ink-muted`），无 chevron |
| `toggle` | label（+ description） | `Switch` |
| `action` | label（+ description） | 可选 chevron-right；用于触发动作者（导出） |
| `select` | label | `selected` 时 `check` 16 `text-accent` |

- 容器：`min-h-14 flex-row items-center px-4 bg-surface`；相邻行之间 `border-b border-line`（最后一行不画）；分组外框 `rounded-xl overflow-hidden border border-line`。
- 说明行：`text-meta text-ink-subtle mt-0.5`，最多 2 行。
- `destructive` 只改文字色为 `text-danger`，**不**改背景（背景红会变成"主要动作"）。

### 状态

| 状态 | 表现 |
|---|---|
| default | 见上 |
| pressed | 整行 `bg-sunken`（比 `opacity` 更清晰）；`motion.fast` |
| disabled | label `text-ink-disabled` + 无 pressed 反馈 + `accessibilityState.disabled` |
| loading | 仅 `action` 用：右侧把 value 换成三点 `⋯`，整行禁用 |

### 无障碍

- `accessibilityRole`：`nav/action/select` → `"button"`；`toggle` → `"switch"`（`accessibilityState={{checked}}`）；`value` → `"text"`。
- `accessibilityLabel` = label；若 value 是状态（如「未配置」），拼进 label：`AI 服务商，未配置`。
- 读屏顺序：label → description → value。

### 双端

- `Switch`：iOS 用 `trackColor`/`thumbColor` 映射 `accent` / `line-strong`；Android 用 `thumbColor` + `trackColor`。**颜色从 token 取，不写死**。
- 分割线用 1px 的 `border-b`（Android 上 `1px` 可能被舍入，用 `1 / PixelRatio.get()` 时统一走 `border-line`）。

---

## 13. KeyInput

**目的**：填 API Key。安全 + 可核对。

### API

```ts
interface KeyInputProps {
  value: string;
  onChangeText: (t: string) => void;
  state?: 'default' | 'error';
  alreadyConfigured?: boolean;   // 已配置时 placeholder 变「已配置，如需更换请输入新 Key」
  disabled?: boolean;
  className?: string;
}
```

### 结构

- 容器 `flex-row items-center h-11 rounded-md bg-surface border`，`px-3`。
- 左侧：输入框 `flex-1 text-body`，`secureTextEntry={!revealed}`，`autoCapitalize="none"` `autoCorrect={false}` `spellCheck={false}`。
- 右侧：「显示 / 隐藏」切换用 `eye` 图标 20（44 点击区），`accessibilityLabel` 随状态在「显示密钥 / 隐藏密钥」之间切换。
- 显形 **5 秒后自动切回密文**（防止明文长时间停留）。
- `state='error'` 时 `border-danger` + 下方 `text-meta text-danger` 一行。

### 状态

| 状态 | 表现 |
|---|---|
| default | `border-line-strong` |
| focused | `border-accent`（固定 2px 边框，只换颜色，不改变尺寸） |
| error | `border-danger` |
| disabled | `bg-sunken text-ink-disabled` |

### 无障碍

`accessibilityLabel="API Key"`，`accessibilityHint="密钥只保存在这台手机的安全存储里"`；显示切换按钮 `accessibilityLabel="显示密钥"` / `"隐藏密钥"`（状态变化时 label 跟着变）。

### 双端

- iOS：`autoComplete="off"` `textContentType="none"`，避免"强密码"覆盖层。
- Android：`importantForAutofill="no"`，避免输入法自动纠错。
- **禁止**把 Key 打印到日志、禁止放进 Redux/Zustand 的持久化 store（只在组件内 state + 保存时读一次）。

---

## 14. PrimaryButton / SecondaryButton / DestructiveButton

三个组件共享同一套尺寸与状态机，只有皮肤不同。

### API

```ts
interface ButtonProps {
  label: string;
  onPress: () => void;
  variant: 'primary' | 'secondary' | 'destructive' | 'destructiveFilled';
  size?: 'md' | 'lg';        // md=44，lg=48（弹层/引导主操作）
  block?: boolean;           // true → 全宽
  loading?: boolean;
  disabled?: boolean;
  leftIcon?: React.ReactNode;
  className?: string;
}
```

### 皮肤

| variant | 底 | 文字 | 描边 |
|---|---|---|---|
| `primary` | `bg-accent` | `text-ink-inverse text-label font-medium` | 无 |
| `secondary` | `bg-surface` | `text-ink` | `border border-line-strong` |
| `destructive` | 透明 | `text-danger` | 无（文字型危险动作，用在详情操作区） |
| `destructiveFilled` | `bg-danger` | `text-ink-inverse` | 无（L2 才用；M1 **不出现**，仅预留） |

- 尺寸：`md` h44 `px-4 rounded-md`；`lg` h48 `px-4 rounded-md`；`block` → `w-full`。
- 图标 20，与文字间距 8。

### 状态

| 状态 | 表现 |
|---|---|
| default | 见皮肤 |
| pressed | primary → `bg-accent-pressed`；secondary/destructive → `bg-sunken`；120ms |
| disabled | primary → `bg-sunken` + `text-ink-disabled`；secondary → `border-line` + `text-ink-disabled`；**指针无响应** |
| loading | 文字替换为 `ActivityIndicator size="small"` + 保持原 label（换成「保存中…」由调用方传），整体 disabled |

- `loading` 时**按钮宽度不变**（不许因文案变化导致布局跳动）：容器 `minWidth` 由文案预估固定，或 loading 时保留原 label 的透明副本。实现取"保留 label 文本 + 前置 spinner"。

### 无障碍

`accessibilityRole="button"`，`accessibilityState={{disabled, busy: loading}}`；`loading` 时 `accessibilityLabel` 追加「处理中」。

### 双端

- Android 不用系统 ripple（与 `pressed` 自绘冲突）→ `Pressable android_ripple={{color:'transparent'}}`。
- 按钮内文字 `maxFontSizeMultiplier` **不限制**；`lg` 按钮高度用 `min-h-12` 而非 `h-12`，允许随字号增高。

---

## 15. SectionHeader

**目的**：给长页（详情 / 设置 / AI 配置）分段。**不是标题**，不抢层级。

### API

```ts
interface SectionHeaderProps {
  title: string;
  right?: React.ReactNode;   // 右侧补充（如「AI 摘要」旁的 badge）
  className?: string;
}
```

### 结构

- `h-6 flex-row items-center justify-between mb-2`；标题 `text-meta font-medium text-ink-subtle`（13sp，小写中文不加粗放大）。
- **不做**全大写/字间距（中文无此概念）；**不做**分割线（靠间距 24 分组）。
- 首个 SectionHeader 上方 `mt-6`，后续由父容器控制。

### 无障碍

`accessibilityRole="header"`。

---

## 16. TextField（备注 / URL / Base URL / 模型名共用）

### API

```ts
interface TextFieldProps {
  value: string;
  onChangeText: (t: string) => void;
  variant: 'single' | 'multiline';
  placeholder?: string;
  state?: 'default' | 'error';
  autoFocus?: boolean;
  editable?: boolean;
  minHeight?: number;         // multiline 默认 96
  returnKeyType?: 'done' | 'next' | 'search';
  onSubmitEditing?: () => void;
  helperText?: string;        // 下方一行 text-meta
  className?: string;
}
```

### 结构

| variant | 尺寸 | 样式 |
|---|---|---|
| `single` | h44 | `bg-surface border border-line-strong rounded-md px-3 text-body` |
| `multiline` | min-h-96（`minHeight` 可覆盖） | 同上 + `py-3` + `textAlignVertical="top"`（Android） |

- 聚焦：`border-accent`（2px 固定边框换色，不改尺寸）。
- 错误：`border-danger` + `helperText` 用 `text-danger`。
- placeholder 色 `text-ink-subtle`（用 `placeholderTextColor`，取 `useColors()`）。

### 无障碍

`accessibilityLabel` = 对应 SectionHeader 文案（由使用方传）；多行输入 `textAlignVertical` 保证光标从左上开始。

### 双端

- iOS 多行输入默认有内边距差 2–3px → 用 `paddingVertical` 对齐。
- Android 需 `textAlignVertical="top"`，否则光标垂直居中。

---

## 17. IconButton / Fab / StepDots

| 组件 | API 要点 | 规格 |
|---|---|---|
| `IconButton` | `icon`, `label`（必填，供读屏）, `onPress`, `variant?: 'ghost'`, `disabled?` | 44×44 `rounded-full items-center justify-center`；pressed `bg-sunken`；图标 24 `text-ink` |
| `Fab` | `onPress`, `label`（默认「粘贴链接」）, `bottom?: number` | 56×56 `rounded-full bg-accent` + `plus` 28 `text-ink-inverse`；`elevation.float`；pressed `bg-accent-pressed`；`z-10` |
| `StepDots` | `count`, `active`, `className?` | `flex-row gap-2`；点 `h-2 w-2 rounded-full`，当前 `bg-accent`（宽 16 的胶囊）、其余 `bg-sunken`；切换 120ms 淡入；`accessible={false}`，容器 `accessibilityLabel="第 2 步，共 3 步"` |

**Fab 的硬约束**：出现即代表"唯一主操作"，同一屏不得再出现主按钮（P2 例外：空态时无 FAB，显示「粘贴链接」主按钮——二者互斥）。

---

## 附录 A：组件 × 页面 使用矩阵

| 组件 | P1 | P2 | P3 | P4 | P5 | P6 | P7 |
|---|---|---|---|---|---|---|---|
| ItemCard | — | ● | ● | — | — | — | — |
| SkeletonCard | — | ● | ● | ● | — | — | — |
| EmptyState | — | ● | ● | ● | — | — | — |
| ErrorState | — | ● | ● | ● | ● | ● | ● |
| SearchBar | — | ● | ● | — | — | — | — |
| OfflineBanner | — | ● | ● | — | — | — | — |
| UndoToast | — | ● | ● | ● | — | — | — |
| UrlInputModal | — | ●(宿主) | — | — | ● | — | — |
| SettingsRow | ●(自检行) | — | — | ●(操作区) | — | ● | ●(select) |
| KeyInput | — | — | — | — | — | — | ● |
| Primary/Secondary | ● | ●(空态) | ● | ● | ● | — | ● |
| DestructiveButton | — | — | — | ● | — | — | — |
| SectionHeader | — | — | — | ● | — | ● | ● |
| TextField | — | — | — | ●(备注) | ● | — | ● |
| IconButton | ●(跳过用文字) | ● | ● | ● | — | ● | ● |
| Fab | — | ● | ● | — | — | — | — |
| ConfidenceBadge | — | ● | ● | ● | — | — | — |
| StatusPill | — | ● | ● | ● | — | — | — |
| PlatformChip | — | ● | ● | ● | ● | — | — |
| StepDots | ● | — | — | — | — | — | — |

## 附录 B：所有组件共用的四态处理原则

| 态 | 组件层责任 | 页面层责任 |
|---|---|---|
| 加载 | 提供骨架变体 / loading 态，**尺寸与完成态一致** | 决定用骨架还是保留旧数据（搜索） |
| 空 | 提供 `EmptyState` 与文案契约（标题 ≤14 字，动作 1–2 个） | 决定用哪种变体、给哪些动作 |
| 错误 | 提供 `ErrorState`（inline/full）与折叠错误码 | 决定页面级还是行内；**局部失败不渲染成整页错误** |
| 离线 | 禁用态视觉 + 一句说明（不自带网络判断） | 顶部横幅 + 判断哪些能力置灰（写操作永不因离线置灰） |

> 组件**不做**网络判断、不做数据请求、不写全局状态；四态全部由页面（容器）根据数据层状态决定后传入。
