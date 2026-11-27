# B站 收藏夹导入 — 实现方案（2026-11-27）

> 依据：V3 实测（`docs/M0-VERIFICATION.md` §10 已确认 **不需要 WBI 签名**）。
> 目标：让新用户扫码一次，把几百条存量收藏直接搬进来，不用一条条分享。

## 1. 链路（全部只读）

```
扫码登录
  qrcode/generate → 显示二维码 → qrcode/poll（2s 一次，180s 过期重生成）
  → code=0 → 从 Set-Cookie 取 SESSDATA / bili_jct / DedeUserID
  → 存 expo-secure-store（唯一副本）
  → nav 校验 isLogin

选择收藏夹
  fav/folder/created/list-all?up_mid=<mid>
  → 列表（标题 + media_count），默认全选，可只选其一

分页导入
  fav/resource/list?media_id=&pn=1..N&ps=20
  → 每页之间 sleep 1.5–2s（实测 20 次/20 分钟会 412）
  → 逐条入库（origin=['sync']，platform='bilibili'）
  → 记录 sync_state.cursor（media_id + pn + last_fav_time）
  → has_more=false 结束
```

## 2. 字段映射（实测返回的 fav media 字段）

| 接口字段 | 落到 | 说明 |
|---|---|---|
| `bvid` / `bv_id` | `items.source_item_id` | 去重键之一 |
| `link` | `url_raw`；canonical 重建为 `https://www.bilibili.com/video/<bvid>` | 不信任短链 |
| `title` | `title` | |
| `cover` | `cover_url` | |
| `intro` | `body_text` | 简介，截断 20KB |
| `duration` | `duration_sec` | |
| `upper.name` | `author_name` | |
| `fav_time` | —— | 只写进 `item_source_meta`，**不改 saved_at**（saved_at 用导入时间，Feed 顺序才符合直觉） |
| `attr` | —— | **`attr != 0` 表示内容已失效/私密**（实测样本为 0）。导入时标记，不阻断整批 |

## 3. 关键行为

| 项 | 规则 |
|---|---|
| 去重 | 命中 `url_canonical` 或 `(platform, source_item_id)` 时不重复插入，只在 `origin` 追加 `sync` |
| 归类 | 自动落**平台分类 B站**；**不自动进「我的分类」** |
| 导入后 | 给一步「把这批放进某个我的分类」（可选，不选就只是平台分类） |
| 元数据 | 导入时已有标题/封面/简介 → 直接 `status=ready`，只排队 AI 摘要（不重复请求 view 接口，省一半请求量） |
| 进度 | 「已导入 N / 共 M」，可返回后台继续；杀进程后按游标续传 |
| 失败 | 单条失败记失败清单，不中断整批；结束页给「重试失败项」 |
| 风控 | 412 → 指数退避（2s/4s/8s），仍失败则暂停并提示「平台限流中，可稍后继续」 |
| 未登录 | `data === null` 必须判为「未登录/过期」，**不得显示成「没有收藏夹」** |

## 4. UI 落点

| 页面 | 内容 |
|---|---|
| 设置 → 账号 | 新增「B站」行：未连接 / 已连接（显示昵称）/ 已过期 |
| 扫码页 | 二维码 + 倒计时 + 刷新；扫完自动返回 |
| 选择收藏夹 | 列表（标题 + 条数）+ 全选 + 「开始导入」 |
| 进度页 | 进度条 + 已导入/总数 + 可离开 + 完成后结果（成功 / 失效 / 失败） |

## 5. 安全

- `SESSDATA` 只进 `expo-secure-store`，**不进导出文件、不进日志、不进崩溃上报**；
- 提供「退出登录」清除本地凭据；
- 全程只读，不调用任何写接口（收藏/取消收藏/点赞一律不做）。

## 6. 工作量与顺序

| 步骤 | 估时 |
|---|---|
| core/auth：二维码 + 轮询 + nav（可单测，HTTP 注入） | 0.5 天 |
| core/sync：收藏夹列表 + 分页 + 退避 + 游标 | 0.5 天 |
| app：账号页 + 扫码页 + 选夹 + 进度 | 1 天 |
| 入库接线（复用 ingest，origin=sync） | 0.5 天 |
| 真机联调（含 288 条真实收藏夹） | 0.5 天 |

> 合计约 **3 天**。前置：平台注册表改造（进行中）完成。

## 7. 2026-11-27 追加：零登录导入（实测可行，改为主路径）

主人否决了扫码 / WebView / 粘贴 Cookie 三种登录方式（单机体验太差），并问能否「授权登录」。

### 7.1 授权登录不可行

B站 没有面向个人开发者、可读取用户收藏夹的 OAuth 授权接口（开放平台的资质与 scope 都不覆盖这个场景）。
所以「像 YouTube 那样点一下授权」在国内平台现阶段做不到。

### 7.2 但实测发现：公开收藏夹**不需要登录**就能读

| 请求 | Cookie | 结果 |
|---|---|---|
| `x/v3/fav/resource/list?media_id=<288 条的夹子>&pn=1&ps=20` | **无** | HTTP 200，`code=0`，19 条，`has_more=true` |
| 同上，带登录 Cookie | 有 | 结果一致 |

结论：**只要收藏夹是公开的（`state=0`），无需任何凭据即可分页读取。**

### 7.3 新的导入方式（替代扫码）

```
用户在 B站 App 里：收藏夹 → 分享 → 复制链接
  ↓ 粘贴进 Collector
解析 media_id（fid）→ 匿名分页拉取（1.5–2s 间隔）→ 入库 → 落「平台分类 B站」
```

| 情况 | 处理 |
|---|---|
| 收藏夹公开 | 正常导入，全程无凭据 |
| 收藏夹私有 | 明确提示「这个收藏夹不是公开的」+ 引导去 B站 设为公开；不弹登录 |
| 链接格式 | 支持 `space.bilibili.com/<mid>/favlist?fid=<id>`、`b23.tv` 短链、`medialist/detail/ml<id>` |
| 风控 | 匿名请求同样要限速（1.5–2 s + 412 退避），但不涉及账号安全 |

### 7.4 扫码登录降级为可选

已实现的扫码链路保留（私有收藏夹或将来需要时才用），但**不再是导入的必经路径**，也不出现在首次引导里。
