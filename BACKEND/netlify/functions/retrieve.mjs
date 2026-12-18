// POST /api/retrieve — solo recuperación (sin generar). Lo usa el panel de
// evaluación para medir Hit@k, MRR y nDCG con distintas configuraciones.
import { requireUser } from "../../lib/auth.mjs";
import { handler, readJson, json, clampStr, HttpError } from "../../lib/http.mjs";
import { retrieve } from "../../lib/retrieval.mjs";

export default handler(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "Método no permitido");
  requireUser(req);
  const body = await readJson(req, 20_000);
  const query = clampStr(body.query, 2000).trim();
  if (!query) throw new HttpError(400, "La consulta está vacía.");
  const mode = ["hybrid", "semantic", "lexical"].includes(body.mode) ? body.mode : "hybrid";
  const k = Math.min(Math.max(Number(body.k) || 10, 1), 20);

  const r = await retrieve(query, { k, candidates: Math.max(24, k), mode, useRerank: body.rerank !== false });
  return json({
    mode,
    reranked: r.reranked,
    evidence: r.evidence,
    timings: r.timings,
    results: r.sources.map(({ content, ...s }) => ({ ...s, excerpt: String(content).slice(0, 240) })),
  });
});

export const config = { path: "/api/retrieve" };
