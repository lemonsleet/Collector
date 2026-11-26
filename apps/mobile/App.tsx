/**
 * M0 share-intent probe.
 *
 * Purpose: prove that Android system share reaches the app, and measure how long
 * it takes from the share tap to a rendered card. Deliberately does NOT persist
 * anything yet -- M0 only validates the transport.
 */
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useShareIntent, type ShareIntent } from "expo-share-intent";

const BOOT_AT = Date.now();

type Received = {
  at: number;
  sinceBootMs: number;
  type: string;
  webUrl: string | null;
  text: string | null;
  meta: Record<string, string | undefined> | null | undefined;
  files: ShareIntent["files"];
};

function summarize(si: ShareIntent): Received | null {
  if (!si || (!si.webUrl && !si.text && (!si.files || si.files.length === 0))) return null;
  return {
    at: Date.now(),
    sinceBootMs: Date.now() - BOOT_AT,
    type: si.type ?? "unknown",
    webUrl: si.webUrl ?? null,
    text: si.text ?? null,
    meta: si.meta,
    files: si.files,
  };
}

export default function App() {
  const { hasShareIntent, shareIntent, resetShareIntent, error, isReady } =
    useShareIntent({ debug: true, resetOnBackground: false });
  const [log, setLog] = useState<Received[]>([]);
  const lastKey = useRef<string>("");

  console.log("[M0] boot at", BOOT_AT, "ready", isReady);

  useEffect(() => {
    if (!hasShareIntent) return;
    const item = summarize(shareIntent);
    if (!item) return;
    const key = JSON.stringify([item.webUrl, item.text, item.type, item.files?.length]);
    if (key === lastKey.current) return;
    lastKey.current = key;
    console.log("[M0] share received", JSON.stringify(item));
    setLog((prev) => [item, ...prev].slice(0, 20));
  }, [hasShareIntent, shareIntent]);

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <Text style={styles.h1}>Collector M0 · 分享接收探针</Text>
      <Text style={styles.sub}>
        ready={String(isReady)} hasIntent={String(hasShareIntent)}
        {error ? ` error=${error}` : ""}
      </Text>

      <Pressable style={styles.btn} onPress={() => { lastKey.current = ""; resetShareIntent(); }}>
        <Text style={styles.btnText}>清空 / 重置</Text>
      </Pressable>

      <ScrollView style={styles.list}>
        {log.length === 0 ? (
          <Text style={styles.empty}>{"等待系统分享…\n（从 B站 / YouTube / Chrome / 相册分享一条进来）"}</Text>
        ) : (
          log.map((it, i) => (
            <View key={i} style={styles.card}>
              <Text style={styles.cardTitle}>#{log.length - i} · {it.type}</Text>
              <Text style={styles.kv}>收到时间: {new Date(it.at).toLocaleTimeString()}</Text>
              <Text style={styles.kv}>冷启动后: {(it.sinceBootMs / 1000).toFixed(2)} s</Text>
              {it.webUrl ? <Text style={styles.kv}>webUrl: {it.webUrl}</Text> : null}
              {it.text ? <Text style={styles.kv}>text: {it.text.slice(0, 300)}</Text> : null}
              {it.meta ? <Text style={styles.kv}>meta: {JSON.stringify(it.meta)}</Text> : null}
              {it.files?.map((f, j) => (
                <Text key={j} style={styles.kv}>
                  file: {f.mimeType} {f.fileName} {String(f.size ?? "")}bytes
                </Text>
              ))}
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingTop: 64, paddingHorizontal: 16, backgroundColor: "#fff" },
  h1: { fontSize: 20, fontWeight: "700" },
  sub: { fontSize: 12, color: "#666", marginTop: 4 },
  btn: { marginTop: 12, backgroundColor: "#111", paddingVertical: 10, borderRadius: 8, alignItems: "center" },
  btnText: { color: "#fff", fontWeight: "600" },
  list: { marginTop: 16 },
  empty: { color: "#999", lineHeight: 22 },
  card: { borderWidth: 1, borderColor: "#e5e5e5", borderRadius: 10, padding: 12, marginBottom: 12 },
  cardTitle: { fontWeight: "700", marginBottom: 6 },
  kv: { fontSize: 12, color: "#333", marginTop: 2 },
});
