# TASKS

> 任务清单与状态。Owner 明确到角色；文件所有权明确到路径。
> 状态：`todo` / `doing` / `review`（待 MAIN 审核）/ `done` / `blocked`

## 阶段门禁总览

| 阶段 | 内容 | 状态 | 门禁 |
|---|---|---|---|
| 0 | 团队与规范初始化 | ✅ done | — |
| 1 | 需求分析 | ⏳ todo | 自动 |
| 2 | 产品方案确认 | ⏳ todo | **人工确认** |
| 3 | 技术架构设计 | ⏳ todo | **人工确认** |
| 4 | UI 设计 | ⏳ todo | 自动 |
| 5 | 开发准备 | ⏳ todo | 自动 |
| 6 | 模块开发 | ⏳ todo | **V1 范围人工确认** |
| 7 | 测试与修复 | ⏳ todo | 自动 |
| 8 | 最终交付 | ⏳ todo | **人工确认** |

---

## 阶段 0：团队与规范初始化 ✅

| # | 任务 | Owner | 文件所有权 | 状态 |
|---|---|---|---|---|
| 0.1 | 核实 DSH 实际能力（subagent / preset / team / workflow / AGENTS.md 加载） | MAIN | — | ✅ |
| 0.2 | 定义 5 个 Agent preset | MAIN | `dsh/presets/` | ✅ |
| 0.3 | 编写阶段编排脚本 | MAIN | `dsh/workflows/` | ✅ |
| 0.4 | 编写项目文档 | MAIN | `AGENTS.md` `PROJECT.md` `docs/` | ✅ |
| 0.5 | 创建目录结构与 Git 仓库 | MAIN | 仓库根 | ✅ |

---

## 阶段 1：需求分析

| # | 任务 | Owner | 文件所有权 | 状态 |
|---|---|---|---|---|
| 1.1 | 用户需求与核心场景分析 | PM | `docs/PRD.md` | todo |
| 1.2 | 功能边界与优先级梳理 | PM | `docs/PRD.md` | todo |
| 1.3 | 平台能力边界复核（哪些诉求真实可实现） | DEV | `docs/PRD.md` | todo |
| 1.4 | 需求歧义清单（含选项与推荐） | MAIN | `docs/TASKS.md` | todo |

**产出**：`docs/PRD.md` 需求章节

---

## 阶段 2：产品方案确认 【人工门禁】

| # | 任务 | Owner | 文件所有权 | 状态 |
|---|---|---|---|---|
| 2.1 | 完整 PRD（含用户故事、验收标准） | PM | `docs/PRD.md` | todo |
| 2.2 | 页面结构与操作流程 | PM | `docs/PRD.md` | todo |
| 2.3 | V1 范围最终划定 | MAIN | `docs/TASKS.md` | todo |

**产出**：完整 `docs/PRD.md`
**门禁**：提交后**停下**，等人工确认。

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
| 6.3 | M0：B站解析器 + 弹幕聚合 | DEV | `packages/core/src/parsers/bilibili/` | todo | 5.2 |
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
