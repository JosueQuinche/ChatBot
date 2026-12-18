// Cliente mínimo de Supabase basado en fetch (REST + RPC + Storage), sin dependencias.
import { HttpError } from "./http.mjs";

const base = () => (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const key = () => process.env.SUPABASE_SERVICE_KEY || "";

export const supabaseReady = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY);

function authHeaders() {
  const k = key();
  const h = { apikey: k };
  // Las claves heredadas (service_role) son JWT y también van en Authorization.
  // Las claves nuevas (sb_secret_...) solo van en "apikey".
  if (k.startsWith("eyJ")) h.Authorization = `Bearer ${k}`;
  return h;
}

export async function sb(path, { method = "GET", body, headers = {} } = {}) {
  const res = await fetch(`${base()}${path}`, {
    method,
    headers: { ...authHeaders(), "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const msg = (data && (data.message || data.error || data.msg)) || text || res.statusText;
    throw new HttpError(res.status >= 500 ? 502 : res.status, `Supabase: ${msg}`);
  }
  return data;
}

export const select = (table, query) => sb(`/rest/v1/${table}?${query}`);

export const insert = (table, rows, { returning = true, upsert = false } = {}) =>
  sb(`/rest/v1/${table}`, {
    method: "POST",
    body: rows,
    headers: {
      Prefer: [returning ? "return=representation" : "return=minimal", upsert ? "resolution=merge-duplicates" : null]
        .filter(Boolean)
        .join(","),
    },
  });

export const update = (table, filter, values) =>
  sb(`/rest/v1/${table}?${filter}`, { method: "PATCH", body: values, headers: { Prefer: "return=representation" } });

export const remove = (table, filter) => sb(`/rest/v1/${table}?${filter}`, { method: "DELETE" });

export const rpc = (fn, args) => sb(`/rest/v1/rpc/${fn}`, { method: "POST", body: args });

// ----------------------------- Storage -------------------------------
export const BUCKET = "corpus";

export function publicFileUrl(path) {
  if (!path) return null;
  return `${base()}/storage/v1/object/public/${BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** URL firmada para que el navegador suba el PDF directamente a Storage. */
export async function signedUploadUrl(path) {
  const data = await sb(`/storage/v1/object/upload/sign/${BUCKET}/${path}`, { method: "POST", body: {} });
  // data.url = "/object/upload/sign/corpus/<path>?token=..."
  return `${base()}/storage/v1${data.url}`;
}

export async function deleteFile(path) {
  if (!path) return;
  await sb(`/storage/v1/object/${BUCKET}`, { method: "DELETE", body: { prefixes: [path] } });
}
