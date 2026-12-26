import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

// Pure-Node anti-aliased PNG & multi-size ICO generator (zero native deps)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0;
    rgba.copy(raw, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function encodeIco(entries) {
  // entries: Array<{ size: number, png: Buffer }>
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = ICO
  header.writeUInt16LE(count, 4);

  const dir = Buffer.alloc(count * 16);
  let offset = 6 + count * 16;

  for (let i = 0; i < count; i++) {
    const { size, png } = entries[i];
    const base = i * 16;
    dir[base] = size >= 256 ? 0 : size;
    dir[base + 1] = size >= 256 ? 0 : size;
    dir[base + 2] = 0;
    dir[base + 3] = 0;
    dir.writeUInt16LE(1, base + 4); // planes
    dir.writeUInt16LE(32, base + 6); // bpp
    dir.writeUInt32LE(png.length, base + 8);
    dir.writeUInt32LE(offset, base + 12);
    offset += png.length;
  }

  return Buffer.concat([header, dir, ...entries.map((e) => e.png)]);
}

function hexToRgb(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

// Signed distance to rounded rectangle (negative = inside)
function sdRoundedBox(px, py, cx, cy, halfW, halfH, r) {
  const dx = Math.abs(px - cx) - (halfW - r);
  const dy = Math.abs(py - cy) - (halfH - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function blendPixel(buf, idx, r, g, b, alpha) {
  if (alpha <= 0) return;
  const a = Math.min(1, Math.max(0, alpha));
  const dstA = buf[idx + 3] / 255;
  const outA = a + dstA * (1 - a);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * a + buf[idx] * dstA * (1 - a)) / outA);
  buf[idx + 1] = Math.round((g * a + buf[idx + 1] * dstA * (1 - a)) / outA);
  buf[idx + 2] = Math.round((b * a + buf[idx + 2] * dstA * (1 - a)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const margin = size * 0.04;
  const boxSize = size - margin * 2;
  const half = boxSize / 2;
  const center = size / 2;
  const cornerR = boxSize * 0.23;

  // Anti-aliased background squircle with subtle vertical gradient + crisp border
  const topBg = hexToRgb('#172338');
  const botBg = hexToRgb('#0B1220');
  const borderCol = hexToRgb('#334766');

  for (let y = 0; y < size; y++) {
    const t = y / Math.max(1, size - 1);
    const bgR = Math.round(topBg[0] + (botBg[0] - topBg[0]) * t);
    const bgG = Math.round(topBg[1] + (botBg[1] - topBg[1]) * t);
    const bgB = Math.round(topBg[2] + (botBg[2] - topBg[2]) * t);

    for (let x = 0; x < size; x++) {
      const d = sdRoundedBox(x + 0.5, y + 0.5, center, center, half, half, cornerR);
      const coverage = Math.min(1, Math.max(0, 0.5 - d));
      if (coverage <= 0) continue;

      const idx = (y * size + x) * 4;
      blendPixel(buf, idx, bgR, bgG, bgB, coverage);

      // Subtle inner rim highlight
      const rimThickness = Math.max(1, size * 0.014);
      if (d > -rimThickness && d <= 0.5) {
        const rimAlpha = Math.min(1, Math.max(0, 1 - Math.abs(d + rimThickness * 0.4) / rimThickness)) * 0.55 * coverage;
        blendPixel(buf, idx, borderCol[0], borderCol[1], borderCol[2], rimAlpha);
      }
    }
  }

  // 3x3 contribution heatmap grid (vibrant emerald/mint progression)
  const gridColors = [
    ['#1E2D45', '#0D6E42', '#1FA85B'],
    ['#0E4B32', '#1FA85B', '#34D374'],
    ['#0D6E42', '#34D374', '#5EEAA0']
  ];

  const pad = size * 0.185;
  const gap = size * 0.055;
  const cell = (size - pad * 2 - gap * 2) / 3;
  const cellHalf = cell / 2;
  const cellR = cell * 0.24;

  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const cx = pad + col * (cell + gap) + cellHalf;
      const cy = pad + row * (cell + gap) + cellHalf;
      const [cr, cg, cb] = hexToRgb(gridColors[row][col]);

      const xStart = Math.max(0, Math.floor(cx - cellHalf - 2));
      const xEnd = Math.min(size, Math.ceil(cx + cellHalf + 2));
      const yStart = Math.max(0, Math.floor(cy - cellHalf - 2));
      const yEnd = Math.min(size, Math.ceil(cy + cellHalf + 2));

      for (let y = yStart; y < yEnd; y++) {
        for (let x = xStart; x < xEnd; x++) {
          const d = sdRoundedBox(x + 0.5, y + 0.5, cx, cy, cellHalf, cellHalf, cellR);
          const cov = Math.min(1, Math.max(0, 0.5 - d));
          if (cov <= 0) continue;
          const idx = (y * size + x) * 4;
          blendPixel(buf, idx, cr, cg, cb, cov);
        }
      }
    }
  }

  return encodePng(size, size, buf);
}

const outDir = path.resolve(process.cwd(), 'resources');
const iconsDir = path.join(outDir, 'icons');
fs.mkdirSync(iconsDir, { recursive: true });

const sizes = [16, 32, 48, 64, 128, 256, 512];
const pngBySize = new Map();
for (const s of sizes) {
  const png = renderIcon(s);
  pngBySize.set(s, png);
  fs.writeFileSync(path.join(iconsDir, `${s}x${s}.png`), png);
}

fs.writeFileSync(path.join(outDir, 'icon.png'), pngBySize.get(512));
fs.writeFileSync(path.join(outDir, 'tray-icon.png'), pngBySize.get(32));

const icoSizes = [16, 32, 48, 64, 128, 256];
const icoBuf = encodeIco(icoSizes.map((s) => ({ size: s, png: pngBySize.get(s) })));
fs.writeFileSync(path.join(outDir, 'icon.ico'), icoBuf);

console.log(
  'Generated anti-aliased resources/icon.png (512x512), resources/icon.ico (multi-size), resources/tray-icon.png (32x32), and resources/icons/{16..512}.png'
);
