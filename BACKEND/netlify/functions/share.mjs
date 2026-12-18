// Sala de redacción: compartir un análisis con el editor mediante un enlace privado.
//   POST { action: "create", title, payload }           → { token }  (autor)
//   GET  ?token=…                                       → análisis + comentarios (cualquier usuario con sesión y el enlace)
//   GET  ?mine=1                                        → análisis que compartí, con su estado
//   POST { action: "comment", token, body }             → añade un comentario
//   POST { action: "review", token, status, body }      → aprobado | cambios (el editor)
import crypto from "node:crypto";
import { requireUser } from "../../lib/auth.mjs";
import { handler, readJson, json, clampStr, HttpError } from "../../lib/http.mjs";
import { insert, select, update } from "../../lib/supabase.mjs";
import { redactSensitive, logAccess } from "../../lib/security.mjs";

const TOKEN = /^[A-Za-z0-9_-]{16,40}$/;

function cleanPayload(p) {
  const msgs = Array.isArray(p?.messages) ? p.messages.slice(0, 40) : [];
  return {
    lang: ["es", "pt", "en"].includes(p?.lang) ? p.lang : "es",
    messages: msgs.map((m) => ({
      role: m.role === "user" ? "user" : "assistant",
      content: m.role === "user" ? redactSensitive(clampStr(m.content, 6000)).text : clampStr(m.content, 12000),
      evidence: ["alto", "parcial", "sin_respaldo"].includes(m.evidence) ? m.evidence : null,
      lang: clampStr(m.lang, 2) || null,
      sources: (Array.isArray(m.sources) ? m.sources : []).slice(0, 12).map((s) => ({
        n: Number(s.n) || 0, title: clampStr(s.title, 200), section: clampStr(s.section, 80) || null, page: Number(s.page) || null,
        country: clampStr(s.country, 60) || null, file_url: clampStr(s.file_url, 500) || null, source_url: clampStr(s.source_url, 500) || null,
        content: clampStr(s.content || s.excerpt, 1500),
      })),
      academic: (Array.isArray(m.academic) ? m.academic : []).slice(0, 6).map((a) => ({
        n: clampStr(a.n, 4), title: clampStr(a.title, 250), authors: clampStr(a.authors, 200), year: Number(a.year) || null, venue: clampStr(a.venue, 200) || null,
        url: clampStr(a.url, 500), doi: clampStr(a.doi, 300) || null, pdf_url: null, oa: Boolean(a.oa), lang: clampStr(a.lang, 2) || null, cited_by: Number(a.cited_by) || 0,
        content: clampStr(a.content, 1500), apa: clampStr(a.apa, 600), title_lang: clampStr(a.title_lang, 2) || undefined, translated: Boolean(a.translated),
      })),
    })),
  };
}

async function load(token) {
  if (!TOKEN.test(token || "")) throw new HttpError(400, "Enlace no válido.");
  const [share] = await select("shares", `select=*&token=eq.${token}`);
  if (!share) throw new HttpError(404, "Este análisis compartido no existe o fue eliminado.");
  return share;
}

export default handler(async (req) => {
  const s = requireUser(req);
  const url = new URL(req.url);

  if (req.method === "GET") {
    if (url.searchParams.get("mine")) {
      const rows = await select("shares", `select=id,token,title,status,reviewer,created_at,updated_at&owner_id=eq.${encodeURIComponent(s.sub)}&order=updated_at.desc&limit=50`);
      const withCounts = await Promise.all(
        rows.map(async (r) => ({ ...r, comments: (await select("share_comments", `select=id&share_id=eq.${r.id}`)).length })),
      );
      return json({ shares: withCounts });
    }
    const share = await load(url.searchParams.get("token"));
    const comments = await select("share_comments", `select=id,author_name,author_id,body,kind,created_at&share_id=eq.${share.id}&order=created_at.asc`);
    return json({ share: { ...share, is_owner: share.owner_id === s.sub }, comments });
  }

  if (req.method !== "POST") throw new HttpError(405, "Método no permitido");
  const b = await readJson(req, 400_000);

  if (b.action === "create") {
    const token = crypto.randomBytes(16).toString("base64url");
    const payload = cleanPayload(b.payload);
    if (!payload.messages.some((m) => m.role === "assistant")) throw new HttpError(400, "No hay análisis para compartir.");
    await insert("shares", [{ token, owner_id: s.sub, owner_name: s.name || s.email, title: redactSensitive(clampStr(b.title, 160)).text, payload, status: "pendiente" }], { returning: false });
    await logAccess(req, { user_id: s.sub, email: s.email, action: "share", detail: clampStr(b.title, 100) });
    return json({ token }, 201);
  }

  const share = await load(b.token);
  if (b.action === "comment") {
    const body = clampStr(b.body, 2000).trim();
    if (!body) throw new HttpError(400, "El comentario está vacío.");
    await insert("share_comments", [{ share_id: share.id, author_id: s.sub, author_name: s.name || s.email, body, kind: "comentario" }], { returning: false });
    await update("shares", `id=eq.${share.id}`, { updated_at: new Date().toISOString() });
    return json({ ok: true });
  }
  if (b.action === "review") {
    const status = b.status === "aprobado" ? "aprobado" : b.status === "cambios" ? "cambios" : null;
    if (!status) throw new HttpError(400, "Estado no válido.");
    if (share.owner_id === s.sub && status === "aprobado") throw new HttpError(403, "Otra persona (el editor) debe aprobar tu análisis.");
    const body = clampStr(b.body, 2000).trim();
    await insert("share_comments", [{ share_id: share.id, author_id: s.sub, author_name: s.name || s.email, body: body || status, kind: status }], { returning: false });
    await update("shares", `id=eq.${share.id}`, { status, reviewer: s.name || s.email, updated_at: new Date().toISOString() });
    await logAccess(req, { user_id: s.sub, email: s.email, action: "review", detail: `${status}: ${share.title}` });
    return json({ ok: true, status });
  }
  throw new HttpError(400, "Acción desconocida");
});

export const config = { path: "/api/share" };
