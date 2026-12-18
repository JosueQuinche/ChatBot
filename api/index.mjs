// =====================================================================
//  ARIA en Vercel: una sola función recibe todas las rutas /api/* y las
//  entrega a las MISMAS funciones del backend (BACKEND/netlify/functions),
//  que trabajan con Request/Response estándar. Así no se duplica código:
//  en local se usa dev-server.mjs, en Netlify sus Functions y en Vercel esta.
//  vercel.json reescribe /api/(.*) hacia esta función.
// =====================================================================
import auth from "../BACKEND/netlify/functions/auth.mjs";
import chat from "../BACKEND/netlify/functions/chat.mjs";
import conceptMap from "../BACKEND/netlify/functions/concept-map.mjs";
import decisions from "../BACKEND/netlify/functions/decisions.mjs";
import describeImage from "../BACKEND/netlify/functions/describe-image.mjs";
import documents from "../BACKEND/netlify/functions/documents.mjs";
import feedback from "../BACKEND/netlify/functions/feedback.mjs";
import health from "../BACKEND/netlify/functions/health.mjs";
import image from "../BACKEND/netlify/functions/image.mjs";
import ingest from "../BACKEND/netlify/functions/ingest.mjs";
import retrieve from "../BACKEND/netlify/functions/retrieve.mjs";
import rooms from "../BACKEND/netlify/functions/rooms.mjs";
import share from "../BACKEND/netlify/functions/share.mjs";
import sus from "../BACKEND/netlify/functions/sus.mjs";
import tools from "../BACKEND/netlify/functions/tools.mjs";
import usage from "../BACKEND/netlify/functions/usage.mjs";

const ROUTES = {
  "/api/auth": auth,
  "/api/chat": chat,
  "/api/concept-map": conceptMap,
  "/api/decisions": decisions,
  "/api/describe-image": describeImage,
  "/api/documents": documents,
  "/api/feedback": feedback,
  "/api/health": health,
  "/api/image": image,
  "/api/ingest": ingest,
  "/api/retrieve": retrieve,
  "/api/rooms": rooms,
  "/api/share": share,
  "/api/sus": sus,
  "/api/tools": tools,
  "/api/usage": usage,
};

// Vercel no debe interpretar el cuerpo: se lee tal cual llega
export const config = { api: { bodyParser: false } };

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

/** Ruta original de la petición (Vercel conserva /api/... aunque se reescriba hacia esta función). */
export function routeOf(rawUrl) {
  const url = new URL(rawUrl || "/", "http://localhost");
  const forwarded = url.searchParams.get("__path");
  const pathname = forwarded ? `/api/${forwarded}` : url.pathname;
  return { pathname: pathname.replace(/\/+$/, "") || "/", url };
}

export default async function handler(req, res) {
  const { pathname, url } = routeOf(req.url);
  const fn = ROUTES[pathname];
  if (!fn) {
    res.statusCode = 404;
    res.setHeader("content-type", "application/json; charset=utf-8");
    return res.end(JSON.stringify({ error: "Ruta no encontrada" }));
  }
  try {
    let body;
    if (!["GET", "HEAD"].includes(req.method)) {
      body = await readBody(req);
      // Por si la plataforma ya interpretó el cuerpo
      if (!body.length && req.body != null) body = Buffer.from(typeof req.body === "string" || Buffer.isBuffer(req.body) ? req.body : JSON.stringify(req.body));
    }
    url.searchParams.delete("__path");
    const host = req.headers["x-forwarded-host"] || req.headers.host || "localhost";
    const proto = req.headers["x-forwarded-proto"] || "https";
    const request = new Request(`${proto}://${host}${pathname}${url.search}`, {
      method: req.method,
      headers: Object.fromEntries(Object.entries(req.headers).filter(([, v]) => v != null).map(([k, v]) => [k, Array.isArray(v) ? v.join(", ") : String(v)])),
      body: body && body.length ? body : undefined,
    });
    const response = await fn(request, {});
    res.statusCode = response.status;
    response.headers.forEach((value, key) => res.setHeader(key, value));
    if (!response.body) return res.end();
    // Respuesta en streaming (el chat envía eventos SSE): se reenvía trozo a trozo
    const reader = response.body.getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      res.write(Buffer.from(value));
    }
    res.end();
  } catch (e) {
    console.error(`[ARIA] ${pathname}:`, e);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("content-type", "application/json; charset=utf-8");
    }
    res.end(JSON.stringify({ error: "No se pudo completar la solicitud. Inténtalo de nuevo en unos segundos." }));
  }
}
