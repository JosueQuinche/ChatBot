// Almacén de conversaciones (localStorage) compartido por el chat, la barra lateral y el informe.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Chat, Engine } from "./types";
import { loadChats, saveChats, uid } from "./storage";
import { useAuth } from "./auth";

interface ChatStore {
  chats: Chat[];
  activeId: string | null;
  setActiveId: (id: string | null) => void;
  create: (engine: Engine, title: string) => Chat;
  update: (id: string, fn: (c: Chat) => Chat) => void;
  remove: (id: string) => void;
}

const Ctx = createContext<ChatStore | null>(null);

export function ChatProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id || "anon";
  const [chats, setChats] = useState<Chat[]>(() => loadChats(userId));
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    // no se guardan mensajes a medio generar
    saveChats(userId, chats.map((c) => ({ ...c, messages: c.messages.map((m) => ({ ...m, pending: false })) })));
  }, [chats, userId]);

  const create = useCallback((engine: Engine, title: string) => {
    const chat: Chat = { id: uid(), title: title.slice(0, 70), engine, messages: [], updatedAt: Date.now() };
    setChats((cs) => [chat, ...cs]);
    setActiveId(chat.id);
    return chat;
  }, []);

  const update = useCallback((id: string, fn: (c: Chat) => Chat) => {
    setChats((cs) => {
      const next = cs.map((c) => (c.id === id ? { ...fn(c), updatedAt: Date.now() } : c));
      return next.sort((a, b) => b.updatedAt - a.updatedAt);
    });
  }, []);

  const remove = useCallback((id: string) => {
    setChats((cs) => cs.filter((c) => c.id !== id));
    setActiveId((a) => (a === id ? null : a));
  }, []);

  const value = useMemo(() => ({ chats, activeId, setActiveId, create, update, remove }), [chats, activeId, create, update, remove]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useChats() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useChats fuera de ChatProvider");
  return v;
}
