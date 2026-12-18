export type Lang = "es" | "pt" | "en";
export type Engine = "aria" | "dify";
export type Evidence = "alto" | "parcial" | "sin_respaldo" | null;

export interface Source {
  n: number;
  chunk_id?: number;
  document_id?: string;
  title: string;
  organization?: string | null;
  country?: string | null;
  year?: number | null;
  language?: string | null;
  layer?: string | null;
  section?: string | null;
  page?: number | null;
  content?: string;
  excerpt?: string;
  similarity?: number | null;
  rerank_score?: number | null;
  rrf_score?: number | null;
  file_url?: string | null;
  source_url?: string | null;
}

export interface WebSource {
  n: string;
  title: string;
  url: string;
  content: string;
  published?: string | null;
}

export interface AcademicSource {
  n: string;
  id: string;
  title: string;
  authors: string;
  author_list?: string[];
  year: number | null;
  venue: string | null;
  doi: string | null;
  url: string;
  pdf_url: string | null;
  oa: boolean;
  lang: string | null;
  cited_by: number;
  content: string;
  apa: string;
  score?: number | null;
  fallback?: boolean;
  query?: string;
  title_lang?: string;
  abstract_lang?: string;
  translated?: boolean;
  content_original?: string;
}

export type RiskType =
  | "menor" | "victima" | "herido_o_fallecido" | "violencia_explicita" | "desnudez" | "persona_identificable"
  | "datos_personales" | "documento_identidad" | "matricula_vehiculo" | "ubicacion_identificable"
  | "simbolo_sensible" | "posible_ia" | "posible_edicion" | "marca_o_logo" | "contenido_de_terceros";

export interface ImageReview {
  description: string;
  visible_text: string;
  faces: { box: number[]; minor: boolean }[];
  risks: { type: RiskType; severity: "alto" | "medio" | "bajo"; detail: string }[];
  ai_signals: string[];
}

export interface ImageMeta {
  format: string;
  width: number;
  height: number;
  size: number;
  make?: string;
  model?: string;
  lens?: string;
  software?: string;
  dateOriginal?: string;
  dateModified?: string;
  artist?: string;
  copyright?: string;
  description?: string;
  creatorTool?: string;
  gps?: { lat: number; lon: number } | null;
  c2pa: boolean;
  aiMarkers: string[];
  editedWith: string[];
  hasExif: boolean;
}

export interface Attachment {
  id: string;
  name: string;
  kind: "image" | "document";
  text: string;
  status: "processing" | "ready" | "error" | "pausado";
  file?: File;
  preview?: string;
  meta?: ImageMeta | null;
  review?: ImageReview | null;
  visionError?: string;
}

export type MapNodeType = "actor" | "principio" | "norma" | "riesgo" | "evidencia" | "opcion";
export interface ConceptMapData {
  title: string;
  center: string;
  nodes: { id: string; label: string; type: MapNodeType; detail: string; refs: string[] }[];
  edges: { from: string; to: string; label: string }[];
}

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
  sources?: Source[];
  web?: WebSource[];
  academic?: AcademicSource[];
  map?: ConceptMapData;
  image?: { id: string; caption: string; provider: string; style: string; prompt: string; blocked?: boolean };
  redacted?: number;
  evidence?: Evidence;
  lang?: Lang;
  engine?: Engine;
  latencyMs?: number;
  serverId?: string | null;
  attachments?: { name: string; kind: string; risks?: number; high?: number }[];
  feedback?: 1 | -1;
  /** Preguntas de seguimiento propuestas para esta respuesta */
  followups?: string[];
  /** idioma en que llegaron las preguntas sugeridas */
  followupsLang?: Lang;
  error?: boolean;
  pending?: boolean;
}

export interface Chat {
  id: string;
  title: string;
  engine: Engine;
  messages: Message[];
  difyConversationId?: string | null;
  updatedAt: number;
}

export interface CorpusDocument {
  id: string;
  title: string;
  organization: string | null;
  country: string | null;
  year: number | null;
  doc_type: string;
  layer: string;
  language: string;
  source_url: string | null;
  storage_path: string | null;
  file_url: string | null;
  pages: number | null;
  chunk_count: number;
  status: "processing" | "ready" | "error" | "pausado";
  created_at: string;
  origin?: string | null;
  authors?: string | null;
  abstract?: string | null;
  /** El documento lo subió la persona con sesión (puede borrarlo) */
  mine?: boolean;
}

export interface Health {
  ok: boolean;
  services: Record<string, boolean>;
  /** Biblioteca cerrada: solo los documentos verificados del proyecto */
  library?: { closed: boolean };
  auth?: { google_client_id: string | null; invite_required: boolean };
  models: Record<string, string>;
}

export interface Stats {
  documents: number;
  chunks: number;
  conversations: number;
  questions: number;
  avg_latency_ms: number;
  feedback_up: number;
  feedback_down: number;
  by_evidence: Record<string, number>;
  by_lang: Record<string, number>;
  by_country: Record<string, number>;
}
