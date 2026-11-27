import { describe, expect, it } from "vitest";

import { QrEncodeError, encodeQr, formatBits, qrRows, utf8Bytes } from "./encode";
import type { QrCode } from "./encode";

/**
 * Independent reverse decoder used only by tests.
 *
 * It does not reuse the encoder's matrices: it rebuilds the function-pattern map
 * from the spec, reads both format-info copies through a BCH remainder check, then
 * unmasks, deinterleaves and verifies every Reed-Solomon block by evaluating its
 * syndromes. A round trip through this decoder proves the symbol is a valid QR,
 * not merely self-consistent.
 */

const EC_CODEWORDS: Record<number, number> = {
  1: 10,
  2: 16,
  3: 26,
  4: 18,
  5: 24,
  6: 16,
  7: 18,
  8: 22,
  9: 22,
  10: 26,
};
const DATA_BLOCKS: Record<number, readonly number[]> = {
  1: [16],
  2: [28],
  3: [44],
  4: [32, 32],
  5: [43, 43],
  6: [27, 27, 27, 27],
  7: [31, 31, 31, 31],
  8: [38, 38, 39, 39],
  9: [36, 36, 36, 37, 37],
  10: [43, 43, 43, 43, 44],
};
const ALIGNMENT: Record<number, readonly number[]> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};
const TOTAL_CODEWORDS: Record<number, number> = {
  1: 26,
  2: 44,
  3: 70,
  4: 100,
  5: 134,
  6: 172,
  7: 196,
  8: 242,
  9: 292,
  10: 346,
};
const CAPACITY: Record<number, number> = {
  1: 14,
  2: 26,
  3: 42,
  4: 62,
  5: 84,
  6: 106,
  7: 122,
  8: 152,
  9: 180,
  10: 213,
};

function sizeFor(version: number): number {
  return version * 4 + 17;
}

function cellKey(row: number, col: number): string {
  return row + "," + col;
}

function functionCells(version: number): Set<string> {
  const size = sizeFor(version);
  const cells = new Set<string>();
  const fill = (row: number, col: number): void => {
    if (row >= 0 && row < size && col >= 0 && col < size) {
      cells.add(cellKey(row, col));
    }
  };

  for (const [centerRow, centerCol] of [
    [3, 3],
    [3, size - 4],
    [size - 4, 3],
  ] as const) {
    for (let dr = -4; dr <= 4; dr += 1) {
      for (let dc = -4; dc <= 4; dc += 1) {
        fill(centerRow + dr, centerCol + dc);
      }
    }
  }

  for (let i = 8; i < size - 8; i += 1) {
    fill(6, i);
    fill(i, 6);
  }

  const alignment = ALIGNMENT[version] as readonly number[];
  for (const row of alignment) {
    for (const col of alignment) {
      const atFinder =
        (row === 6 && col === 6) ||
        (row === 6 && col === size - 7) ||
        (row === size - 7 && col === 6);
      if (atFinder) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          fill(row + dr, col + dc);
        }
      }
    }
  }

  // Format info, both copies, plus the dark module.
  for (let i = 0; i <= 5; i += 1) {
    fill(i, 8);
    fill(8, i);
  }
  fill(7, 8);
  fill(8, 8);
  fill(8, 7);
  for (let i = 0; i < 8; i += 1) {
    fill(8, size - 1 - i);
  }
  for (let i = 0; i < 7; i += 1) {
    fill(size - 1 - i, 8);
  }
  fill(size - 8, 8);

  if (version >= 7) {
    for (let i = 0; i < 18; i += 1) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      fill(b, a);
      fill(a, b);
    }
  }
  return cells;
}

/** Polynomial remainder over GF(2), used to validate BCH words. */
function polyMod(value: number, divisor: number): number {
  let divisorBits = 0;
  for (let probe = divisor; probe > 0; probe >>>= 1) {
    divisorBits += 1;
  }
  let result = value;
  for (let shift = 31; shift >= divisorBits - 1; shift -= 1) {
    if (((result >>> shift) & 1) !== 0) {
      result ^= divisor << (shift - (divisorBits - 1));
    }
  }
  return result;
}

function readBit(matrix: readonly (readonly boolean[])[], row: number, col: number): number {
  return matrix[row]?.[col] === true ? 1 : 0;
}

const FORMAT_COPY_ONE: ReadonlyArray<readonly [number, number]> = [
  [0, 8],
  [1, 8],
  [2, 8],
  [3, 8],
  [4, 8],
  [5, 8],
  [7, 8],
  [8, 8],
  [8, 7],
  [8, 5],
  [8, 4],
  [8, 3],
  [8, 2],
  [8, 1],
  [8, 0],
];

function formatCopyTwo(size: number): ReadonlyArray<readonly [number, number]> {
  const cells: Array<readonly [number, number]> = [];
  for (let i = 0; i < 8; i += 1) {
    cells.push([8, size - 1 - i]);
  }
  for (let i = 8; i < 15; i += 1) {
    cells.push([size - 15 + i, 8]);
  }
  return cells;
}

function readFormat(matrix: readonly (readonly boolean[])[], size: number): number {
  let first = 0;
  FORMAT_COPY_ONE.forEach(([row, col], index) => {
    first |= readBit(matrix, row, col) << index;
  });
  let second = 0;
  formatCopyTwo(size).forEach(([row, col], index) => {
    second |= readBit(matrix, row, col) << index;
  });
  expect(second).toBe(first);
  expect(polyMod(first ^ 0x5412, 0x537)).toBe(0);
  const data = (first ^ 0x5412) >>> 10;
  expect(data >>> 3).toBe(0); // ECC level M
  return data & 7;
}

function gfMultiplySlow(a: number, b: number): number {
  let left = a;
  let right = b;
  let result = 0;
  while (right > 0) {
    if ((right & 1) !== 0) {
      result ^= left;
    }
    right >>>= 1;
    left <<= 1;
    if ((left & 0x100) !== 0) {
      left ^= 0x11d;
    }
  }
  return result;
}

function alphaPower(exponent: number): number {
  let value = 1;
  for (let i = 0; i < exponent; i += 1) {
    value = gfMultiplySlow(value, 2);
  }
  return value;
}

function decodePayload(code: QrCode): string {
  const size = code.size;
  const version = Math.round((size - 17) / 4);
  const reserved = functionCells(version);
  const mask = readFormat(code.modules, size);

  if (version >= 7) {
    // Version information lives in two 6x3 blocks and carries a BCH(18,6) word.
    let topRight = 0;
    let bottomLeft = 0;
    for (let i = 0; i < 18; i += 1) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      topRight |= readBit(code.modules, b, a) << i;
      bottomLeft |= readBit(code.modules, a, b) << i;
    }
    expect(bottomLeft).toBe(topRight);
    expect(topRight >>> 12).toBe(version);
    expect(polyMod(topRight, 0x1f25)).toBe(0);
  }

  const cells: Array<readonly [number, number]> = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) {
      right = 5;
    }
    for (let vert = 0; vert < size; vert += 1) {
      for (let j = 0; j < 2; j += 1) {
        const col = right - j;
        const upward = ((right + 1) & 2) === 0;
        const row = upward ? size - 1 - vert : vert;
        if (!reserved.has(cellKey(row, col))) {
          cells.push([row, col]);
        }
      }
    }
  }

  const bits: number[] = [];
  const total = TOTAL_CODEWORDS[version] as number;
  for (let i = 0; i < total * 8; i += 1) {
    const [row, col] = cells[i] as readonly [number, number];
    const masked = readBit(code.modules, row, col) === 1;
    const maskOn = maskBit(row, col, mask);
    bits.push(masked !== maskOn ? 1 : 0);
  }

  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) {
      byte = (byte << 1) | (bits[i + j] as number);
    }
    codewords.push(byte);
  }

  const dataLengths = DATA_BLOCKS[version] as readonly number[];
  const ecLength = EC_CODEWORDS[version] as number;
  const blocks = dataLengths.map((length) => ({
    data: [] as number[],
    ecc: [] as number[],
    length,
  }));
  let cursor = 0;
  const maxLength = Math.max(...dataLengths);
  for (let i = 0; i < maxLength; i += 1) {
    for (const block of blocks) {
      if (i < block.length) {
        block.data.push(codewords[cursor] as number);
        cursor += 1;
      }
    }
  }
  for (let i = 0; i < ecLength; i += 1) {
    for (const block of blocks) {
      block.ecc.push(codewords[cursor] as number);
      cursor += 1;
    }
  }
  expect(cursor).toBe(total);

  for (const block of blocks) {
    const polynomial = [...block.data, ...block.ecc];
    for (let i = 0; i < ecLength; i += 1) {
      const x = alphaPower(i);
      let acc = 0;
      for (const coefficient of polynomial) {
        acc = gfMultiplySlow(acc, x) ^ coefficient;
      }
      expect(acc).toBe(0);
    }
  }

  const payload = blocks.flatMap((block) => block.data);
  let bitCursor = 0;
  const takeBits = (count: number): number => {
    let value = 0;
    for (let i = 0; i < count; i += 1) {
      const byte = payload[bitCursor >>> 3] as number;
      value = (value << 1) | ((byte >>> (7 - (bitCursor & 7))) & 1);
      bitCursor += 1;
    }
    return value;
  };
  expect(takeBits(4)).toBe(0b0100);
  const length = takeBits(version <= 9 ? 8 : 16);
  let text = "";
  for (let i = 0; i < length; i += 1) {
    text += String.fromCharCode(takeBits(8));
  }
  return text;
}

function maskBit(row: number, col: number, mask: number): boolean {
  switch (mask) {
    case 0:
      return (row + col) % 2 === 0;
    case 1:
      return row % 2 === 0;
    case 2:
      return col % 3 === 0;
    case 3:
      return (row + col) % 3 === 0;
    case 4:
      return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5:
      return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6:
      return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    case 7:
      return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
    default:
      throw new Error("bad mask");
  }
}

function expectStructuralPatterns(code: QrCode): void {
  const size = code.size;
  const modules = code.modules;
  // Finder pattern: 7x7 dark ring, 5x5 light ring, 3x3 dark center.
  expect(modules[0]?.[0]).toBe(true);
  expect(modules[0]?.[6]).toBe(true);
  expect(modules[1]?.[1]).toBe(false);
  expect(modules[1]?.[2]).toBe(false);
  expect(modules[2]?.[2]).toBe(true);
  expect(modules[3]?.[3]).toBe(true);
  expect(modules[0]?.[7]).toBe(false); // separator
  // Timing patterns alternate from column/row 8.
  expect(modules[6]?.[8]).toBe(true);
  expect(modules[6]?.[9]).toBe(false);
  expect(modules[8]?.[6]).toBe(true);
  expect(modules[9]?.[6]).toBe(false);
  // Dark module.
  expect(modules[size - 8]?.[8]).toBe(true);
  // Both format copies are already validated by readFormat inside decodePayload.
  expect(code.modules).toHaveLength(size);
  expect(code.modules[0]).toHaveLength(size);
}

describe("formatBits", () => {
  it("matches the ISO example for ECC M / mask 0", () => {
    expect(formatBits(0)).toBe(0x5412);
  });
});

describe("utf8Bytes", () => {
  it("encodes ASCII, CJK and astral code points without TextEncoder", () => {
    expect(utf8Bytes("A")).toEqual([0x41]);
    expect(utf8Bytes("中")).toEqual([0xe4, 0xb8, 0xad]);
    expect(utf8Bytes("😀")).toEqual([0xf0, 0x9f, 0x98, 0x80]);
  });
});

describe("encodeQr round trip", () => {
  it("encodes a short ASCII payload as version 1 and decodes it back", () => {
    const code = encodeQr("HELLO WORLD", { mask: 0 });
    expect(code.version).toBe(1);
    expect(code.size).toBe(21);
    expect(code.mask).toBe(0);
    expectStructuralPatterns(code);
    expect(decodePayload(code)).toBe("HELLO WORLD");
  });

  it("round-trips every version 1-10 with its maximum byte capacity", () => {
    for (let version = 1; version <= 10; version += 1) {
      const capacity = CAPACITY[version] as number;
      const text = "A".repeat(capacity);
      const code = encodeQr(text, { version, mask: version % 8 });
      expect(code.version).toBe(version);
      expect(code.size).toBe(sizeFor(version));
      expectStructuralPatterns(code);
      expect(decodePayload(code)).toBe(text);
    }
  });

  it("round-trips a real-length Bilibili login URL with the auto-chosen mask", () => {
    const url =
      "https://passport.bilibili.com/h5-app/passport/login?gourl=" +
      encodeURIComponent("https://www.bilibili.com") +
      "&qrcode_key=0123456789abcdef0123456789abcdef";
    const code = encodeQr(url);
    expect(code.version).toBeGreaterThanOrEqual(6);
    expect(code.mask).toBeGreaterThanOrEqual(0);
    expect(code.mask).toBeLessThanOrEqual(7);
    expectStructuralPatterns(code);
    expect(decodePayload(code)).toBe(url);
  });

  it("silently forces a bigger version when the caller asks for one", () => {
    const code = encodeQr("HI", { version: 7, mask: 3 });
    expect(code.version).toBe(7);
    expect(code.size).toBe(45);
    expect(decodePayload(code)).toBe("HI");
  });
});

describe("encodeQr limits", () => {
  it("rejects a payload above version 10 capacity", () => {
    expect(() => encodeQr("A".repeat(214))).toThrow(QrEncodeError);
  });

  it("rejects an impossible forced version or mask", () => {
    expect(() => encodeQr("A", { version: 11 })).toThrow(QrEncodeError);
    expect(() => encodeQr("A", { mask: 8 })).toThrow(QrEncodeError);
    expect(() => encodeQr("A".repeat(15), { version: 1 })).toThrow(QrEncodeError);
  });

  it("is deterministic for the same input and mask", () => {
    const first = qrRows(encodeQr("HELLO WORLD", { mask: 4 }));
    const second = qrRows(encodeQr("HELLO WORLD", { mask: 4 }));
    expect(first).toEqual(second);
  });
});
