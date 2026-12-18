// /api/auth
//   POST { action: "register", name, email, password, invite? } → { token, user }
//   POST { action: "login", email, password }                    → { token, user }
//   POST { action: "google", credential }                        → { token, user }  (Google Identity Services)
//   GET  (con Authorization: Bearer <token>)                     → { user }
import { logAccess } from "../../lib/security.mjs";
import { handler, readJson, json, clampStr, HttpError } from "../../lib/http.mjs";
import { select, insert, update } from "../../lib/supabase.mjs";
import { hashPassword, verifyPassword, signToken, requireUser } from "../../lib/auth.mjs";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, avatar_url: u.avatar_url || null });
const roleFor = (email) =>
  (process.env.ADMIN_EMAILS || "").toLowerCase().split(",").map((x) => x.trim()).includes(email) ? "admin" : "user";

/** Verifica el ID token de Google con el servicio oficial tokeninfo. */
async function verifyGoogle(credential) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw new HttpError(400, "El acceso con Google no está configurado (GOOGLE_CLIENT_ID).");
  const base = process.env.GOOGLE_TOKENINFO_URL || "https://oauth2.googleapis.com/tokeninfo";
  const res = await fetch(`${base}?id_token=${encodeURIComponent(credential)}`);
  if (!res.ok) throw new HttpError(401, "No se pudo verificar la cuenta de Google.");
  const t = await res.json();
  const issOk = t.iss === "accounts.google.com" || t.iss === "https://accounts.google.com";
  if (t.aud !== clientId || !issOk) throw new HttpError(401, "El token de Google no es para esta aplicación.");
  if (String(t.email_verified) !== "true") throw new HttpError(401, "El correo de Google no está verificado.");
  if (Number(t.exp) < Date.now() / 1000) throw new HttpError(401, "El token de Google expiró.");
  return { sub: t.sub, email: String(t.email).toLowerCase(), name: t.name || t.email, picture: t.picture || null };
}

// Freno simple contra fuerza bruta (por instancia de la función)
const attempts = new Map();
function throttle(key) {
  const now = Date.now();
  const list = (attempts.get(key) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (list.length >= 8) throw new HttpError(429, "Demasiados intentos. Espera unos minutos.");
  list.push(now);
  attempts.set(key, list);
}

export default handler(async (req) => {
  if (req.method === "GET") {
    const s = requireUser(req);
    return json({ user: { id: s.sub, email: s.email, name: s.name, role: s.role, avatar_url: s.avatar_url || null } });
  }
  if (req.method !== "POST") throw new HttpError(405, "Método no permitido");

  const b = await readJson(req, 10_000);

  if (b.action === "google") {
    const g = await verifyGoogle(String(b.credential || ""));
    let [user] = await select("users", `select=id,email,name,role,avatar_url&email=eq.${encodeURIComponent(g.email)}`);
    if (!user) {
      [user] = await insert("users", [
        { email: g.email, name: clampStr(g.name, 80), password_hash: null, role: roleFor(g.email), provider: "google", google_sub: g.sub, avatar_url: g.picture },
      ]);
    } else {
      // ADMIN_EMAILS se aplica también a cuentas creadas antes de configurarlo
      const role = roleFor(g.email) === "admin" ? "admin" : user.role;
      [user] = await update("users", `id=eq.${user.id}`, { google_sub: g.sub, avatar_url: g.picture, role, last_login: new Date().toISOString() });
    }
    await logAccess(req, { user_id: user.id, email: user.email, action: "login", detail: "google" });
    return json({ token: signToken(user), user: publicUser(user) });
  }

  const email = clampStr(b.email, 160).trim().toLowerCase();
  const password = String(b.password || "");
  if (!EMAIL.test(email)) throw new HttpError(400, "Correo no válido.");

  if (b.action === "register") {
    const name = clampStr(b.name, 80).trim();
    if (name.length < 2) throw new HttpError(400, "Escribe tu nombre.");
    if (password.length < 8) throw new HttpError(400, "La contraseña debe tener al menos 8 caracteres.");
    if (process.env.INVITE_CODE && b.invite !== process.env.INVITE_CODE) throw new HttpError(403, "Código de invitación incorrecto.");
    throttle(`reg:${email}`);
    const exists = await select("users", `select=id&email=eq.${encodeURIComponent(email)}`);
    if (exists.length) throw new HttpError(409, "Ya existe una cuenta con ese correo.");
    const [user] = await insert("users", [
      { email, name, password_hash: hashPassword(password), role: roleFor(email), provider: "password", google_sub: null, avatar_url: null },
    ]);
    await logAccess(req, { user_id: user.id, email: user.email, action: "register", detail: "correo" });
    return json({ token: signToken(user), user: publicUser(user) }, 201);
  }

  if (b.action === "login") {
    throttle(`login:${email}`);
    const [user] = await select("users", `select=id,email,name,role,avatar_url,password_hash&email=eq.${encodeURIComponent(email)}`);
    if (user && !user.password_hash) throw new HttpError(401, "Esta cuenta usa Google: pulsa «Continuar con Google».");
    if (!user || !verifyPassword(password, user.password_hash)) {
      await logAccess(req, { user_id: user?.id || null, email, action: "login_fail", detail: user ? "contraseña incorrecta" : "correo no registrado" });
      throw new HttpError(401, "Correo o contraseña incorrectos.");
    }
    if (roleFor(email) === "admin" && user.role !== "admin") user.role = "admin";
    update("users", `id=eq.${user.id}`, { last_login: new Date().toISOString(), role: user.role }).catch(() => undefined);
    attempts.delete(`login:${email}`);
    await logAccess(req, { user_id: user.id, email: user.email, action: "login", detail: "correo" });
    return json({ token: signToken(user), user: publicUser(user) });
  }

  throw new HttpError(400, "Acción desconocida");
});

export const config = { path: "/api/auth" };
