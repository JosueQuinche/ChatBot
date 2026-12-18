// Utilidades HTTP comunes: CORS, JSON, errores y protección de rutas de administración.

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": process.env.ALLOWED_ORIGIN || "*",
    "Access-Control-Allow-Headers": "content-type, x-admin-token, authorization",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Max-Age": "86400",
  };
}

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...corsHeaders() },
  });
}

// Mensaje que ve el usuario ante fallos internos: nunca se exponen trazas, rutas ni respuestas de proveedores
export const GENERIC_ERROR = "El servicio de IA no respondió como se esperaba. Inténtalo de nuevo en unos segundos; tu conversación se conserva.";
export function publicMessage(err) {
  const status = err instanceof HttpError ? err.status : 500;
  if (status < 500) return err.message;
  if (err instanceof HttpError && /^Falta|^Faltan/.test(err.message)) return err.message; // configuración (sin valores)
  return GENERIC_ERROR;
}

/** Envuelve un manejador: responde a OPTIONS, captura errores y añade CORS. */
export function handler(fn) {
  return async (req, ctx) => {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders() });
    try {
      return await fn(req, ctx);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status >= 500) console.error("[ARIA]", err);
      return json({ error: publicMessage(err), ...(err?.extra || {}) }, status);
    }
  };
}

export function requireAdmin(req) {
  const expected = process.env.ADMIN_TOKEN;
  if (!expected) throw new HttpError(500, "ADMIN_TOKEN no está configurado en el backend.");
  if (req.headers.get("x-admin-token") !== expected) throw new HttpError(401, "Clave de administración incorrecta.");
}

export async function readJson(req, maxBytes = 2_000_000) {
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "Solicitud demasiado grande.");
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new HttpError(400, "JSON inválido.");
  }
}

export function requireEnv(...names) {
  const missing = names.filter((n) => !process.env[n]);
  if (missing.length) throw new HttpError(500, `Faltan variables de entorno: ${missing.join(", ")}`);
}

export const clampStr = (v, max) => String(v ?? "").slice(0, max);
