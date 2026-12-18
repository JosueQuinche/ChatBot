// Lectura de metadatos de imágenes 100 % en el navegador (la foto no sale del equipo).
// JPEG (EXIF + XMP + C2PA/JUMBF), PNG (eXIf, tEXt/iTXt, caBX) y WebP (EXIF/XMP).
// Sirve para verificar el origen y para detectar datos que pueden exponer a una fuente (GPS).
import type { ImageMeta } from "./types";

const AI_PATTERNS: [RegExp, string][] = [
  [/trainedAlgorithmicMedia/i, "IPTC: generada con IA (trainedAlgorithmicMedia)"],
  [/compositeWithTrainedAlgorithmicMedia/i, "IPTC: compuesta con IA"],
  [/Midjourney/i, "Midjourney"],
  [/DALL[·\-\s]?E/i, "DALL·E (OpenAI)"],
  [/ChatGPT|GPT-4o|gpt-image/i, "ChatGPT / OpenAI"],
  [/Adobe Firefly/i, "Adobe Firefly"],
  [/Stable[\s_-]?Diffusion|sd_xl|SDXL/i, "Stable Diffusion"],
  [/ComfyUI/i, "ComfyUI"],
  [/Made with Google AI|Imagen \d|Gemini/i, "Google AI"],
  [/Leonardo\.Ai/i, "Leonardo.Ai"],
  [/Ideogram/i, "Ideogram"],
  [/Flux(\.1)?\b.*(dev|schnell|pro)/i, "FLUX"],
];
const EDITORS = /(Adobe Photoshop(?: (?:CC|Lightroom|Express|[\d.]+))*(?: \((?:Windows|Macintosh)\))?|Lightroom(?: Classic)?|GIMP(?: [\d.]+)?|Snapseed|Picsart|Canva\b|Pixelmator(?: Pro)?|Affinity Photo|Photopea|Luminar|Facetune|Meitu|CapCut)/g;

const ascii = (dv: DataView, off: number, len: number) => {
  let s = "";
  for (let i = 0; i < len && off + i < dv.byteLength; i++) {
    const c = dv.getUint8(off + i);
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s.trim();
};
const utf8 = (bytes: Uint8Array) => new TextDecoder("utf-8", { fatal: false }).decode(bytes);

/** Lee un bloque TIFF (EXIF) y devuelve las etiquetas útiles para verificación. */
function parseTiff(dv: DataView, start: number, meta: Partial<ImageMeta>) {
  if (start + 8 > dv.byteLength) return;
  const le = dv.getUint16(start) === 0x4949;
  const u16 = (o: number) => dv.getUint16(start + o, le);
  const u32 = (o: number) => dv.getUint32(start + o, le);
  const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

  const readIfd = (off: number) => {
    const tags = new Map<number, { type: number; count: number; valOff: number }>();
    if (off <= 0 || start + off + 2 > dv.byteLength) return tags;
    const n = u16(off);
    for (let i = 0; i < n && i < 400; i++) {
      const e = off + 2 + i * 12;
      if (start + e + 12 > dv.byteLength) break;
      const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
      const size = (TYPE_SIZE[type] || 1) * count;
      tags.set(tag, { type, count, valOff: size <= 4 ? e + 8 : u32(e + 8) });
    }
    return tags;
  };
  const str = (t: Map<number, any>, tag: number) => {
    const e = t.get(tag);
    return e && e.type === 2 ? ascii(dv, start + e.valOff, e.count) || undefined : undefined;
  };
  const rationals = (t: Map<number, any>, tag: number) => {
    const e = t.get(tag);
    if (!e || e.type !== 5) return null;
    const out: number[] = [];
    for (let i = 0; i < e.count && i < 3; i++) {
      const o = e.valOff + i * 8;
      if (start + o + 8 > dv.byteLength) return null;
      const den = u32(o + 4);
      out.push(den ? u32(o) / den : 0);
    }
    return out;
  };

  const ifd0 = readIfd(u32(4));
  meta.hasExif = true;
  meta.make ||= str(ifd0, 0x010f);
  meta.model ||= str(ifd0, 0x0110);
  meta.software ||= str(ifd0, 0x0131);
  meta.dateModified ||= str(ifd0, 0x0132);
  meta.artist ||= str(ifd0, 0x013b);
  meta.copyright ||= str(ifd0, 0x8298);
  meta.description ||= str(ifd0, 0x010e);
  const exifPtr = ifd0.get(0x8769);
  if (exifPtr) {
    const exif = readIfd(u32(exifPtr.valOff));
    meta.dateOriginal ||= str(exif, 0x9003);
    meta.lens ||= str(exif, 0xa434);
  }
  const gpsPtr = ifd0.get(0x8825);
  if (gpsPtr) {
    const gps = readIfd(u32(gpsPtr.valOff));
    const lat = rationals(gps, 2), lon = rationals(gps, 4);
    if (lat && lon && lat.length === 3 && lon.length === 3) {
      const latRef = str(gps, 1) || "N", lonRef = str(gps, 3) || "E";
      const dec = (v: number[]) => v[0] + v[1] / 60 + v[2] / 3600;
      const la = dec(lat) * (latRef.startsWith("S") ? -1 : 1);
      const lo = dec(lon) * (lonRef.startsWith("W") ? -1 : 1);
      if (Number.isFinite(la) && Number.isFinite(lo) && (la !== 0 || lo !== 0)) meta.gps = { lat: +la.toFixed(6), lon: +lo.toFixed(6) };
    }
  }
}

function parseXmp(xml: string, meta: Partial<ImageMeta>) {
  const pick = (re: RegExp) => re.exec(xml)?.[1]?.trim();
  meta.creatorTool ||= pick(/CreatorTool(?:="|>)([^"<]+)/);
  meta.dateOriginal ||= pick(/(?:photoshop:DateCreated|exif:DateTimeOriginal)(?:="|>)([^"<]+)/);
  meta.dateModified ||= pick(/xmp:ModifyDate(?:="|>)([^"<]+)/);
  meta.artist ||= pick(/<dc:creator>[\s\S]*?<rdf:li[^>]*>([^<]+)/);
}

export async function readImageMeta(file: File): Promise<ImageMeta> {
  const buf = await file.arrayBuffer();
  const dv = new DataView(buf);
  const bytes = new Uint8Array(buf);
  const meta: Partial<ImageMeta> = { size: file.size, format: (file.type.split("/")[1] || "?").toUpperCase(), c2pa: false, hasExif: false, gps: null };

  try {
    if (dv.getUint16(0) === 0xffd8) {
      // JPEG: recorrer segmentos hasta el inicio de la imagen (SOS)
      let o = 2;
      while (o + 4 < dv.byteLength) {
        if (dv.getUint8(o) !== 0xff) break;
        const marker = dv.getUint8(o + 1);
        const len = dv.getUint16(o + 2);
        if (marker === 0xda) break;
        const seg = o + 4;
        if (marker === 0xe1) {
          if (ascii(dv, seg, 4) === "Exif") parseTiff(dv, seg + 6, meta);
          else if (ascii(dv, seg, 28).startsWith("http://ns.adobe.com/xap/1.0/")) parseXmp(utf8(bytes.subarray(seg + 29, seg + len - 2)), meta);
        }
        if (marker === 0xeb && /jumb|c2pa/i.test(ascii(dv, seg, Math.min(len, 64)).replace(/[^\x20-\x7e]/g, ""))) meta.c2pa = true;
        o += 2 + len;
      }
    } else if (dv.getUint32(0) === 0x89504e47) {
      // PNG: fragmentos
      let o = 8;
      while (o + 8 < dv.byteLength) {
        const len = dv.getUint32(o);
        const type = ascii(dv, o + 4, 4);
        const d = o + 8;
        if (type === "IHDR") {
          meta.width = dv.getUint32(d);
          meta.height = dv.getUint32(d + 4);
        } else if (type === "eXIf") parseTiff(dv, d, meta);
        else if (type === "caBX") meta.c2pa = true;
        else if (type === "tEXt" || type === "iTXt") {
          const txt = utf8(bytes.subarray(d, d + len)).replace(/\0+/g, " ");
          if (/^XML:com\.adobe\.xmp/.test(txt)) parseXmp(txt, meta);
          else if (/^(parameters|prompt|workflow)\s/.test(txt)) (meta.aiMarkers ||= []).push("Parámetros de generación IA en el PNG");
          else if (/^Software\s/.test(txt)) meta.software ||= txt.slice(9, 120);
        } else if (type === "IEND") break;
        o += 12 + len;
      }
    } else if (ascii(dv, 0, 4) === "RIFF" && ascii(dv, 8, 4) === "WEBP") {
      let o = 12;
      while (o + 8 < dv.byteLength) {
        const type = ascii(dv, o, 4);
        const len = dv.getUint32(o + 4, true);
        const d = o + 8;
        if (type === "EXIF") parseTiff(dv, ascii(dv, d, 4) === "Exif" ? d + 6 : d, meta);
        else if (type === "XMP ") parseXmp(utf8(bytes.subarray(d, d + len)), meta);
        o += 8 + len + (len % 2);
      }
    }
  } catch {
    /* archivo dañado o formato inesperado: se informa lo que se haya leído */
  }

  // Búsqueda de marcas textuales (IA, C2PA, editores) en las cabeceras del archivo
  const head = utf8(bytes.subarray(0, Math.min(bytes.length, 400_000))) + utf8(bytes.subarray(Math.max(0, bytes.length - 200_000)));
  if (/c2pa|contentauth|jumdc2pa/i.test(head)) meta.c2pa = true;
  const markers = new Set(meta.aiMarkers || []);
  for (const [re, label] of AI_PATTERNS) if (re.test(head)) markers.add(label);
  meta.aiMarkers = [...markers];
  const edited = new Set<string>();
  for (const m of `${meta.software || ""} ${meta.creatorTool || ""} ${head}`.matchAll(EDITORS)) edited.add(m[1].trim());
  // sin duplicados ni variantes contenidas en otra («Adobe Photoshop» ⊂ «Adobe Photoshop 25.0 (Windows)»)
  const list = [...edited];
  meta.editedWith = list.filter((x) => !list.some((y) => y !== x && y.toLowerCase().includes(x.toLowerCase()))).slice(0, 4);

  // Dimensiones reales
  if (!meta.width) {
    try {
      const bmp = await createImageBitmap(file);
      meta.width = bmp.width;
      meta.height = bmp.height;
      bmp.close();
    } catch {
      meta.width = meta.height = 0;
    }
  }
  return meta as ImageMeta;
}

/** Hallazgos legibles para el periodista y para el contexto del modelo. */
export type Finding = { level: "alto" | "medio" | "info"; key: string; vars?: Record<string, string> };
export function metaFindings(m: ImageMeta): Finding[] {
  const f: Finding[] = [];
  if (m.aiMarkers.length) f.push({ level: "alto", key: "ai", vars: { x: m.aiMarkers.join(", ") } });
  if (m.gps) f.push({ level: "alto", key: "gps", vars: { x: `${m.gps.lat}, ${m.gps.lon}` } });
  if (m.editedWith.length) f.push({ level: "medio", key: "edited", vars: { x: m.editedWith.join(", ") } });
  if (m.c2pa) f.push({ level: "info", key: "c2pa" });
  if (!m.hasExif && !m.c2pa) f.push({ level: "info", key: "noexif" });
  if (m.artist || m.copyright) f.push({ level: "info", key: "author", vars: { x: [m.artist, m.copyright].filter(Boolean).join(" · ") } });
  return f;
}

export function metaSummary(m: ImageMeta): string {
  const parts = [
    `${m.format} ${m.width}×${m.height}px, ${(m.size / 1024).toFixed(0)} KB`,
    m.make || m.model ? `cámara: ${[m.make, m.model].filter(Boolean).join(" ")}` : null,
    m.dateOriginal ? `fecha original: ${m.dateOriginal}` : null,
    m.software ? `software: ${m.software}` : null,
    m.editedWith.length ? `editada con: ${m.editedWith.join(", ")}` : null,
    m.gps ? `GPS presente (${m.gps.lat}, ${m.gps.lon}): la ubicación exacta queda expuesta si se publica el archivo original` : "sin GPS",
    m.c2pa ? "tiene credenciales de contenido C2PA" : "sin credenciales C2PA",
    m.aiMarkers.length ? `marcas de generación con IA en los metadatos: ${m.aiMarkers.join(", ")}` : null,
    !m.hasExif ? "sin metadatos EXIF (habitual en imágenes reenviadas por redes o mensajería; no prueba manipulación)" : null,
  ];
  return parts.filter(Boolean).join("; ");
}
