# apps/mobile/src — 分层约定

沿用 `docs/ARCHITECTURE.md` §10。阶段 5 只落地 `data/`（schema + 迁移框架），
`platform/` / `ui/` / `state/` 在阶段 6 按任务需要创建。

| 目录        | 职责                                                    | 允许依赖                               |
| ----------- | ------------------------------------------------------- | -------------------------------------- |
| `data/`     | SQLite 迁移、仓储、FTS 双写                             | `@collector/core` 的 entities / export |
| `platform/` | share-intent / file-system / secure-store / http 适配器 | expo-*，且不得被 core 反向依赖         |
| `ui/`       | 组件与设计令牌                                          | core 类型、data 仓储                   |
| `state/`    | Zustand store                                           | data、ui 类型                          |

规则：

- UI 不直接写 SQL，只调仓储。
- 平台适配器只出现在 `platform/`。
- `@collector/core` 不 import 任何 expo-* / react-native / react（ESLint 已强制）。
