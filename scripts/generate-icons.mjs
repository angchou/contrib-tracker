import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

// Pure-Node anti-aliased PNG & multi-size ICO generator for SteadyGrid (zero native deps)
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
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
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
    dir.writeUInt16LE(1, base + 4);
    dir.writeUInt16LE(32, base + 6);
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
  return (
    Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) +
    Math.min(Math.max(dx, dy), 0) -
    r
  );
}

// Distance from point (px, py) to line segment (ax, ay)-(bx, by)
function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  const t = lenSq > 0 ? Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq)) : 0;
  const cx = ax + vx * t;
  const cy = ay + vy * t;
  return Math.hypot(px - cx, py - cy);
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
  const cornerR = boxSize * 0.24;

  // Deep midnight navy squircle with subtle indigo (top-left) + emerald (bottom-right) ambient lighting
  const topBg = hexToRgb('#131C31');
  const botBg = hexToRgb('#090E1A');
  const indigoGlow = hexToRgb('#6366F1');
  const emeraldGlow = hexToRgb('#10B981');
  const rimCol = hexToRgb('#3B5178');

  for (let y = 0; y < size; y++) {
    const ty = y / Math.max(1, size - 1);
    const baseR = topBg[0] + (botBg[0] - topBg[0]) * ty;
    const baseG = topBg[1] + (botBg[1] - topBg[1]) * ty;
    const baseB = topBg[2] + (botBg[2] - topBg[2]) * ty;

    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const d = sdRoundedBox(px, py, center, center, half, half, cornerR);
      const coverage = Math.min(1, Math.max(0, 0.5 - d));
      if (coverage <= 0) continue;

      const idx = (y * size + x) * 4;
      blendPixel(buf, idx, Math.round(baseR), Math.round(baseG), Math.round(baseB), coverage);

      // Soft top-left indigo ambient glow
      const distTL = Math.hypot((px - size * 0.22) / size, (py - size * 0.18) / size);
      const glowTL = Math.max(0, 1 - distTL / 0.72);
      if (glowTL > 0) {
        blendPixel(buf, idx, indigoGlow[0], indigoGlow[1], indigoGlow[2], glowTL * glowTL * 0.24 * coverage);
      }

      // Soft bottom-right emerald ambient glow
      const distBR = Math.hypot((px - size * 0.8) / size, (py - size * 0.82) / size);
      const glowBR = Math.max(0, 1 - distBR / 0.7);
      if (glowBR > 0) {
        blendPixel(buf, idx, emeraldGlow[0], emeraldGlow[1], emeraldGlow[2], glowBR * glowBR * 0.22 * coverage);
      }

      // Crisp inner glass rim highlight
      const rimThickness = Math.max(1, size * 0.016);
      if (d > -rimThickness && d <= 0.5) {
        const rimAlpha =
          Math.min(1, Math.max(0, 1 - Math.abs(d + rimThickness * 0.4) / rimThickness)) *
          0.62 *
          coverage;
        blendPixel(buf, idx, rimCol[0], rimCol[1], rimCol[2], rimAlpha);
      }
    }
  }

  // 3x3 SteadyGrid tiles: refined dark-slate inactive cells + luminous teal/emerald/indigo momentum tiles
  const gridColors = [
    ['#1C2942', '#1C3F4D', '#34D399'],
    ['#1D334A', '#10B981', '#14B8A6'],
    ['#3B82F6', '#0D9488', '#1C2942']
  ];

  const pad = size * 0.18;
  const gap = size * 0.056;
  const cell = (size - pad * 2 - gap * 2) / 3;
  const cellHalf = cell / 2;
  const cellR = cell * 0.26;

  const cellCenter = (row, col) => ({
    cx: pad + col * (cell + gap) + cellHalf,
    cy: pad + row * (cell + gap) + cellHalf
  });

  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const { cx, cy } = cellCenter(row, col);
      const [cr, cg, cb] = hexToRgb(gridColors[row][col]);

      const xStart = Math.max(0, Math.floor(cx - cellHalf - 2));
      const xEnd = Math.min(size, Math.ceil(cx + cellHalf + 2));
      const yStart = Math.max(0, Math.floor(cy - cellHalf - 2));
      const yEnd = Math.min(size, Math.ceil(cy + cellHalf + 2));

      for (let y = yStart; y < yEnd; y++) {
        for (let x = xStart; x < xEnd; x++) {
          const px = x + 0.5;
          const py = y + 0.5;
          const d = sdRoundedBox(px, py, cx, cy, cellHalf, cellHalf, cellR);
          const cov = Math.min(1, Math.max(0, 0.5 - d));
          if (cov <= 0) continue;
          const idx = (y * size + x) * 4;
          // Subtle top-to-bottom sheen inside each tile
          const localT = (py - (cy - cellHalf)) / Math.max(1, cell);
          const lift = (0.5 - localT) * 18;
          blendPixel(
            buf,
            idx,
            Math.max(0, Math.min(255, Math.round(cr + lift))),
            Math.max(0, Math.min(255, Math.round(cg + lift))),
            Math.max(0, Math.min(255, Math.round(cb + lift))),
            cov
          );
        }
      }
    }
  }

  // Ascending SteadyGrid pulse ribbon cutting cleanly across the 3x3 grid
  // Anchors: bottom-left (2,0) -> middle (1,1) -> slightly dipped (1.35, 1.55) -> top-right peak (0,2)
  const p0 = cellCenter(2, 0);
  const p1 = cellCenter(1, 1);
  const p2 = {
    cx: pad + 1.48 * (cell + gap) + cellHalf,
    cy: pad + 1.28 * (cell + gap) + cellHalf
  };
  const p3 = cellCenter(0, 2);

  const segments = [
    [p0.cx - cell * 0.14, p0.cy + cell * 0.12, p1.cx, p1.cy - cell * 0.06],
    [p1.cx, p1.cy - cell * 0.06, p2.cx, p2.cy],
    [p2.cx, p2.cy, p3.cx + cell * 0.06, p3.cy - cell * 0.06]
  ];

  const strokeR = Math.max(1.2, size * 0.044);
  const haloR = strokeR * 2.25;
  const lineCol = hexToRgb('#F8FAFC');
  const haloCol = hexToRgb('#090E1A');
  const dotCol = hexToRgb('#A7F3D0');

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      // Clip inside main squircle
      const bgD = sdRoundedBox(px, py, center, center, half, half, cornerR);
      if (bgD > 0.5) continue;

      let minD = Infinity;
      for (const [ax, ay, bx, by] of segments) {
        const d = distToSegment(px, py, ax, ay, bx, by);
        if (d < minD) minD = d;
      }

      const idx = (y * size + x) * 4;
      // Soft dark contrast halo behind the white pulse so it pops sharply over bright tiles
      if (minD < haloR) {
        const haloCov = Math.max(0, 1 - (minD - strokeR * 0.9) / (haloR - strokeR * 0.9));
        blendPixel(buf, idx, haloCol[0], haloCol[1], haloCol[2], haloCov * 0.42);
      }

      // Crisp anti-aliased white steady-pulse ribbon
      const lineCov = Math.min(1, Math.max(0, strokeR + 0.5 - minD));
      if (lineCov > 0) {
        blendPixel(buf, idx, lineCol[0], lineCol[1], lineCol[2], lineCov * 0.98);
      }

      // Bright glowing terminal node at top-right peak
      const tipX = p3.cx + cell * 0.06;
      const tipY = p3.cy - cell * 0.06;
      const tipD = Math.hypot(px - tipX, py - tipY);
      const outerDotR = strokeR * 1.65;
      const innerDotR = strokeR * 0.92;
      if (tipD < outerDotR + 1) {
        const outerCov = Math.min(1, Math.max(0, outerDotR + 0.5 - tipD));
        blendPixel(buf, idx, dotCol[0], dotCol[1], dotCol[2], outerCov * 0.95);
        const innerCov = Math.min(1, Math.max(0, innerDotR + 0.5 - tipD));
        if (innerCov > 0) {
          blendPixel(buf, idx, 255, 255, 255, innerCov);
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
  'Generated SteadyGrid icons: resources/icon.png (512x512), resources/icon.ico (multi-size), resources/tray-icon.png (32x32), and resources/icons/{16..512}.png'
);
