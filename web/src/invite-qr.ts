// QR Model 2 byte mode. These sizes cover ordinary invite URLs through
// fully qualified domain names with a port.
const versions = [
  {
    version: 2,
    alignment: [6, 18],
    blocks: 1,
    data: 28,
    parity: 16,
    medium: true,
  },
  {
    version: 3,
    alignment: [6, 22],
    blocks: 1,
    data: 44,
    parity: 26,
    medium: true,
  },
  {
    version: 4,
    alignment: [6, 26],
    blocks: 2,
    data: 32,
    parity: 18,
    medium: true,
  },
  {
    version: 6,
    alignment: [6, 34],
    blocks: 2,
    data: 68,
    parity: 18,
    medium: false,
  },
  {
    version: 8,
    alignment: [6, 24, 42],
    blocks: 2,
    data: 97,
    parity: 24,
    medium: false,
  },
  {
    version: 11,
    alignment: [6, 30, 54],
    blocks: 4,
    data: 81,
    parity: 20,
    medium: false,
  },
];

function multiply(a: number, b: number) {
  let product = 0;
  for (; b; b >>>= 1) {
    if (b & 1) product ^= a;
    a = (a << 1) ^ (a & 0x80 ? 0x11d : 0);
  }
  return product;
}

function interleave(data: Uint8Array, blockSize: number, paritySize: number) {
  // Construct the Reed–Solomon generator from successive powers of 2.
  let generator = [1];
  for (let root = 1; generator.length <= paritySize; root = multiply(root, 2)) {
    generator = Array.from(
      { length: generator.length + 1 },
      (_, i) => (generator[i] ?? 0) ^ multiply(generator[i - 1] ?? 0, root),
    );
  }

  const blockCount = data.length / blockSize;
  const codewords = new Uint8Array(data.length + blockCount * paritySize);
  for (let block = 0; block < blockCount; block++) {
    const dividend = new Uint8Array(blockSize + paritySize);
    dividend.set(data.subarray(block * blockSize, (block + 1) * blockSize));
    for (let i = 0; i < blockSize; i++) {
      codewords[i * blockCount + block] = data[block * blockSize + i];
      const factor = dividend[i];
      for (let j = 1; j <= paritySize; j++) {
        dividend[i + j] ^= multiply(generator[j], factor);
      }
    }
    for (let i = blockSize; i < dividend.length; i++) {
      codewords[i * blockCount + block] = dividend[i];
    }
  }
  return codewords;
}

export function inviteQr(url: string) {
  const bytes = new TextEncoder().encode(url);
  const spec = versions.find(
    ({ version, blocks, data }) =>
      bytes.length <= blocks * data - (version < 10 ? 2 : 3),
  );
  if (!spec) return undefined;

  const { version, alignment, blocks, data, parity, medium } = spec;
  const packed = new Uint8Array(blocks * data);
  let bitIndex = 0;
  function append(value: number, width: number) {
    for (let bit = width - 1; bit >= 0; bit--, bitIndex++) {
      packed[bitIndex >> 3] |= ((value >>> bit) & 1) << (7 - (bitIndex % 8));
    }
  }
  append(4, 4);
  append(bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) append(byte, 8);
  for (let i = (bitIndex + 7) >> 3, pad = 0xec; i < packed.length; i++) {
    packed[i] = pad;
    pad ^= 0xfd;
  }
  const codewords = interleave(packed, data, parity);

  const size = 17 + 4 * version;
  const last = size - 1;
  const matrix = Array.from({ length: size }, () =>
    new Int8Array(size).fill(-1),
  );
  for (let i = 0; i < size; i++) {
    matrix[6][i] = matrix[i][6] = 1 - (i % 2);
  }
  for (const [x, y] of [
    [3, 3],
    [last - 3, 3],
    [3, last - 3],
  ]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        if (x + dx < 0 || x + dx >= size || y + dy < 0 || y + dy >= size)
          continue;
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        matrix[y + dy][x + dx] = Number(distance !== 2 && distance !== 4);
      }
    }
  }
  const far = alignment[alignment.length - 1];
  for (const y of alignment) {
    for (const x of alignment) {
      if ((y === 6 && (x === 6 || x === far)) || (y === far && x === 6))
        continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          matrix[y + dy][x + dx] = Number(
            Math.max(Math.abs(dx), Math.abs(dy)) !== 1,
          );
        }
      }
    }
  }

  // Format information for mask 0, with level M or L.
  const format = medium ? 0x5412 : 0x77c4;
  for (let i = 0; i < 15; i++) {
    const bit = (format >>> i) & 1;
    if (i < 8) {
      matrix[i < 6 ? i : i + 1][8] = bit;
      matrix[8][last - i] = bit;
    } else {
      matrix[8][i === 8 ? 7 : 14 - i] = bit;
      matrix[size - 15 + i][8] = bit;
    }
  }
  matrix[size - 8][8] = 1;

  if (version >= 7) {
    let remainder = version << 12;
    for (let i = 5; i >= 0; i--) {
      if ((remainder >>> (i + 12)) & 1) remainder ^= 0x1f25 << i;
    }
    const info = (version << 12) | remainder;
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      matrix[b][a] = matrix[a][b] = (info >>> i) & 1;
    }
  }

  // Fill the remaining modules in two-column stripes with mask 0.
  bitIndex = 0;
  let upward = true;
  for (let right = last; right > 0; right -= 2, upward = !upward) {
    if (right === 6) right--;
    for (let row = 0; row < size; row++) {
      const y = upward ? last - row : row;
      for (let x = right; x >= right - 1; x--) {
        if (matrix[y][x] !== -1) continue;
        const bit =
          ((codewords[bitIndex >> 3] ?? 0) >>> (7 - (bitIndex % 8))) & 1;
        matrix[y][x] = bit ^ (1 - ((x + y) % 2));
        bitIndex++;
      }
    }
  }
  return matrix;
}
