// Cliente del BACKEND. La URL se define con VITE_API_URL al compilar.
import type { CorpusDocument, Health } from "./types";
import { local, session } from "./storage";
import { publishUsage, type Usage } from "./usage";

// Sin VITE_API_URL: en desarrollo se usa el backend local de "netlify dev".
export const API_BASE = (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:8888" : "")).replace(/\/$/, "");

/** Cabecera de sesión: se añade a todas las peticiones si hay token. */
// Mensajes del servidor traducidos al idioma activo de la interfaz
const ERRORS: Record<string, [string, string]> = {
  "Correo o contraseña incorrectos.": ["E-mail ou senha incorretos.", "Incorrect email or password."],
  "Correo no válido.": ["E-mail inválido.", "Invalid email."],
  "Escribe tu nombre.": ["Digite seu nome.", "Type your name."],
  "La contraseña debe tener al menos 8 caracteres.": ["A senha deve ter pelo menos 8 caracteres.", "The password must have at least 8 characters."],
  "Código de invitación incorrecto.": ["Código de convite incorreto.", "Wrong invite code."],
  "Ya existe una cuenta con ese correo.": ["Já existe uma conta com esse e-mail.", "An account with that email already exists."],
  "Esta cuenta usa Google: pulsa «Continuar con Google».": ["Esta conta usa o Google: clique em «Continuar com o Google».", "This account uses Google: click “Continue with Google”."],
  "Demasiados intentos. Espera unos minutos.": ["Muitas tentativas. Aguarde alguns minutos.", "Too many attempts. Wait a few minutes."],
  "Inicia sesión para continuar.": ["Entre para continuar.", "Sign in to continue."],
  "No se pudo verificar la cuenta de Google.": ["Não foi possível verificar a conta Google.", "The Google account could not be verified."],
  "El correo de Google no está verificado.": ["O e-mail do Google não está verificado.", "The Google email is not verified."],
  "El token de Google expiró.": ["O token do Google expirou.", "The Google token expired."],
  "El acceso con Google no está configurado (GOOGLE_CLIENT_ID).": ["O acesso com Google não está configurado (GOOGLE_CLIENT_ID).", "Google sign-in is not configured (GOOGLE_CLIENT_ID)."],
  "La consulta está vacía.": ["A consulta está vazia.", "The query is empty."],
  "ARIA está recibiendo muchas consultas en este momento (límite del servicio gratuito de IA). Espera unos segundos y vuelve a intentarlo.": [
    "A ARIA está recebendo muitas consultas neste momento (limite do serviço gratuito de IA). Aguarde alguns segundos e tente novamente.",
    "ARIA is receiving many requests right now (free AI service limit). Wait a few seconds and try again.",
  ],
  "El servicio de IA no respondió como se esperaba. Inténtalo de nuevo en unos segundos; tu conversación se conserva.": [
    "O serviço de IA não respondeu como esperado. Tente novamente em alguns segundos; sua conversa é mantida.",
    "The AI service did not respond as expected. Try again in a few seconds; your conversation is kept.",
  ],
  "Alcanzaste el límite de consultas por hora. Inténtalo más tarde.": ["Você atingiu o limite de consultas por hora. Tente mais tarde.", "You reached the hourly query limit. Try again later."],
  "La imagen supera 4 MB.": ["A imagem passa de 4 MB.", "The image exceeds 4 MB."],
  "Formato de imagen no admitido.": ["Formato de imagem não suportado.", "Unsupported image format."],
};
export function localizeError(msg: string): string {
  const lang = (document.documentElement.lang || "es").slice(0, 2);
  // Límite diario del plan gratuito: el mensaje lleva el tiempo de espera
  const daily = /^Se alcanzó el límite diario del servicio gratuito de IA\. Se restablece en aproximadamente (.+)\.$/.exec(msg);
  if (daily && lang !== "es")
    return lang === "pt"
      ? `O limite diário do serviço gratuito de IA foi atingido. Ele se restabelece em aproximadamente ${daily[1]}.`
      : `The daily limit of the free AI service has been reached. It resets in about ${daily[1]}.`;
  const tr = ERRORS[msg];
  if (!tr || lang === "es") return msg;
  return lang === "pt" ? tr[0] : tr[1];
}
const offline = () => {
  // Detalle técnico solo en la consola; la persona ve un mensaje comprensible (criterio 7.3)
  console.warn(`[ARIA] el backend no respondió en ${API_BASE || "(mismo origen)"}: revisa VITE_API_URL y /api/health`);
  const lang = (document.documentElement.lang || "es").slice(0, 2);
  return lang === "pt"
    ? "Não foi possível conectar ao servidor da ARIA. Verifique sua conexão e tente novamente em alguns segundos."
    : lang === "en"
      ? "Could not reach the ARIA server. Check your connection and try again in a few seconds."
      : "No se pudo conectar con el servidor de ARIA. Revisa tu conexión y vuelve a intentarlo en unos segundos.";
};

const serverError = (status: number) => {
  const lang = (document.documentElement.lang || "es").slice(0, 2);
  return lang === "pt"
    ? `O servidor teve um problema (código ${status}). Tente novamente em alguns segundos.`
    : lang === "en"
      ? `The server had a problem (code ${status}). Try again in a few seconds.`
      : `El servidor tuvo un problema (código ${status}). Vuelve a intentarlo en unos segundos.`;
};

function withAuth(init: RequestInit = {}): RequestInit {
  const token = local.get("aria.token");
  if (!token) return init;
  return { ...init, headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${token}` } };
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(API_BASE + path, withAuth(init));
  if (res.status === 401 && path !== "/api/auth") window.dispatchEvent(new Event("aria:unauthorized"));
  const isJson = (res.headers.get("content-type") || "").includes("application/json");
  if (!isJson) throw new Error(offline());
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(localizeError(data.error || serverError(res.status)));
  return data as T;
}

const adminHeaders = (): Record<string, string> => ({
  "content-type": "application/json",
  "x-admin-token": session.get("aria.admin") || "",
});

const post = <T>(path: string, body: unknown, admin = false) =>
  request<T>(path, {
    method: "POST",
    headers: admin ? adminHeaders() : { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

// ------------------------------ Chat ---------------------------------
export interface ChatRequest {
  query: string;
  conversation_id?: string;
  client_id: string;
  lang: string;
  engine: string;
  web?: boolean;
  academic?: boolean;
  compare?: string[];
  /** Consultar solo un documento de la Biblioteca */
  focus_document?: string;
  history?: { role: string; content: string }[];
  attachments?: { name: string; text: string }[];
  dify_conversation_id?: string | null;
  /** Pregunta hecha dentro de una sala de trabajo: la respuesta queda en el chat del equipo */
  room_id?: string;
}

/** Abre el stream SSE de /api/chat y entrega cada evento a onEvent. */
export async function streamChat(body: ChatRequest, onEvent: (event: string, data: any) => void, signal?: AbortSignal) {
  const res = await fetch(
    API_BASE + "/api/chat",
    withAuth({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal }),
  );
  if (res.status === 401) window.dispatchEvent(new Event("aria:unauthorized"));
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    if (data.usage) publishUsage(data.usage);
    throw new Error(localizeError(data.error || `HTTP ${res.status}`));
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      let event = "message";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data += line.slice(5).trim();
      }
      if (!data) continue;
      try {
        const parsed = JSON.parse(data);
        if (parsed?.usage) publishUsage(parsed.usage);
        onEvent(event, parsed);
      } catch {
        /* ignorar bloque malformado */
      }
    }
  }
}

// --------------------------- Endpoints -------------------------------
export const getHealth = () => request<Health>("/api/health");
export const getUsage = () => request<Usage>("/api/usage");
export const listDocuments = () => request<{ documents: CorpusDocument[] }>("/api/documents").then((r) => r.documents);
export const deleteDocument = (id: string) =>
  request<{ ok: boolean }>(`/api/documents?id=${encodeURIComponent(id)}`, { method: "DELETE" });

export const conceptMap = (body: {
  query: string;
  answer: string;
  lang: string;
  sources: { n: number | string; title: string }[];
  academic: { n: string; authors: string; year: number | null }[];
}) => post<{ map: import("./types").ConceptMapData }>("/api/concept-map", body);

export const sendFeedback = (message_id: string, rating: 1 | -1, reason?: string) =>
  post<{ ok: boolean }>("/api/feedback", { message_id, rating, reason });

export const describeImage = (data: string, mime_type: string, lang: string) =>
  post<{ text: string; review: import("./types").ImageReview | null }>("/api/describe-image", { data, mime_type, lang });

export interface RetrieveResult {
  mode: string;
  reranked: boolean;
  evidence: string;
  timings: Record<string, number>;
  results: { n: number; title: string; page: number | null; section: string | null; rerank_score: number | null; similarity: number | null; excerpt: string }[];
}
export const retrieve = (query: string, opts: { mode: string; rerank: boolean; k: number }) =>
  post<RetrieveResult>("/api/retrieve", { query, ...opts });


// ---------------------------- Ingesta --------------------------------
export const ingest = <T = any>(body: unknown) => post<T>("/api/ingest", body);

export async function uploadToSignedUrl(url: string, file: File) {
  const res = await fetch(url, { method: "PUT", body: file, headers: { "content-type": "application/pdf", "x-upsert": "false" } });
  if (!res.ok) throw new Error(`Storage: HTTP ${res.status} ${await res.text().catch(() => "")}`);
}

// ---------------------------- Sesión ---------------------------------
export const authRequest = (body: unknown) => post<{ token: string; user: any }>("/api/auth", body);
export const getMe = () => request<{ user: any }>("/api/auth");

// --------------------- Herramientas de la redacción -------------------
export const runTool = <T = any>(body: Record<string, unknown>) => post<T>("/api/tools", body);

// ------------------------ Sala de redacción ---------------------------
export const createShare = (title: string, payload: unknown) => post<{ token: string }>("/api/share", { action: "create", title, payload });
export const getShare = (token: string) => request<{ share: any; comments: any[] }>(`/api/share?token=${encodeURIComponent(token)}`);
export const myShares = () => request<{ shares: any[] }>("/api/share?mine=1").then((r) => r.shares);
export const commentShare = (token: string, body: string) => post<{ ok: true }>("/api/share", { action: "comment", token, body });
export const reviewShare = (token: string, status: "aprobado" | "cambios", body: string) =>
  post<{ ok: true }>("/api/share", { action: "review", token, status, body });

// ------------------------ Registro de decisiones ----------------------
export const listDecisions = (all = false) => request<{ decisions: any[]; chain_ok: boolean; total: number }>(`/api/decisions${all ? "?all=1" : ""}`);
export const createDecision = (body: Record<string, unknown>) => post<{ decision: any }>("/api/decisions", body);


// ---------------------------- Imágenes --------------------------------
export const generateImage = (prompt: string, lang: string, style: string) =>
  post<{ allowed: boolean; reason?: string; image?: string; provider?: string; caption?: string; prompt_en?: string }>("/api/image", { prompt, lang, style });

// ---------------------------- Encuesta SUS ----------------------------
export interface SusSummary {
  n: number;
  mean: number | null;
  min: number | null;
  max: number | null;
  grade: string | null;
  by_role: Record<string, { n: number; mean: number }>;
  mine: { score: number; answers: number[]; role: string } | null;
}
export const getSus = () => request<SusSummary>("/api/sus");
export const sendSus = (answers: number[], role: string, comment: string) => post<{ score: number; grade: string }>("/api/sus", { answers, role, comment });
