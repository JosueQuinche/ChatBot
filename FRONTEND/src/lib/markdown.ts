// Markdown seguro + conversión de marcas de cita [1], [2, 3], [W1] en botones.
import { marked } from "marked";
import DOMPurify from "dompurify";

marked.setOptions({ breaks: true, gfm: true });

export function renderAnswer(text: string, validRefs: Set<string>): string {
  const html = DOMPurify.sanitize(marked.parse(text || "", { async: false }) as string);
  // Se reemplaza después de sanear: los botones solo contienen números/W validados.
  return html.replace(/\[((?:[WA]?\d+\s*[,;]\s*)*[WA]?\d+)\]/g, (whole, inner: string) => {
    const refs = inner.split(/\s*[,;]\s*/).filter((r) => validRefs.has(r));
    if (!refs.length) return whole;
    return refs
      .map((r) => `<button type="button" class="cite${r.startsWith("W") ? " cite-web" : r.startsWith("A") ? " cite-acad" : ""}" data-ref="${r}">${r}</button>`)
      .join("");
  });
}
