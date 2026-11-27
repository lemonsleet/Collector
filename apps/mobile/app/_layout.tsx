import "../global.css";

import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ShareIntentProvider } from "expo-share-intent";
import { useEffect } from "react";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { resumeEnrichOnLaunch } from "../src/data/ingest";
import { ShareIntentBridge } from "../src/ui/ShareIntentBridge";
import { useColors } from "../src/ui/useColors";
import { ToastProvider } from "../src/ui/toast";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ShareIntentProvider options={{ resetOnBackground: false }}>
        <ToastProvider>
          <RootStack />
        </ToastProvider>
      </ShareIntentProvider>
    </SafeAreaProvider>
  );
}

function RootStack() {
  const colors = useColors();

  // Cold start recovery (ARCHITECTURE §9.4): re-queue every enrich job that was
  // still pending/running when the app last died. Fire-and-forget: browsing must
  // never wait for it, and the queue is serial.
  useEffect(() => {
    resumeEnrichOnLaunch();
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
        <Stack.Screen name="settings" />
        <Stack.Screen name="settings/ai" />
        <Stack.Screen
          name="save"
          options={{
            presentation: "transparentModal",
            animation: "slide_from_bottom",
            gestureEnabled: false,
            contentStyle: { backgroundColor: "transparent" },
          }}
        />
      </Stack>
    </View>
  );
}
