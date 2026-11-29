import { useEffect, useState } from "react";
import { Image, View, type ImageStyle, type StyleProp } from "react-native";

import { fetchCoverToCache } from "../../data/coverCache";

export interface RemoteImageProps {
  readonly uri: string;
  readonly style: StyleProp<ImageStyle>;
  readonly resizeMode?: "cover" | "contain";
  readonly className?: string;
  /** Rendered when the cover cannot be loaded; keeps the frame, says why. */
  readonly fallback?: React.ReactNode;
  readonly accessibilityLabel?: string;
}

/**
 * A cover image that can actually load from a hostile CDN (BUG-023).
 *
 * Two separate problems, both fixed here:
 *
 * 1. Some hosts (Wikimedia among them) answer a request with no usable
 *    User-Agent with 403. RN's Android image loader is Fresco over OkHttp and
 *    sends its own default UA, so those covers silently failed to load while the
 *    URL was perfectly correct.
 * 2. The obvious fix -- `<Image source={{ uri, headers }} />` -- does NOT work on
 *    this app: Fabric's ImageProps has no `headers` prop, so the value is dropped
 *    before it reaches Fresco (verified in react-native 0.86.3:
 *    ReactCommon/react/renderer/components/image/ImageProps.cpp lists source,
 *    resizeMode, ... and no headers).
 *
 * So the bytes are fetched once through the app's own HTTP client -- which
 * already sends the right UA and already knows about timeouts -- written into the
 * cache directory, and rendered from `file://`. Fresco loads local files without
 * any network negotiation, so the header problem cannot come back.
 *
 * A local cover (an image item's own copy) skips all of this: it is already a
 * file URI and there is no host to refuse it.
 */
export function RemoteImage({
  uri,
  style,
  resizeMode = "cover",
  className,
  fallback = null,
  accessibilityLabel,
}: RemoteImageProps) {
  // A file:// cover is already local; only a remote one needs the cache hop.
  const isRemote = /^https?:/i.test(uri);
  const [resolved, setResolved] = useState<string | null>(isRemote ? null : uri);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isRemote) {
      setResolved(uri);
      setFailed(false);
      return;
    }
    let active = true;
    setResolved(null);
    setFailed(false);
    void fetchCoverToCache(uri)
      .then((localPath) => {
        if (active) {
          setResolved(localPath);
        }
      })
      .catch(() => {
        if (active) {
          setFailed(true);
        }
      });
    return () => {
      active = false;
    };
  }, [isRemote, uri]);

  if (failed || resolved === null) {
    // One frame either way: the placeholder box while downloading, the caller's
    // fallback text once the download is known to have failed.
    return (
      <View style={style} className={"items-center justify-center " + (className ?? "")}>
        {failed ? fallback : null}
      </View>
    );
  }

  return (
    <Image
      source={{ uri: resolved }}
      style={style}
      resizeMode={resizeMode}
      className={className}
      accessibilityLabel={accessibilityLabel}
      onError={() => setFailed(true)}
    />
  );
}
