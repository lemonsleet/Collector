# Collector App

个人互联网收藏管理工具。把收藏从"消费行为"变成"资产"。

- 产品定位与核心价值 → [PROJECT.md](./PROJECT.md)
- 产品需求 → [docs/PRD.md](./docs/PRD.md)
- 技术架构 → [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- 任务与阶段 → [docs/TASKS.md](./docs/TASKS.md)
- 变更记录 → [docs/CHANGELOG.md](./docs/CHANGELOG.md)
- Agent 工作规范 → [AGENTS.md](./AGENTS.md)

## 当前状态

**阶段 0：团队与规范初始化完成**。等待人工确认后进入阶段 1（需求分析）。

## 目录

```
apps/mobile/       Expo 应用（待阶段 5 初始化）
packages/core/      纯 TS 领域层（待阶段 5 初始化）
docs/               PRD / 架构 / 任务 / 变更 / ui / qa
dsh/                Agent 团队配置（presets + workflows）
```

## Agent 团队启动方式

团队配置在 `dsh/` 目录，**不在 `.dsh`** 内，可随仓库版本化。

### 方式一：CLI（无需写 `.dsh`）

```powershell
# 使用任一 CLI 可用的 profile（desktop 由 Electron 独占，CLI 无法加载）
& 'D:\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd' \
  --profile web \
  --patch .\dsh\presets\team.patch.yml
```

### 方式二：Desktop GUI（需一次性导入到 profile patch 层）

Desktop 应用只读取 `$DSH_HOME/profiles/<name>/cordis.patch.yml`，不读 `--patch`。
把 `dsh/presets/team.patch.yml` 的内容并入该文件即可让 GUI 会话使用团队 preset。

### 角色

| Preset | 角色 | 权限 |
|---|---|---|
| `main` | MAIN | 全部。唯一有权改架构 |
| `pm` | PM | 只读工具 + 文档。仅可写 `docs/PRD.md` |
| `ui` | UI | 只读工具 + 文档。仅可写 `docs/ui/` |
| `dev` | DEV | 只读工具 + 文档。仅可写 `apps/` `packages/` |
| `qa` | QA | 只读工具 + 文档。仅可写 `docs/qa/` |

> 专业角色的 `tool-fs` 为只读配置（`write: false`, `edit: false`），
> 从工具层面防止越权改动他人模块。实际文件边界由 `AGENTS.md` 的角色权限表约束。

### 切换角色

在会话中通过"模型与推理等级"菜单选择 preset；或启动时指定。

## 开发环境

```bash
# 待阶段 5 初始化后补充
pnpm install
pnpm typecheck
pnpm lint
pnpm test
```

## 许可证

个人自用项目。
