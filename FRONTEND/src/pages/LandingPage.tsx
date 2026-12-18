// Portada de ARIA: héroe con titular en escalera + sección "Acerca de".
// Diseño: Quantico, acento #15BCDF, fondo #F2F1F0, botones con esquinas cortadas.
import { useEffect, useRef, useState } from "react";
import { IconSun, IconMoon } from "../components/Icons";
import { useApp } from "../lib/app";
import { useAuth } from "../lib/auth";
import { Globe } from "../components/Globe";
import type { Lang } from "../lib/types";

// Orden de carga: copia local (npm run media) → internet → imagen de respaldo
const ABOUT_SOURCES = ["/media/aria-about.mp4", "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260823_063501_2e2c8971-de1e-473a-8611-a0c9ae7ee186.mp4"];

const TXT: Record<Lang, any> = {
  es: {
    nav: ["INICIO", "ACERCA", "CONSULTAR"],
    contact: "Entrar",
    hero: ["ÉTICA", "CON", "FUENTES", "PARA", "TU", "REDACCIÓN"],
    cta: "EMPEZAR",
    about: ["ACERCA DE", "ARIA"],
    text: "ARIA es un asistente de inteligencia artificial que acompaña a periodistas y comunicadores ante dilemas éticos. Busca en códigos deontológicos y guías profesionales, responde en español, portugués o inglés y cita el documento, el artículo y la página. Criterios verificables; la decisión siempre es tuya.",
    more: "PROBAR ARIA",
    logout: "Cerrar sesión",
    menu: "Menú",
  },
  pt: {
    nav: ["INÍCIO", "SOBRE", "CONSULTAR"],
    contact: "Entrar",
    hero: ["ÉTICA", "COM", "FONTES", "PARA", "SUA", "REDAÇÃO"],
    cta: "COMEÇAR",
    about: ["SOBRE A", "ARIA"],
    text: "A ARIA é uma assistente de inteligência artificial que acompanha jornalistas e comunicadores diante de dilemas éticos. Pesquisa códigos deontológicos e guias profissionais, responde em português, espanhol ou inglês e cita o documento, o artigo e a página. Critérios verificáveis; a decisão é sempre sua.",
    more: "EXPERIMENTAR",
    logout: "Sair",
    menu: "Menu",
  },
  en: {
    nav: ["HOME", "ABOUT", "ASK"],
    contact: "Sign in",
    hero: ["ETHICS", "WITH", "SOURCES", "FOR", "YOUR", "NEWSROOM"],
    cta: "GET STARTED",
    about: ["ABOUT", "ARIA"],
    text: "ARIA is an artificial-intelligence assistant that supports journalists and communicators facing ethical dilemmas. It searches codes of ethics and professional guidelines, answers in English, Spanish or Portuguese and cites the document, the article and the page. Verifiable criteria; the decision is always yours.",
    more: "TRY ARIA",
    logout: "Sign out",
    menu: "Menu",
  },
};

/** Reproduce el video aunque el navegador bloquee el autoplay: reintenta cada 1 s y al primer toque. */
function useAutoplay(ref: React.RefObject<HTMLVideoElement>) {
  useEffect(() => {
    const tryPlay = () => {
      const v = ref.current; // siempre el video actual (cambia si se pasa a otra fuente)
      if (!v || !v.paused) return;
      v.muted = true;
      v.play()?.catch(() => undefined);
    };
    tryPlay();
    const id = window.setInterval(tryPlay, 1000);
    document.addEventListener("click", tryPlay, { once: true });
    document.addEventListener("touchstart", tryPlay, { once: true });
    return () => {
      window.clearInterval(id);
      document.removeEventListener("click", tryPlay);
      document.removeEventListener("touchstart", tryPlay);
    };
  }, [ref]);
}

const MailIcon = () => (
  <svg width="17" height="13" viewBox="0 0 17 13" fill="none" aria-hidden="true">
    <rect x="0.7" y="0.7" width="15.6" height="11.6" rx="1" stroke="currentColor" strokeWidth="1.4" />
    <path d="M1 1.2l7.5 6 7.5-6" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
  </svg>
);

export function LandingPage() {
  const { lang, setLang, theme, setTheme, navigate, t } = useApp();
  const { user, logout } = useAuth();
  const T = TXT[lang];
  const [menuOpen, setMenuOpen] = useState(false);
  const [aboutIdx, setAboutIdx] = useState(0);
  const aboutFailed = aboutIdx >= ABOUT_SOURCES.length;
  const aboutVideo = useRef<HTMLVideoElement>(null);
  useAutoplay(aboutVideo);

  const isDark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const scrollTo = (id: string) => {
    setMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };
  const links: [string, () => void][] = [
    [T.nav[0], () => scrollTo("tg-hero")],
    [T.nav[1], () => scrollTo("tg-about")],
    [T.nav[2], () => navigate(user ? "chat" : "login")],
  ];

  const controls = () => (
    <div className="tg-controls">
      <select className="tg-select" value={lang} aria-label={t("menu.language")} onChange={(e) => setLang(e.target.value as Lang)}>
        <option value="es">ES</option>
        <option value="pt">PT</option>
        <option value="en">EN</option>
      </select>
      <button type="button" className="tg-icon" aria-label={t("menu.theme")} title={t("menu.theme")} onClick={() => setTheme(isDark ? "light" : "dark")}>
        {isDark ? <IconSun /> : <IconMoon />}
      </button>
      {user && (
        <button type="button" className="tg-user" title={`${user.email} · ${T.logout}`} onClick={logout}>
          {user.avatar_url ? <img src={user.avatar_url} alt="" referrerPolicy="no-referrer" /> : user.name.slice(0, 1).toUpperCase()}
        </button>
      )}
    </div>
  );

  return (
    <div className="tg-page">
      {/* ----------------------------- HÉROE ----------------------------- */}
      <section id="tg-hero" className="tg-hero tg-novideo">
        <div className="tg-globe-wrap">
          <Globe />
        </div>

        <nav className="tg-nav">
          <a className="tg-logo" href="#/inicio" aria-label="ARIA">
            <span className="tg-logo-mark">
              <span />
            </span>
            <span className="tg-logo-word">aria</span>
          </a>
          <div className="tg-links">
            {links.map(([label, fn]) => (
              <button key={label} type="button" onClick={fn}>
                {label}
              </button>
            ))}
          </div>
          <div className="tg-right">
            {controls()}
            <button type="button" className="tg-contact" onClick={() => navigate(user ? "chat" : "login")}>
              <MailIcon /> {T.contact}
            </button>
          </div>
          <button type="button" className="tg-burger" aria-label={T.menu} aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
            <span />
            <span />
            <span />
          </button>
          {menuOpen && (
            <div className="tg-mobile-menu">
              {links.map(([label, fn]) => (
                <button key={label} type="button" onClick={fn}>
                  {label}
                </button>
              ))}
              {controls()}
            </div>
          )}
        </nav>

        <h1 className="tg-h1">
          {T.hero.map((line: string, i: number) => (
            <span key={i} className={`tg-line ${i >= 3 ? "tg-indent" : ""} ${i === 5 ? "tg-accent" : ""}`}>
              {line}
            </span>
          ))}
        </h1>
        <div className="tg-cta-wrap">
          <button type="button" className="tg-btn" onClick={() => navigate(user ? "chat" : "login")}>
            {T.cta} <i aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* ----------------------------- ACERCA ----------------------------- */}
      <section id="tg-about" className="tg-about">
        <div className="tg-about-text">
          <h2 className="tg-h2">
            <span className="tg-line">{T.about[0]}</span>
            <span className="tg-line tg-indent2 tg-accent">{T.about[1]}</span>
          </h2>
          <p className="tg-p">{T.text}</p>
          <button type="button" className="tg-btn tg-btn-about" onClick={() => navigate(user ? "chat" : "login")}>
            {T.more} <i aria-hidden="true" />
          </button>
        </div>
        <div className="tg-about-media">
          {aboutFailed ? (
            <img className="tg-about-video" src="/aria-preview.png" alt="" />
          ) : (
            <video
              ref={aboutVideo}
              className="tg-about-video"
              key={ABOUT_SOURCES[aboutIdx]}
              src={ABOUT_SOURCES[aboutIdx]}
              autoPlay
              muted
              loop
              playsInline
              preload="auto"
              onError={() => setAboutIdx((i) => i + 1)}
              aria-hidden="true"
            />
          )}
          <div className="tg-tint" aria-hidden="true" />
        </div>
      </section>
    </div>
  );
}
