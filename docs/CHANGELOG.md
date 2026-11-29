# CHANGELOG

本文件记录 Collector App 的重要变更。格式参考 Keep a Changelog。

## [Unreleased]

### 列表页动作对齐与导航修正（2026-11-29 第六轮）

#### Changed
- **首页取消长按多选**：卡片长按不再进入多选模式。多选只从头部「选择」按钮进入。长按也是用户停下来读卡片时会做的动作，不该立刻重绘整个列表。
- **分类详情页新增「更多」**：右上角「⋯」打开的就是分类列表里那一行「⋯」的同一张动作表——重命名、换图标、移动、删除。`MoveDialog` 因此提取为共享组件 `MoveFolderDialog`。
- **标签详情页对齐分类详情页**：同样有「⋯」（重命名、删除——标签没有父子结构也没有图标列）和常驻的「从全部内容添加」按钮。新增 `addTagToItems()`，写 `item_tags`，与分类写 `folder_items` 对应；追加式写入，不会顶掉条目已有的其它标签。
- **归档/删除后回到首页**：内容详情页归档、编辑页删除后直接 `dismissTo("/")`，不再留在一条已经不在任何列表里的记录上。取消归档不跳转。
- **移除归档下方的说明文字**：「你主动收藏的内容，归档了也还在这里」及其文案键一并删除。

#### Fixed
- **标签列表有数、点进去是空的**（BUG-029）：`listTags()` 的计数不排除归档，而标签详情页默认排除归档，两个口径不一致。标签页改用 `anyArchiveState: true`，与分类页一致。

#### Docs
- `docs/BUGS.md`：新增 BUG-029，真机验证后置为已修复（30 条全部已修复）。
- `docs/REQUIREMENTS-V2-2026-11-28.md`：新增 §8.11 / §8.12 / §8.13。
### 首页新增按钮常驻与键盘避让（2026-11-29 第五轮）

#### Fixed
- **首页新增按钮会被键盘遮住、会跳位、会消失**（BUG-028）：三个独立状态问题叠在一起。其一，Android 端到端之后窗口不再为输入法缩高，`bottom` 钉在窗口底部的东西会停在原地被键盘盖住——搜索框聚焦后 FAB 完全落在键盘下面。其二，`toastVisible ? 76 : 16` 让它在每次 toast 时上跳 60pt，而两者本来就不重叠，这次位移没有要躲开的东西。其三，`items.length > 0` 让它在收藏为空时整个卸载，而空收藏恰恰是「加一条」唯一有用的时候。

#### Added
- `apps/mobile/src/ui/useKeyboardHeight.ts`：监听 `keyboardDidShow` / `keyboardDidHide`（iOS 用 willShow/WillHide，动画开始前就能拿到高度），返回键盘高度。首页与标签页的浮动按钮在键盘打开时抬到键盘上方。

#### Changed
- 首页空态的「粘贴链接」内联按钮移除：浮动按钮现在常驻，同一个动作不该出现两个按钮。分享帮助那折叠行保留。
- 多选模式仍隐藏浮动按钮：选择栏那时占用底边。

#### Docs
- `docs/BUGS.md`：新增 BUG-028，真机验证后置为已修复；待修复清零（29 条，已修复 29）。
### 「收藏」改为星标集合（2026-11-29 第四轮）

#### Changed
- **「收藏」只指星标，与归档彻底解耦**（BUG-013 / BUG-014）：分类页的「收藏」原来统计「全部未归档的内容」，与首页是同一个集合换了个名字，却和卡片上同样叫「收藏」的星标撞词。现在它是**星标集合**：只列用户主动收藏的条目，归档与否都列。主人拍板的口径是「收藏的内容也可以归档，归档不会影响收藏状态」。
- **数据层**：`ItemFilter` 新增 `favorited` 轴，独立于 `archived`；「收藏」页用 `{ favorited: true, anyArchiveState: true }`。`countByArchiveState` 改名 `countSystemCategories`，`saved` 从「未归档」改为「已星标」。两个计数现在是正交的，相加可能大于首页条数。
- **文案**：分类页「收藏」英文改为 `Starred`（原 `Saved` 与「保存」撞词），并在两行下方加一句说明；首页顶部「已收藏 N 条」改为「共 N 条」（它数的是全部内容）；归档空态按钮「回到收藏」改为「回到首页」。

#### Tests
- `archiveState.test.ts`：重写计数断言；新增三条——归档后仍留在收藏、取消归档后仍留在收藏、未星标的不进收藏。

#### Docs
- `docs/BUGS.md`：BUG-013 / BUG-014 移入已修复，待修复清零（29 条，已修复 28）。
- `docs/REQUIREMENTS-V2-2026-11-28.md`：新增 §8.10。
### AI 自动打标签、封面回退与新增按钮（2026-11-29 第三轮）

#### Fixed
- **没有 `og:image` 的网页永远没有封面**（BUG-026）：上一轮修的是「有图但被 403 拒绝」，这一轮是「页面根本没写封面」。`localsend.org` 只有 `og:locale`，`ruanyifeng.com` 分享的那条 URL 在源站直接 403。`parseHtmlMeta` 在 `og:image` 缺失时回退到正文第一张像样子的图：按 `data-src` / `data-original` / `data-lazy-src` / `src` 取值兼容懒加载，跳过 `data:` URI，跳过文件名像 chrome 的图（logo / icon / avatar / sprite / pixel …）。声明了 `og:image` 就永远用它。
- **无封面卡片的大块灰色**（BUG-027）：封面区原来写死 201pt，没有图时它就是卡片上最大的一块纯灰。新增 `layout.cardCoverHeightEmpty = 72`，无封面时收成一条只放来源域名的窄条；有封面时不变。列表页与两栏视图同步。

#### Added
- **AI 整理自动打标签**：模型的标签此前被解析、校验，然后丢掉——只有词表外的词作为待确认队列保留，所以标签页永远空着。新增 `applyAiTags()`：词表内的标签写为 `confirmed = 1` 立即生效，词表外的仍是 `confirmed = 0` 提案，模型自创的词不会未经复核进入词汇表。重新整理只替换 `source = ai` 的行，手动标签不受影响；同名冲突不会把已确认行降级。

#### Changed
- **分类详情页的「从全部内容添加」改为悬浮按钮**：原来是头部图标，与分类页、标签页的右下角悬浮按钮不一致。

#### Docs
- `docs/BUGS.md`：新增 BUG-026 / BUG-027，真机验证后置为已修复。
- `docs/REQUIREMENTS-V2-2026-11-28.md`：新增 §8.8（AI 自动打标签）、§8.9（新增按钮统一为悬浮按钮）。
### 分类归档轴、封面加载与撤销修复（2026-11-29 第二轮）

#### Fixed
- **网页分享过来没有封面**（BUG-023）：不是解析问题——`og:image` 解析、相对地址补全都正常，GitHub 链接一直能显示。问题在**部分 CDN**：Wikimedia 对 RN 图片加载器（Fresco/OkHttp）的默认 User-Agent 返回 403（实测：空 UA 403、`okhttp/4.12.0` 403、`ReactNative` 200、`CollectorApp/1.0 (Android)` 200）。本想给 `<Image source={{ uri, headers }}>` 加请求头，但 Fabric 的 `ImageProps.cpp` 根本没有 `headers` 字段，值在到达 Fresco 前就被丢弃。改为新增 `src/data/coverCache.ts` + `src/ui/components/RemoteImage.tsx`：远程封面先用 `FileSystem.downloadAsync`（原生支持请求头、直接写盘）下到缓存目录，再以 `file://` 渲染；同一 URL 并发合并；失败时渲染调用方给的 fallback 文案，不再留一个说不清的空框。
- **归档 toast 的「撤销」点了没反应**（BUG-024）：两个缺陷叠加。其一，上一轮为「点击 toast 关闭」加的外层 `Pressable` 把动作按钮**包在里面**，点击被外层「关闭」吃掉，动作回调没跑；改为关闭区与动作按钮两个兄弟 `Pressable`。其二，详情页的归档按钮从 `item.archivedAt` 渲染，撤销回调只写库不重读，界面停在旧状态；新增 `reloadItem()`，写入后与撤销回调里各调一次。
- **粘贴链接弹框的「读取剪贴板」被按钮压住**（BUG-025）：动作行是抽层的 `footerComponent`，画在滚动内容之上，而 `BottomSheetScrollView` 默认不为 footer 预留高度，最后一行滑到两个按钮下面且点不到。加 `enableFooterMarginAdjustment`。

#### Changed
- **分类详情显示全部条目**：新增 `ItemFilter.anyArchiveState`，为 true 时整条归档轴不参与 WHERE。分类详情页设它——归档过的条目不再从它自己的分类里消失。首页与归档页不变（在那两处归档轴就是视图本身）。
- **分类详情右上角的「收藏 ⇄ 归档」切换按钮移除**：页面已无归档轴可切。标签详情页保留。
- **归档可撤销**：首页快捷菜单的归档由静默改为「写入 → 刷新 → toast + 撤销」，与详情页同一契约。
- **语言改为独立页面**：新增路由 `app/language.tsx`；设置页只留一行「语言 → 当前语言」，点进去选择。选择立即生效，不重载。

#### Added
- `apps/mobile/src/data/coverCache.ts`、`apps/mobile/src/ui/components/RemoteImage.tsx`、`apps/mobile/app/language.tsx`。
- `folderRepo.test.ts` 新增两条：分类页在归档与非归档混排时都返回全部条目；显式请求归档视图时仍只返回归档条目。

#### Docs
- `docs/BUGS.md`：新增 BUG-023 / BUG-024 / BUG-025，均真机验证后置为已修复。
- `docs/REQUIREMENTS-V2-2026-11-28.md`：新增 §8.5（分类显示全部条目）、§8.6（归档可撤销）、§8.7（语言独立页面）。
### 键盘统一方案与浏览页动作（2026-11-29）

#### Fixed
- **编辑页输入法挡住输入框**（BUG-020）：根因不是「某个输入框没处理」，而是 Android 端到端（targetSdk 35 强制）之后窗口不再为 IME 缩高，RN 因此**永远不会**把聚焦的输入框滚进可视区，`KeyboardAvoidingView` 也失效（它监听的是根本不变化的布局帧）。新增 `KeyboardAwareScrollView`（`src/ui/components/`），做两件事：IME 打开时按键盘高度加内容底 padding；聚焦时用 `measureInWindow` 量出输入框与键盘顶的真实重叠量并精确滚动。配套 `src/ui/keyboardFocus.ts` 焦点总线 + `TextField` 自动上报，新表单不需要额外接线。
- **开启自动整理后分享内容不整理**（BUG-021）：`writeSendToProvider(true)` 能存，但 `summarizeItem()` 在 `readApiKey() === null` 时直接返回 `skipped/not_configured`，而**没有任何代码路径写入过 Key**（AI 配置页已按决定 4 删除）。新增 `src/platform/aiKeyProvision.ts`：首启时若设备无 Key 且构建带 `EXPO_PUBLIC_DEEPSEEK_API_KEY`，写入安全存储一次，之后永不覆盖；无 Key 的构建在设置页明确说明「这个安装包里没有 AI Key」并禁用开关，而不是让用户对着一个假开关。
- 收藏页/归档页右上角的「收藏 ⇄ 归档」切换按钮移除（对这两个入口没有意义）。

#### Added
- 分类页（`browse?kind=folder`）右上角常驻「从全部内容添加」：新组件 `ItemMultiPicker`，从全部未归档内容里多选，一次事务写入该分类；已在分类里的行显示为已勾选且不可再点。
- 标签页的「新建标签」从头部按钮改为与分类页一致的悬浮按钮（`Fab`），两个列表页同一动作只有一种位置。

#### Changed
- `docs/BUGS.md`：新增 BUG-020 / BUG-021，均为真机验证后置为已修复。

### 分享刷新与缺陷台账（2026-11-29）

#### Fixed
- 分享进来的内容不再「要等一会儿」才出现在首页：`ShareIntentBridge` 在写入成功后显式 `await` 一次静默重载，首页另在 focus 与 `AppState` 变 `active` 时重读。三条触发路径覆盖了前台、冷启动、后台三种到达顺序。
- 分享帮助弹窗的正文上限改为随系统字号与窗口高度计算，字号放大到 2 倍时不再溢出。

#### Added
- `docs/BUGS.md`：缺陷台账。状态只有待修复 / 修复中 / 已修复三个，每条写清现象、原因、修法与验证方式。目前 15 条，已修复 13 条，待修复 2 条（都等主人拍板）。

### 阶段 6 D 切片：导出备份（2026-11-27）

#### Added
- `packages/core/export`：`buildExportPayload` 与分页 `serializeExport`（契约对齐 §3.5）。
- `apps/mobile/src/data/export.ts`：分页读 SQLite → 写 `.tmp` → 校验 → 改名 → 交付；取消/失败清理。
- 设置页导出入口接真实现：进度、取消、失败重试、5 秒内联路径。

#### Notes
- Android 落盘改用系统目录选择器（SAF），iOS 用分享面板；原因见 PRD §7.6。
- 导出内容不含密钥、登录态与图片二进制（已拍板：M1 只备份文字）。

### 阶段 3 门禁通过（2026-11-26）

- 主人确认架构定稿。
- 补充决定：`sources` / `sync_state` 两张 M3 表在 M3 迁移时才建，M1/M2 不建空表。

### 阶段 3：技术架构定稿（2026-11-26）

#### Added
- `docs/ARCHITECTURE.md` §3 数据模型定稿：完整 SQLite DDL（items / categories / folders / tags / item_tags / enrich_jobs / sources / sync_state）、软删字段、FTS5 索引与查询路由、迁移策略、导出格式 v1。
- §9 接口规范：Parser（含错误分类与 canonicalize 职责）、Repository（判重与事务边界）、AiProvider（JSON 校验与受控词表归一）、整理队列状态机。
- §10 模块划分与依赖方向：`packages/core` 六大子模块、`apps/mobile` 四层、五条依赖铁律与检查方式。
- §11 技术选型终稿：SDK 57.0.34 / RN 0.86.3 / expo-sqlite / share-intent 8.0.1+补丁 / DeepSeek 等，均带实测依据。

#### Changed
- 技术里程碑改名 T0–T5，与交付批次 M0–M3 区分。
- 解析器新增 4 条真机得出的硬规则（短链展开、标题从 text 剥离、IDN 解码、图片立即复制）。

### 决定：V1 不做弹幕（2026-11-26）

#### Removed
- F4「B站弹幕聚合」移出 V1 范围（PRD §5.3 N21、§5.4、§14.6-2）。
- PRD 的弹幕验收（AC-2 表述）、S1 主流程的拉弹幕步骤、优先级矩阵 F4 行、M0 里程碑中的 V11 均已删除。
- `docs/ARCHITECTURE.md`：数据结构去掉 `danmaku_text` 字段与 `summary_source='danmaku'`，§4.3 改为「V1 不实现」并保留设计记录。

#### Why
- 只有 B站 有弹幕；接口 20 次请求即 412；返回非全量（6641 → 3600）；A/B 实测与「仅标题+简介」互有胜负。
- 为单平台维护聚合 + 限速 + 缓存 + 降级四条路径，收益不足以支撑。
- 证据保留在 `docs/M0-VERIFICATION.md` §8.2 与 `tools/m0/`，将来若 B站 摘要质量不够可据此重启评估。

### 阶段 1 修订：主人反馈落地（2026-11-26）

#### Changed
- **交付节奏压缩为 M0 技术验证 → M1 可用 MVP → M2 完善管理 → M3 历史迁移**（PRD §11.4），P0/P1 降为"价值优先级"，不再等同于交付批次。
- **F4 弹幕降为 P1**：弹幕 ≠ 视频内容（教程可能有补充、娱乐多为玩梗、音乐只有情绪、部分无弹幕）。先做 10–20 条视频的三方案盲评（M0 验证项 V11），通过才进 M2。**明确不因"能获取"而成为必要依赖**。
- **YouTube 元数据口径落到功能表与验收标准**：默认 oEmbed、缺字段允许为空、用户可自配 Key 增强、不强制先授权（F3 分平台口径 + AC-32）。
- **图片口径落到功能表与验收标准**：V1 只存图 + 缩略图 + 备注，不做视觉摘要（AC-15 改写）。
- **§3.2 改为普通用户视角的典型用法**，明确标注不作为设计依据；不再用作息推断驱动优先级。
- F18 删除拆为 M1 基础删除 / M2 回收站；F19 JSON 导入进 M2；新增 AC-33（删除与撤销）。
- `docs/ARCHITECTURE.md` §7 里程碑口径说明、§8 未决事项 6/7 标记已定。

#### Decided（主人，2026-11-26）
- D5 弹幕、D7 画像、D8 分期、D9 F18/F19、D12 导入器、D15 YouTube 元数据、D17 图片 —— 共 7 项，详见 PRD §14.6。
- 仍未定：D1–D4、D6、D10、D11 与 D13（WBI 红线）、D14（YouTube 授权模式，M3 前定）、D16、D18。

### 阶段 1：需求分析（2026-11-26）

#### Added
- `docs/PRD.md` §3 目标用户：主画像（单一设计对象）、一天怎么用、四个卡点的根因、反向边界、影子画像。
- `docs/PRD.md` §4 核心场景：S1–S4 按「触发 / 前置 / 主流程 / 失败与降级 / 异常分支 / 成功判据」六段重写。
- `docs/PRD.md` §5.3–5.5：20 条"明确不做"边界（N1–N20）、F1–F17 逐条用户故事与优先级理由、两个需求缺口（F18 删除/回收站、F19 导入恢复）。
- `docs/PRD.md` §10：新增 Q6–Q11。
- `docs/PRD.md` §11 优先级矩阵：P0/P1 分组、关键路径、P1 解锁条件、6 个可交付切片。
- `docs/PRD.md` §12：AC-11 – AC-31。
- `docs/PRD.md` §13 需求风险：平台接口风险 R1–R8、产品假设 A1–A6。
- `docs/PRD.md` §14 功能可行性复核（任务 1.3）：20 行逐条判定、证据缺口、8 项降级建议、4 项待拍板技术风险、10 项 M0 真机验证。
- `docs/TASKS.md` §1.4 需求歧义清单：D1–D18，全部带选项与推荐，**均未代决策**。

#### Changed
- `docs/ARCHITECTURE.md` 增加**证据等级约定**（实测 / 官方文档 / 推断 / 空白），并在"未决事项"补 4 条架构空洞（YouTube 未授权路径、图片 Provider、B站 WBI 红线、分享接收实现路径）。
- `docs/TASKS.md` 阶段 1 标记 done。

#### Flagged（待主人拍板，未决定）
- **AC-1「3 秒入库」不可达成**：AI 不可能 3 秒出摘要，建议改写为"3 s 内出现卡片 + 摘要异步补"。
- **AC-10 无法验收**：要求"导出的 JSON 可重新导入"，但 F15 只定义了导出，缺导入器（→ F19）。
- **S4「清掉不要的」没有对应功能**：F1–F17 无删除能力（→ F18）。
- **B站 WBI 签名**与 AGENTS.md §7.3「不实现签名逆向」可能冲突，需先实测再定。
- **图片摘要**依赖多模态能力，DeepSeek 是否支持图像输入无任何证据。


### 阶段 0：团队与规范初始化

#### Added
- `AGENTS.md` —— 项目级 Agent 工作规范，角色权限、阶段门禁、工程规范、安全边界。
- `PROJECT.md` —— 项目定位、核心价值、平台矩阵、技术栈与架构分层说明。
- `docs/ARCHITECTURE.md` —— 技术架构与设计决策（含已验证的平台能力边界）。
- `docs/TASKS.md` —— 任务清单与阶段状态。
- `docs/PRD.md` —— 产品需求文档骨架（阶段 2 填写）。
- `dsh/presets/team.patch.yml` —— MAIN / PM / UI / DEV / QA 五个 Agent preset 定义。
- `dsh/workflows/` —— 阶段编排脚本：需求分析、并行调研、实现与独立验证。
- 项目目录结构：`apps/mobile`、`packages/core`、`docs/`、`dsh/`。

#### Verified（技术选型的事实依据）
- expo-sqlite SDK 57 内置 SQLite **3.50.3**，默认启用 FTS5，支持 `trigram` 分词器。
- expo-sqlite Android 构建启用 `ANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON`（16 KB 页大小，Android 17 必需）。
- FTS5 trigram 中文检索实测：3 字及以上命中；1–2 字需 LIKE 兜底（几百条规模 <1 ms）。
- Bilibili 公开接口 `x/web-interface/view` 匿名可用，返回标题/UP主/时长/封面。
- Bilibili 弹幕可匿名获取（实测单视频 1200 条 / 126 KB XML），字幕需登录。
- Bilibili 二维码登录接口 `qrcode/generate` + `qrcode/poll` 纯 HTTP 可用。
- Bilibili `fav/folder/created/list-all` 未登录时返回 `data: null`（HTTP 200 / code 0），需先探登录态。
- YouTube Data API v3 可用于元数据与收藏夹同步；`WL`（稍后观看）播放列表返回空列表。
- YouTube 字幕受 PoToken 墙限制，`yt-dlp` 在本机实测全部 client 失败，字幕不作为 V1 依赖。
- DeepSeek API 可达，OpenAI 兼容协议，结构化 JSON 输出可用。

#### Known limitations
- YouTube 字幕不纳入 V1 范围（平台策略限制，非实现取舍）。
- iOS Share Extension 需编写 Swift，Android 先行。
