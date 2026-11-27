/**
 * Every user-facing string introduced or touched by the interaction POC lives
 * here, in both locales, so a future locale switch is a lookup change instead of
 * a code change.
 *
 * Migration plan (deliberately not done in this slice):
 *   1. This slice: only new/changed strings (P5 save sheet, FAB a11y label, the
 *      one settings action that adopted the reusables Button) read from `t`.
 *   2. Next: move the remaining screens over one file per PR — Feed → ItemCard →
 *      Settings → AI settings — replacing literals with `t.<screen>.<key>` and
 *      adding the key to BOTH locales in the same commit (the `en` object is
 *      typed as `Copy`, so a missing key fails typecheck).
 *   3. Then: switch `locale` to the device locale (`Intl.DateTimeFormat()
 *      .resolvedOptions().locale`) and expose a test-only override for QA.
 *
 * `en` is typed as `Copy`, so any key added to `zh` without an English
 * counterpart breaks `npm run typecheck` — that is the sync guard.
 */

export type Locale = "zh" | "en";

const zh = {
  common: {
    cancel: "取消",
    save: "保存",
    saving: "保存中",
    retry: "重试",
    viewItem: "查看那条",
    close: "关闭",
  },
  /**
   * Platform display names, keyed by registry id (ARCHITECTURE §3.6). A missing
   * key is not an error: platformLabel() falls back to the name stored in the
   * registry row, then to the raw id, so a new platform needs no code change here.
   */
  platform: {
    bilibili: "B站",
    youtube: "YouTube",
    web: "网页",
    image: "图片",
    note: "笔记",
  },
  feed: {
    allPlatforms: "全部",
    platformEmptyTitle: "这个平台还没有内容",
    platformEmptyDescription: "换个平台看看，或先收藏一条",
    platformEmptyAction: "看全部",
  },
  fab: {
    label: "粘贴链接",
  },
  save: {
    title: "粘贴链接",
    inputLabel: "链接",
    placeholder: "粘贴 B站 / YouTube / 网页链接",
    readClipboard: "读取剪贴板",
    notALink: "这看起来不是链接",
    notALinkQuestion: "这看起来不是链接，要存成笔记吗？",
    saveAsNote: "改为保存为笔记",
    alreadySaved: "已在收藏里",
    saveFailed: "没存上（E_DB）· 重试",
    clipboardEmpty: "剪贴板里没有链接",
    offlineBanner: "离线 · 仍可本地保存",
  },
  bilibili: {
    title: "B站",
    row: {
      label: "导入收藏夹",
      description: "粘贴收藏夹链接，公开收藏夹无需登录",
      valueUnknown: "读取中…",
      valueConnected: "已连接",
      valueExpired: "已过期",
      valueDisconnected: "无需登录",
    },
    account: {
      section: "账号",
      loginStatus: "登录状态",
      unknown: "读取中…",
      connected: "已连接",
      connectedAs: (name: string) => "已连接 · " + name,
      expired: "已过期",
      disconnected: "未连接",
      nickname: "昵称",
      uid: "UID",
      notFetched: "未获取",
      unknownValue: "未知",
      connectedHint: "公开收藏夹无需登录；扫码登录只用于读取私有收藏夹。",
      disconnectedHint: "公开收藏夹无需登录。只有私有收藏夹才需要扫码。",
      expiredHint: "登录已过期。私有收藏夹需要重新扫码；公开收藏夹仍可直接导入。",
      checking: "正在检查登录状态…",
      readFailed: "读取登录状态失败",
    },
    importEntry: {
      section: "导入",
      label: "导入收藏夹",
      value: "粘贴链接",
      description: "公开收藏夹无需登录，粘贴链接即可读取",
      running: "导入进行中",
      paused: "导入已暂停",
      runningDescription: "离开页面也会继续导入",
      pausedDescription: "可以从上次的页码继续",
      viewResult: "查看结果",
    },
    advanced: {
      title: "高级",
      login: "扫码登录",
      loginDescription: "仅私有收藏夹需要；公开收藏夹无需登录",
      folders: "从账号选择收藏夹",
      foldersDescription: "读取已登录账号里的收藏夹列表",
      logout: "退出登录",
    },
    logout: {
      title: "退出 B站 登录？",
      body: "只删除本机保存的登录凭据，已导入的收藏不会被删除。",
      action: "退出登录",
      done: "已退出 B站 登录",
      failed: "退出登录失败 · 重试",
    },
    notes: {
      title: "导入说明",
      readOnly: "只读导入：不会修改、取消或删除你在 B站 的收藏夹。",
      credentials: "登录凭据只保存在这台手机的安全存储里，不会出现在备份、日志或导出文件中。",
      item: "每条收藏会保留标题、封面、简介和 UP 主。",
      category: "条目直接进入「B站」平台分类，并排队生成 AI 摘要（不重复请求视频详情）。",
      pacing: "B站 会对短时间内的大量请求限流，导入会自动放慢；中途可以离开。",
    },
    linkImport: {
      title: "导入收藏夹",
      stepPaste: "第一步 · 粘贴链接",
      inputLabel: "收藏夹链接",
      placeholder: "https://space.bilibili.com/…/favlist?fid=…",
      inputHint: "支持收藏夹链接、b23.tv 短链，或直接输入收藏夹 ID",
      read: "读取收藏夹",
      reading: "正在读取收藏夹…",
      stepConfirm: "第二步 · 确认导入",
      untitledFolder: "B站 收藏夹",
      count: (count: number) => "共 " + String(count) + " 条",
      countAtLeast: (count: number) => "已读取前 " + String(count) + " 条",
      publicBadge: "公开收藏夹 · 无需登录",
      privateBadge: "私有收藏夹 · 使用已登录账号读取",
      previewHint: "这里只读取标题和条数，还没有写入任何内容。",
      startHint: "确认后开始导入；每页之间会自动停顿 1.5 秒。",
      confirm: (count: number) => "确认导入（" + String(count) + " 条）",
      otherLink: "换一个链接",
      emptyTitle: "这个收藏夹是空的",
      emptyBody: "在 B站 里往这个收藏夹添加视频后，再来导入。",
      errorNotFolder: "这看起来不是收藏夹链接",
      errorVideo: "这是视频链接，不是收藏夹",
      errorNetwork: "网络异常，没能读取这个链接，请检查网络后重试",
      errorRateLimited: "B站 正在限流，请几分钟后再试",
      errorGeneric: "读取收藏夹失败",
      errorPrivateTitle: "这个收藏夹不是公开的",
      errorPrivateBody: "只有公开收藏夹才能直接读取，不需要登录。",
      errorPrivateHowToTitle: "去 B站 设为公开",
      errorPrivateHowTo:
        "B站 App → 我的 → 收藏夹 → 打开这个收藏夹 → 右上角「…」→ 设为公开，然后回来重新读取。",
      retry: "重新读取",
      offline: "离线，联网后才能读取收藏夹。",
    },
    progress: {
      title: "导入收藏夹",
      doneTitle: "导入完成",
      pausedTitle: "导入已暂停",
      running: "正在导入",
      progress: (processed: number, total: number) =>
        "已导入 " + String(processed) + " / 共 " + String(total),
      page: (page: number) => "第 " + String(page) + " 页 · 每页之间自动停顿 1.5 秒",
      leaveHint: "可以离开此页，导入会在后台继续；下次回到这里能看到最新进度。",
      stop: "停止导入",
      stopping: "正在停止…",
      pauseTitleRateLimited: "平台限流中，已暂停",
      pauseTitlePrivate: "这个收藏夹不是公开的",
      pauseTitleUnauthorized: "需要登录",
      pauseTitleNetwork: "网络异常，已暂停",
      pauseTitleFailed: "导入出错，已暂停",
      pauseHintRateLimited: "B站 需要慢一点，稍等几分钟后继续即可。",
      pauseHintPrivate:
        "把它设为公开后继续；私有收藏夹也可以在「高级」里扫码登录后读取。已导入的条目不会重复。",
      pauseHintUnauthorized: "这个收藏夹不是公开的，扫码登录后可以继续导入。已导入的条目不会重复。",
      pauseHintNetwork: "检查网络后继续，已导入的条目不会重复。",
      pauseHintFailed: "可以继续或重新选择收藏夹。",
      processed: (processed: number, total: number) =>
        "已处理 " + String(processed) + " / 共 " + String(total),
      loginAgain: "重新扫码登录",
      continueAfterLogin: "登录后继续导入",
      privateLoginAction: "扫码登录后读取私有收藏夹",
      continueImport: "继续导入",
      offlineContinue: "离线，无法继续",
      chooseAgain: "换一个收藏夹",
      cancelledTitle: "已停止导入",
      cancelledBody: "已导入的条目都已保存，可以随时继续。",
      counts: {
        succeeded: "成功",
        duplicated: "已存在",
        invalid: "失效",
        failed: "失败",
      },
      failedList: (count: number) => "失败清单（" + String(count) + "）",
      retryFailed: (count: number) => "重试失败项（" + String(count) + "）",
      doneBody: (processed: number, invalid: number) =>
        "处理了 " + String(processed) + " 条，其中 " + String(invalid) + " 条已失效。",
      categoryTitle: "加入我的分类",
      categoryBody:
        "「我的分类」在 M2 开放，届时可以一次把这批条目放进去。现在它们都在平台分类「B站」下。",
      categoryButton: "选择分类（M2 开放）",
      aiHint: "AI 摘要会在后台继续生成，可以回到首页查看。",
      retryHint: "重试只会补上失败项，已成功的条目不会重复。",
      done: "完成",
      again: "再导一次",
      noRunTitle: "没有正在进行的导入",
      noRunBody: "先粘贴一个收藏夹链接，再开始导入。",
      noRunAction: "导入收藏夹",
      resumeHint: "继续会从上次完成的页码之后开始；已导入的条目不会重复。",
    },
    login: {
      advancedHint: "仅私有收藏夹需要登录。公开收藏夹直接在「导入收藏夹」里粘贴链接即可。",
    },
  },
  settings: {
    readFailedRetry: "读取失败 · 重试",
    interaction: "交互",
    haptics: "触感反馈",
    hapticsDescription: "关闭后按键、保存与删除都不再振动",
    hapticsSaveFailed: "触感设置没保存成功",
    localOnly: "数据只存在这台手机上。",
    imagesExcluded: "图片不包含在本次备份中。",
    export: {
      label: "导出备份（JSON）",
      emptyHint: "当前没有条目，会导出一个空备份",
      busy: "正在导出…",
      progress: (written: number, total: number) => `正在导出 ${written}/${total} 条`,
      done: (count: number, path: string) => `已导出 ${count} 条 · ${path}`,
      exportedTo: (path: string) => `已导出到 ${path}`,
      cancelled: "已取消导出",
      failed: "导出失败 · 空间不足？",
    },
  },
};

export type Copy = typeof zh;

const en: Copy = {
  common: {
    cancel: "Cancel",
    save: "Save",
    saving: "Saving",
    retry: "Retry",
    viewItem: "View it",
    close: "Close",
  },
  platform: {
    bilibili: "Bilibili",
    youtube: "YouTube",
    web: "Web",
    image: "Image",
    note: "Note",
  },
  feed: {
    allPlatforms: "All",
    platformEmptyTitle: "Nothing from this platform yet",
    platformEmptyDescription: "Try another platform, or save one first",
    platformEmptyAction: "Show all",
  },
  fab: {
    label: "Paste a link",
  },
  save: {
    title: "Paste a link",
    inputLabel: "Link",
    placeholder: "Paste a Bilibili / YouTube / web link",
    readClipboard: "Read clipboard",
    notALink: "That does not look like a link",
    notALinkQuestion: "That does not look like a link. Save it as a note?",
    saveAsNote: "Save as note",
    alreadySaved: "Already in your collection",
    saveFailed: "Could not save (E_DB) · Retry",
    clipboardEmpty: "No link in the clipboard",
    offlineBanner: "Offline · still saves locally",
  },
  bilibili: {
    title: "Bilibili",
    row: {
      label: "Import a folder",
      description: "Paste a favorite-folder link; public folders need no sign-in",
      valueUnknown: "Reading…",
      valueConnected: "Connected",
      valueExpired: "Expired",
      valueDisconnected: "No sign-in",
    },
    account: {
      section: "Account",
      loginStatus: "Sign-in status",
      unknown: "Reading…",
      connected: "Connected",
      connectedAs: (name: string) => "Connected · " + name,
      expired: "Expired",
      disconnected: "Not connected",
      nickname: "Nickname",
      uid: "UID",
      notFetched: "Not fetched",
      unknownValue: "Unknown",
      connectedHint: "Public folders need no sign-in; the QR login is only for private folders.",
      disconnectedHint: "Public folders need no sign-in. Only private folders need a QR scan.",
      expiredHint:
        "The session expired. Private folders need a new QR scan; public folders still import directly.",
      checking: "Checking sign-in status…",
      readFailed: "Could not read the sign-in status",
    },
    importEntry: {
      section: "Import",
      label: "Import a folder",
      value: "Paste link",
      description: "Public folders need no sign-in; just paste the link",
      running: "Import in progress",
      paused: "Import paused",
      runningDescription: "It keeps running when you leave this page",
      pausedDescription: "Continue from the last page",
      viewResult: "View result",
    },
    advanced: {
      title: "Advanced",
      login: "Scan to sign in",
      loginDescription: "Only private folders need this; public folders do not",
      folders: "Pick a folder from the account",
      foldersDescription: "Read the folder list of the signed-in account",
      logout: "Sign out",
    },
    logout: {
      title: "Sign out of Bilibili?",
      body: "This only removes the saved session on this phone; imported favorites stay.",
      action: "Sign out",
      done: "Signed out of Bilibili",
      failed: "Sign-out failed · Retry",
    },
    notes: {
      title: "About importing",
      readOnly: "Read-only: nothing in your Bilibili favorites is modified, removed, or deleted.",
      credentials:
        "The session is kept only in this phone's secure storage and never appears in backups, logs, or exports.",
      item: "Each favorite keeps its title, cover, description, and uploader.",
      category:
        "Items land in the Bilibili platform category and queue an AI summary (video details are not fetched again).",
      pacing:
        "Bilibili rate-limits bursts, so the import slows down automatically; you can leave at any time.",
    },
    linkImport: {
      title: "Import a folder",
      stepPaste: "Step 1 · Paste the link",
      inputLabel: "Favorite-folder link",
      placeholder: "https://space.bilibili.com/…/favlist?fid=…",
      inputHint: "Folder links, b23.tv short links, or a bare folder ID",
      read: "Read folder",
      reading: "Reading the folder…",
      stepConfirm: "Step 2 · Confirm import",
      untitledFolder: "Bilibili folder",
      count: (count: number) => String(count) + " items",
      countAtLeast: (count: number) => "First " + String(count) + " items read",
      publicBadge: "Public folder · no sign-in",
      privateBadge: "Private folder · read with the signed-in account",
      previewHint: "This only reads the title and item count; nothing has been saved yet.",
      startHint: "Import starts after you confirm; pages are spaced 1.5 seconds apart.",
      confirm: (count: number) => "Import " + String(count) + " items",
      otherLink: "Use another link",
      emptyTitle: "This folder is empty",
      emptyBody: "Add some videos to it in Bilibili, then come back.",
      errorNotFolder: "That does not look like a favorite-folder link",
      errorVideo: "That is a video link, not a favorite folder",
      errorNetwork: "Network error while reading the link. Check your connection and retry.",
      errorRateLimited: "Bilibili is rate-limiting requests. Try again in a few minutes.",
      errorGeneric: "Could not read the folder",
      errorPrivateTitle: "This folder is not public",
      errorPrivateBody: "Only public folders can be read without signing in.",
      errorPrivateHowToTitle: "Make it public in Bilibili",
      errorPrivateHowTo:
        "Bilibili app → Me → Favorites → open this folder → top-right “…” → Make public, then come back and read it again.",
      retry: "Read again",
      offline: "Offline. Connect to the network to read the folder.",
    },
    progress: {
      title: "Import a folder",
      doneTitle: "Import complete",
      pausedTitle: "Import paused",
      running: "Importing",
      progress: (processed: number, total: number) =>
        "Imported " + String(processed) + " / " + String(total),
      page: (page: number) => "Page " + String(page) + " · pages are spaced 1.5 seconds apart",
      leaveHint:
        "You can leave this page; the import keeps running and the latest progress is here when you return.",
      stop: "Stop import",
      stopping: "Stopping…",
      pauseTitleRateLimited: "Rate-limited, paused",
      pauseTitlePrivate: "This folder is not public",
      pauseTitleUnauthorized: "Sign-in needed",
      pauseTitleNetwork: "Network error, paused",
      pauseTitleFailed: "Import error, paused",
      pauseHintRateLimited: "Bilibili needs a slower pace. Wait a few minutes, then continue.",
      pauseHintPrivate:
        "Make it public and continue; private folders also work after the advanced QR sign-in. Imported items are never duplicated.",
      pauseHintUnauthorized:
        "This folder is not public. Sign in with a QR scan to continue. Imported items are never duplicated.",
      pauseHintNetwork: "Check your connection and continue; imported items are never duplicated.",
      pauseHintFailed: "You can continue or pick another folder.",
      processed: (processed: number, total: number) =>
        "Processed " + String(processed) + " / " + String(total),
      loginAgain: "Scan again",
      continueAfterLogin: "Continue after sign-in",
      privateLoginAction: "Scan in to read private folders",
      continueImport: "Continue import",
      offlineContinue: "Offline, cannot continue",
      chooseAgain: "Pick a different folder",
      cancelledTitle: "Import stopped",
      cancelledBody: "Everything imported so far is saved; you can continue later.",
      counts: {
        succeeded: "Imported",
        duplicated: "Already present",
        invalid: "Unavailable",
        failed: "Failed",
      },
      failedList: (count: number) => "Failed items (" + String(count) + ")",
      retryFailed: (count: number) => "Retry failed items (" + String(count) + ")",
      doneBody: (processed: number, invalid: number) =>
        "Processed " + String(processed) + " items, " + String(invalid) + " of them unavailable.",
      categoryTitle: "Add to My categories",
      categoryBody:
        "My categories arrives in M2; then this batch can be added in one step. For now they live in the Bilibili platform category.",
      categoryButton: "Choose a category (M2)",
      aiHint: "AI summaries keep generating in the background; return to the feed to see them.",
      retryHint: "Retry only fills in failed items; successful ones are never duplicated.",
      done: "Done",
      again: "Import again",
      noRunTitle: "No import in progress",
      noRunBody: "Paste a favorite-folder link first.",
      noRunAction: "Import a folder",
      resumeHint:
        "Continuing resumes after the last completed page; imported items are never duplicated.",
    },
    login: {
      advancedHint:
        "Only private folders need a sign-in. For public folders, paste the link under “Import a folder”.",
    },
  },
  settings: {
    readFailedRetry: "Read failed · Retry",
    interaction: "Interaction",
    haptics: "Haptic feedback",
    hapticsDescription: "Turns off vibration for presses, saves and deletes",
    hapticsSaveFailed: "Could not save the haptic preference",
    localOnly: "Data only lives on this phone.",
    imagesExcluded: "Images are not included in this backup.",
    export: {
      label: "Export backup (JSON)",
      emptyHint: "No items yet - this exports an empty backup",
      busy: "Exporting…",
      progress: (written, total) => `Exporting ${written}/${total} items`,
      done: (count, path) => `Exported ${count} items · ${path}`,
      exportedTo: (path) => `Saved to ${path}`,
      cancelled: "Export cancelled",
      failed: "Export failed · out of space?",
    },
  },
};

export const copy: Record<Locale, Copy> = { zh, en };

/**
 * M1 ships Chinese only. Flip this to the device locale once step 2 above is
 * done; nothing else reads the locale yet.
 */
export const locale: Locale = "zh";

/** Active locale dictionary. */
export const t: Copy = copy[locale];
