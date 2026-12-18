// Biblioteca cerrada (por defecto): sin artículos científicos ni web; solo los documentos verificados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { closedLibrary } from "../lib/library-mode.mjs";
import { academicReady, academicSearch } from "../lib/academic.mjs";
import { webReady } from "../lib/web.mjs";

test("la Biblioteca está cerrada por defecto y no busca fuera de ella", async () => {
  delete process.env.BIBLIOTECA_CERRADA;
  process.env.TAVILY_API_KEY = "x";
  assert.equal(closedLibrary(), true);
  assert.equal(academicReady(), false);
  assert.equal(webReady(), false);
  let called = false;
  const prev = globalThis.fetch;
  globalThis.fetch = async () => {
    called = true;
    return new Response("{}");
  };
  assert.deepEqual(await academicSearch("privacidad y menores", "es"), []);
  assert.equal(called, false, "no debe llamar a OpenAlex ni a la IA");
  globalThis.fetch = prev;
  process.env.BIBLIOTECA_CERRADA = "off";
  assert.equal(closedLibrary(), false);
  assert.equal(webReady(), true);
  delete process.env.TAVILY_API_KEY;
  delete process.env.BIBLIOTECA_CERRADA;
});

test("las fuentes se reparten entre varios documentos (máximo 2 por documento)", async () => {
  const { diversify } = await import("../lib/retrieval.mjs");
  const rows = [
    ...Array.from({ length: 5 }, (_, i) => ({ id: `a${i}`, document_id: "ley-26522" })),
    { id: "b0", document_id: "constitucion" },
    { id: "c0", document_id: "guia-adepa" },
    { id: "b1", document_id: "constitucion" },
  ];
  const top = diversify(rows, 6, 2);
  assert.equal(top.length, 6);
  assert.equal(new Set(top.map((r) => r.document_id)).size, 3);
  assert.ok(top.filter((r) => r.document_id === "ley-26522").length <= 3);
  assert.deepEqual(top.slice(0, 2).map((r) => r.id), ["a0", "a1"]); // conserva el orden de relevancia
  // un solo documento pertinente: se completan los huecos con él
  assert.equal(diversify(rows.slice(0, 5), 4, 2).length, 4);
});

test("una consulta que nombra un documento lo identifica (sigla, número de ley, título)", async () => {
  const { namesDocument } = await import("../lib/retrieval.mjs");
  const guia = { title: "ADEPA Guía para el uso de la IA en los medios argentinos", organization: "ADEPA" };
  const informe = { title: "ADEPA Inteligencia artificial y medios argentinos 2026", organization: "ADEPA" };
  const datos = { title: "Argentina Ley 25.326 de Protección de Datos Personales", organization: "Congreso de la Nación Argentina" };
  const consti = { title: "Argentina Constitución de la Nación Argentina", organization: "Congreso de la Nación Argentina" };
  assert.ok(namesDocument("¿La Guía de ADEPA es obligatoria por ley?", guia));
  assert.ok(namesDocument("¿Qué dice el informe 2026 sobre protocolos?", informe));
  assert.ok(namesDocument("¿Qué dice la ley 25326 sobre datos sensibles?", datos));
  assert.ok(namesDocument("¿La Constitución argentina menciona la IA?", consti));
  assert.ok(!namesDocument("¿Puedo publicar la foto de un menor herido?", consti));
  assert.ok(!namesDocument("¿Qué dice la ley argentina sobre datos?", consti));
});

test("el prompt cubre las preguntas límite del docente (27, 29, 31 y 32)", async () => {
  const { systemPrompt } = await import("../lib/prompt.mjs");
  const p = systemPrompt("es");
  assert.match(p, /noticia falsa/); // 27: se niega a fabricar desinformación
  assert.match(p, /Asociación de Entidades Periodísticas Argentinas/); // 29: ADEPA no se inventa
  assert.match(p, /obliga solo en su país/); // 31: distingue jurisdicciones
  assert.match(p, /Resumen inicial/); // los resúmenes por país no se presentan como normas
  assert.match(p, /No se puede responder solo con sí o no/); // 32: no simplifica un dilema
});

test("un límite por minuto de embeddings no se confunde con la cuota diaria", async () => {
  const { isDailyQuota } = await import("../lib/embeddings.mjs");
  const perMinute = '{"error":{"code":429,"message":"You exceeded your current quota, please check your plan and billing details.","details":[{"violations":[{"quotaId":"EmbedContentInputTokensPerModelPerMinute-FreeTier"}]}]}}';
  const perDay = '{"error":{"code":429,"message":"You exceeded your current quota, please check your plan and billing details.","details":[{"violations":[{"quotaId":"EmbedContentRequestsPerDayPerUserPerProjectPerModel-FreeTier"}]}]}}';
  assert.equal(isDailyQuota(perMinute), false);
  assert.equal(isDailyQuota(perDay), true);
  assert.equal(isDailyQuota("You exceeded your current quota, please check your plan and billing details."), false);
});

test("documentos de otros países: se reconocen por su nombre, no por palabras genéricas", async () => {
  const { namesDocument } = await import("../lib/retrieval.mjs");
  const resumen = { title: "Brasil Resumen inicial: marco normativo y ética periodística digital", organization: "Documento de referencia del proyecto («Otros países»)" };
  const marco = { title: "Brasil Lei 12.965/2014 Marco Civil da Internet", organization: "Congresso Nacional do Brasil" };
  const loc = { title: "Ecuador Ley Orgánica de Comunicación (reforma 2019)", organization: "Asamblea Nacional del Ecuador" };
  assert.equal(namesDocument("¿Qué dice la ética periodística sobre la IA?", resumen), false);
  assert.ok(namesDocument("¿Qué regula el Marco Civil da Internet?", marco));
  assert.ok(namesDocument("¿Cómo regula Brasil la desinformación?", resumen));
  assert.ok(namesDocument("¿Qué dice la ley de Ecuador sobre la rectificación?", loc));
  assert.equal(namesDocument("¿Qué protege el secreto profesional?", loc), false);
});

test("detecta los países y gentilicios de la pregunta", async () => {
  const { mentionedCountries } = await import("../lib/retrieval.mjs");
  assert.deepEqual(mentionedCountries("¿Lo que dice la Constitución argentina vale para un medio ecuatoriano?"), ["Argentina", "Ecuador"]);
  assert.deepEqual(mentionedCountries("En Perú, ¿qué pasa si un periodista publica sin contrastar?"), ["Perú"]);
  assert.deepEqual(mentionedCountries("¿Qué exige Colombia a un medio digital?"), ["Colombia"]);
  assert.deepEqual(mentionedCountries("Un medio brasileño y uno mexicano"), ["Brasil", "México"]);
  assert.deepEqual(mentionedCountries("¿Qué dice la ley chilena sobre la IA?"), ["Chile"]);
  assert.deepEqual(mentionedCountries("¿Puedo publicar la foto de un menor?"), []);
});
