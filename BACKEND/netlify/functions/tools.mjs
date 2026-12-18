// POST /api/tools — herramientas de la redacción:
//   { tool: "checklist", draft, headline, lang }               → revisión antes de publicar
//   { tool: "verify", claim, lang }                            → verificación de una afirmación
//   { tool: "rectify", original, error, correction, outlet, lang } → nota de rectificación
//   { tool: "translate", texts, lang, format }                 → traduce al idioma elegido (títulos, historial, respuestas)
// Los datos sensibles se detectan localmente y se ocultan antes de llegar al modelo.
import { requireUser } from "../../lib/auth.mjs";
import { handler, readJson, json, clampStr, HttpError } from "../../lib/http.mjs";
import { complete, completeAux, completeFast } from "../../lib/llm.mjs";
import { trKey, trGet, trPut, untranslated } from "../../lib/translations.mjs";
import { retrieve } from "../../lib/retrieval.mjs";
import { academicSearch } from "../../lib/academic.mjs";
import { webSearch, webReady } from "../../lib/web.mjs";
import { detectLang } from "../../lib/lang.mjs";
import { redactSensitive, findSensitive, enforceRate, logAccess } from "../../lib/security.mjs";

const LANG_NAME = { es: "español", pt: "portugués", en: "inglés" };
const CATEGORIES = [
  "datos_personales", "afirmacion_sin_fuente", "menor_identificable", "titular_enganoso", "presuncion_inocencia",
  "lenguaje_discriminatorio", "victimas", "conflicto_interes", "derechos_autor", "ia_no_declarada", "otro",
];

const docsBlock = (sources) =>
  sources.length ? sources.map((s) => `[${s.n}] ${s.title}${s.section ? ` — ${s.section}` : ""}${s.page ? `, pág. ${s.page}` : ""}\n${String(s.content || "").slice(0, 700)}`).join("\n\n") : "(ninguna)";
const lightSources = (sources) => sources.map(({ content, ...s }) => ({ ...s, excerpt: String(content || "").slice(0, 400), content: String(content || "").slice(0, 1200) }));

function parseJson(out) {
  const m = String(out).match(/\{[\s\S]*\}/);
  try {
    return JSON.parse(m ? m[0] : out);
  } catch {
    throw new HttpError(502, "El modelo no devolvió un resultado válido. Inténtalo de nuevo.");
  }
}

/** Google Fact Check Tools (opcional, gratis con clave): verificaciones publicadas por medios. */
async function factChecks(claim, lang) {
  const key = process.env.FACTCHECK_API_KEY;
  if (!key) return [];
  try {
    const u = new URL(`${(process.env.FACTCHECK_API_BASE || "https://factchecktools.googleapis.com/v1alpha1").replace(/\/$/, "")}/claims:search`);
    u.searchParams.set("query", claim.slice(0, 300));
    u.searchParams.set("languageCode", lang);
    u.searchParams.set("pageSize", "6");
    u.searchParams.set("key", key);
    const r = await fetch(u, { signal: AbortSignal.timeout(7000) });
    if (!r.ok) return [];
    const d = await r.json();
    return (d.claims || []).flatMap((c) =>
      (c.claimReview || []).slice(0, 1).map((rv) => ({ claim: c.text, claimant: c.claimant || null, rating: rv.textualRating, publisher: rv.publisher?.name || rv.publisher?.site, url: rv.url, date: rv.reviewDate || null })),
    ).slice(0, 5).map((f, i) => ({ ...f, n: `F${i + 1}` }));
  } catch {
    return [];
  }
}

async function checklist(b, lang) {
  const original = clampStr(b.draft, 12000);
  const headline = clampStr(b.headline, 300);
  if (original.trim().length < 40) throw new HttpError(400, "Pega un borrador de al menos unas líneas.");
  const sensitive = findSensitive(`${headline}\n${original}`);
  const draft = redactSensitive(original).text;
  const { sources } = await retrieve(`${headline} ${draft.slice(0, 1200)} ética periodística verificación datos personales menores`, { k: 6 });
  const out = await complete(
    [
      {
        role: "system",
        content: `Eres editor de estándares de un medio. Revisas un BORRADOR antes de publicarlo. Responde SOLO con JSON en ${LANG_NAME[lang]}:
{"score":0-100,"verdict":"listo|revisar|no_publicar","summary":"2 frases","headline_ok":true|false,"headline_issue":"","headline_suggestion":"",
 "items":[{"category":"${CATEGORIES.join("|")}","severity":"alto|medio|bajo","excerpt":"cita LITERAL y breve del borrador","problem":"qué falla","fix":"cómo corregirlo","refs":"1, 2 o vacío"}]}
Revisa: datos personales innecesarios, afirmaciones sin fuente o sin atribución, menores o víctimas identificables, titular que exagera o no se sostiene con el texto, presunción de inocencia, lenguaje discriminatorio, conflictos de interés, derechos de autor, uso de IA no declarado.
Los marcadores [CORREO], [TELÉFONO], [DOCUMENTO] indican datos personales que el sistema ya detectó: menciónalos como un solo ítem de datos_personales.
Cita en "refs" solo números de las FUENTES dadas. "excerpt" debe copiarse exactamente del borrador. No inventes problemas: si el texto está bien, dilo. Máximo 10 ítems.`,
      },
      { role: "user", content: `FUENTES:\n${docsBlock(sources)}\n\nTITULAR: ${headline || "(sin titular)"}\n\nBORRADOR:\n${draft}` },
    ],
    { temperature: 0.1, maxTokens: 2600 },
  );
  const r = parseJson(out);
  const items = (Array.isArray(r.items) ? r.items : [])
    .filter((x) => x && x.problem)
    .map((x) => ({
      category: CATEGORIES.includes(x.category) ? x.category : "otro",
      severity: ["alto", "medio", "bajo"].includes(x.severity) ? x.severity : "medio",
      excerpt: clampStr(x.excerpt, 300),
      problem: clampStr(x.problem, 400),
      fix: clampStr(x.fix, 400),
      refs: (String(x.refs || "").match(/\d+/g) || []).filter((n) => sources.some((s) => String(s.n) === n)),
    }))
    .slice(0, 12);
  // Datos sensibles detectados localmente (seguro: nunca se enviaron al modelo)
  for (const s of sensitive)
    items.unshift({ category: "datos_personales", severity: "alto", excerpt: s.value, problem: `sensitive:${s.kind}`, fix: "sensitive_fix", refs: [], local: true });
  const high = items.filter((x) => x.severity === "alto").length;
  let score = Math.max(0, Math.min(100, Number(r.score) || 70));
  if (high) score = Math.min(score, 60 - Math.min(30, high * 8));
  const verdict = high ? "no_publicar" : ["listo", "revisar", "no_publicar"].includes(r.verdict) ? r.verdict : "revisar";
  return {
    score, verdict, summary: clampStr(r.summary, 500), headline_ok: r.headline_ok !== false, headline_issue: clampStr(r.headline_issue, 300),
    headline_suggestion: clampStr(r.headline_suggestion, 200), items, sources: lightSources(sources),
  };
}

async function verify(b, lang) {
  const claim = redactSensitive(clampStr(b.claim, 1500).trim()).text;
  if (claim.length < 12) throw new HttpError(400, "Escribe la afirmación que quieres verificar.");
  const [ret, academic, web, facts] = await Promise.all([
    retrieve(claim, { k: 4 }),
    academicSearch(claim, lang, { k: 4 }),
    webReady() ? webSearch(claim) : Promise.resolve([]),
    factChecks(claim, lang),
  ]);
  const block = [
    `DOCUMENTOS:\n${docsBlock(ret.sources)}`,
    academic.length ? `ARTÍCULOS CIENTÍFICOS:\n${academic.map((a) => `[${a.n}] ${a.authors} (${a.year}). ${a.title}\n${a.content}`).join("\n\n")}` : "",
    web.length ? `WEB (verificadores):\n${web.map((w) => `[${w.n}] ${w.title} — ${w.url}\n${w.content}`).join("\n\n")}` : "",
    facts.length ? `VERIFICACIONES PUBLICADAS:\n${facts.map((f) => `[${f.n}] «${f.claim}» → ${f.rating} (${f.publisher}, ${f.url})`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
  const out = await complete(
    [
      {
        role: "system",
        content: `Eres verificador de datos (fact-checker) profesional. Evalúas una AFIRMACIÓN solo con la evidencia dada. Responde SOLO con JSON en ${LANG_NAME[lang]}:
{"verdict":"respaldada|enganosa|falsa|en_disputa|sin_evidencia","confidence":"alta|media|baja","summary":"3 frases máximo",
 "evidence":[{"ref":"F1|W1|A1|1","stance":"apoya|contradice|contexto","note":"qué aporta"}],
 "checks":["siguiente paso concreto para verificar (fuente oficial a consultar, dato a pedir, herramienta)"]}
Reglas: si la evidencia no trata directamente la afirmación, usa "sin_evidencia" y confianza baja. Nunca inventes fuentes ni datos. Una verificación publicada [F] pesa más que un artículo general. Usa solo refs existentes.`,
      },
      { role: "user", content: `AFIRMACIÓN: ${claim}\n\n${block}` },
    ],
    { temperature: 0.1, maxTokens: 2000 },
  );
  const r = parseJson(out);
  const valid = new Set([...ret.sources.map((s) => String(s.n)), ...academic.map((a) => a.n), ...web.map((w) => w.n), ...facts.map((f) => f.n)]);
  return {
    claim,
    verdict: ["respaldada", "enganosa", "falsa", "en_disputa", "sin_evidencia"].includes(r.verdict) ? r.verdict : "sin_evidencia",
    confidence: ["alta", "media", "baja"].includes(r.confidence) ? r.confidence : "baja",
    summary: clampStr(r.summary, 700),
    evidence: (Array.isArray(r.evidence) ? r.evidence : [])
      .filter((e) => valid.has(String(e.ref)))
      .map((e) => ({ ref: String(e.ref), stance: ["apoya", "contradice", "contexto"].includes(e.stance) ? e.stance : "contexto", note: clampStr(e.note, 300) }))
      .slice(0, 10),
    checks: (Array.isArray(r.checks) ? r.checks : []).map((c) => clampStr(c, 250)).slice(0, 6),
    sources: lightSources(ret.sources),
    academic,
    web,
    factchecks: facts,
    services: { web: webReady(), factcheck: Boolean(process.env.FACTCHECK_API_KEY) },
  };
}

async function rectify(b, lang) {
  const original = redactSensitive(clampStr(b.original, 4000)).text;
  const error = redactSensitive(clampStr(b.error, 1500)).text;
  const correction = redactSensitive(clampStr(b.correction, 1500)).text;
  if (error.trim().length < 5 || correction.trim().length < 5) throw new HttpError(400, "Indica qué estaba mal y cuál es el dato correcto.");
  const outlet = clampStr(b.outlet, 120);
  const { sources } = await retrieve("rectificación corrección de errores derecho de réplica obligación de rectificar", { k: 5 });
  const out = await complete(
    [
      {
        role: "system",
        content: `Eres editor de estándares. Redactas una RECTIFICACIÓN profesional, transparente y sin excusas, en ${LANG_NAME[lang]}. Responde SOLO con JSON:
{"headline":"titular de la rectificación","body":"texto para publicar (qué se publicó, qué es incorrecto, el dato correcto, fecha de la corrección y disculpa breve si hubo daño)",
 "social":"mensaje para redes (máx. 270 caracteres)","update_note":"nota para añadir al pie del artículo original",
 "internal":"nota interna: causa probable del error y medida para evitar que se repita",
 "principles":[{"text":"principio aplicado","ref":"1 o vacío"}]}
Usa solo refs de las FUENTES dadas. No repitas el dato erróneo más de lo necesario. Tono sobrio.`,
      },
      {
        role: "user",
        content: `FUENTES:\n${docsBlock(sources)}\n\nMEDIO: ${outlet || "(no indicado)"}\nTEXTO PUBLICADO:\n${original || "(no aportado)"}\n\nQUÉ ESTABA MAL: ${error}\nDATO CORRECTO: ${correction}`,
      },
    ],
    { temperature: 0.3, maxTokens: 2200 },
  );
  const r = parseJson(out);
  return {
    headline: clampStr(r.headline, 200), body: clampStr(r.body, 3000), social: clampStr(r.social, 300),
    update_note: clampStr(r.update_note, 600), internal: clampStr(r.internal, 800),
    principles: (Array.isArray(r.principles) ? r.principles : []).map((p) => ({ text: clampStr(p.text, 300), ref: (String(p.ref || "").match(/\d+/) || [""])[0] })).slice(0, 5),
    sources: lightSources(sources),
  };
}

/** Parte un markdown en trozos de hasta `max` caracteres, cortando solo entre párrafos (o líneas si un párrafo es enorme). */
export function splitMarkdown(text, max = 1600) {
  const blocks = String(text || "").split(/\n{2,}/);
  const pieces = [];
  for (const b of blocks) {
    if (b.length <= max) { pieces.push(b); continue; }
    let cur = "";
    for (const line of b.split("\n")) {
      if (cur && cur.length + line.length + 1 > max) { pieces.push(cur); cur = line; }
      else cur = cur ? `${cur}\n${line}` : line;
    }
    if (cur) pieces.push(cur);
  }
  const chunks = [];
  let cur = "";
  for (const p of pieces) {
    if (cur && cur.length + p.length + 2 > max) { chunks.push(cur); cur = p; }
    else cur = cur ? `${cur}\n\n${p}` : p;
  }
  if (cur.trim()) chunks.push(cur);
  return chunks;
}

/**
 * Traduce una respuesta completa (markdown) conservando formato, citas [n] y citas textuales.
 * Se traduce por trozos (de 3 en 3 a la vez) para no chocar con el tiempo máximo ni con el
 * límite de tokens de los planes gratuitos. Devuelve { text, incomplete } (trozos que quedaron sin traducir).
 */
export async function translateMarkdown(text, lang, run = completeFast) {
  const src = redactSensitive(clampStr(text, 20000)).text.trim();
  if (!src) return { text: "", incomplete: 0 };
  const system = `Traduces al ${LANG_NAME[lang]} respuestas de un asistente de ética periodística (puede ser solo una parte de la respuesta). Reglas: conserva EXACTAMENTE el formato markdown (títulos, negritas, viñetas, tablas, saltos de línea), las marcas de cita como [1], [2, 3], [A1], [W1], los números, siglas, nombres propios y títulos oficiales de leyes. Lo que va entre comillas «…» son citas textuales de documentos: déjalas en su idioma original, sin traducir. Todo lo demás se traduce entero, también si es un fragmento de un documento oficial o de una ley. No añadas ni quites información, no comentes la traducción. Devuelve SOLO el texto traducido.`;
  const chunks = splitMarkdown(src);
  const out = new Array(chunks.length);
  let failed = 0;
  let lastError = null;
  let next = 0;
  const worker = async () => {
    while (next < chunks.length) {
      const i = next++;
      try {
        const clean = (r) => String(r || "").replace(/^```(?:markdown)?\s*|\s*```$/g, "").trim();
        let t = clean(await run([{ role: "system", content: system }, { role: "user", content: chunks[i] }], { temperature: 0, maxTokens: 2200 }));
        // A veces el modelo devuelve el texto tal cual: se insiste una vez y, si sigue igual, cuenta como fallo
        if (t && untranslated(chunks[i], t)) {
          const again = `${system} El texto está en otro idioma: tradúcelo TODO al ${LANG_NAME[lang]}; no lo devuelvas en su idioma original.`;
          t = clean(await run([{ role: "system", content: again }, { role: "user", content: chunks[i] }], { temperature: 0.2, maxTokens: 2200 }));
          if (untranslated(chunks[i], t)) throw new Error("el modelo devolvió el texto sin traducir");
        }
        if (!t) throw new Error("respuesta vacía");
        out[i] = t;
      } catch (e) {
        failed += 1;
        lastError = e;
        out[i] = chunks[i];
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, chunks.length) }, worker));
  if (failed === chunks.length) {
    const msg = lastError instanceof HttpError && lastError.status === 429 ? lastError.message : "La traducción no está disponible en este momento. Prueba de nuevo en unos minutos.";
    throw new HttpError(503, msg);
  }
  return { text: out.join("\n\n"), incomplete: failed };
}

/** Traduce frases cortas (títulos, historial, preguntas sugeridas) al idioma elegido en la interfaz. */
export async function translateShort(texts, lang, run = completeFast) {
  const items = (Array.isArray(texts) ? texts : []).slice(0, 30).map((t) => redactSensitive(clampStr(t, 400)).text.trim()).filter(Boolean);
  if (!items.length) return [];
  const out = await run(
    [
      {
        role: "system",
        content: `Traduces al ${LANG_NAME[lang]} textos breves de una aplicación para periodistas (preguntas, títulos de conversaciones, títulos de documentos y organismos), con naturalidad y sin cambiar su sentido. Conserva nombres propios, siglas, números de ley y artículos; en títulos de leyes usa el nombre habitual en ${LANG_NAME[lang]} y deja la sigla. Si un texto ya está en ${LANG_NAME[lang]}, déjalo igual. Responde SOLO con JSON: {"t":["…","…"]} con el mismo número de elementos y en el mismo orden.`,
      },
      { role: "user", content: JSON.stringify({ t: items }) },
    ],
    { temperature: 0, maxTokens: 2500 },
  );
  const parsed = parseJson(out);
  const list = Array.isArray(parsed?.t) ? parsed.t.map((x) => String(x || "").trim().slice(0, 200)) : [];
  // si el modelo devuelve menos frases, se conserva el original de las que faltan
  return items.map((orig, i) => list[i] || orig);
}

/**
 * Traducción con caché compartida. Lo ya traducido vuelve al instante (sin límite de uso ni IA);
 * lo nuevo se traduce en paralelo con el modelo más rápido disponible y se guarda para todos.
 * texts: varios textos breves (plain) o varios trozos de una respuesta (md).
 */
export async function translateTool(req, session, b, { translate = { md: translateMarkdown, plain: translateShort } } = {}) {
  const target = ["es", "pt", "en"].includes(b.lang) ? b.lang : "es";
  const fmt = b.format === "md" ? "md" : "plain";
  const texts = (Array.isArray(b.texts) ? b.texts : []).slice(0, fmt === "md" ? 6 : 30).map((t) => clampStr(t, fmt === "md" ? 9000 : 400));
  const keys = texts.map((t) => trKey(t, target, fmt));
  const found = await trGet(keys);
  // una «traducción» guardada que en realidad es el mismo texto no sirve: se vuelve a traducir
  const out = keys.map((k, i) => {
    const v = found.get(k) ?? null;
    return v !== null && fmt === "md" && untranslated(texts[i], v) ? null : v;
  });
  const missing = out.map((v, i) => (v === null && texts[i].trim() ? i : -1)).filter((i) => i >= 0);
  if (!missing.length) return { tool: "translate", lang: target, texts: out.map((v, i) => v ?? texts[i]), cached: true };

  await enforceRate(req, session, "translate");
  const fresh = [];
  let incomplete = 0;
  const work =
    fmt === "md"
      ? Promise.all(
          missing.map(async (i) => {
            try {
              const r = await translate.md(texts[i], target);
              out[i] = r.text;
              incomplete += r.incomplete;
              if (!r.incomplete) fresh.push([keys[i], r.text]);
            } catch (e) {
              if (missing.length === 1) throw e;
            }
          }),
        )
      : translate.plain(missing.map((i) => texts[i]), target).then((list) => {
          missing.forEach((i, j) => {
            out[i] = list[j] ?? texts[i];
            if (list[j] && list[j] !== texts[i]) fresh.push([keys[i], list[j]]);
          });
        });
  // el registro de uso no suma tiempo: se hace mientras se traduce
  await Promise.all([work, logAccess(req, { user_id: session.sub, email: session.email, action: "translate", detail: `${fmt === "md" ? "respuesta" : "textos"} → ${target} (${missing.length})` })]);
  if (out.every((v, i) => v === null && texts[i].trim())) throw new HttpError(503, "La traducción no está disponible en este momento. Prueba de nuevo en unos minutos.");
  await trPut(fresh);
  return { tool: "translate", lang: target, texts: out.map((v, i) => v ?? texts[i]), failed: out.map((v) => v === null), incomplete };
}

export default handler(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "Método no permitido");
  const session = requireUser(req);
  const b = await readJson(req, 80_000);
  const tool = String(b.tool || "");
  if (tool === "translate") return json(await translateTool(req, session, b));
  if (!["checklist", "verify", "rectify"].includes(tool)) throw new HttpError(400, "Acción desconocida");
  await enforceRate(req, session, "tool");
  await logAccess(req, { user_id: session.sub, email: session.email, action: "tool", detail: tool });
  const sample = String(b.draft || b.claim || b.correction || "");
  // Los resultados salen en el idioma elegido en la interfaz (el borrador puede estar en otro)
  const lang = ["es", "pt", "en"].includes(b.lang) ? b.lang : sample.length > 30 ? detectLang(sample, "es") : "es";
  const result = tool === "checklist" ? await checklist(b, lang) : tool === "verify" ? await verify(b, lang) : await rectify(b, lang);
  return json({ tool, lang, ...result });
});

export const config = { path: "/api/tools" };
