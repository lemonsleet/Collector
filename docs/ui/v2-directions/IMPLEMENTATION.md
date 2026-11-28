# v2 视觉改版 · 实现映射计划（方向 B · 暗房）

> 状态：方向已选定（主人 2026-11-28：「我更喜欢b的界面设计，但并不完美」）。
> 设计师正在按 6 处缺陷做第 4 轮修订，**最终 token 取值以修订后的 `b-anfang/direction.md` 为准**。
> 本文只写「怎么落到代码」，不含最终色值。

## 1. 决策记录

| # | 项 | 决定 | 来源 |
|---|---|---|---|
| 1 | 视觉方向 | **B · 暗房**（深底 + 琥珀单点光 + 大圆角 + 表面抬升） | 主人 2026-11-28 |
| 2 | 首页密度 | **保持一屏 1.7 条**（通栏出血封面 358×201 + 两行摘要） | 主人 2026-11-28 |
| 3 | 分类树 | 要改，理由是「太朴素」；在 B 的语言内加层级线/chevron/深度色阶 | 主人 2026-11-28 |
| 4 | 五处缺陷 | 详情页图标 scrim、浅色卡分离、设置页下半屏、空态统一、两栏加一行摘要 | MAIN 复核 + 主人确认 |

## 2. 22 个语义 token → `global.css`

槽位名与现有 `apps/mobile/global.css` **完全一致**，只换取值，不动 `tailwind.config.js` 的映射结构。

| token | CSS 变量 | 现有（SPEC 中性蓝） | B 方向 |
|---|---|---|---|
| bg.canvas | `--c-canvas` | `246 246 247` | 换成 B 的暖中性（浅）/ 近黑（深） |
| bg.surface | `--c-surface` | `255 255 255` | ↑ |
| bg.sunken | `--c-sunken` | `239 239 242` | ↑ |
| bg.overlay | `--c-overlay` | `rgba(26,26,30,0.40)` | ↑ |
| ink.primary | `--c-ink` | `26 26 30` | ↑ |
| ink.secondary | `--c-ink-muted` | `85 85 94` | ↑ |
| ink.tertiary | `--c-ink-subtle` | `101 101 111` | ↑ |
| ink.disabled | `--c-ink-disabled` | `166 166 174` | ↑ |
| ink.inverse | `--c-ink-inverse` | `255 255 255` | ↑ |
| line.default | `--c-line` | `227 227 231` | ↑ |
| line.strong | `--c-line-strong` | `210 210 216` | ↑ |
| accent.default | `--c-accent` | `37 99 235` | **琥珀** |
| accent.pressed | `--c-accent-pressed` | `29 78 216` | ↑ |
| accent.soft | `--c-accent-soft` | `239 244 254` | ↑ |
| accent.inverse | `--c-accent-inverse` | `169 196 255` | ↑ |
| danger.default | `--c-danger` | `192 38 30` | ↑ |
| danger.soft | `--c-danger-soft` | `251 234 232` | ↑ |
| success.default | `--c-success` | `31 107 59` | ↑ |
| success.soft | `--c-success-soft` | `228 241 232` | ↑ |
| warn.default | `--c-warn` | `138 75 0` | ↑ |
| warn.soft | `--c-warn-soft` | `251 241 222` | ↑ |
| focus.ring | 复用 accent | — | ↑ |

**同时要改**：`apps/mobile/src/ui/useColors.ts` 的明暗两套常量必须与 `global.css` 逐值同步（现有代码已注释要求同步）。

## 3. 字号阶梯 → `tailwind.config.js`

B 的阶梯：页面标题 22 / 详情标题 24 / 卡片标题 17（两栏 16）/ 正文 16 / meta 13 / caption 12。

现有 `fontSize` 有 7 档（display 28 / title 22 / heading 17 / body 16 / label 16 / meta 13 / caption 12）。
落法：
- `display` 28 → **删掉**（B 不用 28），P1 引导页若还需要大标题，改用 `title` 22 加行高。
- 新增 `dtitle` 24/33，只给内容详情页 h1。
- `label` 16/500 与 `body` 16/400 合并风险：B 全站正文 16，按钮文字也是 16。保留 `label` 作为「16 + 字重 500」，不改语义。

## 4. 圆角与阴影 → `tokens.ts`

| token | 现在 | B |
|---|---|---|
| `radius` xs/sm/md/lg/xl | 4/6/8/12/16 | **2 / 4 / 8 / 14 / 18** |
| 卡片 | 16 | **18** |
| 封面随卡顶 | — | 18 0 0 18 |
| chip | 全圆 | 全圆（不变） |
| FAB | 全圆 56 | 全圆 **56**（不变） |
| 吸底工具栏顶部 | — | **22** |
| `elevationFor` | 明暗各一套 | **暗色一律返回 `{}`（无阴影）**；浅色只保留 `card` 一档极轻投影，其余靠表面抬升 |

**这是最大的实现改动**：现有 `elevationFor(level, dark)` 在暗色下返回 `{}` 已经是这样了，但**浅色的 `card` 投影要减到 `shadowOpacity .06 / radius 2`**，因为 B 的浅色卡是靠 canvas 压深（修订项 2）而不是靠阴影分离。

## 5. 组件改造清单

| 组件 | 改动 | 风险 |
|---|---|---|
| `ItemCard` | 从「左图右文」改为**上图下文通栏出血**：封面 `aspectRatio 16/10` 或固定 201 高、无内边距出血到卡边、圆角只在上两角；文字区 padding 16；标题 17/24 两行、摘要 16/26 两行、meta 13 | 中：现有 `ItemCard` 有 6 种状态分支，全部要重排 |
| `ItemGridCard` | 封面固定高（修订后可能是 176）、标题 16/22 两行、**新增一行摘要**、meta 13 | 中 |
| `PlatformChip` | B 里平台是纯文字 + 点分隔，不是 chip | 低：改成纯文字即可，或保留 chip 但用 `bg.sunken` |
| `StatusPill` | B 里状态占摘要那一行（「正在生成摘要 ⋯」），不额外开角标 | 中：会影响 6 态映射 |
| `SettingsRow` | 行高 56→58，去掉分组容器边框改为 `bg.surface` 圆角块 | 低 |
| `EmptyState` | 线描图 148–168、标题 22、说明 16、按钮全圆琥珀 | 低 |
| `Fab` | 琥珀全圆 + 琥珀色阴影（暗色 `rgba(255,176,32,.45)`） | 低 |
| `SearchBar` | 高 44、圆角 14、`bg.sunken` | 低 |
| 底部 Tab | **新增**：现有 `_layout.tsx` 是单栈无 Tab，v2 要 3 个 Tab | **高：路由结构改动** |
| 吸底工具栏 | **新增**组件，5 项，圆角顶 22 | 中 |

## 6. 路由改造（最大的一块）

现在：`app/_layout.tsx` 是 Stack，无 Tab。
v2 要：

```
app/
  _layout.tsx          Stack（root）
  (tabs)/
    _layout.tsx        Tabs：首页 / 分类 / 设置
    index.tsx          首页（现 app/index.tsx）
    categories.tsx     分类（现 app/categories.tsx，含 export 折叠块）
    settings.tsx       设置（现 app/settings.tsx）
  item/[id].tsx        内容详情（二级，吸底工具栏）
  item/[id]/edit.tsx   编辑详情（二级）
  tags.tsx             标签（二级）
  save.tsx             粘贴保存（modal）
```

**要删的**：`app/archive.tsx`（归档进分类页）、`app/folders.tsx` + `app/folders/[id].tsx`（用户分类树进分类页）、`app/tags/[id].tsx`（标签筛选进标签页）、`app/settings/ai.tsx`（AI 无配置页）。

> 删除前会先归档到 `E:\deepseek-harness\_archive\<日期>-v2-ui-b-direction\`，并在这里列出清单等确认。

## 7. 执行顺序

1. 收设计师第 4 轮 → 复核 → 更新本文件的 token 表
2. 改 `global.css` + `useColors.ts` + `tailwind.config.js` + `tokens.ts`（纯 token 层，跑一次 export 确认没崩）
3. 改组件（ItemCard / ItemGridCard / SettingsRow / EmptyState / Fab / SearchBar）
4. 改路由结构（Tab）
5. 改 6 个页面
6. typecheck / lint / test / export / 真机

## 8. 风险

| 风险 | 影响 | 处理 |
|---|---|---|
| 等宽数字在 Android 落到 Droid Sans Mono | 分类计数、时长、日期列宽对不齐 | 真机核对；必要时不用 mono，改用 `tabular-nums` + 固定列宽 |
| 路由改成 Tab | 现有 `router.replace("/")` 等调用全部要核对 | 全量 grep `router.` |
| 浅色 canvas 压深 | 所有浅色页面的观感变化，截图要重看 | 改完立刻逐页截图 |
| 无阴影 | 弹层、Toast、FAB 在浅色下可能"浮"不起来 | 弹层靠 overlay + `line` 描边，FAB 靠琥珀色本身 |
