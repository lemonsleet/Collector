import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t } from "../src/i18n/copy";
import { useLocaleStore, type LocalePreference } from "../src/state/localeStore";
import { IconButton, SettingsRow } from "../src/ui/components";
import { error as hapticError, selection } from "../src/ui/haptics";
import { layout } from "../src/ui/tokens";
import { useToast } from "../src/ui/toast";

/**
 * Language, on its own page (owner, 2026-11-29: "选择语言应该进入到新的页�?).
 *
 * It used to be three radio rows inline in Settings. That is a whole screen's
 * worth of choice sitting in the middle of a scroll of unrelated switches, so
 * the choice now has a page of its own and Settings carries one row that shows
 * the current language and navigates here.
 *
 * The mechanism is unchanged: the store owns the preference, `t` is a live view
 * over the active dictionary, so a tap repaints the whole app at once. There is
 * deliberately no confirm button -- the selected row IS the answer.
 */
export default function LanguageScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { show } = useToast();

  const preference = useLocaleStore((state) => state.preference);
  const setPreference = useLocaleStore((state) => state.setPreference);
  const [pending, setPending] = useState(false);

  const goBack = useCallback((): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/settings");
    }
  }, [router]);

  /**
   * Apply the choice immediately.
   *
   * No confirmation and no reload: the store update repaints every screen that
   * reads `t`. A rejected write rolls the choice back and says so, rather than
   * leaving a row showing a language the app is not in.
   */
  const onSelect = async (next: LocalePreference): Promise<void> => {
    if (pending || next === preference) {
      return;
    }
    selection();
    setPending(true);
    try {
      const saved = await setPreference(next);
      if (!saved) {
        hapticError();
        show({ kind: "failed", text: t.settings.languageSaveFailed });
      }
    } finally {
      setPending(false);
    }
  };

  const options: readonly { readonly id: LocalePreference; readonly label: string }[] = [
    { id: "system", label: t.settings.languageSystem },
    { id: "zh", label: t.settings.languageZh },
    { id: "en", label: t.settings.languageEn },
  ];

  return (
    <View className="flex-1 bg-canvas">
      <View style={{ paddingTop: insets.top }}>
        <View className="flex-row items-center px-2" style={{ height: layout.headerHeight }}>
          <IconButton icon="chevron-back" label={t.common.back} onPress={goBack} />
          <Text
            className="flex-1 text-heading text-ink"
            numberOfLines={1}
            accessibilityRole="header"
          >
            {t.settings.languageSection}
          </Text>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: layout.pagePadding,
          paddingTop: 8,
          paddingBottom: 24 + insets.bottom,
        }}
      >
        <View className="overflow-hidden rounded-xl border border-line">
          {options.map((option) => (
            <SettingsRow
              key={option.id}
              variant="select"
              label={option.label}
              selected={preference === option.id}
              disabled={pending}
              onPress={() => void onSelect(option.id)}
            />
          ))}
        </View>

        <View className="mt-3 flex-row items-start">
          <Ionicons name="information-circle-outline" size={16} color="#6E6E78" />
          <Text className="ml-2 flex-1 text-meta text-ink-subtle">{t.settings.languageHint}</Text>
        </View>
      </ScrollView>
    </View>
  );
}
