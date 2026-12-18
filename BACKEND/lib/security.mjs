// Seguridad: ocultación automática de datos sensibles, límite de uso por usuario
// y registro de accesos (auditoría para el administrador).
import { HttpError } from "./http.mjs";
import { insert, select, supabaseReady } from "./supabase.mjs";

// ------------------------- Datos sensibles ---------------------------
const luhn = (digits) => {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
};

// Cédula de Ecuador (módulo 10) y CPF de Brasil (dígitos verificadores): solo se ocultan si son válidos,
// para no confundirlos con cifras, años o números de ley.
const cedulaEc = (d) => {
  if (!/^\d{10}$/.test(d)) return false;
  const prov = Number(d.slice(0, 2));
  if (!((prov >= 1 && prov <= 24) || prov === 30) || Number(d[2]) > 5) return false;
  const sum = [...d.slice(0, 9)].reduce((s, c, i) => {
    let v = Number(c) * (i % 2 ? 1 : 2);
    return s + (v > 9 ? v - 9 : v);
  }, 0);
  return (10 - (sum % 10)) % 10 === Number(d[9]);
};
const cpf = (d) => {
  if (!/^\d{11}$/.test(d) || /^(\d)\1+$/.test(d)) return false;
  const dv = (n) => {
    const s = [...d.slice(0, n)].reduce((a, c, i) => a + Number(c) * (n + 1 - i), 0);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
};

const RULES = [
  { kind: "email", re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, mask: "[CORREO]" },
  { kind: "card", re: /\b(?:\d[ -]?){13,19}\b/g, mask: "[TARJETA]", test: (m) => luhn(m.replace(/\D/g, "")) },
  { kind: "id", re: /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, mask: "[DOCUMENTO]", test: (m) => cpf(m.replace(/\D/g, "")) },
  { kind: "id", re: /\b\d{9}-?\d\b/g, mask: "[DOCUMENTO]", test: (m) => cedulaEc(m.replace(/\D/g, "")) },
  {
    // Número precedido de su tipo: «DNI 30.123.456», «cédula: 1104…», «pasaporte AB123456», «RG 12.345.678-9»
    kind: "id",
    re: /\b(DNI|D\.N\.I\.|documento(?: de identidad)?|c[ée]dula|C\.?I\.|pasaporte|passaporte|passport|CPF|RG|RUT|RUC|ID)(\s*(?:n[°ºo.]?\s*)?:?\s*)([A-Z]{0,3}[\d.\-]{6,14}\d)/gi,
    mask: (m, kind, sep) => `${kind}${sep}[DOCUMENTO]`,
  },
  { kind: "phone", re: /(?:\+\d{1,3}[\s.-]?)?(?:\(?\d{1,4}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4}\b/g, mask: "[TELÉFONO]", test: (m) => m.trim().startsWith("+") || m.replace(/\D/g, "").length >= 9 },
  { kind: "iban", re: /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}\b/g, mask: "[CUENTA]" },
];

/** Sustituye correos, teléfonos, documentos de identidad, tarjetas y cuentas por marcadores. */
export function redactSensitive(text) {
  let out = String(text ?? "");
  const found = {};
  for (const r of RULES) {
    out = out.replace(r.re, (...args) => {
      const m = args[0];
      if (r.test && !r.test(m)) return m;
      found[r.kind] = (found[r.kind] || 0) + 1;
      return typeof r.mask === "function" ? r.mask(...args) : r.mask;
    });
  }
  const total = Object.values(found).reduce((a, b) => a + b, 0);
  return { text: out, found, total };
}

// ---------------------------- Auditoría ------------------------------
export const clientIp = (req) =>
  (req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || null;

export async function logAccess(req, { user_id = null, email = null, action, detail = null }) {
  if (!supabaseReady()) return;
  try {
    await insert(
      "access_log",
      [{ user_id, email, action, detail: detail ? String(detail).slice(0, 300) : null, ip: clientIp(req), user_agent: (req.headers.get("user-agent") || "").slice(0, 200) }],
      { returning: false },
    );
  } catch (e) {
    console.warn("[ARIA] registro de accesos:", e.message);
  }
}

// ------------------------- Límite de uso -----------------------------
const LIMITS = {
  chat: () => Number(process.env.RATE_LIMIT_CHAT || 60),
  tool: () => Number(process.env.RATE_LIMIT_TOOLS || 40),
  // salas: crear salas y mensajes del equipo (la sincronización no cuenta)
  room: () => Number(process.env.RATE_LIMIT_ROOM || 600),
  // traducciones al cambiar de idioma (títulos, historial, respuestas); se guardan en el navegador
  translate: () => Number(process.env.RATE_LIMIT_TRANSLATE || 800),
};

/** Lanza 429 si el usuario superó las acciones permitidas en la última hora. */
export async function enforceRate(req, session, action) {
  const limit = LIMITS[action]?.();
  if (!limit || !supabaseReady() || !session?.sub) return;
  const since = new Date(Date.now() - 3600_000).toISOString();
  let used = 0;
  try {
    const rows = await select("access_log", `select=id&user_id=eq.${encodeURIComponent(session.sub)}&action=eq.${action}&created_at=gte.${encodeURIComponent(since)}&limit=${limit + 1}`);
    used = rows.length;
  } catch {
    return; // si la tabla aún no existe, no bloquea
  }
  if (used >= limit) {
    await logAccess(req, { user_id: session.sub, email: session.email, action: "blocked", detail: `${action}: ${used}/${limit} por hora` });
    throw new HttpError(429, "Alcanzaste el límite de consultas por hora. Inténtalo más tarde.");
  }
}

/** Lista los datos sensibles encontrados (para señalarlos en un borrador sin enviarlos al modelo). */
export function findSensitive(text) {
  const out = [];
  const src = String(text ?? "");
  for (const r of RULES) {
    for (const m of src.matchAll(r.re)) {
      if (r.test && !r.test(m[0])) continue;
      const value = r.kind === "id" && m[3] ? m[3] : m[0];
      if (!out.some((o) => o.value === value)) out.push({ kind: r.kind, value: value.trim() });
    }
  }
  return out;
}
