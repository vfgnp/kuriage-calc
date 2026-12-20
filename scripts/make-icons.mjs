// アイコンを作る（外部設計書：192・512・maskable・apple-touch-icon 180）。npm run icons で作り直す。
// 家の形の中に、右へ行くほど低くなる棒（残高が減っていく様子）を描く。外部のパッケージは使わない。
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const root = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const out = join(root, 'public');

const ACCENT = [0xff, 0x2e, 0x7e]; // tokens.css の --hot
const WHITE = [0xff, 0xff, 0xff];

// ---- 図形（0〜1 の座標。scale で中心から縮める） ----
const roof = [
  [0.5, 0.2],
  [0.17, 0.5],
  [0.83, 0.5],
];
const body = { x0: 0.27, y0: 0.46, x1: 0.73, y1: 0.81 };
const BAR_BOTTOM = 0.75;
const bars = [
  { x0: 0.335, x1: 0.425, top: 0.53 },
  { x0: 0.455, x1: 0.545, top: 0.6 },
  { x0: 0.575, x1: 0.665, top: 0.67 },
];

function inTriangle(x, y, [a, b, c]) {
  const s = (p, q, r) => (p[0] - r[0]) * (q[1] - r[1]) - (q[0] - r[0]) * (p[1] - r[1]);
  const pt = [x, y];
  const d1 = s(pt, a, b);
  const d2 = s(pt, b, c);
  const d3 = s(pt, c, a);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}
const inRect = (x, y, r) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;

/** 家（白）なら true。棒の部分は抜く。 */
function house(x, y) {
  if (bars.some((b) => x >= b.x0 && x <= b.x1 && y >= b.top && y <= BAR_BOTTOM)) return false;
  return inTriangle(x, y, roof) || inRect(x, y, body);
}

/** 角の丸い正方形の内側なら true（purpose: any 用。外側は透明）。 */
function inRoundedSquare(x, y, r) {
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

/**
 * @param size 画素数
 * @param opts.rounded 角を丸めて外側を透明にする
 * @param opts.scale 家の大きさ（maskable は安全領域に収めるため小さくする）
 */
function render(size, { rounded, scale }) {
  const px = Buffer.alloc(size * size * 4);
  const N = 4; // 1画素を 4×4 で標本化して縁をなめらかにする
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let bg = 0;
      let fg = 0;
      for (let sy = 0; sy < N; sy++) {
        for (let sx = 0; sx < N; sx++) {
          const x = (i + (sx + 0.5) / N) / size;
          const y = (j + (sy + 0.5) / N) / size;
          if (rounded && !inRoundedSquare(x, y, 0.22)) continue;
          bg++;
          const hx = 0.5 + (x - 0.5) / scale;
          const hy = 0.5 + (y - 0.5) / scale;
          if (house(hx, hy)) fg++;
        }
      }
      const a = bg / (N * N);
      const t = bg === 0 ? 0 : fg / bg;
      const o = (j * size + i) * 4;
      for (let c = 0; c < 3; c++) px[o + c] = Math.round(ACCENT[c] * (1 - t) + WHITE[c] * t);
      px[o + 3] = Math.round(a * 255);
    }
  }
  return png(size, size, px);
}

// ---- PNG（RGBA、8bit） ----
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // ビット深度
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- SVG（ファビコン） ----
const f = (n) => +n.toFixed(3);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1">
<rect width="1" height="1" rx="0.22" fill="#ff2e7e"/>
<path fill="#fff" fill-rule="evenodd" d="M${roof.map((p) => p.map(f).join(' ')).join(' L')} Z M${body.x0} ${body.y0} H${body.x1} V${body.y1} H${body.x0} Z ${bars
  .map((b) => `M${b.x0} ${b.top} H${b.x1} V${BAR_BOTTOM} H${b.x0} Z`)
  .join(' ')}"/>
</svg>
`;

mkdirSync(join(out, 'icons'), { recursive: true });
const files = {
  'icons/icon-192.png': render(192, { rounded: true, scale: 1 }),
  'icons/icon-512.png': render(512, { rounded: true, scale: 1 }),
  // maskable は端末が形を切り抜くので、全面を塗り、家を中心の 80% の円に収める
  'icons/maskable-512.png': render(512, { rounded: false, scale: 0.8 }),
  // iPhone は角を自分で丸めるので、全面を塗る
  'icons/apple-touch-icon-180.png': render(180, { rounded: false, scale: 0.9 }),
  'favicon.svg': Buffer.from(svg),
};
for (const [name, data] of Object.entries(files)) {
  writeFileSync(join(out, name), data);
  process.stdout.write(`${name}  ${data.length} bytes\n`);
}
