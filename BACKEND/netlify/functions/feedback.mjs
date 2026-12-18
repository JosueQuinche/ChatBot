// POST /api/feedback — valoración de una respuesta (👍 / 👎 con motivo).
import { requireUser } from "../../lib/auth.mjs";
import { handler, readJson, json, clampStr, HttpError } from "../../lib/http.mjs";
import { insert } from "../../lib/supabase.mjs";

const UUID = /^[0-9a-f-]{36}$/i;
const REASONS = ["cita_incorrecta", "sin_fuente", "no_respondio", "idioma", "incompleta", "util", "otro"];

export default handler(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "Método no permitido");
  requireUser(req);
  const b = await readJson(req, 10_000);
  if (!UUID.test(b.message_id || "")) throw new HttpError(400, "message_id inválido");
  const rating = b.rating === 1 ? 1 : b.rating === -1 ? -1 : null;
  if (rating === null) throw new HttpError(400, "rating debe ser 1 o -1");
  await insert(
    "feedback",
    [{ message_id: b.message_id, rating, reason: REASONS.includes(b.reason) ? b.reason : null, comment: clampStr(b.comment, 500) || null }],
    { returning: false },
  );
  return json({ ok: true });
});

export const config = { path: "/api/feedback" };
