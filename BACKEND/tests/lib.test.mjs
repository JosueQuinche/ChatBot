// Pruebas unitarias de la lógica sin red: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { detectLang, lexicalQuery } from "../lib/lang.mjs";
import { normalize, toPgVector } from "../lib/embeddings.mjs";
import { evidenceLevel } from "../lib/retrieval.mjs";
import { buildContext, systemPrompt } from "../lib/prompt.mjs";

test("detecta español, portugués e inglés", () => {
  assert.equal(detectLang("¿Puedo publicar la foto de un menor herido en un accidente?"), "es");
  assert.equal(detectLang("Posso publicar a foto de um menor ferido? Não sei se é ético."), "pt");
  assert.equal(detectLang("Should I tell the audience that I used AI to write the story?"), "en");
  assert.equal(detectLang("IA", "pt"), "pt", "consulta ambigua usa el idioma de la interfaz");
});

test("consulta léxica: prefijos unidos por OR y sin palabras vacías", () => {
  const q = lexicalQuery("¿Qué dice el código sobre el secreto profesional?");
  assert.match(q, /codigo:\*|código:\*/);
  assert.match(q, /secreto:\*/);
  assert.match(q, /profesional:\*/);
  assert.ok(!q.includes("sobre"), "elimina palabras funcionales");
  assert.ok(q.includes(" | "));
  assert.equal(lexicalQuery("¿y?"), "");
});

test("normaliza vectores a norma 1 y los serializa para pgvector", () => {
  const v = normalize([3, 4]);
  assert.ok(Math.abs(Math.hypot(...v) - 1) < 1e-9);
  assert.equal(toPgVector([0.5, 0.25]), "[0.5,0.25]");
});

test("nivel de respaldo según la puntuación del reordenador", () => {
  assert.equal(evidenceLevel([], true), "sin_respaldo");
  assert.equal(evidenceLevel([{ rerank_score: 0.8 }], true), "alto");
  assert.equal(evidenceLevel([{ rerank_score: 0.3 }], true), "parcial");
  assert.equal(evidenceLevel([{ rerank_score: 0.05 }], true), "sin_respaldo");
  assert.equal(evidenceLevel([{ similarity: 0.8, rerank_score: null }], false), "alto");
});

test("el contexto numera las fuentes y separa la web y los adjuntos", () => {
  const ctx = buildContext({
    sources: [{ n: 1, title: "Código FAPE", organization: "FAPE", country: "España", year: 2017, section: "Art. 10", page: 3, content: "secreto profesional" }],
    web: [{ n: "W1", title: "Nota", url: "https://chequeado.com/x", content: "hecho" }],
    attachments: [{ name: "foto.jpg", text: "una persona" }],
  });
  assert.match(ctx, /\[1\] Código FAPE \(FAPE, España, 2017\) — Art\. 10, pág\. 3/);
  assert.match(ctx, /CONTEXTO WEB/);
  assert.match(ctx, /MATERIAL APORTADO POR EL USUARIO/);
  assert.match(systemPrompt("pt"), /portugués/);
});

test("contraseñas con scrypt y sesiones firmadas", async () => {
  process.env.SUPABASE_SERVICE_KEY = "clave-de-prueba";
  const { hashPassword, verifyPassword, signToken, verifyToken } = await import("../lib/auth.mjs");
  const h = hashPassword("secreta123");
  assert.ok(h.startsWith("scrypt$"));
  assert.ok(verifyPassword("secreta123", h));
  assert.ok(!verifyPassword("otra", h));
  assert.ok(!verifyPassword("x", null));
  const t = signToken({ id: "u1", email: "a@b.co", name: "Ana", role: "user" });
  assert.equal(verifyToken(t).email, "a@b.co");
  const [h1, p1] = t.split(".");
  const forged = Buffer.from(JSON.stringify({ sub: "u1", role: "admin", exp: 9e9 })).toString("base64url");
  assert.equal(verifyToken(`${h1}.${forged}.${t.split(".")[2]}`), null, "rechaza un token alterado");
  assert.equal(verifyToken("basura"), null);
  assert.ok(p1);
});
