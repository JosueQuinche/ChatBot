// Contexto de actualidad desde la red (opcional): Tavily, limitado a dominios autorizados.

export const DEFAULT_DOMAINS = [
  "chequeado.com", "ecuadorchequea.com", "lupa.uol.com.br", "maldita.es", "newtral.es",
  "factual.afp.com", "fullfact.org", "unesco.org", "ifj.org", "rsf.org", "cpj.org",
  "fundamedios.org.ec", "consejodecomunicacion.gob.ec",
];

import { closedLibrary } from "./library-mode.mjs";

export const webReady = () => Boolean(process.env.TAVILY_API_KEY) && !closedLibrary();

export async function webSearch(query) {
  if (!webReady()) return [];
  const domains = (process.env.WEB_DOMAINS || "").split(",").map((d) => d.trim()).filter(Boolean);
  try {
    const res = await fetch(`${(process.env.TAVILY_API_BASE || "https://api.tavily.com").replace(/\/$/, "")}/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.TAVILY_API_KEY}` },
      body: JSON.stringify({
        query,
        search_depth: "basic",
        max_results: 4,
        include_domains: domains.length ? domains : DEFAULT_DOMAINS,
      }),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.results || []).map((r, i) => ({
      n: `W${i + 1}`,
      title: r.title,
      url: r.url,
      content: String(r.content || "").slice(0, 900),
      published: r.published_date || null,
    }));
  } catch {
    return [];
  }
}
