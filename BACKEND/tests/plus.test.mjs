// Pruebas de las funciones "plus": investigación académica y revisión de imágenes.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { abstractFrom, apaCitation, apaName, academicSearch } from "../lib/academic.mjs";
import { cleanReview } from "../netlify/functions/describe-image.mjs";
import { buildContext } from "../lib/prompt.mjs";

test("reconstruye el resumen desde el índice invertido de OpenAlex", () => {
  assert.equal(abstractFrom({ ética: [0], periodística: [1], y: [2], menores: [3] }), "ética periodística y menores");
  assert.equal(abstractFrom(null), "");
});

test("cita APA a partir de los metadatos", () => {
  assert.equal(apaName("Maria da Silva"), "Silva, M. D.");
  const c = apaCitation({ author_list: ["Ana Costa", "João Lima"], year: 2021, title: "Ética e imagem", venue: "Revista X", doi: "https://doi.org/10.1/abc" });
  assert.equal(c, "Costa, A., & Lima, J. (2021). Ética e imagem. Revista X. https://doi.org/10.1/abc");
});

test("limpia la revisión de imagen: tipos válidos, cajas válidas y orden por gravedad", () => {
  const r = cleanReview({
    description: "Calle",
    faces: [{ box_2d: [100, 100, 300, 250], minor_likely: true }, { box_2d: [5, 5, 1, 1] }],
    risks: [{ type: "marca_o_logo", severity: "bajo", detail: "logo" }, { type: "menor", severity: "alto", detail: "niño" }, { type: "inventado", severity: "alto", detail: "x" }],
    ai_signals: [],
  });
  assert.equal(r.faces.length, 1);
  assert.equal(r.faces[0].minor, true);
  assert.deepEqual(r.risks.map((x) => x.type), ["menor", "marca_o_logo"]);
});

test("el contexto incluye la investigación académica numerada [A1]", () => {
  const ctx = buildContext({ sources: [], web: [], academic: [{ n: "A1", authors: "Costa", year: 2021, title: "Ética", venue: "R", lang: "pt", content: "Resumen" }] });
  assert.match(ctx, /INVESTIGACIÓN ACADÉMICA/);
  assert.match(ctx, /\[A1\] Costa \(2021\)/);
});

test("búsqueda académica en el idioma de la consulta, con complemento en inglés", async () => {
  process.env.BIBLIOTECA_CERRADA = "off"; // la búsqueda académica solo funciona con la Biblioteca abierta
  const calls = [];
  const work = (id, lang) => ({
    id: `https://openalex.org/W${id}`, doi: `https://doi.org/10.1/${id}`, display_name: `Artículo ${id}`, publication_year: 2020,
    authorships: [{ author: { display_name: "Ana Costa" } }], primary_location: { source: { display_name: "Revista" } },
    open_access: { is_oa: true }, best_oa_location: { pdf_url: null }, language: lang, cited_by_count: 3,
    abstract_inverted_index: Object.fromEntries("este estudio analiza la ética del periodismo con imágenes de menores en medios digitales".split(" ").map((w, i) => [w + i, [i]])),
  });
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    const f = u.searchParams.get("filter");
    calls.push(f);
    const lang = /language:(\w+)/.exec(f)?.[1];
    const results = lang === "pt" ? [work(1, "pt")] : lang === "en" ? [work(2, "en"), work(3, "en")] : [];
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ results }));
  });
  await new Promise((r) => srv.listen(0, r));
  const env = { ...process.env };
  process.env.OPENALEX_API_BASE = `http://127.0.0.1:${srv.address().port}`;
  delete process.env.GROQ_API_KEY;
  delete process.env.JINA_API_KEY;
  try {
    const out = await academicSearch("Posso publicar a foto de um menor ferido num acidente?", "pt");
    assert.ok(calls.some((c) => c.includes("language:pt")), "busca primero en portugués");
    assert.ok(calls.some((c) => c.includes("language:en")), "completa con inglés");
    assert.equal(out[0].lang, "pt", "el idioma del periodista va primero");
    assert.equal(out[0].n, "A1");
    assert.ok(out.slice(1).every((a) => a.fallback));
  } finally {
    process.env = env;
    srv.close();
  }
});

test("mapa conceptual: limpia tipos, referencias y conecta nodos sueltos al centro", async () => {
  const { cleanMap } = await import("../netlify/functions/concept-map.mjs");
  const m = cleanMap(
    {
      title: "Foto de menor", center: "¿Publicar la foto?",
      nodes: [
        { id: "n1", label: "Menor herido", type: "actor" },
        { id: "n2", label: "Interés superior", type: "principio", ref: "1, 9" },
        { id: "n2", label: "Duplicado", type: "riesgo" },
        { id: "n4", label: "Inventado", type: "otro" },
      ],
      edges: [{ from: "n2", to: "n1", label: "protege" }, { from: "n1", to: "zz" }],
    },
    new Set(["1"]),
  );
  assert.equal(m.nodes.length, 3);
  assert.deepEqual(m.nodes[1].refs, ["1"]);
  assert.notEqual(m.nodes[2].id, "n2", "ids únicos");
  assert.ok(m.edges.some((e) => e.from === "center" && e.to === m.nodes[2].id), "nodo suelto unido al centro");
  assert.ok(!m.edges.some((e) => e.to === "zz"));
});
