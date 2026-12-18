// =====================================================================
//  ARIA · servidor de desarrollo local del BACKEND (sin Netlify CLI)
//  Carga BACKEND/.env y ejecuta las MISMAS funciones de netlify/functions
//  en http://localhost:8888. En producción se sigue usando Netlify.
//    node dev-server.mjs        (o: npm run dev)
// =====================================================================
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { findEnvFile, readEnv } from "./readenv.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8888;

// ----------------------------- .env ----------------------------------
const envFile = findEnvFile(here);
if (envFile) {
  const vars = readEnv(envFile);
  for (const [k, v] of Object.entries(vars)) if (!(k in process.env)) process.env[k] = v;
  const shown = Object.entries(vars).map(([k, v]) => (v ? k : `${k}(vacía)`));
  console.log(`✓ ${path.basename(envFile)} cargado: ${shown.join(", ")}`);
  if (path.basename(envFile) !== ".env") console.log(`⚠ Renombra BACKEND/${path.basename(envFile)} a .env`);
} else {
  console.log("⚠ No existe BACKEND/.env: copia .env.example a .env y pon tus claves");
}

// --------------------------- Funciones -------------------------------
const routes = {};
const dir = path.join(here, "netlify", "functions");
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".mjs"))) {
  const mod = await import(pathToFileURL(path.join(dir, f)).href);
  routes[mod.config.path] = mod.default;
}
console.log(`✓ Funciones: ${Object.keys(routes).join("  ")}`);

const readBody = (req) =>
  new Promise((resolve) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
  });

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    try {
      const fn = routes[url.pathname];
      if (!fn) {
        const file = path.join(here, "public", "index.html");
        res.writeHead(url.pathname === "/" ? 200 : 404, { "content-type": "text/html; charset=utf-8" });
        return res.end(url.pathname === "/" ? fs.readFileSync(file) : "No encontrado");
      }
      const body = ["GET", "HEAD"].includes(req.method) ? undefined : await readBody(req);
      const request = new Request(url, { method: req.method, headers: req.headers, body });
      const response = await fn(request, {});
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (!response.body) return res.end();
      const reader = response.body.getReader();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        res.write(value);
      }
      res.end();
      if (url.pathname !== "/api/health") console.log(`${req.method} ${url.pathname} → ${response.status}`);
    } catch (e) {
      console.error(`✗ ${url.pathname}:`, e.message);
      if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: e.message }));
    }
  })
  .on("error", (e) => {
    if (e.code === "EADDRINUSE") console.error(`✗ El puerto ${PORT} está ocupado: cierra la otra terminal que corre el backend.`);
    else console.error(e);
    process.exit(1);
  })
  .listen(PORT, () => console.log(`\n  ARIA backend listo → http://localhost:${PORT}/api/health\n`));
