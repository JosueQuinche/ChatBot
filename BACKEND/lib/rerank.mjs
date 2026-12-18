// Reordenamiento con un codificador cruzado multilingüe de Jina AI.
// Si no hay clave o el servicio falla, devuelve null y se conserva el orden RRF.

export const rerankReady = () => Boolean(process.env.JINA_API_KEY);

export async function rerank(query, documents, topN) {
  if (!rerankReady() || !documents.length) return null;
  try {
    const res = await fetch(`${(process.env.JINA_API_BASE || "https://api.jina.ai/v1").replace(/\/$/, "")}/rerank`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.JINA_API_KEY}` },
      body: JSON.stringify({
        model: process.env.RERANK_MODEL || "jina-reranker-v2-base-multilingual",
        query,
        documents,
        top_n: Math.min(topN, documents.length),
        return_documents: false,
      }),
      // Si Jina tarda, se sigue con el orden de la búsqueda híbrida (criterio 7.2: tiempo de respuesta)
      signal: AbortSignal.timeout(Number(process.env.RERANK_TIMEOUT_MS || 2500)),
    });
    if (!res.ok) {
      console.warn("[ARIA] rerank", res.status, (await res.text()).slice(0, 200));
      return null;
    }
    const data = await res.json();
    return data.results.map((r) => ({ index: r.index, score: r.relevance_score }));
  } catch (e) {
    console.warn("[ARIA] rerank", e.message);
    return null;
  }
}
