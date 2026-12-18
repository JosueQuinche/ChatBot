// Autenticación propia: contraseñas con scrypt (sal aleatoria) y sesiones con
// token firmado HMAC-SHA256 (formato tipo JWT). Sin dependencias externas.
import crypto from "node:crypto";
import { HttpError } from "./http.mjs";

const TOKEN_DAYS = 7;

function secret() {
  // AUTH_SECRET es opcional: si falta se deriva de la clave de Supabase,
  // que ya es secreta y solo vive en el servidor.
  const base = process.env.AUTH_SECRET || `aria:${process.env.SUPABASE_SERVICE_KEY || ""}`;
  if (base === "aria:") throw new HttpError(500, "Falta AUTH_SECRET o SUPABASE_SERVICE_KEY para firmar sesiones.");
  return crypto.createHash("sha256").update(base).digest();
}

const b64 = (buf) => Buffer.from(buf).toString("base64url");

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${b64(salt)}$${b64(hash)}`;
}

export function verifyPassword(password, stored) {
  const [alg, salt, hash] = String(stored || "").split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  const actual = crypto.scryptSync(password, Buffer.from(salt, "base64url"), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

export function signToken(user) {
  const header = b64(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      avatar_url: user.avatar_url || null,
      exp: Math.floor(Date.now() / 1000) + TOKEN_DAYS * 86400,
    }),
  );
  const sig = b64(crypto.createHmac("sha256", secret()).update(`${header}.${payload}`).digest());
  return `${header}.${payload}.${sig}`;
}

export function verifyToken(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  const expected = b64(crypto.createHmac("sha256", secret()).update(`${header}.${payload}`).digest());
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (!data.exp || data.exp < Date.now() / 1000) return null;
    return data;
  } catch {
    return null;
  }
}

/** Devuelve el usuario de la sesión o lanza 401. */
export function requireUser(req) {
  const auth = req.headers.get("authorization") || "";
  const user = verifyToken(auth.replace(/^Bearer\s+/i, ""));
  if (!user) throw new HttpError(401, "Inicia sesión para continuar.");
  return user;
}

/** Usuario con sesión o, para scripts, la clave de administración. */
export function requireUserOrAdmin(req) {
  const token = req.headers.get("x-admin-token");
  if (token && process.env.ADMIN_TOKEN && token === process.env.ADMIN_TOKEN) return { sub: "admin", role: "admin", name: "admin" };
  return requireUser(req);
}

/** Administración: clave ADMIN_TOKEN (scripts) o una sesión con rol admin (ADMIN_EMAILS). */
export function requireAdminAccess(req) {
  const token = req.headers.get("x-admin-token");
  if (token && process.env.ADMIN_TOKEN && token === process.env.ADMIN_TOKEN) return { sub: "admin", role: "admin", name: "admin" };
  const user = requireUser(req);
  if (user.role !== "admin") throw new HttpError(403, "Solo para administradores.");
  return user;
}
