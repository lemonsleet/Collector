/** Relative time per PRD 7.7.4. "刚刚" is deliberately never used. */
export function relativeTime(savedAt: number, now: number = Date.now()): string {
  const diff = Math.max(0, now - savedAt);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diff < hour) {
    return Math.max(1, Math.floor(diff / minute)) + " 分钟前";
  }
  if (diff < day) {
    return Math.floor(diff / hour) + " 小时前";
  }
  if (diff < 7 * day) {
    return Math.floor(diff / day) + " 天前";
  }
  return formatDate(savedAt);
}

export function formatDate(at: number): string {
  const date = new Date(at);
  return date.getFullYear() + "-" + pad2(date.getMonth() + 1) + "-" + pad2(date.getDate());
}

function pad2(value: number): string {
  return value < 10 ? "0" + value : String(value);
}

/** "18:24" for videos under an hour; "1:02:03" above. No "00:00" placeholder. */
export function formatDuration(totalSeconds: number | null): string | null {
  if (totalSeconds === null || totalSeconds <= 0) {
    return null;
  }
  const seconds = Math.floor(totalSeconds % 60);
  const minutes = Math.floor((totalSeconds / 60) % 60);
  const hours = Math.floor(totalSeconds / 3600);
  if (hours > 0) {
    return hours + ":" + pad2(minutes) + ":" + pad2(seconds);
  }
  return minutes + ":" + pad2(seconds);
}

/** Strip the scheme for the preview line; long URLs keep head and tail. */
export function shortUrl(url: string, maxLength = 46): string {
  const withoutScheme = url.replace(/^https?:\/\//i, "").replace(/^www\./i, "");
  if (withoutScheme.length <= maxLength) {
    return withoutScheme;
  }
  const head = Math.ceil((maxLength - 3) / 2);
  const tail = Math.floor((maxLength - 3) / 2);
  return withoutScheme.slice(0, head) + "..." + withoutScheme.slice(withoutScheme.length - tail);
}
