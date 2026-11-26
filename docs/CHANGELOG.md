# CHANGELOG

本文件记录 Collector App 的重要变更。格式参考 Keep a Changelog。

## [Unreleased]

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
