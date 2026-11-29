# CHANGELOG

本文件记录 Collector App 的重要变更。格式参考 Keep a Changelog。

## [Unreleased]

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
