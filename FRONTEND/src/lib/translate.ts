// Traducción del contenido al idioma elegido en la interfaz (ES · PT · EN):
// respuestas del chat, historial, títulos de la Biblioteca y de la Sala de redacción.
// · Lo que ya está en el idioma elegido no se envía.
// · Las peticiones se agrupan (un solo envío para todos los títulos de una pantalla).
// · Cada traducción se guarda en este navegador: cambiar de idioma otra vez no gasta cuota.
// · Las citas textuales de los documentos («…») se conservan en su idioma original.
import { useEffect, useRef, useState, type RefObject } from "react";
import { useApp } from "./app";
import { runTool } from "./api";
import { getJSON, local } from "./storage";
import type { Lang } from "./types";

export type Fmt = "plain" | "md";
// v2: se descartan las traducciones guardadas antes de comprobar que el modelo sí tradujo
const STORE = "aria.tr.v2";
const MAX_ENTRIES = 3000;
const EVENT = "aria:translated";
const MAX_ACTIVE = 6; // peticiones de traducción a la vez (los trozos de una respuesta van en paralelo)
const CHUNK = 1400; // tamaño de cada trozo de una respuesta: el primero aparece en cuanto llega

type Item = { key: string; text: string; lang: Lang; fmt: Fmt };
const cache: Record<string, string> = getJSON<Record<string, string>>(STORE, {});
local.remove("aria.tr.v1");
const inflight = new Set<string>();
const failed = new Set<string>();
/** Traducciones a medias (algún trozo no se pudo traducir): solo en memoria, para poder reintentar. */
const partial: Record<string, string> = {};
let queue: Item[] = [];
let timer: number | null = null;
const waiting: Item[][] = [];
let active = 0;

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36) + s.length.toString(36);
}
const keyOf = (text: string, lang: Lang, fmt: Fmt) => `${lang}:${fmt}:${hash(text)}`;

let persistTimer: number | null = null;
function persist() {
  if (persistTimer != null) return;
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    const keys = Object.keys(cache);
    if (keys.length > MAX_ENTRIES) for (const k of keys.slice(0, keys.length - MAX_ENTRIES)) delete cache[k];
    local.set(STORE, JSON.stringify(cache));
  }, 400);
}

// Un solo aviso de «hay traducciones nuevas» por fotograma (evita repintar 20 veces seguidas)
let emitQueued = false;
function emit() {
  if (emitQueued) return;
  emitQueued = true;
  requestAnimationFrame(() => {
    emitQueued = false;
    window.dispatchEvent(new Event(EVENT));
  });
}

/** Parte un markdown en trozos, solo entre párrafos (o entre líneas si un párrafo es enorme). */
const splitCache = new Map<string, string[]>();
export function splitMarkdown(text: string, max = CHUNK): string[] {
  const hit = splitCache.get(text);
  if (hit) return hit;
  const pieces: string[] = [];
  for (const b of String(text).split(/\n{2,}/)) {
    if (b.length <= max) {
      pieces.push(b);
      continue;
    }
    let cur = "";
    for (const line of b.split("\n")) {
      if (cur && cur.length + line.length + 1 > max) {
        pieces.push(cur);
        cur = line;
      } else cur = cur ? `${cur}\n${line}` : line;
    }
    if (cur) pieces.push(cur);
  }
  const chunks: string[] = [];
  let cur = "";
  for (const p of pieces) {
    if (cur && cur.length + p.length + 2 > max) {
      chunks.push(cur);
      cur = p;
    } else cur = cur ? `${cur}\n\n${p}` : p;
  }
  if (cur.trim()) chunks.push(cur);
  if (splitCache.size > 300) splitCache.clear();
  splitCache.set(text, chunks);
  return chunks;
}

// ------------------------- detección de idioma -------------------------
const MARKERS: Record<Lang, string[]> = {
  es: ["el", "la", "los", "las", "del", "y", "en", "un", "una", "por", "para", "con", "es", "se", "puedo", "debo", "cómo", "qué", "periodista", "noticia", "pero", "sin", "sobre", "también", "ley", "datos", "protección", "ética", "código", "medios", "guía", "derecho", "puede", "si", "menor", "al", "lo", "muy", "hay", "consulta", "prueba", "según", "entre", "cuando", "donde", "tiene", "sus", "fue", "esta", "este", "cuál", "están", "periodismo", "sala", "redacción"],
  pt: ["o", "os", "do", "da", "dos", "das", "e", "em", "um", "uma", "com", "é", "não", "posso", "devo", "como", "jornalista", "notícia", "mas", "sem", "também", "você", "isso", "lei", "dados", "proteção", "ética", "código", "jornalistas", "pode", "se", "menor", "direito", "ao", "aos", "na", "nas", "pela", "pelo", "quando", "onde", "tem", "seu", "sua", "foi", "são", "está", "essa", "esse", "qual", "jornalismo", "redação", "consultar"],
  en: ["the", "of", "and", "in", "to", "is", "are", "can", "should", "i", "my", "how", "what", "journalist", "news", "with", "without", "for", "on", "about", "it", "this", "that", "law", "data", "protection", "ethics", "code", "media", "guide", "right", "if", "child"],
};
const HINTS: Record<Lang, RegExp> = { pt: /(ção|ções|ã|õ|lh|você|não)/i, es: /(ñ|¿|¡|ción|ciones)/i, en: /\b(the|should|what|which)\b/i };

/** Idioma probable de un texto; null si no se puede saber. */
export function detectLang(text: string): Lang | null {
  const words = String(text).toLowerCase().match(/[a-záéíóúñãõâêôçàü]+/g) || [];
  if (!words.length) return null;
  const score: Record<Lang, number> = { es: 0, pt: 0, en: 0 };
  for (const w of words) for (const l of ["es", "pt", "en"] as Lang[]) if (MARKERS[l].includes(w)) score[l] += 1;
  for (const l of ["es", "pt", "en"] as Lang[]) if (HINTS[l].test(text)) score[l] += 2;
  const best = (Object.entries(score) as [Lang, number][]).sort((a, b) => b[1] - a[1]);
  if (best[0][1] === 0 || best[0][1] === best[1][1]) return null;
  return best[0][0];
}

// ------------------------------ envío ------------------------------
function flush() {
  timer = null;
  const batch = queue;
  queue = [];
  const groups = new Map<string, Item[]>();
  for (const item of batch) {
    const g = `${item.lang}:${item.fmt}`;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(item);
  }
  for (const items of groups.values()) {
    // trozos de respuestas: uno por petición, en paralelo; títulos: en paquetes de hasta 25
    const size = items[0].fmt === "md" ? 1 : 25;
    for (let i = 0; i < items.length; i += size) waiting.push(items.slice(i, i + size));
  }
  pump();
}

function pump() {
  while (active < MAX_ACTIVE && waiting.length) send(waiting.shift()!);
}

async function send(items: Item[]) {
  active += 1;
  try {
    const r = await runTool<{ texts: string[]; incomplete?: number; failed?: boolean[] }>({
      tool: "translate",
      lang: items[0].lang,
      format: items[0].fmt,
      texts: items.map((x) => x.text),
    });
    items.forEach((x, i) => {
      const out = r.texts?.[i];
      if (!out || !out.trim() || r.failed?.[i]) failed.add(x.key);
      else if (r.incomplete) partial[x.key] = out;
      else {
        cache[x.key] = out;
        delete partial[x.key];
      }
    });
    persist();
  } catch (e) {
    console.warn("[ARIA] traducción no disponible:", (e as Error).message);
    items.forEach((x) => failed.add(x.key)); // se queda el original; se puede reintentar con retryTranslation
  } finally {
    active -= 1;
    items.forEach((x) => inflight.delete(x.key));
    emit();
    pump();
  }
}

function request(text: string, lang: Lang, fmt: Fmt, key: string) {
  if (inflight.has(key) || failed.has(key)) return;
  inflight.add(key);
  queue.push({ key, text, lang, fmt });
  if (timer == null) timer = window.setTimeout(flush, 16);
}

export interface Translated {
  text: string;
  /** true si se muestra traducido (aunque sea en parte) */
  translated: boolean;
  loading: boolean;
  /** la traducción falló o quedó a medias (se puede reintentar) */
  failed?: boolean;
  partial?: boolean;
}

/** Vuelve a pedir una traducción que falló o quedó a medias. */
export function retryTranslation(text: string, fmt: Fmt, lang: Lang) {
  const parts = fmt === "md" ? splitMarkdown(String(text || "")) : [String(text || "")];
  for (const part of parts) {
    const key = keyOf(part, lang, fmt);
    if (cache[key]) continue;
    failed.delete(key);
    delete partial[key];
    request(part, lang, fmt, key);
  }
  emit();
}

type One = { text: string; state: "done" | "partial" | "failed" | "loading" };
function one(src: string, target: Lang, fmt: Fmt, ask: boolean): One {
  const key = keyOf(src, target, fmt);
  if (cache[key]) return { text: cache[key], state: "done" };
  if (partial[key]) return { text: partial[key], state: "partial" };
  if (failed.has(key)) return { text: src, state: "failed" };
  if (ask) request(src, target, fmt, key);
  return { text: src, state: "loading" };
}

function resolve(text: string, target: Lang, from: Lang | null | undefined, fmt: Fmt, ask: boolean): Translated {
  const src = String(text || "");
  if (!src.trim()) return { text: src, translated: false, loading: false };
  const source = from || detectLang(src);
  if (source === target) return { text: src, translated: false, loading: false };
  // Las respuestas se traducen por trozos: cada uno aparece traducido en cuanto llega
  const parts = (fmt === "md" ? splitMarkdown(src) : [src]).map((p) => one(p, target, fmt, ask));
  const done = parts.filter((p) => p.state === "done" || p.state === "partial").length;
  const loading = parts.some((p) => p.state === "loading");
  const bad = parts.some((p) => p.state === "failed" || p.state === "partial");
  const out = fmt === "md" ? parts.map((p) => p.text).join("\n\n") : parts[0].text;
  return {
    text: done ? out : src,
    translated: done > 0 && out.replace(/\s+/g, " ").trim() !== src.replace(/\s+/g, " ").trim(),
    loading,
    failed: !loading && bad && done === 0,
    partial: !loading && bad && done > 0,
  };
}

function useRefresh() {
  const [, bump] = useState(0);
  useEffect(() => {
    const on = () => bump((n) => n + 1);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
}

/** Varios textos (p. ej., títulos) en el idioma de la interfaz. `from` = idioma original si se conoce. */
export function useTranslatedList(texts: string[], from?: (Lang | null | undefined)[] | Lang | null, fmt: Fmt = "plain", enabled = true): string[] {
  const { lang } = useApp();
  useRefresh();
  const sig = texts.join("\u0001");
  const fromAt = (i: number) => (Array.isArray(from) ? from[i] : from);
  useEffect(() => {
    if (enabled) texts.forEach((t, i) => resolve(t, lang, fromAt(i), fmt, true));
  }, [sig, lang, enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  return texts.map((t, i) => (enabled ? resolve(t, lang, fromAt(i), fmt, false).text : t));
}

/** Un texto en el idioma de la interfaz, con su estado. */
export function useTranslated(text: string, from?: Lang | null, fmt: Fmt = "plain", enabled = true): Translated {
  const { lang } = useApp();
  useRefresh();
  useEffect(() => {
    if (enabled) resolve(text, lang, from, fmt, true);
  }, [text, lang, from, fmt, enabled]);
  if (!enabled) return { text, translated: false, loading: false };
  return resolve(text, lang, from, fmt, false);
}

/**
 * true cuando el elemento está en pantalla o cerca (y se queda en true). Sirve para traducir
 * primero lo que se ve: los mensajes antiguos se traducen cuando la persona llega a ellos.
 */
export function useNearViewport<T extends Element>(): [RefObject<T>, boolean] {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (near || !ref.current) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "700px 0px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [near]);
  return [ref, near];
}

/** Nombres de país en los tres idiomas (sin llamar al modelo). */
const COUNTRIES: Record<string, { pt: string; en: string }> = {
  Argentina: { pt: "Argentina", en: "Argentina" },
  Brasil: { pt: "Brasil", en: "Brazil" },
  Colombia: { pt: "Colômbia", en: "Colombia" },
  Ecuador: { pt: "Equador", en: "Ecuador" },
  México: { pt: "México", en: "Mexico" },
  Perú: { pt: "Peru", en: "Peru" },
  Chile: { pt: "Chile", en: "Chile" },
  Uruguay: { pt: "Uruguai", en: "Uruguay" },
  España: { pt: "Espanha", en: "Spain" },
  Internacional: { pt: "Internacional", en: "International" },
};
export function countryName(name: string | null | undefined, lang: Lang) {
  if (!name) return name || "";
  return lang === "es" ? name : COUNTRIES[name]?.[lang] || name;
}
