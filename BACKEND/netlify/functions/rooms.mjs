// Salas de redacción en línea: un equipo trabaja sobre un caso con chat (y ARIA dentro),
// borrador compartido por párrafos, comentarios y tareas; se ve quién está conectado.
//
//   GET  ?list=1                         → mis salas (conectados, no leídos, último mensaje)
//   GET  ?invite=CODIGO                  → vista previa de una invitación
//   GET  ?room=ID&since=ISO&focus=…&typing=1 → sincronización (solo lo que cambió)
//   POST { action, room, … }             → create | join | rename | invite_regen | add_email | role |
//                                          remove | delete | message | block_add | block_save |
//                                          block_delete | block_move | comment_add | comment_resolve |
//                                          comment_delete | task_add | task_update | task_delete
//
// Las respuestas de ARIA dentro de la sala las escribe /api/chat (con room_id) en room_events.
import crypto from "node:crypto";
import { requireUser } from "../../lib/auth.mjs";
import { handler, readJson, json, clampStr, HttpError } from "../../lib/http.mjs";
import { insert, select, update, remove, rpc } from "../../lib/supabase.mjs";
import { redactSensitive, enforceRate, logAccess } from "../../lib/security.mjs";

const UUID = /^[0-9a-f-]{36}$/i;
const CODE = /^[A-Za-z0-9_-]{10,40}$/;
export const ROLES = ["propietario", "editor", "redactor", "lector"];
const COLORS = ["#0b8aa6", "#e8590c", "#7048e8", "#2f9e44", "#d6336c", "#1c7ed6", "#f08c00", "#5c940d", "#ae3ec9", "#c92a2a"];
const BLOCK_KINDS = ["h", "p", "cita", "lista"];
const TASK_STATUS = ["pendiente", "en_curso", "hecho"];

const newCode = () => crypto.randomBytes(12).toString("base64url");
const nameOf = (s) => s.name || s.email;

/** Qué puede hacer cada rol. */
export function can(role, what) {
  const r = ROLES.indexOf(role);
  if (r < 0) return false;
  switch (what) {
    case "manage": // cambiar roles, regenerar el enlace, borrar la sala
      return role === "propietario";
    case "invite": // ver el enlace e invitar por correo, renombrar
      return r <= 1;
    case "edit": // borrador y tareas
      return r <= 2;
    default: // chatear y comentar
      return true;
  }
}

export async function membership(roomId, userId) {
  if (!UUID.test(roomId || "")) throw new HttpError(400, "Sala no válida.");
  const [m] = await select("room_members", `select=*&room_id=eq.${roomId}&user_id=eq.${encodeURIComponent(userId)}`);
  if (!m) throw new HttpError(403, "No eres miembro de esta sala (pide el enlace de invitación).");
  return m;
}

function need(m, what) {
  if (!can(m.role, what)) {
    const msg = {
      manage: "Solo la persona propietaria de la sala puede hacer esto.",
      invite: "Solo la persona propietaria o un editor pueden invitar o renombrar la sala.",
      edit: "Tu rol en esta sala es de lectura: puedes comentar y chatear, pero no editar.",
    }[what];
    throw new HttpError(403, msg || "No tienes permiso.");
  }
}

const system = (room, s, body, data = {}) =>
  insert("room_events", [{ room_id: room, kind: "sistema", author_id: s.sub, author_name: nameOf(s), body, data, status: "ok" }], { returning: false });

async function addMember(room, user, role) {
  const members = await select("room_members", `select=user_id,color&room_id=eq.${room}`);
  if (members.some((x) => x.user_id === user.id)) return false;
  const used = new Set(members.map((x) => x.color));
  const color = COLORS.find((c) => !used.has(c)) || COLORS[members.length % COLORS.length];
  await insert("room_members", [{ room_id: room, user_id: user.id, name: clampStr(user.name, 80) || user.email, email: user.email || null, avatar_url: user.avatar_url || null, role, color }], { returning: false });
  return true;
}

/** Datos de la sincronización según el rol: el enlace de invitación solo lo ven quienes pueden invitar. */
export function shapeSync(data) {
  if (!data || data.error) return data;
  const out = { ...data };
  if (out.room && !can(out.me?.role, "invite")) out.room = { ...out.room, invite_code: null };
  return out;
}

async function blockPositions(room) {
  return select("room_blocks", `select=id,position&room_id=eq.${room}&deleted=eq.false&order=position.asc`);
}

/** Si falta ejecutar salas.sql en Supabase, explica qué hacer en vez de mostrar el error técnico. */
export function missingSetup(err) {
  const m = String(err?.message || "");
  return /schema cache|does not exist|Could not find the (function|table)/i.test(m) && /room|my_rooms/i.test(m);
}

export default handler(async (req) => {
  try {
    return await route(req);
  } catch (err) {
    if (missingSetup(err)) throw new HttpError(503, "Falta activar las salas en la base de datos: ejecuta una vez BACKEND/supabase/salas.sql en Supabase → SQL Editor y recarga la página.");
    throw err;
  }
});

async function route(req) {
  const s = requireUser(req);
  const url = new URL(req.url);

  if (req.method === "GET") {
    if (url.searchParams.get("list")) return json({ rooms: (await rpc("my_rooms", { p_user: s.sub })) || [] });

    const invite = url.searchParams.get("invite");
    if (invite) {
      if (!CODE.test(invite)) throw new HttpError(400, "Enlace de invitación no válido.");
      const [r] = await select("rooms", `select=id,name,description,owner_id&invite_code=eq.${invite}`);
      if (!r) throw new HttpError(404, "Esta invitación ya no es válida (quizá la renovaron). Pide un enlace nuevo.");
      const members = await select("room_members", `select=user_id,name,role&room_id=eq.${r.id}`);
      const owner = members.find((m) => m.role === "propietario");
      return json({ room: { id: r.id, name: r.name, description: r.description, members: members.length, owner: owner?.name || null, joined: members.some((m) => m.user_id === s.sub) } });
    }

    const room = url.searchParams.get("room");
    if (!UUID.test(room || "")) throw new HttpError(400, "Sala no válida.");
    const since = url.searchParams.get("since");
    const focus = clampStr(url.searchParams.get("focus"), 60) || null;
    const data = await rpc("room_sync", {
      p_room: room,
      p_user: s.sub,
      p_since: since && !Number.isNaN(Date.parse(since)) ? new Date(Date.parse(since) - 3000).toISOString() : null,
      p_focus: focus,
      p_typing: url.searchParams.get("typing") === "1",
    });
    if (data?.error === "not_member") throw new HttpError(403, "No eres miembro de esta sala (pide el enlace de invitación).");
    return json(shapeSync(data));
  }

  if (req.method !== "POST") throw new HttpError(405, "Método no permitido");
  const b = await readJson(req, 120_000);
  const action = String(b.action || "");

  // ------------------------------- salas -------------------------------
  if (action === "create") {
    await enforceRate(req, s, "room");
    const name = redactSensitive(clampStr(b.name, 80).trim()).text;
    if (name.length < 3) throw new HttpError(400, "Ponle un nombre a la sala (al menos 3 letras).");
    const [r] = await insert("rooms", [{ name, description: redactSensitive(clampStr(b.description, 300)).text, owner_id: s.sub, invite_code: newCode() }]);
    await addMember(r.id, { id: s.sub, name: s.name, email: s.email, avatar_url: s.avatar_url }, "propietario");
    await insert("room_blocks", [
      { room_id: r.id, position: 1, kind: "h", body: "", updated_by: nameOf(s) },
      { room_id: r.id, position: 2, kind: "p", body: "", updated_by: nameOf(s) },
    ], { returning: false });
    await system(r.id, s, "created");
    await logAccess(req, { user_id: s.sub, email: s.email, action: "room", detail: `crear: ${name}` });
    return json({ room: { id: r.id, name: r.name } }, 201);
  }

  if (action === "join") {
    if (!CODE.test(b.code || "")) throw new HttpError(400, "Enlace de invitación no válido.");
    const [r] = await select("rooms", `select=id,name&invite_code=eq.${b.code}`);
    if (!r) throw new HttpError(404, "Esta invitación ya no es válida (quizá la renovaron). Pide un enlace nuevo.");
    const added = await addMember(r.id, { id: s.sub, name: s.name, email: s.email, avatar_url: s.avatar_url }, "redactor");
    if (added) await system(r.id, s, "joined");
    return json({ room: r });
  }

  const room = b.room;
  const m = await membership(room, s.sub);

  if (action === "rename") {
    need(m, "invite");
    const name = redactSensitive(clampStr(b.name, 80).trim()).text;
    if (name.length < 3) throw new HttpError(400, "El nombre es demasiado corto.");
    await update("rooms", `id=eq.${room}`, { name, description: redactSensitive(clampStr(b.description, 300)).text });
    await system(room, s, "renamed", { name });
    return json({ ok: true });
  }
  if (action === "invite_regen") {
    need(m, "manage");
    const code = newCode();
    await update("rooms", `id=eq.${room}`, { invite_code: code });
    return json({ invite_code: code });
  }
  if (action === "add_email") {
    need(m, "invite");
    const email = clampStr(b.email, 160).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Escribe un correo válido.");
    const [u] = await select("users", `select=id,name,email,avatar_url&email=eq.${encodeURIComponent(email)}`);
    if (!u) throw new HttpError(404, "Todavía no hay una cuenta de ARIA con ese correo. Envíale el enlace de invitación: al entrar con él se une a la sala.");
    const role = ROLES.includes(b.role) && b.role !== "propietario" ? b.role : "redactor";
    const added = await addMember(room, u, role);
    if (!added) throw new HttpError(409, "Esa persona ya es miembro de la sala.");
    await system(room, s, "added", { name: u.name || u.email, role });
    return json({ ok: true });
  }
  if (action === "role") {
    need(m, "manage");
    const role = ROLES.includes(b.role) && b.role !== "propietario" ? b.role : null;
    if (!role) throw new HttpError(400, "Rol no válido.");
    if (b.user_id === s.sub) throw new HttpError(400, "No puedes cambiar tu propio rol de propietario.");
    const [t] = await update("room_members", `room_id=eq.${room}&user_id=eq.${encodeURIComponent(b.user_id)}`, { role });
    if (!t) throw new HttpError(404, "Esa persona no está en la sala.");
    await system(room, s, "role", { name: t.name, role });
    return json({ ok: true });
  }
  if (action === "remove") {
    const self = !b.user_id || b.user_id === s.sub;
    if (!self) need(m, "manage");
    const target = self ? s.sub : String(b.user_id);
    if (self && m.role === "propietario") {
      // la sala pasa a la persona más antigua con más permisos; si no queda nadie, se borra
      const others = (await select("room_members", `select=user_id,name,role,joined_at&room_id=eq.${room}&order=joined_at.asc`)).filter((x) => x.user_id !== s.sub);
      if (!others.length) {
        await remove("rooms", `id=eq.${room}`);
        return json({ ok: true, deleted: true });
      }
      const heir = others.find((x) => x.role === "editor") || others[0];
      await update("room_members", `room_id=eq.${room}&user_id=eq.${encodeURIComponent(heir.user_id)}`, { role: "propietario" });
      await update("rooms", `id=eq.${room}`, { owner_id: heir.user_id });
    }
    const [gone] = await select("room_members", `select=name&room_id=eq.${room}&user_id=eq.${encodeURIComponent(target)}`);
    if (!gone) throw new HttpError(404, "Esa persona no está en la sala.");
    await remove("room_members", `room_id=eq.${room}&user_id=eq.${encodeURIComponent(target)}`);
    await system(room, s, self ? "left" : "removed", { name: gone.name });
    return json({ ok: true });
  }
  if (action === "delete") {
    need(m, "manage");
    await remove("rooms", `id=eq.${room}`);
    await logAccess(req, { user_id: s.sub, email: s.email, action: "room", detail: "borrar sala" });
    return json({ ok: true });
  }

  // ------------------------------- chat --------------------------------
  if (action === "message") {
    await enforceRate(req, s, "room");
    const body = redactSensitive(clampStr(b.body, 4000).trim());
    if (!body.text) throw new HttpError(400, "El mensaje está vacío.");
    const [ev] = await insert("room_events", [{ room_id: room, kind: "mensaje", author_id: s.sub, author_name: nameOf(s), body: body.text, data: { redacted: body.total, lang: ["es", "pt", "en"].includes(b.lang) ? b.lang : null }, status: "ok" }]);
    return json({ event: ev }, 201);
  }

  // ----------------------------- borrador ------------------------------
  if (action === "block_add") {
    need(m, "edit");
    const list = await blockPositions(room);
    if (list.length >= 400) throw new HttpError(400, "El borrador ya es muy largo (400 párrafos).");
    const i = b.after ? list.findIndex((x) => x.id === b.after) : list.length - 1;
    const prev = i >= 0 ? list[i].position : 0;
    const next = i >= 0 && list[i + 1] ? list[i + 1].position : prev + 2;
    const bodies = (Array.isArray(b.bodies) ? b.bodies : [b.body]).slice(0, 60);
    const kinds = Array.isArray(b.kinds) ? b.kinds : [];
    const step = (next - prev) / (bodies.length + 1);
    const rows = bodies.map((text, k) => ({
      room_id: room,
      position: prev + step * (k + 1),
      kind: BLOCK_KINDS.includes(kinds[k] || b.kind) ? kinds[k] || b.kind : "p",
      body: clampStr(text, 8000),
      updated_by: nameOf(s),
    }));
    const created = await insert("room_blocks", rows);
    return json({ blocks: created }, 201);
  }
  if (action === "block_save") {
    need(m, "edit");
    if (!UUID.test(b.block || "")) throw new HttpError(400, "Párrafo no válido.");
    const [cur] = await select("room_blocks", `select=*&id=eq.${b.block}&room_id=eq.${room}`);
    if (!cur || cur.deleted) throw new HttpError(404, "Ese párrafo ya no existe (alguien lo borró).");
    if (cur.lock_by && cur.lock_by !== s.sub && cur.lock_until && Date.parse(cur.lock_until) > Date.now())
      throw new HttpError(423, `${cur.lock_name || "Otra persona"} está editando este párrafo.`);
    const values = { body: clampStr(b.body, 8000), version: cur.version + 1, updated_by: nameOf(s), lock_by: s.sub, lock_name: nameOf(s), lock_until: new Date(Date.now() + 12_000).toISOString() };
    if (BLOCK_KINDS.includes(b.kind)) values.kind = b.kind;
    const [saved] = await update("room_blocks", `id=eq.${b.block}&room_id=eq.${room}&version=eq.${Number(b.version) || 0}`, values);
    if (!saved) {
      // alguien guardó antes: se devuelve la versión actual para no pisar su trabajo
      const err = new HttpError(409, "Otra persona cambió este párrafo; se cargó su versión.");
      err.extra = { block: cur };
      throw err;
    }
    return json({ block: saved });
  }
  if (action === "block_delete") {
    need(m, "edit");
    const [cur] = await select("room_blocks", `select=id,lock_by,lock_name,lock_until&id=eq.${b.block}&room_id=eq.${room}`);
    if (!cur) throw new HttpError(404, "Ese párrafo ya no existe.");
    if (cur.lock_by && cur.lock_by !== s.sub && cur.lock_until && Date.parse(cur.lock_until) > Date.now())
      throw new HttpError(423, `${cur.lock_name || "Otra persona"} está editando este párrafo.`);
    await update("room_blocks", `id=eq.${b.block}&room_id=eq.${room}`, { deleted: true, updated_by: nameOf(s) });
    return json({ ok: true });
  }
  if (action === "block_move") {
    need(m, "edit");
    const list = await blockPositions(room);
    const i = list.findIndex((x) => x.id === b.block);
    const j = b.dir === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= list.length) return json({ ok: true });
    await update("room_blocks", `id=eq.${list[i].id}`, { position: list[j].position });
    await update("room_blocks", `id=eq.${list[j].id}`, { position: list[i].position });
    return json({ ok: true });
  }

  // ---------------------------- comentarios ----------------------------
  if (action === "comment_add") {
    const body = redactSensitive(clampStr(b.body, 2000).trim()).text;
    if (!body) throw new HttpError(400, "El comentario está vacío.");
    const [c] = await insert("room_comments", [{ room_id: room, block_id: UUID.test(b.block || "") ? b.block : null, author_id: s.sub, author_name: nameOf(s), body }]);
    return json({ comment: c }, 201);
  }
  if (action === "comment_resolve" || action === "comment_delete") {
    const [c] = await select("room_comments", `select=id,author_id&id=eq.${Number(b.comment) || 0}&room_id=eq.${room}`);
    if (!c) throw new HttpError(404, "Ese comentario ya no existe.");
    if (action === "comment_delete" && c.author_id !== s.sub && !can(m.role, "invite")) throw new HttpError(403, "Solo quien escribió el comentario (o un editor) puede borrarlo.");
    await update("room_comments", `id=eq.${c.id}`, action === "comment_delete" ? { deleted: true } : { resolved: b.resolved !== false });
    return json({ ok: true });
  }

  // ------------------------------ tareas -------------------------------
  if (action === "task_add") {
    need(m, "edit");
    const title = redactSensitive(clampStr(b.title, 200).trim()).text;
    if (!title) throw new HttpError(400, "Escribe la tarea.");
    const [t] = await insert("room_tasks", [{ room_id: room, title, status: "pendiente", position: Date.now() / 1000, created_by: nameOf(s) }]);
    return json({ task: t }, 201);
  }
  if (action === "task_update") {
    need(m, "edit");
    const values = {};
    if (typeof b.title === "string") values.title = redactSensitive(clampStr(b.title, 200)).text;
    if (TASK_STATUS.includes(b.status)) values.status = b.status;
    if (b.due !== undefined) values.due = /^\d{4}-\d{2}-\d{2}$/.test(b.due || "") ? b.due : null;
    if (b.assignee_id !== undefined) {
      if (!b.assignee_id) Object.assign(values, { assignee_id: null, assignee_name: null });
      else {
        const [a] = await select("room_members", `select=user_id,name&room_id=eq.${room}&user_id=eq.${encodeURIComponent(b.assignee_id)}`);
        if (!a) throw new HttpError(400, "Esa persona no está en la sala.");
        Object.assign(values, { assignee_id: a.user_id, assignee_name: a.name });
      }
    }
    const [t] = await update("room_tasks", `id=eq.${b.task}&room_id=eq.${room}`, values);
    if (!t) throw new HttpError(404, "Esa tarea ya no existe.");
    return json({ task: t });
  }
  if (action === "task_delete") {
    need(m, "edit");
    await update("room_tasks", `id=eq.${b.task}&room_id=eq.${room}`, { deleted: true });
    return json({ ok: true });
  }

  throw new HttpError(400, "Acción desconocida");
}

export const config = { path: "/api/rooms" };
