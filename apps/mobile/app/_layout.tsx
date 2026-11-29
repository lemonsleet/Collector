// Above global.css on purpose: it applies the stored theme to the OS, so the
// CSS-variable snapshot NativeWind takes when global.css is registered is
// already the pinned scheme instead of the phone's. See src/state/themeBoot.ts.
import "../src/state/themeBoot";
import "../global.css";

import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ShareIntentProvider } from "expo-share-intent";
import { useEffect } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { resumeEnrichOnLaunch } from "../src/data/ingest";
import { provisionApiKeyOnce } from "../src/platform/aiKeyProvision";
import { useAiConfigStore } from "../src/state/aiStore";
import { useHapticsStore } from "../src/state/hapticsStore";
import { useLocaleStore } from "../src/state/localeStore";
import { useThemeStore } from "../src/state/themeStore";
import { usePlatformStore } from "../src/state/platformStore";
import { ShareIntentBridge } from "../src/ui/ShareIntentBridge";
import { useColors, useIsDark } from "../src/ui/useColors";
import { ToastProvider } from "../src/ui/toast";

export default function RootLayout() {
  return (
    // GestureHandlerRootView must be the outermost view: the save sheet's
    // pan-down-to-close gesture only reaches the handler when it is rooted here.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        {/* Kept as the outermost sheet host so /save (or any future route) can
            switch to BottomSheetModal without touching this file. The POC sheet
            itself is rendered in-page (see app/save.tsx for why). */}
        <BottomSheetModalProvider>
          <ShareIntentProvider options={{ resetOnBackground: false }}>
            <ToastProvider>
              <RootStack />
            </ToastProvider>
          </ShareIntentProvider>
        </BottomSheetModalProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootStack() {
  const colors = useColors();
  const dark = useIsDark();

  // Cold start recovery (ARCHITECTURE §9.4): re-queue every enrich job that was
  // still pending/running when the app last died. Fire-and-forget: browsing must
  // never wait for it, and the queue is serial.
  useEffect(() => {
    // Seed the AI key before the recovery sweep, which decides whether to queue
    // summaries by asking whether a key exists. Seeding is a one-time write and
    // a no-op on a build without a seed or on a phone that already has a key.
    void provisionApiKeyOnce().then((seeded) => {
      if (seeded) {
        // A fresh key means the "off" switch was the only thing keeping items
        // unorganized; refresh so Settings shows the truth without a re-mount.
        void useAiConfigStore.getState().refresh();
      }
      resumeEnrichOnLaunch();
    });
    // Hydrate the haptics switch once per launch; until it resolves the helper
    // defaults to on, so the very first tap is never silent by accident.
    void useHapticsStore.getState().refresh();
    // The theme store already read the preference synchronously at import time,
    // so this is the "apply it to the OS" pass: on iOS the window does not exist
    // yet when the module loads, so the override has to be set again from here.
    void useThemeStore.getState().refresh();
    // Platform registry (ARCHITECTURE §3.6) is a projection of the SQLite table;
    // until it resolves the store already serves BUILTIN_PLATFORMS, so chips and
    // card labels never start empty.
    void usePlatformStore.getState().hydrate();
    // Language preference (owner request, 2026-11-29). Resolved on the first
    // render from the system locale, then corrected here if the user pinned one;
    // the Proxy-backed `t` means the correction is one repaint, not a reload.
    void useLocaleStore.getState().refresh();
  }, []);

  return (
    <View className="flex-1 bg-canvas">
      {/*
       * Explicit, not "auto": expo-status-bar's "auto" resolves against RN's
       * useColorScheme(), which lags the native override by one event. Passing
       * the resolved scheme keeps the icons in step with the frame that just
       * painted — light text on the dark canvas, dark text on the light one.
       */}
      <StatusBar style={dark ? "light" : "dark"} />
      <ShareIntentBridge />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.canvas },
        }}
      >
        {/* The four primary destinations. `(tabs)` is a group, so its name never
            appears in a URL: `/` is the feed, `/categories` the tree. */}
        <Stack.Screen name="(tabs)" />
        {/* Second-level pages: they push over the tab bar, which is why the
            detail screen can own a full-bleed cover. */}
        {/* One list screen behind a category, a tag, Saved and Archived. */}
        <Stack.Screen name="browse" />
        <Stack.Screen name="item/[id]" />
        <Stack.Screen name="item/[id]/edit" />
        <Stack.Screen
          name="save"
          options={{
            presentation: "transparentModal",
            // The sheet owns its own enter/exit (Reanimated on the UI thread).
            // Letting the navigator animate a fully transparent window on top of
            // the feed is what used to flash on Android; with "none" the window
            // appears in the same frame the backdrop starts fading in.
            animation: "none",
            gestureEnabled: false,
            contentStyle: { backgroundColor: "transparent" },
          }}
        />
      </Stack>
    </View>
  );
}
