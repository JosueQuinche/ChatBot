// Semilla del corpus: espera a que el backend responda y carga los PDF de
// FRONTEND/scripts/corpus.json usando el ADMIN_TOKEN de BACKEND/.env.
// Argumentos extra se pasan al cargador (p. ej. --solo RSF, --api URL).
import fs from "node:fs";
import path from "node:path";
import { spawn, execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findEnvFile, readEnv } from "./readenv.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const extra = process.argv.slice(2);
const apiIdx = extra.indexOf("--api");
const API = (apiIdx >= 0 ? extra[apiIdx + 1] : process.env.ARIA_API || "http://localhost:8888").replace(/\/$/, "");

const tokIdx = extra.indexOf("--token");
function tokenFromEnv() {
  if (tokIdx >= 0) return extra[tokIdx + 1];
  if (process.env.ADMIN_TOKEN) return process.env.ADMIN_TOKEN;
  const file = findEnvFile(path.join(root, "BACKEND"));
  if (!file) {
    console.error(`✗ No existe ${path.join(root, "BACKEND", ".env")}`);
    return null;
  }
  const vars = readEnv(file);
  if (!vars.ADMIN_TOKEN) console.error(`✗ ${file} se leyó, pero no tiene ADMIN_TOKEN. Variables encontradas: ${Object.keys(vars).join(", ") || "(ninguna)"}`);
  return vars.ADMIN_TOKEN || null;
}

const token = tokenFromEnv();
if (!token) {
  console.error("  Solución rápida:  npm run seed -- --token TU_ADMIN_TOKEN");
  process.exit(1);
}

process.stdout.write(`Esperando al backend en ${API} `);
let up = false;
for (let i = 0; i < 60 && !up; i++) {
  up = await fetch(`${API}/api/health`).then((r) => r.ok).catch(() => false);
  if (!up) {
    process.stdout.write(".");
    await new Promise((r) => setTimeout(r, 1000));
  }
}
if (!up) {
  console.error(`\n✗ El backend no responde. Arráncalo antes con:  npm run dev`);
  process.exit(1);
}
console.log(" ✓");

// Dependencias del cargador (pdf.js) en FRONTEND
if (!fs.existsSync(path.join(root, "FRONTEND", "node_modules", "pdfjs-dist"))) {
  console.log("Instalando dependencias de FRONTEND (solo la primera vez)…");
  execSync("npm install", { cwd: path.join(root, "FRONTEND"), stdio: "inherit", shell: true });
}

const loader = path.join(root, "FRONTEND", "scripts", "cargar-corpus.mjs");
const rest = extra.filter((_, i) => i !== tokIdx && i !== tokIdx + 1 || tokIdx < 0);
const args = [loader, "--token", token, ...(apiIdx >= 0 ? [] : ["--api", API]), ...rest];
const child = spawn(process.execPath, args, { stdio: "inherit", cwd: path.join(root, "FRONTEND") });
child.on("exit", (code) => process.exit(code ?? 0));
