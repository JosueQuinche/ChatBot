// Prepara el entorno local: archivos .env y comprobaciones básicas.
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backendEnv = path.join(root, "BACKEND", ".env");
const frontendEnv = path.join(root, "FRONTEND", ".env.local");

console.log("\nARIA · configuración local\n");

if (!fs.existsSync(frontendEnv)) {
  fs.writeFileSync(frontendEnv, "VITE_API_URL=http://localhost:8888\n");
  console.log("✓ Creado FRONTEND/.env.local (apunta al backend local)");
} else console.log("✓ FRONTEND/.env.local ya existe");

if (!fs.existsSync(backendEnv)) {
  const tpl = [
    "SUPABASE_URL=",
    "SUPABASE_SERVICE_KEY=",
    "GEMINI_API_KEY=",
    "GROQ_API_KEY=",
    "ADMIN_TOKEN=",
    "JINA_API_KEY=",
    "ALLOWED_ORIGIN=",
    "",
  ].join("\n");
  fs.writeFileSync(backendEnv, tpl);
  console.log("⚠ Creado BACKEND/.env VACÍO: ábrelo y pega tus claves (ver .env.example)");
} else {
  const env = fs.readFileSync(backendEnv, "utf8");
  const missing = ["SUPABASE_URL", "SUPABASE_SERVICE_KEY", "GEMINI_API_KEY", "GROQ_API_KEY", "ADMIN_TOKEN"].filter(
    (k) => !new RegExp(`^${k}=\\S+`, "m").test(env),
  );
  console.log(missing.length ? `⚠ BACKEND/.env: faltan ${missing.join(", ")}` : "✓ BACKEND/.env tiene las variables obligatorias");
  if (/#/.test(env.split("\n").filter((l) => /^[A-Z_]+=/.test(l)).join("\n")))
    console.log("⚠ BACKEND/.env tiene comentarios al final de alguna línea: bórralos");
}

try {
  execSync("netlify --version", { stdio: "ignore" });
  console.log("✓ Netlify CLI instalado");
} catch {
  console.log("⚠ Falta Netlify CLI. Instálalo una vez con:  npm install -g netlify-cli");
}

console.log("\nSiguiente:  npm run dev   (y en otra terminal, la primera vez:  npm run seed)\n");
