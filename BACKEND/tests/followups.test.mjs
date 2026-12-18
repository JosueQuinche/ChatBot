// La línea «[[SIGUE]] …» no se muestra al periodista: se convierte en botones de seguimiento.
import { test } from "node:test";
import assert from "node:assert/strict";
import { visibleText, parseFollowups } from "../netlify/functions/chat.mjs";

test("oculta la línea de seguimiento, también mientras llega a trozos", () => {
  const full = "**En breve:** no sin consentimiento [1].\n\n[[SIGUE]] ¿Y si es hijo de un político? | ¿Qué dice la ley de Ecuador? | ¿Puedo difuminar el rostro?";
  let shown = "";
  for (let i = 1; i <= full.length; i++) {
    const v = visibleText(full.slice(0, i), false);
    assert.ok(!v.includes("[["), `fragmento ${i} muestra el marcador`);
    assert.ok(v.startsWith(shown.slice(0, v.length)) || v.length >= shown.length);
    shown = v;
  }
  assert.equal(visibleText(full, true), "**En breve:** no sin consentimiento [1].");
  assert.deepEqual(parseFollowups(full), ["¿Y si es hijo de un político?", "¿Qué dice la ley de Ecuador?", "¿Puedo difuminar el rostro?"]);
});

test("sin línea de seguimiento: el texto queda intacto y no hay botones", () => {
  assert.equal(visibleText("Respuesta con cita [2]", true), "Respuesta con cita [2]");
  assert.deepEqual(parseFollowups("Respuesta con cita [2]"), []);
});
