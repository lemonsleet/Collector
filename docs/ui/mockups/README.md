# M1 设计图（设计稿）

> Owner: UI。静态设计图，**不是可交互原型**，用于对齐视觉与布局；实现以 `SPEC.md` / `SCREENS.md` / `COMPONENTS.md` 为准。
> 生成方式：`mockups.html` + 设计令牌（§11.2 的 `global.css`）+ Chrome headless 截图，规格 390×844（iPhone 逻辑尺寸），2x 输出。

## 图片清单

| 文件 | 内容 | 尺寸 |
|---|---|---|
| `01-onboarding.png` | P1 引导：屏 1（能力）/ 屏 2（AI 可选）/ 屏 3（自检） | 1234×876 |
| `02-feed.png` | P2 Feed：离线横幅 + 整理进度 + 四张不同状态卡片 + FAB + Toast | 390×844 |
| `03-states.png` | P2 四态：空 / 加载骨架 / 全屏错误 / 离线 | 1640×876 |
| `04-search.png` | P3 搜索（同屏态）：命中高亮 + 短词说明 | 390×844 |
| `05-detail.png` | P4 详情：上半（封面/标题/摘要）/ 下半（备注/原文/操作区） | 828×876 |
| `06-paste.png` | P5 粘贴弹层（半屏 Modal） | 390×844 |
| `07-settings.png` | P6 设置 | 390×844 |
| `08-ai-config.png` | P7 AI 配置（含 401 错误态） | 390×844 |
| `09-dark.png` | 暗色模式：Feed / 详情 | 828×876 |

## 重新生成

```powershell
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$dir = 'E:\deepseek-harness\work-workspace\collector-app\docs\ui\mockups'
$url = 'file:///' + ($dir -replace '\\','/') + '/mockups.html?only=p2'
& $chrome --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 --window-size=390,844 --screenshot=$dir\02-feed.png $url
```

单张板的窗口尺寸见上表（单屏 390×844，双屏 828×876，三屏 1234×876，四屏 1640×876）。
`?only=` 取值：`p1` `p2` `p2st` `p3` `p4` `p5` `p6` `p7` `dark`；不带参数打开则是全部页面的总览。

## 已知取舍（看图时请注意）

1. **封面是渐变占位块**，不是真实封面图。真实实现用平台返回的 `coverUrl`，`resizeMode="cover"` 裁进 104×59。
2. **图标是示意几何图形**（设置=滑杆、搜索=放大镜等），最终图标来源未定，见 SPEC §8。
3. **只画了竖屏 390 宽**，未画横屏/平板；M1 只针对手机竖屏。
4. **动效不体现在静态图里**：Toast 进出、骨架脉冲、展开折叠见 SPEC §7。
5. **交互态只画了关键几个**（pressed / disabled / loading 见 COMPONENTS 各组件状态表），没画逐状态对照图。
6. 页面内容为示例数据，用于对齐信息密度，非真实收藏。
