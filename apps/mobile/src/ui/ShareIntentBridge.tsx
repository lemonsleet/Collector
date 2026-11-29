import { useRouter } from "expo-router";
import { useShareIntentContext } from "expo-share-intent";
import { useCallback, useEffect, useRef } from "react";

import { ingest } from "../data/ingest";
import { useFeedStore } from "../state/feedStore";
import { t } from "../i18n/copy";
import { toSharePayload, type SharePayload } from "../platform/shareIntent";
import { error, success, warning } from "./haptics";
import { useToast } from "./toast";

/**
 * Share intake lives above the Stack so a share lands even when the user is on
 * the detail page. Success/failure feedback is the UndoToast family (PRD 7.2).
 */
export function ShareIntentBridge() {
  const { isReady, hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const router = useRouter();
  const { show } = useToast();
  const processedKey = useRef("");

  const openItem = useCallback(
    (id: string) => {
      router.push({ pathname: "/item/[id]", params: { id } });
    },
    [router],
  );

  const run = useCallback(
    async (payload: SharePayload) => {
      try {
        const result = await ingest(payload.input);
        resetShareIntent();
        /*
         * Refresh the Feed explicitly instead of relying on the change bus alone.
         *
         * The bus does fire (insertNew notifies), but it is a best-effort signal: it
         * only updates a list that is already mounted and listening, and a share that
         * arrives while the app is launching -- or while another route is on top --
         * could land in SQLite with nothing re-reading it. That is the reported
         * "shared it, toast said saved, but the list is empty" case. This await makes
         * the refresh part of the save, so the toast and the row appear together.
         */
        if (!result.duplicated) {
          await useFeedStore.getState().load({ silent: true });
        }
        if (result.duplicated) {
          warning();
          show({
            kind: "already",
            text: t.save.alreadySaved,
            actionLabel: t.common.viewItem,
            onAction: () => openItem(result.item.id),
          });
        } else if (result.savedAsNote) {
          show({
            kind: "saved",
            text: t.save.savedAsNote,
            actionLabel: t.common.viewItem,
            onAction: () => openItem(result.item.id),
          });
        } else if (payload.ignoredFiles > 0) {
          show({
            kind: "saved",
            text: t.save.savedFirstImage,
            actionLabel: t.common.viewItem,
            onAction: () => openItem(result.item.id),
          });
        } else {
          show({
            kind: "saved",
            text: t.save.saved,
            actionLabel: t.common.viewItem,
            onAction: () => openItem(result.item.id),
          });
        }
        if (!result.duplicated) {
          success();
        }
      } catch {
        error();
        show({
          kind: "failed",
          text: t.save.saveFailedShort,
          actionLabel: t.common.retry,
          onAction: () => {
            void run(payload);
          },
        });
      }
    },
    [openItem, resetShareIntent, show],
  );

  useEffect(() => {
    // A reset (including our own) arms the bridge for the next identical share.
    if (!hasShareIntent) {
      processedKey.current = "";
      return;
    }
    if (!isReady) {
      return;
    }
    const payload = toSharePayload(shareIntent);
    if (payload === null) {
      resetShareIntent();
      if ((shareIntent.files?.length ?? 0) > 0) {
        error();
        show({ kind: "failed", text: t.save.fileUnsupported });
      }
      return;
    }
    const key = [
      shareIntent.webUrl ?? "",
      shareIntent.text ?? "",
      ...(shareIntent.files ?? []).map((file) => file.fileName + ":" + file.mimeType),
    ].join("|");
    if (key === processedKey.current) {
      return;
    }
    processedKey.current = key;
    void run(payload);
  }, [hasShareIntent, isReady, resetShareIntent, run, shareIntent]);

  return null;
}
