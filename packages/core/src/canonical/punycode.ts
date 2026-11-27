/**
 * RFC 3492 punycode decoder, pure TypeScript.
 *
 * Why not Node's `punycode` module: @collector/core is bundled into Hermes, which has
 * no Node built-ins. Why not a dependency: IDN decoding is ~80 lines and adding a
 * package for it would expand the core dependency surface (ARCHITECTURE §10).
 *
 * The decoder is intentionally lenient: an invalid label is returned unchanged rather
 * than throwing, because a malformed hostname must never break URL display.
 */

const BASE = 36;
const T_MIN = 1;
const T_MAX = 26;
const SKEW = 38;
const DAMP = 700;
const INITIAL_BIAS = 72;
const INITIAL_N = 128;
const MAX_CODE_POINT = 0x10ffff;
const PUNYCODE_PREFIX = "xn--";

/** RFC 3492 bias adaptation. */
function adapt(delta: number, numPoints: number, firstTime: boolean): number {
  let d = firstTime ? Math.floor(delta / DAMP) : Math.floor(delta / 2);
  d += Math.floor(d / numPoints);
  let k = 0;
  while (d > ((BASE - T_MIN) * T_MAX) / 2) {
    d = Math.floor(d / (BASE - T_MIN));
    k += BASE;
  }
  return k + Math.floor(((BASE - T_MIN + 1) * d) / (d + SKEW));
}

/** One punycode digit: 0-25 for a-z/A-Z, 26-35 for 0-9, BASE for anything else. */
function decodeDigit(code: number): number {
  if (code >= 0x30 && code <= 0x39) {
    return code - 0x16; // '0'..'9' -> 26..35
  }
  if (code >= 0x41 && code <= 0x5a) {
    return code - 0x41; // 'A'..'Z' -> 0..25
  }
  if (code >= 0x61 && code <= 0x7a) {
    return code - 0x61; // 'a'..'z' -> 0..25
  }
  return BASE;
}

/**
 * Decode the payload of one punycode label (without the `xn--` prefix).
 * Returns null when the payload is not valid punycode, so callers can keep the
 * original label instead of showing garbage.
 */
export function decodePunycodeLabel(input: string): string | null {
  const output: number[] = [];
  let i = 0;
  let n = INITIAL_N;
  let bias = INITIAL_BIAS;

  let basic = input.lastIndexOf("-");
  if (basic < 0) {
    basic = 0;
  }
  for (let j = 0; j < basic; j += 1) {
    const code = input.charCodeAt(j);
    if (code >= 0x80) {
      return null;
    }
    output.push(code);
  }

  let index = basic > 0 ? basic + 1 : 0;
  while (index < input.length) {
    const oldI = i;
    let weight = 1;
    for (let k = BASE; ; k += BASE) {
      if (index >= input.length) {
        return null;
      }
      const digit = decodeDigit(input.charCodeAt(index));
      index += 1;
      if (digit >= BASE) {
        return null;
      }
      if (digit > Math.floor((Number.MAX_SAFE_INTEGER - i) / weight)) {
        return null;
      }
      i += digit * weight;
      const threshold = k <= bias ? T_MIN : k >= bias + T_MAX ? T_MAX : k - bias;
      if (digit < threshold) {
        break;
      }
      const step = BASE - threshold;
      if (weight > Math.floor(Number.MAX_SAFE_INTEGER / step)) {
        return null;
      }
      weight *= step;
    }

    const outLength = output.length + 1;
    bias = adapt(i - oldI, outLength, oldI === 0);
    n += Math.floor(i / outLength);
    i %= outLength;
    if (n > MAX_CODE_POINT || (n >= 0xd800 && n <= 0xdfff)) {
      return null;
    }
    output.splice(i, 0, n);
    i += 1;
  }

  if (output.length === 0) {
    return null;
  }
  return String.fromCodePoint(...output);
}

function decodeLabel(label: string): string {
  if (!label.startsWith(PUNYCODE_PREFIX)) {
    return label;
  }
  const payload = label.slice(PUNYCODE_PREFIX.length);
  if (payload.length === 0) {
    return label;
  }
  return decodePunycodeLabel(payload) ?? label;
}

/**
 * Decode a hostname from punycode to Unicode, label by label.
 *
 * - case-insensitive `xn--` prefix, output is lower-cased (hostnames are case-insensitive)
 * - a trailing root dot is removed
 * - an invalid `xn--` label is kept verbatim (never throws)
 * - IPv6 literals (`[::1]`) are returned lower-cased but otherwise untouched
 *
 * `decodeHostname("xn--fiqs8s.cn") === "中国.cn"`.
 */
export function decodeHostname(hostname: string): string {
  const lower = hostname.trim().toLowerCase();
  if (lower.length === 0 || lower.startsWith("[")) {
    return lower;
  }
  const withoutRootDot = lower.endsWith(".") ? lower.slice(0, -1) : lower;
  if (withoutRootDot.length === 0) {
    return "";
  }
  return withoutRootDot.split(".").map(decodeLabel).join(".");
}
