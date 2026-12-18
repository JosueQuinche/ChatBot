// Representación vectorial con gemini-embedding-001 (Google AI Studio).
// Se reduce a 768 dimensiones (Matryoshka) y se normaliza a norma 1, de modo
// que el producto interno usado por el índice equivale a la similitud coseno.
import { HttpError } from "./http.mjs";

export const EMBEDDING_DIM = 768;
const MODEL = () => process.env.EMBEDDING_MODEL || "gemini-embedding-001";
const API = () => (process.env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com/v1beta").replace(/\/$/, "");

export function normalize(v) {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / n);
}

export const toPgVector = (v) => `[${v.map((x) => Number(x.toFixed(7))).join(",")}]`;

// Google responde «You exceeded your current quota… billing» tanto para el límite por minuto
// (p. ej. TokensPerMinute) como para el diario; solo el quotaId distingue uno de otro.
// Confundirlos detenía la carga como si se hubiera agotado la cuota del día.
export function isDailyQuota(text) {
  const t = String(text || "");
  if (/PerMinute|per ?minute/i.test(t)) return false;
  return /PerDay|per ?day|daily/i.test(t);
}

async function callBatch(texts, taskType, attempt = 0, timeoutMs = 0) {
  const res = await fetch(`${API()}/models/${MODEL()}:batchEmbedContents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY || "" },
    body: JSON.stringify({
      requests: texts.map((t) => ({
        model: `models/${MODEL()}`,
        content: { parts: [{ text: t.slice(0, 8000) }] },
        taskType,
        outputDimensionality: EMBEDDING_DIM,
      })),
    }),
    signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
  });
  if (res.status === 429 && attempt < 2 && !timeoutMs) {
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    return callBatch(texts, taskType, attempt + 1);
  }
  if (!res.ok) {
    const t = await res.text();
    if (res.status === 429) {
      // Mensaje claro (y detectable por el cargador): cuota diaria agotada o límite por minuto
      const daily = isDailyQuota(t);
      console.warn(`[ARIA] embeddings 429: ${t.replace(/\s+/g, " ").slice(0, 220)}`);
      throw new HttpError(
        429,
        daily
          ? "Se agotó la cuota diaria gratuita de embeddings de Gemini. Se renueva cada día; para cargar todo hoy activa la facturación en Google AI Studio."
          : "Límite por minuto de embeddings de Gemini alcanzado. Reintentando en unos segundos.",
      );
    }
    console.error(`[ARIA] embeddings ${res.status}: ${t.slice(0, 300)}`);
    throw new HttpError(502, `Embeddings (${res.status})`);
  }
  const data = await res.json();
  return data.embeddings.map((e) => normalize(e.values));
}

// Vectores de consultas ya vistas (las mismas preguntas se repiten mucho en pruebas y demostraciones):
// se ahorran una llamada y unos cientos de milisegundos por consulta.
const queryCache = new Map();
const QUERY_CACHE_MAX = 500;

/** @param {"RETRIEVAL_DOCUMENT"|"RETRIEVAL_QUERY"} taskType */
export async function embed(texts, taskType) {
  if (!process.env.GEMINI_API_KEY) throw new HttpError(500, "Falta GEMINI_API_KEY.");
  if (taskType === "RETRIEVAL_QUERY" && texts.length === 1) {
    const key = texts[0].trim().toLowerCase();
    if (queryCache.has(key)) return [queryCache.get(key)];
    // Una consulta no puede esperar los reintentos de una carga: si tarda, se sigue con búsqueda léxica
    const [v] = await callBatch(texts, taskType, 0, Number(process.env.EMBED_QUERY_TIMEOUT_MS || 4000));
    if (queryCache.size >= QUERY_CACHE_MAX) queryCache.delete(queryCache.keys().next().value);
    queryCache.set(key, v);
    return [v];
  }
  const out = [];
  for (let i = 0; i < texts.length; i += 100) out.push(...(await callBatch(texts.slice(i, i + 100), taskType)));
  return out;
}
