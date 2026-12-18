// Localiza un fragmento citado dentro del texto de una página PDF (pdf.js) y
// devuelve los rectángulos que hay que resaltar. La comparación ignora
// mayúsculas, tildes, espacios, guiones de corte y signos, porque el fragmento
// guardado en la base se limpió al indexarlo (sin números de página, palabras
// cortadas unidas) y no coincide carácter a carácter con el PDF.

export interface TextItemLike {
  str: string;
  transform: number[];
  width: number;
  height?: number;
}

/** Rectángulo en fracciones de la página (0–1), independiente del zoom. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ]/g, "");

/**
 * Rangos [inicio, fin) del texto normalizado de la página que coinciden con el
 * fragmento. Se busca por ventanas solapadas, así una línea de ruido (número de
 * página, encabezado repetido) no corta todo el resaltado.
 */
export function matchRanges(page: string, fragment: string, win = 28, step = 14): [number, number][] {
  if (!page || !fragment) return [];
  const ranges: [number, number, number][] = []; // [inicio en página, fin, inicio en fragmento]
  let from = 0;
  for (let i = 0; i < fragment.length; i += step) {
    const piece = fragment.slice(i, i + win);
    if (piece.length < Math.min(win, 16)) break;
    let at = page.indexOf(piece, from);
    // si no aparece a continuación, se busca cerca hacia atrás (texto en columnas)
    if (at < 0 && from > 0) at = page.indexOf(piece, Math.max(0, from - 400));
    if (at < 0) continue;
    ranges.push([at, at + piece.length, i]);
    from = at + 1;
  }
  // con una sola ventana suelta puede ser una frase común: no se resalta
  if (ranges.length < 2) return [];
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number, number][] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1] + 6) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
  }
  // los bordes se amplían mientras página y fragmento sigan coincidiendo,
  // así el resaltado no empieza ni termina a mitad de palabra
  for (const r of merged) {
    let [a, , fi] = r;
    while (a > 0 && fi > 0 && page[a - 1] === fragment[fi - 1]) {
      a--;
      fi--;
    }
    r[0] = a;
    let b = r[1];
    let fe = fi + (b - a);
    while (b < page.length && fe < fragment.length && page[b] === fragment[fe]) {
      b++;
      fe++;
    }
    r[1] = b;
  }
  return merged.map(([a, b]) => [a, b] as [number, number]);
}

/**
 * Cajas a resaltar para un fragmento en una página.
 * @param viewport  transform y tamaño del viewport de pdf.js (scale 1 basta)
 */
export function highlightBoxes(
  items: TextItemLike[],
  fragment: string,
  viewport: { transform: number[]; width: number; height: number },
): Box[] {
  // texto normalizado de la página y, por cada carácter, de qué ítem viene
  let text = "";
  const owner: number[] = [];
  const offset: number[] = [];
  items.forEach((it, idx) => {
    const n = norm(it.str || "");
    for (let k = 0; k < n.length; k++) {
      owner.push(idx);
      offset.push(k);
    }
    text += n;
  });
  const ranges = matchRanges(text, norm(fragment));
  if (!ranges.length) return [];

  // por ítem: primer y último carácter normalizado cubierto
  const span = new Map<number, [number, number]>();
  for (const [a, b] of ranges)
    for (let c = a; c < b; c++) {
      const idx = owner[c];
      const cur = span.get(idx);
      if (cur) cur[1] = offset[c];
      else span.set(idx, [offset[c], offset[c]]);
    }

  const [a, b, c, d, e, f] = viewport.transform;
  const boxes: Box[] = [];
  for (const [idx, [s, t]] of span) {
    const it = items[idx];
    const total = norm(it.str).length || 1;
    const m = it.transform;
    // transform del ítem × transform del viewport (como pdfjs.Util.transform)
    const tx = [a * m[0] + c * m[1], b * m[0] + d * m[1], a * m[2] + c * m[3], b * m[2] + d * m[3], a * m[4] + c * m[5] + e, b * m[4] + d * m[5] + f];
    const fontH = Math.hypot(tx[2], tx[3]) || Math.abs(it.height || 10);
    const scaleX = Math.hypot(a, b) || 1;
    const fullW = it.width * scaleX;
    // texto girado: se omite (poco frecuente en estos documentos)
    if (Math.abs(tx[1]) > 0.01 * Math.abs(tx[0]) && Math.abs(tx[0]) > 0) continue;
    const left = tx[4] + (fullW * s) / total;
    const width = (fullW * (t + 1 - s)) / total;
    const top = tx[5] - fontH * 0.88;
    boxes.push({
      x: left / viewport.width,
      y: top / viewport.height,
      w: width / viewport.width,
      h: (fontH * 1.12) / viewport.height,
    });
  }
  return mergeLines(
    boxes.filter((bx) => bx.w > 0 && bx.h > 0),
    viewport.width / viewport.height,
  );
}

/**
 * Une las cajas de una misma línea separadas por poco espacio (palabras de un
 * texto justificado) para que el resaltado se lea como una franja continua.
 * @param aspect ancho/alto de la página, para comparar distancias en x e y
 */
export function mergeLines(boxes: Box[], aspect: number): Box[] {
  const sorted = [...boxes].sort((p, q) => p.y - q.y || p.x - q.x);
  const out: Box[] = [];
  for (const bx of sorted) {
    const last = out[out.length - 1];
    const sameLine = last && Math.abs(last.y - bx.y) < Math.min(last.h, bx.h) * 0.5;
    // hueco horizontal en unidades de altura de letra
    const gap = last ? ((bx.x - (last.x + last.w)) * aspect) / Math.max(last.h, bx.h) : Infinity;
    if (sameLine && gap < 2.5) {
      const right = Math.max(last.x + last.w, bx.x + bx.w);
      const top = Math.min(last.y, bx.y);
      const bottom = Math.max(last.y + last.h, bx.y + bx.h);
      last.x = Math.min(last.x, bx.x);
      last.w = right - last.x;
      last.y = top;
      last.h = bottom - top;
    } else out.push({ ...bx });
  }
  return out;
}

/** Enlace al visor propio con el fragmento resaltado. */
export function viewerHref(fileUrl: string, page: number, fragment: string, title: string) {
  const q = new URLSearchParams({ u: fileUrl, p: String(page || 1), t: title.slice(0, 160), q: fragment.slice(0, 1500) });
  return `#/visor?${q.toString()}`;
}
