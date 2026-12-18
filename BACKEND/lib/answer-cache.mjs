// Caché de respuestas para preguntas repetidas.
// En pruebas con usuarios, demostraciones y evaluaciones se hacen muchas veces las mismas preguntas
// (por ejemplo, el banco de preguntas del cliente). Repetirlas gasta la cuota gratuita de IA y hace
// esperar a la persona. Si la MISMA pregunta (sin conversación previa, adjuntos ni filtros) ya se
// respondió con la MISMA Biblioteca, se entrega esa respuesta al instante.
//
//  · Memoria del proceso (siempre) y, si existe, la tabla answer_cache de Supabase (compartida entre
//    instancias de Vercel). Si la tabla no existe, la caché sigue funcionando solo en memoria.
//  · La clave incluye la «versión» de la Biblioteca: al cargar o borrar documentos se invalida sola.
//  · ANSWER_CACHE_HOURS=0 la desactiva (por defecto, 72 h).
import crypto from "node:crypto";
import { select, insert, supabaseReady } from "./supabase.mjs";

const memory = new Map();
const MAX = 300;
let tableMissing = false;

export const cacheHours = () => Number(process.env.ANSWER_CACHE_HOURS ?? 72);
export const cacheEnabled = () => cacheHours() > 0;

/** Normaliza la pregunta: minúsculas, sin tildes, sin signos ni espacios repetidos. */
export function normalizeQuestion(q) {
  return String(q || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}%]+/gu, " ")
    .trim();
}

/** Versión de la Biblioteca: cambia si se añade, quita o recarga un documento. */
export function libraryVersion(catalog) {
  const ids = (catalog || []).map((d) => `${d.id}:${d.chunk_count ?? ""}`).sort().join("|");
  return crypto.createHash("sha1").update(ids).digest("hex").slice(0, 12);
}

export function cacheKey(query, lang, version) {
  return crypto.createHash("sha256").update(`${lang}\n${version}\n${normalizeQuestion(query)}`).digest("hex");
}

const fresh = (at) => Date.now() - new Date(at).getTime() < cacheHours() * 3600_000;

export async function getCached(key) {
  if (!cacheEnabled()) return null;
  const m = memory.get(key);
  if (m && fresh(m.at)) return m.value;
  if (tableMissing || !supabaseReady()) return null;
  try {
    const [row] = await select("answer_cache", `select=value,created_at&key=eq.${key}`);
    if (row && fresh(row.created_at)) {
      memory.set(key, { at: row.created_at, value: row.value });
      return row.value;
    }
  } catch (e) {
    if (/PGRST205|42P01|Could not find the table|relation "?(public\.)?answer_cache"? does not exist/i.test(e.message)) tableMissing = true;
  }
  return null;
}

export async function putCached(key, value) {
  if (!cacheEnabled()) return;
  if (memory.size >= MAX) memory.delete(memory.keys().next().value);
  const at = new Date().toISOString();
  memory.set(key, { at, value });
  if (tableMissing || !supabaseReady()) return;
  try {
    await insert("answer_cache", [{ key, value, created_at: at }], { returning: false, upsert: true });
  } catch (e) {
    if (/PGRST205|42P01|Could not find the table|relation "?(public\.)?answer_cache"? does not exist/i.test(e.message)) tableMissing = true;
  }
}

export function _resetAnswerCache() {
  memory.clear();
  tableMissing = false;
}
