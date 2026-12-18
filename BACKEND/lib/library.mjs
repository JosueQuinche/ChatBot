// Biblioteca que crece con las consultas: cada artículo científico citado en una
// respuesta se guarda (una sola vez) como documento de la categoría «Artículo científico»,
// con su resumen indexado para que futuras consultas también lo encuentren.
import { insert, select, update, supabaseReady } from "./supabase.mjs";
import { embed, toPgVector } from "./embeddings.mjs";

export async function saveAcademicToLibrary(items) {
  if (!supabaseReady() || !process.env.GEMINI_API_KEY) return 0;
  let added = 0;
  for (const a of items.slice(0, 4)) {
    const url = a.doi || a.url;
    if (!url || !a.title) continue;
    const exists = await select("documents", `select=id&source_url=eq.${encodeURIComponent(url)}&limit=1`);
    if (exists.length) continue;
    const abstract = String(a.content_original || a.content || "").slice(0, 3000);
    const [doc] = await insert("documents", [
      {
        title: String(a.title).slice(0, 200),
        organization: a.venue ? String(a.venue).slice(0, 200) : null,
        authors: (a.author_list?.length ? a.author_list.join(", ") : a.authors || "").slice(0, 400) || null,
        country: null,
        year: Number.isInteger(a.year) ? a.year : null,
        doc_type: "articulo",
        layer: "academico",
        language: ["es", "pt", "en"].includes(a.title_lang || a.lang) ? a.title_lang || a.lang : "en",
        source_url: url,
        abstract,
        origin: "consulta",
        pages: null,
        status: "processing",
      },
    ]);
    try {
      const text = `${a.title}. ${abstract}`;
      const [vec] = await embed([text], "RETRIEVAL_DOCUMENT");
      await insert("chunks", [{ document_id: doc.id, chunk_index: 0, content: text.slice(0, 4000), page: null, section: "Resumen", embedding: toPgVector(vec) }], {
        returning: false,
      });
      await update("documents", `id=eq.${doc.id}`, { status: "ready", chunk_count: 1 });
      added++;
    } catch (e) {
      await update("documents", `id=eq.${doc.id}`, { status: "error" }).catch(() => undefined);
      throw e;
    }
  }
  return added;
}
