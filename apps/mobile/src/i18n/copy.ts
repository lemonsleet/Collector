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

import { getLocales } from "expo-localization";

export type Locale = "zh" | "en";

/**
 * The stored language preference: "system" follows the phone, the other two pin it.
 *
 * Distinct from `Locale` because "follow the system" is a real choice the user can
 * make and return to, not a missing value.
 */
export type LocalePreference = "system" | Locale;

/** Two-digit zero padding for the zh date format. */
function pad2(value: number): string {
  return value < 10 ? "0" + value : String(value);
}

/** Short month names for the en date format; not part of the Copy type. */
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const en = {
  common: {
    cancel: "Cancel",
    save: "Save",
    saving: "Saving",
    retry: "Retry",
    viewItem: "View it",
    close: "Close",
    back: "Back",
    invalid: "Unavailable",
    invalidA11y: "Unavailable, may have been deleted",
    invalidOpenHint: "May have been deleted; you can still try",
    invalidOpenToast: "This item may have been deleted",
    readTotal: (count: number) => "Read " + String(count) + " items",
    untitled: "Untitled",
    qrCode: "QR code",
    qrCodeFailed: "Could not build the QR code. Refresh and try again.",
    dismissA11y: "Dismiss",
    gotIt: "Got it",
    busyLabel: (label: string) => label + ", working",
    confirm: "Confirm",
    confirmCount: (n: number) => "Add " + String(n) + " items",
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
    foldersSection: "My categories",
    filterSummary: (labels: readonly string[], count: number) =>
      labels.join(" · ") + " · " + String(count) + " items",
    clearFilters: "Clear filters",
    noMore: "No more items",
    loadMoreFailed: "Couldn't load · Retry",
    loadingMore: "Loading more",
    loadFailedRetry: "Load failed, retry",
    searchPlaceholder: "Search titles, summaries, notes",
    searchA11y: "Search",
    searchWithQuery: (query: string) => "Search: " + query,
    searchHint: "Search titles, summaries and notes",
    searchKeywordA11y: "Search keywords",
    clearSearchA11y: "Clear search",
    platformFilterA11y: "Platform filter",
    expandJobs: "Show background progress",
    collapseJobs: "Hide background progress",
    emptyA11y: "Your collection is empty",
    // Not "saved": 收藏 now means the star (owner, 2026-11-29), and this line
    // counts the whole collection.
    countLine: (n: number, when: string) => String(n) + " items · latest " + when,
    searchRecent: (n: number) => String(n) + " latest",
    shortQueryHint: "Short words match titles, summaries and notes only",
    pendingLeft: (n: number) => String(n) + " more not organized yet",
    pendingSearchHint: (n: number) =>
      String(n) + " items are not organized yet, so their summaries are not searchable",
    noResultsFor: (q: string) => "No results for " + q,
    tryShorter: "Try a shorter word",
    viewRecent: (n: number) => "See the latest " + String(n),
    tagsA11y: (joined: string) => "Tags: " + joined,
    moreTags: (n: number) => "+" + String(n),
    emptyTitle: "Nothing saved yet",
    emptyDescription: "Share from Bilibili / YouTube and pick Collector",
    shareHelpLabel: "Not in the share sheet?",
    shareHelpBody:
      "Share from Bilibili / YouTube / Chrome and pick Collector.\nSwipe the share sheet to reach its other pages.\nYou can also tap + at the bottom right and paste the link.",
    loadingA11y: "Loading",
    searching: "Searching",
    cancelSearchA11y: "Cancel search",
    settingsA11y: "Settings",
    offlinePending: (n: number) => "Offline · " + String(n) + " to organize",
    offlineBrowsable: "Offline · browsing works as usual",
    jobsRunning: (n: number) => "Organizing " + String(n) + " items",
    jobsPending: (n: number) => String(n) + " waiting",
    jobsFailed: (n: number) => String(n) + " failed",
    searchErrorTitle: "Search is unavailable right now",
    searchErrorReason: "Local data is not responding",
    emptySearchA11y: "No search results",
    switchToGrid: "Switch to grid",
    switchToList: "Switch to list",
  },
  time: {
    minutesAgo: (n: number) => String(n) + " min ago",
    hoursAgo: (n: number) => String(n) + (n === 1 ? " hour ago" : " hours ago"),
    daysAgo: (n: number) => String(n) + (n === 1 ? " day ago" : " days ago"),
    date: (year: number, month: number, day: number) =>
      MONTHS[month - 1] + " " + String(day) + ", " + String(year),
  },
  item: {
    stateEnriching: "Organizing",
    stateSummaryHigh: "Has a summary",
    stateSummaryLow: "AI guess",
    stateUnorganized: "Unorganized",
    stateTitleOnly: "Unavailable",
    summaryPending: "Generating summary",
    summaryFailedRetry: "Couldn't fetch · Retry",
    configureAi: "Set up AI",
    confidenceLowA11y: "AI guess, the summary has thin evidence",
    a11y: (title: string, platform: string, savedAt: string, state: string, invalid: boolean) =>
      [title, platform, savedAt, state, ...(invalid ? ["unavailable"] : [])].join(", "),
    deleted: "Deleted",
    undo: "Undo",
    deleteFailed: "Could not delete it",
    linkCopied: "Link copied",
    openFailed: "Could not open this link",
    enrichFailed: "Could not organize it",
    offlinePending: (n: number) => "Offline · " + String(n) + " to organize",
    offlineDetailBanner: "Offline · browsing and notes still work",
    notFoundTitle: "This item was deleted",
    notFoundReason: "It may have been deleted, or the link no longer works",
    viewCoverA11y: "View full image",
    summarySection: "AI summary",
    descriptionSection: "Description",
    summaryConfigureAi: "Set up AI to generate summaries",
    configureAction: "Set up",
    summaryEmpty: "No summary yet",
    summaryFailedHint: "Organizing failed; you can retry",
    summaryNotReady: "No summary generated yet",
    collapse: "Show less",
    expand: "Show more",
    youtubeGoneHint: "It may be deleted or private on the platform",
    offlineOpenHint: "Offline; connect to open it",
    retrying: "Retrying",
    retryEnrich: "Retry organizing",
    copyLink: "Copy link",
    deleteAction: "Delete",
    deleteUndoHint: "You can undo within 5 seconds.",
    offlineRetryHint: "Offline; connect to retry organizing",
    closeCoverA11y: "Close image",
    openOnBilibili: "Watch on Bilibili",
    openOnYoutube: "Watch on YouTube",
    openWeb: "Open web page",
    openOriginal: "Open original",
    notesSection: "Notes",
    notesPlaceholder: "Add a note about this",
    notesSaved: "Saved",
    notesUnsavedRetry: "Not saved · Retry",
    archived: "Archived",
    unarchived: "Unarchived",
    archiveFailed: "Could not archive it",
    toolOpen: "Open",
    toolCopy: "Copy link",
    toolArchive: "Archive",
    toolUnarchive: "Unarchive",
    toolEdit: "Edit",
    toolSave: "Save",
    toolUnsave: "Unsave",
  },
  detail: {
    keyPlaceholder: "Paste the key",
    keyConfiguredPlaceholder: "Configured; paste a new key to replace it",
    keyA11y: "API key",
    keyHint: "The key is kept only in this phone's secure storage",
    showKeyA11y: "Show key",
    hideKeyA11y: "Hide key",
  },
  errors: {
    details: "Details",
    dbTitle: "Cannot open your data",
    dbReason: "The local database is not responding",
  },
  selection: {
    enter: "Select",
    exit: "Cancel",
    count: (count: number) => String(count) + " selected",
    selectAll: "Select all",
    clearAll: "Clear",
    addAction: "Add to category",
    addCount: (count: number) => "Add to category (" + String(count) + ")",
    added: (count: number) => "Added " + String(count) + " items to a category",
    pickOne: "Pick a category first",
    hint: "Long-press to select several items, then add them together",
  },
  folders: {
    title: "My categories",
    manageAction: "Manage categories",
    newAction: "New category",
    newChip: "＋ New",
    all: "All",
    filterChip: (name: string, count: number) => name + " " + String(count),
    chipAccessibility: (name: string, count: number) => name + ", " + String(count) + " items",
    summaryCount: (count: number) => String(count) + " items",
    filteredEmptyTitle: "Nothing matches these filters yet",
    filteredEmptyDescription: (labels: readonly string[]) =>
      labels.join(" · ") + " has nothing yet. Try another category.",
    emptyTitle: "No categories yet",
    emptyDescription: "Group your collection your way; one item can sit in several categories.",
    emptyAction: "New category",
    pickerEmptyHint: "No categories yet. Create one first.",
    nameLabel: "Category name",
    namePlaceholder: "e.g. AI study",
    createTitle: "New category",
    renameTitle: "Rename category",
    createSubmit: "Create",
    renameSubmit: "Save",
    nameErrorEmpty: "The name cannot be empty",
    nameErrorTooLong: "At most 40 characters",
    nameErrorDuplicate: "A category with this name already exists",
    nameErrorUnknown: "That name cannot be used",
    created: "Category created",
    renamed: "Category renamed",
    createFailed: "Could not create · Retry",
    renameFailed: "Could not rename · Retry",
    deleteTitle: "Delete this category?",
    deleteBody: (name: string, count: number) =>
      "Deleting “" +
      name +
      "” keeps its " +
      String(count) +
      " items — they are only removed from this category.",
    deleteAction: "Delete",
    deleted: "Category deleted",
    deleteFailed: "Could not delete · Retry",
    removeTitle: "Remove from category?",
    removeBody: (name: string) => "Remove this item from “" + name + "”? The item itself stays.",
    removeAction: "Remove",
    removed: "Removed",
    removeFailed: "Could not remove · Retry",
    addAction: "Add to category",
    addTitle: "Add to My categories",
    addHint: "Pick several categories at once; the item is not copied.",
    addConfirm: "Save",
    addFailed: "Could not save",
    added: (count: number) => "Added to " + String(count) + " categories",
    notInFolder: "Not in a category",
    folderEmptyTitle: "This category is still empty",
    folderEmptyDescription: "Open an item from the feed to add it here.",
    folderEmptyAction: "Browse the feed",
    countLabel: (count: number) => String(count) + " items",
    categoryCount: (count: number) => String(count) + " categories",
    detailCount: (count: number) => String(count) + " items",
    loadFailed: "Could not read categories",
    loadFailedBody: "The local database did not respond",
    notFoundTitle: "This category is gone",
    notFoundBody: "It may have been deleted elsewhere; its items are still in your collection.",
    dialogHint: "One item can sit in several categories; deleting a category keeps the items.",
    pickTitle: "Choose categories",
    pickNew: "＋ New category",
    pickConfirm: "Add",
    batchAdded: (count: number) => "Added " + String(count) + " items",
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
    saved: "Saved",
    savedAsNote: "Link not recognized, saved as a note",
    savedFirstImage: "Saved the first image; the rest were skipped",
    saveFailedShort: "Couldn't save",
    fileUnsupported: "This file cannot be saved",
  },
  settings: {
    title: "Settings",
    accountSection: "Account",
    aiSection: "AI",
    aiProviderRow: "AI provider",
    aiValueReadFailed: "Could not read",
    aiValueReading: "Reading…",
    aiValueConfigured: "Set up",
    aiValueUnconfigured: "Not set up",
    sendToProvider: "Send content to the AI provider",
    sendToProviderDescription: "Titles and descriptions go to the provider to build summaries",
    sendToProviderHint: "When off, items are only saved, never summarized.",
    sendToggleSaveFailed: "Could not save",
    aboutSection: "About",
    dataSection: "Data",
    storageRow: "Storage used",
    privacyTitle: "Privacy",
    privacyBodyLocal: "Your items, summaries and notes stay on this phone; nothing is uploaded.",
    privacyBodyAi:
      "With AI set up, new items send their title and description to your provider for a summary; you can turn that off above at any time.",
    privacyBodyKey:
      "The key lives only in this phone's secure storage; it is never in a backup and never shown on any screen.",
    shareTitle: "No Collector in the share sheet?",
    shareBodyOpen: "Tap Share in Bilibili / YouTube / Chrome and pick Collector.",
    shareBodySwipe: "Swipe the system share sheet to see more apps.",
    shareBodyPaste: "Or go back to the feed and tap + to paste a link.",
    versionRow: "Version",
    readFailedRetry: "Read failed · Retry",
    interaction: "Interaction",
    haptics: "Haptic feedback",
    hapticsDescription: "Turns off vibration for presses, saves and deletes",
    hapticsSaveFailed: "Could not save the haptic preference",
    theme: "Theme",
    themeDescription: "On System, the app follows the phone's dark mode automatically",
    themeSystem: "System",
    themeLight: "Light",
    themeDark: "Dark",
    themeSaveFailed: "Could not save the theme preference",
    localOnly: "Data only lives on this phone.",
    imagesExcluded: "Images are not included in this backup.",
    export: {
      label: "Export backup (JSON)",
      emptyHint: "No items yet - this exports an empty backup",
      busy: "Exporting…",
      progress: (written: number, total: number) => `Exporting ${written}/${total} items`,
      done: (count: number, path: string) => `Exported ${count} items · ${path}`,
      exportedTo: (path: string) => `Saved to ${path}`,
      cancelled: "Export cancelled",
      failed: "Export failed · out of space?",
    },
    organizeSection: "Organizing",
    autoOrganize: "Auto-organize",
    autoOrganizeDescription: "Summarize automatically after saving",
    autoOrganizeHint: "When off, items are saved without a summary.",
    autoOrganizeNoKey:
      "This build has no AI key, so items are saved without a summary. Ask for a build with the key to turn this on.",
    autoOrganizeSaveFailed: "Could not save the setting",
    languageSection: "Language",
    languageRow: "Language",
    languageZh: "中文",
    languageEn: "English",
    languageHint: "Takes effect at once. Follow the phone keeps the app in your system language.",
    languageSystem: "Follow the phone",
    languageSystemValue: (language: string): string => "Follow the phone (" + language + ")",
    languageSaveFailed: "Could not save the language",
  },
  ai: {
    title: "AI settings",
    providerSection: "Provider",
    providerRow: "Provider",
    keyRow: "Key",
    keyConfigured: "Set up",
    keyUnconfigured: "Not set up",
    keySection: "API key",
    keyHint: "Summaries send the item's title and description to this provider.",
    testConnection: "Test",
    testing: "Testing",
    offlineTestHint: "Offline. Connect to test.",
    testPassed: "Connection works",
    saveFailed: "Save failed · Retry",
    advanced: "Advanced",
    modelRow: "Model name",
    modelHelper: "Leave empty for the default model",
    keySaved: "Key saved",
    keySaveFailed: "Could not save the key",
    error401: "Invalid key · check you copied all of it",
    error402: "Out of credit · top up the provider account",
    error429: "Too many requests · wait a moment",
    errorTimeout: "Timed out · check your connection",
    errorNetwork: "Cannot connect · check the network or Base URL",
  },
  archive: {
    emptyTitle: "Nothing archived",
    emptyDescription: "Tap Archive on an item and it moves here.",
    emptyAction: "Back to the feed",
  },
  categories: {
    title: "Categories",
    systemSection: "System",
    userSection: "My categories",
    saved: "Starred",
    archived: "Archived",
    count: (n: number) => String(n) + " items",
    emptyUserTitle: "No categories yet",
    emptyUserDescription: "Organize your items your own way; nesting is unlimited.",
    newAction: "New category",
    newChildAction: "New subcategory",
    newChildTitle: "New subcategory",
    createTitle: "New category",
    created: "Created",
    renameAction: "Rename",
    renameTitle: "Rename category",
    renamed: "Renamed",
    moveAction: "Move",
    moveTitle: "Move to",
    moveRoot: "Move to top level",
    moved: "Moved",
    moveFailed: "Could not move it",
    deleteAction: "Delete",
    deleteTitle: "Delete category",
    deleteBody: (name: string, count?: number) =>
      "Delete \u201c" +
      name +
      "\u201d? " +
      (count === undefined
        ? "You can undo within 5 seconds."
        : "The " + String(count) + " items inside will not be deleted."),
    deleteHint: "Only the category goes away; its items become uncategorized.",
    deleted: "Deleted",
    deleteFailed: "Could not delete it",
    expandA11y: (name: string) => "Expand " + name,
    collapseA11y: (name: string) => "Collapse " + name,
    rowActionsA11y: (name: string) => "Actions for " + name,
    changeIconA11y: (name: string) => "Change the icon of " + name,
    changeIconAction: "Change icon",
    iconSaveFailed: "Could not save the icon",
    exportSection: "Export",
  },
  tags: {
    title: "Tags",
    newAction: "New tag",
    createTitle: "New tag",
    created: "Created",
    nameLabel: "Name",
    namePlaceholder: "Name this tag",
    createSubmit: "Create",
    renameTitle: "Rename tag",
    renamed: "Renamed",
    deleteAction: "Delete",
    deleteTitle: "Delete tag",
    deleteBody: (name: string, count: number) =>
      "Delete \u201c" + name + "\u201d? The " + String(count) + " items will not be deleted.",
    deleted: "Deleted",
    deleteFailed: "Could not delete it",
    emptyTitle: "No tags yet",
    emptyDescription: "Tags are lighter than categories; one item can have several.",
    emptyAction: "New tag",
    loadFailed: "Could not load tags",
    count: (n: number) => String(n) + " items",
    rowHint: "Tap to see the items with this tag",
    searchPlaceholder: "Search tags",
    noMatch: (q: string) => "No tags match " + q,
    rowA11y: (name: string, count: number) => name + ", " + String(count) + " items",
    rowActionsA11y: (name: string) => "Actions for " + name,
    nameErrorEmpty: "The name cannot be empty",
    nameErrorTooLong: "That name is too long",
    nameErrorDuplicate: "A tag with that name already exists",
    nameErrorNotFound: "That tag no longer exists",
    nameErrorUnknown: "That did not work",
    pickTitle: "Choose tags",
    pickConfirm: "Save",
    pickNew: "New tag",
    pickerEmptyHint: "No tags yet; create one first.",
    notFoundTitle: "That tag no longer exists",
    notFoundBody: "It may have been deleted.",
    emptyItemsTitle: "Nothing with this tag yet",
    emptyItemsDescription: "Add this tag from an item\u2019s edit screen.",
    emptyItemsAction: "Back to saved",
  },
  edit: {
    title: "Edit",
    titleSection: "Title",
    titlePlaceholder: "Give this item a title",
    titleSaveFailed: "Could not save the title",
    organizeSection: "Organize",
    resummarize: "Summarize again",
    resummarizing: "Summarizing\u2026",
    resummarized: "Summary regenerated",
    resummarizeFailed: "Summarizing failed; try later",
    resummarizeUnavailable: "Turn on auto-organize in settings first",
    tagsRow: "Tags",
    noTags: "No tags yet",
    tagsSaved: "Tags saved",
    tagsSaveFailed: "Could not save tags",
    stateSection: "State",
    archiveToggle: "Archive",
    archiveToggleDescription: "Archived items leave the feed but stay under Categories",
    favoriteDescription: "Mark it as one you picked, without changing where it shows up",
    deleteAction: "Delete item",
    deleteTitle: "Delete item",
    deleteBody: "You can undo within 5 seconds; after that it is gone.",
    deleteHint: "You can undo within 5 seconds.",
  },
  tabs: {
    home: "Home",
    categories: "Categories",
    tags: "Tags",
    settings: "Settings",
  },
  menu: {
    title: "More",
    unsave: "Unsave",
    favorite: "Save to favourites",
    unfavorite: "Remove from favourites",
    favorited: "Saved to favourites",
    favoriteDone: "Saved to favourites",
    unfavoriteDone: "Removed from favourites",
    favoriteFailed: "Could not save the star",
    unfavoriteFailed: "Could not remove the star",
    save: "Save",
    archive: "Archive",
    editTags: "Edit tags",
    moveToCategory: "Move to category",
    moved: (n: number) => "Filed in " + String(n) + " categories",
    moveFailed: "Could not file it",
    copyLink: "Copy link",
    copied: "Link copied",
    copyFailed: "Could not copy the link",
    done: "Done",
  },
  icons: {
    title: "Choose an icon",
    searchPlaceholder: "Search icons",
    noResults: (q: string) => "No icons match " + q,
    common: "Common",
    all: "All",
    savedHint:
      "The icon is saved with the category, so it follows the folder everywhere it appears.",
    reset: "Use the default icon",
  },

  browse: {
    count: (n: number) => String(n) + " items",
    addFromAll: "Add from all items",
    addFromAllHint: "Pick items from the whole list and file them here.",
    addFromAllEmpty: "No items left to add",
    addFromAllEmptyHint: "Everything in the list is already in this category.",
    addFromAllFailed: "Could not add the items",
    addFromAllDone: (n: number) => "Added " + String(n) + " items",
    pickOne: "Pick at least one item",
  },
};

export type Copy = typeof en;

const zh: Copy = {
  common: {
    cancel: "取消",
    save: "保存",
    saving: "保存中",
    retry: "重试",
    viewItem: "查看那条",
    close: "关闭",
    back: "返回",
    invalid: "已失效",
    invalidA11y: "已失效，内容可能已删除",
    invalidOpenHint: "内容可能已删除，仍可尝试打开",
    invalidOpenToast: "内容可能已删除",
    readTotal: (count: number) => "共读取 " + String(count) + " 条",
    untitled: "无标题",
    qrCode: "二维码",
    qrCodeFailed: "二维码生成失败，请刷新重试",
    dismissA11y: "关闭提示",
    gotIt: "知道了",
    busyLabel: (label: string) => label + "，处理中",
    confirm: "确认",
    confirmCount: (n: number) => "添加 " + String(n) + " 条",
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
    foldersSection: "我的分类",
    filterSummary: (labels: readonly string[], count: number) =>
      labels.join(" · ") + " · " + String(count) + " 条",
    clearFilters: "清除筛选",
    noMore: "没有更多了",
    loadMoreFailed: "加载失败 · 重试",
    loadingMore: "正在加载更多",
    loadFailedRetry: "加载失败，重试",
    searchPlaceholder: "搜索标题、摘要、备注",
    searchA11y: "搜索",
    searchWithQuery: (query: string) => "搜索：" + query,
    searchHint: "搜索标题、摘要和备注",
    searchKeywordA11y: "搜索关键词",
    clearSearchA11y: "清除搜索词",
    platformFilterA11y: "平台筛选",
    expandJobs: "展开整理进度",
    collapseJobs: "收起整理进度",
    emptyA11y: "收藏为空",
    countLine: (n: number, when: string) => "共 " + String(n) + " 条 · 最近 " + when,
    searchRecent: (n: number) => "最近 " + String(n) + " 条",
    shortQueryHint: "短词只搜标题、摘要和备注",
    pendingLeft: (n: number) => "还有 " + String(n) + " 条未整理",
    pendingSearchHint: (n: number) => "还有 " + String(n) + " 条还没整理，摘要暂时搜不到",
    noResultsFor: (q: string) => "没有找到「" + q + "」",
    tryShorter: "试试更短的词",
    viewRecent: (n: number) => "看看最近 " + String(n) + " 条",
    tagsA11y: (joined: string) => "标签：" + joined,
    moreTags: (n: number) => "+" + String(n),
    emptyTitle: "还没有收藏",
    emptyDescription: "在 B站 / YouTube 点分享，选 Collector",
    shareHelpLabel: "分享面板里没有？",
    shareHelpBody:
      "在 B站 / YouTube / Chrome 里点分享，找到 Collector。\n系统分享面板可以左右滑动换页。\n也可以点右下角 + 直接粘贴链接。",
    loadingA11y: "正在加载",
    searching: "正在搜索",
    cancelSearchA11y: "取消搜索",
    settingsA11y: "设置",
    offlinePending: (n: number) => "离线 · " + String(n) + " 条待整理",
    offlineBrowsable: "离线 · 收藏和浏览都正常",
    jobsRunning: (n: number) => String(n) + " 条整理中",
    jobsPending: (n: number) => "待处理 " + String(n) + " 条",
    jobsFailed: (n: number) => "失败 " + String(n) + " 条",
    searchErrorTitle: "搜索暂时不可用",
    searchErrorReason: "本地数据没有响应",
    emptySearchA11y: "没有搜索结果",
    switchToGrid: "切换为两栏",
    switchToList: "切换为列表",
  },
  time: {
    minutesAgo: (n: number) => String(n) + " 分钟前",
    hoursAgo: (n: number) => String(n) + " 小时前",
    daysAgo: (n: number) => String(n) + " 天前",
    date: (year: number, month: number, day: number) =>
      String(year) + "-" + pad2(month) + "-" + pad2(day),
  },
  item: {
    stateEnriching: "整理中",
    stateSummaryHigh: "有摘要",
    stateSummaryLow: "AI 推测",
    stateUnorganized: "未整理",
    stateTitleOnly: "无法获取",
    summaryPending: "正在生成摘要",
    summaryFailedRetry: "无法获取 · 重试",
    configureAi: "配置 AI",
    confidenceLowA11y: "AI 推测，摘要依据不足",
    a11y: (title: string, platform: string, savedAt: string, state: string, invalid: boolean) =>
      [title, platform, savedAt, state, ...(invalid ? ["已失效"] : [])].join("，"),
    deleted: "已删除",
    undo: "撤销",
    deleteFailed: "没删掉",
    linkCopied: "已复制链接",
    openFailed: "打不开这个链接",
    enrichFailed: "没整理成",
    offlinePending: (n: number) => "离线 · " + String(n) + " 条待整理",
    offlineDetailBanner: "离线 · 浏览和备注正常",
    notFoundTitle: "这条收藏已删除",
    notFoundReason: "可能已被删除或链接已失效",
    viewCoverA11y: "查看大图",
    summarySection: "AI 摘要",
    descriptionSection: "简介",
    summaryConfigureAi: "配置 AI 后自动生成摘要",
    configureAction: "去配置",
    summaryEmpty: "暂无摘要",
    summaryFailedHint: "整理失败，可以重试",
    summaryNotReady: "还没有生成摘要",
    collapse: "收起",
    expand: "展开",
    youtubeGoneHint: "平台可能已删除或设为私密",
    offlineOpenHint: "离线，联网后可打开",
    retrying: "重试中",
    retryEnrich: "重试整理",
    copyLink: "复制链接",
    deleteAction: "删除",
    deleteUndoHint: "删除后 5 秒内可以撤销。",
    offlineRetryHint: "离线，联网后可重试整理",
    closeCoverA11y: "关闭图片",
    openOnBilibili: "去 B站 观看",
    openOnYoutube: "去 YouTube 观看",
    openWeb: "打开网页",
    openOriginal: "打开原文",
    notesSection: "备注",
    notesPlaceholder: "补一句这是什么",
    notesSaved: "已保存",
    notesUnsavedRetry: "未保存 · 重试",
    archived: "已归档",
    unarchived: "已取消归档",
    archiveFailed: "归档没成功",
    toolOpen: "打开原文",
    toolCopy: "复制链接",
    toolArchive: "归档",
    toolUnarchive: "取消归档",
    toolEdit: "编辑",
    toolSave: "收藏",
    toolUnsave: "取消收藏",
  },
  detail: {
    keyPlaceholder: "粘贴 Key",
    keyConfiguredPlaceholder: "已配置，如需更换请输入新 Key",
    keyA11y: "API Key",
    keyHint: "密钥只保存在这台手机的安全存储里",
    showKeyA11y: "显示密钥",
    hideKeyA11y: "隐藏密钥",
  },
  errors: {
    details: "详细信息",
    dbTitle: "数据打不开",
    dbReason: "本地数据库没有响应",
  },
  selection: {
    enter: "选择",
    exit: "取消",
    count: (count: number) => "已选 " + String(count) + " 条",
    selectAll: "全选",
    clearAll: "清空",
    addAction: "加入分类",
    addCount: (count: number) => "加入分类（" + String(count) + "）",
    added: (count: number) => "已把 " + String(count) + " 条加入分类",
    pickOne: "先选一个分类",
    hint: "长按内容可多选，批量加入分类",
  },
  folders: {
    title: "我的分类",
    manageAction: "管理分类",
    newAction: "新建分类",
    newChip: "＋ 新建",
    all: "全部",
    filterChip: (name: string, count: number) => name + " " + String(count),
    chipAccessibility: (name: string, count: number) => name + "，" + String(count) + " 条",
    summaryCount: (count: number) => String(count) + " 条",
    filteredEmptyTitle: "这个筛选下还没有内容",
    filteredEmptyDescription: (labels: readonly string[]) =>
      labels.join(" · ") + " 里没有内容，换个分类看看。",
    emptyTitle: "还没有分类",
    emptyDescription: "把收藏按自己的方式分组；一条内容可以进多个分类。",
    emptyAction: "新建分类",
    pickerEmptyHint: "还没有分类，先新建一个。",
    nameLabel: "分类名称",
    namePlaceholder: "例如：AI学习",
    createTitle: "新建分类",
    renameTitle: "重命名分类",
    createSubmit: "创建",
    renameSubmit: "保存",
    nameErrorEmpty: "名称不能为空",
    nameErrorTooLong: "名称最多 40 个字",
    nameErrorDuplicate: "已有同名分类",
    nameErrorUnknown: "这个名称不能用",
    created: "已创建分类",
    renamed: "已重命名",
    createFailed: "没建成 · 重试",
    renameFailed: "没改成 · 重试",
    deleteTitle: "删除分类？",
    deleteBody: (name: string, count: number) =>
      "删除「" +
      name +
      "」后，里面的 " +
      String(count) +
      " 条内容不会被删除，只是不再属于这个分类。",
    deleteAction: "删除",
    deleted: "已删除分类",
    deleteFailed: "没删掉 · 重试",
    removeTitle: "移出分类？",
    removeBody: (name: string) => "把这条内容从「" + name + "」移出？内容本身不会被删除。",
    removeAction: "移出",
    removed: "已移出",
    removeFailed: "没移出 · 重试",
    addAction: "加入分类",
    addTitle: "加入我的分类",
    addHint: "可同时加入多个分类，内容不会被复制。",
    addConfirm: "保存",
    addFailed: "没保存成功",
    added: (count: number) => "已加入 " + String(count) + " 个分类",
    notInFolder: "未加入分类",
    folderEmptyTitle: "这个分类还是空的",
    folderEmptyDescription: "在首页打开一条内容，就能把它加入这个分类。",
    folderEmptyAction: "去首页挑内容",
    countLabel: (count: number) => String(count) + " 条",
    categoryCount: (count: number) => String(count) + " 个",
    detailCount: (count: number) => String(count) + " 条内容",
    loadFailed: "分类读取失败",
    loadFailedBody: "本地数据库没有响应",
    notFoundTitle: "这个分类不在了",
    notFoundBody: "可能已在别处删除；里面的内容还在收藏里。",
    dialogHint: "一条内容可以进多个分类；删分类不会删内容。",
    pickTitle: "选择分类",
    pickNew: "＋ 新建分类",
    pickConfirm: "加入",
    batchAdded: (count: number) => "已把 " + String(count) + " 条加入分类",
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
    saved: "已保存",
    savedAsNote: "未识别链接，已按笔记保存",
    savedFirstImage: "已保存第一张，其余未保存",
    saveFailedShort: "没存上",
    fileUnsupported: "这个文件存不了",
  },
  settings: {
    title: "设置",
    accountSection: "账号",
    aiSection: "AI",
    aiProviderRow: "AI 服务商",
    aiValueReadFailed: "读取失败",
    aiValueReading: "读取中…",
    aiValueConfigured: "已配置",
    aiValueUnconfigured: "未配置",
    sendToProvider: "发送内容到 AI 服务商",
    sendToProviderDescription: "标题与简介会发送到该服务商，用来生成摘要",
    sendToProviderHint: "关闭后只保存，不生成摘要。",
    sendToggleSaveFailed: "没保存成功",
    aboutSection: "关于",
    dataSection: "数据",
    storageRow: "存储占用",
    privacyTitle: "隐私说明",
    privacyBodyLocal: "收藏、摘要和备注只保存在这台手机上，不上传服务器。",
    privacyBodyAi:
      "配置 AI 后，新收藏的标题与简介会发送给你的 AI 服务商来生成摘要；随时可以在上面关掉。",
    privacyBodyKey: "Key 只保存在这台手机的安全存储里，不会写进备份，也不会显示在任何页面。",
    shareTitle: "分享面板里没有 Collector？",
    shareBodyOpen: "在 B站 / YouTube / Chrome 里点分享，找到 Collector。",
    shareBodySwipe: "系统分享面板可以左右滑动换页。",
    shareBodyPaste: "也可以回到首页点右下角 + 直接粘贴链接。",
    versionRow: "版本号",
    readFailedRetry: "读取失败 · 重试",
    interaction: "交互",
    haptics: "触感反馈",
    hapticsDescription: "关闭后按键、保存与删除都不再振动",
    hapticsSaveFailed: "触感设置没保存成功",
    theme: "主题",
    themeDescription: "跟随系统时，手机切换深色模式，App 自动跟着变",
    themeSystem: "跟随系统",
    themeLight: "浅色",
    themeDark: "深色",
    themeSaveFailed: "主题设置没保存成功",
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
    organizeSection: "整理",
    autoOrganize: "自动整理",
    autoOrganizeDescription: "保存后自动生成摘要",
    autoOrganizeHint: "关闭后只保存，不生成摘要。",
    autoOrganizeNoKey: "这个安装包里没有 AI Key，所以只保存、不生成摘要。需要带 Key 的安装包才能开启。",
    autoOrganizeSaveFailed: "设置没保存成功",
    languageSection: "语言",
    languageRow: "语言",
    languageZh: "中文",
    languageEn: "English",
    languageHint: "切换后立即生效。跟随手机时，App 使用系统语言。",
    languageSystem: "跟随手机",
    languageSystemValue: (language: string): string => "跟随手机（" + language + "）",
    languageSaveFailed: "语言没保存",
  },
  ai: {
    title: "AI 配置",
    providerSection: "服务商",
    providerRow: "服务商",
    keyRow: "Key",
    keyConfigured: "已配置",
    keyUnconfigured: "未配置",
    keySection: "API Key",
    keyHint: "摘要会把条目的标题与简介发送到该服务商。",
    testConnection: "测试连接",
    testing: "测试中",
    offlineTestHint: "离线，联网后可测试。",
    testPassed: "连接正常",
    saveFailed: "保存失败 · 重试",
    advanced: "高级",
    modelRow: "模型名",
    modelHelper: "留空用默认模型",
    keySaved: "Key 已保存",
    keySaveFailed: "没存住 Key",
    error401: "Key 无效 · 检查是否复制完整",
    error402: "余额不足 · 该服务商账户需要充值",
    error429: "请求过于频繁 · 等一会儿再试",
    errorTimeout: "连接超时 · 检查网络",
    errorNetwork: "连不上 · 检查网络或 Base URL",
  },
  archive: {
    emptyTitle: "归档是空的",
    emptyDescription: "在内容详情里点「归档」，这条就会移到这里。",
    emptyAction: "回到首页",
  },
  categories: {
    title: "分类",
    systemSection: "系统分类",
    userSection: "我的分类",
    saved: "收藏",
    archived: "归档",
    count: (n: number) => String(n) + " 条",
    emptyUserTitle: "还没有分类",
    emptyUserDescription: "分类按你自己的方式组织收藏，可以无限嵌套。",
    newAction: "新建分类",
    newChildAction: "新建子分类",
    newChildTitle: "新建子分类",
    createTitle: "新建分类",
    created: "已创建",
    renameAction: "重命名",
    renameTitle: "重命名分类",
    renamed: "已重命名",
    moveAction: "移动",
    moveTitle: "移动到",
    moveRoot: "移到顶层",
    moved: "已移动",
    moveFailed: "移动没成功",
    deleteAction: "删除",
    deleteTitle: "删除分类",
    deleteBody: (name: string, count?: number) =>
      "删除「" +
      name +
      "」？" +
      (count === undefined
        ? "删除后 5 秒内可以撤销。"
        : "里面的 " + String(count) + " 条内容不会被删除。"),
    deleteHint: "只会删掉这个分类本身，内容会回到未分类。",
    deleted: "已删除",
    deleteFailed: "删除没成功",
    expandA11y: (name: string) => "展开 " + name,
    collapseA11y: (name: string) => "收起 " + name,
    rowActionsA11y: (name: string) => name + " 的操作",
    changeIconA11y: (name: string) => "更换「" + name + "」的图标",
    changeIconAction: "换图标",
    iconSaveFailed: "图标没保存",
    exportSection: "导出",
  },
  tags: {
    title: "标签",
    newAction: "新建标签",
    createTitle: "新建标签",
    created: "已创建",
    nameLabel: "名称",
    namePlaceholder: "给标签起个名字",
    createSubmit: "创建",
    renameTitle: "重命名标签",
    renamed: "已重命名",
    deleteAction: "删除",
    deleteTitle: "删除标签",
    deleteBody: (name: string, count: number) =>
      "删除「" + name + "」？这 " + String(count) + " 条内容不会被删除。",
    deleted: "已删除",
    deleteFailed: "删除没成功",
    emptyTitle: "还没有标签",
    emptyDescription: "标签比分类更轻，一条内容可以有多个。",
    emptyAction: "新建标签",
    loadFailed: "标签读取失败",
    count: (n: number) => String(n) + " 条",
    rowHint: "点击查看这个标签下的内容",
    searchPlaceholder: "搜索标签",
    noMatch: (q: string) => "没有匹配 " + q + " 的标签",
    rowA11y: (name: string, count: number) => name + "，" + String(count) + " 条",
    rowActionsA11y: (name: string) => name + " 的操作",
    nameErrorEmpty: "名字不能为空",
    nameErrorTooLong: "名字太长了",
    nameErrorDuplicate: "已经有同名标签",
    nameErrorNotFound: "标签不存在",
    nameErrorUnknown: "操作没成功",
    pickTitle: "选择标签",
    pickConfirm: "保存",
    pickNew: "新建标签",
    pickerEmptyHint: "还没有标签，先建一个。",
    notFoundTitle: "标签不存在",
    notFoundBody: "它可能已经被删除了。",
    emptyItemsTitle: "这个标签下还没有内容",
    emptyItemsDescription: "在内容详情里给它加上这个标签。",
    emptyItemsAction: "回到收藏",
  },
  edit: {
    title: "编辑",
    titleSection: "标题",
    titlePlaceholder: "给这条内容起个标题",
    titleSaveFailed: "标题没保存",
    organizeSection: "整理",
    resummarize: "重新总结",
    resummarizing: "正在总结…",
    resummarized: "已重新生成摘要",
    resummarizeFailed: "总结失败，稍后再试",
    resummarizeUnavailable: "需要先在设置里开启自动整理",
    tagsRow: "标签",
    noTags: "还没有标签",
    tagsSaved: "标签已保存",
    tagsSaveFailed: "标签没保存",
    stateSection: "状态",
    archiveToggle: "归档",
    archiveToggleDescription: "归档后不在首页显示，可在分类里找到",
    favoriteDescription: "标记为你主动收藏的，不改变它出现在哪里",
    deleteAction: "删除内容",
    deleteTitle: "删除内容",
    deleteBody: "删除后 5 秒内可以撤销，之后无法恢复。",
    deleteHint: "删除后 5 秒内可以撤销。",
  },
  tabs: {
    home: "首页",
    categories: "分类",
    tags: "标签",
    settings: "设置",
  },
  menu: {
    title: "更多",
    unsave: "取消收藏",
    favorite: "收藏",
    unfavorite: "取消收藏",
    favorited: "已收藏",
    favoriteDone: "已收藏",
    unfavoriteDone: "已取消收藏",
    favoriteFailed: "收藏没成功",
    unfavoriteFailed: "取消收藏没成功",
    save: "收藏",
    archive: "归档",
    editTags: "编辑标签",
    moveToCategory: "移到分类",
    moved: (n: number) => "已加入 " + String(n) + " 个分类",
    moveFailed: "移动没成功",
    copyLink: "复制链接",
    copied: "链接已复制",
    copyFailed: "复制链接失败",
    done: "完成",
  },
  icons: {
    title: "选择图标",
    searchPlaceholder: "搜索图标",
    noResults: (q: string) => "没有匹配 " + q + " 的图标",
    common: "常用",
    all: "全部",
    savedHint: "图标随分类保存，在所有出现该分类的地方都会显示。",
    reset: "恢复默认图标",
  },

  browse: {
    count: (n: number) => String(n) + " 条",
    addFromAll: "从全部内容添加",
    addFromAllHint: "从全部内容里挑选，加入这个分类。",
    addFromAllEmpty: "没有可添加的内容",
    addFromAllEmptyHint: "列表里的内容都已经在这个分类里了。",
    addFromAllFailed: "添加没成功",
    addFromAllDone: (n: number) => "已添加 " + String(n) + " 条",
    pickOne: "至少选一条内容",
  },
};

export const copy: Record<Locale, Copy> = { zh, en };

/**
 * The language the phone is set to.
 *
 * Separate from the preference on purpose: "follow the system" is a preference, and
 * this is what the system currently says. A device whose locale cannot be read
 * falls back to English, which is also the source dictionary (`Copy` is typed from
 * `en`), so a missing answer never yields an untranslated or empty UI.
 */
export function detectSystemLocale(): Locale {
  try {
    const tag = getLocales()[0]?.languageCode ?? "";
    return tag.toLowerCase().startsWith("zh") ? "zh" : "en";
  } catch {
    return "en";
  }
}

/** Resolve the preference against the phone: "system" means "ask the device". */
export function resolveLocale(preference: LocalePreference): Locale {
  return preference === "system" ? detectSystemLocale() : preference;
}

/**
 * The locale every screen is painting with right now.
 *
 * Mutable on purpose: the language is a user setting now (owner request,
 * 2026-11-29), so it can change while the app runs. `t` reads through this on every
 * access, which is what makes a switch take effect on the next render instead of
 * after a restart.
 */
let currentLocale: Locale = resolveLocale("system");

export function getLocale(): Locale {
  return currentLocale;
}

/** Apply a new locale; returns true when it actually changed. */
export function setLocale(next: Locale): boolean {
  if (next === currentLocale) {
    return false;
  }
  currentLocale = next;
  return true;
}

/**
 * The active dictionary, as a live view over the current locale.
 *
 * A Proxy rather than `export let t`: with the ESM-to-CommonJS transform the app
 * ships, a reassigned binding is only seen by modules that re-read the export on
 * every access, and any component that captured `t.feed` in a module constant would
 * keep the old language. One stable object whose top-level properties are resolved
 * on each read has neither problem, and the cost is one property lookup per call
 * (`t.feed.countLine(...)` resolves `feed` once and then reads a plain object).
 */
/** One live namespace: reads resolve against the current locale's namespace. */
function liveNamespace(key: string): unknown {
  return new Proxy({} as Record<string, unknown>, {
    get(_target, property: string | symbol): unknown {
      const namespace = Reflect.get(copy[currentLocale], key) as Record<string, unknown>;
      return Reflect.get(namespace, property);
    },
    has(_target, property: string | symbol): boolean {
      const namespace = Reflect.get(copy[currentLocale], key) as Record<string, unknown>;
      return Reflect.has(namespace, property);
    },
    ownKeys(): ArrayLike<string | symbol> {
      const namespace = Reflect.get(copy[currentLocale], key) as Record<string, unknown>;
      return Reflect.ownKeys(namespace);
    },
    getOwnPropertyDescriptor(_target, property: string | symbol) {
      const namespace = Reflect.get(copy[currentLocale], key) as Record<string, unknown>;
      return Reflect.getOwnPropertyDescriptor(namespace, property);
    },
  });
}

/**
 * Stable per-namespace proxies, so `const feed = t.feed` keeps working across a
 * language switch: the object identity never changes, only what it resolves to.
 */
const namespaces = new Map<string, unknown>();

/**
 * The active dictionary, as a live view over the current locale.
 *
 * A Proxy rather than `export let t`: with the ESM-to-CommonJS transform the app
 * ships, a reassigned binding is only seen by modules that re-read the export on
 * every access, and any component that captured `t.feed` in a module constant would
 * keep the old language. One stable object whose properties are resolved on each
 * read has neither problem, and the cost is one property lookup per call.
 *
 * Namespaces are proxied too, and cached: `t.feed` must be the SAME object every
 * time (so a captured reference stays live) while still answering from the current
 * locale (so a switch is visible on the next read). A plain namespace object would
 * have to be re-created per locale, which would silently break every capture.
 */
export const t: Copy = new Proxy({} as Copy, {
  get(_target, key: string | symbol): unknown {
    if (typeof key !== "string") {
      return undefined;
    }
    const cached = namespaces.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const created = liveNamespace(key);
    namespaces.set(key, created);
    return created;
  },
  has(_target, key: string | symbol): boolean {
    return typeof key === "string" && Reflect.has(copy[currentLocale], key);
  },
  ownKeys(): ArrayLike<string | symbol> {
    return Reflect.ownKeys(copy[currentLocale]);
  },
  getOwnPropertyDescriptor(_target, key: string | symbol) {
    return Reflect.getOwnPropertyDescriptor(copy[currentLocale], key);
  },
});
