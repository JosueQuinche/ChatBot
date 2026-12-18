// Registro de decisiones editoriales (respaldo del medio): qué se decidió, quién, cuándo y
// con qué fundamentos. Cada registro lleva un hash SHA-256 encadenado con el anterior:
// si alguien modifica o borra un registro en la base, la cadena deja de cuadrar y se detecta.
//   POST { chat_id, title, question, decision, rationale, measures, sources, role } → registro
//   GET  ?all=1 (admin)                                                            → lista + verificación
import crypto from "node:crypto";
import { requireUser } from "../../lib/auth.mjs";
import { handler, readJson, json, clampStr, HttpError } from "../../lib/http.mjs";
import { insert, select } from "../../lib/supabase.mjs";
import { redactSensitive, logAccess } from "../../lib/security.mjs";

export const DECISIONS = ["publicar", "publicar_cambios", "no_publicar", "consultar_juridico", "postergar"];
const ROLES = ["periodista", "editor", "director", "jurídico", "otro"];

/** Hash canónico de un registro (orden fijo de campos). */
export function recordHash(r, prev) {
  const canon = JSON.stringify([
    prev || "", r.user_id, r.user_name, r.role, r.chat_id, r.title, r.question, r.decision, r.rationale, r.measures, r.sources || [], new Date(r.created_at).toISOString(),
  ]);
  return crypto.createHash("sha256").update(canon).digest("hex");
}

/** Recorre la cadena completa y marca cada registro como íntegro o alterado. */
export function verifyChain(rows) {
  const out = new Map();
  let prev = "";
  let broken = false;
  for (const r of rows) {
    const ok = !broken && (r.prev_hash || "") === prev && recordHash(r, prev) === r.hash;
    if (!ok) broken = true;
    out.set(r.id, ok);
    prev = r.hash;
  }
  return out;
}

export default handler(async (req) => {
  const s = requireUser(req);

  if (req.method === "GET") {
    const all = await select("decisions", "select=*&order=id.asc&limit=5000");
    const check = verifyChain(all);
    const wantAll = new URL(req.url).searchParams.get("all") && s.role === "admin";
    const rows = all.filter((r) => wantAll || r.user_id === s.sub).reverse();
    return json({ decisions: rows.map((r) => ({ ...r, intact: check.get(r.id) })), chain_ok: [...check.values()].every(Boolean), total: all.length });
  }

  if (req.method !== "POST") throw new HttpError(405, "Método no permitido");
  const b = await readJson(req, 60_000);
  if (!DECISIONS.includes(b.decision)) throw new HttpError(400, "Elige una decisión.");
  const rationale = redactSensitive(clampStr(b.rationale, 3000).trim()).text;
  if (rationale.length < 10) throw new HttpError(400, "Explica brevemente el fundamento de la decisión.");
  const [last] = await select("decisions", "select=hash&order=id.desc&limit=1");
  const rec = {
    user_id: s.sub,
    user_name: s.name || s.email,
    role: ROLES.includes(b.role) ? b.role : "periodista",
    chat_id: clampStr(b.chat_id, 64) || null,
    title: redactSensitive(clampStr(b.title, 200)).text,
    question: redactSensitive(clampStr(b.question, 2000)).text,
    decision: b.decision,
    rationale,
    measures: redactSensitive(clampStr(b.measures, 1500)).text,
    sources: (Array.isArray(b.sources) ? b.sources : []).slice(0, 12).map((x) => clampStr(x, 250)),
    created_at: new Date().toISOString(),
    prev_hash: last?.hash || "",
  };
  rec.hash = recordHash(rec, rec.prev_hash);
  const [row] = await insert("decisions", [rec]);
  await logAccess(req, { user_id: s.sub, email: s.email, action: "decision", detail: `${b.decision}: ${rec.title}` });
  return json({ decision: row }, 201);
});

export const config = { path: "/api/decisions" };
