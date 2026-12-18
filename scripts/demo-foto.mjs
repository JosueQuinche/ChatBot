// Prepara una foto TUYA para la demostración de ARIA: le añade metadatos EXIF de ejemplo
// (cámara, fecha, «editada con Adobe Photoshop» y coordenadas GPS de la UTPL, Loja) para que
// el panel «Origen y verificación» muestre todo lo que detecta.
//   npm run demo:foto -- "C:\ruta\mi_foto.jpg"            → crea mi_foto_demo.jpg
//   npm run demo:foto -- foto.jpg --lat -0.1807 --lon -78.4678   (otras coordenadas)
// Solo JPEG. En iPhone: Ajustes → Cámara → Formatos → «Más compatible».
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--") && !/^-?\d/.test(a));
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? Number(args[i + 1]) : d;
};
if (!file) {
  console.log('Uso: npm run demo:foto -- "ruta/a/tu_foto.jpg" [--lat -3.9866 --lon -79.1986]');
  process.exit(1);
}
const lat = opt("lat", -3.98663), lon = opt("lon", -79.19861); // UTPL, Loja (Ecuador)

const u16 = (v) => Buffer.from([(v >> 8) & 255, v & 255]);
const u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };
const ascii = (tag, s) => ({ tag, type: 2, count: s.length + 1, bytes: Buffer.from(s + "\0", "latin1") });
const rationals = (tag, vals) => ({ tag, type: 5, count: vals.length, bytes: Buffer.concat(vals.flatMap(([n, d]) => [u32(n), u32(d)])) });
const dms = (v) => {
  const a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60), s = Math.round(((a - d) * 60 - m) * 60 * 100);
  return [[d, 1], [m, 1], [s, 100]];
};
const now = new Date();
const stamp = (d) => `${d.getFullYear()}:${String(d.getMonth() + 1).padStart(2, "0")}:${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:00`;

const exif = [ascii(0x9003, stamp(new Date(now.getTime() - 3600_000)))];
const gps = [
  { tag: 0x0000, type: 1, count: 4, bytes: Buffer.from([2, 3, 0, 0]) },
  ascii(0x0001, lat < 0 ? "S" : "N"),
  rationals(0x0002, dms(lat)),
  ascii(0x0003, lon < 0 ? "W" : "E"),
  rationals(0x0004, dms(lon)),
];
const ifd0 = [
  ascii(0x010f, "Canon"),
  ascii(0x0110, "Canon EOS R6"),
  ascii(0x0131, "Adobe Photoshop 25.0 (Windows)"),
  ascii(0x0132, stamp(now)),
  { tag: 0x8769, type: 4, count: 1, bytes: u32(0) },
  { tag: 0x8825, type: 4, count: 1, bytes: u32(0) },
];
const size = (ifd) => 2 + 12 * ifd.length + 4 + ifd.reduce((s, e) => s + (e.bytes.length > 4 ? e.bytes.length + (e.bytes.length % 2) : 0), 0);
const off0 = 8, offE = off0 + size(ifd0), offG = offE + size(exif);
ifd0[4].bytes = u32(offE);
ifd0[5].bytes = u32(offG);

function writeIfd(ifd, at) {
  const head = [u16(ifd.length)];
  const data = [];
  let dataOff = at + 2 + 12 * ifd.length + 4;
  for (const e of ifd) {
    let val;
    if (e.bytes.length <= 4) val = Buffer.concat([e.bytes, Buffer.alloc(4 - e.bytes.length)]);
    else {
      val = u32(dataOff);
      const padded = e.bytes.length % 2 ? Buffer.concat([e.bytes, Buffer.alloc(1)]) : e.bytes;
      data.push(padded);
      dataOff += padded.length;
    }
    head.push(u16(e.tag), u16(e.type), u32(e.count), val);
  }
  head.push(u32(0));
  return Buffer.concat([...head, ...data]);
}
const tiff = Buffer.concat([Buffer.from("MM"), u16(42), u32(8), writeIfd(ifd0, off0), writeIfd(exif, offE), writeIfd(gps, offG)]);
const app1Body = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), u16(app1Body.length + 2), app1Body]);

const src = fs.readFileSync(file);
if (src[0] !== 0xff || src[1] !== 0xd8) {
  console.error("✗ Solo funciona con fotos JPEG (.jpg). Convierte la imagen o usa otra.");
  process.exit(1);
}
// Copia los segmentos quitando el EXIF anterior e inserta el nuevo tras APP0 (JFIF)
const parts = [src.subarray(0, 2)];
let o = 2, inserted = false;
while (o + 4 <= src.length && src[o] === 0xff) {
  const marker = src[o + 1];
  if (marker === 0xda) break;
  const len = src.readUInt16BE(o + 2);
  const seg = src.subarray(o, o + 2 + len);
  const isExif = marker === 0xe1 && seg.subarray(4, 8).toString("latin1") === "Exif";
  if (!inserted && marker !== 0xe0) {
    parts.push(app1);
    inserted = true;
  }
  if (!isExif) parts.push(seg);
  o += 2 + len;
}
if (!inserted) parts.push(app1);
parts.push(src.subarray(o));
const out = path.join(path.dirname(file), `${path.basename(file, path.extname(file))}_demo.jpg`);
fs.writeFileSync(out, Buffer.concat(parts));
console.log(`✓ Foto de demostración creada: ${out}`);
console.log(`  GPS ${lat}, ${lon} · Canon EOS R6 · editada con Adobe Photoshop`);
console.log("  Súbela en ARIA con el clip 📎 y abre la pestaña «Origen y verificación».");
