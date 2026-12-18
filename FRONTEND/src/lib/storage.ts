// Acceso seguro a localStorage / sessionStorage (puede fallar en modo privado).
import type { Chat } from "./types";

function make(store: () => Storage) {
  return {
    get(key: string): string | null {
      try {
        return store().getItem(key);
      } catch {
        return null;
      }
    },
    set(key: string, value: string) {
      try {
        store().setItem(key, value);
      } catch {
        /* sin almacenamiento: la app sigue funcionando */
      }
    },
    remove(key: string) {
      try {
        store().removeItem(key);
      } catch {
        /* nada */
      }
    },
  };
}

export const local = make(() => window.localStorage);
export const session = make(() => window.sessionStorage);

export function getJSON<T>(key: string, fallback: T): T {
  const raw = local.get(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
export const setJSON = (key: string, value: unknown) => local.set(key, JSON.stringify(value));

export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });

export function clientId(): string {
  let id = local.get("aria.client");
  if (!id) {
    id = uid();
    local.set("aria.client", id);
  }
  return id;
}

// Historial separado por usuario
const chatsKey = (userId: string) => `aria.chats.v2.${userId}`;
export const loadChats = (userId: string) => getJSON<Chat[]>(chatsKey(userId), []);
export const saveChats = (userId: string, chats: Chat[]) => setJSON(chatsKey(userId), chats.slice(0, 40));
