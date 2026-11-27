# M0 ①：真机分享接收验证 · 操作手册

> 目标：确认 **Android 系统分享 → Collector App 能稳定收到链接 / 图片**，并量出"冷启动到卡片可见"的耗时。
> 这是 M0 六项里唯一**必须真机**的一项，桌面做不了。

> **⚠️ 2026-11-26 更新**：第 1–4 步（除手机侧）已由 MAIN 实际执行完毕，结论见 §8「实际执行记录」——**以 §8 为准**，上文保留为背景说明。

## 0. 你这台机器现在有什么、缺什么

| 项 | 现状 | 结论 |
|---|---|---|
| Node | v22.19.0 | ✅ 够用（Expo SDK 57 要求 ≥20） |
| pnpm | 10.15.1 | ✅ |
| Android SDK | `C:\Users\cried\AppData\Local\Android\Sdk` | ✅ 已装 |
| platform-tools / adb | 36.0.0，adb 可用 | ✅ |
| platforms | android-35、android-36 | ✅ 够（Expo 57 target 36） |
| build-tools | 35.0.0 / 36.0.0 / 36.1.0-rc1 | ✅ |
| **JDK** | **没有**：`java` 不在 PATH、`JAVA_HOME` 为空、没有 Android Studio 自带 jbr | ❌ **必须先装 JDK 17**，否则本地打不出包 |
| `ANDROID_HOME` | 未设置 | ❌ 需要设 |

## 1. 一次性环境准备（约 20 分钟）

### 1.1 装 JDK 17

Expo SDK 57 / RN 0.86 要求 **JDK 17**（不是 21，不是 8）。

- 方式 A（推荐）：装 [Microsoft OpenJDK 17](https://learn.microsoft.com/java/openjdk/download) 或 Temurin 17 的 `.msi`，安装时勾选"设置 JAVA_HOME"。
- 方式 B：装 Android Studio（自带 JBR 17），然后把 `JAVA_HOME` 指到 `C:\Program Files\Android\Android Studio\jbr`。

装完在**新开的** PowerShell 里验证：

```powershell
java -version          # 期望输出 openjdk version "17.x"
```

### 1.2 设环境变量

```powershell
# 永久设置（当前用户），设完重开终端
[Environment]::SetEnvironmentVariable("ANDROID_HOME", "$env:LOCALAPPDATA\Android\Sdk", "User")
[Environment]::SetEnvironmentVariable("JAVA_HOME", "C:\Program Files\Microsoft\jdk-17", "User")
$env:Path += ";$env:LOCALAPPDATA\Android\Sdk\platform-tools;$env:LOCALAPPDATA\Android\Sdk\emulator"
```

> `JAVA_HOME` 路径按你实际安装位置改。

### 1.3 手机侧

1. 设置 → 关于手机 → 连点"版本号"7 次 → 开启开发者选项
2. 开发者选项 → 打开 **USB 调试**；小米/OPPO/vivo 还要额外打开 **"USB 安装"** 与 **"USB 调试（安全设置）"**
3. USB 连电脑，手机上点"允许调试"

验证：

```powershell
adb devices
# 期望：xxxxx	device    （如果是 unauthorized，在手机上点允许）
```

## 2. 建最小验证工程（10 分钟）

> ⚠️ **从这一步开始必须联网**：`npm install`、Gradle 拉依赖、以及可选的 EAS 云构建都要外网。你说先跑不联网的部分，所以这里我只给步骤，不代跑。

```powershell
cd E:\deepseek-harness\work-workspace\collector-app
npx create-expo-app@latest apps/mobile --template blank-typescript
cd apps/mobile
npx expo install expo-share-intent
```

`app.json` 关键配置（config plugin，**决定能不能收到分享**）：

```json
{
  "expo": {
    "name": "Collector",
    "slug": "collector-m0",
    "scheme": "collector",
    "android": { "package": "app.collector.m0" },
    "plugins": [
      ["expo-share-intent", {
        "androidIntentFilters": ["text/*", "image/*"],
        "androidMainActivityAttributes": { "android:launchMode": "singleTask" }
      }]
    ]
  }
}
```

`App.tsx` 最小目标：**把收到的 intent 原样打出来**，不要着急入库。

```tsx
import { useShareIntent } from "expo-share-intent";

export default function App() {
  const { hasShareIntent, shareIntent } = useShareIntent();
  return (
    <View>
      <Text>{hasShareIntent ? JSON.stringify(shareIntent, null, 2) : "等待分享…"}</Text>
    </View>
  );
}
```

## 3. 打出 dev-client（二选一）

分享接收依赖 config plugin 与原生改动，**Expo Go 用不了**，必须自定义 dev client。

| 路线 | 命令 | 优点 | 代价 |
|---|---|---|---|
| **A 本地构建**（推荐） | `npx expo prebuild -p android` → `npx expo run:android` | 完全本地、可改原生、首包后热更新快 | 首次 Gradle 下载约 1–2 GB，10–30 分钟 |
| B EAS 云构建 | `npx eas build -p android --profile development` | 不用装 JDK/SDK | 要 Expo 账号、上传代码（隐私）、排队 |

路线 A 具体命令：

```powershell
cd apps/mobile
npx expo prebuild -p android --clean
npx expo run:android --device     # 会自动 adb 安装到已连接手机
```

首包成功后会装出一个叫 **Collector** 的 App（带 dev menu）。之后改 JS 只需 `npx expo start --dev-client`。

## 4. 四类分享实测（这是 M0 ① 的真正内容）

对每一类，记录 **能否收到 / 收到什么 / 耗时**：

| # | 来源 | 操作 | 要记录 |
|---|---|---|---|
| S1 | B站 App | 视频页 → 分享 → Collector | 是否收到；拿到的是 `b23.tv` 短链还是裸 URL；MIME |
| S2 | YouTube App | 同上 | 同上 |
| S3 | Chrome | 菜单 → 分享 | 是否带标题 / 是否只有 URL |
| S4 | 系统相册 | 选 1 张图 → 分享 | `content://` 能否读；**等 5 分钟再读一次**（验证临时授权是否过期） |

冷启动耗时怎么量：

```powershell
adb logcat -c
# 在手机上执行分享
adb logcat -s ReactNativeJS:V expo-share-intent:V
```

或看 Metro 里打的时间戳，记"点击分享 → 卡片出现"的秒数。

## 5. 常见坑（按踩中概率排序）

| # | 坑 | 表现 | 处理 |
|---|---|---|---|
| 1 | **16 KB 页对齐**（Android 15+ 设备） | 装上就崩 / 装不上 | 用 SDK 57 自带的 NDK 与 gradle 配置；如果依赖库是老版本，换库或自写桥 |
| 2 | `android:exported` | 分享面板里根本不出现本 App | config plugin 设了 intent-filter 就必须 `exported=true` |
| 3 | `launchMode` 不是 `singleTask` | 每次分享都新开一个实例，返回栈错乱 | 按第 2 节配置 |
| 4 | 图片 `content://` 临时授权 | 分享后立刻能用，后台 1 分钟后再读就 fail | 收到后**立刻**复制到 App 私有目录，不要存 URI |
| 5 | 国产 ROM 后台限制 | Metro 断连、App 被杀 | 给 App 开"自启动 / 无限制" |
| 6 | 分享的是"标题 + 短链"混合文本 | 解析不出 URL | 用正则取第一个 URL；失败落 `note`（AC-11） |
| 7 | 库里没有 `b23.tv` 解析 | 短链无法去重 | 解析时先展开短链再算 canonical（AC-13） |

## 6. 通过标准（决定 ① 的结论）

| 指标 | 通过线 |
|---|---|
| 四类来源收到率 | **4 / 4** |
| 冷启动到卡片可见 | **< 3 s** |
| 图片在 5 分钟后仍可读 | 是（说明已复制到私有目录） |
| 重复分享同一视频 | 不产生第 2 条 |

四项全过 → ① 判定"可靠"，可以按 `expo-share-intent` 路线继续；
任一项不过 → 按 PRD §14.4-4 的预案转 **自写 `ACTION_SEND` 原生桥**（约 100 行 Kotlin），剪贴板识别始终作为兜底。

## 7. 结果回填

测完把结论写进 `docs/M0-VERIFICATION.md` 的 ① 行，并在 `docs/TASKS.md` 把 M0 ① 标为 done。

## 8. 实际执行记录（2026-11-26，MAIN 已完成）

### 8.1 环境落地

| 项 | 实际结果 |
|---|---|
| JDK 17 | winget 安装需要管理员权限、卡住 → 改用**便携版 Temurin 17.0.21.1**：`E:\deepseek-harness\_tooling\jdk17\jdk-17.0.21.1+2`（不写系统环境变量，构建时临时注入） |
| SDK 版本 | 最新模板是 SDK 58，**主动降到 SDK 57**（`--template blank-typescript@sdk-57`）以匹配架构文档：expo 57.0.34 / RN 0.86.3 |
| expo-share-intent | **8.0.1**。9.0.0 要求 `expo ^58`，在 57 上装不上（npm ERESOLVE） |
| Gradle 镜像 | 首次构建在 266 MB 的 `react-android-0.86.3-debug.aar` 上卡了 18 分钟 → 在 `android/build.gradle` 的 `buildscript` 与 `allprojects` 里加**阿里云镜像优先**，之后构建 4 分 51 秒成功 |
| prebuild | ✅ 成功；`AndroidManifest.xml` 已含 `SEND` + `text/*` + `image/*`、`launchMode=singleTask`、`exported=true` |
| 构建产物 | `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`（129.7 MB，需 Metro）；`.../apk/release/app-release.apk`（内嵌 JS，**推荐用它测**） |

### 8.2 手机侧（需要你做，约 2 分钟）

**实测到的设备**：Xiaomi 2201122C（小米 12），Android 15 / API 35，arm64-v8a，页面大小 **4096**（不是 16 KB 页设备，所以 16 KB 对齐这条风险本次测不到）。

**已被拦住的一步**：`adb install` 返回 `INSTALL_FAILED_USER_RESTRICTED: Install canceled by user` —— MIUI/HyperOS 需要单独打开「USB 安装」。
处理：设置 → 更多设置 → 开发者选项 → 打开 **「USB 安装」**（小米要求已登录小米账号、插 SIM 卡），然后重新执行下面的安装命令，**手机上会弹确认框，需要点"继续安装"**。


```powershell
# 1. 数据线连电脑，手机上「允许 USB 调试」
adb devices                 # 看到 device 才算成功

# 2. 装 release 包（内嵌 JS，不依赖 Metro）
adb install -r apps\mobile\android\app\build\outputs\apk\release\app-release.apk
```

装好后桌面出现 **Collector M0**。

### 8.3 四类分享实测（你来做，约 10 分钟）

打开 App（会显示"等待系统分享…"），然后依次：

| # | 操作 | 要记下 |
|---|---|---|
| 1 | B站 App → 任意视频 → 分享 → Collector M0 | 卡片上的 `webUrl` 是 `b23.tv` 短链还是 `bilibili.com/video/BV...`；"冷启动后 X 秒"是多少 |
| 2 | YouTube App → 分享 | 同上，另记 `type` |
| 3 | Chrome → 菜单 → 分享 | 是否有 `text`（标题） |
| 4 | 相册 → 选 1 张图 → 分享 | 是否出现 `file: image/*`；**等 5 分钟再分享一次同一张图**，看还能不能读 |

每次分享后点"清空 / 重置"再测下一条，这样能区分新收到了还是旧的残留。

### 8.4 把结果给我

直接回一段话就行，例如：

> 1. B站收到 b23.tv，1.2 秒 2. YouTube 收到短链 3. Chrome 只有 URL 没有标题 4. 图片收到，5 分钟后重分享也能读

我会据此判定 M0 ① 通过与否：**4/4 收到 + 冷启动 <3 s + 图片 5 分钟后仍可读**。任一项不过，按预案转自写 `ACTION_SEND` 原生桥。

### 8.5 复现构建（如果需要）

```powershell
$env:JAVA_HOME="E:\deepseek-harness\_tooling\jdk17\jdk-17.0.21.1+2"
$env:ANDROID_HOME="$env:LOCALAPPDATA\Android\Sdk"
$env:NODE_ENV="production"
cd apps\mobile\android
cmd /c "gradlew.bat :app:assembleRelease --no-daemon --console=plain"
```

## 9. 阶段 6 A 切片的构建坑（2026-11-27）

引入 expo-router / NativeWind / expo-sqlite 后，构建连挂了四次，原因都不是代码，记下来避免重踩：

| # | 现象 | 根因 | 处理 |
|---|---|---|---|
| 1 | `[Worklets] RN 0.86.3 不兼容 Worklets 0.14.0` | expo-router 声明 `react-native-reanimated: *`，npm 装了最新 4.8（要求 RN 0.87+） | 按 SDK 57 的 `bundledNativeModules` 锁 **reanimated 4.5.1 / worklets 0.10.1**（root `overrides`） |
| 2 | `expo.modules.plugin.configuration.Publication` 缺 version | `@expo/vector-icons@15.1.1` 拉了 **expo-font 58**（SDK 58），其 expo-module 配置缺 version | 锁 `@expo/vector-icons 15.0.2` + `expo-font 57.0.4` |
| 3 | `Cannot find module 'expo/config'` / `'expo/config-plugins'` | npm 把 expo 留在 `apps/mobile/node_modules`，而 expo-router / expo-constants 被提到根目录 | 在**根** devDependencies 加 `expo ~57.0.34`，迫使它提到根 node_modules |
| 4 | `ninja: error: Filename longer than 260 characters` | `react-native-gesture-handler` 的 codegen 对象路径超 Windows MAX_PATH | `android/app/build.gradle` 追加 `externalNativeBuild { cmake { buildStagingDirectory = file("C:/collector-cxx") } }`，把 CMake 产物挪到短路径 |

> ⚠️ 第 4 条改的是 `android/app/build.gradle`（gitignored、prebuild 会重建）。**重新 prebuild 后必须补回这段**，否则在本机（深路径）构建会再次失败。
> 前三条的锁版本在根 `package.json` 的 `overrides` 里，`npm install` 会自动生效。
