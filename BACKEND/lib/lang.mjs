// Detección ligera del idioma (es / pt / en) por palabras funcionales, y
// construcción de la consulta léxica para la búsqueda de texto completo.

const MARKERS = {
  es: ["el", "la", "los", "las", "que", "de", "del", "y", "en", "un", "una", "por", "para", "con", "es", "se", "puedo", "debo", "cómo", "qué", "periodista", "noticia", "pero", "sin", "sobre", "también", "esta", "este"],
  pt: ["o", "a", "os", "as", "que", "de", "do", "da", "dos", "das", "e", "em", "um", "uma", "por", "para", "com", "é", "não", "posso", "devo", "como", "jornalista", "notícia", "mas", "sem", "sobre", "também", "você", "isso", "esta", "este", "uso"],
  en: ["the", "a", "an", "of", "and", "in", "to", "is", "are", "can", "should", "i", "my", "how", "what", "journalist", "news", "with", "without", "for", "on", "about", "it", "this", "that", "use", "do", "does"],
};
// Rasgos ortográficos muy característicos
const HINTS = { pt: /(ção|ções|ã|õ|lh|nh|você|não)/i, es: /(ñ|¿|¡|ción|ciones)/i, en: /\b(the|should|what|which)\b/i };

export function detectLang(text, fallback = "es") {
  const words = String(text).toLowerCase().match(/[a-záéíóúñãõâêôçàü]+/g) || [];
  if (words.length === 0) return fallback;
  const score = { es: 0, pt: 0, en: 0 };
  for (const w of words) for (const l of Object.keys(MARKERS)) if (MARKERS[l].includes(w)) score[l] += 1;
  for (const l of Object.keys(HINTS)) if (HINTS[l].test(text)) score[l] += 2;
  const best = Object.entries(score).sort((a, b) => b[1] - a[1]);
  if (best[0][1] === 0 || best[0][1] === best[1][1]) return fallback;
  return best[0][0];
}

const STOP = new Set([...MARKERS.es, ...MARKERS.pt, ...MARKERS.en, "sus", "son", "hay", "como", "más", "mas", "muy", "cuando", "donde", "quién", "quien", "cual", "cuál", "ser", "has", "tiene", "tengo", "fue", "will", "would", "could", "have", "has", "was", "were"]);

/** Convierte una pregunta en una consulta tsquery con prefijos unidos por OR: "secreto:* | fuentes:*". */
export function lexicalQuery(text) {
  const words = (String(text).toLowerCase().match(/[a-záéíóúñãõâêôçàü0-9]{4,}/g) || []).filter((w) => !STOP.has(w));
  const unique = [...new Set(words)].slice(0, 12);
  return unique.map((w) => `${w}:*`).join(" | ");
}
