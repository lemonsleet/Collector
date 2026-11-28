import { NativeTabs } from "expo-router/unstable-native-tabs";

import { t } from "../../src/i18n/copy";
import { useColors } from "../../src/ui/useColors";

/**
 * The four primary destinations, as SYSTEM tabs (v3 requirement: "tab 最好使用
 * 系统级的 tab").
 *
 * `NativeTabs` renders react-native-screens' Tabs.Host: a Material 3
 * NavigationBar on Android, a UITabBar on iOS. That buys the platform's own
 * transitions, ripple/scale feedback, safe-area handling and accessibility, at the
 * cost of control -- height, corner radius and the selection pill belong to the
 * system, so nothing here tries to restyle them. Only the icons, the labels and
 * the tints are ours.
 *
 * Each trigger declares both icon families because the two platforms cannot share
 * one: `sf` is an SF Symbol (iOS), `md` is a Material Symbol (Android). There is
 * no web target for this app, so no third variant.
 */
export default function TabsLayout() {
  const colors = useColors();

  return (
    <NativeTabs
      backgroundColor={colors.canvas}
      tintColor={colors.accent}
      iconColor={colors.inkSubtle}
      // `labelStyle` takes { default, selected }; the selected half is what carries
      // the accent, because the label and the icon must change colour together.
      labelStyle={{ default: { color: colors.inkSubtle }, selected: { color: colors.accent } }}
    >
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>{t.tabs.home}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="house" md="home" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="categories">
        <NativeTabs.Trigger.Label>{t.tabs.categories}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="square.grid.2x2" md="grid_view" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="tags">
        <NativeTabs.Trigger.Label>{t.tabs.tags}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="tag" md="sell" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>{t.tabs.settings}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape" md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
