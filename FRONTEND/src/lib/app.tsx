// Estado global ligero: idioma, tema, salud del backend y navegación por hash.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Health, Lang } from "./types";
import { translate, type TKey } from "./i18n";
import { local } from "./storage";
import { getHealth } from "./api";

export type Theme = "light" | "dark" | "system";

interface AppState {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (k: TKey) => string;
  theme: Theme;
  setTheme: (t: Theme) => void;
  health: Health | null;
  healthError: string | null;
  route: string[];
  navigate: (path: string) => void;
}

const Ctx = createContext<AppState | null>(null);

function initialLang(): Lang {
  const saved = local.get("aria.lang");
  if (saved === "es" || saved === "pt" || saved === "en") return saved;
  const nav = navigator.language.slice(0, 2);
  return nav === "pt" || nav === "en" ? nav : "es";
}

const parseRoute = () => (window.location.hash.replace(/^#\/?/, "") || "inicio").split("/");

export function AppProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const [theme, setThemeState] = useState<Theme>(() => (local.get("aria.theme") as Theme) || "system");
  const [health, setHealth] = useState<Health | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [route, setRoute] = useState<string[]>(parseRoute);

  useEffect(() => {
    const onHash = () => setRoute(parseRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
    local.set("aria.theme", theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    local.set("aria.lang", lang);
  }, [lang]);

  useEffect(() => {
    getHealth()
      .then((h) => (h && h.services ? setHealth(h) : setHealthError("Respuesta inválida de /api/health")))
      .catch((e) => setHealthError(e.message));
  }, []);

  const navigate = useCallback((path: string) => {
    window.location.hash = `#/${path}`;
  }, []);

  const value = useMemo<AppState>(
    () => ({
      lang,
      setLang: setLangState,
      t: (k) => translate(lang, k),
      theme,
      setTheme: setThemeState,
      health,
      healthError,
      route,
      navigate,
    }),
    [lang, theme, health, healthError, route, navigate],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp fuera de AppProvider");
  return v;
}
