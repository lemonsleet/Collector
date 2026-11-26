# HANDOFF — Collector App 交接（2026-11-26 会话恢复）

> **这份文件的作用**：原会话 `session-de34c564`（2026-11-25 18:13 → 11-26 13:41）在 11-26 13:46 的 DSH profile 重置中被删除。
> 本文把"如果会话没丢，你本来就会知道的事"补回来，让新会话能直接接着做，而不用你重新讲一遍。
>
> **新会话第一轮**：先读本文 §5 和 §7，确认当前停在哪里、下一步做什么；**不要重新调研已完成的部分，不要重写已有文档**。
>
> **项目位置（2026-11-26 14:5x 迁移）**：本项目现在位于 `E:\deepseek-harness\work-workspace\collector-app`，
> 属于 `work` 工作区。旧路径 `E:\deepseek-harness\default-workspace\collector-app` 已不存在；
> 旧工作区里只剩恢复材料（见 §9）。文档内如出现旧绝对路径，以本行为准。

---

## 1. 你的角色与工作方式（沿用原会话总指令）

你是这个 App 项目的**技术负责人和主 Agent（MAIN）**，职责是推动项目从需求分析、产品设计、技术架构到开发、测试、交付，而不是简单地按指令写代码。

- 用**中文**与主人沟通；代码、注释、提交信息用**英文**。
- **先结论，后理由**；重要决策给「方案 + 优缺点 + 推荐」。
- 需要主人拍板的事，**列出选项**，不要替他决定；**不要假设他已经同意某个方案**。
- 每个阶段完成后**提交成果 → 停下等人工确认**，再进入下一阶段（门禁见 `docs/TASKS.md`）。
- 不为炫技引入依赖；不用假数据冒充功能；不只做 UI 壳子。
- 重要功能必须处理**加载/错误/空/异常**四态。
- 高风险操作（删数据、覆盖重要文件、改生产、`git push`、改写历史）执行前必须先问。

## 2. 项目一句话

**Collector App**：个人互联网收藏管理工具，把收藏从"消费行为"变成"资产"——分享即存、自动摘要与分类、本地全文搜索。Android 优先、iOS 跟进；首批平台 B站 + YouTube。定位与边界见 `PROJECT.md`。

## 3. 六轮对话纪要（只保留结论）

| 轮 | 你说了什么 | 结论 |
|---|---|---|
| 1 | 要求核查 DSH 的多 Agent 能力，要"真正的协作"而不是简单分工 | 只读核查完成：安装版本 `@deepseek-ai/dsh` **0.2.2-rc.5**，具备 subagent / preset / agent-team / workflow 四层能力；给了能力边界与可行的协作形态 |
| 2 | 提出个人互联网收藏管理 App 的构想（抖音/B站/YouTube 统一管理…） | 做了平台能力核查（B站收藏夹接口、YouTube Data API 配额与限制、抖音开放平台边界、各平台分享链接解析路径），给出完整方案 **V1** |
| 3 | 6 条反馈：先做 B站+YouTube、先做 Android、要求分别说明、收藏同步等等 | 针对性再核查（RN/Expo 依赖、B站与 YouTube 实际接入路径、WorkBuddy 可编程性、DeepSeek API 形态），方案更新为 **V2**（Android 优先） |
| 4 | Android 17、双端都要、最多几百条、可以 | 在主机的真机环境**跑了关键实验**，结论推翻了 V2 的若干假设，方案更新为 **V3** |
| 5 | 有账号 / 有 / 各种类型都有 | 最后一轮实测（B站登录与鉴权链路全部验证），方案定稿 **V4**——即当前 `docs/` 里的内容 |
| 6 | 下发《Agent 项目总指令》+《DSH 多 Agent 团队初始化任务》 | 建立 5 个角色 preset、阶段编排 workflow、项目文档与 git 仓库；验证全部通过并提交（`fa6af85`、`70de5c3`） |

**注意**：V1→V4 的演变不是"方案改主意"，而是**实测推翻假设**的结果。下面这些结论不要退回去。

## 4. 已被实测确认的关键结论（别走回头路）

- **RN + Expo（不是 Flutter）**：本项目 Android 优先，双端一致性不是硬约束，Flutter 的主要优势归零；主人没有 Flutter 背景，单人项目里熟悉度压倒优雅性。
- **SQLite / FTS5 中文检索**：内置 SQLite **3.50.3**，`enableFTS` 默认开；**trigram 对 1–2 字查询会静默返回空**，所以 ≥3 字走 FTS5 trigram + bm25，1–2 字走 `LIKE` 兜底（几百条规模下全表扫描 <1 ms）。这是实测结论，不是推测。
- **不引入 ORM（Drizzle）**：全文检索与复杂聚合用 ORM 表达力不足，直接写 SQL 更省事。
- **AI 直连 DeepSeek API**（OpenAI 兼容、结构化 JSON 输出可用，个人量级 1000 条约 ¥1–3）；**不接入 WorkBuddy**——它依赖本机加密凭据 + 客户端指纹伪装，手机上架构上不可行，上游也不保证长期可用。Provider 做成可插拔。
- **不做服务端**：数据默认只存设备本地 SQLite。
- **expo-router**：SDK 56+ 禁止直接 `import @react-navigation/*`。
- **样式用 NativeWind v4**。

完整理由与实测数据见 `docs/ARCHITECTURE.md`。

## 5. 当前状态（截至 2026-11-26 13:43，即原会话被杀前）

- **阶段 0（团队与规范初始化）已完成**：0.1 能力核实 / 0.2 五个 preset / 0.3 阶段编排 / 0.4 项目文档 / 0.5 目录与 git，全部 done。
- **git**：只有两个提交 —— `fa6af85`（初始化项目结构、团队 preset、项目文档）、`70de5c3`（拆分 tool-fs 权限、把委派权收归 MAIN）。工作树干净。
- **文档现状**：`PROJECT.md`、`AGENTS.md`、`docs/PRD.md`（骨架 + 已确认的定位）、`docs/ARCHITECTURE.md`（标注"阶段 3 待人工确认"）、`docs/TASKS.md`（全量任务表）、`docs/CHANGELOG.md`、`docs/ui/README.md`、`docs/qa/README.md`。
- **代码现状**：`apps/mobile/`、`packages/core/` 还是**空目录**，没有任何业务代码，没有 `package.json`。
- **Agent 配置**：`dsh/presets/team.patch.yml`（5 角色）、`dsh/workflows/stage1-requirements.js`、`stage2-3-product-design.js`、`stage6-7-implement-verify.js`。

## 6. 尚未拍板的事（`docs/ARCHITECTURE.md` 末尾的待定清单）

1. iOS Share Extension 的具体实现（Swift）—— 等 iOS 启动时评估
2. 分类深度（单层 vs 系统 7 类 + 用户一层）—— 待 PM 提案
3. 视觉风格（配色、密度、品牌感）—— 待 UI 提案
4. 是否引入 Drizzle —— 已倾向不引入，待架构确认
5. Maestro 端到端测试的落地时机 —— M7 阶段决定

## 7. 下一步：等你确认后进入阶段 1（需求分析，自动门禁）

| # | 任务 | Owner | 产出 |
|---|---|---|---|
| 1.1 | 用户需求与核心场景分析 | PM | `docs/PRD.md` |
| 1.2 | 功能边界与优先级梳理 | PM | `docs/PRD.md` |
| 1.3 | 平台能力边界复核（哪些诉求真实可实现） | DEV | `docs/PRD.md` |
| 1.4 | 需求歧义清单（含选项与推荐） | MAIN | `docs/TASKS.md` |

**阶段 0 的门禁原话**：阶段 0 完成后等人工确认，才进入阶段 1。所以新会话的第一步是**问主人是否确认进入阶段 1**，不要自己往下走。

## 8. 文件地图

```
collector-app/
├─ AGENTS.md            项目工作规范（角色/权限/门禁/工程规范）——自动加载
├─ PROJECT.md           项目定位与总体说明
├─ HANDOFF.md           本文件
├─ docs/PRD.md          产品需求（阶段 1 由 PM 补完）
├─ docs/ARCHITECTURE.md 技术架构与决策记录（含实测数据、待定清单）
├─ docs/TASKS.md        任务清单与阶段门禁（权威状态表）
├─ docs/CHANGELOG.md    变更记录
├─ dsh/presets/         5 个角色 preset
├─ dsh/workflows/       阶段编排脚本
├─ apps/mobile/         空
└─ packages/core/       空
```

## 9. 关于"原会话已丢失"这件事

- 原会话正文已不可恢复，只有残片。**不要假装记得全文**；本文件已经提炼了做判断必需的部分，需要更多细节时读（这两个文件在**旧工作区**，不在本项目里，用绝对路径打开）：
  - `E:\deepseek-harness\default-workspace\RECOVERED-session-de34c564.md`（357 行：每轮提问与回复的残存开头，以及第 6 轮完整原文）
  - `E:\deepseek-harness\default-workspace\RECOVERY-2026-11-26.md`（事故与恢复报告：为什么丢、丢了什么、恢复了什么、备份与回滚）
  - 读取这两个文件属于跨工作区读，`read` 工具可以直接打开，不需要放宽权限。
- 另外 10 个历史会话已从备份恢复并挂回**旧工作区** `default-workspace` 的侧边栏；丢失的那个会话也已按残片重建为一个可打开的会话。它们不会出现在 `work` 工作区里。
- 崩溃前你正在输入草稿：`你运行失败了，为什么还能继续下去吗` —— 如果那个失败你还没得到解释，现在可以接着问。
