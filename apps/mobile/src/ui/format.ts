import { t } from "../i18n/copy";

/**
 * Relative time per PRD 7.7.4. "just now" is deliberately never used, so one
 * minute is the smallest unit.
 *
 * The phrase comes from copy (t.time), never from suffix concatenation: the zh
 * and en patterns differ, and en also inflects the singular ("1 hour ago" vs
 * "2 hours ago"), which one shared pattern cannot express.
 */
export function relativeTime(savedAt: number, now: number = Date.now()): string {
  const diff = Math.max(0, now - savedAt);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diff < hour) {
    return t.time.minutesAgo(Math.max(1, Math.floor(diff / minute)));
  }
  if (diff < day) {
    return t.time.hoursAgo(Math.floor(diff / hour));
  }
  if (diff < 7 * day) {
    return t.time.daysAgo(Math.floor(diff / day));
  }
  return formatDate(savedAt);
}

/**
 * Absolute date: zh keeps the numeric "2026-11-18", en renders "Nov 18, 2026".
 *
 * The shape itself lives in copy (t.time.date) instead of branching on a locale
 * here, and it is fed local date parts, so no timezone shift can move the day.
 */
export function formatDate(at: number): string {
  const date = new Date(at);
  return t.time.date(date.getFullYear(), date.getMonth() + 1, date.getDate());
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
