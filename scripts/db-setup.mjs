// Aplica BACKEND/supabase/schema.sql en tu base de Supabase usando DATABASE_URL
// (Supabase → botón "Connect" → Session pooler → URI, con tu contraseña).
//   npm run db:setup
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { findEnvFile, readEnv } from "./readenv.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envFile = findEnvFile(path.join(root, "BACKEND"));
const env = envFile ? readEnv(envFile) : {};
const url = process.env.DATABASE_URL || env.DATABASE_URL;
if (!url) {
  console.error("✗ Falta DATABASE_URL en BACKEND/.env (Supabase → Connect → Session pooler → URI).");
  process.exit(1);
}

const sql = fs.readFileSync(path.join(root, "BACKEND", "supabase", "schema.sql"), "utf8");
const client = new pg.Client({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
try {
  await client.connect();
  await client.query(sql);
  await client.query("notify pgrst, 'reload schema'").catch(() => undefined); // refresca la API REST de Supabase
  console.log("✓ Esquema aplicado: tablas, índices, búsqueda híbrida, usuarios y permisos");
} catch (e) {
  console.error(`✗ No se pudo aplicar el esquema: ${e.message}`);
  if (/password authentication/i.test(e.message)) console.error("  Revisa la contraseña de la base dentro de DATABASE_URL.");
  if (/ENOTFOUND|getaddrinfo/i.test(e.message)) console.error("  Usa la URI del *Session pooler* (aws-…pooler.supabase.com), que funciona con IPv4.");
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
