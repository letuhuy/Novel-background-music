import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const pubDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(pubDir, { recursive: true });

// Minimal pure-Node PNG writer (no native deps)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter none
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderIcon(size, maskable = false) {
  const rgba = Buffer.alloc(size * size * 4);
  // Deep archival forest-charcoal background #1C2623, foil ivory #E5D8B9, parchment ring #8C826B
  const bg = [28, 38, 35];
  const gold = [229, 216, 185];
  const goldSoft = [184, 168, 134];
  const spine = [20, 28, 26];

  const pad = maskable ? size * 0.16 : size * 0.08;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const innerSize = size - pad * 2;
  const half = innerSize * 0.5;
  const cornerR = maskable ? 0 : size * 0.16;

  function distRoundedRect(x, y, rx, ry, rw, rh, r) {
    const qx = Math.abs(x - rx) - (rw - r);
    const qy = Math.abs(y - ry) - (rh - r);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      let r = bg[0];
      let g = bg[1];
      let b = bg[2];
      let a = 255;

      // subtle rounded square mask only for non-maskable icons
      if (!maskable && cornerR > 0) {
        const d = distRoundedRect(x, y, cx, cy, size * 0.5, size * 0.5, cornerR);
        if (d > 0.5) {
          a = 0;
        } else if (d > -0.5) {
          a = Math.round((0.5 - d) * 255);
        }
      }

      // subtle vertical spine shading on left edge
      if (x < size * 0.18) {
        const t = 1 - x / (size * 0.18);
        r = Math.round(r * (1 - t * 0.35) + spine[0] * (t * 0.35));
        g = Math.round(g * (1 - t * 0.35) + spine[1] * (t * 0.35));
        b = Math.round(b * (1 - t * 0.35) + spine[2] * (t * 0.35));
      }

      // Outer hairline gilt frame
      const frameD = Math.abs(distRoundedRect(x, y, cx, cy, half * 0.92, half * 0.92, size * 0.02));
      if (frameD < size * 0.011) {
        const t = Math.max(0, 1 - frameD / (size * 0.011));
        r = Math.round(r * (1 - t * 0.55) + goldSoft[0] * (t * 0.55));
        g = Math.round(g * (1 - t * 0.55) + goldSoft[1] * (t * 0.55));
        b = Math.round(b * (1 - t * 0.55) + goldSoft[2] * (t * 0.55));
      }

      // Open book + harmonic staves emblem in center
      const nx = (x - cx) / (innerSize * 0.36);
      const ny = (y - cy) / (innerSize * 0.36);

      // Five gentle curved staff/page lines suggesting open book leaves & piano resonance
      for (let s = -2; s <= 2; s++) {
        const sy = s * 0.22;
        const arch = -0.14 * (1 - Math.abs(nx) * 1.15);
        const targetY = sy + (Math.abs(nx) <= 0.92 ? Math.sign(nx || 1) * 0 + arch * Math.sin(Math.abs(nx) * Math.PI * 0.55) : 0);
        if (Math.abs(nx) < 0.88 && Math.abs(ny - targetY) < 0.036) {
          const isAccent = s === 0;
          const col = isAccent ? gold : goldSoft;
          const weight = isAccent ? 0.95 : 0.72;
          r = Math.round(r * (1 - weight) + col[0] * weight);
          g = Math.round(g * (1 - weight) + col[1] * weight);
          b = Math.round(b * (1 - weight) + col[2] * weight);
        }
      }

      // Center vertical spine line
      if (Math.abs(nx) < 0.032 && Math.abs(ny) < 0.58) {
        r = Math.round(r * 0.15 + gold[0] * 0.85);
        g = Math.round(g * 0.15 + gold[1] * 0.85);
        b = Math.round(b * 0.15 + gold[2] * 0.85);
      }

      // Tiny resonance dot above spine
      const dotDist = Math.hypot(nx, ny + 0.72);
      if (dotDist < 0.085) {
        r = gold[0];
        g = gold[1];
        b = gold[2];
      }

      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = a;
    }
  }

  return encodePng(size, size, rgba);
}

fs.writeFileSync(path.join(pubDir, 'pwa-192x192.png'), renderIcon(192, false));
fs.writeFileSync(path.join(pubDir, 'pwa-512x512.png'), renderIcon(512, false));
fs.writeFileSync(path.join(pubDir, 'pwa-maskable-512x512.png'), renderIcon(512, true));
fs.writeFileSync(path.join(pubDir, 'apple-touch-icon.png'), renderIcon(180, true));

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="22" fill="#1C2623"/>
  <rect x="0" y="0" width="20" height="128" rx="22" fill="#141C1A" opacity="0.5"/>
  <rect x="14" y="14" width="100" height="100" rx="6" fill="none" stroke="#B8A886" stroke-width="1.5" opacity="0.65"/>
  <g fill="none" stroke="#E5D8B9" stroke-linecap="round">
    <path d="M28 46 Q46 39 64 47 Q82 39 100 46" stroke-width="2.2" opacity="0.78"/>
    <path d="M28 55 Q46 48 64 56 Q82 48 100 55" stroke-width="2.2" opacity="0.88"/>
    <path d="M28 64 Q46 57 64 65 Q82 57 100 64" stroke-width="2.8"/>
    <path d="M28 73 Q46 66 64 74 Q82 66 100 73" stroke-width="2.2" opacity="0.88"/>
    <path d="M28 82 Q46 75 64 83 Q82 75 100 82" stroke-width="2.2" opacity="0.78"/>
    <line x1="64" y1="38" x2="64" y2="92" stroke-width="2.2"/>
  </g>
  <circle cx="64" cy="30" r="3.5" fill="#E5D8B9"/>
</svg>`;
fs.writeFileSync(path.join(pubDir, 'icon.svg'), svg);

console.log('Generated PWA PNG and SVG icons in public/');
