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

| Preset | 角色 | 文件读写 | 委派能力 |
|---|---|---|---|
| `main` | MAIN | 读写 | subagent + fork + workflow + Agent Team |
| `pm` | PM | **只读** | 无 |
| `ui` | UI | **只读** | 无 |
| `dev` | DEV | 读写（含 shell / git） | 无 |
| `qa` | QA | **只读** | 无 |

**设计要点**

- **只有 MAIN 能调度别人**。PM / UI / DEV / QA 都没有 `subagent` / `workflow` 工具，
  专业 Agent 无法自行派生 Agent，调度权集中在一处，避免失控的递归派生。
- **只读角色由工具层强制**，不只是文档约定：`tool-fs` 配置 `write: false`、`edit: false`，
  PM / UI / QA 在机制上无法改动他人模块。
- **`AGENTS.md` 自动加载**：每个 preset 都挂载 `dsh-agent-instructions`，
  项目根 `AGENTS.md` 自动进入所有 Agent 会话，无需手动复制规范。
- **Agent Team 已启用**（`defaultEnabled: true`），MAIN 通过 `team_task_*` 工具派发与跟踪任务。

### 限制：profile 与 preset 的关系

Agent preset 需要 `agent-preset-registry` 服务，该服务由 `dsh-web-app` bundle 提供。

| Profile | 能否使用自定义 preset |
|---|---|
| `desktop`（当前 GUI） | ✅ 可以，但需把配置写入 `$DSH_HOME/profiles/desktop/cordis.patch.yml` |
| `web` / CLI | ✅ 可以，用 `--patch` 直接指定，**无需写 `.dsh`** |
| `headless` | ❌ 不行。该 bundle 明确不组合 preset roster |

`--patch` 是**启动器参数**，只对 CLI 启动的进程生效；Desktop 应用只读 profile 目录里的
`cordis.patch.yml`，不读启动参数。要在当前 GUI 会话里用上团队 preset，
需把 `dsh/presets/team.patch.yml` 的内容并入 desktop profile 的 patch 层。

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
