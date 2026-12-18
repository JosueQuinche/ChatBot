// Caché compartida de traducciones (tabla «translations»): lo que se tradujo una vez sale al
// instante para todas las personas y en cualquier dispositivo, sin volver a gastar cuota de IA.
// La clave es un hash del texto original: el texto original no se guarda.
import crypto from "node:crypto";
import { insert, rpc, supabaseReady } from "./supabase.mjs";

export const trKey = (text, lang, fmt) => `${lang}:${fmt}:${crypto.createHash("sha256").update(String(text)).digest("base64url").slice(0, 32)}`;

let missingTable = false;

/** Traducciones ya guardadas para estas claves → Map(clave → texto). */
export async function trGet(keys) {
  const out = new Map();
  if (!keys.length || !supabaseReady() || missingTable) return out;
  try {
    const rows = await rpc("tr_get", { p_keys: keys });
    for (const r of rows || []) out.set(r.key, r.text);
  } catch (e) {
    if (/tr_get|translations|schema cache|does not exist/i.test(e.message)) missingTable = true; // falta ejecutar el SQL: se sigue sin caché
    else console.warn("[ARIA] caché de traducciones:", e.message);
  }
  return out;
}

/** Guarda traducciones nuevas (sin esperar a que terminen para responder más rápido no es seguro en Vercel: se esperan). */
export async function trPut(entries) {
  if (!entries.length || !supabaseReady() || missingTable) return;
  try {
    await insert("translations", entries.map(([key, text]) => ({ key, lang: key.slice(0, 2), text })), { returning: false, upsert: true });
  } catch (e) {
    console.warn("[ARIA] no se guardó la traducción:", e.message);
  }
}

/**
 * true si `out` es prácticamente el mismo texto que `src`: el modelo lo devolvió sin traducir.
 * Las citas textuales «…» se quedan en su idioma a propósito, así que no cuentan.
 * Entre español y portugués comparten ~30-50 % de las palabras; sin traducir, ~100 %.
 */
export function untranslated(src, out) {
  const words = (s) =>
    String(s || "")
      .replace(/«[^»]*»/g, " ")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .match(/[a-z]{4,}/g) || [];
  const a = words(src);
  if (a.length < 8) return false; // demasiado corto para saberlo
  const seen = new Set(words(out));
  return a.filter((w) => seen.has(w)).length / a.length > 0.85;
}
