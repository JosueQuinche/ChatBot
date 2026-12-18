import { useEffect } from "react";
import { AppProvider, useApp } from "./lib/app";
import { AuthProvider, useAuth } from "./lib/auth";
import { LoginPage } from "./pages/LoginPage";
import { Spinner } from "./components/Controls";
import { ChatProvider } from "./lib/chats";
import { Layout } from "./components/Layout";
import { ChatPage } from "./pages/ChatPage";
import { CorpusPage } from "./pages/CorpusPage";
import { ReportPage } from "./pages/ReportPage";
import { LandingPage } from "./pages/LandingPage";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ToolsPage } from "./pages/ToolsPage";
import { AboutPage } from "./pages/AboutPage";
import { NewsroomPage } from "./pages/NewsroomPage";
import { SharedPage } from "./pages/SharedPage";
import { SusPage } from "./pages/SusPage";
import { ViewerPage } from "./pages/ViewerPage";

function Routes() {
  const { route } = useApp();
  return (
    <ErrorBoundary resetKey={route.join("/")}>
      <Page route={route} />
    </ErrorBoundary>
  );
}

function Page({ route }: { route: string[] }) {
  switch (route[0]) {
    case "corpus":
      return <CorpusPage />;
    case "acerca":
      return <AboutPage />;
    case "encuesta":
      return <SusPage />;
    case "herramientas":
      return <ToolsPage key={route[1] || "checklist"} initial={route[1]} />;
    case "redaccion":
      return <NewsroomPage tab={route[1]} arg={route[2]} />;
    case "compartido":
      return <SharedPage token={route[1] || ""} />;
    case "informe":
      return <ReportPage chatId={route[1] || ""} />;
    default:
      return <ChatPage />;
  }
}

function Gate() {
  const { user, checking } = useAuth();
  const { route, navigate } = useApp();
  // Con sesión, la portada y el acceso llevan directo al chat
  useEffect(() => {
    if (user && ["", "inicio", "login", "fundamentos"].includes(route[0])) navigate("chat");
  }, [user, route, navigate]);
  // El visor de documentos solo muestra PDF públicos del corpus: no necesita sesión
  if (route[0].startsWith("visor")) return <ViewerPage />;
  if (checking)
    return (
      <div className="login-screen">
        <Spinner />
      </div>
    );
  // Un enlace compartido sin sesión lleva al inicio de sesión y, al entrar, vuelve al análisis
  // Igual con una invitación a una sala de trabajo: tras entrar se abre la invitación
  const invited = route[0] === "redaccion" && route[1] === "unirse";
  if (!user) return route[0] === "login" || route[0] === "compartido" || invited ? <LoginPage /> : <LandingPage />;
  return (
    <ChatProvider>
      <Layout>
        <Routes />
      </Layout>
    </ChatProvider>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </AppProvider>
  );
}
