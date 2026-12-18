// Salas de trabajo en línea: permisos por rol y ocultación del enlace de invitación
import { test } from "node:test";
import assert from "node:assert/strict";
import { can, shapeSync, ROLES } from "../netlify/functions/rooms.mjs";

test("permisos de las salas por rol", () => {
  assert.deepEqual(ROLES, ["propietario", "editor", "redactor", "lector"]);
  assert.equal(can("propietario", "manage"), true);
  assert.equal(can("editor", "manage"), false);
  assert.equal(can("editor", "invite"), true);
  assert.equal(can("redactor", "invite"), false);
  assert.equal(can("redactor", "edit"), true);
  assert.equal(can("lector", "edit"), false);
  assert.equal(can(undefined, "edit"), false);
});

test("el enlace de invitación solo lo ven propietario y editor", () => {
  const data = { room: { id: "r", name: "Sala", invite_code: "abc" }, me: { role: "redactor" } };
  assert.equal(shapeSync(data).room.invite_code, null);
  assert.equal(data.room.invite_code, "abc"); // no modifica el original
  assert.equal(shapeSync({ ...data, me: { role: "editor" } }).room.invite_code, "abc");
  assert.deepEqual(shapeSync({ error: "x" }), { error: "x" });
});

test("si falta salas.sql se reconoce el error de Supabase", async () => {
  const { missingSetup } = await import("../netlify/functions/rooms.mjs");
  assert.equal(missingSetup(new Error("Supabase: Could not find the function public.my_rooms(p_user) in the schema cache")), true);
  assert.equal(missingSetup(new Error('Supabase: relation "public.room_events" does not exist')), true);
  assert.equal(missingSetup(new Error("Supabase: timeout")), false);
});
