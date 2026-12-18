// GET    /api/documents          → lista del corpus (público)
// DELETE /api/documents?id=UUID  → borra documento, fragmentos y PDF (el cargador, o el periodista que lo subió)
import { requireUserOrAdmin } from "../../lib/auth.mjs";
import { handler, json, requireAdmin, HttpError } from "../../lib/http.mjs";
import { select, remove, deleteFile, publicFileUrl } from "../../lib/supabase.mjs";

const UUID = /^[0-9a-f-]{36}$/i;

export default handler(async (req) => {
  if (req.method === "GET") {
    const who = requireUserOrAdmin(req);
    const isAdmin = who.role === "admin";
    const cols = "id,title,organization,country,year,doc_type,layer,language,source_url,storage_path,pages,chunk_count,status,created_at";
    let rows;
    try {
      rows = await select("documents", `select=${cols},origin,authors,abstract&order=created_at.desc`);
    } catch {
      rows = await select("documents", `select=${cols}&order=created_at.desc`); // esquema anterior sin columnas nuevas
    }
    // Los periodistas solo ven documentos listos para consultar (sin errores ni duplicados a medias)
    if (!isAdmin) rows = rows.filter((d) => d.status === "ready");
    return json({
      documents: rows.map(({ origin, ...d }) => ({
        ...d,
        // El identificador de quien subió el documento no sale del servidor: solo si es tuyo o de la redacción
        origin: String(origin || "").startsWith("usuario:") ? "usuario" : origin,
        mine: origin === `usuario:${who.sub}`,
        file_url: publicFileUrl(d.storage_path),
      })),
    });
  }

  if (req.method === "DELETE") {
    const who = requireUserOrAdmin(req);
    const id = new URL(req.url).searchParams.get("id") || "";
    if (!UUID.test(id)) throw new HttpError(400, "id inválido");
    const [doc] = await select("documents", `select=storage_path,origin&id=eq.${id}`);
    if (!doc) throw new HttpError(404, "Documento no encontrado");
    if (who.role !== "admin" && doc.origin !== `usuario:${who.sub}`) throw new HttpError(403, "Solo puedes borrar los documentos que subiste.");
    await remove("documents", `id=eq.${id}`);
    try {
      await deleteFile(doc.storage_path);
    } catch (e) {
      console.warn("[ARIA] no se pudo borrar el PDF:", e.message);
    }
    return json({ ok: true });
  }

  throw new HttpError(405, "Método no permitido");
});

export const config = { path: "/api/documents" };
