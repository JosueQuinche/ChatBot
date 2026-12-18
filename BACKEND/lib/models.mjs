// Selección automática de modelos. Google y Groq retiran modelos con frecuencia
// (p. ej. «gemini-2.5-flash is no longer available to new users» o «model_not_found»).
// En lugar de fijar un nombre, ARIA consulta la lista de modelos de cada servicio,
// elige el mejor disponible y, si uno responde 404, lo descarta y prueba el siguiente.

const GEMINI_BASE = () => (process.env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com/v1beta").replace(/\/$/, "");
const GROQ_BASE = () => (process.env.GROQ_API_BASE || "https://api.groq.com/openai/v1").replace(/\/$/, "");
const TTL = 30 * 60_000;

const bad = new Set(); // modelos que respondieron 404 en esta ejecución
const cache = new Map(); // servicio → { at, list }
const announced = new Set();

export const markUnavailable = (model) => bad.add(model);
export const isUnavailable = (model) => bad.has(model);
export function _resetModelCache() {
  bad.clear();
  cache.clear();
  announced.clear();
}

function announce(kind, model) {
  const key = `${kind}:${model}`;
  if (announced.has(key)) return;
  announced.add(key);
  console.log(`[ARIA] modelo ${kind}: ${model}`);
}

async function listGemini() {
  const c = cache.get("gemini");
  if (c && Date.now() - c.at < TTL) return c.list;
  const list = [];
  let token = "";
  try {
    for (let page = 0; page < 5; page++) {
      const res = await fetch(`${GEMINI_BASE()}/models?pageSize=200${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`, {
        headers: { "x-goog-api-key": process.env.GEMINI_API_KEY },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) break;
      const out = await res.json();
      for (const m of out.models || []) list.push({ id: String(m.name || "").replace(/^models\//, ""), methods: m.supportedGenerationMethods || [] });
      token = out.nextPageToken;
      if (!token) break;
    }
  } catch {
    /* sin lista: se usan los alias */
  }
  cache.set("gemini", { at: Date.now(), list });
  return list;
}

async function listGroq() {
  const c = cache.get("groq");
  if (c && Date.now() - c.at < TTL) return c.list;
  let list = [];
  try {
    const res = await fetch(`${GROQ_BASE()}/models`, {
      headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) list = ((await res.json()).data || []).filter((m) => m.active !== false).map((m) => ({ id: String(m.id) }));
  } catch {
    /* sin lista */
  }
  cache.set("groq", { at: Date.now(), list });
  return list;
}

const version = (id) => Number((/gemini-(\d+(?:\.\d+)?)/.exec(id) || [])[1] || 0);

/** Ordena los modelos de texto de Gemini: alias «latest», estables, no «lite», versión más alta. */
export function rankGeminiText(list) {
  return list
    .filter((m) => m.methods.includes("generateContent"))
    .map((m) => m.id)
    .filter((id) => /^gemini/.test(id) && /flash/.test(id) && !/image|tts|audio|live|embedding|thinking|exp|robotics|computer|native|learnlm/.test(id))
    .sort((a, b) => {
      const k = (id) => [/latest$/.test(id) && !/lite/.test(id) ? 0 : 1, /preview/.test(id) ? 1 : 0, /lite/.test(id) ? 1 : 0, -version(id), id.length];
      const ka = k(a);
      const kb = k(b);
      for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
      return 0;
    });
}

/** Para tareas rápidas (traducciones): primero los «lite», que responden antes y tienen más cuota gratuita. */
export function rankGeminiFast(list) {
  const ranked = rankGeminiText(list);
  return [...ranked.filter((id) => /lite/.test(id)), ...ranked.filter((id) => !/lite/.test(id))];
}

/** Ordena los modelos de Gemini que generan imágenes. */
export function rankGeminiImage(list) {
  return list
    .filter((m) => m.methods.includes("generateContent"))
    .map((m) => m.id)
    .filter((id) => /^gemini/.test(id) && /image/.test(id))
    .sort((a, b) => (/preview/.test(a) ? 1 : 0) - (/preview/.test(b) ? 1 : 0) || (/flash/.test(b) ? 1 : 0) - (/flash/.test(a) ? 1 : 0) || version(b) - version(a));
}

const GROQ_EXCLUDE = /whisper|guard|tts|playai|orpheus|compound|distil|allam|speech|vision-preview/i;
const GROQ_PREFERENCE = [/^openai\/gpt-oss-20b$/, /^openai\/gpt-oss/, /qwen/i, /llama-?3\.3-70b/i, /llama/i, /kimi/i, /.*/];

/** Ordena los modelos de chat de Groq para el respaldo (distinto del principal, con su propio límite). */
export function rankGroq(list, primary) {
  const ids = list.map((m) => m.id).filter((id) => id !== primary && !GROQ_EXCLUDE.test(id));
  const score = (id) => GROQ_PREFERENCE.findIndex((re) => re.test(id));
  return ids.sort((a, b) => score(a) - score(b) || b.localeCompare(a));
}

/**
 * Candidatos en orden para una tarea de Gemini: el configurado (si no falló) y después los
 * mejores disponibles. kind: "text" | "image".
 */
export async function geminiCandidates(kind, configured) {
  const out = [];
  if (configured && !bad.has(configured)) out.push(configured);
  const list = await listGemini();
  const ranked = kind === "image" ? rankGeminiImage(list) : kind === "fast" ? rankGeminiFast(list) : rankGeminiText(list);
  const fallback = kind === "image" ? [] : kind === "fast" ? ["gemini-flash-lite-latest", "gemini-flash-latest"] : ["gemini-flash-latest", "gemini-flash-lite-latest"];
  for (const id of [...ranked, ...fallback]) if (!bad.has(id) && !out.includes(id)) out.push(id);
  return out.slice(0, 4);
}

/** Configuración de razonamiento mínima según la generación del modelo. */
export function thinkingFor(model) {
  if (/2\.5-flash/.test(model)) return { thinkingBudget: 0 };
  if (version(model) >= 3 || /latest/.test(model)) return { thinkingLevel: "low" };
  return null;
}

/**
 * Llamada a Gemini con selección automática de modelo. Reintenta con el siguiente si el
 * modelo no existe (404) y sin configuración de razonamiento si la rechaza (400).
 * @returns {Promise<{res: Response, model: string}>}
 */
export async function geminiFetch(kind, configured, body, { stream = false, signal, timeoutMs } = {}) {
  const candidates = await geminiCandidates(kind, configured);
  let last = null;
  for (const model of candidates) {
    let payload = body;
    if ((kind === "text" || kind === "fast") && body.generationConfig && body.generationConfig.thinkingConfig === undefined) {
      const thinking = thinkingFor(model);
      if (thinking) payload = { ...body, generationConfig: { ...body.generationConfig, thinkingConfig: thinking } };
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(`${GEMINI_BASE()}/models/${model}:${stream ? "streamGenerateContent?alt=sse" : "generateContent"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
        body: JSON.stringify(payload),
        signal: signal || (timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined),
      });
      if (res.ok) {
        announce(kind === "image" ? "de imagen (Gemini)" : "Gemini", model);
        return { res, model };
      }
      const text = await res.text().catch(() => "");
      last = { status: res.status, text, model };
      if (res.status === 400 && payload.generationConfig?.thinkingConfig && /thinking/i.test(text)) {
        const { thinkingConfig, ...gc } = payload.generationConfig;
        payload = { ...payload, generationConfig: gc };
        continue;
      }
      break;
    }
    if (last.status === 404 || (last.status === 400 && /not (found|supported)|no longer available/i.test(last.text))) {
      if (!bad.has(model)) console.warn(`[ARIA] Gemini «${model}» no disponible para esta clave; pruebo otro modelo`);
      bad.add(model);
      continue;
    }
    // Tareas rápidas: cada modelo tiene su propia cuota, así que ante un 429 se prueba el siguiente
    if (kind === "fast" && last.status === 429) continue;
    break; // 429, 403, 500…: no tiene sentido probar otro modelo
  }
  const err = new Error(`Gemini ${last?.status ?? "sin modelo"}: ${String(last?.text || "").slice(0, 160)}`);
  err.status = last?.status;
  throw err;
}

/** Modelo de respaldo de Groq disponible para esta clave (o null). */
export async function groqFallback(primary) {
  const configured = (process.env.LLM_FALLBACK_MODEL ?? "").trim();
  if (configured === "off") return null;
  if (configured && configured !== primary && !bad.has(configured)) return configured;
  const ranked = rankGroq(await listGroq(), primary).filter((id) => !bad.has(id));
  return ranked[0] || null;
}
