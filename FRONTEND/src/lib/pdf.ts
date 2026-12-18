// Extracción de texto de PDF en el navegador (pdf.js) y segmentación en
// fragmentos de ~1000 caracteres con solapamiento de 200, que respetan los
// encabezados (Artículo, Principio, Capítulo, numerales) y conservan la página.
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export interface Chunk {
  chunk_index: number;
  content: string;
  page: number;
  section: string | null;
}

export async function extractPages(file: File, onPage?: (i: number, total: number) => void): Promise<string[]> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const lines: string[] = [];
    let line = "";
    let lastY: number | null = null;
    for (const item of content.items as any[]) {
      if (typeof item.str !== "string") continue;
      const y = item.transform?.[5] ?? null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && line) {
        lines.push(line);
        line = "";
      }
      line += item.str;
      lastY = y;
      if (item.hasEOL) {
        lines.push(line);
        line = "";
        lastY = null;
      }
    }
    if (line) lines.push(line);
    pages.push(
      lines
        .map((l) => l.replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .join("\n"),
    );
    onPage?.(p, doc.numPages);
  }
  return pages;
}

const HEADING =
  /^(?:(art[íi]culo|art\.)\s*(\d+)|(principio)\s*(\d+)|(cap[íi]tulo)\s+([ivxlc\d]+)|(\d{1,2})[.)]\s+\S)/i;

function sectionOf(text: string): string | null {
  const m = text.match(HEADING);
  if (!m) return null;
  if (m[2]) return `Art. ${m[2]}`;
  if (m[4]) return `Principio ${m[4]}`;
  if (m[6]) return `Capítulo ${m[6].toUpperCase()}`;
  if (m[7]) return `Num. ${m[7]}`;
  return null;
}

// Líneas que son solo numeración de página o encabezados repetidos
const NOISE = /^(?:\d{1,4}|p[áa]g(?:ina)?\.?\s*\d+(?:\s*(?:de|\/)\s*\d+)?|-\s*\d+\s*-)$/i;

/**
 * @param size     longitud máxima del fragmento (caracteres)
 * @param overlap  solapamiento con el fragmento anterior cuando se corta por tamaño
 * @param minSplit si un encabezado (Artículo, Principio…) llega con al menos estos
 *                 caracteres acumulados, se cierra el fragmento: así cada artículo
 *                 tiende a quedar en su propio fragmento y la cita es más precisa.
 */
/** Corta un texto sin puntuación en trozos de como máximo `size` caracteres. */
export function hardSplit(text: string, size: number): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > size) {
    let cut = rest.lastIndexOf(" ", size);
    if (cut < size * 0.5) cut = size;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

export function chunkPages(pages: string[], size = 1000, overlap = 200, minSplit = 300): Chunk[] {
  const out: Chunk[] = [];
  let buf = "";
  let bufPage = 1;
  let bufSection: string | null = null;
  let current: string | null = null;

  const flush = () => {
    const content = buf.trim();
    if (content.length > 40) out.push({ chunk_index: out.length, content, page: bufPage, section: bufSection });
  };

  const add = (piece: string, page: number, heading = false) => {
    if (heading && buf.length >= minSplit) {
      // límite natural: nuevo artículo → fragmento nuevo, sin solapamiento
      flush();
      buf = "";
    }
    if (piece.length > size) {
      // pieza demasiado larga: se divide por oraciones; si no tiene puntuación, por espacios
      let parts = piece.split(/(?<=[.;:])\s+/);
      if (parts.length < 2) parts = hardSplit(piece, size);
      parts.forEach((s, i) => add(s, page, heading && i === 0));
      return;
    }
    if (buf && buf.length + piece.length + 1 > size) {
      flush();
      const tail = buf.slice(-overlap);
      buf = tail.includes(" ") ? tail.slice(tail.indexOf(" ") + 1) : tail;
      bufPage = page;
      bufSection = current;
    }
    if (!buf) {
      bufPage = page;
      bufSection = current;
    } else if (heading && !bufSection) {
      bufSection = current;
    }
    buf += (buf ? " " : "") + piece;
  };

  pages.forEach((text, i) => {
    const page = i + 1;
    const clean = text.replace(/(\p{L})-\n(\p{L})/gu, "$1$2");
    // Un párrafo nuevo empieza en cada línea que es un encabezado
    const paragraphs: string[] = [];
    for (const l of clean.split("\n").filter((x) => !NOISE.test(x.trim()))) {
      if (HEADING.test(l) || paragraphs.length === 0) paragraphs.push(l);
      else paragraphs[paragraphs.length - 1] += " " + l;
    }
    for (const p of paragraphs) {
      const sec = sectionOf(p);
      if (sec) current = sec;
      const piece = p.replace(/\s+/g, " ").trim();
      if (piece) add(piece, page, Boolean(sec));
    }
  });
  flush();
  return out;
}
