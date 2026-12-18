// Selección automática de modelos y cadena de respaldo ante modelos retirados (404) y saturación (429).
import { test } from "node:test";
import assert from "node:assert/strict";
import { rankGeminiText, rankGeminiImage, rankGroq, _resetModelCache } from "../lib/models.mjs";
import { streamCompletion, completeAux } from "../lib/llm.mjs";

const gm = (id, methods = ["generateContent"]) => ({ id, methods });

test("elige el Gemini Flash más reciente y estable para texto", () => {
  const list = [gm("gemini-2.5-flash"), gm("gemini-3.6-flash"), gm("gemini-3.8-flash-preview"), gm("gemini-3.5-flash-lite"), gm("gemini-3.6-flash-image"), gm("gemini-embedding-001", ["embedContent"]), gm("gemini-3.6-flash-tts")];
  const r = rankGeminiText(list);
  assert.equal(r[0], "gemini-3.6-flash");
  assert.ok(!r.includes("gemini-3.6-flash-image") && !r.includes("gemini-embedding-001") && !r.includes("gemini-3.6-flash-tts"));
  assert.equal(rankGeminiText([...list, gm("gemini-flash-latest")])[0], "gemini-flash-latest");
  assert.equal(rankGeminiImage(list)[0], "gemini-3.6-flash-image");
});

test("elige un respaldo de Groq distinto del principal y que no sea de audio", () => {
  const r = rankGroq([{ id: "openai/gpt-oss-120b" }, { id: "whisper-large-v3" }, { id: "qwen/qwen3.6-27b" }, { id: "openai/gpt-oss-20b" }, { id: "meta-llama/llama-guard-4-12b" }], "openai/gpt-oss-120b");
  assert.deepEqual(r, ["openai/gpt-oss-20b", "qwen/qwen3.6-27b"]);
});

function sse(lines) {
  return new Response(lines.map((l) => `data: ${l}\n\n`).join(""), { status: 200, headers: { "content-type": "text/event-stream" } });
}

function fakeServices({ groqPrimary = 429, fallbackOk = true, geminiOk = true } = {}) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    url = String(url);
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url, model: body?.model });
    if (url.includes("generativelanguage") && url.includes("/models?")) {
      return Response.json({ models: [{ name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] }, { name: "models/gemini-3.6-flash", supportedGenerationMethods: ["generateContent"] }] });
    }
    if (url.includes("generativelanguage")) {
      if (url.includes("gemini-2.5-flash")) return new Response('{"error":{"code":404,"message":"This model models/gemini-2.5-flash is no longer available to new users."}}', { status: 404 });
      if (!geminiOk) return new Response('{"error":{"code":429}}', { status: 429 });
      const part = { candidates: [{ content: { parts: [{ text: "respuesta de Gemini" }] } }] };
      return url.includes("stream") ? sse([JSON.stringify(part)]) : Response.json(part);
    }
    if (url.endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }, { id: "meta-llama/llama-4-scout-17b-16e-instruct" }, { id: "openai/gpt-oss-20b" }] });
    if (url.endsWith("/chat/completions")) {
      if (body.model === "openai/gpt-oss-120b") {
        if (groqPrimary === 200) return sse([JSON.stringify({ choices: [{ delta: { content: "principal" } }] }), "[DONE]"]);
        return new Response('{"error":{"message":"Rate limit"}}', { status: groqPrimary, headers: { "retry-after": "40" } });
      }
      if (body.model.includes("llama-4-scout")) return new Response('{"error":{"code":"model_not_found"}}', { status: 404 });
      if (fallbackOk) return sse([JSON.stringify({ choices: [{ delta: { content: `respaldo ${body.model}` } }] }), "[DONE]"]);
      return new Response("{}", { status: 429 });
    }
    return new Response("?", { status: 500 });
  };
  return calls;
}

async function collect(gen) {
  let s = "";
  for await (const t of gen) s += t;
  return s;
}

const setEnv = (extra = {}) => {
  _resetModelCache();
  Object.assign(process.env, { GROQ_API_KEY: "x", GEMINI_API_KEY: "y", GEMINI_FALLBACK: "on", GEMINI_CHAT_MODEL: "gemini-2.5-flash", AUX_MODEL: "gemini-2.5-flash", ...extra });
  delete process.env.LLM_FALLBACK_MODEL;
};

test("Groq saturado y gemini-2.5-flash retirado: responde el Gemini Flash disponible", async () => {
  setEnv();
  const calls = fakeServices();
  const out = await collect(streamCompletion([{ role: "user", content: "hola" }]));
  assert.equal(out, "respuesta de Gemini");
  assert.ok(calls.some((c) => c.url.includes("gemini-3.6-flash:streamGenerateContent")));
});

test("Groq saturado y Gemini sin cuota: usa otro modelo de Groq aunque el configurado ya no exista", async () => {
  setEnv({ LLM_FALLBACK_MODEL: "meta-llama/llama-4-scout-17b-16e-instruct" });
  process.env.LLM_FALLBACK_MODEL = "meta-llama/llama-4-scout-17b-16e-instruct";
  fakeServices({ geminiOk: false });
  const out = await collect(streamCompletion([{ role: "user", content: "hola" }]));
  assert.equal(out, "respaldo openai/gpt-oss-20b");
});

test("todo saturado: mensaje claro de límite (429), sin error técnico", async () => {
  setEnv();
  fakeServices({ geminiOk: false, fallbackOk: false });
  await assert.rejects(collect(streamCompletion([{ role: "user", content: "hola" }])), (e) => e.status === 429);
});

test("tareas auxiliares: saltan el modelo retirado sin pasar por Groq", async () => {
  setEnv();
  const calls = fakeServices({ groqPrimary: 200 });
  const out = await completeAux([{ role: "system", content: "s" }, { role: "user", content: "u" }]);
  assert.equal(out, "respuesta de Gemini");
  assert.ok(!calls.some((c) => c.url.endsWith("/chat/completions")));
});

test("límite diario de Groq: mensaje con el tiempo real de espera", async () => {
  const { retryAfter, limitMessage, RATE_LIMIT_MESSAGE } = await import("../lib/llm.mjs");
  const daily = "Rate limit reached for model `openai/gpt-oss-120b` on tokens per day (TPD): Limit 200000, Used 199500, Requested 5200. Please try again in 1h12m30.5s.";
  assert.equal(retryAfter(null, daily), 4350.5);
  assert.equal(retryAfter(null, "Please try again in 12m3s"), 723);
  assert.equal(retryAfter(null, "Please try again in 2.5s"), 2.5);
  assert.equal(retryAfter(null, "Please try again in 450ms"), 8);
  assert.match(limitMessage(daily, 4350.5), /límite diario.*1 h 13 min/);
  assert.equal(limitMessage("tokens per minute (TPM)", 4), RATE_LIMIT_MESSAGE);
});
