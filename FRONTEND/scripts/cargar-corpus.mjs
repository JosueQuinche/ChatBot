// =====================================================================
//  ARIA · Carga automática del corpus
//  Descarga los PDF de scripts/corpus.json (o los toma de tu disco),
//  extrae el texto, lo segmenta por artículos y lo envía al BACKEND
//  para vectorizarlo. Usa la misma lógica que la página Corpus.
//
//  Uso (con el backend encendido):
//    npm run corpus -- --token TU_ADMIN_TOKEN
//  Opciones:
//    --api http://localhost:8888   URL del backend (por defecto local)
//    --lista otra-lista.json       otra lista de documentos
//    --solo RSF                    solo los títulos que contengan "RSF"
//  En la lista, cada documento puede llevar "url" (se descarga) o
//  "file" (ruta a un PDF de tu PC).
// =====================================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { discoverCorpus } from "./corpus-discovery.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith("--") ? [...acc, [a.slice(2), arr[i + 1]]] : acc), []),
);
const API = (args.api || process.env.ARIA_API || "http://localhost:8888").replace(/\/$/, "");
const TOKEN = args.token || process.env.ADMIN_TOKEN;
const LIST = path.resolve(here, args.lista || "corpus.json");
const ONLY = (args.solo || "").toLowerCase();
const LOCAL_ONLY = process.argv.includes("--local");

if (!TOKEN) {
  console.error("✗ Falta la clave de administración:  npm run corpus -- --token TU_ADMIN_TOKEN");
  process.exit(1);
}

// ------------------------------ API ----------------------------------
async function api(pathname, body, method = "POST") {
  const res = await fetch(API + pathname, {
    method,
    headers: { "content-type": "application/json", "x-admin-token": TOKEN },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

// --------------------- Extracción y segmentación ---------------------
// (misma lógica que src/lib/pdf.ts)
async function extractPages(buffer) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, disableFontFace: true, verbosity: 0 }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const content = await (await doc.getPage(p)).getTextContent();
    const lines = [];
    let line = "";
    let lastY = null;
    for (const item of content.items) {
      if (typeof item.str !== "string") continue;
      const y = item.transform?.[5] ?? null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && line) {
        lines.push(line);
        line = "";
      }
      line += item.str;
      lastY = y;
      if (item.hasEOL) {
        lines.push(line);
        line = "";
        lastY = null;
      }
    }
    if (line) lines.push(line);
    pages.push(lines.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n"));
  }
  return pages;
}

const HEADING = /^(?:(art[íi]culo|art\.)\s*(\d+)|(principio)\s*(\d+)|(cap[íi]tulo)\s+([ivxlc\d]+)|(\d{1,2})[.)]\s+\S)/i;
const NOISE = /^(?:\d{1,4}|p[áa]g(?:ina)?\.?\s*\d+(?:\s*(?:de|\/)\s*\d+)?|-\s*\d+\s*-)$/i;
function sectionOf(text) {
  const m = text.match(HEADING);
  if (!m) return null;
  if (m[2]) return `Art. ${m[2]}`;
  if (m[4]) return `Principio ${m[4]}`;
  if (m[6]) return `Capítulo ${m[6].toUpperCase()}`;
  if (m[7]) return `Num. ${m[7]}`;
  return null;
}
function hardSplit(text, size) {
  const out = [];
  let rest = text;
  while (rest.length > size) {
    let cut = rest.lastIndexOf(" ", size);
    if (cut < size * 0.5) cut = size;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

function chunkPages(pages, size = 1000, overlap = 200, minSplit = 300) {
  const out = [];
  let buf = "";
  let bufPage = 1;
  let bufSection = null;
  let current = null;
  const flush = () => {
    const content = buf.trim();
    if (content.length > 40) out.push({ chunk_index: out.length, content, page: bufPage, section: bufSection });
  };
  const add = (piece, page, heading = false) => {
    if (heading && buf.length >= minSplit) {
      flush();
      buf = "";
    }
    if (piece.length > size) {
      let parts = piece.split(/(?<=[.;:])\s+/);
      // Sin puntuación útil: cortar por espacios (o a la fuerza) para no repetir sin fin
      if (parts.length < 2) parts = hardSplit(piece, size);
      parts.forEach((s, i) => add(s, page, heading && i === 0));
      return;
    }
    if (buf && buf.length + piece.length + 1 > size) {
      flush();
      const tail = buf.slice(-overlap);
      buf = tail.includes(" ") ? tail.slice(tail.indexOf(" ") + 1) : tail;
      bufPage = page;
      bufSection = current;
    }
    if (!buf) {
      bufPage = page;
      bufSection = current;
    } else if (heading && !bufSection) {
      bufSection = current;
    }
    buf += (buf ? " " : "") + piece;
  };
  pages.forEach((text, i) => {
    const page = i + 1;
    const clean = text.replace(/(\p{L})-\n(\p{L})/gu, "$1$2");
    const paragraphs = [];
    for (const l of clean.split("\n").filter((x) => !NOISE.test(x.trim()))) {
      if (HEADING.test(l) || paragraphs.length === 0) paragraphs.push(l);
      else paragraphs[paragraphs.length - 1] += " " + l;
    }
    for (const p of paragraphs) {
      const sec = sectionOf(p);
      if (sec) current = sec;
      const piece = p.replace(/\s+/g, " ").trim();
      if (piece) add(piece, page, Boolean(sec));
    }
  });
  flush();
  return out;
}

// ----------------------------- Proceso -------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getPdf(doc) {
  // 1) Copia local en corpus/ (si existe); 2) descarga desde la fuente oficial (url y alternativas),
  // que se guarda en corpus/ para no volver a descargarla
  const local = doc.file ? path.resolve(here, doc.file) : null;
  if (local && fs.existsSync(local)) return fs.readFileSync(local);
  const urls = [doc.url, ...(doc.alt || [])].filter(Boolean);
  if (!urls.length) throw new Error(`no se encuentra el archivo ${doc.file}`);
  const errors = [];
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", Accept: "application/pdf,*/*" },
        redirect: "follow",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.subarray(0, 5).toString() !== "%PDF-") throw new Error("no es un PDF");
      if (url !== doc.url) doc.url = url;
      if (local) {
        try {
          fs.writeFileSync(local, buf);
        } catch {
          /* sin permiso de escritura: se usa igual */
        }
      }
      return buf;
    } catch (e) {
      errors.push(e.message);
    }
  }
  const manual = local ? `descárgalo a mano desde ${urls[0]} y guárdalo como corpus/${path.basename(local)}; luego ejecuta npm start` : "descárgalo a mano y cópialo en la carpeta corpus/";
  throw new Error(`descarga fallida (${errors.join(" · ")}) — ${manual}`);
}

async function ingestOne(doc, existing) {
  if (existing.has(doc.title.toLowerCase())) return console.log(`↷ Ya existe, se omite: ${doc.title}`);
  console.log(`\n▶ ${doc.title}`);
  const pdf = await getPdf(doc);
  console.log(`  ✓ PDF obtenido (${(pdf.length / 1024 / 1024).toFixed(1)} MB)`);
  const pages = await extractPages(pdf);
  const chunks = chunkPages(pages);
  console.log(`  ✓ ${pages.length} páginas · ${chunks.length} fragmentos · ${chunks.filter((c) => c.section).length} con sección`);
  if (!chunks.length) throw new Error("sin texto: el PDF parece escaneado");

  // ¿Quedó a medias otro día por la cuota diaria? Entonces se continúa donde quedó
  const resume = await api("/api/ingest", { action: "resume-info", title: doc.title }).catch(() => ({}));
  const done = new Set(resume.done || []);
  let document = resume.document;
  if (document) {
    console.log(`  ↻ Se retoma la carga: ${done.size} de ${chunks.length} fragmentos ya estaban vectorizados`);
  } else {
    const filename = `${doc.title.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 60)}.pdf`;
    const up = await api("/api/ingest", { action: "upload-url", filename });
    const put = await fetch(up.upload_url, { method: "PUT", body: pdf, headers: { "content-type": "application/pdf", "x-upsert": "false" } });
    if (!put.ok) throw new Error(`Storage HTTP ${put.status}: ${await put.text()}`);
    const created = await api("/api/ingest", {
      action: "create",
      doc: { ...doc, url: undefined, file: undefined, discovered: undefined, source_url: doc.url || null, storage_path: up.path, pages: pages.length },
    });
    if (created.exists) return console.log("  ↷ Ya estaba listo en la biblioteca, se omite");
    document = created.document;
  }
  const todo = chunks.filter((c) => !done.has(c.chunk_index));
  try {
    const BATCH = 25;
    const WAITS = [20, 40, 60, 60, 90, 90, 120, 120]; // leyes largas: cientos de fragmentos y cuota gratuita por minuto
    let pace = 0; // tras el primer límite, se espacian los lotes para no volver a chocar
    for (let i = 0; i < todo.length; i += BATCH) {
      if (pace) await sleep(pace);
      for (let attempt = 0; ; attempt++) {
        try {
          await api("/api/ingest", { action: "chunks", document_id: document.id, chunks: todo.slice(i, i + BATCH) });
          break;
        } catch (e) {
          if (/per ?day|PerDay|daily|cuota diaria/i.test(e.message)) throw Object.assign(new Error("DAILY_QUOTA"), { daily: true });
          if (!/429|quota|cuota|l[ií]mite por minuto|rate|RESOURCE_EXHAUSTED|502|503|504|no respondi/i.test(e.message) || attempt >= WAITS.length) throw e;
          pace = 20_000; // nivel gratuito: ~30 000 tokens por minuto, unos 3 lotes de 25 fragmentos
          process.stdout.write(`\n  ⏳ límite del servicio de embeddings, reintento en ${WAITS[attempt]} s`);
          await sleep(WAITS[attempt] * 1000);
        }
      }
      process.stdout.write(`\r  … vectorizando ${done.size + Math.min(i + BATCH, todo.length)}/${chunks.length}   `);
    }
    await api("/api/ingest", { action: "finish", document_id: document.id });
    console.log(`\n  ✓ Listo para consultas`);
  } catch (e) {
    // Cuota diaria: se guarda lo avanzado («pausado») para continuar mañana; otro error: se descarta
    const r = await api("/api/ingest", { action: e.daily ? "pause" : "fail", document_id: document.id }).catch(() => null);
    if (e.daily && r?.saved) console.log(`\n  ⏸ ${r.saved} de ${chunks.length} fragmentos guardados; mañana se continúa desde ahí`);
    throw e;
  }
}

const declared = JSON.parse(fs.readFileSync(LIST, "utf8"));
// PDF nuevos copiados en la carpeta corpus/ (sin tocar corpus.json): se cargan con metadatos deducidos
const discovered = discoverCorpus(declared);
if (discovered.length) console.log(`📂 ${discovered.length} PDF nuevo(s) en corpus/: ${discovered.map((d) => `${d.title} [${d.country || "sin país"} · ${d.doc_type}]`).join(" · ")}`);
// Orden de carga: los documentos con "prioridad" mayor van al final (p. ej., la Ley 26.522, con unos
// 900 fragmentos). Si la cuota diaria de embeddings se agota, quedan cargados los demás y ese se
// completa al día siguiente.
const list = [...declared, ...discovered]
  .filter((d) => (!ONLY || d.title.toLowerCase().includes(ONLY)) && (!LOCAL_ONLY || d.file))
  .sort((a, b) => (a.prioridad ?? 1) - (b.prioridad ?? 1));
console.log(`ARIA · carga de corpus → ${API} · ${list.length} documentos`);
const health = await fetch(`${API}/api/health`).then((r) => r.json()).catch(() => null);
if (!health) {
  console.error(`✗ No responde el backend en ${API}. ¿Está corriendo "netlify dev"?`);
  process.exit(1);
}
// Biblioteca cerrada: solo los documentos de la lista quedan activos; el resto se archiva (no se borra)
if (health.library?.closed && !ONLY && !args.lista) {
  const sync = await api("/api/ingest", { action: "sync-closed", titles: [...declared, ...discovered].map((d) => d.title) }).catch((e) => {
    console.log(`⚠ No se pudo cerrar la Biblioteca: ${e.message}`);
    return null;
  });
  if (sync) {
    console.log(`📚 Biblioteca cerrada: ARIA consulta solo ${declared.length + discovered.length} documentos verificados.`);
    if (sync.archived.length) console.log(`   Archivados (ya no se consultan, no se borran): ${sync.archived.join(" · ")}`);
    if (sync.restored.length) console.log(`   Reactivados: ${sync.restored.join(" · ")}`);
  }
}
const { documents } = await fetch(`${API}/api/documents`, { headers: { "x-admin-token": TOKEN } }).then((r) => r.json());
if (!Array.isArray(documents)) {
  console.error("✗ No se pudo leer el corpus: revisa que el token sea el ADMIN_TOKEN del backend.");
  process.exit(1);
}
const existing = new Set(documents.filter((d) => d.status === "ready" && d.chunk_count > 0).map((d) => d.title.toLowerCase()));

// Limpieza: borra documentos con error o cargas interrumpidas (evita duplicados en la Biblioteca)
const cleaned = await api("/api/ingest", { action: "cleanup" }).catch(() => null);
if (cleaned?.removed) console.log(`🧹 Biblioteca: ${cleaned.removed} documento(s) con error o incompletos eliminados; se cargan de nuevo.`);

const failed = [];
let stoppedByQuota = false;
let failedBeforeQuota = 0;
for (const doc of list) {
  try {
    await ingestOne(doc, existing);
  } catch (e) {
    if (e.daily) {
      stoppedByQuota = true;
      failedBeforeQuota = failed.length;
      console.log("\n\n⛔ Se agotó la cuota DIARIA gratuita de embeddings de Gemini.");
      console.log("   Los documentos ya listos y lo avanzado del documento en curso se conservan. Vuelve a");
      console.log("   ejecutar «npm start» mañana: la carga continúa donde quedó (sin duplicar). Para cargar todo hoy, activa la facturación");
      console.log("   en Google AI Studio (el nivel 1 multiplica la cuota y su costo para este corpus es de centavos).");
      failed.push(doc.title, ...list.slice(list.indexOf(doc) + 1).map((d) => d.title));
      break;
    }
    console.log(`\n  ✗ ${doc.title}: ${e.message}`);
    failed.push(doc.title);
  }
}
const pending = stoppedByQuota ? failed.splice(failedBeforeQuota) : [];
console.log(`\n==== Terminado: ${list.length - failed.length - pending.length} correctos, ${failed.length} con error${pending.length ? `, ${pending.length} pendientes para mañana` : ""} ====`);
if (failed.length) console.log("Con error (si no se pudieron descargar, guarda el PDF en la carpeta corpus/ con el nombre que indica cada error y vuelve a ejecutar npm start):\n - " + failed.join("\n - "));
if (pending.length) console.log("Pendientes por la cuota diaria (se cargan solos al ejecutar npm start mañana):\n - " + pending.join("\n - "));
