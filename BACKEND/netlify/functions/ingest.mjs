// POST /api/ingest — incorporación de un PDF al corpus en tres pasos.
// La usan el cargador de la Biblioteca (clave ADMIN_TOKEN) y los periodistas con sesión
// («Subir documento»): sus documentos se marcan como origin = "usuario:<id>", tienen un
// límite diario y de tamaño, y solo su autor puede completarlos o borrarlos.
//   { action: "upload-url", filename }                 → URL firmada para subir el PDF a Storage
//   { action: "create", doc: {...} }                   → crea el registro del documento
//   { action: "chunks", document_id, chunks: [...] }   → vectoriza e inserta un lote (≤ 40)
//   { action: "finish", document_id }                  → marca el documento como listo
//   { action: "cleanup" }                              → borra documentos con error y duplicados no listos
// «create» evita duplicados: si ya hay un documento LISTO con ese título responde exists=true;
// si hay uno a medias o con error, lo borra y empieza de nuevo.
// El texto del PDF se extrae en el navegador (pdf.js); así ninguna llamada supera el
// tiempo máximo de una función y el usuario ve el progreso lote a lote.
import { requireAdminAccess, requireUserOrAdmin } from "../../lib/auth.mjs";
import { logAccess } from "../../lib/security.mjs";
import { closedLibrary } from "../../lib/library-mode.mjs";
import { handler, readJson, json, requireAdmin, clampStr, HttpError } from "../../lib/http.mjs";
import { insert, update, select, remove, signedUploadUrl, publicFileUrl } from "../../lib/supabase.mjs";
import { embed, toPgVector } from "../../lib/embeddings.mjs";

const UUID = /^[0-9a-f-]{36}$/i;
const LAYERS = ["normativo", "guia", "caso", "academico"];
const TYPES = ["codigo", "guia", "ley", "manual", "caso", "declaracion", "articulo", "libro"];
// Límites para documentos subidos por periodistas (los planes gratuitos de embeddings tienen cuota diaria)
const MAX_USER_CHUNKS = () => Number(process.env.UPLOAD_MAX_CHUNKS || 900);
const MAX_USER_DOCS_DAY = () => Number(process.env.UPLOAD_MAX_PER_DAY || 5);

/** Comprueba que el documento existe y, si quien llama es un periodista, que lo subió él. */
async function ownDoc(who, id) {
  if (!UUID.test(id || "")) throw new HttpError(400, "document_id inválido");
  const [doc] = await select("documents", `select=id,origin,status,chunk_count&id=eq.${id}`);
  if (!doc) throw new HttpError(404, "Documento no encontrado");
  if (who.role !== "admin" && doc.origin !== `usuario:${who.sub}`) throw new HttpError(403, "Solo quien subió el documento puede modificarlo.");
  return doc;
}

const slug = (s) =>
  String(s)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9.]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 80) || "documento.pdf";

/** Índices de los fragmentos ya guardados de un documento (de 1000 en 1000: límite de PostgREST). */
async function savedIndexes(id) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = await select("chunks", `select=chunk_index&document_id=eq.${id}&order=chunk_index.asc&limit=1000&offset=${from}`);
    out.push(...rows.map((r) => r.chunk_index));
    if (rows.length < 1000) return out;
  }
}

export default handler(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "Método no permitido");
  const body = await readJson(req, 1_500_000);
  // Limpieza de la Biblioteca: solo el cargador o un administrador
  const who = body.action === "cleanup" ? requireAdminAccess(req) : requireUserOrAdmin(req);
  const isUser = who.role !== "admin";

  switch (body.action) {
    case "upload-url": {
      const name = slug(body.filename || "documento.pdf");
      const path = `${Date.now()}-${name.endsWith(".pdf") ? name : `${name}.pdf`}`;
      return json({ path, upload_url: await signedUploadUrl(path), file_url: publicFileUrl(path) });
    }

    case "create": {
      if (isUser && closedLibrary())
        throw new HttpError(403, "La Biblioteca está cerrada: ARIA solo consulta los documentos verificados del proyecto.");
      const d = body.doc || {};
      if (!clampStr(d.title, 200).trim()) throw new HttpError(400, "El título es obligatorio.");
      const same = await select("documents", `select=id,status,chunk_count,origin&title=eq.${encodeURIComponent(clampStr(d.title, 200).trim())}`);
      const ready = same.find((x) => x.status === "ready" && x.chunk_count > 0);
      if (ready) return json({ document: ready, exists: true });
      if (isUser) {
        const since = new Date(Date.now() - 24 * 3600_000).toISOString();
        const mine = await select("documents", `select=id&origin=eq.${encodeURIComponent(`usuario:${who.sub}`)}&created_at=gte.${encodeURIComponent(since)}`);
        if (mine.length >= MAX_USER_DOCS_DAY()) throw new HttpError(429, `Puedes subir hasta ${MAX_USER_DOCS_DAY()} documentos al día. Inténtalo mañana.`);
      }
      // Solo se reemplazan cargas a medias propias (o cualquiera, si es el cargador)
      for (const x of same) if (!isUser || x.origin === `usuario:${who.sub}`) await remove("documents", `id=eq.${x.id}`);
      const year = Number(d.year);
      const [row] = await insert("documents", [
        {
          title: clampStr(d.title, 200).trim(),
          organization: clampStr(d.organization, 200) || null,
          country: clampStr(d.country, 80) || null,
          year: Number.isInteger(year) && year > 1900 && year < 2100 ? year : null,
          doc_type: TYPES.includes(d.doc_type) ? d.doc_type : "codigo",
          layer: LAYERS.includes(d.layer) ? d.layer : "normativo",
          language: ["es", "pt", "en"].includes(d.language) ? d.language : "es",
          source_url: clampStr(d.source_url, 500) || null,
          storage_path: clampStr(d.storage_path, 300) || null,
          pages: Number(d.pages) || null,
          status: "processing",
          ...(isUser ? { origin: `usuario:${who.sub}`, authors: clampStr(d.authors, 300) || null } : {}),
        },
      ]);
      if (isUser) await logAccess(req, { user_id: who.sub, email: who.email, action: "upload", detail: row.title.slice(0, 120) });
      return json({ document: row, max_chunks: isUser ? MAX_USER_CHUNKS() : null });
    }

    case "chunks": {
      const owned = await ownDoc(who, body.document_id);
      const chunks = (Array.isArray(body.chunks) ? body.chunks : [])
        .slice(0, 40)
        .map((c) => ({
          chunk_index: Number(c.chunk_index) || 0,
          content: clampStr(c.content, 4000).trim(),
          page: Number(c.page) || null,
          section: clampStr(c.section, 80) || null,
        }))
        .filter((c) => c.content.length > 20);
      if (!chunks.length) return json({ inserted: 0 });
      if (isUser) {
        const have = await select("chunks", `select=id&document_id=eq.${owned.id}&limit=${MAX_USER_CHUNKS() + 1}`);
        if (have.length + chunks.length > MAX_USER_CHUNKS())
          throw new HttpError(413, `El documento supera el máximo de ${MAX_USER_CHUNKS()} fragmentos. Divide el PDF en partes (por capítulos) y súbelas por separado.`);
      }

      const vectors = await embed(
        chunks.map((c) => c.content),
        "RETRIEVAL_DOCUMENT",
      );
      await insert(
        "chunks",
        chunks.map((c, i) => ({ ...c, document_id: body.document_id, embedding: toPgVector(vectors[i]) })),
        { returning: false },
      );
      return json({ inserted: chunks.length });
    }

    case "finish": {
      await ownDoc(who, body.document_id);
      const rows = await select("chunks", `select=id&document_id=eq.${body.document_id}`);
      const [doc] = await update("documents", `id=eq.${body.document_id}`, {
        status: rows.length ? "ready" : "error",
        chunk_count: rows.length,
      });
      return json({ document: doc });
    }

    case "cleanup": {
      // Con error, o «procesando» desde hace más de 30 min (carga interrumpida). Nunca toca los listos.
      const bad = await select("documents", "select=id&status=eq.error");
      const since = new Date(Date.now() - 30 * 60_000).toISOString();
      const stale = await select("documents", `select=id&status=eq.processing&created_at=lt.${encodeURIComponent(since)}`);
      const ids = [...new Set([...bad, ...stale].map((x) => x.id))];
      for (const id of ids) await remove("documents", `id=eq.${id}`);
      return json({ removed: ids.length });
    }

    case "sync-closed": {
      // Biblioteca cerrada: solo quedan activos («ready») los títulos permitidos; el resto se
      // archiva (no se borra, así se puede reabrir). Los permitidos que estaban archivados vuelven.
      if (isUser) throw new HttpError(403, "Solo para el cargador de la Biblioteca.");
      const allowed = new Set((Array.isArray(body.titles) ? body.titles : []).map((t) => clampStr(t, 200).trim().toLowerCase()).filter(Boolean));
      if (!allowed.size) throw new HttpError(400, "Falta la lista de documentos permitidos.");
      const docs = await select("documents", "select=id,title,status,chunk_count");
      const archived = [];
      const restored = [];
      for (const d of docs) {
        const ok = allowed.has(String(d.title).trim().toLowerCase());
        if (!ok && d.status === "ready") {
          await update("documents", `id=eq.${d.id}`, { status: "archivado" });
          archived.push(d.title);
        } else if (ok && d.status === "archivado") {
          await update("documents", `id=eq.${d.id}`, { status: d.chunk_count > 0 ? "ready" : "error" });
          restored.push(d.title);
        }
      }
      const active = docs.filter((d) => allowed.has(String(d.title).trim().toLowerCase()) && (d.status === "ready" || restored.includes(d.title))).length;
      return json({ active, archived, restored });
    }

    case "resume-info": {
      // Carga que se pausó al agotarse la cuota diaria: se continúa donde quedó, sin repetir fragmentos
      if (isUser) throw new HttpError(403, "Solo el cargador del corpus puede retomar cargas.");
      const title = clampStr(body.title, 200).trim();
      if (!title) return json({});
      const [doc] = await select("documents", `select=id,title,status,storage_path&title=eq.${encodeURIComponent(title)}&status=eq.pausado&limit=1`);
      if (!doc) return json({});
      return json({ document: doc, done: await savedIndexes(doc.id) });
    }

    case "pause": {
      // Cuota diaria agotada a mitad de un documento: se conservan los fragmentos ya vectorizados
      await ownDoc(who, body.document_id);
      const done = await savedIndexes(body.document_id);
      await update("documents", `id=eq.${body.document_id}`, { status: done.length ? "pausado" : "error", chunk_count: done.length });
      return json({ ok: true, saved: done.length });
    }

    case "fail": {
      await ownDoc(who, body.document_id);
      await update("documents", `id=eq.${body.document_id}`, { status: "error" });
      return json({ ok: true });
    }

    default:
      throw new HttpError(400, "Acción desconocida");
  }
});

export const config = { path: "/api/ingest" };
