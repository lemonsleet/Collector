# ARCHITECTURE

> Collector App 技术架构与设计决策。
> **本文档记录「为什么这样选」，不是「怎么实现」。** 实现细节在代码里。
>
> 状态：**阶段 3 定稿，待人工确认**（2026-11-26）。标 ⏳ 的部分表示尚未拍板。
> 定稿部分：§3 数据模型、§9 接口规范、§10 模块划分与依赖方向、§11 技术选型终稿；§4 采集管线保留为流程说明。
> **证据等级约定（阶段 1 追加）**：本文每条结论必须能回答"是怎么知道的"——`实测`（本机跑过并有数据）/ `官方文档`（读过文档）/ `推断`（由实测推导）/ `空白`（无依据）。
> 已由 1.3 复核标出证据缺口与三处架构空洞，见 `docs/PRD.md` §14.2。**不要把"读过文档"当成"试过"。**

## 1. 总体结构

```
collector-app/
├─ apps/mobile/                 Expo 应用
│  ├─ app/                      expo-router 页面（文件式路由）
│  ├─ src/
│  │  ├─ domain/                纯 TS 领域层：零平台依赖
│  │  ├─ data/                  SQLite 仓储、迁移、查询
│  │  ├─ platform/              expo-* 封装、原生桥接
│  │  ├─ ui/                    组件、设计令牌
│  │  └─ state/                 Zustand store
│  └─ app.json
├─ packages/core/               纯 TS 库（领域层抽出，未来可复用于服务端/桌面端）
├─ docs/                        PRD / UI / QA / 架构文档
└─ dsh/                         Agent 团队配置（presets + workflows）
```

### 为什么把领域层抽成独立包

`packages/core` 保持**零平台依赖**（不 import `expo-*`、不 import `react-native`）带来三个收益：

1. **可单测** —— 解析器、搜索、AI 编排都能在 Node 里跑 Jest，不需要模拟器
2. **未来可迁移** —— 若后续要加服务端同步或桌面端，领域逻辑直接复用
3. **降低 RN 升级风险** —— 核心逻辑不绑定 RN 版本

## 2. 技术选型决策

### 2.1 React Native + Expo（不是 Flutter）—— 已确认

| 决策点 | 选择 | 理由 |
|---|---|---|
| 框架 | Expo SDK 57 / RN 0.86 | CNG + prebuild；Android 7+；New Architecture 已成唯一选项 |
| 语言 | TypeScript strict | 前后端同语言，且开发者已具备 |
| 路由 | expo-router | 文件式路由；分享唤起可直接深链到详情页。⚠️ SDK 56+ 禁止直接 import `@react-navigation/*` |
| 状态 | Zustand | 轻量、无样板、开发者熟悉。TanStack Query 留给未来的服务端状态 |
| ORM | **直接写 SQL**（不引入 Drizzle） | 全文检索（FTS5 MATCH + bm25）与复杂聚合查询用 ORM 表达力不足，反而增加负担 |
| 样式 | NativeWind v4 | Tailwind 语法，设计师友好 |

**Flutter 被否决的原因**：本项目 Android 优先，双端一致性不是当前约束，Flutter 的主要优势归零；
开发者完全不具备 Flutter 背景，等于从零学一门语言加一套 widget 体系。
在单人项目里，开发者熟悉度压倒技术优雅性。

### 2.2 本地存储：expo-sqlite —— 已验证

**实测结论**（来自 Expo SDK 57 源码与本机 SQLite 实测）：

- 内置 SQLite **3.50.3**（远高于 trigram 所需的 3.34）
- `enableFTS` **默认 true**，编译期开启 FTS3/4/5
- Android 构建参数含 `-DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON` → 满足 Android 15+ 的 16 KB 页大小要求

**中文全文检索方案（已定）**：

```ts
// ≥3 字符：FTS5 trigram，带 bm25 排序
// 1-2 字符：LIKE 兜底
```

实测结果：

| 查询 | FTS5 trigram | LIKE | 结论 |
|---|---|---|---|
| 机器学习（4字） | ✅ 命中 | ✅ | 走 FTS |
| 索引（2字） | ❌ 静默返回空 | ✅ 命中 | 走 LIKE |
| SQLite（英文） | ✅ 命中 | ✅ | 走 FTS |

trigram 的 2 字静默失效是**已知限制**，用 LIKE 兜底覆盖。
几百条规模下 LIKE 全表扫描 <1 ms，无需额外索引。

**备选**：`withSQLiteVecExtension: true` 可开 sqlite-vec 做语义搜索 → 列入 V5 增强。

### 2.3 AI：DeepSeek API 直连 —— 已确认

| 方案 | 结论 |
|---|---|
| **DeepSeek API** | ✅ 采用。OpenAI 兼容，结构化 JSON 输出可用，个人量级 1000 条约 ¥1–3 |
| WorkBuddy | ❌ 不接入。其接入方式依赖本机加密凭据 + 客户端指纹伪装，架构上不可能在手机上实现，且上游已声明不保证长期可用 |

AI Provider 做成可插拔接口，保留 OpenAI-compatible 与本地 Ollama 口子。
**API Key 只存设备端 `expo-secure-store`，不进仓库。**

### 2.4 是否有服务端 —— 已确认：不需要

实测证明字幕路线走不通，转录服务没有存在价值：

- **Bilibili 字幕需登录**；弹幕虽可匿名获取，**但 V1 已决定不做弹幕**（2026-11-26，见 PRD §5.3 N21）
  → 摘要素材只用标题 + 简介，**仍然无需服务端**
- **YouTube 字幕受 PoToken 墙限制**，本机 yt-dlp 全部 client 实测失败
  → 字幕不作为 V1 依赖；元数据走官方 Data API，**无需服务端**

**架构上仍留 Provider 抽象**，若后续要做定时增量同步（Android 后台任务不可靠，
需要常开机器），届时再起一个只负责"定时拉取 + 推送"的轻量服务，职责单一。

## 3. 数据模型（阶段 3 定稿）

> 定稿依据：PRD §14.7（分类两层、L1 固定）、§7.5（软删可撤销）、§7.6（导出带 schemaVersion）。

### 3.1 归属轴（2026-11-27 修订：三条轴，平台内置 + 用户自建）

| 轴 | 字段 | 取值 | 维护方 | UI 呈现 |
|---|---|---|---|---|
| **平台分类（内置）** | `platform` | 由 `platforms` 注册表决定（bilibili / youtube / web / image / note / 未来的 douyin…） | 系统自动，**只读** | 平台 chips / 详情页来源 |
| **我的分类（用户）** | `folders` + `folder_items` | 用户自建，**多条归属** | 用户手动 | 我的分类（M2） |
| 主题分类（暂缓） | `category_l1` / `categories` | 冻结不写入 | — | V1 不出 UI |

**决定（2026-11-27）**：原「AI 主题分类」从 V1 移除，理由见 `docs/PRODUCT-REVIEW-2026-11-27.md` §8；
`category_l1` 与 `categories` 保留为将来接入点，V1 一律不写。标签（tags）同理，只落库不出 UI。

平台分类是**注册表投影**（`WHERE platform=?`），不落 `folder_items`；导入历史收藏只进平台分类，不污染我的分类。

### 3.2 表结构（SQLite）

```sql
-- 元信息：schemaVersion / 迁移游标 / 导出格式版本
schema_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);

items(
  id TEXT PRIMARY KEY,              -- uuidv7，时间有序，便于分页
  platform TEXT NOT NULL,           -- bilibili|youtube|web|image|note
  source_item_id TEXT,              -- bvid / videoId / NULL
  url_canonical TEXT NOT NULL,      -- 归一化后唯一（短链已展开、追踪参数已剥离）
  url_raw TEXT NOT NULL,
  content_type TEXT NOT NULL,       -- video|article|image|note|link
  title TEXT, author_name TEXT,
  cover_url TEXT, cover_path TEXT,  -- cover_path 为私有目录相对路径
  published_at INTEGER, duration_sec INTEGER,   -- 有才写，没有就 NULL（YouTube oEmbed 无时长）
  body_text TEXT,                   -- 简介/正文，入库截断 20KB
  summary TEXT,
  summary_source TEXT,              -- web|meta|user_note|none（V1 只有这四种）
  notes TEXT,                       -- 用户备注，最可靠的语义来源
  category_l1 TEXT,                 -- 受控 7 类之一，默认 NULL=待定
  category_l2_id TEXT,              -- 引用 categories.id，可空
  origin TEXT NOT NULL,             -- JSON 数组 ['share','sync','manual']
  status TEXT NOT NULL,             -- pending_enrich|ready|failed
  saved_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,               -- 软删；NULL=在库。M1 就写，M2 才有回收站 UI
  dedupe_hash TEXT                  -- 内容指纹，软提示不自动合并
);
CREATE UNIQUE INDEX ux_items_canonical ON items(url_canonical);
CREATE UNIQUE INDEX ux_items_source ON items(platform, source_item_id)
  WHERE source_item_id IS NOT NULL;
CREATE INDEX ix_items_saved ON items(saved_at DESC);
CREATE INDEX ix_items_deleted ON items(deleted_at);
CREATE INDEX ix_items_category ON items(category_l1, category_l2_id);

categories(id TEXT PRIMARY KEY, l1 TEXT NOT NULL, name TEXT NOT NULL, is_system INTEGER NOT NULL DEFAULT 0);
  -- 只存 L2；L1 是受控枚举（代码常量），不给用户新建

folders(id TEXT PRIMARY KEY, name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
folder_items(folder_id TEXT NOT NULL, item_id TEXT NOT NULL, added_at INTEGER NOT NULL,
  PRIMARY KEY(folder_id, item_id),
  FOREIGN KEY(folder_id) REFERENCES folders(id) ON DELETE CASCADE,
  FOREIGN KEY(item_id) REFERENCES items(id) ON DELETE CASCADE);

tags(id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, kind TEXT NOT NULL);
  -- kind: system（受控词表种子）| ai（AI 提议，confirmed=0 进待确认队列）| user
item_tags(item_id TEXT NOT NULL, tag_id TEXT NOT NULL, source TEXT NOT NULL,
  confidence REAL, confirmed INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY(item_id, tag_id),
  FOREIGN KEY(item_id) REFERENCES items(id) ON DELETE CASCADE,
  FOREIGN KEY(tag_id) REFERENCES tags(id) ON DELETE CASCADE);

enrich_jobs(id TEXT PRIMARY KEY, item_id TEXT NOT NULL, kind TEXT NOT NULL,
  state TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
  next_run_at INTEGER, last_error TEXT,
  FOREIGN KEY(item_id) REFERENCES items(id) ON DELETE CASCADE);

item_source_meta(item_id TEXT NOT NULL, key TEXT NOT NULL, value_json TEXT NOT NULL,
  PRIMARY KEY(item_id, key));

-- M3 才用：账号与同步游标
sources(id TEXT PRIMARY KEY, platform TEXT NOT NULL, credential_ref TEXT, auth_state TEXT, last_sync_at INTEGER);
sync_state(source_id TEXT NOT NULL, remote_collection_id TEXT NOT NULL, cursor TEXT, status TEXT, last_error TEXT,
  PRIMARY KEY(source_id, remote_collection_id));
```

### 3.3 全文索引与查询路由

```sql
CREATE VIRTUAL TABLE items_fts USING fts5(
  title, summary, notes, body_text, tokenize='trigram');
-- rowid = items.rowid；写入/更新/软删时同步（触发器或仓储层双写，二选一，实现时定）
```

| 查询长度 | 通路 | 列范围 | 排序 |
|---|---|---|---|
| 1–2 字符（含英文 2 字母） | `LIKE` | title / summary / notes | 收藏时间倒序 |
| ≥3 字符 | `MATCH` + `bm25` | 全部四列 | 命中列权重：summary/body > notes > title，同权重按 saved_at 倒序 |

- **两套分数不可比**：仓储层返回统一结果结构 `{itemId, matchedField, snippet}`,排序在应用层按 `matchedField` 权重做，不混用 bm25 与 LIKE 的原始分数。
- 软删条目：查询一律带 `deleted_at IS NULL`；FTS 侧在删除时同步移除（或查询时 join 过滤，二选一）。

### 3.4 迁移策略

- 用 `PRAGMA user_version` 作为 schema 版本；迁移函数数组 `migrations[n]`，只增不改。
- 每次迁移在事务内执行；失败回滚并保留 `schema_meta.last_error`，UI 显示可读错误页（不是白屏）。
- **禁止**在迁移里删除列；需要废弃的列先停止写入，两个版本后再移除。

### 3.5 导出格式（v1，M1 唯一跨批次契约）

```json
{
  "schemaVersion": 1,
  "exportedAt": 1732600000000,
  "appVersion": "1.0.0",
  "items": [{ "id": "...", "platform": "bilibili", "urlCanonical": "...", "title": "...",
              "authorName": "...", "coverPath": "covers/ab12.jpg", "bodyText": "...",
              "summary": "...", "summarySource": "meta", "notes": "...",
              "categoryL1": "技术", "categoryL2": null, "tags": ["llm"],
              "origin": ["share"], "savedAt": 1732500000 }],
  "folders": [{ "id": "...", "name": "AI学习", "items": ["..."] }],
  "categories": [{ "id": "...", "l1": "技术", "name": "前端" }]
}
```

- **不含图片二进制**（已拍板）：`coverPath` 是相对路径，换机后可能失效，导出页必须明说。
- 字段一旦发布只增不减；新增字段必须可选，导入器忽略未知字段。
- 导入策略（M2）：按 `urlCanonical` 判重，冲突以本地为准，先预演计数再写入。
### 3.6 平台注册表（2026-11-27 追加，解决多平台扩展）

**问题**：`platform` 目前是 TS 联合类型 `bilibili | youtube | web | image | note`，每加一个平台都要改核心类型与 UI。
**决定**：改成数据驱动注册表，代码只认 `platform: string` + 注册表校验。

```sql
platforms(
  id TEXT PRIMARY KEY,            -- bilibili / youtube / web / image / douyin ...
  name TEXT NOT NULL,             -- 展示名（可本地化 key）
  icon TEXT, color TEXT,
  url_patterns TEXT NOT NULL,     -- JSON 数组，正则字符串
  parser_key TEXT,                -- 解析器标识，可空=只存链接
  deep_link_scheme TEXT,          -- 打开原文优先尝试，可空
  enabled INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);
```

规则：

1. `items.platform` 仍存 id 字符串，**不加外键**（历史数据即使平台被删也要能读）。
2. 新增平台 = 插入一行 + 可选实现一个 Parser；不改核心类型、不改 UI（chips 由注册表渲染）。
3. 关闭平台（`enabled=0`）只影响新采集与 chips 显示，不影响已有条目。
4. `web` / `image` / `note` 作为内置兜底平台保留。

## 4. 采集管线

```
┌── 手动输入 URL ──┐
用户动作 ─┼── 系统分享 ────┼──→ 统一采集管线 ──→ items
        └── 账号同步 ────┘      解析 → 去重 → AI 队列
```

### 4.1 平台解析器

| 平台 | 接口 | 鉴权 | 摘要素材 |
|---|---|---|---|
| Bilibili | `x/web-interface/view?bvid=` | 匿名 | 标题 + 简介 |
| YouTube | **oEmbed（默认，无 Key）** / Data API v3（用户自配 Key，M3） | 无 | 标题 + 作者 + 封面（**无时长、无简介**） |
| 网页 | fetch + 正文抽取 | 无 | 标题 + 正文 |
| 图片 | 本地文件（收到即复制到私有目录） | 无 | **无**（只存图 + 缩略图 + 用户备注） |

**解析器的四条硬规则（来自 2026-11-26 真机分享实测，实现时不得遗漏）**

| # | 规则 | 为什么 |
|---|---|---|
| 1 | B站 分享给的是 `b23.tv` 短链：**先展开短链，再算 canonical** | 不展开则短链与长链重复入库（AC-13） |
| 2 | B站 标题混在 `text` 里：平台返回优先，取不到才用正则剥掉 URL 取剩余文本 | 纯 URL 分享时标题为空 |
| 3 | 网页域名是 punycode：**IDN 解码后再存、再上屏** | `xn--9kqz23b19z.com` 直接显示是乱码 |
| 4 | 图片 `content://`：**收到立即复制到私有目录**（实测 36 ms），不要依赖临时授权 | 5 分钟后实测仍可读，但授权可被回收，不能赌 |

### 4.2 账号同步

**YouTube（官方 API，最稳）**

```
expo-auth-session + PKCE → scope youtube.readonly
  → refresh_token 存 expo-secure-store
  → playlists.list(mine=true)
  → playlistItems.list(playlistId, maxResults=50) 分页
  → 配额 1 unit/页，10,000 units/天（几百条仅约 10 units）
```

⚠️ 官方明确：`WL`（Watch Later / 稍后观看）用 `playlistItems.list` 返回空列表。
「我的收藏」「喜欢的视频」可用。

**Bilibili（二维码登录，纯 HTTP）**

```
qrcode/generate → App 渲染二维码 → qrcode/poll 轮询
  → data.code = 0 时取 SESSDATA / bili_jct / DedeUserID → 存 secure-store
  → x/web-interface/nav 验证 isLogin
  → x/v3/fav/folder/created/list-all → 收藏夹列表
  → x/v3/fav/resource/list?media_id=&pn=&ps=20 → 分页内容
```

⚠️ **实现坑（实测）**：`fav/folder/created/list-all` 未登录时返回
`{"code":0,"data":null}` —— HTTP 200 + code 0。
只判断 `code === 0` 会误判为「该用户没有收藏夹」，实际是「未登录」。
必须先调 `nav` 检查 `isLogin`，或显式判断 `data === null`。

⚠️ **风控**：串行请求 + 200~400 ms 间隔 + 指数退避，遇 412/429 退避重试。

### 4.3 Bilibili 弹幕聚合 —— ⛔ V1 不实现（2026-11-26 决定）

> **结论**：不实现。下面保留的是设计记录与实测结论，供将来评估时复用。
>
> 理由（M0 实测）：① 只有 B站 有弹幕，YouTube/网页/图片都没有；② `x/v1/dm/list.so` 在 20 分钟内约 20 次请求后全返回 **412**，必须缓存 + 限速 ≥2 s/条 + 降级；③ 返回**非全量**（平台标称 6641 条，实际 3600 条）；④ A/B 对比显示「+弹幕」与「仅标题+简介」**互有胜负**——简介为空时弹幕能防止模型编造，简介充足时弹幕反而挤掉日期等硬信息。
> 详见 `docs/M0-VERIFICATION.md` §8.2。

```
输入: 弹幕 XML（<d p="time,type,...">文本</d>）
1. 解析 → [{time, text}]
2. 去重（同一时间点 ±2 s 内相同文本折叠）
3. 分桶: 前 25% / 中段 25–75% / 后 25%（按总时长）
4. 每桶提取代表性内容 + 保留原句
5. 拼装为带时间标记的「观众反应摘要」
6. 与标题、简介一起交 DeepSeek
7. Prompt 约束: 只提取事实性内容，忽略玩梗、情绪表达与剧透
```

弹幕是**观众在时间轴上的实时反应**，信息密度高于描述。
实测样本（MV 视频）：

```
[00:00] 你上当了 / 喜报！有一亿个人被骗了
[03:21] 一亿播放的含金量,不知道有多少人被骗进来
[04:30] 愿者上钩
```

## 5. 分类词表（受控）

AI **只能**在受控词表内选择，杜绝标签爆炸：

```
L1 系统分类(7): 技术 | 学习 | 娱乐 | 生活 | 灵感 | 购物 | 待定
L2 自定义: 用户自建（可一层）
标签候选(~60): #llm #agent #rag #prompt #react-native #sqlite #性能优化
                #架构设计 #踩坑 #面试 #算法 #论文 #教程 #工具测评 ...
```

AI 输出 `{summary, category, tags[]}` → 校验 → 不在词表则同义词归一化 →
仍不在则进「待确认新标签」队列。

## 6. 安全与隐私

| 项 | 规则 |
|---|---|
| 密钥 | 只进 `expo-secure-store`（Android Keystore / iOS Keychain）。仓库 `.env` 只放占位符且被 gitignore |
| 平台写操作 | **禁止**。本 App 对 Bilibili / YouTube 只读 |
| 风控绕过 | **禁止**。不实现签名逆向；遇 412/429 退避或降级 |
| 数据归属 | 收藏数据默认只在设备本地；支持一键导出 |
| AI 传输 | 摘要会把内容发往 DeepSeek API，可在设置中关闭或换 Provider |

## 7. 技术里程碑（T0–T5）

> **口径变更（2026-11-26）**：交付节奏已按主人要求压缩为 **M0 技术验证 / M1 可用 MVP / M2 完善管理 / M3 历史迁移**，权威定义见 `docs/PRD.md` §11.4。下表改名 **T0–T5**，与 PRD 的交付批次 M0–M3 区分开，避免两套 M 编号并存；它是**技术里程碑记录**，其中 M0 的验证内容并入 PRD M0，其余条目按功能归入新的 M1–M3，不再作为对外交付口径。

| 里程碑 | 内容 | 验收 |
|---|---|---|
| **T0** | 工程搭建 + FTS5 中文检索验证 + 分享接收 + B站/YouTube 解析 + DeepSeek 结构化输出 + B站二维码登录端到端 | B站分享 3 秒入库；搜「机器学习」命中摘要；搜「索引」（2字）也能命中；B站视频产出带时间戳的摘要 |
| **T1** | 数据层 + 4 个解析器 + Feed + 详情 + 手动分类标签 + 搜索 | 存 100 条并找回 |
| **T2** | AI 队列（分平台 Prompt 模板）+ 分类标签校验 + 降级 + 设置页 | 100 条自动整理完成 |
| **T3** | 平台收藏夹视图 + 用户收藏夹 + 筛选 + 批量整理 + 导出备份 | 日常顺手 |
| **T4** | YouTube OAuth 同步 + B站 fav 同步 + 增量游标 + 失败降级 | 一次导入 200+ 条历史收藏 |
| **T5** | sqlite-vec 语义搜索 + YouTube Cookie 字幕 + 桌面小组件 | — |

## 8. 未决事项

| # | 事项 | 状态 |
|---|---|---|
| 1 | iOS Share Extension 的具体实现（Swift） | ⏳ iOS 启动时评估 |
| 2 | 分类深度（单层 vs 系统 7 类 + 用户一层） | ⏳ 待 PM 提案 |
| 3 | 视觉风格（配色、密度、品牌感） | ⏳ 待 UI 提案 |
| 4 | 是否引入 Drizzle | ⏳ 已倾向不引入，待架构确认 |
| 5 | Maestro 端到端测试的落地时机 | ⏳ M7 阶段决定 |
| 6 | ~~未授权分享 YouTube 链接取元数据的路径~~ | ✅ 已定（2026-11-26）：默认 oEmbed，缺字段留空，可选用户自配 Key，不强制授权 |
| 7 | ~~图片视觉描述依赖哪个 Provider~~ | ✅ 已定（2026-11-26）：V1 不做视觉摘要，只存图 + 缩略图 + 备注 |
| 8 | **B站 WBI 签名是否触碰"不实现签名逆向"红线** | ⏳ 待 V3 实测后决定（PRD §14.4-1） |
| 9 | **分享接收实现路径**（expo-share-intent vs 自写 ACTION_SEND 桥） | ⏳ M0 前置验证（PRD §14.5 V1） |

## 9. 接口规范（阶段 3 定稿）

> 所有跨模块边界都是这里的接口；实现可以换，接口签名与错误语义不换。

### 9.1 解析器（Parser）

```ts
interface ParserContext { http: HttpClient; now: () => number; }

interface ParsedMeta {
  platform: 'bilibili' | 'youtube' | 'web' | 'image';
  sourceItemId: string | null;   // bvid / videoId
  title: string | null;          // 允许 null：卡片走标题兜底顺序
  authorName: string | null;
  coverUrl: string | null;
  durationSec: number | null;    // YouTube oEmbed 恒为 null
  bodyText: string | null;       // 简介/正文，截断 20 KB
  publishedAt: number | null;
  extra: Record<string, string>; // 写入 item_source_meta
}

interface Parser {
  readonly platform: ParsedMeta['platform'];
  canHandle(url: URL): boolean;
  canonicalize(url: URL): Promise<URL>;   // B站短链展开发生在这里
  fetchMeta(url: URL, ctx: ParserContext): Promise<ParsedMeta>;
}
```

| 错误 | 触发 | 调用方处理 |
|---|---|---|
| `ParseError.NotFound` | 404 / 平台已删除 | 保留 URL，`status=failed`，不重试 |
| `ParseError.RateLimited` | 412 / 429 | 指数退避，最多 3 次，之后 `status=failed` 可手动重试 |
| `ParseError.Network` | 超时 / DNS | 同上 |
| `ParseError.Unsupported` | 无匹配解析器 | 按 `web` 通用处理 |

**解析器不得抛裸 Error**：一律抛 `ParseError`，带 `kind` 与 `httpStatus`，便于 UI 给人话文案。

### 9.2 仓储（Repository）

```ts
interface ItemRepo {
  insertNew(input: NewItem): Promise<Item>;          // 命中 canonical 时返回已存在条目 + duplicated=true
  getById(id: string): Promise<Item | null>;         // 默认过滤 deleted_at
  listRecent(limit: number, after?: string): Promise<Item[]>;
  search(query: SearchQuery): Promise<SearchResult[]>;
  updateNotes(id: string, notes: string): Promise<void>;
  softDelete(id: string): Promise<void>;             // M1：写 deleted_at + 立即从索引移除
  restore(id: string): Promise<void>;                // 撤销用
}

interface SearchQuery { text: string; limit: number; }
interface SearchResult { item: Item; matchedField: 'summary'|'body'|'notes'|'title'; snippet: string; }
```

- `SearchQuery.text` 的长度判定（1–2 字符 vs ≥3）**在仓储层内**做，UI 不感知通路。
- `insertNew` 必须在一个事务内完成：判重 → 插入 → 建 enrich job。

### 9.3 AI Provider

```ts
interface SummarizeInput {
  platform: string; title: string | null; authorName: string | null;
  durationSec: number | null; bodyText: string | null;
}
interface SummarizeOutput {
  summary: string; categoryL1: CategoryL1; tags: string[];   // 已通过本地校验
}
interface AiProvider {
  readonly id: 'deepseek' | 'openai-compatible';
  testConnection(): Promise<TestResult>;   // 401/402/429/网络，四类分别返回
  summarize(input: SummarizeInput, signal?: AbortSignal): Promise<SummarizeOutput>;
}
```

**校验在 Provider 之后、落库之前**（M0 实测模型会输出词表外的「游戏」「影视」）：

1. 解析 JSON 失败 → 重试 1 次 → 仍失败则 `status=failed`，**不写脏摘要**。
2. `categoryL1` 归一化：同义词表映射；不在枚举 → `待定`。
3. `tags` 只保留受控词表内的；词表外的写 `tags(kind='ai')` + `confirmed=0` 进待确认队列，**不参与筛选**。
4. `summary` 超长截断到 120 字；空字符串视为失败。

**Prompt 只喂素材，不喂判定规则**：可信度档位（≥80 字简介 = 高可信）由本地按素材长度判，不让模型自评。

### 9.4 整理队列（Enrich Job）

| 项 | 规则 |
|---|---|
| 状态机 | `pending → running → done / failed`；失败带 `attempts` 与 `next_run_at` |
| 并发 | 串行 1（实测串行 0.9 条/秒，够 200 条约 4 分钟） |
| 退避 | 1s → 4s → 16s，3 次后 `failed`，保留手动重试入口 |
| 恢复 | 冷启动扫 `state IN (pending, running)` 全部重排（running 视为中断） |
| 素材门槛 | 只有标题、无简介 → 仍生成，但 `summary_source=meta`（低可信角标） |

## 10. 模块划分与依赖方向

```
packages/core/                 纯 TS，零平台依赖（可 Node 单测）
├─ entities/                   Item / Folder / Tag / CategoryL1 类型与不变量
├─ canonical/                  URL 归一化、短链规则、IDN 解码、追踪参数剥离
├─ parsers/                    Parser 接口 + bilibili / youtube / web（HTTP 由注入的 HttpClient 提供）
├─ search/                     SearchQuery 构造、命中列权重排序、snippet 生成
├─ ai/                         Prompt 模板、JSON 校验、同义词归一、受控词表
└─ export/                     导出 schema v1 的序列化与校验

apps/mobile/
├─ app/                        expo-router 路由（P1–P7）
├─ src/data/                   SQLite 仓储实现、迁移、FTS 双写
├─ src/platform/               share-intent / file-system / secure-store / http 适配器
├─ src/state/                  Zustand：feed、search、jobs
└─ src/ui/                     组件与设计令牌（阶段 4 出规范）
```

**依赖方向铁律**

| 规则 | 检查方式 |
|---|---|
| `packages/core` 禁止 import `expo-*`、`react-native`、`react` | ESLint `no-restricted-imports` + CI |
| `core/parsers` 不直接 `fetch`，只接受注入的 `HttpClient` | 类型层面强制 |
| `apps/mobile/src/data` 只依赖 `core/entities` 与 `core/export`，不依赖 UI | 目录约定 + review |
| UI 不直接写 SQL，只调仓储 | review |
| 平台适配器（share/file/secure-store）只在 `src/platform` 出现 | grep 检查 |

## 11. 技术选型终稿

| 项 | 版本 / 选择 | 依据 |
|---|---|---|
| Expo SDK | **57.0.34** | M0 实测可编译可运行；SDK 58 虽已发布，但未做兼容验证，**阶段 3 不升** |
| React Native | 0.86.3 | 随 SDK 57 |
| TypeScript | strict | 项目规范 |
| 路由 | expo-router | 深链直达详情（分享唤起） |
| 状态 | Zustand | 轻量，单人可维护 |
| 样式 | NativeWind v4 | 阶段 4 用 |
| 数据库 | expo-sqlite（内置 SQLite 3.50.3，FTS5 默认开） | M0 桌面基线：1000 条 / 20 MB 文本，FTS 0.7–3.3 ms |
| 分享接收 | **expo-share-intent 8.0.1 + 本地补丁** | 9.x 需 SDK 58；8.0.1 有游标崩溃缺陷，已 patch + patch-package 固化 |
| 文件 | expo-file-system（legacy API） | 收到分享立即复制到私有目录（实测 36 ms） |
| 密钥 | expo-secure-store | Key / 未来 SESSDATA 只进设备安全存储 |
| AI | DeepSeek chat completions（OpenAI 兼容，`response_format: json_object`） | M0：80/80 合法 JSON，p95 1.58 s，单条 ¥0.0007 |
| ORM | **不引入** | FTS5 与聚合查询用 ORM 表达力不足 |
| 服务端 | **无** | 数据只在本机；M3 同步也走客户端直连平台 |

**明确不引入**：Drizzle（N4 语义搜索之外都不需要）、Redux、React Query（无服务端状态）、任何端侧模型。
