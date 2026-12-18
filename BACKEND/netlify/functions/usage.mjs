// GET /api/usage — consultas usadas hoy, límite diario y fecha de reinicio (indicador circular).
import { requireUser } from "../../lib/auth.mjs";
import { handler, json, HttpError } from "../../lib/http.mjs";
import { usageFor } from "../../lib/usage.mjs";

export default handler(async (req) => {
  if (req.method !== "GET") throw new HttpError(405, "Método no permitido");
  const session = requireUser(req);
  return json(await usageFor(session));
});

export const config = { path: "/api/usage" };
