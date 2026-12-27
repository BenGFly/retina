// Faro builds a PNG from the raw RGBA frames written by faro.c.
// Run "node c_api/faro/atlas.mjs --check" to verify the example without a GPU.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const light = Array.from({ length: 256 }, (_, i) =>
  i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4,
);
const srgb = (x) =>
  Math.round(255 * Math.min(1, x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));

function shrink(frame, side, tile) {
  const ratio = side / tile;
  const out = Buffer.alloc(tile * tile * 4);
  for (let y = 0; y < tile; y++)
    for (let x = 0; x < tile; x++) {
      let n = 0,
        r = 0,
        g = 0,
        b = 0;
      // Only foreground samples contribute colour. Alpha stores their coverage.
      for (let dy = 0; dy < ratio; dy++)
        for (let dx = 0; dx < ratio; dx++) {
          const i = 4 * ((y * ratio + dy) * side + x * ratio + dx);
          if (!frame[i + 3]) continue;
          assert.equal(frame[i + 3], 255, 'expected a binary first-hit mask');
          n++;
          r += light[frame[i]];
          g += light[frame[i + 1]];
          b += light[frame[i + 2]];
        }
      if (!n) continue;
      const i = 4 * (y * tile + x);
      out[i] = srgb(r / n);
      out[i + 1] = srgb(g / n);
      out[i + 2] = srgb(b / n);
      out[i + 3] = Math.round((255 * n) / (ratio * ratio));
    }
  return out;
}

function chunk(name, data) {
  const box = Buffer.alloc(12 + data.length);
  box.writeUInt32BE(data.length);
  box.write(name, 4, 'ascii');
  data.copy(box, 8);
  box.writeUInt32BE(crc32(box.subarray(4, -4)), box.length - 4);
  return box;
}

function png(pixels, w, h) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = 6; // RGBA
  const raw = Buffer.alloc((4 * w + 1) * h);
  for (let y = 0; y < h; y++) {
    const start = y * (4 * w + 1);
    raw[start] = 1; // PNG Sub filter
    for (let x = 0; x < 4 * w; x++) {
      const i = y * 4 * w + x;
      raw[start + x + 1] = pixels[i] - (x >= 4 ? pixels[i - 4] : 0);
    }
  }
  return Buffer.concat([
    signature,
    chunk('IHDR', header),
    chunk('sRGB', Buffer.from([0])),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Check the exact layout written above for the 8 by 8 viewer, not arbitrary PNG files.
function readSheet(file) {
  const bytes = readFileSync(file);
  assert(bytes.subarray(0, 8).equals(signature), 'expected a PNG');
  let at = 8;
  function next(name) {
    const end = at + 8 + bytes.readUInt32BE(at);
    const data = bytes.subarray(at + 8, end);
    assert.equal(bytes.toString('latin1', at + 4, at + 8), name);
    assert.equal(bytes.readUInt32BE(end), crc32(bytes.subarray(at + 4, end)), name + ' checksum');
    at = end + 4;
    return data;
  }
  const header = next('IHDR');
  assert.equal(header.readUInt32BE(), 1536);
  assert.equal(header.readUInt32BE(4), 1536);
  assert.deepEqual([...header.subarray(8)], [8, 6, 0, 0, 0]);
  assert.deepEqual([...next('sRGB')], [0]);
  const stride = 4 * 1536;
  const size = (stride + 1) * 1536;
  const raw = inflateSync(next('IDAT'), { maxOutputLength: size });
  assert.equal(raw.length, size);
  assert.equal(next('IEND').length, 0);
  assert.equal(at, bytes.length);
  const pixels = Buffer.alloc(stride * 1536);
  for (let y = 0; y < 1536; y++) {
    const start = y * (stride + 1);
    assert.equal(raw[start], 1, 'expected the Sub filter');
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x;
      pixels[i] = raw[start + x + 1] + (x >= 4 ? pixels[i - 4] : 0);
    }
  }
  return pixels;
}

function main(args) {
  const check = args[0] === '--check';
  assert(
    check ? args.length <= 2 : args.length >= 4 && args.length <= 6,
    'usage: atlas.mjs --check [faro.png] | folder side tile output.png [directions] [frames]',
  );
  const [src, side, tile, out, rows = 8, cols = 8] = check
    ? [args[1] ?? new URL('faro.png', import.meta.url), 768, 192]
    : args.map((v, i) => (i === 0 || i === 3 ? v : Number(v)));
  assert(Number.isInteger(side) && side >= 64 && side <= 2048, 'expected side 64..2048');
  assert(
    Number.isInteger(tile) && tile > 0 && tile <= 1024 && side % tile === 0 && side / tile <= 12,
    'tile must divide side by an integer factor from 1 to 12',
  );
  assert(
    [rows, cols].every((v) => [1, 2, 4, 8].includes(v)),
    'expected 1, 2, 4 or 8 directions and frames',
  );
  const w = cols * tile,
    h = rows * tile;
  const pixels = check ? readSheet(src) : Buffer.alloc(w * h * 4);
  const seen = [],
    coverage = [];
  for (let a = 0; a < rows; a++)
    for (let f = 0; f < cols; f++) {
      const name = String((a * 8) / rows) + (f * 8) / cols + '.rgba';
      let cell;
      if (check) cell = Buffer.alloc(tile * tile * 4);
      else {
        const frame = readFileSync(join(src, name));
        assert.equal(frame.length, side * side * 4, name + ' has the wrong size');
        cell = shrink(frame, side, tile);
      }
      let alpha = 0;
      for (let y = 0; y < tile; y++) {
        const dst = 4 * ((a * tile + y) * w + f * tile);
        const row = cell.subarray(y * tile * 4, (y + 1) * tile * 4);
        if (check) pixels.copy(row, 0, dst, dst + row.length);
        else row.copy(pixels, dst);
        for (let x = 0; x < tile; x++) {
          const value = row[4 * x + 3];
          if (!value) continue;
          assert(x && y && x < tile - 1 && y < tile - 1, name + ' touches the edge');
          alpha += value;
        }
      }
      const fraction = alpha / (255 * tile * tile);
      assert(fraction > 0.1 && fraction < 2 / 3, name + ' has unexpected coverage');
      assert(!seen.some((prev) => prev.equals(cell)), name + ' repeats a previous tile');
      seen.push(cell);
      coverage.push(fraction);
    }
  if (!check) writeFileSync(out, png(pixels, w, h));
  console.log(
    JSON.stringify({
      ok: true,
      w,
      h,
      tile,
      rows,
      cols,
      unique: seen.length,
      coverage: [Math.min(...coverage), Math.max(...coverage)].map((v) => Number(v.toFixed(3))),
    }),
  );
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error('Faro: ' + error.message);
  process.exitCode = 1;
}
