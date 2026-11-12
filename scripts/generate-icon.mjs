import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter type 0
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function renderIconRgba(size) {
  const buf = Buffer.alloc(size * size * 4);
  const s = size;
  const corner = s * 0.22;

  const setPx = (x, y, r, g, b, a) => {
    const i = (y * s + x) * 4;
    buf[i] = r;
    buf[i + 1] = g;
    buf[i + 2] = b;
    buf[i + 3] = a;
  };

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      // Rounded square mask
      const dx = Math.max(0, Math.abs(x - (s - 1) / 2) - ((s - 1) / 2 - corner));
      const dy = Math.max(0, Math.abs(y - (s - 1) / 2) - ((s - 1) / 2 - corner));
      const dist = Math.hypot(dx, dy);
      if (dist > corner + 0.5) {
        setPx(x, y, 0, 0, 0, 0);
        continue;
      }
      const edgeAlpha = dist > corner - 0.5 ? Math.round(255 * Math.max(0, Math.min(1, corner + 0.5 - dist))) : 255;

      // Diagonal slate-teal to indigo gradient
      const t = (x + y) / (2 * s);
      let r = Math.round(30 + t * 22);
      let g = Math.round(41 + t * 51);
      let b = Math.round(59 + t * 90);

      // Normalized coords [-1, 1]
      const nx = (x / s) * 2 - 1;
      const ny = (y / s) * 2 - 1;

      // Outer phone body
      const inPhone = Math.abs(nx) <= 0.36 && Math.abs(ny) <= 0.58;
      // Inner screen
      const inScreen = Math.abs(nx) <= 0.28 && ny >= -0.44 && ny <= 0.36;
      // Home pill / speaker
      const inHome = Math.abs(nx) <= 0.09 && ny >= 0.43 && ny <= 0.49;

      if (inPhone && !inScreen) {
        r = 248;
        g = 250;
        b = 252;
      } else if (inScreen) {
        // Accent invoice lines inside screen
        const line1 = Math.abs(ny + 0.24) <= 0.045 && nx >= -0.18 && nx <= 0.18;
        const line2 = Math.abs(ny + 0.05) <= 0.04 && nx >= -0.18 && nx <= 0.08;
        const line3 = Math.abs(ny - 0.14) <= 0.04 && nx >= -0.18 && nx <= 0.14;
        if (line1) {
          r = 56;
          g = 189;
          b = 248;
        } else if (line2 || line3) {
          r = 148;
          g = 163;
          b = 184;
        } else {
          r = 15;
          g = 23;
          b = 42;
        }
      }
      if (inHome) {
        r = 56;
        g = 189;
        b = 248;
      }

      setPx(x, y, r, g, b, edgeAlpha);
    }
  }
  return buf;
}

function encodeIco(pngEntries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // icon type
  header.writeUInt16LE(pngEntries.length, 4);

  const dirSize = 16 * pngEntries.length;
  let offset = 6 + dirSize;
  const dirs = [];

  for (const entry of pngEntries) {
    const dir = Buffer.alloc(16);
    dir[0] = entry.size >= 256 ? 0 : entry.size;
    dir[1] = entry.size >= 256 ? 0 : entry.size;
    dir[2] = 0;
    dir[3] = 0;
    dir.writeUInt16LE(1, 4); // planes
    dir.writeUInt16LE(32, 6); // bpp
    dir.writeUInt32LE(entry.png.length, 8);
    dir.writeUInt32LE(offset, 12);
    offset += entry.png.length;
    dirs.push(dir);
  }

  return Buffer.concat([header, ...dirs, ...pngEntries.map((e) => e.png)]);
}

const outDir = path.resolve(process.cwd(), 'build');
fs.mkdirSync(outDir, { recursive: true });

const sizes = [256, 64, 48, 32, 16];
const entries = sizes.map((size) => ({
  size,
  png: encodePng(size, size, renderIconRgba(size))
}));

fs.writeFileSync(path.join(outDir, 'icon.png'), entries[0].png);
fs.writeFileSync(path.join(outDir, 'icon.ico'), encodeIco(entries));
console.log('Generated build/icon.png and build/icon.ico');

