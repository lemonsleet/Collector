/**
 * UUIDv7 generator (ARCHITECTURE §3.2: item ids are time-ordered for pagination).
 *
 * Hermes exposes globalThis.crypto.getRandomValues on SDK 57; the Math.random
 * branch keeps ids valid on engines without it. Uniqueness, not secrecy, is the
 * requirement here.
 */
const HEX = "0123456789abcdef";

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  const cryptoApi = (
    globalThis as {
      crypto?: { getRandomValues?: (target: Uint8Array) => Uint8Array };
    }
  ).crypto;
  if (cryptoApi?.getRandomValues !== undefined) {
    cryptoApi.getRandomValues(bytes);
    return bytes;
  }
  for (let i = 0; i < length; i += 1) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

function hexByte(value: number): string {
  return HEX[(value >> 4) & 0x0f] + HEX[value & 0x0f];
}

/** RFC 9562 UUIDv7: 48-bit unix_ms | ver 7 | 12-bit rand | var 10 | 62-bit rand. */
export function uuidv7(now: number = Date.now()): string {
  const bytes = randomBytes(16);

  bytes[0] = Math.floor(now / 2 ** 40) & 0xff;
  bytes[1] = Math.floor(now / 2 ** 32) & 0xff;
  bytes[2] = Math.floor(now / 2 ** 24) & 0xff;
  bytes[3] = Math.floor(now / 2 ** 16) & 0xff;
  bytes[4] = Math.floor(now / 2 ** 8) & 0xff;
  bytes[5] = now & 0xff;

  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex: string[] = [];
  for (let i = 0; i < bytes.length; i += 1) {
    hex.push(hexByte(bytes[i]));
  }
  return (
    hex.slice(0, 4).join("") +
    "-" +
    hex.slice(4, 6).join("") +
    "-" +
    hex.slice(6, 8).join("") +
    "-" +
    hex.slice(8, 10).join("") +
    "-" +
    hex.slice(10, 16).join("")
  );
}
