# TASKS

> 任务清单与状态。Owner 明确到角色；文件所有权明确到路径。
> 状态：`todo` / `doing` / `review`（待 MAIN 审核）/ `done` / `blocked`

## 阶段门禁总览

| 阶段 | 内容 | 状态 | 门禁 |
|---|---|---|---|
| 0 | 团队与规范初始化 | ✅ done | — |
| 1 | 需求分析 | ✅ done | 自动（已交付，待主人过目） |
| 2 | 产品方案确认 | 🔶 待人工确认 | **人工确认** |
| 3 | 技术架构设计 | ⏳ todo | **人工确认** |
| 4 | UI 设计 | ⏳ todo | 自动 |
| 5 | 开发准备 | ⏳ todo | 自动 |
| 6 | 模块开发 | ⏳ todo | **V1 范围人工确认** |
| 7 | 测试与修复 | ⏳ todo | 自动 |
| 8 | 最终交付 | ⏳ todo | **人工确认** |

---

## 交付里程碑（M0–M3，2026-11-26 拍板）

> 与下面「阶段 0–8」是两个维度：阶段是**流程**（谁在什么时候做什么），里程碑是**交付批次**（什么时候算能用）。权威定义见 `docs/PRD.md` §11.4。

| 里程碑 | 内容 | 状态 |
|---|---|---|
| **M0** 技术验证 | 六项验证，不过不改方案就写业务代码 | 🔄 进行中（④ 桌面基线完成） |
| **M1** 可用 MVP | 分享 / 粘贴 → 元数据 → **AI 摘要** → Feed → 详情 → 全文搜索 → 基础删除与导出 | ⏳ 待 M0 |
| **M2** 完善管理 | AI 分类标签、自定义收藏夹、批量编辑、JSON 导入、回收站、筛选 | ⏳ |
| **M3** 历史迁移 | B站 / YouTube 同步、增量与失败恢复、更多平台 | ⏳ |

### M0 检查项

| # | 验证项 | 需要 | 状态 | 结论 |
|---|---|---|---|---|
| ① | Android 分享接收可靠性 | 真机 | ⏳ 待真机（步骤见 `docs/M0-DEVICE-SETUP.md`） | 缺 JDK 17；需联网装依赖 |
| ② | B站 / YouTube 取元数据 | 联网授权 | ⏳ 待授权 | — |
| ③ | AI 摘要质量 | 联网 + 费用 | ⏳ 待授权 | — |
| ④ | SQLite 搜索能否满足需求 | 本地 | ✅ 桌面基线 | trigram 1–2 字失效已复核；LIKE 最坏 31 ms/20 MB（桌面），手机需复测；1000 条库 72 MB |
| ⑤ | DeepSeek 连续调用稳定性 | 联网 + 费用 | ⏳ 待授权 | — |
| ⑥ | ~~弹幕三方案对比（V11）~~ | 联网 | ⛔ **取消**（主人决定不做弹幕） | 24 条样张留作证据，见 `docs/M0-VERIFICATION.md` §8.2 |

详见 `docs/M0-VERIFICATION.md`，脚本在 `tools/m0/`。

## 阶段 0：团队与规范初始化 ✅

| # | 任务 | Owner | 文件所有权 | 状态 |
|---|---|---|---|---|
| 0.1 | 核实 DSH 实际能力（subagent / preset / team / workflow / AGENTS.md 加载） | MAIN | — | ✅ |
| 0.2 | 定义 5 个 Agent preset | MAIN | `dsh/presets/` | ✅ |
| 0.3 | 编写阶段编排脚本 | MAIN | `dsh/workflows/` | ✅ |
| 0.4 | 编写项目文档 | MAIN | `AGENTS.md` `PROJECT.md` `docs/` | ✅ |
| 0.5 | 创建目录结构与 Git 仓库 | MAIN | 仓库根 | ✅ |

---

## 阶段 1：需求分析 ✅

| # | 任务 | Owner | 文件所有权 | 状态 |
|---|---|---|---|---|
| 1.1 | 用户需求与核心场景分析 | PM | `docs/PRD.md` | ✅ done（§3、§4） |
| 1.2 | 功能边界与优先级梳理 | PM | `docs/PRD.md` | ✅ done（§5.3–5.5、§11） |
| 1.3 | 平台能力边界复核（哪些诉求真实可实现） | DEV | `docs/PRD.md` | ✅ done（§14） |
| 1.4 | 需求歧义清单（含选项与推荐） | MAIN | `docs/TASKS.md` | ✅ done（见下） |

**产出**：`docs/PRD.md` 需求章节（AC-11 – AC-31 已补，Q6–Q11 已登记）

**阶段 1 门禁**：自动。已交付，等主人过目后进入阶段 2。

### 1.4 需求歧义清单

> **2026-11-26 已拍板 7 项**（D5、D7、D8、D9、D12、D15、D17），处置记入 `docs/PRD.md` §14.6。
> 仍未定的 D1–D4、D6、D10、D11、D13、D14、D16、D18 见下表，**均未代决定**。

| # | 问题 | 选项 | 推荐 | 影响 | 出处 |
|---|---|---|---|---|---|
| D1 | 分类深度 | (a) 单层 (b) 系统 7 类 + 用户一层 | (b) | F6 / F13 / AC-19 | PRD Q1 |
| D2 | 用户能否自建 L1 分类 | (a) L1 固定 7 类，仅 L2 自建 (b) L1 也可自建 | (a) | 分类体系 | PRD Q11 |
| D3 | 视觉风格 | (a) 极简 (b) 卡片流信息密集 (c) 类 Pinterest | 待 UI 提案 | 阶段 4 | PRD Q2 |
| D4 | 同步导入后是否自动进"稍后读" | (a) 不自动 (b) 自动 | (a) | F17 / F16 | PRD Q3 |
| ~~D5~~ | ~~弹幕摘要开启范围~~ | **已定（2026-11-26）**：**不做弹幕**。F4 移出 V1，PRD/ARCH 已删相关范围与数据字段 | ✅ | PRD §5.3 N21 |
| D6 | AI 处理时机 | (a) 入库即处理 (b) 空闲批量 (c) 两者结合 | (c) | 阶段 6 队列 | PRD Q5 |
| ~~D7~~ | ~~§3.2 作息是否属实~~ | **已定（2026-11-26）**：改为普通用户视角的典型用法，标注不作设计依据 | ✅ | PRD §14.6-5 |
| ~~D8~~ | ~~P0/P1 是排序还是分期~~ | **已定（2026-11-26）**：压缩为 M0 验证 / M1 MVP / M2 完善管理 / M3 历史迁移；P0/P1 只表示价值优先度 | ✅ | PRD §11.4 |
| ~~D9~~ | ~~是否补 F18 / F19~~ | **已定（2026-11-26）**：都补。F18 基础删除 → M1、回收站 → M2；F19 JSON 导入 → M2 | ✅ | PRD §5.5 |
| D10 | S1"≤5 秒出摘要"是否分层 | (a) 分层（入库 ≤1.5 s 必须 / 摘要 P50 5 s、P90 10 s 目标）(b) 单值 5 s 做门禁 | (a) | AC-1 可测性 | PRD Q9 |
| D11 | "摘要必须有用"如何验收 | (a) 盲测 20 条 ≥80% (b) 不设口径 | (a) | **全项目成败判据** | PRD Q10 / §13.2 A1 |
| ~~D12~~ | ~~是否补导入器~~ | **已定（2026-11-26）**：补（F19，随 M2） | ✅ | §14.3 |
| D13 | **B站 WBI 签名是否触碰"不实现签名逆向"红线** | (a) 只用已实测接口，需要签名就砍掉 F17 (b) 实现 WBI 并改 AGENTS.md §7.3 (c) 改离线导入 | 先做 V3 实测再定；若必须签名倾向 (b)，但需主人批准改规范 | **F17 生死** | §14.4-1 |
| D14 | YouTube 授权模式 | (a) Testing（token 7 天过期）(b) Production + 审核 (c) 不做 OAuth | (a) | F16 与"自动增量"承诺 | §14.4-2 |
| ~~D15~~ | ~~未授权分享 YouTube 怎么取元数据~~ | **已定（2026-11-26）**：默认 oEmbed、缺字段留空、用户可自配 Key 增强、不强制授权 | ✅ | PRD §14.6-3 |
| D16 | 分享接收的工程路径 | (a) expo-share-intent (b) 自写 ACTION_SEND 桥 (c) 剪贴板兜底 | 先验 (a)，失败转 (b)，(c) 常备 | M0 关键路径 | §14.4-4 |
| ~~D17~~ | ~~图片视觉描述是否进 V1~~ | **已定（2026-11-26）**：V1 只存图 + 缩略图 + 备注，不做视觉摘要；AC-15 已改写 | ✅ | PRD §14.6-4 |
| D18 | 是否接受 DEV 提出的 8 项降级 / 改写（AC-1 口径、AC-10 补导入、F4 可信度、F9 2 字范围等） | (a) 全接受 (b) 逐条议 (c) 不接受 | (a) | 阶段 2 的产品承诺 | §14.3 |

**MAIN 附注**：D13 / D14 / D15 / D17 属技术红线或架构缺口，必须在阶段 3（架构人工门禁）前定；D8 / D9 决定阶段 6 的范围边界。其余为产品细节，可在阶段 2 一并确认。

## 阶段 2：产品方案确认 【人工门禁】

| # | 任务 | Owner | 文件所有权 | 状态 |
|---|---|---|---|---|
| 2.1 | 完整 PRD（含用户故事、验收标准） | PM | `docs/PRD.md` | ✅ done（§3–§5、§10–§14） |
| 2.2 | 页面结构与操作流程 | PM | `docs/PRD.md` | ✅ done（§6、§7、§7.7 规范、§7.8 M1 验收清单） |
| 2.3 | V1 范围最终划定 | MAIN | `docs/TASKS.md` | ✅ done（见下） |

**产出**：完整 `docs/PRD.md`

### 2.3 V1 范围最终划定（MAIN 拟定，**待门禁确认**）

> 口径：M1 是「能自己天天用」的最小闭环，M2 让它长期可维护，M3 只是把存量搬进来。

| 批次 | 范围内 | 明确不含 | 完成判据 |
|---|---|---|---|
| **M1** | F1 分享接收、F2 手动粘贴、F3 解析器（B站完整 / YouTube 仅 oEmbed / 网页 / 图片仅存图）、F5 AI 摘要、F7 Feed、F8 详情、F9 全文搜索、F14a 填 Key、F15 基础导出、F18 基础删除 | AI 分类标签（F6）、自定义收藏夹（F11）、批量编辑（F10 批量）、账号同步（F16/F17）、JSON 导入（F19）、筛选（F13） | 存 100 条、搜得到 2 字词、删得掉、导得出 |
| **M2** | F6、F10（含批量）、F11、F12、F13、F14b、F15 完整、F18 回收站、F19 | 账号同步、更多平台 | 500 条存量能整理与纠错，数据能来回搬 |
| **M3** | F16、F17、增量与失败恢复 | 写回平台、多设备 | 一次导入 200+ 条 |
| **永不做** | N1 写回平台、N2 签名逆向、N3 服务端、N8 自由标签、N11 社交分享、N21 弹幕 | — | — |

**M1 的三条硬承诺（写进验收）**
1. 没有 AI Key 也能用：保存、浏览、搜索、删除、导出全部可用（AC-27）。
2. 平台挂了也不丢收藏：元数据失败仍入库，标「仅标题」可重试（AC-16）。
3. 数据能带走：M1 就能导出合法 JSON，且这是唯一灾备（AC-28）。

**进入 M1 前必须先定的 3 件事**（阶段 2 门禁时一并确认）
| # | 决策 | 为什么卡在这里 |
|---|---|---|
| D1 / D2 | 分类深度、能否自建 L1 | 决定数据模型与 M2 的迁移成本 |
| D10 / D11 | 摘要延迟分层口径、盲测通过线 | 决定 M1 是否「做完」的判定标准 |
| D13 / D14 | B站 WBI 红线、YouTube 授权模式 | 不影响 M1，但决定 M3 做不做同步 |

### 阶段 2 门禁（交付后停下）

| 交付物 | 位置 |
|---|---|
| 完整 PRD（需求 + 页面 + 流程 + 交互规范 + M1 验收清单） | `docs/PRD.md` |
| V1 范围最终划定 | `docs/TASKS.md` §2.3 |
| 待主人拍板项汇总 | 本节 D1–D18 未定项 |

**门禁动作**：MAIN 汇总「做了什么 / 待你定的选项 / 推荐」→ 停下等人工确认，不自行进入阶段 3。

---

## 阶段 3：技术架构设计 【人工门禁】

| # | 任务 | Owner | 文件所有权 | 状态 |
|---|---|---|---|---|
| 3.1 | 数据模型定稿 | MAIN | `docs/ARCHITECTURE.md` | todo |
| 3.2 | 接口规范（解析器 / 仓储 / AI Provider） | MAIN | `docs/ARCHITECTURE.md` | todo |
| 3.3 | 模块划分与依赖方向 | MAIN | `docs/ARCHITECTURE.md` | todo |
| 3.4 | 技术选型终稿 | MAIN | `docs/ARCHITECTURE.md` | todo |

**产出**：`docs/ARCHITECTURE.md` 定稿
**门禁**：提交后**停下**，等人工确认。

---

## 阶段 4：UI 设计

| # | 任务 | Owner | 文件所有权 | 状态 |
|---|---|---|---|---|
| 4.1 | 设计令牌（色彩/字号/间距/圆角/阴影/动效） | UI | `docs/ui/design-tokens.md` | todo |
| 4.2 | 页面清单与布局骨架 | UI | `docs/ui/screens.md` | todo |
| 4.3 | 组件规格（含四态：加载/空/错误/离线） | UI | `docs/ui/components.md` | todo |
| 4.4 | 深色模式与双端适配说明 | UI | `docs/ui/adaptive.md` | todo |

---

## 阶段 5：开发准备

| # | 任务 | Owner | 文件所有权 | 状态 |
|---|---|---|---|---|
| 5.1 | Expo SDK 57 工程初始化 + Git | DEV | `apps/mobile/` `packages/core/` | todo |
| 5.2 | `packages/core` 包骨架与构建配置 | DEV | `packages/core/` | todo |
| 5.3 | 目录分层与 lint / typecheck / test 配置 | DEV | `apps/mobile/` `packages/core/` | todo |
| 5.4 | 数据库 schema 与迁移框架 | DEV | `apps/mobile/src/data/` | todo |
| 5.5 | `docs/ui/` → 组件实现对齐 | UI + DEV | 见各自目录 | todo |

---

## 阶段 6：模块开发 【V1 范围人工门禁】

| # | 任务 | Owner | 文件所有权 | 状态 | 依赖 |
|---|---|---|---|---|---|
| 6.1 | M0：FTS5 中文检索验证 | DEV | `packages/core/src/search/` | todo | 5.4 |
| 6.2 | M0：Android 分享接收 | DEV | `apps/mobile/src/platform/` | todo | 5.1 |
| 6.3 | M0：B站解析器（不含弹幕） | DEV | `packages/core/src/parsers/bilibili/` | todo | 5.2 |
| 6.4 | M0：YouTube 解析器 | DEV | `packages/core/src/parsers/youtube/` | todo | 5.2 |
| 6.5 | M0：DeepSeek Provider + 结构化输出 | DEV | `packages/core/src/ai/` | todo | 5.2 |
| 6.6 | M0：B站二维码登录端到端 | DEV | `packages/core/src/auth/bilibili/` | todo | 5.2 |
| 6.7 | M1：数据层 + 仓储 + Feed + 详情 | DEV | `apps/mobile/src/` | todo | 6.1–6.3 |
| 6.8 | M1：手动分类标签 + 搜索 UI | DEV | `apps/mobile/app/` | todo | 6.7, 4.3 |
| 6.9 | M2：AI 队列 + 校验 + 降级 | DEV | `packages/core/src/ai/` | todo | 6.5 |
| 6.10 | M3：平台收藏夹视图 + 用户收藏夹 + 筛选 | DEV | `apps/mobile/app/` | todo | 6.7 |
| 6.11 | M3：导出备份 | DEV | `packages/core/src/export/` | todo | 6.7 |
| 6.12 | M4：YouTube OAuth 同步 | DEV | `packages/core/src/sync/youtube/` | todo | 6.4 |
| 6.13 | M4：B站 fav 同步 + 增量游标 | DEV | `packages/core/src/sync/bilibili/` | todo | 6.6 |

---

## 阶段 7：测试与修复

| # | 任务 | Owner | 文件所有权 | 状态 |
|---|---|---|---|---|
| 7.1 | 测试计划与用例设计 | QA | `docs/qa/test-plan.md` | todo |
| 7.2 | 单元测试（领域层） | QA | `packages/core/**/*.test.ts` | todo |
| 7.3 | 集成测试（解析器 / 数据库） | QA | `packages/core/**/*.test.ts` | todo |
| 7.4 | Android 真机功能验证 | QA | `docs/qa/reports/` | todo |
| 7.5 | iOS 兼容性验证 | QA | `docs/qa/reports/` | todo |
| 7.6 | 缺陷追踪与修复验证 | QA + DEV | 见各自目录 | todo |

---

## 阶段 8：最终交付 【人工门禁】

| # | 任务 | Owner | 文件所有权 | 状态 |
|---|---|---|---|---|
| 8.1 | 交付文档（README / 部署说明） | MAIN | `README.md` | todo |
| 8.2 | CHANGELOG 汇总 | MAIN | `docs/CHANGELOG.md` | todo |
| 8.3 | 后续优化建议 | MAIN | `docs/CHANGELOG.md` | todo |
| 8.4 | 交付评审 | 全体 | — | todo |

---

## 文件所有权索引

| 路径 | Owner | 其他 Agent 权限 |
|---|---|---|
| `AGENTS.md` | MAIN | 只读 |
| `PROJECT.md` | MAIN | 只读 |
| `docs/PRD.md` | PM | MAIN 审核 |
| `docs/ARCHITECTURE.md` | MAIN | 提议 → MAIN 合并 |
| `docs/TASKS.md` | MAIN | 提议 → MAIN 合并 |
| `docs/CHANGELOG.md` | MAIN | 只读 |
| `docs/ui/` | UI | DEV 只读 |
| `docs/qa/` | QA | DEV 只读 |
| `packages/core/**` | DEV | 需 MAIN 批准架构变更 |
| `apps/mobile/**` | DEV | 需 MAIN 批准架构变更 |
| `dsh/**` | MAIN | 只读 |
