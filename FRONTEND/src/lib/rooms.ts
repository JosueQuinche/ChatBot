// Salas de redacción en línea: llamadas a /api/rooms y sincronización en vivo.
// La sala se mantiene al día pidiendo cada 1,5 s solo lo que cambió desde la última vez
// (mensajes, párrafos, comentarios, tareas y quién está conectado). Si la pestaña está oculta
// se espacia a 10 s; tras cada cambio propio se sincroniza al instante.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { API_BASE } from "./api";
import { local } from "./storage";

export type RoomRole = "propietario" | "editor" | "redactor" | "lector";
export interface RoomInfo { id: string; name: string; description: string; owner_id: string; invite_code: string | null; created_at: string }
export interface Member {
  user_id: string; name: string; email: string | null; avatar_url: string | null; role: RoomRole; color: string;
  joined_at: string; last_seen: string | null; typing_until: string | null; focus: string | null; online: boolean;
}
export interface RoomEvent {
  id: number; kind: "mensaje" | "aria" | "sistema"; author_id: string | null; author_name: string | null;
  body: string; data: Record<string, any>; status: "ok" | "pendiente" | "error"; created_at: string; updated_at: string;
}
export interface Block {
  id: string; position: number; kind: "h" | "p" | "cita" | "lista"; body: string; version: number; updated_by: string | null;
  lock_by: string | null; lock_name: string | null; lock_until: string | null; deleted: boolean; updated_at: string;
}
export interface RoomComment { id: number; block_id: string | null; author_id: string; author_name: string; body: string; resolved: boolean; deleted: boolean; created_at: string }
export interface Task {
  id: string; title: string; assignee_id: string | null; assignee_name: string | null; status: "pendiente" | "en_curso" | "hecho";
  due: string | null; position: number; created_by: string | null; deleted: boolean; created_at: string;
}
export interface RoomSummary {
  id: string; name: string; description: string; role: RoomRole; members: number; online: number; unread: number;
  last_activity: string; faces: { name: string; avatar_url: string | null; color: string; online: boolean }[];
  last: { kind: string; author: string; body: string; at: string } | null;
}

class RoomError extends Error {
  status: number;
  data: any;
  constructor(message: string, status: number, data: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const token = local.get("aria.token");
  const res = await fetch(API_BASE + path, {
    method: body ? "POST" : "GET",
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) window.dispatchEvent(new Event("aria:unauthorized"));
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new RoomError(data.error || `HTTP ${res.status}`, res.status, data);
  return data as T;
}

export const listRooms = () => call<{ rooms: RoomSummary[] }>("/api/rooms?list=1").then((r) => r.rooms);
export const previewInvite = (code: string) => call<{ room: { id: string; name: string; description: string; members: number; owner: string | null; joined: boolean } }>(`/api/rooms?invite=${encodeURIComponent(code)}`).then((r) => r.room);
export const roomAction = <T = any>(action: string, payload: Record<string, unknown> = {}) => call<T>("/api/rooms", { action, ...payload });

/** Enlace de invitación que se comparte con el equipo. */
export const inviteLink = (code: string) => `${window.location.origin}${window.location.pathname}#/redaccion/unirse/${code}`;

const byId = <T extends { id: string | number }>(list: T[]) => new Map(list.map((x) => [String(x.id), x]));

/**
 * Sala en vivo. `focus` = qué está editando la persona («block:<id>») y `typing` = si escribe
 * en el chat: se envían en cada sincronización para que los demás lo vean.
 */
export function useRoom(roomId: string) {
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [me, setMe] = useState<{ user_id: string; role: RoomRole; color: string } | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [events, setEvents] = useState<Map<string, RoomEvent>>(new Map());
  const [blocks, setBlocks] = useState<Map<string, Block>>(new Map());
  const [comments, setComments] = useState<Map<string, RoomComment>>(new Map());
  const [tasks, setTasks] = useState<Map<string, Task>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const since = useRef<string | null>(null);
  const skew = useRef(0); // diferencia entre el reloj del servidor y el de este equipo
  const focus = useRef<string | null>(null);
  const typing = useRef(false);
  const timer = useRef<number | null>(null);
  const busy = useRef(false);
  const again = useRef(false);
  const alive = useRef(true);

  const sync = useCallback(async () => {
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      const q = new URLSearchParams({ room: roomId });
      if (since.current) q.set("since", since.current);
      if (focus.current) q.set("focus", focus.current);
      if (typing.current) q.set("typing", "1");
      const d = await call<any>(`/api/rooms?${q}`);
      if (!alive.current) return;
      skew.current = Date.parse(d.now) - Date.now();
      since.current = d.now;
      setRoom(d.room);
      setMe(d.me);
      setMembers(d.members || []);
      const merge = <T extends { id: string | number }>(set: (fn: (m: Map<string, T>) => Map<string, T>) => void, list: T[]) => {
        if (!list?.length) return;
        set((prev) => {
          const next = new Map(prev);
          for (const [k, v] of byId(list)) next.set(k, v);
          return next;
        });
      };
      merge(setEvents, d.events);
      merge(setBlocks, d.blocks);
      merge(setComments, d.comments);
      merge(setTasks, d.tasks);
      setError(null);
      setOnline(true);
      setLoaded(true);
    } catch (e) {
      if (!alive.current) return;
      const err = e as RoomError;
      if (err.status === 403 || err.status === 400 || err.status === 404) setError(err.message);
      else setOnline(false);
    } finally {
      busy.current = false;
      if (again.current) {
        again.current = false;
        void sync();
      }
    }
  }, [roomId]);

  // Bucle de sincronización: 1,5 s con la pestaña visible, 10 s oculta
  useEffect(() => {
    alive.current = true;
    since.current = null;
    setEvents(new Map());
    setBlocks(new Map());
    setComments(new Map());
    setTasks(new Map());
    setLoaded(false);
    const loop = async () => {
      await sync();
      if (!alive.current) return;
      timer.current = window.setTimeout(loop, document.hidden ? 10_000 : 1500);
    };
    void loop();
    const onVis = () => {
      if (!document.hidden) void sync();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive.current = false;
      if (timer.current) window.clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [roomId, sync]);

  /** Acción sobre la sala y sincronización inmediata para ver el resultado. */
  const act = useCallback(
    async <T = any>(action: string, payload: Record<string, unknown> = {}) => {
      const r = await roomAction<T>(action, { room: roomId, ...payload });
      void sync();
      return r;
    },
    [roomId, sync],
  );

  const setFocus = useCallback(
    (f: string | null) => {
      if (focus.current === f) return;
      focus.current = f;
      void sync(); // el bloqueo del párrafo se pide al momento
    },
    [sync],
  );
  const setTyping = useCallback((v: boolean) => {
    typing.current = v;
  }, []);
  const putBlock = useCallback((b: Block) => setBlocks((prev) => new Map(prev).set(b.id, b)), []);
  const putTask = useCallback((t: Task) => setTasks((prev) => new Map(prev).set(t.id, t)), []);
  const putEvent = useCallback((e: RoomEvent) => setEvents((prev) => new Map(prev).set(String(e.id), e)), []);

  const serverNow = () => Date.now() + skew.current;

  const sorted = useMemo(
    () => ({
      events: [...events.values()].sort((a, b) => a.id - b.id),
      blocks: [...blocks.values()].filter((b) => !b.deleted).sort((a, b) => a.position - b.position),
      comments: [...comments.values()].filter((c) => !c.deleted).sort((a, b) => a.id - b.id),
      tasks: [...tasks.values()].filter((t) => !t.deleted).sort((a, b) => a.position - b.position),
    }),
    [events, blocks, comments, tasks],
  );

  return { room, me, members, ...sorted, error, online, loaded, act, sync, setFocus, setTyping, putBlock, putEvent, putTask, serverNow };
}

export { RoomError };
