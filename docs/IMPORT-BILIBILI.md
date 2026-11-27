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
