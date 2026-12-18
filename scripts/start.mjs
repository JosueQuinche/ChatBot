// =====================================================================
//  ARIA · arranque con un solo comando:   npm start
//
//  1. Instala dependencias que falten (raíz y FRONTEND)
//  2. Comprueba BACKEND/.env (existe, sin valores de ejemplo)
//  3. Revisa Supabase y las claves de IA (diagnóstico claro)
//  4. Crea las tablas si faltan y hay DATABASE_URL (opcional)
//  5. Libera los puertos 8888 y 5173 si quedaron ocupados
//  6. Arranca BACKEND y FRONTEND, espera a que respondan
//  7. Primera vez: carga la semilla del corpus (PDF)
//  8. Abre el navegador.  Ctrl + C detiene todo.
//
//  Opciones:  --no-seed   --no-open   --check (solo diagnóstico)
// =====================================================================
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { spawn, execSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { findEnvFile, readEnv } from "./readenv.mjs";
import { downloadMedia } from "./download-media.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BACK = path.join(root, "BACKEND");
const FRONT = path.join(root, "FRONTEND");
const args = new Set(process.argv.slice(2));
const API_PORT = 8888;
const WEB_PORT = 5173;
const isWin = process.platform === "win32";

const c = (code) => (s) => (process.stdout.isTTY ? `\x1b[${code}m${s}\x1b[0m` : s);
const blue = c("34"), magenta = c("35"), green = c("32"), yellow = c("33"), red = c("31"), bold = c("1"), dim = c("2");
const ok = (m) => console.log(`${green("✓")} ${m}`);
const warn = (m) => console.log(`${yellow("⚠")} ${m}`);
const fail = (m, hint) => {
  console.log(`\n${red("✗")} ${bold(m)}`);
  if (hint) console.log(`  ${hint.split("\n").join("\n  ")}`);
  console.log("");
  process.exit(1);
};
const step = (m) => console.log(`\n${bold(m)}`);

console.log(bold("\n  ARIA · arranque del entorno local\n"));

// ------------------------------------------------------------------ 1
step("1 · Requisitos y dependencias");
const major = Number(process.versions.node.split(".")[0]);
if (major < 18) fail(`Node.js ${process.versions.node} es muy antiguo`, "Instala Node.js 20 LTS o superior desde nodejs.org");
ok(`Node.js ${process.versions.node}`);

function ensureDeps(dir, probe, label) {
  if (fs.existsSync(path.join(dir, "node_modules", probe))) return ok(`Dependencias de ${label}`);
  console.log(dim(`  Instalando dependencias de ${label} (solo la primera vez)…`));
  try {
    execSync("npm install --no-audit --no-fund", { cwd: dir, stdio: "inherit", shell: true });
  } catch {
    fail(`No se pudieron instalar las dependencias de ${label}`, `Ejecuta a mano:  cd ${path.relative(process.cwd(), dir) || "."}  y  npm install`);
  }
  ok(`Dependencias de ${label} instaladas`);
}
ensureDeps(FRONT, "vite", "FRONTEND");
ensureDeps(root, "pg", "la raíz");

// ------------------------------------------------------------------ 2
step("2 · Archivo BACKEND/.env");
let envFile = findEnvFile(BACK);
if (!envFile) {
  const example = path.join(BACK, ".env.example");
  const exampleVars = fs.existsSync(example) ? readEnv(example) : {};
  const looksReal = exampleVars.SUPABASE_URL && !/TU-PROYECTO/.test(exampleVars.SUPABASE_URL) && /^sb_secret_|^eyJ/.test(exampleVars.SUPABASE_SERVICE_KEY || "") && !/x{6,}/.test(exampleVars.SUPABASE_SERVICE_KEY || "");
  if (looksReal) {
    fs.copyFileSync(example, path.join(BACK, ".env"));
    envFile = path.join(BACK, ".env");
    warn("Tus claves estaban en .env.example: las copié a BACKEND/.env.");
    warn("Vacía BACKEND/.env.example para no subir tus claves a GitHub.");
  } else {
    fs.writeFileSync(
      path.join(BACK, ".env"),
      ["SUPABASE_URL=", "SUPABASE_SERVICE_KEY=", "GEMINI_API_KEY=", "GROQ_API_KEY=", "ADMIN_TOKEN=", "JINA_API_KEY=", "ALLOWED_ORIGIN=", "GOOGLE_CLIENT_ID=", "DATABASE_URL=", ""].join("\n"),
    );
    fail("Creé BACKEND/.env vacío: pega tus claves y vuelve a ejecutar  npm start", "Ábrelo con:  notepad BACKEND\\.env   (ver BACKEND/.env.example para saber dónde sacar cada una)");
  }
}
if (path.basename(envFile) !== ".env") warn(`Tu archivo se llama ${path.basename(envFile)}: renómbralo a .env`);
const env = readEnv(envFile);
const REQUIRED = ["SUPABASE_URL", "SUPABASE_SERVICE_KEY", "GEMINI_API_KEY", "GROQ_API_KEY", "ADMIN_TOKEN"];
const placeholder = (v) => !v || /TU-PROYECTO|x{6,}|elige-una-clave/i.test(v);
const bad = REQUIRED.filter((k) => placeholder(env[k]));
if (bad.length) fail(`Faltan valores en BACKEND/.env: ${bad.join(", ")}`, "Ábrelo con  notepad BACKEND\\.env  y complétalos.");
if (env.ALLOWED_ORIGIN && !env.ALLOWED_ORIGIN.includes("localhost")) warn("ALLOWED_ORIGIN apunta a otro dominio: en local déjalo vacío o el navegador bloqueará las peticiones.");
ok(`BACKEND/.env con ${REQUIRED.length} variables obligatorias${env.GOOGLE_CLIENT_ID ? " + Google" : ""}${env.JINA_API_KEY ? " + Jina" : ""}`);

// ------------------------------------------------------------------ 3
step("3 · Servicios externos");
const sbBase = env.SUPABASE_URL.replace(/\/$/, "");
const sbHeaders = { apikey: env.SUPABASE_SERVICE_KEY, ...(env.SUPABASE_SERVICE_KEY.startsWith("eyJ") ? { Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}` } : {}) };
const TABLES = ["documents", "chunks", "users", "messages", "eval_runs", "access_log", "shares", "share_comments", "decisions"];

async function checkTable(t) {
  try {
    // documents: comprueba también las columnas nuevas (biblioteca que crece con las consultas)
    const cols = t === "documents" ? "id,origin,authors,abstract" : "*";
    const r = await fetch(`${sbBase}/rest/v1/${t}?select=${cols}&limit=1`, { headers: sbHeaders });
    const body = await r.text();
    if (r.ok) return "ok";
    if (r.status === 401 || r.status === 403 || /permission denied/i.test(body)) return /permission denied/i.test(body) ? "perm" : "key";
    if (/does not exist|Could not find the table|PGRST205|42P01|42703|PGRST204/i.test(body)) return "missing";
    return `HTTP ${r.status}`;
  } catch (e) {
    return "net";
  }
}
async function checkSupabase() {
  const res = Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await checkTable(t)])));
  return res;
}
let db = await checkSupabase();
const vals = Object.values(db);
if (vals.includes("net")) fail("No se puede conectar con Supabase", `Revisa SUPABASE_URL (${env.SUPABASE_URL}) y tu conexión a internet.`);
if (vals.includes("key")) fail("Supabase rechaza la clave", "SUPABASE_SERVICE_KEY debe ser la clave *secret* (sb_secret_…) o service_role, no la publishable.");

const needsSchema = vals.some((v) => v === "missing" || v === "perm");
if (needsSchema) {
  const missing = Object.entries(db).filter(([, v]) => v !== "ok").map(([t, v]) => `${t} (${v === "perm" ? "sin permisos" : "no existe"})`);
  if (env.DATABASE_URL) {
    console.log(dim(`  Faltan tablas o permisos: ${missing.join(", ")} → aplicando BACKEND/supabase/schema.sql…`));
    try {
      execSync(`"${process.execPath}" scripts/db-setup.mjs`, { cwd: root, stdio: "inherit", shell: true });
    } catch {
      fail("No se pudo aplicar el esquema automáticamente", "Ejecuta BACKEND/supabase/schema.sql en Supabase → SQL Editor → Run.");
    }
    await new Promise((r) => setTimeout(r, 1500)); // la API de Supabase refresca su caché de esquema
    db = await checkSupabase();
    if (Object.values(db).some((v) => v !== "ok")) warn("La base aún no responde completa; si falla, recarga la caché: Supabase → Settings → API → Reload schema.");
    else ok("Tablas creadas en Supabase");
  } else {
    fail(`Faltan tablas o permisos en Supabase: ${missing.join(", ")}`,
      "Opción A (1 min): Supabase → SQL Editor → New query → pega TODO BACKEND/supabase/schema.sql → Run.\n" +
      "Opción B (automática): añade DATABASE_URL a BACKEND/.env (Supabase → Connect → Session pooler → URI con tu contraseña)\n" +
      "y vuelve a ejecutar  npm start .");
  }
} else ok("Supabase: conexión, tablas y permisos correctos");

async function probe(name, url, headers) {
  try {
    const r = await fetch(url, { headers });
    if (r.ok) return ok(`${name}: clave válida`);
    if (r.status === 401 || r.status === 403 || r.status === 400) return warn(`${name}: la clave parece inválida (HTTP ${r.status}). El chat fallará hasta corregirla.`);
    return warn(`${name}: respuesta HTTP ${r.status}`);
  } catch {
    return warn(`${name}: no se pudo comprobar (sin conexión)`);
  }
}
const geminiBase = (env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com/v1beta").replace(/\/$/, "");
const groqBase = (env.GROQ_API_BASE || "https://api.groq.com/openai/v1").replace(/\/$/, "");
await Promise.all([
  probe("Google Gemini", `${geminiBase}/models?pageSize=1`, { "x-goog-api-key": env.GEMINI_API_KEY }),
  probe("Groq", `${groqBase}/models`, { Authorization: `Bearer ${env.GROQ_API_KEY}` }),
]);
if (!env.JINA_API_KEY) console.log(dim("  · Jina no configurado: se usa el orden de la búsqueda híbrida (opcional)"));
if (!env.GOOGLE_CLIENT_ID) console.log(dim("  · Google no configurado: el acceso será solo con correo (opcional)"));

const mediaReady = await downloadMedia({ quiet: true });
if (mediaReady) ok("Videos de la portada guardados en el proyecto (funcionan sin internet)");
else console.log(dim("  · Videos de la portada: se cargarán desde internet (descárgalos con  npm run media )"));

if (args.has("--check")) {
  console.log(green("\n  Diagnóstico completo. Todo listo para  npm start\n"));
  process.exit(0);
}

// ------------------------------------------------------------------ 4
step("4 · Puertos");
// Vite escucha en «localhost», que en Windows suele ser ::1 (IPv6): se prueban todas las
// direcciones; si no, un Vite anterior pasaba por «libre» y luego fallaba «Port 5173 is already in use».
const busyOn = (port, host) =>
  new Promise((resolve) => {
    const s = net.createServer().once("error", (e) => resolve(e.code !== "EADDRNOTAVAIL" && e.code !== "EAFNOSUPPORT")).once("listening", () => s.close(() => resolve(false)));
    host ? s.listen(port, host) : s.listen(port);
  });
const portBusy = async (port) => (await busyOn(port)) || (await busyOn(port, "127.0.0.1")) || (await busyOn(port, "::1"));
function freePort(port) {
  try {
    if (isWin)
      execSync(`powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }"`, { stdio: "ignore" });
    else execSync(`(command -v fuser >/dev/null && fuser -k ${port}/tcp) || (command -v lsof >/dev/null && lsof -ti tcp:${port} | xargs -r kill -9) || true`, { stdio: "ignore", shell: "/bin/sh" });
  } catch {
    /* sin permisos o sin herramientas */
  }
}
for (const port of [API_PORT, WEB_PORT]) {
  if (await portBusy(port)) {
    freePort(port);
    await new Promise((r) => setTimeout(r, 800));
    if (await portBusy(port)) fail(`El puerto ${port} sigue ocupado por otro programa`, "Cierra las otras terminales o reinicia el equipo y vuelve a intentar.");
    ok(`Puerto ${port} liberado (había un proceso anterior)`);
  } else ok(`Puerto ${port} libre`);
}

// ------------------------------------------------------------------ 5
step("5 · Arrancando");
const children = [];
function run(name, color, cmd, argv, cwd, extraEnv = {}) {
  const child = spawn(cmd, argv, { cwd, env: { ...process.env, ...extraEnv, FORCE_COLOR: "1" }, stdio: ["ignore", "pipe", "pipe"] });
  const prefix = color(`[${name}]`);
  const pipe = (stream) => {
    let buf = "";
    stream.on("data", (d) => {
      buf += d.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const l of lines) if (l.trim()) console.log(`${prefix} ${l}`);
    });
  };
  pipe(child.stdout);
  pipe(child.stderr);
  child.on("exit", (code) => {
    if (!shuttingDown && name !== "SEMILLA") console.log(`${prefix} ${red(`se detuvo (código ${code})`)}`);
  });
  children.push(child);
  return child;
}
let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(dim("\n  Deteniendo ARIA…"));
  for (const ch of children) {
    try {
      if (isWin) execSync(`taskkill /pid ${ch.pid} /T /F`, { stdio: "ignore" });
      else ch.kill("SIGTERM");
    } catch {
      /* ya terminado */
    }
  }
  setTimeout(() => process.exit(0), 300);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

const viteBin = path.join(FRONT, "node_modules", "vite", "bin", "vite.js");
run("BACKEND", blue, process.execPath, ["dev-server.mjs"], BACK, { PORT: String(API_PORT) });
run("FRONTEND", magenta, process.execPath, [viteBin, "--port", String(WEB_PORT), "--strictPort"], FRONT, {
  VITE_API_URL: `http://localhost:${API_PORT}`,
});

async function waitFor(url, ms = 45000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch {
      /* aún no */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}
const [apiUp, webUp] = await Promise.all([waitFor(`http://localhost:${API_PORT}/api/health`), waitFor(`http://localhost:${WEB_PORT}/`)]);
if (!apiUp) {
  console.log(red("\n✗ El backend no respondió. Revisa las líneas [BACKEND] de arriba."));
  shutdown();
}
if (!webUp) {
  console.log(red("\n✗ El frontend no respondió. Revisa las líneas [FRONTEND] de arriba."));
  shutdown();
}

console.log(
  `\n${green("  ARIA está lista")}\n` +
    `  ${bold("Aplicación:")} http://localhost:${WEB_PORT}\n` +
    `  ${bold("API:")}        http://localhost:${API_PORT}/api/health\n` +
    dim("  Ctrl + C para detener todo.\n"),
);

if (!args.has("--no-open")) {
  const url = `http://localhost:${WEB_PORT}`;
  try {
    if (isWin) execSync(`start "" "${url}"`, { stdio: "ignore", shell: true });
    else if (process.platform === "darwin") execSync(`open "${url}"`, { stdio: "ignore" });
    else execSync(`xdg-open "${url}" >/dev/null 2>&1 || true`, { stdio: "ignore", shell: "/bin/sh" });
  } catch {
    /* sin navegador */
  }
}

// ------------------------------------------------------------------ 6
if (!args.has("--no-seed")) {
  try {
    const r = await fetch(`http://localhost:${API_PORT}/api/documents`, { headers: { "x-admin-token": env.ADMIN_TOKEN } });
    const { documents = [] } = await r.json();
    const ready = documents.filter((d) => d.status === "ready" && d.chunk_count > 0);
    const have = new Set(ready.map((d) => d.title.toLowerCase()));
    const seedList = JSON.parse(fs.readFileSync(path.join(FRONT, "scripts", "corpus.json"), "utf8"));
    const { discoverCorpus } = await import(pathToFileURL(path.join(FRONT, "scripts", "corpus-discovery.mjs")).href);
    const allowedDocs = [...seedList, ...discoverCorpus(seedList)];
    const missing = allowedDocs.filter((d) => !have.has(d.title.toLowerCase()));
    const paused = documents.filter((d) => d.status === "pausado").length;
    const broken = documents.filter((d) => !["ready", "archivado", "pausado"].includes(d.status)).length;
    // Biblioteca cerrada (por defecto): documentos activos que no están en la lista se archivan
    const closed = String(env.BIBLIOTECA_CERRADA ?? "on").toLowerCase() !== "off";
    const allowedTitles = new Set(allowedDocs.map((d) => d.title.toLowerCase()));
    const extra = closed ? ready.filter((d) => !allowedTitles.has(d.title.toLowerCase())).length : 0;
    const loader = path.join(FRONT, "scripts", "cargar-corpus.mjs");
    const base = [loader, "--token", env.ADMIN_TOKEN, "--api", `http://localhost:${API_PORT}`];
    if (ready.length === 0) {
      console.log(yellow("  Corpus vacío: cargando la semilla completa en segundo plano (puede tardar varios minutos)…\n"));
      run("SEMILLA", green, process.execPath, base, FRONT);
    } else if (missing.length || broken || extra) {
      // Retoma la carga: limpia errores/duplicados, archiva lo que no es del corpus verificado y carga lo que falta
      console.log(yellow(`  Biblioteca: ${ready.length - extra} listos · ${missing.length} por cargar${paused ? ` · ${paused} a medias (se continúan donde quedaron)` : ""}${broken ? ` · ${broken} con error (se limpian)` : ""}${extra ? ` · ${extra} fuera del corpus verificado (se archivan)` : ""}. Completando en segundo plano…\n`));
      if (missing.length) console.log(dim(`  Faltan: ${missing.map((d) => d.title.replace(/^Argentina /, "")).join(" · ")}\n`));
      if (extra) console.log(dim("  Para borrarlos de Supabase y dejar solo la Biblioteca verificada:  npm run biblioteca -- --limpiar\n"));
      run("SEMILLA", green, process.execPath, base, FRONT);
    } else console.log(dim(`  Biblioteca completa: ${ready.length} documentos listos${closed ? " (cerrada: ARIA solo consulta estos documentos verificados)" : ""}\n`));
  } catch {
    warn("No se pudo revisar el corpus; puedes cargarlo luego con  npm run seed");
  }
}
