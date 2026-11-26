/**
 * M0 share-intent probe.
 *
 * Validates the Android share path end to end:
 *  1. the intent reaches us (type / webUrl / text / files),
 *  2. how long it takes from delivery to a rendered card,
 *  3. whether we can copy a shared file into app-private storage immediately,
 *  4. whether the original content:// grant is still readable 5 minutes later.
 *
 * No persistence to a database yet -- M0 only validates the transport.
 */
import { StatusBar } from "expo-status-bar";
import * as FS from "expo-file-system/legacy";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useShareIntent, type ShareIntent } from "expo-share-intent";
import { runDbSelfTest, type DbSelfTest } from "./src/data/selftest";

const RECHECK_AFTER_MS = 5 * 60 * 1000;
const SHARE_DIR = FS.documentDirectory + "shares/";

type FileCopy = {
  source: string;
  target?: string;
  ok: boolean;
  ms: number;
  error?: string;
};

type Received = {
  key: string;
  at: number;
  type: string;
  webUrl: string | null;
  text: string | null;
  meta: ShareIntent["meta"];
  files: ShareIntent["files"];
  renderMs?: number;
  copies?: FileCopy[];
  recheck?: { at: number; elapsedMin: number; ok: boolean; ms: number; error?: string };
};

function fileSource(f: NonNullable<ShareIntent["files"]>[number]): string {
  const anyFile = f as unknown as { path?: string | null; contentUri?: string };
  return anyFile.path || anyFile.contentUri || "";
}

async function copyToPrivate(index: number, source: string, name: string): Promise<FileCopy> {
  const started = Date.now();
  if (!source) return { source, ok: false, ms: 0, error: "no path/contentUri" };
  try {
    await FS.makeDirectoryAsync(SHARE_DIR, { intermediates: true });
    const safe = name.replace(/[^\w.\-]/g, "_") || "shared";
    const target = SHARE_DIR + index + "-" + safe;
    await FS.copyAsync({ from: source, to: target });
    return { source, target, ok: true, ms: Date.now() - started };
  } catch (e) {
    return { source, ok: false, ms: Date.now() - started, error: String(e) };
  }
}

export default function App() {
  const { hasShareIntent, shareIntent, resetShareIntent, error, isReady } = useShareIntent({
    debug: true,
    resetOnBackground: false,
  });
  const [items, setItems] = useState<Received[]>([]);
  const [dbTest, setDbTest] = useState<DbSelfTest | null>(null);
  const lastKey = useRef("");

  useEffect(() => {
    void runDbSelfTest().then((r) => { console.log('[DB_SELFTEST] ' + JSON.stringify(r)); setDbTest(r); });
  }, []);

  useEffect(() => {
    if (!hasShareIntent) return;
    const si = shareIntent;
    const hasContent = !!(si.webUrl || si.text || (si.files && si.files.length > 0));
    if (!hasContent) return;
    const key = JSON.stringify([si.webUrl, si.text, si.type, si.files?.length]);
    if (key === lastKey.current) return;
    lastKey.current = key;

    const at = Date.now();
    const item: Received = {
      key,
      at,
      type: si.type ?? "unknown",
      webUrl: si.webUrl ?? null,
      text: si.text ?? null,
      meta: si.meta,
      files: si.files,
    };
    setItems((prev) => [item, ...prev].slice(0, 20));

    // delivery -> rendered card
    requestAnimationFrame(() => {
      const renderMs = Date.now() - at;
      setItems((prev) => prev.map((it) => (it.key === key ? { ...it, renderMs } : it)));
    });

    // copy shared files into private storage right away
    if (si.files && si.files.length > 0) {
      void (async () => {
        const copies: FileCopy[] = [];
        for (let i = 0; i < si.files!.length; i++) {
          const f = si.files![i];
          copies.push(await copyToPrivate(i, fileSource(f), f.fileName || "shared"));
        }
        setItems((prev) => prev.map((it) => (it.key === key ? { ...it, copies } : it)));
      })();
    }
  }, [hasShareIntent, shareIntent]);

  // after 5 minutes, try to read the original content:// grant again
  useEffect(() => {
    const timer = setInterval(() => {
      setItems((prev) => {
        const newest = prev.find((it) => it.files && it.files.length > 0 && !it.recheck);
        if (!newest) return prev;
        const elapsed = Date.now() - newest.at;
        if (elapsed < RECHECK_AFTER_MS) return prev;

        const f = newest.files![0];
        const source = fileSource(f);
        void (async () => {
          const started = Date.now();
          let ok = false;
          let err: string | undefined;
          try {
            const probe = SHARE_DIR + "recheck-" + Date.now();
            await FS.copyAsync({ from: source, to: probe });
            await FS.deleteAsync(probe, { idempotent: true });
            ok = true;
          } catch (e) {
            err = String(e);
          }
          const result = { at: Date.now(), elapsedMin: +(elapsed / 60000).toFixed(1), ok, ms: Date.now() - started, error: err };
          setItems((all) => all.map((it) => (it.key === newest.key ? { ...it, recheck: result } : it)));
        })();
        return prev;
      });
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <Text style={styles.h1}>Collector M0 · 分享接收探针</Text>
      <Text style={styles.sub}>ready={String(isReady)} hasIntent={String(hasShareIntent)}</Text>
      {dbTest ? (
        <Text style={dbTest.error ? styles.bad : styles.ok}>
          DB 自检: sqlite {dbTest.sqliteVersion} · 表 {dbTest.tables} · FTS {dbTest.ftsTrigram ? "OK" : "FAIL"} ·
          机器学习={dbTest.longQueryRows} 索引={dbTest.shortQueryRows} LIKE={dbTest.likeFallbackRows} ·
          {String(dbTest.error ?? "")}
        </Text>
      ) : (
        <Text style={styles.kv}>DB 自检: 运行中…</Text>
      )}
      {error ? <Text style={styles.err}>error: {error}</Text> : null}

      <Pressable style={styles.btn} onPress={() => { lastKey.current = ""; resetShareIntent(); }}>
        <Text style={styles.btnText}>清空 / 重置</Text>
      </Pressable>

      <ScrollView style={styles.list}>
        {items.length === 0 ? (
          <Text style={styles.empty}>{"等待系统分享…\n（从 B站 / YouTube / Chrome / 相册分享一条进来）"}</Text>
        ) : (
          items.map((it, idx) => (
            <View key={it.key + idx} style={styles.card}>
              <Text style={styles.cardTitle}>#{items.length - idx} · {it.type}</Text>
              <Text style={styles.kv}>收到时间: {new Date(it.at).toLocaleTimeString()}</Text>
              <Text style={styles.kv}>分享→渲染: {it.renderMs !== undefined ? it.renderMs + " ms" : "测量中…"}</Text>
              {it.webUrl ? <Text style={styles.kv}>webUrl: {it.webUrl}</Text> : null}
              {it.text ? <Text style={styles.kv}>text: {it.text.slice(0, 200)}</Text> : null}
              {it.meta ? <Text style={styles.kv}>meta: {JSON.stringify(it.meta)}</Text> : null}

              {it.files?.map((f, j) => (
                <Text key={"f" + j} style={styles.kv}>file: {f.mimeType} {f.fileName} {String(f.size ?? "")}B</Text>
              ))}

              {it.copies
                ? it.copies.map((c, j) => (
                    <Text key={"c" + j} style={c.ok ? styles.ok : styles.bad}>
                      私有副本 {j + 1}: {c.ok ? "成功 " + c.ms + " ms" : "失败 " + (c.error ?? "")}
                    </Text>
                  ))
                : it.files && it.files.length > 0
                ? <Text style={styles.kv}>私有副本: 复制中…</Text>
                : null}

              {it.recheck ? (
                <Text style={it.recheck.ok ? styles.ok : styles.bad}>
                  5 分钟后重读原 URI（{it.recheck.elapsedMin} min）: {it.recheck.ok ? "仍可读 ✅" : "已失效 ❌ " + (it.recheck.error ?? "")}
                </Text>
              ) : it.files && it.files.length > 0 ? (
                <Text style={styles.kv}>5 分钟后重读: 等待中…</Text>
              ) : null}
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
  err: { fontSize: 12, color: "#c00", marginTop: 4 },
  btn: { marginTop: 12, backgroundColor: "#111", paddingVertical: 10, borderRadius: 8, alignItems: "center" },
  btnText: { color: "#fff", fontWeight: "600" },
  list: { marginTop: 16 },
  empty: { color: "#999", lineHeight: 22 },
  card: { borderWidth: 1, borderColor: "#e5e5e5", borderRadius: 10, padding: 12, marginBottom: 12 },
  cardTitle: { fontWeight: "700", marginBottom: 6 },
  kv: { fontSize: 12, color: "#333", marginTop: 2 },
  ok: { fontSize: 12, color: "#0a7d32", marginTop: 2 },
  bad: { fontSize: 12, color: "#c00", marginTop: 2 },
});
