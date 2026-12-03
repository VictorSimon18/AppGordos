// Genera los iconos PNG (192, 512 y apple-touch) sin dependencias: node tools/make-icons.mjs
// Dibuja una hamburguesa sobre fondo naranja con supersampling para suavizar los bordes.
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = buf => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const t = Buffer.from(type), len = Buffer.alloc(4), c = Buffer.alloc(4);
  len.writeUInt32BE(data.length); c.writeUInt32BE(crc(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, c]);
};
function png(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

// Formas en coordenadas 0..1. Cada una: [test(x,y), color]. La última que cubra el punto gana.
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rrect = (x0, y0, x1, y1, r) => (x, y) => {
  const cx = Math.min(Math.max(x, x0 + r), x1 - r), cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return x >= x0 && x <= x1 && y >= y0 && y <= y1 && (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
const shapes = [
  [() => true, "#ff5a1f"],                                                            // fondo (a sangre: sirve de maskable)
  [(x, y) => y <= 0.5 && y >= 0.27 && ((x - 0.5) / 0.26) ** 2 + ((y - 0.5) / 0.23) ** 2 <= 1, "#ffc93c"], // pan de arriba
  [rrect(0.26, 0.515, 0.74, 0.565, 0.025), "#3dbe6c"],                                 // lechuga
  [rrect(0.25, 0.575, 0.75, 0.645, 0.035), "#6b3a22"],                                 // carne
  [rrect(0.27, 0.655, 0.73, 0.725, 0.035), "#ffc93c"],                                 // pan de abajo
  ...[[0.42, 0.37], [0.5, 0.33], [0.58, 0.38], [0.47, 0.43], [0.55, 0.45]].map(([cx, cy]) => [(x, y) => ((x - cx) / 0.02) ** 2 + ((y - cy) / 0.011) ** 2 <= 1, "#fff6ea"]) // semillas
];
function render(size) {
  const SS = 3, buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    let r = 0, g = 0, b = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const x = (px + (sx + 0.5) / SS) / size, y = (py + (sy + 0.5) / SS) / size;
      let col = shapes[0][1];
      for (const [test, c] of shapes) if (test(x, y)) col = c;
      const [cr, cg, cb] = hex(col); r += cr; g += cg; b += cb;
    }
    const n = SS * SS, i = (py * size + px) * 4;
    buf[i] = r / n; buf[i + 1] = g / n; buf[i + 2] = b / n; buf[i + 3] = 255;
  }
  return png(size, buf);
}
for (const [name, size] of [["icon-192.png", 192], ["icon-512.png", 512], ["apple-touch-icon.png", 180]]) {
  writeFileSync(new URL(`../icons/${name}`, import.meta.url), render(size));
  console.log("icons/" + name);
}
