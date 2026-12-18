// Caché de respuestas para preguntas repetidas (criterio 7.2: tiempo de respuesta; ahorro de cuota)
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeQuestion, cacheKey, libraryVersion, getCached, putCached, _resetAnswerCache } from "../lib/answer-cache.mjs";

test("la misma pregunta con otra puntuación, tildes o mayúsculas da la misma clave", () => {
  assert.equal(normalizeQuestion("¿La Guía de ADEPA es obligatoria por ley?"), normalizeQuestion("la guia de adepa es obligatoria por ley"));
  const v = libraryVersion([{ id: "a", chunk_count: 9 }]);
  assert.equal(cacheKey("¿Qué es ADEPA?", "es", v), cacheKey("que es adepa", "es", v));
  assert.notEqual(cacheKey("¿Qué es ADEPA?", "es", v), cacheKey("¿Qué es ADEPA?", "pt", v));
});

test("si cambia la Biblioteca, la respuesta guardada deja de valer", () => {
  const v1 = libraryVersion([{ id: "a", chunk_count: 9 }, { id: "b", chunk_count: 72 }]);
  const v2 = libraryVersion([{ id: "a", chunk_count: 9 }, { id: "b", chunk_count: 72 }, { id: "c", chunk_count: 938 }]);
  assert.notEqual(v1, v2);
  assert.equal(v1, libraryVersion([{ id: "b", chunk_count: 72 }, { id: "a", chunk_count: 9 }]));
});

test("guarda y recupera en memoria; ANSWER_CACHE_HOURS=0 la desactiva", async () => {
  const saved = { ...process.env };
  delete process.env.SUPABASE_URL;
  _resetAnswerCache();
  const key = cacheKey("pregunta de prueba", "es", "v");
  assert.equal(await getCached(key), null);
  await putCached(key, { answer: "Respuesta", sources: [] });
  assert.equal((await getCached(key)).answer, "Respuesta");
  process.env.ANSWER_CACHE_HOURS = "0";
  assert.equal(await getCached(key), null);
  process.env = saved;
  _resetAnswerCache();
});
