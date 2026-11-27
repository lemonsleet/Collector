/**
 * Dependency-free QR Code (Model 2) encoder, byte mode, error correction M,
 * versions 1-10.
 *
 * Why it exists: the Bilibili login screen must render a scannable QR of the URL
 * the passport API returns, and the project forbids adding a native QR/scanning
 * dependency (IMPORT-BILIBILI §1, this task's hard constraint). Core is
 * platform-free, so the matrix is computed here and the app only draws View runs.
 *
 * Scope is deliberately the smallest correct implementation: byte mode (the login
 * URL is ASCII), ECC level M, versions 1-10 (up to 213 bytes), all eight masks
 * with the standard penalty rules. The output is checked in tests by an
 * independent reverse decoder (format/version BCH, RS syndromes, payload).
 */

export interface QrCode {
  /** QR version 1-10. */
  readonly version: number;
  /** Modules per side, quiet zone excluded. */
  readonly size: number;
  /** Mask pattern 0-7 that was applied. */
  readonly mask: number;
  /** Row-major module matrix; true = dark. */
  readonly modules: readonly (readonly boolean[])[];
}

export type QrEncodeErrorKind = "too_long" | "invalid_version" | "invalid_mask";

export class QrEncodeError extends Error {
  readonly kind: QrEncodeErrorKind;

  constructor(kind: QrEncodeErrorKind, message: string) {
    super(message);
    this.name = "QrEncodeError";
    this.kind = kind;
  }
}

export interface QrEncodeOptions {
  /** Force a version (1-10); otherwise the smallest fitting one is chosen. */
  readonly version?: number;
  /** Force a mask (0-7); otherwise the lowest-penalty mask is chosen. */
  readonly mask?: number;
  /** Upper bound when choosing a version; defaults to 10. */
  readonly maxVersion?: number;
}

interface BlockGroup {
  readonly count: number;
  readonly dataCodewords: number;
}

interface VersionSpec {
  readonly version: number;
  readonly totalCodewords: number;
  readonly ecCodewordsPerBlock: number;
  readonly groups: readonly BlockGroup[];
  readonly alignment: readonly number[];
  readonly remainderBits: number;
}

/**
 * ECC level M block structure (ISO/IEC 18004 table 9). Data codewords per version
 * equal totalCodewords - ecCodewordsPerBlock * blockCount; the encoder asserts
 * that identity at module load so a typo cannot silently produce a bad symbol.
 */
const VERSIONS: readonly VersionSpec[] = [
  {
    version: 1,
    totalCodewords: 26,
    ecCodewordsPerBlock: 10,
    groups: [{ count: 1, dataCodewords: 16 }],
    alignment: [],
    remainderBits: 0,
  },
  {
    version: 2,
    totalCodewords: 44,
    ecCodewordsPerBlock: 16,
    groups: [{ count: 1, dataCodewords: 28 }],
    alignment: [6, 18],
    remainderBits: 7,
  },
  {
    version: 3,
    totalCodewords: 70,
    ecCodewordsPerBlock: 26,
    groups: [{ count: 1, dataCodewords: 44 }],
    alignment: [6, 22],
    remainderBits: 7,
  },
  {
    version: 4,
    totalCodewords: 100,
    ecCodewordsPerBlock: 18,
    groups: [{ count: 2, dataCodewords: 32 }],
    alignment: [6, 26],
    remainderBits: 7,
  },
  {
    version: 5,
    totalCodewords: 134,
    ecCodewordsPerBlock: 24,
    groups: [{ count: 2, dataCodewords: 43 }],
    alignment: [6, 30],
    remainderBits: 7,
  },
  {
    version: 6,
    totalCodewords: 172,
    ecCodewordsPerBlock: 16,
    groups: [{ count: 4, dataCodewords: 27 }],
    alignment: [6, 34],
    remainderBits: 7,
  },
  {
    version: 7,
    totalCodewords: 196,
    ecCodewordsPerBlock: 18,
    groups: [{ count: 4, dataCodewords: 31 }],
    alignment: [6, 22, 38],
    remainderBits: 0,
  },
  {
    version: 8,
    totalCodewords: 242,
    ecCodewordsPerBlock: 22,
    groups: [
      { count: 2, dataCodewords: 38 },
      { count: 2, dataCodewords: 39 },
    ],
    alignment: [6, 24, 42],
    remainderBits: 0,
  },
  {
    version: 9,
    totalCodewords: 292,
    ecCodewordsPerBlock: 22,
    groups: [
      { count: 3, dataCodewords: 36 },
      { count: 2, dataCodewords: 37 },
    ],
    alignment: [6, 26, 46],
    remainderBits: 0,
  },
  {
    version: 10,
    totalCodewords: 346,
    ecCodewordsPerBlock: 26,
    groups: [
      { count: 4, dataCodewords: 43 },
      { count: 1, dataCodewords: 44 },
    ],
    alignment: [6, 28, 50],
    remainderBits: 0,
  },
];

/** Largest version this encoder can produce. */
export const QR_MAX_VERSION = 10;

/** ECC level M, encoded in the five format bits as 0b00. */
const ECC_LEVEL_M_BITS = 0;

export function qrDataCodewordCount(spec: VersionSpec): number {
  let data = 0;
  for (const group of spec.groups) {
    data += group.count * group.dataCodewords;
  }
  return data;
}

function blockCount(spec: VersionSpec): number {
  let count = 0;
  for (const group of spec.groups) {
    count += group.count;
  }
  return count;
}

for (const spec of VERSIONS) {
  const expected = qrDataCodewordCount(spec) + spec.ecCodewordsPerBlock * blockCount(spec);
  if (expected !== spec.totalCodewords) {
    throw new Error("QR version table is inconsistent at version " + spec.version);
  }
}

/* ------------------------------------------------------------------ *
 * GF(256) and Reed-Solomon
 * ------------------------------------------------------------------ */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

{
  let value = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = value;
    GF_LOG[value] = i;
    value <<= 1;
    if ((value & 0x100) !== 0) {
      value ^= 0x11d;
    }
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255] as number;
  }
}

function gfMultiply(a: number, b: number): number {
  if (a === 0 || b === 0) {
    return 0;
  }
  return GF_EXP[(GF_LOG[a] as number) + (GF_LOG[b] as number)] as number;
}

/** Generator polynomial coefficients for \`degree\` ECC codewords (monic, leading 1 dropped). */
function rsDivisor(degree: number): number[] {
  const result: number[] = new Array<number>(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i += 1) {
    for (let j = 0; j < degree; j += 1) {
      result[j] = gfMultiply(result[j] as number, root);
      if (j + 1 < degree) {
        result[j] = (result[j] as number) ^ (result[j + 1] as number);
      }
    }
    root = gfMultiply(root, 0x02);
  }
  return result;
}

function rsRemainder(data: readonly number[], divisor: readonly number[]): number[] {
  const result: number[] = divisor.map(() => 0);
  for (const byte of data) {
    const factor = byte ^ (result.shift() as number);
    result.push(0);
    for (let i = 0; i < divisor.length; i += 1) {
      result[i] = (result[i] as number) ^ gfMultiply(divisor[i] as number, factor);
    }
  }
  return result;
}

/* ------------------------------------------------------------------ *
 * Bit buffer and data codewords
 * ------------------------------------------------------------------ */

class BitBuffer {
  private readonly bits: number[] = [];

  append(value: number, length: number): void {
    for (let i = length - 1; i >= 0; i -= 1) {
      this.bits.push((value >>> i) & 1);
    }
  }

  get length(): number {
    return this.bits.length;
  }

  /** Byte-aligned bytes; the caller pads to an 8-bit boundary first. */
  toBytes(): number[] {
    const bytes: number[] = [];
    for (let i = 0; i < this.bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j += 1) {
        byte = (byte << 1) | (this.bits[i + j] ?? 0);
      }
      bytes.push(byte);
    }
    return bytes;
  }

  bitAt(index: number): number {
    return this.bits[index] ?? 0;
  }
}

/** UTF-8 bytes without TextEncoder (Hermes may not provide one). */
export function utf8Bytes(text: string): number[] {
  const bytes: number[] = [];
  for (const char of text) {
    const codePoint = char.codePointAt(0) ?? 0;
    if (codePoint <= 0x7f) {
      bytes.push(codePoint);
    } else if (codePoint <= 0x7ff) {
      bytes.push(0xc0 | (codePoint >>> 6), 0x80 | (codePoint & 0x3f));
    } else if (codePoint <= 0xffff) {
      bytes.push(
        0xe0 | (codePoint >>> 12),
        0x80 | ((codePoint >>> 6) & 0x3f),
        0x80 | (codePoint & 0x3f),
      );
    } else {
      bytes.push(
        0xf0 | (codePoint >>> 18),
        0x80 | ((codePoint >>> 12) & 0x3f),
        0x80 | ((codePoint >>> 6) & 0x3f),
        0x80 | (codePoint & 0x3f),
      );
    }
  }
  return bytes;
}

function characterCountBits(version: number): number {
  return version <= 9 ? 8 : 16;
}

/** Maximum byte-mode payload for one version (header included). */
function byteCapacity(spec: VersionSpec): number {
  const dataBits = qrDataCodewordCount(spec) * 8 - 4 - characterCountBits(spec.version);
  return Math.floor(dataBits / 8);
}

function buildDataCodewords(bytes: readonly number[], spec: VersionSpec): number[] {
  const capacityBits = qrDataCodewordCount(spec) * 8;
  const buffer = new BitBuffer();
  buffer.append(0b0100, 4);
  buffer.append(bytes.length, characterCountBits(spec.version));
  for (const byte of bytes) {
    buffer.append(byte, 8);
  }

  const terminator = Math.min(4, capacityBits - buffer.length);
  if (terminator > 0) {
    buffer.append(0, terminator);
  }
  while (buffer.length % 8 !== 0) {
    buffer.append(0, 1);
  }
  const padBytes = [0xec, 0x11];
  let padIndex = 0;
  while (buffer.length < capacityBits) {
    buffer.append(padBytes[padIndex % 2] as number, 8);
    padIndex += 1;
  }
  return buffer.toBytes();
}

/** Split into blocks, append ECC, then interleave per the spec. */
function interleaveCodewords(dataCodewords: readonly number[], spec: VersionSpec): number[] {
  const blocks: Array<{ data: number[]; ecc: number[] }> = [];
  let offset = 0;
  for (const group of spec.groups) {
    for (let i = 0; i < group.count; i += 1) {
      const data = dataCodewords.slice(offset, offset + group.dataCodewords);
      offset += group.dataCodewords;
      blocks.push({ data, ecc: rsRemainder(data, rsDivisor(spec.ecCodewordsPerBlock)) });
    }
  }

  const result: number[] = [];
  let maxDataLength = 0;
  for (const block of blocks) {
    maxDataLength = Math.max(maxDataLength, block.data.length);
  }
  for (let i = 0; i < maxDataLength; i += 1) {
    for (const block of blocks) {
      const value = block.data[i];
      if (value !== undefined) {
        result.push(value);
      }
    }
  }
  for (let i = 0; i < spec.ecCodewordsPerBlock; i += 1) {
    for (const block of blocks) {
      result.push(block.ecc[i] as number);
    }
  }
  return result;
}

/* ------------------------------------------------------------------ *
 * Matrix construction
 * ------------------------------------------------------------------ */

type Grid = boolean[][];

function grid(size: number): Grid {
  return Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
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
      throw new QrEncodeError("invalid_mask", "QR mask must be 0-7");
  }
}

/** BCH(15,5) format word for ECC M and one mask, already XORed with 0x5412. */
export function formatBits(mask: number): number {
  const data = (ECC_LEVEL_M_BITS << 3) | mask;
  let remainder = data;
  for (let i = 0; i < 10; i += 1) {
    remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
  }
  return ((data << 10) | remainder) ^ 0x5412;
}

/** BCH(18,6) version word for versions >= 7. */
export function versionBits(version: number): number {
  let remainder = version;
  for (let i = 0; i < 12; i += 1) {
    remainder = (remainder << 1) ^ ((remainder >>> 11) * 0x1f25);
  }
  return (version << 12) | remainder;
}

function buildMatrix(spec: VersionSpec, codewords: readonly number[], mask: number): Grid {
  const size = spec.version * 4 + 17;
  const modules = grid(size);
  const reserved = grid(size);

  const setFunction = (row: number, col: number, dark: boolean): void => {
    modules[row]![col] = dark;
    reserved[row]![col] = true;
  };
  const reserve = (row: number, col: number): void => {
    reserved[row]![col] = true;
  };

  // Finder patterns plus their light separators. Distance 0-1 center dark,
  // 2 light ring, 3 dark ring, 4 separator.
  const drawFinder = (centerRow: number, centerCol: number): void => {
    for (let dr = -4; dr <= 4; dr += 1) {
      for (let dc = -4; dc <= 4; dc += 1) {
        const row = centerRow + dr;
        const col = centerCol + dc;
        if (row < 0 || row >= size || col < 0 || col >= size) {
          continue;
        }
        const distance = Math.max(Math.abs(dr), Math.abs(dc));
        setFunction(row, col, distance !== 2 && distance !== 4);
      }
    }
  };
  drawFinder(3, 3);
  drawFinder(3, size - 4);
  drawFinder(size - 4, 3);

  // Timing patterns.
  for (let i = 8; i < size - 8; i += 1) {
    setFunction(6, i, i % 2 === 0);
    setFunction(i, 6, i % 2 === 0);
  }

  // Alignment patterns, skipping the three finder corners.
  const alignment = spec.alignment;
  for (let i = 0; i < alignment.length; i += 1) {
    for (let j = 0; j < alignment.length; j += 1) {
      const row = alignment[i] as number;
      const col = alignment[j] as number;
      const atFinder =
        (row === 6 && col === 6) ||
        (row === 6 && col === size - 7) ||
        (row === size - 7 && col === 6);
      if (atFinder) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const distance = Math.max(Math.abs(dr), Math.abs(dc));
          setFunction(row + dr, col + dc, distance !== 1);
        }
      }
    }
  }

  // Dark module and reserved format areas.
  setFunction(size - 8, 8, true);
  for (let i = 0; i <= 5; i += 1) {
    reserve(i, 8);
  }
  reserve(7, 8);
  reserve(8, 8);
  reserve(8, 7);
  for (let i = 0; i <= 5; i += 1) {
    reserve(8, i);
  }
  for (let i = 0; i < 8; i += 1) {
    reserve(8, size - 1 - i);
  }
  for (let i = 0; i < 7; i += 1) {
    reserve(size - 1 - i, 8);
  }

  // Version information (versions >= 7): 6x3 block top-right and its transpose
  // bottom-left.
  if (spec.version >= 7) {
    const bits = versionBits(spec.version);
    for (let i = 0; i < 18; i += 1) {
      const bit = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunction(b, a, bit);
      setFunction(a, b, bit);
    }
  }

  // Data bits, two columns at a time, upward then downward; column 6 is timing.
  let bitIndex = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) {
      right = 5;
    }
    for (let vert = 0; vert < size; vert += 1) {
      for (let j = 0; j < 2; j += 1) {
        const col = right - j;
        const upward = ((right + 1) & 2) === 0;
        const row = upward ? size - 1 - vert : vert;
        if (reserved[row]![col] === true) {
          continue;
        }
        const byte = codewords[bitIndex >>> 3];
        const bit = byte === undefined ? 0 : (byte >>> (7 - (bitIndex & 7))) & 1;
        modules[row]![col] = bit === 1;
        bitIndex += 1;
      }
    }
  }

  // Mask every data module.
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (reserved[row]![col] !== true && maskBit(row, col, mask)) {
        modules[row]![col] = modules[row]![col] !== true;
      }
    }
  }

  // Format information (both copies) and the always-dark module.
  const bits = formatBits(mask);
  const bit = (index: number): boolean => ((bits >>> index) & 1) === 1;
  for (let i = 0; i <= 5; i += 1) {
    setFunction(i, 8, bit(i));
  }
  setFunction(7, 8, bit(6));
  setFunction(8, 8, bit(7));
  setFunction(8, 7, bit(8));
  for (let i = 9; i < 15; i += 1) {
    setFunction(8, 14 - i, bit(i));
  }
  for (let i = 0; i < 8; i += 1) {
    setFunction(8, size - 1 - i, bit(i));
  }
  for (let i = 8; i < 15; i += 1) {
    setFunction(size - 15 + i, 8, bit(i));
  }
  setFunction(size - 8, 8, true);

  return modules;
}

/* ------------------------------------------------------------------ *
 * Mask penalty (ISO 18004 §7.8.3)
 * ------------------------------------------------------------------ */

function penaltyScore(modules: readonly (readonly boolean[])[]): number {
  const size = modules.length;
  let score = 0;

  const lineScore = (line: readonly boolean[]): number => {
    let total = 0;
    let runLength = 1;
    for (let i = 1; i < line.length; i += 1) {
      if (line[i] === line[i - 1]) {
        runLength += 1;
      } else {
        if (runLength >= 5) {
          total += 3 + (runLength - 5);
        }
        runLength = 1;
      }
    }
    if (runLength >= 5) {
      total += 3 + (runLength - 5);
    }
    return total;
  };

  const finderLikeScore = (line: readonly boolean[]): number => {
    let text = "0000";
    for (const dark of line) {
      text += dark ? "1" : "0";
    }
    text += "0000";
    let total = 0;
    for (const pattern of ["10111010000", "00001011101"]) {
      let index = text.indexOf(pattern);
      while (index >= 0) {
        total += 40;
        index = text.indexOf(pattern, index + 1);
      }
    }
    return total;
  };

  for (let row = 0; row < size; row += 1) {
    const line = modules[row] as readonly boolean[];
    score += lineScore(line) + finderLikeScore(line);
  }
  const column = new Array<boolean>(size);
  for (let col = 0; col < size; col += 1) {
    for (let row = 0; row < size; row += 1) {
      column[row] = modules[row]![col] !== false;
    }
    score += lineScore(column) + finderLikeScore(column);
  }

  for (let row = 0; row < size - 1; row += 1) {
    for (let col = 0; col < size - 1; col += 1) {
      const value = modules[row]![col];
      if (
        modules[row]![col + 1] === value &&
        modules[row + 1]![col] === value &&
        modules[row + 1]![col + 1] === value
      ) {
        score += 3;
      }
    }
  }

  let dark = 0;
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (modules[row]![col] === true) {
        dark += 1;
      }
    }
  }
  const percent = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;

  return score;
}

/* ------------------------------------------------------------------ *
 * Public entry point
 * ------------------------------------------------------------------ */

/**
 * Encode \`text\` as a QR symbol. Throws QrEncodeError when the payload exceeds
 * version 10 (about 213 bytes) or the caller forces an impossible version/mask.
 */
export function encodeQr(text: string, options: QrEncodeOptions = {}): QrCode {
  const bytes = utf8Bytes(text);
  const maxVersion = options.maxVersion ?? QR_MAX_VERSION;
  if (maxVersion < 1 || maxVersion > QR_MAX_VERSION) {
    throw new QrEncodeError("invalid_version", "QR maxVersion must be 1-" + QR_MAX_VERSION);
  }

  let spec: VersionSpec | null = null;
  if (options.version !== undefined) {
    if (options.version < 1 || options.version > QR_MAX_VERSION) {
      throw new QrEncodeError("invalid_version", "QR version must be 1-" + QR_MAX_VERSION);
    }
    spec = VERSIONS[options.version - 1] as VersionSpec;
    if (bytes.length > byteCapacity(spec)) {
      throw new QrEncodeError(
        "too_long",
        "QR payload of " + bytes.length + " bytes does not fit version " + spec.version,
      );
    }
  } else {
    for (const candidate of VERSIONS) {
      if (candidate.version > maxVersion) {
        break;
      }
      if (bytes.length <= byteCapacity(candidate)) {
        spec = candidate;
        break;
      }
    }
  }
  if (spec === null) {
    throw new QrEncodeError(
      "too_long",
      "QR payload of " + bytes.length + " bytes does not fit version " + maxVersion,
    );
  }

  const codewords = interleaveCodewords(buildDataCodewords(bytes, spec), spec);

  let mask = options.mask;
  if (mask !== undefined) {
    if (mask < 0 || mask > 7 || !Number.isInteger(mask)) {
      throw new QrEncodeError("invalid_mask", "QR mask must be 0-7");
    }
  } else {
    let best = 0;
    let bestScore = Number.POSITIVE_INFINITY;
    for (let candidate = 0; candidate < 8; candidate += 1) {
      const score = penaltyScore(buildMatrix(spec, codewords, candidate));
      if (score < bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    mask = best;
  }

  const modules = buildMatrix(spec, codewords, mask);
  return {
    version: spec.version,
    size: modules.length,
    mask,
    modules,
  };
}

/** Test/debug helper: "1" for dark, "0" for light, one string per row. */
export function qrRows(code: QrCode): string[] {
  return code.modules.map((row) => row.map((dark) => (dark ? "1" : "0")).join(""));
}
