// Pruebas de seguridad: datos sensibles y cadena de integridad del registro de decisiones.
import { test } from "node:test";
import assert from "node:assert/strict";
import { redactSensitive, findSensitive } from "../lib/security.mjs";
import { recordHash, verifyChain } from "../netlify/functions/decisions.mjs";

test("oculta datos sensibles válidos y respeta cifras y números de ley", () => {
  const a = redactSensitive("Escríbeme a ana@x.com o al +593 99 123 4567; DNI 30.123.456; CPF 529.982.247-25");
  assert.equal(a.total, 4);
  assert.doesNotMatch(a.text, /ana@x\.com|30\.123\.456|529\.982/);
  const b = redactSensitive("La Ley 26.522 de 2009, 10.000.000 de dólares en 2024-2025, artículo 19");
  assert.equal(b.total, 0);
  assert.deepEqual(findSensitive("cédula 1710034065").map((x) => x.kind), ["id"]);
});

test("la cadena de hashes del registro de decisiones detecta alteraciones", () => {
  const mk = (id, prev, extra = {}) => {
    const r = {
      id, user_id: "u", user_name: "Ana", role: "editor", chat_id: "c", title: "t", question: "q", decision: "publicar",
      rationale: "porque sí", measures: "", sources: [], created_at: `2026-11-2${id}T10:00:00.000Z`, prev_hash: prev, ...extra,
    };
    r.hash = recordHash(r, prev);
    return r;
  };
  const r1 = mk(1, "");
  const r2 = mk(2, r1.hash);
  const r3 = mk(3, r2.hash);
  assert.ok([...verifyChain([r1, r2, r3]).values()].every(Boolean));
  const v = verifyChain([r1, { ...r2, decision: "no_publicar" }, r3]);
  assert.equal(v.get(1), true);
  assert.equal(v.get(2), false);
  assert.equal(v.get(3), false, "todo lo posterior queda marcado");
});
