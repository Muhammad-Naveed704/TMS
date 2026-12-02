import { test } from "node:test";
import assert from "node:assert/strict";
import { qrMatrix } from "../lib/qr.ts";

// Independent checks of what a phone camera relies on: finder patterns, valid format bits and
// error-correction codewords that a Reed-Solomon decoder accepts (all syndromes zero), then read the text back.

const exp = [], log = [];
for (let i = 0, x = 1; i < 255; i++) { exp[i] = x; log[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
const mul = (a, b) => (a && b ? exp[(log[a] + log[b]) % 255] : 0);

const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };
const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
const ECC = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCKS = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

function readCodewords(m) {
  const size = m.length;
  const version = (size - 17) / 4;
  const fn = Array.from({ length: size }, () => Array(size).fill(false));
  const mark = (x, y) => { if (x >= 0 && y >= 0 && x < size && y < size) fn[y][x] = true; };
  for (let i = 0; i < size; i++) { mark(6, i); mark(i, 6); }
  for (const [cx, cy] of [[0, 0], [size - 8, 0], [0, size - 8]]) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) mark(cx + x, cy + y);
  for (let i = 0; i < 9; i++) { mark(8, i); mark(i, 8); }
  for (let i = 0; i < 8; i++) { mark(size - 1 - i, 8); mark(8, size - 1 - i); }
  const table = ALIGN[version];
  const last = table[table.length - 1];
  for (const ax of table) for (const ay of table) {
    if ((ax === 6 && ay === 6) || (ax === 6 && ay === last) || (ax === last && ay === 6)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) mark(ax + dx, ay + dy);
  }
  if (version >= 7) for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { mark(i, size - 11 + j); mark(size - 11 + j, i); }

  // format bits (top-left copy): bit 0 at (8,0) … then along row 8 leftwards
  const formatModules = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  let format = 0;
  formatModules.forEach(([x, y], i) => { if (m[y][x]) format |= 1 << i; });
  format ^= 0x5412;
  const value = format >>> 10;
  let rem = value;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  assert.equal((value << 10) | rem, format, "format bits have a valid BCH code");
  assert.equal(value >>> 3, 0, "error correction level is M");
  const mask = MASKS[value & 7];

  const bits = [];
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = upward ? size - 1 - v : v;
      if (!fn[y][x]) bits.push(m[y][x] !== mask(x, y));
    }
    upward = !upward;
  }
  const words = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) words.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | (b ? 1 : 0), 0));
  return { version, words };
}

function decode(m) {
  const { version, words } = readCodewords(m);
  const n = BLOCKS[version], ecc = ECC[version];
  const total = words.length;
  const shortBlocks = n - (total % n), shortLen = Math.floor(total / n);
  const dataShort = shortLen - ecc;
  const blocks = Array.from({ length: n }, () => []);
  let k = 0;
  // data part: short blocks have dataShort bytes, long blocks one more
  for (let i = 0; i <= dataShort; i++) for (let j = 0; j < n; j++) {
    if (i === dataShort && j < shortBlocks) continue;
    blocks[j].push(words[k++]);
  }
  for (let i = 0; i < ecc; i++) for (let j = 0; j < n; j++) blocks[j].push(words[k++]);
  const data = [];
  blocks.forEach((block) => {
    for (let r = 0; r < ecc; r++) {
      let s = 0;
      for (const w of block) s = mul(s, exp[r]) ^ w;
      assert.equal(s, 0, "Reed-Solomon syndrome is zero");
    }
    data.push(...block.slice(0, block.length - ecc));
  });
  const bits = data.flatMap((w) => Array.from({ length: 8 }, (_, i) => (w >>> (7 - i)) & 1));
  const read = (start, len) => bits.slice(start, start + len).reduce((a, b) => (a << 1) | b, 0);
  assert.equal(read(0, 4), 0b0100, "byte mode");
  const countBits = version < 10 ? 8 : 16;
  const length = read(4, countBits);
  const bytes = Array.from({ length }, (_, i) => read(4 + countBits + i * 8, 8));
  return new TextDecoder().decode(new Uint8Array(bytes));
}

test("QR codes decode back to the same text at several sizes", () => {
  const samples = ["A", "hello world", "otpauth://totp/FleetPulse%3Aadmin%40fleetpulse.local?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=FleetPulse&algorithm=SHA1&digits=6&period=30", "x".repeat(150), "y".repeat(200)];
  for (const text of samples) assert.equal(decode(qrMatrix(text)), text);
});

test("finder patterns sit in three corners", () => {
  const m = qrMatrix("FleetPulse");
  const size = m.length;
  for (const [x0, y0] of [[0, 0], [size - 7, 0], [0, size - 7]]) {
    for (let i = 0; i < 7; i++) { assert.ok(m[y0][x0 + i]); assert.ok(m[y0 + 6][x0 + i]); assert.ok(m[y0 + i][x0]); }
    assert.ok(!m[y0 + 1][x0 + 1]);
    assert.ok(m[y0 + 3][x0 + 3]);
  }
});

test("text longer than version 10 is refused", () => {
  assert.throws(() => qrMatrix("z".repeat(300)));
});
