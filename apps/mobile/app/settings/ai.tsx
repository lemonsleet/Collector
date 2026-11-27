import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  providerFor,
  testFailureView,
  testStoredConnection,
  TEST_CONNECTION_TIMEOUT_MS,
  type TestFailureView,
} from "../../src/data/ai";
import { enqueuePendingSummaries } from "../../src/data/ingest";
import { readModelName, writeApiKey, writeModelName } from "../../src/platform/secureStore";
import { useAiConfigStore } from "../../src/state/aiStore";
import { useIsOffline } from "../../src/state/network";
import {
  Button,
  IconButton,
  KeyInput,
  SectionHeader,
  SettingsRow,
  TextField,
} from "../../src/ui/components";
import { error, success } from "../../src/ui/haptics";
import { layout } from "../../src/ui/tokens";
import { useToast } from "../../src/ui/toast";
import { useColors } from "../../src/ui/useColors";

/**
 * P7 AI configuration (PRD §6.4 P7, SCREENS §P7).
 *
 * The key is only ever written to expo-secure-store; it is never rendered back,
 * never placed in an error message and never logged. The four failure classes
 * get their own sentence — "操作失败" is explicitly banned by §7.7.1.
 *
 * LOCAL TEST ENTRY (development only, not a product feature):
 *   collector://settings/ai?key=sk-xxx
 * writes the key straight into secure storage and immediately replaces the route
 * with /settings/ai, so the key exists only in the deep-link URL and in the
 * keystore. Nothing about it is printed, stored in navigation state or shown.
 */
export default function AiSettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const offline = useIsOffline();
  const { show } = useToast();

  const configured = useAiConfigStore((state) => state.configured);
  const refreshConfig = useAiConfigStore((state) => state.refresh);

  const params = useLocalSearchParams<{ key?: string | string[] }>();
  const deepLinkKey = typeof params.key === "string" ? params.key : "";

  const [keyDraft, setKeyDraft] = useState("");
  const [modelDraft, setModelDraft] = useState("");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testFailure, setTestFailure] = useState<TestFailureView | null>(null);
  const [testPassed, setTestPassed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const alreadyConfigured = configured === true;

  useFocusEffect(
    useCallback(() => {
      void refreshConfig();
    }, [refreshConfig]),
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const model = await readModelName();
        if (active) {
          setModelDraft(model ?? "");
        }
      } catch {
        // Model name is optional; the provider falls back to its default.
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Local test entry: consume the key, then drop it from the route immediately.
  useEffect(() => {
    const candidate = deepLinkKey.trim();
    if (candidate.length < 8) {
      return;
    }
    let active = true;
    void (async () => {
      let written = false;
      try {
        await writeApiKey(candidate);
        written = true;
      } catch {
        written = false;
      }
      if (!active) {
        return;
      }
      router.replace("/settings/ai");
      await refreshConfig();
      if (!active) {
        return;
      }
      if (written) {
        enqueuePendingSummaries();
        success();
        show({ kind: "saved", text: "Key 已保存" });
      } else {
        error();
        show({ kind: "failed", text: "没存住 Key" });
      }
    })();
    return () => {
      active = false;
    };
    // One-shot: the key is consumed once and the route loses it on replace.
  }, [deepLinkKey]);

  const onTest = async (): Promise<void> => {
    if (testing || offline) {
      return;
    }
    setTesting(true);
    setTestFailure(null);
    setTestPassed(false);
    try {
      const typed = keyDraft.trim();
      const result =
        typed.length > 0
          ? await providerFor(typed, modelDraft, {
              timeoutMs: TEST_CONNECTION_TIMEOUT_MS,
              retryDelayMs: 0,
            }).testConnection()
          : await testStoredConnection(TEST_CONNECTION_TIMEOUT_MS);
      const failure = testFailureView(result);
      setTestFailure(failure);
      setTestPassed(failure === null);
      // Outcome-only: the press itself gets no tap, so a failed test is one buzz.
      if (failure === null) {
        success();
      } else {
        error();
      }
    } finally {
      setTesting(false);
    }
  };

  const onSave = async (): Promise<void> => {
    if (saving) {
      return;
    }
    const typed = keyDraft.trim();
    if (typed.length === 0 && !alreadyConfigured) {
      return;
    }
    setSaving(true);
    setSaveFailed(false);
    try {
      if (typed.length > 0) {
        await writeApiKey(typed);
      }
      await writeModelName(modelDraft);
      await refreshConfig();
      // Items saved while AI was off can be organized now.
      enqueuePendingSummaries();
      success();
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace("/settings");
      }
    } catch {
      error();
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const goBack = (): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/settings");
    }
  };

  const keyMissing = keyDraft.trim().length === 0 && !alreadyConfigured;
  const canTest = !offline && !testing && (keyDraft.trim().length > 0 || alreadyConfigured);

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-2">
        <IconButton icon="chevron-back" label="返回" onPress={goBack} />
        <Text className="text-heading text-ink">AI 配置</Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: layout.pagePadding,
          paddingBottom: 24,
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <SectionHeader title="服务商" className="mt-2" />
        <View className="overflow-hidden rounded-xl border border-line">
          <SettingsRow variant="value" label="服务商" value="DeepSeek" bordered />
          <SettingsRow
            variant="value"
            label="Key"
            value={alreadyConfigured ? "已配置" : "未配置"}
          />
        </View>

        <SectionHeader title="API Key" className="mt-6" />
        <KeyInput
          value={keyDraft}
          onChangeText={(text) => {
            setKeyDraft(text);
            setTestFailure(null);
            setTestPassed(false);
          }}
          state={testFailure === "unauthorized" ? "error" : "default"}
          alreadyConfigured={alreadyConfigured}
        />
        <Text className="mt-3 text-meta text-ink-muted">
          摘要会把条目的标题与简介发送到该服务商。
        </Text>

        <View className="mt-4">
          <Button
            label={testing ? "测试中" : "测试连接"}
            variant="secondary"
            block
            loading={testing}
            disabled={!canTest}
            onPress={() => void onTest()}
          />
        </View>
        {offline ? (
          <Text className="mt-2 text-meta text-ink-subtle">离线，联网后可测试。</Text>
        ) : null}

        <TestResultLine
          failure={testFailure}
          passed={testPassed}
          onRetry={() => void onTest()}
          canRetry={canTest}
        />
        {saveFailed ? (
          <View className="mt-2 flex-row items-center rounded-md bg-danger-soft p-3">
            <Ionicons name="alert-circle" size={16} color={colors.danger} />
            <Text className="ml-2 flex-1 text-meta text-danger">保存失败 · 重试</Text>
          </View>
        ) : null}

        <View className="mt-6 overflow-hidden rounded-xl border border-line">
          <SettingsRow
            variant="action"
            label="高级"
            description={advancedOpen ? undefined : "模型名"}
            onPress={() => setAdvancedOpen((value) => !value)}
          />
          {advancedOpen ? (
            <View className="border-t border-line bg-surface p-4">
              <TextField
                value={modelDraft}
                onChangeText={setModelDraft}
                variant="single"
                placeholder="deepseek-chat"
                helperText="留空用默认模型"
                accessibilityLabel="模型名"
              />
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View
        style={{ paddingHorizontal: layout.pagePadding, paddingBottom: insets.bottom + 16 }}
        className="bg-canvas pt-2"
      >
        <Button
          label="保存"
          block
          loading={saving}
          disabled={keyMissing}
          onPress={() => void onSave()}
        />
      </View>
    </View>
  );
}

/** One result row, split by the five outcomes (PRD §6.4 P7). */
function TestResultLine({
  failure,
  passed,
  onRetry,
  canRetry,
}: {
  readonly failure: TestFailureView | null;
  readonly passed: boolean;
  readonly onRetry: () => void;
  readonly canRetry: boolean;
}) {
  if (passed) {
    return (
      <Text className="mt-2 text-meta text-success" accessibilityLiveRegion="polite">
        连接正常
      </Text>
    );
  }
  if (failure === null) {
    return null;
  }
  const copy = TEST_FAILURE_COPY[failure];
  return (
    <View
      className="mt-2 rounded-md bg-danger-soft p-3"
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
    >
      <Text className="text-meta text-danger">{copy.title}</Text>
      {copy.retry && canRetry ? (
        <Text
          className="mt-1 text-meta text-danger underline"
          accessibilityRole="button"
          onPress={onRetry}
        >
          重试
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Copy from PRD §6.4 P7. No "操作失败": each class names what is wrong and, when
 * the user can act, what to do.
 */
const TEST_FAILURE_COPY: Record<
  TestFailureView,
  { readonly title: string; readonly retry: boolean }
> = {
  unauthorized: { title: "Key 无效 · 检查是否复制完整", retry: true },
  payment_required: { title: "余额不足 · 该服务商账户需要充值", retry: false },
  rate_limited: { title: "请求过于频繁 · 等一会儿再试", retry: true },
  timeout: { title: "连接超时 · 检查网络", retry: true },
  network: { title: "连不上 · 检查网络或 Base URL", retry: true },
};
