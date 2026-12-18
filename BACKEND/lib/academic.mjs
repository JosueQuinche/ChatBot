// Investigación académica multilingüe con OpenAlex (gratuito, sin clave obligatoria).
// La pregunta del periodista se convierte en una búsqueda académica EN SU IDIOMA:
// si pregunta en portugués, se buscan artículos en portugués; en inglés, en inglés…
// Si en ese idioma hay pocos resultados, se completa con artículos en inglés y se marca.
import { completeAux as complete, llmReady } from "./llm.mjs";
import { rerank } from "./rerank.mjs";
import { lexicalQuery, detectLang } from "./lang.mjs";

const BASE = () => (process.env.OPENALEX_API_BASE || "https://api.openalex.org").replace(/\/$/, "");
import { closedLibrary } from "./library-mode.mjs";

// Con la Biblioteca cerrada no se buscan artículos científicos (solo los documentos verificados)
export const academicReady = () => process.env.ACADEMIC_SEARCH !== "off" && !closedLibrary();

const ANCHOR = { es: "periodismo", pt: "jornalismo", en: "journalism" };
const LANG_NAME = { es: "español", pt: "portugués", en: "inglés" };

/**
 * Traduce al idioma de la consulta los resúmenes que estén en otro idioma (una sola llamada).
 * Conserva el original en `content_original`. Si el modelo falla, deja el original marcado.
 */
async function translateAbstracts(items, lang) {
  const todo = items.map((a, i) => ({ a, i })).filter(({ a }) => a.abstract_lang !== lang);
  if (!todo.length || !llmReady()) return items;
  try {
    const out = await complete(
      [
        {
          role: "system",
          content: `Traduces resúmenes académicos al ${LANG_NAME[lang]} de forma fiel y profesional, sin añadir ni omitir información. Responde SOLO con JSON: {"items":[{"i":0,"t":"traducción"}]}.`,
        },
        { role: "user", content: JSON.stringify({ items: todo.map(({ a, i }) => ({ i, t: a.content })) }) },
      ],
      { temperature: 0, maxTokens: 3500 },
    );
    const m = out.match(/\{[\s\S]*\}/);
    const parsed = m ? JSON.parse(m[0]) : null;
    const map = new Map((parsed?.items || []).map((x) => [Number(x.i), String(x.t || "")]));
    return items.map((a, i) =>
      map.get(i) && map.get(i).length > 40 ? { ...a, content_original: a.content, content: map.get(i).slice(0, 1200), translated: true } : a,
    );
  } catch {
    return items;
  }
}
const cache = new Map();

/** Reconstruye el resumen a partir del índice invertido de OpenAlex. */
export function abstractFrom(inv) {
  if (!inv || typeof inv !== "object") return "";
  const words = [];
  for (const [w, pos] of Object.entries(inv)) for (const p of pos) words[p] = w;
  return words.filter(Boolean).join(" ");
}

/** "Maria da Silva" → "Silva, M. d." (aproximación APA). */
export function apaName(full) {
  const parts = String(full || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] || "";
  const last = parts.pop();
  return `${last}, ${parts.map((p) => `${p[0].toUpperCase()}.`).join(" ")}`;
}

export function apaCitation(a) {
  const names = a.author_list || [];
  let authors = "";
  if (names.length === 1) authors = apaName(names[0]);
  else if (names.length === 2) authors = `${apaName(names[0])}, & ${apaName(names[1])}`;
  else if (names.length > 2) authors = `${names.slice(0, Math.min(names.length - 1, 19)).map(apaName).join(", ")}, & ${apaName(names[names.length - 1])}`;
  const doi = a.doi ? a.doi.replace(/^https?:\/\/doi\.org\//, "https://doi.org/") : a.url;
  return `${authors ? `${authors} ` : ""}(${a.year || "s. f."}). ${a.title}.${a.venue ? ` ${a.venue}.` : ""}${doi ? ` ${doi}` : ""}`;
}

/** Pide al modelo términos de búsqueda académica en el idioma de la consulta (y en inglés). */
async function searchTerms(query, lang) {
  const fallback = () => {
    const words = lexicalQuery(query).replace(/:\*/g, "").split(" | ").filter(Boolean).slice(0, 4);
    return { q: [...words, ANCHOR[lang]].join(" "), q_en: null };
  };
  if (!llmReady()) return fallback();
  try {
    const out = await complete(
      [
        {
          role: "system",
          content:
            'Conviertes preguntas de periodistas en búsquedas para una base de artículos científicos. Responde SOLO con JSON: {"q":"...","q_en":"..."}. "q": 2 a 5 términos clave en el idioma indicado (sin signos ni comillas), incluye el ámbito (periodismo/comunicación) y el tema ético central. "q_en": los mismos términos en inglés.',
        },
        { role: "user", content: `Idioma: ${lang}\nPregunta: ${query.slice(0, 800)}` },
      ],
      { temperature: 0, maxTokens: 400 },
    );
    const m = out.match(/\{[\s\S]*\}/);
    const parsed = m ? JSON.parse(m[0]) : null;
    if (parsed?.q && String(parsed.q).length < 140) return { q: String(parsed.q), q_en: parsed.q_en ? String(parsed.q_en) : null };
  } catch {
    /* se usa la extracción local */
  }
  return fallback();
}

async function openAlex(search, lang, perPage = 12) {
  const filter = [lang ? `language:${lang}` : null, "has_abstract:true", "type:article|review", "publication_year:>2004"].filter(Boolean).join(",");
  const params = new URLSearchParams({
    search,
    filter,
    per_page: String(perPage),
    select: "id,doi,display_name,publication_year,authorships,primary_location,best_oa_location,open_access,abstract_inverted_index,language,cited_by_count",
  });
  if (process.env.OPENALEX_API_KEY) params.set("api_key", process.env.OPENALEX_API_KEY);
  if (process.env.OPENALEX_MAILTO) params.set("mailto", process.env.OPENALEX_MAILTO);
  const get = (p) =>
    fetch(`${BASE()}/works?${p}`, { headers: { "User-Agent": "ARIA-academic/2.0 (UTPL course project)" }, signal: AbortSignal.timeout(7000) });
  let res = await get(params);
  if (res.status === 400) {
    // Si la API cambia los campos admitidos en «select», se reintenta con la respuesta completa
    params.delete("select");
    res = await get(params);
  }
  if (!res.ok) throw new Error(`OpenAlex ${res.status}`);
  const data = await res.json();
  return (data.results || []).map((w) => {
    const authorList = (w.authorships || []).map((a) => a.author?.display_name).filter(Boolean);
    const venue = w.primary_location?.source?.display_name || null;
    const oaUrl = w.best_oa_location?.landing_page_url || w.open_access?.oa_url || null;
    return {
      id: w.id,
      title: String(w.display_name || "").replace(/<[^>]+>/g, ""),
      author_list: authorList,
      authors: authorList.length > 3 ? `${authorList.slice(0, 3).join(", ")} et al.` : authorList.join(", "),
      year: w.publication_year || null,
      venue,
      doi: w.doi || null,
      url: w.doi || oaUrl || w.primary_location?.landing_page_url || w.id,
      pdf_url: w.best_oa_location?.pdf_url || null,
      oa: Boolean(w.open_access?.is_oa),
      lang: w.language || lang || null,
      cited_by: w.cited_by_count || 0,
      content: abstractFrom(w.abstract_inverted_index).slice(0, 900),
    };
  }).map((a) => {
    // OpenAlex asigna el idioma por el título; el resumen puede estar en otro idioma
    const abstract_lang = detectLang(a.content, a.lang || lang || "en");
    return { ...a, title_lang: detectLang(a.title, a.lang || lang || "en"), abstract_lang };
  });
}

/**
 * Devuelve hasta `k` artículos [A1]… pertinentes, priorizando el idioma de la consulta.
 * Nunca lanza: si OpenAlex falla, devuelve [] y la respuesta sigue sin ellos.
 */
export async function academicSearch(query, lang, { k = 4 } = {}) {
  if (!academicReady()) return [];
  const key = `${lang}|${query.trim().toLowerCase()}`;
  if (cache.has(key)) return cache.get(key);
  try {
    const terms = await searchTerms(query, lang);
    let pool = await openAlex(terms.q, lang).catch(() => []);
    if (pool.length < 3) {
      const shorter = terms.q.split(/\s+/).slice(0, 3).join(" ");
      if (shorter !== terms.q) pool = [...pool, ...(await openAlex(shorter, lang).catch(() => []))];
    }
    // Complemento en inglés (literatura internacional) si el idioma local se queda corto
    if (pool.length < 3 && lang !== "en") {
      const extra = await openAlex(terms.q_en || terms.q, "en", 8).catch(() => []);
      pool = [...pool, ...extra.map((a) => ({ ...a, fallback: true }))];
    }
    const seen = new Set();
    pool = pool.filter((a) => a.title && a.content.length > 80 && !seen.has(a.id) && seen.add(a.id));
    if (!pool.length) return [];

    // Reordenamiento semántico (Jina) si está disponible; si no, relevancia de OpenAlex + citas
    const ranked = await rerank(query, pool.map((a) => `${a.title}. ${a.content}`), k + 2);
    let chosen;
    if (ranked) chosen = ranked.filter((r) => r.score > 0.08).map((r) => ({ ...pool[r.index], score: r.score }));
    else chosen = pool.map((a, i) => ({ ...a, score: null, _o: i - Math.log10(1 + a.cited_by) * 0.6 })).sort((a, b) => a._o - b._o);
    // Primero el idioma del periodista: resumen en su idioma > solo el título > complemento en inglés
    const rank = (a) => (a.fallback ? 2 : a.abstract_lang === lang ? 0 : 1);
    chosen.sort((a, b) => rank(a) - rank(b));
    let result = chosen.slice(0, k).map(({ _o, ...a }, i) => ({ ...a, n: `A${i + 1}`, apa: apaCitation(a), query: terms.q }));
    result = await translateAbstracts(result, lang);
    cache.set(key, result);
    if (cache.size > 200) cache.delete(cache.keys().next().value);
    return result;
  } catch (e) {
    console.warn("[ARIA] académico:", e.message);
    return [];
  }
}
