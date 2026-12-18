// Modelo generativo servido por GroqCloud (API compatible con OpenAI), en streaming.
import { HttpError } from "./http.mjs";
import { geminiFetch, groqFallback, markUnavailable, isUnavailable } from "./models.mjs";

export const llmReady = () => Boolean(process.env.GROQ_API_KEY);

export const RATE_LIMIT_MESSAGE =
  "ARIA está recibiendo muchas consultas en este momento (límite del servicio gratuito de IA). Espera unos segundos y vuelve a intentarlo.";
const PRIMARY = () => process.env.LLM_MODEL || "openai/gpt-oss-120b";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const geminiOn = () => Boolean(process.env.GEMINI_API_KEY) && process.env.GEMINI_FALLBACK !== "off";

async function groqRequest(model, messages, { temperature, maxTokens, signal }) {
  const body = { model, messages, stream: true, temperature, max_completion_tokens: maxTokens };
  // reasoning_effort solo para modelos de razonamiento (gpt-oss); vacío lo desactiva
  const effort = process.env.LLM_REASONING_EFFORT ?? "low";
  if (effort && /gpt-oss/.test(model)) body.reasoning_effort = effort;
  // Qwen y DeepSeek escriben su razonamiento en el texto: se oculta
  if (/qwen|deepseek/i.test(model)) body.reasoning_format = "hidden";
  return fetch(`${(process.env.GROQ_API_BASE || "https://api.groq.com/openai/v1").replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify(body),
    signal,
  });
}

/** Segundos que pide esperar Groq tras un 429 (cabecera retry-after o mensaje «try again in 1h2m3.5s»). */
export function retryAfter(res, text) {
  const h = Number(res?.headers?.get?.("retry-after"));
  if (Number.isFinite(h) && h > 0) return h;
  const m = /try again in\s*(?:(\d+)h)?\s*(?:(\d+)m(?!s))?\s*(?:([\d.]+)s)?/i.exec(text || "");
  if (!m || !(m[1] || m[2] || m[3])) return 8;
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
}

/** Mensaje para la persona cuando se agota el plan gratuito: distingue el límite por minuto del diario. */
export function limitMessage(text, waitSeconds) {
  if (/per day|\(TPD\)|\(RPD\)|daily/i.test(text || "") || waitSeconds > 120) {
    const min = Math.max(1, Math.ceil(waitSeconds / 60));
    const when = min >= 60 ? `${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min` : ""}`.trim() : `${min} min`;
    return `Se alcanzó el límite diario del servicio gratuito de IA. Se restablece en aproximadamente ${when}.`;
  }
  return RATE_LIMIT_MESSAGE;
}

/** Prueba el respaldo de Groq; si el modelo ya no existe (404) lo descarta y prueba el siguiente. */
async function groqFallbackRequest(messages, opts) {
  for (let i = 0; i < 3; i++) {
    const fb = await groqFallback(PRIMARY());
    if (!fb) return null;
    const res = await groqRequest(fb, messages, opts);
    if (res.status === 404 || res.status === 400) {
      const t = await res.text().catch(() => "");
      if (res.status === 404 || /model/i.test(t)) {
        console.warn(`[ARIA] respaldo de Groq «${fb}» no disponible; pruebo otro`);
        markUnavailable(fb);
        continue;
      }
      return new Response(t, { status: res.status });
    }
    if (res.ok) console.warn(`[ARIA] ${PRIMARY()} saturado; responde ${fb}`);
    return res;
  }
  return null;
}

/** Respaldo gratuito con Gemini: devuelve el generador ya iniciado o null si no responde. */
async function tryGemini(messages, temperature, maxTokens) {
  if (!geminiOn()) return null;
  try {
    const gen = streamGemini(messages, { temperature, maxTokens });
    const first = await gen.next();
    return { first, gen };
  } catch (e) {
    console.warn("[ARIA] respaldo Gemini no disponible:", e.message);
    return null;
  }
}

/** Error 429 para la persona; si el límite es diario, lleva la hora en que vuelve el servicio. */
export function limitError(text, waitSeconds) {
  const err = new HttpError(429, limitMessage(text, waitSeconds));
  if (/per day|\(TPD\)|\(RPD\)|daily/i.test(text || "") || waitSeconds > 120) {
    err.daily = true;
    err.resetAt = new Date(Date.now() + Math.max(60, waitSeconds || 0) * 1000).toISOString();
  }
  return err;
}

/** Genera texto en streaming: produce los fragmentos de la respuesta. */
export async function* streamCompletion(messages, { temperature = 0.3, maxTokens = 1800, signal } = {}) {
  if (!llmReady()) throw new HttpError(500, "Falta GROQ_API_KEY.");
  const opts = { temperature, maxTokens, signal };
  let res = isUnavailable(PRIMARY()) ? null : await groqRequest(PRIMARY(), messages, opts);
  if (res && res.status === 404) {
    console.error(`[ARIA] el modelo principal ${PRIMARY()} ya no existe en Groq; uso el respaldo`);
    markUnavailable(PRIMARY());
    await res.text().catch(() => "");
    res = null;
  }
  if (!res || res.status === 429) {
    const firstText = res ? await res.text() : "";
    const wait = res ? retryAfter(res, firstText) : 0;
    // 1) Gemini Flash con la misma clave de Gemini (cuota propia) · 2) otro modelo de Groq
    const g = await tryGemini(messages, temperature, maxTokens);
    if (g) {
      console.warn(`[ARIA] ${PRIMARY()} saturado o no disponible; responde Gemini como respaldo gratuito`);
      if (!g.first.done) yield g.first.value;
      yield* g.gen;
      return;
    }
    res = await groqFallbackRequest(messages, opts);
    if (!res || res.status === 429) {
      // 3) Último intento: esperar lo que pide el servicio (como máximo 15 s) y repetir con el principal
      if (isUnavailable(PRIMARY()) || wait > 15) throw limitError(firstText, wait);
      await sleep(Math.ceil(wait * 1000) + 300);
      res = await groqRequest(PRIMARY(), messages, opts);
      if (res.status === 429) {
        const t = await res.text().catch(() => "");
        throw limitError(t, retryAfter(res, t));
      }
    }
  }
  if (!res.ok) {
    const t = await res.text();
    console.error(`[ARIA] modelo generativo ${res.status}: ${t.slice(0, 400)}`);
    throw new HttpError(502, `Modelo generativo (${res.status})`);
  }

  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (payload === "[DONE]") return;
      try {
        const delta = JSON.parse(payload).choices?.[0]?.delta?.content;
        if (delta) yield delta;
      } catch {
        /* línea incompleta: se ignora */
      }
    }
  }
}

/** Respuesta completa sin streaming (para tareas internas cortas). */
export async function complete(messages, opts) {
  let out = "";
  for await (const t of streamCompletion(messages, opts)) out += t;
  return out;
}

/**
 * Tareas auxiliares cortas (palabras clave, traducciones, JSON): con Gemini Flash si hay clave,
 * para no gastar el límite por minuto del modelo principal; si falla, con Groq.
 */
export async function completeAux(messages, { temperature = 0.1, maxTokens = 1500 } = {}) {
  if (process.env.GEMINI_API_KEY && process.env.AUX_PROVIDER !== "groq") {
    try {
      const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      const { res } = await geminiFetch(
        "text",
        process.env.AUX_MODEL,
        { ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), contents: toGeminiContents(messages), generationConfig: { temperature, maxOutputTokens: maxTokens } },
        { timeoutMs: 20_000 },
      );
      const out = await res.json();
      const text = (out.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
      if (text.trim()) return text;
      throw new Error("Gemini sin texto");
    } catch (e) {
      console.warn("[ARIA] tarea auxiliar con Gemini falló, uso Groq:", e.message);
    }
  }
  return complete(messages, { temperature, maxTokens });
}

// ------------------------- Tareas rápidas (traducción) -------------------------
// Orden: Groq con un modelo pequeño y muy rápido (cuota propia, distinta del modelo del chat)
// → Gemini «lite» → cadena normal. Un proveedor que acaba de fallar se salta durante un minuto,
// para no perder tiempo esperando una respuesta que va a fallar otra vez.
const cooldown = { groq: 0, gemini: 0 };
const FAST_GROQ = () => process.env.TRANSLATE_GROQ_MODEL || "openai/gpt-oss-20b";

async function groqOnce(model, messages, { temperature, maxTokens, timeoutMs }) {
  const body = { model, messages, temperature, max_completion_tokens: maxTokens };
  if (/gpt-oss/.test(model)) body.reasoning_effort = "low";
  const res = await fetch(`${(process.env.GROQ_API_BASE || "https://api.groq.com/openai/v1").replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const err = new Error(`Groq ${res.status}: ${text.slice(0, 160)}`);
    err.status = res.status;
    err.wait = res.status === 429 ? retryAfter(res, text) : 0;
    throw err;
  }
  const out = await res.json();
  const text = out.choices?.[0]?.message?.content || "";
  if (!text.trim()) throw new Error("Groq sin texto");
  return text;
}

async function geminiOnce(messages, { temperature, maxTokens, timeoutMs }) {
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const { res } = await geminiFetch(
    "fast",
    process.env.TRANSLATE_GEMINI_MODEL,
    { ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), contents: toGeminiContents(messages), generationConfig: { temperature, maxOutputTokens: maxTokens } },
    { timeoutMs },
  );
  const out = await res.json();
  const text = (out.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
  if (!text.trim()) throw new Error("Gemini sin texto");
  return text;
}

/** Respuesta lo más rápida posible para tareas cortas (traducciones). */
export async function completeFast(messages, { temperature = 0, maxTokens = 1500, timeoutMs = 15_000 } = {}) {
  const order = process.env.TRANSLATE_PROVIDER === "gemini" ? ["gemini", "groq"] : ["groq", "gemini"];
  const available = { groq: Boolean(process.env.GROQ_API_KEY), gemini: Boolean(process.env.GEMINI_API_KEY) };
  let lastError = null;
  for (const p of order) {
    if (!available[p] || cooldown[p] > Date.now()) continue;
    try {
      return p === "groq" ? await groqOnce(FAST_GROQ(), messages, { temperature, maxTokens, timeoutMs }) : await geminiOnce(messages, { temperature, maxTokens, timeoutMs });
    } catch (e) {
      lastError = e;
      // límite alcanzado o modelo inexistente: se salta este proveedor un rato
      if (e.status === 429 || e.status === 404 || e.name === "TimeoutError") cooldown[p] = Date.now() + Math.min(120, Math.max(30, e.wait || 60)) * 1000;
      console.warn(`[ARIA] traducción rápida con ${p} falló: ${e.message}`);
    }
  }
  return completeAux(messages, { temperature, maxTokens });
}

/** Solo para pruebas: reinicia las pausas de los proveedores rápidos. */
export function _resetFastCooldown() {
  cooldown.groq = 0;
  cooldown.gemini = 0;
}

/** Turnos en el formato de Gemini (sin «system» y sin dos turnos seguidos del mismo rol). */
function toGeminiContents(messages) {
  const contents = [];
  for (const m of messages.filter((x) => x.role !== "system")) {
    const role = m.role === "assistant" ? "model" : "user";
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts[0].text += `\n\n${m.content}`;
    else contents.push({ role, parts: [{ text: String(m.content || "") }] });
  }
  return contents;
}

/** Respaldo gratuito: Gemini Flash en streaming (SSE), con la misma GEMINI_API_KEY. */
export async function* streamGemini(messages, { temperature = 0.3, maxTokens = 1800 } = {}) {
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const { res } = await geminiFetch(
    "text",
    process.env.GEMINI_CHAT_MODEL,
    { ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), contents: toGeminiContents(messages), generationConfig: { temperature, maxOutputTokens: Math.max(maxTokens, 2500) } },
    { stream: true },
  );
  if (!res.body) throw new Error("Gemini sin respuesta");
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      try {
        const data = JSON.parse(line.slice(5).trim());
        const text = (data.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
        if (text) yield text;
      } catch {
        /* fragmento incompleto */
      }
    }
  }
}
