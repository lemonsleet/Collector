# M0 技术验证记录

> 对应：PRD §11.4 的 M0 六项验证、§14.5 V6（FTS5 规模上限）。
> **本轮只做不联网的部分**：④ SQLite 搜索能否满足需求。其余各项待授权（联网 / 真机）。

## 0. 当前状态

| # | M0 验证项 | 状态 | 说明 |
|---|---|---|---|
| ① | Android 分享接收可靠性 | 🔄 合成 intent 已通过，待真实 App 分享 | 见 §6；发现并修复一个原生崩溃 |
| ② | B站 / YouTube 链接取元数据 | ⏳ 待授权联网 | 涉及对外请求 |
| ③ | AI 摘要质量 | ⏳ 待授权联网 | 涉及 DeepSeek 调用与费用 |
| ④ | **SQLite 搜索能否满足需求** | ✅ **桌面基线完成**（本文） | 待真机复测 |
| ⑤ | DeepSeek 连续调用稳定性 | ⏳ 待授权联网 | 同上 |
| ⑥ | 弹幕三方案对比（V11） | ⏳ 待授权联网 | 需要拉弹幕 + 调 AI |

## 1. 环境与数据

| 项 | 值 |
|---|---|
| 机器 | 本机 Windows 桌面（非手机） |
| SQLite | Python 内置 **3.53.1**，FTS5 + trigram 均可用 |
| 与 App 的差异 | App 用 expo-sqlite 内置 **3.50.3**。版本不同但 FTS5/trigram 算法一致；**绝对耗时不能直接搬到手机**，只看数量级 |
| 数据规模 | 1000 条 |
| 字段构成 | 标题 8–22 字；摘要 60–140 字；正文 2000–10000 字；弹幕 0–3000 字（60% 有）；备注 0–80 字（30% 有） |
| 文本总量 | 约 **20.2 MB**（UTF-8 中文） |
| 建库耗时 | **1.37 s**（1000 条，含 trigram 索引） |
| 库文件大小 | **72.1 MB**（18463 页 × 4 KB） |

> 编号随机种子固定（42），脚本可复现：`tools/m0/fts_bench.py`。

## 2. 结果

### 2.1 命中与延迟（桌面，40 次交错测量取中位数）

| 查询 | 长度 | FTS5 命中 | FTS5 p50 | LIKE 兜底 p50 | 备注 |
|---|---|---|---|---|---|
| 索 | 1 | **0** | 0.03 ms | 0.11 ms | trigram 静默返回空 |
| 索引 | 2 | **0** | 0.02 ms | 0.10 ms | 同上，**确认不是偶然** |
| 数据库 | 3 | 20 | 1.29 ms | 0.09 ms | 走 FTS5 |
| 机器学习 | 4 | 20 | 3.27 ms | 0.07 ms | 走 FTS5 |
| 向量数据库 | 5 | 20 | 1.09 ms | 0.68 ms | 走 FTS5 |
| AI | 2 | **0** | 0.04 ms | 0.18 ms | **2 字符英文同样失效**（此前未单测，本轮确认） |
| SQL | 3 | 20 | 0.71 ms | 0.16 ms | 英文 3 字符可用 |

### 2.2 LIKE 的真实成本（关键）

上表 LIKE 一列**偏乐观**：常见的词很快凑满 `LIMIT 20`，提前结束扫描。真正的最坏情况是**查不到**的时候——必须扫完 1000 条全部文本：

| 场景 | p50 | max |
|---|---|---|
| 0 命中的 2–5 字查询（全 5 列扫描，20.2 MB 文本） | **31 ms** | 48 ms |
| 仅 6 命中的 5 字查询（扫完才知不足 20） | 10.8 ms | 11.0 ms |

**换算到手机**：中端机 SQLite 扫描吞吐一般是桌面的 1/3–1/5，即 **60–150 ms**。而 NFR 要求"搜索 <100 ms"。

## 3. 结论

1. **trigram 的 1–2 字缺陷在 1000 条规模下依旧成立**，中文（索/索引）与**英文缩写（AI/RN/Go）**都静默返回 0 行。LIKE 兜底不是可选优化，是**必须**。
2. **≥3 字走 FTS5 完全够用**：0.7–3.3 ms（桌面），离 100 ms 有两个数量级余量。
3. **LIKE 兜底的最坏情况会顶到 NFR 边界**：0 命中时全表扫描 20 MB 文本 ≈31 ms（桌面）→ 手机可能 100 ms 上下。这类"搜不到"恰恰是用户最常遇到的场景。
4. **存储成本要正视**：1000 条 / 20 MB 正文 → **72 MB 库**，其中大部分是 trigram 索引。首次导入 1000 条会明显占空间，低端机需评估。
5. 建库 1.37 s（桌面）→ 手机上首次导入 1000 条预计**十几秒**，必须做成后台任务 + 进度反馈，不能阻塞 UI。

## 4. 对 M1 的影响（建议，待你确认）

| # | 建议 | 理由 |
|---|---|---|
| 1 | 1–2 字查询**只搜 title + summary + notes + danmaku**，不搜 body_text | 成本降到约 1/3，覆盖面仍是"用户记得住的东西" |
| 2 | 1–2 字无结果时，界面提示"试试更长的词"而不是静默空列表 | 用户分不清"没有"与"搜法不对" |
| 3 | 正文入库时**限制长度**（如 20 KB 截断） | 控制索引体积，72 MB/1000 条对大库不友好 |
| 4 | 首次导入建索引走后台任务 + 进度条 | 桌面 1.4 s，手机十几秒，不能卡 UI |
| 5 | 真机用同规模数据复测一次（V6 剩余部分） | 本轮只有桌面基线，手机倍数必须实测 |

## 5. 复现方式

```powershell
# 建库 + 基线测量（会生成 tools/m0/bench.sqlite，已 gitignore）
& "<python>" tools/m0/fts_bench.py
# 交错复测
& "<python>" tools/m0/fts_bench2.py
# 最坏情况扫描成本
& "<python>" tools/m0/worst_case2.py
```

## 6. ① 真机分享接收（2026-11-26 进行中）

设备：Xiaomi 2201122C（小米 12），Android 15 / API 35，arm64-v8a，页大小 4096。
被测包：`app.collector.m0` release（JS 内嵌）。

### 6.1 合成 intent 结果（adb am start 注入，等价于系统分享发出的 Intent）

| # | 注入内容 | 结果 | 证据 |
|---|---|---|---|
| 1 | `text/plain` + 标题 + `https://b23.tv/AbCdEf` | ✅ `type=weburl`，`webUrl` 正确抽出 | screen3.png |
| 2 | 冷启动 + `text/plain` + 裸 B站长链 | ✅ `type=weburl`，`am start -W` **COLD TotalTime 360 ms** | screen4.png |
| 3 | `text/plain` 无链接的纯文本 | ✅ `type=text`，`webUrl=null`，落入"笔记"路径 | screen5.png |
| 4 | `image/png` + 相册 `content://` | ✅ 冷启动接收正常（TotalTime 333 ms） | — |
| 5 | 同上，**App 已在前台时再分享一次** | ❌ **原生崩溃** → 修复后 ✅ 不再崩（同 pid 存活） | crash buffer |

### 6.2 发现的原生崩溃（P0，已修复）

```
FATAL EXCEPTION: main
android.database.CursorIndexOutOfBoundsException: Index 0 requested, with a size of 0
  at expo.modules.shareintent.ExpoShareIntentModule$Companion.getFileInfo(ExpoShareIntentModule.kt:71)
  at ...handleShareIntent(...)
  at ...OnNewIntent$1.invoke(...)
```

- **触发条件**：App 已在前台/后台运行，用户再从相册分享一张图 → 整个 App 崩溃（分享动作丢失）。
- **根因**：`expo-share-intent@8.0.1` 的 `getFileInfo()` 调完 `query()` 后**忽略 `moveToFirst()` 的返回值**，游标为空（URI 无法解析 / 授权不足）时直接 `getString()`。
- **修复**：判空 + 判 `moveToFirst()` + 列索引 `>= 0` 才取值；`getType()` 加空值兜底。补丁已用 `patch-package` 固化：`apps/mobile/patches/expo-share-intent+8.0.1.patch`，`postinstall` 自动应用。
- **验证**：重装后重复同样的 warm 分享，进程 pid 不变、无 crash。

**这不是小概率**：任何"内容提供者查不到该 URI"的分享都会命中（相册被清理、权限被撤销、第三方 App 传私有 URI）。

### 6.3 还没做的（需要真人点两下）

| 项 | 为什么必须人工 |
|---|---|
| 真实的 B站 / YouTube / Chrome 分享 | 要进对应 App 点"分享"，MIUI 禁止 adb 注入输入事件（`INJECT_EVENTS`），自动化不了 |
| 真实相册分享 | 同上；且要验证真实 `content://` 授权下是否也会崩（补丁已覆盖，但需要一次真实回归） |
| 16 KB 页设备 | 本机页大小 4096，覆盖不到该风险 |

### 6.4 真实 App 分享结果（2026-11-26 18:00–18:04，主人操作）

| 时间 | 来源 | 收到内容 | 判定 |
|---|---|---|---|
| 18:04:34 | B站 App | `type=weburl`，`webUrl=https://b23.tv/ToLLZTE`，`text="字节拿大结果，你拿大红果 https://b23.tv/ToLLZTE"` | ✅ 收到；**是短链**，标题混在 text 里 |
| 18:03:20 | Chrome | `webUrl=https://xn--9kqz23b19z.com/#/dashboard`，`meta={"title":"仪表盘 - 良心云"}` | ✅ 收到且带标题；**域名是 punycode** |
| 18:01:46 | 相册 | `type=media`，`file=image/jpeg Screenshot_...chrome.jpg 236384 bytes` | ✅ 收到；文件信息读取成功（补丁生效，无崩溃） |
| 18:00:02 | YouTube | `webUrl=https://youtube.com/watch?v=EQqJAc-qcCs&is=M3ZszOVNsMdPC3h-`，meta 空 | ✅ 收到；**不带标题**，且带追踪参数 |

同时段 `logcat -b crash` 里 3 条 `FATAL EXCEPTION` 全部来自 **`tv.danmaku.bili`（B站 App 自己）**：`ClassCastException: Long cannot be cast to Integer`。**不是本 App 崩溃**。

### 6.5 从真实分享里暴露的四个产品问题

| # | 问题 | 影响 | 处理建议 |
|---|---|---|---|
| 1 | B站分享给的是 `b23.tv` 短链 + 标题混在 text 里 | 不展开就重复入库；标题要靠正则从 text 里取 | 采集管线先展开短链再算 canonical；标题优先用 meta，其次正则 |
| 2 | YouTube 分享**不带标题** | 卡片只有一条 URL | 只能靠 oEmbed 补元数据（与 PRD §14.6-3 的决定一致） |
| 3 | Chrome 分享域名是 punycode（`xn--9kqz23b19z.com`） | 界面上会显示乱码域名 | 显示前做 IDN → Unicode 解码 |
| 4 | 探针的"冷启动后"显示 800–1100 s | 指标失真（App 常驻后台，模块没重启） | 该指标只对冷启动有效；真实冷启动另测为 **360 ms** |

### 6.6 结论（阶段性）

**① 判定：通过。** 四类来源 4/4 收到、App 自身零崩溃、冷启动 360 ms（远低于 3 s 目标）。

**补充验证（2026-11-26 18:14–18:20）**：

| 指标 | 结果 |
|---|---|
| 真实相册分享 → 渲染 | **126 ms** |
| 收到后**立即复制到 App 私有目录** | **成功，36 ms** |
| **5 分钟后重读原 `content://` URI** | **仍可读 ✅**（说明临时授权不会立刻失效，但"立即复制"这条策略仍应保留） |

仅剩 **16 KB 页设备**未覆盖（本机页大小 4 KB）。

分享接收的**技术链路成立**（Intent 过滤、singleTask、URL 抽取、冷启动 360 ms），但**上游库有一个会崩 App 的缺陷**，用了就得长期背补丁。
建议在阶段 3 取舍：① 继续用 `expo-share-intent` + patch-package（已验证可用）；② 自写 `ACTION_SEND` 原生桥（约 100 行 Kotlin，无外部缺陷但要多写代码）。
