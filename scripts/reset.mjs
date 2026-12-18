// Empezar de cero: borra usuarios registrados, conversaciones, valoraciones,
// análisis compartidos, decisiones y registros de acceso.
// La Biblioteca (documentos y fragmentos) se CONSERVA para no volver a indexar todo;
// con --todo también se vacía (npm start la vuelve a cargar).
//   npm run reset            → pide escribir BORRAR para confirmar
//   npm run reset -- --todo  → además vacía la Biblioteca
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { findEnvFile, readEnv } from "./readenv.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envFile = findEnvFile(path.join(root, "BACKEND"));
if (!envFile) {
  console.error("✗ No encuentro BACKEND/.env");
  process.exit(1);
}
const env = readEnv(envFile);
const base = String(env.SUPABASE_URL || "").replace(/\/$/, "");
const key = env.SUPABASE_SERVICE_KEY;
if (!base || !key) {
  console.error("✗ Faltan SUPABASE_URL o SUPABASE_SERVICE_KEY en BACKEND/.env");
  process.exit(1);
}
const headers = { apikey: key, ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}), Prefer: "return=minimal" };
const all = process.argv.includes("--todo");

// Orden: primero lo que depende de otras tablas
const TABLES = ["share_comments", "shares", "decisions", "access_log", "feedback", "messages", "conversations", "eval_runs", "users", ...(all ? ["chunks", "documents"] : [])];

console.log("\n  ARIA · empezar de cero\n");
console.log("  Se borrará:  usuarios registrados, conversaciones, valoraciones, compartidos, decisiones y registros de acceso.");
console.log(all ? "  También:     TODA la Biblioteca (documentos y fragmentos)." : "  Se conserva: la Biblioteca (documentos ya indexados).");
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const answer = (await rl.question('\n  Escribe BORRAR para confirmar: ')).trim();
rl.close();
if (answer !== "BORRAR") {
  console.log("  Cancelado. No se borró nada.\n");
  process.exit(0);
}

let failed = 0;
for (const t of TABLES) {
  try {
    // PostgREST exige un filtro para DELETE: «id no nulo» abarca todas las filas
    const r = await fetch(`${base}/rest/v1/${t}?id=not.is.null`, { method: "DELETE", headers });
    if (r.ok) console.log(`  ✓ ${t}`);
    else {
      const body = await r.text();
      if (/does not exist|PGRST205|42P01/.test(body)) console.log(`  · ${t} (no existe, se omite)`);
      else {
        failed++;
        console.log(`  ✗ ${t}: HTTP ${r.status} ${body.slice(0, 160)}`);
      }
    }
  } catch (e) {
    failed++;
    console.log(`  ✗ ${t}: ${e.message}`);
  }
}
console.log(failed ? `\n  Terminado con ${failed} error(es).` : "\n  ✓ Listo: ARIA quedó como nueva.");
console.log("  En el navegador: cierra sesión o usa una ventana de incógnito; al registrarte verás la guía de primera vez.");
if (all) console.log("  Ejecuta  npm start  para volver a cargar la Biblioteca.");
console.log("");
