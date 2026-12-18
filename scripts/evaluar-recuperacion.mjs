// =====================================================================
//  ARIA · Evaluación de la recuperación (criterio 2.1 de la rúbrica)
//  Compara 6 configuraciones: {híbrida, semántica, léxica} × {con, sin} reordenamiento
//  con un banco de preguntas cuyo documento esperado se conoce, y calcula
//  Hit@1, Hit@5, MRR, nDCG@5 y latencia media (a nivel de documento).
//  Uso (con  npm start  corriendo y la Biblioteca completa):
//    npm run evaluar
//    npm run evaluar -- --api http://localhost:8888 --pausa 2
//  Resultado: DOCUMENTACION/pruebas/recuperacion_AAAA-MM-DD_HH-MM.md, .csv y .tex
//  (el .tex trae las filas listas para el Cuadro de resultados del informe).
// =====================================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const opt = (k, d) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const API = String(opt("api", "http://localhost:8888")).replace(/\/$/, "");
const PAUSE = Number(opt("pausa", 1.5)) * 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

// Banco: consultas literales (términos del documento) y parafraseadas (sin sus términos).
// «doc» es un fragmento del título del documento que debe aparecer entre los resultados.
export const BANK = [
  // Constitución de la Nación Argentina
  { tipo: "literal", doc: "Constitución de la Nación", q: "Publicar sus ideas por la prensa sin censura previa" },
  { tipo: "paráfrasis", doc: "Constitución de la Nación", q: "¿El Estado puede revisar lo que voy a publicar antes de que salga?" },
  { tipo: "paráfrasis", doc: "Constitución de la Nación", q: "¿Pueden obligarme a revelar quién me dio la información?" },
  // Ley 26.522 de Servicios de Comunicación Audiovisual
  { tipo: "literal", doc: "26.522", q: "Ley de servicios de comunicación audiovisual: protección de niños, niñas y adolescentes" },
  { tipo: "paráfrasis", doc: "26.522", q: "¿En qué horario puede emitir la televisión contenidos violentos?" },
  { tipo: "paráfrasis", doc: "26.522", q: "¿Quién puede tener una licencia de radio o televisión?" },
  // Ley 11.723 de Propiedad Intelectual
  { tipo: "literal", doc: "11.723", q: "Propiedad intelectual: reproducción de artículos periodísticos citando la fuente" },
  { tipo: "paráfrasis", doc: "11.723", q: "¿Puedo copiar el texto de otro diario y publicarlo en mi web?" },
  { tipo: "paráfrasis", doc: "11.723", q: "¿Puedo usar fragmentos de un libro en mi reportaje?" },
  // Ley 25.326 de Protección de Datos Personales
  { tipo: "literal", doc: "25.326", q: "Consentimiento del titular para el tratamiento de datos personales" },
  { tipo: "literal", doc: "25.326", q: "Datos sensibles: origen racial, opiniones políticas, salud y vida sexual" },
  { tipo: "paráfrasis", doc: "25.326", q: "¿Necesito permiso de una persona para usar su información en una nota?" },
  // Estatuto del Periodista Profesional (Ley 12.908)
  { tipo: "literal", doc: "12.908", q: "Estatuto del periodista profesional: indemnización por despido" },
  { tipo: "paráfrasis", doc: "12.908", q: "¿Cuántas horas al día puede trabajar un periodista en un diario?" },
  { tipo: "paráfrasis", doc: "12.908", q: "¿Quién se considera periodista profesional según la ley argentina?" },
  // ADEPA · Guía para el uso de la IA en los medios argentinos
  { tipo: "literal", doc: "Guía para el uso de la IA", q: "Guía de ADEPA para el uso de la inteligencia artificial en los medios" },
  { tipo: "paráfrasis", doc: "Guía para el uso de la IA", q: "Si una máquina escribe parte de la noticia, ¿hay que avisar a los lectores?" },
  { tipo: "paráfrasis", doc: "Guía para el uso de la IA", q: "¿Quién responde si una herramienta automática publica un error?" },
  // ADEPA · Inteligencia artificial y medios argentinos 2026
  { tipo: "literal", doc: "medios argentinos 2026", q: "Inteligencia artificial y medios argentinos 2026" },
  { tipo: "paráfrasis", doc: "medios argentinos 2026", q: "¿Cuántos medios de Argentina ya usan IA en la redacción?" },
  { tipo: "paráfrasis", doc: "medios argentinos 2026", q: "¿Qué temores tienen las redacciones argentinas sobre la automatización?" },
  // Normas para el ejercicio periodístico (resumen)
  { tipo: "literal", doc: "Normas para el ejercicio", q: "Normas para el ejercicio periodístico en Argentina" },
  { tipo: "paráfrasis", doc: "Normas para el ejercicio", q: "¿Qué reglas básicas debe seguir un periodista en Argentina?" },
  { tipo: "paráfrasis", doc: "Normas para el ejercicio", q: "¿Qué leyes regulan el trabajo de un periodista argentino?" },
];

const CONFIGS = [
  { name: "Híbrida + reranker", mode: "hybrid", rerank: true },
  { name: "Híbrida", mode: "hybrid", rerank: false },
  { name: "Semántica + reranker", mode: "semantic", rerank: true },
  { name: "Semántica", mode: "semantic", rerank: false },
  { name: "Léxica + reranker", mode: "lexical", rerank: true },
  { name: "Léxica", mode: "lexical", rerank: false },
];

/** Métricas de una lista de resultados (títulos en orden) frente al documento esperado. */
export function metrics(titles, doc) {
  const rel = titles.map((t) => (norm(t).includes(norm(doc)) ? 1 : 0));
  const first = rel.indexOf(1);
  const rank = first < 0 ? null : first + 1;
  const top5 = rel.slice(0, 5);
  const dcg = top5.reduce((a, r, i) => a + r / Math.log2(i + 2), 0);
  const R = top5.reduce((a, r) => a + r, 0);
  let idcg = 0;
  for (let i = 0; i < R; i++) idcg += 1 / Math.log2(i + 2);
  return { hit1: rank === 1 ? 1 : 0, hit5: rank && rank <= 5 ? 1 : 0, rr: rank ? 1 / rank : 0, ndcg: idcg ? dcg / idcg : 0, rank };
}

async function main() {
  const health = await fetch(`${API}/api/health`).then((r) => r.json()).catch(() => null);
  if (!health) {
    console.error(`✗ No responde el backend en ${API}. Arranca ARIA con «npm start» en otra ventana.`);
    process.exit(1);
  }
  const email = `evaluacion-${Date.now()}@aria.test`;
  const reg = await fetch(`${API}/api/auth`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "register", name: "Evaluación de recuperación", email, password: `Eval-${Date.now()}` }),
  }).then((r) => r.json());
  if (!reg.token) {
    console.error("✗ No se pudo crear el usuario de prueba:", reg.error || reg);
    process.exit(1);
  }
  const docs = await fetch(`${API}/api/documents`, { headers: { authorization: `Bearer ${reg.token}` } }).then((r) => r.json()).catch(() => ({}));
  const titles = (docs.documents || docs || []).map?.((d) => d.title) || [];
  const bank = BANK.filter((b) => !titles.length || titles.some((t) => norm(t).includes(norm(b.doc))));
  const skipped = BANK.length - bank.length;
  console.log(`\nARIA · evaluación de la recuperación: ${bank.length} preguntas × ${CONFIGS.length} configuraciones${skipped ? ` (${skipped} omitidas: su documento no está en la Biblioteca)` : ""}\n`);

  const rows = [];
  const summary = [];
  for (const c of CONFIGS) {
    const acc = { hit1: 0, hit5: 0, rr: 0, ndcg: 0, ms: 0, n: 0, errors: 0 };
    for (const b of bank) {
      const t0 = performance.now();
      let out = null;
      for (let attempt = 0; attempt < 2 && !out; attempt++) {
        const res = await fetch(`${API}/api/retrieve`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${reg.token}` },
          body: JSON.stringify({ query: b.q, mode: c.mode, rerank: c.rerank, k: 10 }),
        });
        if (res.ok) out = await res.json();
        else if (attempt === 0) await sleep(20_000);
      }
      const ms = performance.now() - t0;
      if (!out) {
        acc.errors++;
        rows.push({ config: c.name, tipo: b.tipo, doc: b.doc, q: b.q, rank: "error", ms: Math.round(ms) });
        continue;
      }
      const m = metrics(out.results.map((r) => r.title), b.doc);
      acc.hit1 += m.hit1;
      acc.hit5 += m.hit5;
      acc.rr += m.rr;
      acc.ndcg += m.ndcg;
      acc.ms += ms;
      acc.n++;
      rows.push({ config: c.name, tipo: b.tipo, doc: b.doc, q: b.q, rank: m.rank ?? "—", ms: Math.round(ms), top1: out.results[0]?.title || "" });
      await sleep(PAUSE);
    }
    const n = Math.max(acc.n, 1);
    const s = { name: c.name, hit1: acc.hit1 / n, hit5: acc.hit5 / n, mrr: acc.rr / n, ndcg: acc.ndcg / n, ms: acc.ms / n, errors: acc.errors };
    summary.push(s);
    console.log(`${c.name.padEnd(22)} Hit@1 ${s.hit1.toFixed(2)} · Hit@5 ${s.hit5.toFixed(2)} · MRR ${s.mrr.toFixed(2)} · nDCG@5 ${s.ndcg.toFixed(2)} · ${Math.round(s.ms)} ms${s.errors ? ` · ${s.errors} errores` : ""}`);
  }

  const stamp = new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "-");
  const dir = path.join(root, "DOCUMENTACION", "pruebas");
  fs.mkdirSync(dir, { recursive: true });
  const f2 = (x) => x.toFixed(2);
  const best = [...summary].sort((a, b) => b.mrr - a.mrr)[0];
  const md = `# ARIA · Evaluación de la recuperación

- **Fecha:** ${new Date().toLocaleString("es-EC")}
- **Banco:** ${bank.length} preguntas (${bank.filter((b) => b.tipo === "literal").length} literales, ${bank.filter((b) => b.tipo !== "literal").length} parafraseadas)${skipped ? ` · ${skipped} omitidas por falta del documento` : ""}
- **Relevancia:** a nivel de documento (cualquier fragmento del documento esperado cuenta como acierto)
- **Mejor configuración (MRR):** ${best.name}

| Configuración | Hit@1 | Hit@5 | MRR | nDCG@5 | Latencia media (ms) |
|---|---|---|---|---|---|
${summary.map((s) => `| ${s.name} | ${f2(s.hit1)} | ${f2(s.hit5)} | ${f2(s.mrr)} | ${f2(s.ndcg)} | ${Math.round(s.ms)} |`).join("\n")}

## Detalle por pregunta

| Configuración | Tipo | Documento esperado | Pregunta | Posición | ms |
|---|---|---|---|---|---|
${rows.map((r) => `| ${r.config} | ${r.tipo} | ${r.doc} | ${r.q.replace(/\|/g, "/")} | ${r.rank} | ${r.ms} |`).join("\n")}
`;
  const csv = ["configuracion;tipo;documento;pregunta;posicion;ms", ...rows.map((r) => [r.config, r.tipo, r.doc, `"${r.q.replace(/"/g, "'")}"`, r.rank, r.ms].join(";"))].join("\n");
  const tex = summary.map((s) => `${s.name} & ${f2(s.hit1)} & ${f2(s.hit5)} & ${f2(s.mrr)} & ${f2(s.ndcg)} & ${Math.round(s.ms)} \\\\`).join("\n");
  fs.writeFileSync(path.join(dir, `recuperacion_${stamp}.md`), md);
  fs.writeFileSync(path.join(dir, `recuperacion_${stamp}.csv`), "﻿" + csv);
  fs.writeFileSync(path.join(dir, `recuperacion_${stamp}.tex`), `% Filas para el Cuadro de resultados de recuperación del informe\n${tex}\n`);
  console.log(`\n  Informe: DOCUMENTACION/pruebas/recuperacion_${stamp}.md (y .csv, .tex para Overleaf)\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
