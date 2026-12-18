// Uso diario de consultas (indicador circular). El servidor manda el estado al
// abrir el chat (/api/usage) y después de cada respuesta (evento done/error).
import { useEffect, useState } from "react";

export interface Usage {
  used: number;
  limit: number;
  percent: number;
  reset_at: string;
  day_reset_at?: string;
  time_zone?: string;
  exhausted: "user" | "plan" | null;
}

const EVENT = "aria:usage";
let last: Usage | null = null;

export function publishUsage(u: unknown) {
  if (!u || typeof u !== "object" || typeof (u as Usage).used !== "number") return;
  last = u as Usage;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: last }));
}

/** Estado de uso; `load` lo pide al servidor al montar. */
export function useUsage(load: () => Promise<Usage>) {
  const [usage, setUsage] = useState<Usage | null>(last);
  useEffect(() => {
    const on = (e: Event) => setUsage((e as CustomEvent<Usage>).detail);
    window.addEventListener(EVENT, on);
    load().then(publishUsage).catch(() => undefined);
    return () => window.removeEventListener(EVENT, on);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // pasado el reinicio, se vuelve a consultar
  useEffect(() => {
    if (!usage?.reset_at) return;
    const ms = Date.parse(usage.reset_at) - Date.now();
    if (!(ms > 0) || ms > 2 ** 31 - 1) return;
    const id = window.setTimeout(() => load().then(publishUsage).catch(() => undefined), ms + 2000);
    return () => window.clearTimeout(id);
  }, [usage?.reset_at]); // eslint-disable-line react-hooks/exhaustive-deps
  return usage;
}

/** «martes, 17 de diciembre de 2026, 00:00 (hora de Ecuador)» en el idioma y la zona de la persona. */
export function formatReset(iso: string, lang: string) {
  const locale = lang === "pt" ? "pt-BR" : lang === "en" ? "en-US" : "es-EC";
  try {
    return new Intl.DateTimeFormat(locale, {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZoneName: "short",
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}
