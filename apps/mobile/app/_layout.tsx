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
import { useHapticsStore } from "../src/state/hapticsStore";
import { usePlatformStore } from "../src/state/platformStore";
import { ShareIntentBridge } from "../src/ui/ShareIntentBridge";
import { useColors } from "../src/ui/useColors";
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

  // Cold start recovery (ARCHITECTURE §9.4): re-queue every enrich job that was
  // still pending/running when the app last died. Fire-and-forget: browsing must
  // never wait for it, and the queue is serial.
  useEffect(() => {
    resumeEnrichOnLaunch();
    // Hydrate the haptics switch once per launch; until it resolves the helper
    // defaults to on, so the very first tap is never silent by accident.
    void useHapticsStore.getState().refresh();
    // Platform registry (ARCHITECTURE §3.6) is a projection of the SQLite table;
    // until it resolves the store already serves BUILTIN_PLATFORMS, so chips and
    // card labels never start empty.
    void usePlatformStore.getState().hydrate();
  }, []);

  return (
    <View className="flex-1 bg-canvas">
      <StatusBar style="auto" />
      <ShareIntentBridge />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.canvas },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="item/[id]" />
        <Stack.Screen name="folders" />
        <Stack.Screen name="folders/[id]" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="settings/ai" />
        <Stack.Screen name="settings/bilibili" />
        <Stack.Screen name="settings/bilibili/login" />
        <Stack.Screen name="settings/bilibili/folders" />
        <Stack.Screen name="settings/bilibili/import" />
        <Stack.Screen name="settings/bilibili/import-progress" />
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
