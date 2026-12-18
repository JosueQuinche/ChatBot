import { useEffect, useRef, useState, type ReactNode } from "react";
import { useApp } from "../lib/app";
import { useChats } from "../lib/chats";
import { useAuth } from "../lib/auth";
import { IconBook, IconChat, IconMenu, IconPlus, IconTeam, IconTool, IconTrash, IconGlobe } from "./Icons";
import { LangSelect, ThemeSwitch } from "./Controls";
import { Guide } from "./Guide";
import { useTranslatedList } from "../lib/translate";
import { ScrollProgress } from "./ScrollProgress";

// Lo que usa el periodista
const NAV = [
  { path: "chat", key: "nav.chat", icon: <IconChat /> },
  { path: "herramientas", key: "nav.tools", icon: <IconTool /> },
  { path: "redaccion", key: "nav.newsroom", icon: <IconTeam /> },
  { path: "corpus", key: "nav.corpus", icon: <IconBook /> },
] as const;

export function Layout({ children }: { children: ReactNode }) {
  const { t, route, navigate, healthError } = useApp();
  const { chats, activeId, setActiveId, remove } = useChats();
  // Títulos del historial en el idioma elegido
  const titles = useTranslatedList(chats.map((c) => c.title));
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  // Sin conexión a internet: se avisa en todo momento (criterio 5.4 de la rúbrica)
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  // En el ordenador, el botón ☰ oculta o muestra la barra lateral (se recuerda); en el móvil la abre
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem("aria.sidebar") === "collapsed";
    } catch {
      return false;
    }
  });
  const toggleSidebar = () => {
    if (window.matchMedia("(max-width: 900px)").matches) {
      setOpen(true);
      return;
    }
    setCollapsed((c) => {
      try {
        localStorage.setItem("aria.sidebar", c ? "open" : "collapsed");
      } catch {
        /* sin almacenamiento */
      }
      return !c;
    });
  };
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<HTMLDivElement>(null);
  const go = (p: string) => {
    navigate(p);
    setOpen(false);
  };

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);

  const navButton = (n: { path: string; key: any; icon: JSX.Element }) => (
    <button
      key={n.path}
      type="button"
      data-tour={n.path === "corpus" ? "biblioteca" : n.path}
      className={route[0] === n.path ? "active" : ""}
      onClick={() => go(n.path)}
    >
      {n.icon}
      <span>{t(n.key)}</span>
    </button>
  );

  return (
    <div className={`app ${collapsed ? "sidebar-collapsed" : ""}`}>
      <aside className={`sidebar ${open ? "open" : ""}`}>
        <div className="brand">
          <img src="/logo.svg" alt="" width={28} height={28} />
          <strong>ARIA</strong>
        </div>

        <button
          type="button"
          className="new-chat"
          onClick={() => {
            setActiveId(null);
            go("chat");
          }}
        >
          <span className="new-chat-icon">
            <IconPlus />
          </span>
          {t("chat.new")}
        </button>

        <nav className="nav">{NAV.map(navButton)}</nav>

        <p className="side-label">{t("chat.history")}</p>
        <div className="scroll-wrap">
        <div className="history" ref={historyRef}>
          {chats.length === 0 && <p className="muted small pad">{t("chat.noHistory")}</p>}
          {chats.map((c, i) => (
            <div key={c.id} className={`history-item ${c.id === activeId && route[0] === "chat" ? "active" : ""}`}>
              <button
                type="button"
                title={titles[i]}
                onClick={() => {
                  setActiveId(c.id);
                  go("chat");
                }}
              >
                {titles[i]}
              </button>
              <button type="button" className="icon-btn tiny" aria-label={t("chat.delete")} onClick={() => remove(c.id)}>
                <IconTrash />
              </button>
            </div>
          ))}
        </div>
        <ScrollProgress target={historyRef} label={t("chat.history")} />
        </div>

        {user && (
          <div className="account" ref={menuRef}>
            {menu && (
              <div className="account-menu" role="menu">
                <div className="account-row">
                  <span>{t("menu.language")}</span>
                  <LangSelect />
                </div>
                <div className="account-row">
                  <span>{t("menu.theme")}</span>
                  <ThemeSwitch />
                </div>
                <button
                  type="button"
                  className="account-item"
                  onClick={() => {
                    setMenu(false);
                    go("acerca");
                  }}
                >
                  {t("menu.about")}
                </button>
                <button
                  type="button"
                  className="account-item"
                  onClick={() => {
                    setMenu(false);
                    go("encuesta");
                  }}
                >
                  {t("menu.survey")}
                </button>
                <button type="button" className="account-item" onClick={logout}>
                  {t("menu.logout")}
                </button>
              </div>
            )}
            <button type="button" className="user-chip" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
              {user.avatar_url ? (
                <img src={user.avatar_url} alt="" referrerPolicy="no-referrer" />
              ) : (
                <span className="user-initial">{user.name.slice(0, 1).toUpperCase()}</span>
              )}
              <span className="user-meta">
                <b>{user.name}</b>
                <small>{user.email}</small>
              </span>
              <span className="chev" aria-hidden="true">
                ⌃
              </span>
            </button>
          </div>
        )}
      </aside>
      <div className={`scrim ${open ? "show" : ""}`} onClick={() => setOpen(false)} />

      <div className="main">
        <header className="topbar">
          <button
            type="button"
            className="icon-btn sidebar-toggle"
            aria-label={t(collapsed ? "menu.show" : "menu.hide")}
            title={t(collapsed ? "menu.show" : "menu.hide")}
            aria-expanded={!collapsed}
            onClick={toggleSidebar}
          >
            <IconMenu />
          </button>
          <div id="topbar-slot" className="topbar-slot" />
          <div className="topbar-lang" data-tour="lang" title={t("menu.language")}>
            <span aria-hidden="true" className="lang-ico"><IconGlobe /></span>
            <LangSelect />
          </div>
        </header>
        {!online ? (
          <div className="banner warn" role="status">
            {t("net.offline")}
          </div>
        ) : (
          healthError && (
            // Mensaje comprensible para la persona; el detalle técnico queda solo en la consola
            <div className="banner warn" role="status">
              {t("chat.netError")}
            </div>
          )
        )}
        {children}
      </div>

      <Guide />
    </div>
  );
}
