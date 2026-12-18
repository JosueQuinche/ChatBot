// GET /api/health — qué servicios están configurados (nunca devuelve claves).
import { handler, json } from "../../lib/http.mjs";
import { supabaseReady } from "../../lib/supabase.mjs";
import { llmReady } from "../../lib/llm.mjs";
import { rerankReady } from "../../lib/rerank.mjs";
import { webReady } from "../../lib/web.mjs";
import { difyReady } from "../../lib/dify.mjs";
import { academicReady } from "../../lib/academic.mjs";
import { closedLibrary } from "../../lib/library-mode.mjs";

export default handler(async () =>
  json({
    ok: true,
    library: { closed: closedLibrary() },
      services: {
      database: supabaseReady(),
      embeddings: Boolean(process.env.GEMINI_API_KEY),
      llm: llmReady(),
      rerank: rerankReady(),
      vision: Boolean(process.env.GEMINI_API_KEY),
      web: webReady(),
      academic: academicReady(),
      dify: difyReady(),
      admin: Boolean(process.env.ADMIN_TOKEN),
    },
    auth: { google_client_id: process.env.GOOGLE_CLIENT_ID || null, invite_required: Boolean(process.env.INVITE_CODE) },
    models: {
      llm: process.env.LLM_MODEL || "openai/gpt-oss-120b",
      embeddings: process.env.EMBEDDING_MODEL || "gemini-embedding-001",
      rerank: process.env.RERANK_MODEL || "jina-reranker-v2-base-multilingual",
      vision: process.env.VISION_MODEL || "Gemini Flash (automático)",
    },
  }),
);

export const config = { path: "/api/health" };
