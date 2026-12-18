// Cadena de recuperación: embedding de la consulta → búsqueda híbrida (RRF)
// en pgvector + texto completo → reordenamiento → nivel de respaldo.
import { embed, toPgVector } from "./embeddings.mjs";
import { rpc, select, publicFileUrl } from "./supabase.mjs";
import { rerank } from "./rerank.mjs";
import { lexicalQuery } from "./lang.mjs";

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

/**
 * @param {string} query
 * @param {{k?:number, candidates?:number, mode?:"hybrid"|"semantic"|"lexical", useRerank?:boolean, layer?:string|null}} opts
 */
export async function retrieve(query, opts = {}) {
  const k = opts.k ?? 6;
  const countries = (opts.countries || []).filter(Boolean);
  const focus = /^[0-9a-f-]{36}$/i.test(opts.documentId || "") ? opts.documentId : null;
  const candidates = opts.candidates ?? (countries.length || focus ? 60 : 30);
  const mode = opts.mode ?? "hybrid";
  const useRerank = opts.useRerank ?? true;
  const t0 = Date.now();
  const timings = {};

  // La consulta nombra un documento («Guía de ADEPA», «Ley 25.326», «Constitución»…): se busca
  // también dentro de él, aunque la búsqueda general no lo haya traído entre los candidatos.
  // Se lanza en paralelo con los embeddings y la búsqueda híbrida para no sumar tiempo.
  // Igual con los países: «¿qué exige Colombia…?», «un medio ecuatoriano» → documentos de ese país.
  const mentioned = countries.length || focus ? [] : mentionedCountries(query);
  const namedPromise =
    !focus && opts.titleBoost !== false
      ? libraryCatalog()
          .then((cat) => {
            const named = cat.filter((d) => namesDocument(query, d)).slice(0, 3);
            // Hasta 3 documentos por país nombrado (máx. 6), para que ningún país quede fuera
            const byCountry = mentioned.flatMap((c) => cat.filter((d) => d.country === c && !named.includes(d)).slice(0, 3)).slice(0, 6);
            return Promise.all([...named, ...byCountry].map((d) => searchInDocument(d.id, query, new Set()).then((r) => r.slice(0, byCountry.includes(d) ? 3 : 4)).catch(() => [])));
          })
          .catch(() => [])
      : Promise.resolve([]);

  let vector = null;
  let degraded = false;
  if (mode !== "lexical") {
    try {
      [vector] = await embed([query], "RETRIEVAL_QUERY");
    } catch (e) {
      // Sin embeddings (cuota agotada o servicio caído) se sigue con la búsqueda léxica
      if (mode === "semantic") throw e;
      console.warn("[ARIA] embeddings no disponibles, búsqueda solo léxica:", e.message);
      degraded = true;
    }
    timings.embed_ms = Date.now() - t0;
  }

  const t1 = Date.now();
  const rows = await rpc("hybrid_search", {
    lexical_query: mode === "semantic" ? null : lexicalQuery(query) || null,
    query_embedding: vector ? toPgVector(vector) : null,
    match_count: candidates,
    full_text_weight: mode === "semantic" && vector ? 0 : 1,
    semantic_weight: mode === "lexical" || !vector ? 0 : 1,
    rrf_k: 50,
    filter_layer: opts.layer || null,
  });
  timings.search_ms = Date.now() - t1;

  {
    const have = new Set(rows.map((r) => r.id));
    for (const found of await namedPromise) {
      const extra = found.filter((r) => !have.has(r.id));
      extra.forEach((r) => have.add(r.id));
      rows.push(...extra);
    }
  }

  // Consulta enfocada en un documento: solo sus fragmentos (y, si la búsqueda general trae pocos,
  // se buscan dentro del propio documento)
  let focusRows = rows;
  if (focus) {
    focusRows = rows.filter((r) => r.document_id === focus);
    if (focusRows.length < 4) focusRows = focusRows.concat(await searchInDocument(focus, query, new Set(focusRows.map((r) => r.id))));
  }

  let ranked = focusRows.map((r) => ({ ...r, rerank_score: null }));
  let reranked = false;
  if (useRerank && ranked.length > 1) {
    const t2 = Date.now();
    const result = await rerank(query, ranked.map((r) => `${r.title}${r.section ? ` (${r.section})` : ""}: ${r.content}`), ranked.length);
    timings.rerank_ms = Date.now() - t2;
    if (result) {
      reranked = true;
      ranked = result.map(({ index, score }) => ({ ...ranked[index], rerank_score: score }));
    }
  }
  timings.total_ms = Date.now() - t0;

  // La pregunta nombra países: sus documentos van primero (cada norma obliga solo en su país)
  // (con varios países, cada uno tiene garantizados sus 2 mejores fragmentos)
  if (mentioned.length) {
    const first = mentioned.flatMap((c) => ranked.filter((r) => r.country === c).slice(0, 2));
    const ids = new Set(first.map((r) => r.id));
    ranked = [...first, ...ranked.filter((r) => mentioned.includes(r.country) && !ids.has(r.id)), ...ranked.filter((r) => !mentioned.includes(r.country))];
  }
  const catalogCountries = new Set((await libraryCatalog()).map((d) => d.country).filter(Boolean));
  const countriesWithoutDocs = mentioned.filter((c) => !catalogCountries.has(c));

  // Comparador entre países: los mejores fragmentos de CADA país pedido
  let picked = ranked;
  let missing = [];
  if (countries.length) {
    const norm = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const per = Math.max(2, Math.floor(k / countries.length));
    picked = [];
    for (const c of countries) {
      const rows = ranked.filter((r) => norm(r.country).includes(norm(c)) || norm(c).includes(norm(r.country) || "§")).slice(0, per);
      if (!rows.length) missing.push(c);
      picked.push(...rows);
    }
  }
  // Variedad de fuentes: como máximo PER_DOC fragmentos de un mismo documento entre los k primeros,
  // para que la respuesta se apoye en varios PDF y no en uno solo (si hay pocos documentos
  // pertinentes, los huecos se completan en orden de relevancia)
  if (!countries.length && !focus && opts.diverse !== false) picked = diversify(picked, k, Number(process.env.MAX_FRAGMENTOS_POR_DOCUMENTO || 2));
  const top = picked.slice(0, countries.length ? Math.max(k, picked.length) : k).map((r, i) => ({
    n: i + 1,
    chunk_id: r.id,
    document_id: r.document_id,
    title: r.title,
    organization: r.organization,
    country: r.country,
    year: r.year,
    language: r.language,
    layer: r.layer,
    section: r.section,
    page: r.page,
    content: r.content,
    similarity: r.similarity,
    rerank_score: r.rerank_score,
    rrf_score: r.rrf_score,
    file_url: publicFileUrl(r.storage_path),
    source_url: r.source_url,
  }));

  return { sources: top, ranked, reranked, timings, missing, degraded, mentioned, countriesWithoutDocs, evidence: evidenceLevel(top, reranked) };
}

/** Clasifica el respaldo documental: alto | parcial | sin_respaldo. */
export function evidenceLevel(sources, reranked) {
  if (!sources.length) return "sin_respaldo";
  const best = sources[0];
  if (reranked && best.rerank_score != null) {
    const hi = num(process.env.EVIDENCE_HIGH, 0.45);
    const lo = num(process.env.EVIDENCE_LOW, 0.2);
    return best.rerank_score >= hi ? "alto" : best.rerank_score >= lo ? "parcial" : "sin_respaldo";
  }
  const sim = best.similarity ?? 0;
  const hi = num(process.env.SIMILARITY_HIGH, 0.72);
  const lo = num(process.env.SIMILARITY_LOW, 0.6);
  return sim >= hi ? "alto" : sim >= lo ? "parcial" : "sin_respaldo";
}

/** Fragmentos de un documento concreto que contienen los términos de la consulta (o, si no hay, sus primeros fragmentos). */
async function searchInDocument(documentId, query, skip) {
  const [doc] = await select("documents", `select=id,title,organization,country,year,language,layer,storage_path,source_url&id=eq.${documentId}`);
  if (!doc) return [];
  const cols = "select=id,document_id,content,page,section,chunk_index";
  const lex = lexicalQuery(query);
  let rows = [];
  if (lex) {
    try {
      rows = await select("chunks", `${cols}&document_id=eq.${documentId}&fts=fts(simple).${encodeURIComponent(lex.replace(/\s+/g, ""))}&limit=20`);
    } catch {
      rows = [];
    }
  }
  if (rows.length < 4) {
    const first = await select("chunks", `${cols}&document_id=eq.${documentId}&order=chunk_index.asc&limit=12`);
    rows = rows.concat(first.filter((r) => !rows.some((x) => x.id === r.id)));
  }
  return rows
    .filter((r) => !skip.has(r.id))
    .map((r) => ({ ...r, title: doc.title, organization: doc.organization, country: doc.country, year: doc.year, language: doc.language, layer: doc.layer, storage_path: doc.storage_path, source_url: doc.source_url, similarity: null, rrf_score: null }));
}

/** Toma los k más relevantes con un máximo de `cap` por documento; completa los huecos en orden. */
export function diversify(rows, k, cap = 2) {
  const out = [];
  const per = new Map();
  for (const r of rows) {
    if (out.length >= k) break;
    const n = per.get(r.document_id) || 0;
    if (n < cap) {
      out.push(r);
      per.set(r.document_id, n + 1);
    }
  }
  for (const r of rows) {
    if (out.length >= k) break;
    if (!out.includes(r)) out.push(r);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Catálogo de la Biblioteca (documentos listos) y detección de documentos nombrados en la consulta
let catalogCache = { at: 0, docs: [] };

/** Documentos listos para consultar (caché de 5 minutos). */
export async function libraryCatalog() {
  if (catalogCache.docs.length && Date.now() - catalogCache.at < 300_000) return catalogCache.docs;
  try {
    const docs = await select("documents", "select=id,title,organization,country,year,doc_type,chunk_count&status=eq.ready&order=title.asc");
    catalogCache = { at: Date.now(), docs };
  } catch {
    /* sin catálogo: la búsqueda sigue igual */
  }
  return catalogCache.docs;
}

const norm = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// Países y gentilicios que pueden aparecer en una pregunta (sin tildes)
const COUNTRY_TERMS = [
  ["Argentina", /\bargentin/],
  ["Brasil", /\bbrasil|\bbrazil|\bbrasilen|\bbrasileir/],
  ["Colombia", /\bcolombi/],
  ["Ecuador", /\becuador|\becuatorian/],
  ["México", /\bmexic/],
  ["Perú", /\bperu\b|\bperuan/],
  ["Chile", /\bchile\b|\bchilen/],
  ["Uruguay", /\burugua/],
  ["Bolivia", /\bbolivi/],
  ["Paraguay", /\bparagua/],
  ["Venezuela", /\bvenezol|\bvenezuela/],
  ["España", /\bespana\b|\bespanol(a|es|as)?\b(?! de)/],
];

/** Países que nombra la consulta («Brasil», «un medio ecuatoriano»…). */
export function mentionedCountries(query) {
  const q = norm(query);
  return COUNTRY_TERMS.filter(([, re]) => re.test(q)).map(([c]) => c);
}

// Palabras de los títulos demasiado comunes para identificar un documento
const GENERIC = new Set(
  "argentina argentino argentinos argentinas nacion nacional congreso ley leyes guia guias para sobre medios resumen ejercicio periodistico periodistica periodismo periodista profesional inteligencia artificial servicios comunicacion audiovisual proteccion datos personales propiedad intelectual equipo aria uso etica marco normativo normativa digital inicial referencia documento proyecto otros paises codigo republica general version espanol radio television jornalistas brasileiros federacao jornalistas comision derechos humanos ciudad asamblea consejo autoridad".split(" "),
);

/** Palabras y números que identifican un documento (siglas, números de ley, «constitución», «estatuto»…). */
export function documentKeys(doc) {
  const text = norm(`${doc.title} ${doc.organization || ""}`);
  const numbers = text.match(/\d{1,3}\.\d{3}/g) || [];
  const words = (text.match(/[a-z0-9]{4,}/g) || []).filter((w) => !GENERIC.has(w) && !/^\d+$/.test(w));
  const years = norm(doc.title).match(/\b20\d{2}\b/g) || []; // «…medios argentinos 2026»
  return [...new Set([...numbers, ...words, ...years])];
}

/** ¿La consulta nombra este documento? */
export function namesDocument(query, doc) {
  const q = ` ${norm(query).replace(/[^a-z0-9.]+/g, " ")} `;
  return documentKeys(doc).some((k) => q.includes(` ${k} `) || (k.includes(".") && q.includes(k.replace(".", ""))));
}
