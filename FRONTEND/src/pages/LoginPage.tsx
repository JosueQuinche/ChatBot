// Pantalla de acceso: correo y contraseña, o "Continuar con Google"
// (Google Identity Services). Sin sesión no se muestra el resto de la app.
import { useEffect, useRef, useState } from "react";
import { IconSun, IconMoon } from "../components/Icons";
import { useApp } from "../lib/app";
import { useAuth } from "../lib/auth";
import { LangSelect, Spinner } from "../components/Controls";
import { Tour, type TourStep } from "../components/Tour";
import { local } from "../lib/storage";
import type { Lang } from "../lib/types";

const TXT: Record<Lang, Record<string, string>> = {
  es: {
    sub: "Asistente de Respuesta Inteligente Argumentada · ética periodística con fuentes verificables",
    login: "Iniciar sesión", register: "Crear cuenta", google: "Continuar con Google", or: "o con tu correo",
    name: "Nombre", email: "Correo", password: "Contraseña", invite: "Código de invitación",
    enter: "Entrar", create: "Crear cuenta y entrar", light: "Modo claro", dark: "Modo oscuro",
    noGoogle: "El acceso con Google aún no está configurado: añade GOOGLE_CLIENT_ID al archivo BACKEND/.env y reinicia el backend.",
    offline: "Backend sin conexión",
    foot: "Al continuar aceptas que ARIA orienta y no emite dictámenes. No escribas datos personales de terceros.",
  },
  pt: {
    sub: "Assistente de Resposta Inteligente Argumentada · ética jornalística com fontes verificáveis",
    login: "Entrar", register: "Criar conta", google: "Continuar com o Google", or: "ou com seu e-mail",
    name: "Nome", email: "E-mail", password: "Senha", invite: "Código de convite",
    enter: "Entrar", create: "Criar conta e entrar", light: "Modo claro", dark: "Modo escuro",
    noGoogle: "O acesso com Google ainda não está configurado: adicione GOOGLE_CLIENT_ID ao arquivo BACKEND/.env e reinicie o backend.",
    offline: "Backend sem conexão",
    foot: "Ao continuar, você aceita que a ARIA orienta e não emite pareceres. Não escreva dados pessoais de terceiros.",
  },
  en: {
    sub: "Argued Intelligent Response Assistant · journalism ethics with verifiable sources",
    login: "Sign in", register: "Create account", google: "Continue with Google", or: "or with your email",
    name: "Name", email: "Email", password: "Password", invite: "Invite code",
    enter: "Sign in", create: "Create account", light: "Light mode", dark: "Dark mode",
    noGoogle: "Google sign-in is not configured yet: add GOOGLE_CLIENT_ID to BACKEND/.env and restart the backend.",
    offline: "Backend offline",
    foot: "By continuing you accept that ARIA guides and does not issue rulings. Do not type third parties' personal data.",
  },
};

const TOUR: Record<Lang, { labels: { next: string; back: string; done: string; skip: string; of: string }; help: string; click: string; steps: [string, string][] }> = {
  es: {
    labels: { next: "Siguiente", back: "Atrás", done: "Entendido", skip: "Saltar", of: "de" },
    help: "¿Cómo entro?", click: "Aquí",
    steps: [
      ["1 · Elige tu idioma", "Español, portugués o inglés: toda ARIA, la guía incluida, cambia al idioma que elijas aquí."],
      ["2 · Entra con Google", "La forma más rápida: pulsa aquí y elige tu cuenta de Google."],
      ["3 · ¿Primera vez con correo?", "Si no usas Google, pulsa «Crear cuenta». Si ya tienes cuenta, deja «Iniciar sesión»."],
      ["4 · Escribe tu correo y contraseña", "La contraseña debe tener al menos 8 caracteres."],
      ["5 · Pulsa Entrar", "Al entrar por primera vez, ARIA te enseñará dónde está cada cosa."],
    ],
  },
  pt: {
    labels: { next: "Próximo", back: "Voltar", done: "Entendi", skip: "Pular", of: "de" },
    help: "Como entro?", click: "Aqui",
    steps: [
      ["1 · Escolha o idioma", "Português, espanhol ou inglês: toda a ARIA, inclusive o guia, muda para o idioma escolhido aqui."],
      ["2 · Entre com o Google", "O jeito mais rápido: clique aqui e escolha sua conta Google."],
      ["3 · Primeira vez com e-mail?", "Se não usa o Google, clique em «Criar conta». Se já tem conta, deixe «Entrar»."],
      ["4 · Digite e-mail e senha", "A senha deve ter pelo menos 8 caracteres."],
      ["5 · Clique em Entrar", "Na primeira vez, a ARIA vai mostrar onde está cada coisa."],
    ],
  },
  en: {
    labels: { next: "Next", back: "Back", done: "Got it", skip: "Skip", of: "of" },
    help: "How do I sign in?", click: "Here",
    steps: [
      ["1 · Choose your language", "English, Spanish or Portuguese: all of ARIA, guide included, switches to the language you pick here."],
      ["2 · Sign in with Google", "The fastest way: click here and choose your Google account."],
      ["3 · First time with email?", "If you don't use Google, click “Create account”. If you already have one, keep “Sign in”."],
      ["4 · Type your email and password", "The password needs at least 8 characters."],
      ["5 · Click Sign in", "The first time you enter, ARIA will show you where everything is."],
    ],
  },
};

const GoogleLogo = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.4-.4-3.5z" />
  </svg>
);

declare global {
  interface Window {
    google?: any;
  }
}

function loadGoogleScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve();
    const existing = document.getElementById("gsi-script") as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("No se pudo cargar Google")));
      return;
    }
    const s = document.createElement("script");
    s.id = "gsi-script";
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("No se pudo cargar el botón de Google"));
    document.head.appendChild(s);
  });
}

export function LoginPage() {
  const { health, healthError, theme, setTheme, lang, navigate } = useApp();
  const { login, register, loginWithGoogle } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [invite, setInvite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const googleBtn = useRef<HTMLDivElement>(null);
  const [googleReady, setGoogleReady] = useState(false);
  const T = TXT[lang];
  const TT = TOUR[lang];
  const [tour, setTour] = useState(false);
  useEffect(() => {
    if (local.get("aria.tour.login.v1")) return;
    const id = window.setTimeout(() => setTour(true), 700);
    return () => window.clearTimeout(id);
  }, []);
  const closeTour = () => {
    local.set("aria.tour.login.v1", "1");
    setTour(false);
  };
  const tourSteps: TourStep[] = [
    { target: ".login-top select", title: TT.steps[0][0], text: TT.steps[0][1], hint: TT.click },
    { target: ".google-btn:not([style*='none']), .google-fallback", title: TT.steps[1][0], text: TT.steps[1][1], hint: TT.click },
    { target: ".login-tabs", title: TT.steps[2][0], text: TT.steps[2][1], hint: TT.click },
    { target: ".login-form input[type=email]", title: TT.steps[3][0], text: TT.steps[3][1], hint: TT.click },
    { target: ".login-form button[type=submit]", title: TT.steps[4][0], text: TT.steps[4][1], hint: TT.click },
  ];

  const isDark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const clientId = health?.auth?.google_client_id || null;
  const inviteRequired = Boolean(health?.auth?.invite_required);

  // Botón oficial de Google
  useEffect(() => {
    if (!clientId || !googleBtn.current) return;
    let cancelled = false;
    loadGoogleScript()
      .then(() => {
        if (cancelled || !googleBtn.current) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: async (resp: { credential: string }) => {
            setBusy(true);
            setError(null);
            try {
              await loginWithGoogle(resp.credential);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          },
          ux_mode: "popup",
        });
        googleBtn.current.innerHTML = "";
        setGoogleReady(true);
        window.google.accounts.id.renderButton(googleBtn.current, {
          theme: isDark ? "filled_black" : "outline",
          size: "large",
          shape: "pill",
          text: "continue_with",
          locale: lang,
          width: Math.min(360, googleBtn.current.offsetWidth || 360),
        });
      })
      .catch((e) => {
        setGoogleReady(false);
        setGoogleError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [clientId, isDark, lang, loginWithGoogle]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") await login(email, password);
      else await register(name, email, password, invite || undefined);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="iris-glow" aria-hidden="true" />
      <button type="button" className="glass-pill login-back" onClick={() => navigate("inicio")}>
        ← ARIA
      </button>
      <div className="login-top">
        <button type="button" className="glass-pill" onClick={() => setTour(true)}>
          {TT.help}
        </button>
        <LangSelect />
        <button type="button" className="glass-pill" onClick={() => setTheme(isDark ? "light" : "dark")}>
          {isDark ? <><IconSun /> {T.light}</> : <><IconMoon /> {T.dark}</>}
        </button>
      </div>

      <main className="login-card">
        <div className="orb-wrap small" aria-hidden="true">
          <div className="orb">
            <div className="orb-core" />
            <div className="orb-swirl" />
            <div className="orb-glass" />
            <div className="orb-shine" />
          </div>
        </div>
        <h1>ARIA</h1>
        <p className="login-sub">{T.sub}</p>

        <div className="seg-iris login-tabs" role="group">
          <button type="button" aria-pressed={mode === "login"} onClick={() => setMode("login")}>
            {T.login}
          </button>
          <button type="button" aria-pressed={mode === "register"} onClick={() => setMode("register")}>
            {T.register}
          </button>
        </div>

        {/* Botón oficial de Google (con GOOGLE_CLIENT_ID) o botón propio que explica qué falta */}
        <div ref={googleBtn} className="google-btn" style={{ display: clientId && googleReady ? "flex" : "none" }} />
        {!(clientId && googleReady) && (
          <button
            type="button"
            className="google-fallback"
            onClick={() => setGoogleError(clientId && googleError && googleError !== "missing" ? googleError : "missing")}
          >
            <GoogleLogo /> {T.google}
          </button>
        )}
        {googleError && <p className="login-hint">{googleError === "missing" ? T.noGoogle : googleError}</p>}
        <div className="login-divider">
          <span>{T.or}</span>
        </div>

        <form onSubmit={submit} className="login-form">
          {mode === "register" && (
            <label>
              <span>{T.name}</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
            </label>
          )}
          <label>
            <span>{T.email}</span>
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </label>
          <label>
            <span>{T.password}</span>
            <input
              className="input"
              type="password"
              value={password}
              minLength={mode === "register" ? 8 : undefined}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              required
            />
          </label>
          {mode === "register" && inviteRequired && (
            <label>
              <span>{T.invite}</span>
              <input className="input" value={invite} onChange={(e) => setInvite(e.target.value)} required />
            </label>
          )}
          {error && <p className="login-error">{error}</p>}
          {healthError && <p className="login-error small">{T.offline}: {healthError}</p>}
          <button type="submit" className="ci-send wide" disabled={busy}>
            {busy ? <Spinner /> : mode === "login" ? T.enter : T.create}
          </button>
        </form>

        <p className="login-foot">
          {T.foot}
          <br />
          UTPL · Introducción a la Inteligencia Artificial
        </p>
      </main>
      {tour && <Tour steps={tourSteps} labels={TT.labels} onClose={closeTour} />}
    </div>
  );
}
