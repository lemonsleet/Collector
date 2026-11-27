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
