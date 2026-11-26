# ARCHITECTURE

> Collector App 技术架构与设计决策。
> **本文档记录「为什么这样选」，不是「怎么实现」。** 实现细节在代码里。
>
> 状态：阶段 3 待人工确认。标 ⏳ 的部分表示尚未拍板。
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

## 3. 数据模型

### 3.1 三条正交的归属轴

这是本项目最关键的设计决策。三者**不混在一列**：

| 轴 | 字段 | 取值 | 维护方 | UI 呈现 |
|---|---|---|---|---|
| 来源平台 | `platform` | bilibili / youtube / web / image | 系统自动 | 平台收藏夹（**视图**） |
| 主题分类 | `category_id` | 技术/学习/娱乐/生活/灵感/待定 + 用户自建 | AI 建议 + 人工确认 | 分类 Tab / 筛选 chips |
| 用户收藏夹 | `folders` | 稍后读 / AI学习 / 2026要看 | 用户手动 | 收藏夹 Tab |

**平台收藏夹是视图，不落 `folder_items`**：

- `收藏夹Tab → B站` ≡ `WHERE platform = 'bilibili'`
- 用户的收藏夹可以跨平台 —— 这才是用户真正的价值
- 平台收藏夹与用户收藏夹不会互相打架

### 3.2 表结构

```sql
-- 核心条目
items(
  id, platform, source_item_id, url_canonical, url_raw,
  content_type,            -- video | article | image | link | note
  title, author_name, cover_url, cover_path,
  published_at, duration_sec,
  body_text,               -- B站简介 / YouTube描述 / 网页正文
  transcript,              -- 预留（YouTube 字幕，V5）
  summary, summary_source,
  category_id, notes,      -- notes = 用户备注（最可靠的语义来源）
  origin,                  -- JSON 数组 ['share','sync','manual']
  status, saved_at, dedupe_hash
)
-- 唯一索引: (platform, source_item_id) 与 (url_canonical)

folders(id, name, kind('system'|'user'), platform_scope, icon, color, sort_order)
folder_items(folder_id, item_id, added_at)
categories(id, name, parent_id, is_system)
tags(id, name, kind('ai'|'user'|'system'), usage_count)
item_tags(item_id, tag_id, source('ai'|'user'), confidence)
sources(id, platform, label, auth_state, credential_ref, last_sync_at)
sync_state(source_id, remote_collection_id, cursor, last_item_id, status, last_error)
enrich_jobs(id, item_id, kind, state, attempts, last_error)
item_source_meta(item_id, key, value_json)
embeddings(item_id, chunk, model, vector)   -- V5

-- 全文检索
items_fts USING fts5(title, body_text, summary, notes, tokenize='trigram')
```

### 3.3 三层去重

1. **canonical URL** —— `url_canonical` UNIQUE
2. **平台源 ID** —— `(platform, source_item_id)` UNIQUE
3. **内容指纹** —— `dedupe_hash`，软提示不自动合并

分享路径与同步路径会撞上同一条内容，因此 `origin` 是**数组**而非单值。

### 3.4 摘要可信度分级

`summary_source` 的取值直接驱动 UI 上的可信度标识：

| 值 | 来源 | 可信度 | UI |
|---|---|---|---|
| ~~`transcript`~~ | ~~字幕~~ | — | **V1 不做**（字幕路线已实测走不通） |
| `web` | 网页正文 | 高 | 常规「AI 摘要」 |
| ~~`image`~~ | ~~视觉描述~~ | — | **V1 不做**（图片只存图 + 缩略图 + 备注） |
| `meta` | 仅标题 + 描述 | **低** | ⚠️「AI 推测」+ 灰角标 + 引导补充备注 |
| `user_note` | 用户备注 | — | 📌 置顶显示 |

诚实暴露不确定性，同时用「补充备注」引导用户花 5 秒补一条 ——
这一条备注往往比 AI 摘要更有用。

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
