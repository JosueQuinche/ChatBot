// Motor alternativo: la app de Dify (prototipo de la primera iteración).
// Permite comparar en vivo el RAG propio con la configuración sin código.
import { HttpError } from "./http.mjs";

export const difyReady = () => Boolean(process.env.DIFY_API_KEY);

/** Llama a Dify en streaming y emite eventos normalizados: token | sources | conversation. */
export async function* difyStream({ query, conversationId, user }) {
  if (!difyReady()) throw new HttpError(400, "El motor Dify no está configurado (DIFY_API_KEY).");
  const base = (process.env.DIFY_API_BASE || "https://api.dify.ai/v1").replace(/\/$/, "");
  const res = await fetch(`${base}/chat-messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.DIFY_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      inputs: {},
      query,
      response_mode: "streaming",
      conversation_id: conversationId || "",
      user,
      auto_generate_name: false,
    }),
  });
  if (!res.ok) throw new HttpError(502, `Dify (${res.status}): ${(await res.text()).slice(0, 300)}`);

  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      for (const line of block.split("\n")) {
        if (!line.startsWith("data:")) continue;
        let ev;
        try {
          ev = JSON.parse(line.slice(5).trim());
        } catch {
          continue;
        }
        if (ev.conversation_id) yield { type: "conversation", id: ev.conversation_id };
        if (ev.event === "message" || ev.event === "agent_message") yield { type: "token", text: ev.answer || "" };
        if (ev.event === "message_end") {
          const res = ev.metadata?.retriever_resources || [];
          yield {
            type: "sources",
            sources: res.map((r, idx) => ({
              n: idx + 1,
              title: r.document_name || r.dataset_name,
              content: r.content,
              rerank_score: typeof r.score === "number" ? r.score : null,
            })),
          };
        }
        if (ev.event === "error") throw new HttpError(502, ev.message || "Error en Dify");
      }
    }
  }
}
