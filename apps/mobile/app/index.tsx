import {
  buildSearchQuery,
  buildSnippet,
  type Platform,
  type Snippet,
} from "@collector/core";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { BackHandler, FlatList, Keyboard, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { subscribeItemsChanged } from "../src/data/changeBus";
import { search, type SearchResult } from "../src/data/itemRepo";
import { t } from "../src/i18n/copy";
import { useAiConfigStore } from "../src/state/aiStore";
import { useFeedStore } from "../src/state/feedStore";
import { useIsOffline } from "../src/state/network";
import { usePlatformStore } from "../src/state/platformStore";
import {
  EmptyState,
  ErrorState,
  Fab,
  IconButton,
  ItemCard,
  OfflineBanner,
  PlatformFilterChips,
  SearchBar,
  SearchInput,
  SkeletonCard,
  type EmptyAction,
} from "../src/ui/components";
import {
  cardState,
  coverSource,
  displayDomain,
  displayTitle,
  isLocalOnlyPlatform,
  platformLabel,
} from "../src/ui/itemView";
import { layout } from "../src/ui/tokens";
import { useToast } from "../src/ui/toast";

/** PRD §7.4 / SCREENS P3: 180 ms debounce, no spinner while a query runs. */
const SEARCH_DEBOUNCE_MS = 180;
const SEARCH_RESULT_LIMIT = 50;
const RECENT_LIMIT = 20;

export default function FeedScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const offline = useIsOffline();
  const { visible: toastVisible } = useToast();

  const items = useFeedStore((state) => state.items);
  const status = useFeedStore((state) => state.status);
  const error = useFeedStore((state) => state.error);
  const counts = useFeedStore((state) => state.counts);
  const hasLoaded = useFeedStore((state) => state.hasLoaded);
  const load = useFeedStore((state) => state.load);
  // Platform view (ARCHITECTURE §3.1): one registry id or null for "all".
  const platform = useFeedStore((state) => state.platform);
  const setPlatform = useFeedStore((state) => state.setPlatform);
  const platformDefs = usePlatformStore((state) => state.defs);

  // P6 is behind the gear; the "配置 AI" affordance only appears when AI is
  // known to be unconfigured (null = still reading, so no flicker).
  const aiConfigured = useAiConfigStore((state) => state.configured);
  const refreshAiConfig = useAiConfigStore((state) => state.refresh);

  const [jobsExpanded, setJobsExpanded] = useState(false);

  // P3 lives on this screen: entering search never pushes a route, so the Feed
  // list stays mounted underneath and its scroll offset is preserved for free.
  const [searchActive, setSearchActive] = useState(false);
  const [query, setQuery] = useState("");
  const [settledQuery, setSettledQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  // Query that produced the visible results (success only: highlight needle).
  const [resultsQuery, setResultsQuery] = useState("");
  // Query the repository last finished with, success or failure, so a failed
  // search does not leave the "waiting" skeleton up forever.
  const [searchSettledFor, setSearchSettledFor] = useState("");
  const [searchError, setSearchError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [changeToken, setChangeToken] = useState(0);

  // Deep link `collector:///?q=字幕` opens the same-screen search prefilled.
  // Keeps P3 as a mode of Feed (no extra route) while making it testable and
  // shareable; the query param only seeds the box, the user can clear it.
  const params = useLocalSearchParams<{ q?: string }>();
  const seedQuery = typeof params.q === "string" ? params.q : "";
  useEffect(() => {
    if (!seedQuery) {
      return;
    }
    setSearchActive(true);
    setQuery(seedQuery);
    setSettledQuery(seedQuery);
  }, [seedQuery]);

  useEffect(() => {
    void load();
  }, [load]);

  // Refresh on every focus so a key saved in P7 is reflected on the way back.
  useFocusEffect(
    useCallback(() => {
      void refreshAiConfig();
    }, [refreshAiConfig]),
  );

  const configureAi = useCallback((): void => {
    router.push("/settings/ai");
  }, [router]);
  // Images and notes never get an AI summary (PRD §6.4 P4), so they must not
  // advertise one. Local-only kinds are the one capability rule the registry does
  // not carry as a column, so it lives in itemView instead of here.
  const onConfigureAi = aiConfigured === false ? configureAi : undefined;
  const aiActionFor = (platformId: Platform) =>
    isLocalOnlyPlatform(platformId) ? undefined : onConfigureAi;

  // Debounce keystrokes; the previous batch of results stays on screen until
  // the new one replaces it (no spinner, no empty flash).
  useEffect(() => {
    if (!searchActive) {
      return;
    }
    const handle = setTimeout(() => setSettledQuery(query), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [query, searchActive]);

  // Run the query through the repository. The length decision lives there, so
  // this screen never chooses between LIKE and full-text itself.
  useEffect(() => {
    if (!searchActive) {
      return;
    }
    if (buildSearchQuery(settledQuery) === null) {
      setResults([]);
      setResultsQuery("");
      setSearchSettledFor("");
      setSearchError(null);
      return;
    }

    let active = true;
    void (async () => {
      try {
        const hits = await search(settledQuery, SEARCH_RESULT_LIMIT);
        if (!active) {
          return;
        }
        setResults(hits);
        setResultsQuery(settledQuery);
        setSearchSettledFor(settledQuery);
        setSearchError(null);
      } catch (cause) {
        if (!active) {
          return;
        }
        // Keep the previous result batch on screen, but mark this query as
        // finished so the UI shows the inline error instead of a skeleton.
        setSearchSettledFor(settledQuery);
        setSearchError(cause instanceof Error ? cause.message : String(cause));
      }
    })();

    return () => {
      active = false;
    };
  }, [settledQuery, searchActive, retryToken, changeToken]);

  // Notes edits and deletes arrive through the change bus; refresh the result
  // set so a deleted item stops matching immediately (PRD §7.5).
  useEffect(() => {
    if (!searchActive) {
      return;
    }
    return subscribeItemsChanged(() => setChangeToken((value) => value + 1));
  }, [searchActive]);

  // Android back leaves search mode once instead of leaving the app (SCREENS P3).
  // Registered only while this screen is focused: otherwise the handler would
  // also swallow Back on the detail screen pushed on top of it.
  useFocusEffect(
    useCallback(() => {
      if (!searchActive) {
        return undefined;
      }
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        setSearchActive(false);
        Keyboard.dismiss();
        return true;
      });
      return () => subscription.remove();
    }, [searchActive]),
  );

  const typedRoute = buildSearchQuery(query);
  const settledRoute = buildSearchQuery(settledQuery);
  const resultsRoute = buildSearchQuery(resultsQuery);
  const highlightQuery = resultsRoute?.text ?? "";

  const recentItems = items.slice(0, RECENT_LIMIT);
  const showRecent = searchActive && settledRoute === null;
  const awaiting = searchActive && !showRecent && searchSettledFor !== settledQuery;
  const showGuidance =
    searchActive &&
    !showRecent &&
    !awaiting &&
    searchError === null &&
    results.length === 0 &&
    typedRoute !== null;

  const pendingCount = counts.pending;

  const exitSearch = (): void => {
    setSearchActive(false);
    Keyboard.dismiss();
  };

  const clearQuery = (): void => {
    setQuery("");
    setSettledQuery("");
  };

  const shortenQuery = (): void => {
    const route = typedRoute ?? settledRoute;
    if (route === null) {
      return;
    }
    const chars = Array.from(route.text);
    if (chars.length <= 1) {
      return;
    }
    const shorter = chars.slice(0, chars.length - 1).join("");
    setQuery(shorter);
    setSettledQuery(shorter);
  };

  const headerLines: string[] = [];
  if (searchActive) {
    if (showRecent) {
      headerLines.push("最近 20 条");
    } else {
      if (typedRoute?.mode === "like" && !showGuidance) {
        headerLines.push("短词只搜标题、摘要和备注");
      }
      if (pendingCount > 0 && results.length > 0) {
        headerLines.push("还有 " + pendingCount + " 条未整理");
      }
    }
  }

  const guidanceTitle =
    typedRoute?.mode === "like"
      ? "短词只搜标题、摘要和备注"
      : "没有找到" + quoteQuery(typedRoute?.text ?? query);
  const guidanceDescription =
    pendingCount > 0 ? "还有 " + pendingCount + " 条还没整理，摘要暂时搜不到" : undefined;
  const guidanceActions: EmptyAction[] = [];
  if (typedRoute !== null && Array.from(typedRoute.text).length > 1) {
    guidanceActions.push({
      label: "试试更短的词",
      onPress: shortenQuery,
      variant: "primary",
    });
  }
  guidanceActions.push({
    label: "看看最近 20 条",
    onPress: clearQuery,
    variant: guidanceActions.length === 0 ? "primary" : "text",
  });

  const showSkeleton = status === "loading" || (!hasLoaded && items.length === 0);
  const showError = status === "error" && items.length === 0;
  const showEmpty = !showSkeleton && !showError && items.length === 0 && status === "ready";
  // A filtered view can be empty while the collection is not: that deserves the
  // platform-specific copy with a way out, not the first-run empty state.
  const showPlatformEmpty = showEmpty && platform !== null && counts.total > 0;
  const activePlatformLabel = platform === null ? null : platformLabel(platform, platformDefs);
  // Chips appear with the collection and stay while a filter is active, so the
  // user can always undo the filter even if the view it produced is empty.
  const showPlatformChips = counts.total > 0 || platform !== null;

  const feedBody: ReactNode = showError ? (
    <ErrorState
      variant="full"
      title="数据打不开"
      reason="本地数据库没有响应"
      detail={error ?? undefined}
      retry={{ label: "重试", onPress: () => void load() }}
    />
  ) : showEmpty ? (
    showPlatformEmpty ? (
      <EmptyState
        variant="feed"
        title={t.feed.platformEmptyTitle}
        description={
          activePlatformLabel === null
            ? t.feed.platformEmptyDescription
            : activePlatformLabel + " · " + t.feed.platformEmptyDescription
        }
        actions={[
          {
            label: t.feed.platformEmptyAction,
            onPress: () => void setPlatform(null),
            variant: "primary",
          },
        ]}
      />
    ) : (
      <EmptyState
        variant="feed"
        title="还没有收藏"
        description="在 B站 / YouTube 点分享，选 Collector"
        actions={[
          {
            label: "粘贴链接",
            onPress: () => router.push("/save"),
            variant: "primary",
          },
        ]}
        collapsible={{
          label: "分享面板里没有？",
          content:
            "在 B站 / YouTube / Chrome 里点分享，找到 Collector。\n系统分享面板可以左右滑动换页。\n也可以点右下角 + 直接粘贴链接。",
        }}
      />
    )
  ) : showSkeleton ? (
    <View
      style={{ paddingHorizontal: layout.pagePadding, paddingTop: 12, gap: 12 }}
      accessibilityState={{ busy: true }}
      accessibilityLabel="正在加载"
    >
      <SkeletonCard variant="card" />
      <SkeletonCard variant="card" />
      <SkeletonCard variant="card" />
      <SkeletonCard variant="card" />
    </View>
  ) : (
    <FlatList
      data={items}
      style={{ flex: 1 }}
      keyExtractor={(item) => item.id}
      contentContainerStyle={{
        paddingHorizontal: layout.pagePadding,
        paddingTop: 12,
        paddingBottom: layout.listBottomPadding,
      }}
      ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
      keyboardShouldPersistTaps="handled"
      renderItem={({ item }) => (
        <ItemCard
          state={cardState(item)}
          title={displayTitle(item)}
          domain={displayDomain(item)}
          coverUrl={coverSource(item)}
          summary={item.summary}
          platform={item.platform}
          savedAt={item.savedAt}
          onConfigureAi={aiActionFor(item.platform)}
          onPress={() => router.push({ pathname: "/item/[id]", params: { id: item.id } })}
        />
      )}
    />
  );

  const resultCard = (result: SearchResult) => (
    <ItemCard
      state={cardState(result.item)}
      title={displayTitle(result.item)}
      domain={displayDomain(result.item)}
      coverUrl={coverSource(result.item)}
      summary={result.item.summary}
      snippet={result.matchedField === "title" ? null : snippetWindow(result, highlightQuery)}
      platform={result.item.platform}
      savedAt={result.item.savedAt}
      onConfigureAi={aiActionFor(result.item.platform)}
      onPress={() => router.push({ pathname: "/item/[id]", params: { id: result.item.id } })}
    />
  );

  let searchBody: ReactNode;
  if (showRecent) {
    searchBody =
      recentItems.length === 0 ? (
        <EmptyState
          variant="search"
          title="还没有收藏"
          description="在 B站 / YouTube 点分享，选 Collector"
          actions={[{ label: "粘贴链接", onPress: () => router.push("/save"), variant: "primary" }]}
        />
      ) : (
        <FlatList
          data={recentItems}
          style={{ flex: 1 }}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{
            paddingHorizontal: layout.pagePadding,
            paddingTop: 12,
            paddingBottom: layout.listBottomPadding,
          }}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          renderItem={({ item }) => (
            <ItemCard
              state={cardState(item)}
              title={displayTitle(item)}
              domain={displayDomain(item)}
              coverUrl={coverSource(item)}
              summary={item.summary}
              platform={item.platform}
              savedAt={item.savedAt}
              onConfigureAi={aiActionFor(item.platform)}
              onPress={() => router.push({ pathname: "/item/[id]", params: { id: item.id } })}
            />
          )}
        />
      );
  } else if (awaiting && results.length === 0) {
    searchBody = (
      <View
        style={{ paddingHorizontal: layout.pagePadding, paddingTop: 12, gap: 12 }}
        accessibilityState={{ busy: true }}
        accessibilityLabel="正在搜索"
      >
        <SkeletonCard variant="card" />
        <SkeletonCard variant="card" />
        <SkeletonCard variant="card" />
      </View>
    );
  } else if (showGuidance) {
    searchBody = (
      <EmptyState
        variant="search"
        title={guidanceTitle}
        description={guidanceDescription}
        actions={guidanceActions}
      />
    );
  } else {
    searchBody = (
      <FlatList
        data={results}
        style={{ flex: 1 }}
        keyExtractor={(result) => result.item.id}
        contentContainerStyle={{
          paddingHorizontal: layout.pagePadding,
          paddingTop: 12,
          paddingBottom: layout.listBottomPadding,
        }}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        renderItem={({ item }) => resultCard(item)}
      />
    );
  }

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-4">
        {searchActive ? (
          <>
            <SearchInput
              value={query}
              onChangeText={setQuery}
              onSubmit={() => {
                setSettledQuery(query);
                Keyboard.dismiss();
              }}
              onClear={clearQuery}
              autoFocus
              className="flex-1"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="取消搜索"
              onPress={exitSearch}
              className="ml-2 min-h-11 justify-center px-1 active:opacity-70"
            >
              <Text className="text-label text-accent">取消</Text>
            </Pressable>
          </>
        ) : (
          <>
            <View className="flex-1">
              <SearchBar value={query} onActivate={() => setSearchActive(true)} />
            </View>
            <IconButton
              icon="settings-outline"
              label="设置"
              size={22}
              onPress={() => router.push("/settings")}
            />
          </>
        )}
      </View>

      {offline ? (
        <OfflineBanner
          variant="offline"
          text={
            counts.pending > 0
              ? "离线 · " + counts.pending + " 条待整理"
              : "离线 · 收藏和浏览都正常"
          }
        />
      ) : null}

      {counts.pending > 0 ? (
        <OfflineBanner
          variant="jobs"
          text={counts.pending + " 条整理中"}
          expanded={jobsExpanded}
          onToggleExpand={() => setJobsExpanded((value) => !value)}
          jobLines={["待处理 " + counts.pending + " 条", "失败 " + counts.failed + " 条"]}
        />
      ) : null}

      <View style={{ flex: 1 }}>
        {!searchActive && showPlatformChips ? (
          <PlatformFilterChips
            defs={platformDefs}
            selected={platform}
            onSelect={(next) => void setPlatform(next)}
          />
        ) : null}

        {feedBody}

        {searchActive ? (
          <View style={StyleSheet.absoluteFill} className="bg-canvas">
            {headerLines.length > 0 ? (
              <View
                style={{
                  paddingHorizontal: layout.pagePadding,
                  paddingTop: 8,
                  paddingBottom: 2,
                  gap: 2,
                }}
              >
                {headerLines.map((line) => (
                  <Text key={line} className="text-meta text-ink-subtle">
                    {line}
                  </Text>
                ))}
              </View>
            ) : null}

            {searchError !== null ? (
              <View style={{ paddingHorizontal: layout.pagePadding, paddingTop: 8 }}>
                <ErrorState
                  variant="inline"
                  title="搜索暂时不可用"
                  reason="本地数据没有响应"
                  retry={{
                    label: "重试",
                    onPress: () => setRetryToken((value) => value + 1),
                  }}
                />
              </View>
            ) : null}

            <View style={{ flex: 1 }}>{searchBody}</View>
          </View>
        ) : null}
      </View>

      {items.length > 0 && !showError ? (
        <Fab
          onPress={() => router.push("/save")}
          bottom={insets.bottom + (toastVisible ? 76 : 16)}
        />
      ) : null}
    </View>
  );
}

/**
 * Turn the repository's plain window into highlight parts. The window is already
 * radius-limited, so re-splitting with its own length cannot clip it again.
 */
function snippetWindow(result: SearchResult, query: string): Snippet | null {
  if (query.length === 0 || result.snippet.length === 0) {
    return null;
  }
  return buildSnippet(result.snippet, query, result.snippet.length);
}

/** Keep the empty-state title short (PRD §7.7.1: title <= 14 characters). */
function quoteQuery(text: string): string {
  const chars = Array.from(text);
  const shown = chars.length <= 7 ? text : chars.slice(0, 7).join("") + "…";
  return "「" + shown + "」";
}
