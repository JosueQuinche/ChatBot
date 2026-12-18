// =====================================================================
//  ARIA · Estado de la Biblioteca verificada en Supabase
//
//    npm run biblioteca                 muestra cuáles de los documentos verificados
//                                       (corpus.json + carpeta corpus/) están listos,
//                                       incompletos o faltan, y qué otros hay en Supabase
//    npm run biblioteca -- --limpiar    BORRA de Supabase los documentos que no son de la
//                                       Biblioteca verificada (pide confirmación)
//    npm run biblioteca -- --desde-cero BORRA TODOS los documentos (también los verificados)
//                                       para cargarlos de nuevo con  npm start
//
//  No necesita que ARIA esté encendido: lee BACKEND/.env y habla con Supabase.
//  Los documentos que faltan se cargan después con  npm start.
// =====================================================================
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { findEnvFile, readEnv } from "./readenv.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FRONT = path.join(root, "FRONTEND");
const args = new Set(process.argv.slice(2));
const green = (s) => `\x1b[32m${s}\x1b[0m`;
const yellow = (s) => `\x1b[33m${s}\x1b[0m`;
const red = (s) => `\x1b[31m${s}\x1b[0m`;
const dim = (s) => `\x1b[2m${s}\x1b[0m`;
const bold = (s) => `\x1b[1m${s}\x1b[0m`;

const envFile = findEnvFile(path.join(root, "BACKEND"));
if (!envFile) {
  console.error(red("✗ No existe BACKEND/.env. Créalo primero (ver README)."));
  process.exit(1);
}
const env = readEnv(envFile);
const URL_ = (env.SUPABASE_URL || "").replace(/\/$/, "");
const KEY = env.SUPABASE_SERVICE_KEY;
if (!URL_ || !KEY) {
  console.error(red("✗ Faltan SUPABASE_URL o SUPABASE_SERVICE_KEY en BACKEND/.env"));
  process.exit(1);
}

async function sb(p, method = "GET", body) {
  const res = await fetch(URL_ + p, {
    method,
    headers: { apikey: KEY, authorization: `Bearer ${KEY}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Supabase HTTP ${res.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

const declared = JSON.parse(fs.readFileSync(path.join(FRONT, "scripts", "corpus.json"), "utf8"));
const { discoverCorpus } = await import(pathToFileURL(path.join(FRONT, "scripts", "corpus-discovery.mjs")).href);
const allowed = [...declared, ...discoverCorpus(declared)];
const key = (t) => String(t || "").trim().toLowerCase();
const allowedKeys = new Set(allowed.map((d) => key(d.title)));

// Sin process.exit(): en Windows con Node 24, salir mientras se cierran las conexiones de fetch
// provoca «Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)». Se fija el código y se termina normal.
async function main() {
  let docs;
  try {
    docs = await sb("/rest/v1/documents?select=id,title,status,chunk_count,storage_path,origin&order=title");
  } catch (e) {
    console.error(red(`✗ No se pudo leer Supabase: ${e.message}`));
    console.error("  Revisa SUPABASE_URL, SUPABASE_SERVICE_KEY y que el proyecto no esté en pausa.");
    return void (process.exitCode = 1);
  }

  console.log(bold(`\nBiblioteca verificada: ${allowed.length} documentos\n`));
  let ready = 0;
  for (const d of allowed) {
    const rows = docs.filter((r) => key(r.title) === key(d.title));
    const ok = rows.find((r) => r.status === "ready" && r.chunk_count > 0);
    const name = d.title.replace(/^Argentina /, "");
    if (ok) {
      ready++;
      console.log(`  ${green("✓")} ${name} ${dim(`· ${ok.chunk_count} fragmentos`)}`);
    } else if (rows.some((r) => r.status === "pausado")) {
      const p = rows.find((r) => r.status === "pausado");
      console.log(`  ${yellow("⏸")} ${name} ${yellow(`· a medias (${p.chunk_count || 0} fragmentos); npm start continúa donde quedó`)}`);
    } else if (rows.length) {
      console.log(`  ${yellow("…")} ${name} ${yellow(`· incompleto (${rows[0].status}); npm start lo vuelve a cargar`)}`);
    } else {
      console.log(`  ${red("✗")} ${name} ${red("· falta; npm start lo carga")}`);
    }
  }

  const fromScratch = args.has("--desde-cero");
  const others = docs.filter((r) => !allowedKeys.has(key(r.title)));
  if (fromScratch) {
    if (!docs.length) {
      console.log(dim("\n  Supabase ya está vacío. Ejecuta  npm start  para cargar los documentos verificados.\n"));
      return void (process.exitCode = 0);
    }
    others.splice(0, others.length, ...docs);
  }
  console.log(
    `\n  ${ready === allowed.length ? green(`Completa: ${ready}/${allowed.length} listos.`) : yellow(`${ready}/${allowed.length} listos.`)}` +
      (ready < allowed.length ? dim(" Ejecuta  npm start  para cargar los que faltan (si se agota la cuota diaria de Gemini, sigue al día siguiente).") : ""),
  );

  if (!others.length && !fromScratch) {
    console.log(dim("\n  No hay otros documentos en Supabase.\n"));
    return void (process.exitCode = 0);
  }
  if (fromScratch) console.log(bold(`\nDesde cero: se borrarán TODOS los documentos de Supabase (${docs.length}), también los verificados.`));
  else {
    console.log(bold(`\nOtros documentos en Supabase (ARIA no los consulta): ${others.length}`));
    for (const r of others) console.log(`  - ${r.title} ${dim(`[${r.status}]`)}`);
  }

  if (!args.has("--limpiar") && !fromScratch) {
    console.log(dim("\n  Para borrarlos definitivamente y dejar solo la Biblioteca verificada:"));
    console.log("  npm run biblioteca -- --limpiar\n");
    return void (process.exitCode = 0);
  }

  if (!args.has("--si")) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question(yellow(`\n¿Borrar definitivamente estos ${others.length} documentos y sus fragmentos? Escribe SI para confirmar: `));
    rl.close();
    if (answer.trim().toUpperCase() !== "SI") {
      console.log("No se borró nada.");
      return void (process.exitCode = 0);
    }
  }
  let removed = 0;
  for (const r of others) {
    try {
      // Primero los fragmentos, por lotes: borrar de una vez un documento con muchos fragmentos
      // puede tardar demasiado y cortar la conexión («fetch failed»). Luego el documento, con reintentos.
      for (let guard = 0; guard < 200; guard++) {
        const ids = await sb(`/rest/v1/chunks?select=id&document_id=eq.${r.id}&limit=200`);
        if (!ids.length) break;
        await sb(`/rest/v1/chunks?id=in.(${ids.map((c) => c.id).join(",")})`, "DELETE");
      }
      for (let attempt = 1; ; attempt++) {
        try {
          await sb(`/rest/v1/documents?id=eq.${r.id}`, "DELETE");
          break;
        } catch (e) {
          if (attempt >= 3) throw e;
          await new Promise((ok) => setTimeout(ok, 3000 * attempt));
        }
      }
      if (r.storage_path) await sb("/storage/v1/object/corpus", "DELETE", { prefixes: [r.storage_path] }).catch(() => undefined);
      removed++;
      console.log(`  ${green("✓")} borrado: ${r.title}`);
    } catch (e) {
      console.log(`  ${red("✗")} ${r.title}: ${e.message}`);
    }
  }
  if (removed < others.length) {
    console.log(yellow(`\n${removed} de ${others.length} documento(s) borrados; ${others.length - removed} no se pudieron borrar (conexión).`));
    console.log(`Vuelve a ejecutar el mismo comando para terminar:  npm run biblioteca -- ${fromScratch ? "--desde-cero" : "--limpiar"}\n`);
    return void (process.exitCode = 1);
  }
  console.log(green(`\n${removed} documento(s) borrados.${fromScratch ? " Supabase quedó vacío." : " En Supabase quedan solo los de la Biblioteca verificada."}`));
  if (fromScratch || ready < allowed.length) console.log(`Ahora ejecuta  npm start  para cargar los ${allowed.length} documentos verificados.\n`);
}

await main();
