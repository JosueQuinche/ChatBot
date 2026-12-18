// Indicador de uso diario: ventana del día, reinicio y aviso de cuota agotada
import { test } from "node:test";
import assert from "node:assert/strict";
import { dayWindow, usageFor, enforceDaily, rememberPlanExhausted } from "../lib/usage.mjs";
import { limitError } from "../lib/llm.mjs";

test("el día se reinicia a medianoche de Ecuador (UTC-5)", () => {
  const { start, reset } = dayWindow("America/Guayaquil", new Date("2026-12-16T03:30:00Z")); // 22:30 del 15 en Ecuador
  assert.equal(start.toISOString(), "2026-12-15T05:00:00.000Z");
  assert.equal(reset.toISOString(), "2026-12-16T05:00:00.000Z");
  const b = dayWindow("America/Guayaquil", new Date("2026-12-16T05:00:00Z")); // justo la medianoche
  assert.equal(b.start.toISOString(), "2026-12-16T05:00:00.000Z");
});

test("una zona horaria inválida usa UTC", () => {
  const { reset } = dayWindow("Zona/Inexistente", new Date("2026-12-16T10:00:00Z"));
  assert.equal(reset.toISOString(), "2026-12-17T00:00:00.000Z");
});

test("el límite diario del proveedor lleva la hora de reinicio; el de minuto no", () => {
  const d = limitError("Rate limit reached ... tokens per day (TPD): Limit 200000. Please try again in 1h2m3s", 3723);
  assert.equal(d.status, 429);
  assert.ok(d.daily);
  assert.ok(Math.abs(Date.parse(d.resetAt) - (Date.now() + 3723_000)) < 5000);
  const m = limitError("Rate limit reached ... tokens per minute (TPM). Please try again in 7s", 7);
  assert.equal(m.daily, undefined);
});

test("cuando los planes gratuitos se agotan, el uso marca 100 % y bloquea con la fecha de reinicio", async () => {
  const until = new Date(Date.now() + 3 * 3600_000).toISOString();
  rememberPlanExhausted(until);
  const u = await usageFor({ sub: "x" });
  assert.equal(u.exhausted, "plan");
  assert.equal(u.percent, 100);
  assert.equal(u.reset_at, until);
  await assert.rejects(enforceDaily({ sub: "x" }), (e) => e.status === 429 && e.extra.usage.reset_at === until);
  rememberPlanExhausted(null);
  assert.equal((await usageFor({ sub: "x" })).exhausted, null);
});

test("las preguntas «Sigue preguntando» se piden en el idioma de la interfaz", async () => {
  const { systemPrompt } = await import("../lib/prompt.mjs");
  assert.match(systemPrompt("es", "pt"), /escritas SIEMPRE en portugués/);
  assert.match(systemPrompt("es"), /escritas SIEMPRE en español/);
});

test("al cambiar de idioma, las preguntas sugeridas se traducen en orden y sin perder ninguna", async () => {
  const { translateShort } = await import("../netlify/functions/tools.mjs");
  let prompt = "";
  const fake = async (messages) => {
    prompt = messages[0].content;
    return '{"t":["Can I publish the photo?"]}'; // el modelo devuelve solo una
  };
  const out = await translateShort(["¿Puedo publicar la foto?", "¿Qué dice la Ley 25.326?"], "en", fake);
  assert.match(prompt, /al inglés/);
  assert.deepEqual(out, ["Can I publish the photo?", "¿Qué dice la Ley 25.326?"]);
  assert.deepEqual(await translateShort([], "en", fake), []);
});

test("la respuesta sale en el idioma elegido aunque la consulta esté en otro", async () => {
  const { systemPrompt } = await import("../lib/prompt.mjs");
  const p = systemPrompt("pt", "pt", "es");
  assert.match(p, /Responde TODO en portugués/);
  assert.match(p, /La consulta está escrita en español; entiéndela y responde igualmente en portugués/);
  assert.doesNotMatch(systemPrompt("es"), /La consulta está escrita/);
});

test("traducir una respuesta conserva el formato y no traduce las citas textuales", async () => {
  const { translateMarkdown } = await import("../netlify/functions/tools.mjs");
  let system = "";
  const out = await translateMarkdown("**Respuesta:** sí [1].", "en", async (m) => {
    system = m[0].content;
    return "```markdown\n**Answer:** yes [1].\n```";
  });
  assert.deepEqual(out, { text: "**Answer:** yes [1].", incomplete: 0 });
  assert.match(system, /\[1\]/);
  assert.match(system, /«…» son citas textuales/);
});

test("una respuesta larga se traduce por partes y un trozo fallido no tumba el resto", async () => {
  const { translateMarkdown, splitMarkdown } = await import("../netlify/functions/tools.mjs");
  const long = Array.from({ length: 8 }, (_, i) => `## Parte ${i}\n\n${"Texto del párrafo. ".repeat(30)}[${i + 1}]`).join("\n\n");
  const chunks = splitMarkdown(long);
  assert.ok(chunks.length >= 3, "debe partirse en varios trozos");
  assert.ok(chunks.every((c) => c.length <= 1600));
  assert.equal(chunks.join("\n\n"), long);
  let calls = 0;
  const out = await translateMarkdown(long, "pt", async (m) => {
    calls += 1;
    if (m[1].content.includes("## Parte 0")) throw new Error("límite");
    return m[1].content.replace(/Parte/g, "Seção").replace(/Texto del párrafo/g, "Texto do parágrafo");
  });
  assert.equal(calls, chunks.length);
  assert.equal(out.incomplete, 1);
  assert.match(out.text, /## Parte 0/);
  assert.match(out.text, /## Seção 7/);
  await assert.rejects(() => translateMarkdown(long, "pt", async () => { throw new Error("sin cuota"); }), /no está disponible/);
});

test("si el modelo devuelve el texto sin traducir se insiste una vez y no se da por traducido", async () => {
  const { translateMarkdown } = await import("../netlify/functions/tools.mjs");
  const { untranslated } = await import("../lib/translations.mjs");
  const frag = "**Perú: marco normativo y ética periodística en entornos digitales** Resumen inicial de referencia. El artículo 2.° de la Constitución Política del Perú protege las libertades de información, opinión y expresión.";
  // 1) devuelve el original las dos veces → cuenta como fallo (no se guarda en caché)
  let calls = 0;
  await assert.rejects(() => translateMarkdown(frag, "pt", async () => (calls++, frag)), /no está disponible/);
  assert.equal(calls, 2);
  // 2) la segunda vez sí traduce → se acepta
  calls = 0;
  const pt = "**Peru: marco normativo e ética jornalística em ambientes digitais** Resumo inicial de referência. O artigo 2.º da Constituição Política do Peru protege as liberdades de informação, opinião e expressão.";
  const r = await translateMarkdown(frag, "pt", async () => (calls++ ? pt : frag));
  assert.equal(r.text, pt);
  assert.equal(r.incomplete, 0);
  // las citas «…» que se quedan en su idioma no cuentan como «sin traducir»
  assert.equal(untranslated(`Según el código: «${"los periodistas deben verificar cada dato antes de publicar ".repeat(3)}» [1].`, `Segundo o código: «${"los periodistas deben verificar cada dato antes de publicar ".repeat(3)}» [1].`), false);
  assert.equal(untranslated(frag, pt), false);
});

test("traducción: trozos en paralelo; uno fallido se marca y no tumba los demás", async () => {
  const { translateTool } = await import("../netlify/functions/tools.mjs");
  const req = new Request("http://x/api/tools", { method: "POST" });
  const session = { sub: "u1", email: "a@b.c" };
  const md = async (t) => {
    if (t.includes("falla")) throw new Error("límite");
    return { text: `PT:${t}`, incomplete: 0 };
  };
  const r = await translateTool(req, session, { lang: "pt", format: "md", texts: ["Uno [1].", "esto falla", "Tres."] }, { translate: { md, plain: async (l) => l } });
  assert.deepEqual(r.texts, ["PT:Uno [1].", "esto falla", "PT:Tres."]);
  assert.deepEqual(r.failed, [false, true, false]);
  await assert.rejects(() => translateTool(req, session, { lang: "pt", format: "md", texts: ["esto falla"] }, { translate: { md, plain: async (l) => l } }), /límite/);
  const p = await translateTool(req, session, { lang: "en", format: "plain", texts: ["Hola", "Adiós"] }, { translate: { md, plain: async (l) => l.map((x) => `EN:${x}`) } });
  assert.deepEqual(p.texts, ["EN:Hola", "EN:Adiós"]);
});
