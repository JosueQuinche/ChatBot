import { useEffect, useMemo, useState } from "react";
import { deleteDocument, listDocuments } from "../lib/api";
import { useApp } from "../lib/app";
import { session } from "../lib/storage";
import type { CorpusDocument, Lang } from "../lib/types";
import { countryName, useTranslatedList } from "../lib/translate";
import { Topbar } from "../components/Topbar";
import { IconChat, IconExternal, IconTarget, IconTrash, IconUpload } from "../components/Icons";
import { UploadDialog } from "../components/UploadDialog";
import { Spinner } from "../components/Controls";

const CT = {
 "es": {
  "title": "Biblioteca de documentos",
  "upload": "Subir documento",
  "closedHint": "Biblioteca verificada: ARIA responde solo con estos {n} documentos y cita la página exacta de cada uno. No busca en internet ni en otras fuentes.",
  "uploadedByYou": "Subido por ti",
  "uploadedByTeam": "Subido por la redacción",
  "focus": "Solo este",
  "openPdf": "Abrir el PDF",
  "openArticle": "Abrir el artículo",
  "openSource": "Abrir la fuente original",
  "libro": "Libro",
  "focusTitle": "Consultar únicamente este documento",
  "delete": "Eliminar",
  "deleteConfirm": "¿Eliminar «{t}» de la Biblioteca? ARIA dejará de usarlo.",
  "uploadHint": "¿Necesitas que ARIA sepa más de un tema? Sube libros, manuales o leyes en PDF con «Subir documento».",
  "add": "Añadir documento",
  "docs": "Documentos",
  "chunks": "Fragmentos indexados",
  "countries": "Países",
  "langs": "Idiomas",
  "search": "Buscar por título, organización o país…",
  "allLayers": "Todas las capas",
  "normativo": "Normativo",
  "guias": "Guías",
  "casos": "Casos",
  "allCountries": "Todos los países",
  "loading": "Cargando biblioteca…",
  "empty": "La biblioteca está vacía",
  "emptyHint": "Pulsa «Subir documento» y añade el primer PDF.",
  "fragments": "fragmentos",
  "fragment": "fragmento",
  "pages": "págs.",
  "source": "Fuente",
  "confirm": "¿Eliminar «{t}» y sus {n} fragmentos?",
  "status_processing": "procesando",
  "status_error": "error",
  "status_pausado": "a medias (se completa mañana)",
  "status_ready": "listo",
  "addTitle": "Añadir documento a la biblioteca",
  "addHelp": "El texto se extrae en tu navegador, se divide en fragmentos de ~1000 caracteres (solapamiento 200) respetando artículos y principios, y el backend los vectoriza por lotes. El PDF queda guardado para abrirlo desde cada cita.",
  "adminKey": "Clave de administración",
  "pdf": "Archivo PDF (con texto, no escaneado)",
  "docTitle": "Título · tal como quieres que aparezca en las citas",
  "org": "Organización emisora",
  "country": "País",
  "year": "Año",
  "type": "Tipo",
  "layer": "Capa",
  "language": "Idioma",
  "layerN": "Normativo (códigos, leyes)",
  "layerG": "Guía (IA, coberturas)",
  "layerC": "Caso documentado",
  "es": "Español",
  "pt": "Portugués",
  "en": "Inglés",
  "url": "URL oficial (opcional)",
  "preview": "Vista previa del primer fragmento",
  "noSection": "sin sección",
  "pg": "pág.",
  "index": "Indexar documento",
  "needKey": "Escribe la clave de administración (ADMIN_TOKEN).",
  "reading": "Leyendo PDF",
  "readingPage": "Leyendo página",
  "uploading": "Subiendo PDF",
  "readDone": "{p} páginas leídas · {c} fragmentos · {s} con sección detectada",
  "scanned": "No se encontró texto: el PDF parece escaneado (imagen). Usa una versión con texto.",
  "saved": "PDF guardado en Storage",
  "ready": "«{t}» listo para consultas",
  "codigo": "Código",
  "guia": "Guía",
  "ley": "Ley",
  "manual": "Manual",
  "caso": "Caso",
  "declaracion": "Declaración",
  "academico": "Artículos científicos",
  "articulo": "Artículo científico",
  "fromQuery": "Añadido desde una consulta",
  "article": "Artículo",
  "cleanup": "Limpiar errores",
  "cleaned": "{n} documento(s) con error eliminados. Ejecuta «npm start» para volver a cargarlos.",
  "growHint": "La biblioteca crece sola: cada artículo científico que ARIA cita en una respuesta se guarda aquí con su categoría.",
  "ask": "Preguntar",
  "askQ": "¿Qué establece «{t}» que sea relevante para el trabajo periodístico? Resume sus puntos clave con citas."
 },
 "pt": {
  "title": "Biblioteca de documentos",
  "upload": "Enviar documento",
  "closedHint": "Biblioteca verificada: a ARIA responde apenas com estes {n} documentos e cita a página exata de cada um. Não busca na internet nem em outras fontes.",
  "uploadedByYou": "Enviado por você",
  "uploadedByTeam": "Enviado pela redação",
  "focus": "Só este",
  "openPdf": "Abrir o PDF",
  "openArticle": "Abrir o artigo",
  "openSource": "Abrir a fonte original",
  "libro": "Livro",
  "focusTitle": "Consultar somente este documento",
  "delete": "Excluir",
  "deleteConfirm": "Excluir «{t}» da Biblioteca? A ARIA deixará de usá-lo.",
  "uploadHint": "Precisa que a ARIA saiba mais sobre um tema? Envie livros, manuais ou leis em PDF com «Enviar documento».",
  "add": "Adicionar documento",
  "docs": "Documentos",
  "chunks": "Trechos indexados",
  "countries": "Países",
  "langs": "Idiomas",
  "search": "Buscar por título, organização ou país…",
  "allLayers": "Todas as camadas",
  "normativo": "Normativo",
  "guias": "Guias",
  "casos": "Casos",
  "allCountries": "Todos os países",
  "loading": "Carregando biblioteca…",
  "empty": "A biblioteca está vazia",
  "emptyHint": "Clique em «Enviar documento» e adicione o primeiro PDF.",
  "fragments": "trechos",
  "fragment": "trecho",
  "pages": "págs.",
  "source": "Fonte",
  "confirm": "Excluir «{t}» e seus {n} trechos?",
  "status_processing": "processando",
  "status_error": "erro",
  "status_pausado": "pela metade (completa amanhã)",
  "status_ready": "pronto",
  "addTitle": "Adicionar documento à biblioteca",
  "addHelp": "O texto é extraído no seu navegador, dividido em trechos de ~1000 caracteres (sobreposição 200) respeitando artigos e princípios, e o backend os vetoriza em lotes. O PDF fica salvo para ser aberto a partir de cada citação.",
  "adminKey": "Chave de administração",
  "pdf": "Arquivo PDF (com texto, não digitalizado)",
  "docTitle": "Título · como você quer que apareça nas citações",
  "org": "Organização emissora",
  "country": "País",
  "year": "Ano",
  "type": "Tipo",
  "layer": "Camada",
  "language": "Idioma",
  "layerN": "Normativo (códigos, leis)",
  "layerG": "Guia (IA, coberturas)",
  "layerC": "Caso documentado",
  "es": "Espanhol",
  "pt": "Português",
  "en": "Inglês",
  "url": "URL oficial (opcional)",
  "preview": "Prévia do primeiro trecho",
  "noSection": "sem seção",
  "pg": "p.",
  "index": "Indexar documento",
  "needKey": "Digite a chave de administração (ADMIN_TOKEN).",
  "reading": "Lendo PDF",
  "readingPage": "Lendo página",
  "uploading": "Enviando PDF",
  "readDone": "{p} páginas lidas · {c} trechos · {s} com seção detectada",
  "scanned": "Nenhum texto encontrado: o PDF parece digitalizado (imagem). Use uma versão com texto.",
  "saved": "PDF salvo no Storage",
  "ready": "«{t}» pronto para consultas",
  "codigo": "Código",
  "guia": "Guia",
  "ley": "Lei",
  "manual": "Manual",
  "caso": "Caso",
  "declaracion": "Declaração",
  "academico": "Artigos científicos",
  "articulo": "Artigo científico",
  "fromQuery": "Adicionado a partir de uma consulta",
  "article": "Artigo",
  "cleanup": "Limpar erros",
  "cleaned": "{n} documento(s) com erro removidos. Execute «npm start» para recarregá-los.",
  "growHint": "A biblioteca cresce sozinha: cada artigo científico que a ARIA cita em uma resposta é salvo aqui com sua categoria.",
  "ask": "Perguntar",
  "askQ": "O que «{t}» estabelece de relevante para o trabalho jornalístico? Resuma os pontos principais com citações."
 },
 "en": {
  "title": "Document library",
  "upload": "Upload document",
  "closedHint": "Verified library: ARIA answers only with these {n} documents and cites the exact page of each one. It does not search the internet or other sources.",
  "uploadedByYou": "Uploaded by you",
  "uploadedByTeam": "Uploaded by the newsroom",
  "focus": "Only this",
  "openPdf": "Open the PDF",
  "openArticle": "Open the article",
  "openSource": "Open the original source",
  "libro": "Book",
  "focusTitle": "Query this document only",
  "delete": "Delete",
  "deleteConfirm": "Delete “{t}” from the Library? ARIA will stop using it.",
  "uploadHint": "Want ARIA to know more about a topic? Upload books, manuals or laws as PDF with “Upload document”.",
  "add": "Add document",
  "docs": "Documents",
  "chunks": "Indexed excerpts",
  "countries": "Countries",
  "langs": "Languages",
  "search": "Search by title, organisation or country…",
  "allLayers": "All layers",
  "normativo": "Normative",
  "guias": "Guides",
  "casos": "Cases",
  "allCountries": "All countries",
  "loading": "Loading library…",
  "empty": "The library is empty",
  "emptyHint": "Click “Upload document” and add the first PDF.",
  "fragments": "excerpts",
  "fragment": "excerpt",
  "pages": "pp.",
  "source": "Source",
  "confirm": "Delete “{t}” and its {n} excerpts?",
  "status_processing": "processing",
  "status_error": "error",
  "status_pausado": "half loaded (finishes tomorrow)",
  "status_ready": "ready",
  "addTitle": "Add a document to the library",
  "addHelp": "Text is extracted in your browser, split into ~1000-character excerpts (200 overlap) that respect articles and principles, and the backend embeds them in batches. The PDF is stored so it opens from every citation.",
  "adminKey": "Admin key",
  "pdf": "PDF file (with text, not scanned)",
  "docTitle": "Title · as you want it to appear in citations",
  "org": "Issuing organisation",
  "country": "Country",
  "year": "Year",
  "type": "Type",
  "layer": "Layer",
  "language": "Language",
  "layerN": "Normative (codes, laws)",
  "layerG": "Guide (AI, coverage)",
  "layerC": "Documented case",
  "es": "Spanish",
  "pt": "Portuguese",
  "en": "English",
  "url": "Official URL (optional)",
  "preview": "Preview of the first excerpt",
  "noSection": "no section",
  "pg": "p.",
  "index": "Index document",
  "needKey": "Enter the admin key (ADMIN_TOKEN).",
  "reading": "Reading PDF",
  "readingPage": "Reading page",
  "uploading": "Uploading PDF",
  "readDone": "{p} pages read · {c} excerpts · {s} with a detected section",
  "scanned": "No text found: the PDF looks scanned (image). Use a text version.",
  "saved": "PDF saved to Storage",
  "ready": "“{t}” ready for queries",
  "codigo": "Code",
  "guia": "Guide",
  "ley": "Law",
  "manual": "Manual",
  "caso": "Case",
  "declaracion": "Declaration",
  "academico": "Scientific articles",
  "articulo": "Scientific article",
  "fromQuery": "Added from a query",
  "article": "Article",
  "cleanup": "Clean up errors",
  "cleaned": "{n} document(s) with errors removed. Run “npm start” to load them again.",
  "growHint": "The library grows by itself: every scientific article ARIA cites in an answer is saved here with its category.",
  "ask": "Ask",
  "askQ": "What does “{t}” establish that matters for journalistic work? Summarise its key points with citations."
 }
} as const;
export function CorpusPage() {
  const { lang, navigate, health } = useApp();
  // Biblioteca cerrada: solo los documentos verificados; no se suben otros
  const closed = health?.library?.closed !== false;
  const T = CT[lang];
  const [docs, setDocs] = useState<CorpusDocument[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [layer, setLayer] = useState("");
  const [country, setCountry] = useState("");
  const [uploading, setUploading] = useState(false);
  // Abre el chat con la consulta enfocada en un documento
  const focusOn = (d: { id: string; title: string }, question?: string) => {
    session.set("aria.focus", JSON.stringify({ id: d.id, title: d.title }));
    if (question) session.set("aria.pending", question);
    navigate("chat");
  };

  const load = () =>
    listDocuments()
      .then((d) => {
        setDocs(d);
        setError(null);
      })
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);

  const countries = useMemo(() => [...new Set((docs || []).map((d) => d.country).filter(Boolean))] as string[], [docs]);
  // Títulos y organismos en el idioma elegido (los originales se conservan para buscar y citar)
  const all = docs || [];
  const trTitle = useTranslatedList(all.map((d) => d.title), all.map((d) => (d.language as Lang) || null));
  const trOrg = useTranslatedList(all.map((d) => d.organization || ""));
  const shownTitle = new Map(all.map((d, i) => [d.id, trTitle[i]]));
  const shownOrg = new Map(all.map((d, i) => [d.id, trOrg[i]]));
  const filtered = all.filter(
    (d) =>
      (!layer || d.layer === layer) &&
      (!country || d.country === country) &&
      (!q || `${d.title} ${shownTitle.get(d.id)} ${d.organization} ${shownOrg.get(d.id)} ${d.country} ${countryName(d.country, lang)}`.toLowerCase().includes(q.toLowerCase())),
  );
  const totalChunks = (docs || []).reduce((s, d) => s + (d.chunk_count || 0), 0);


  return (
    <>
      <Topbar>
        <h1 className="page-title">{T.title}</h1>
        <div className="top-tools">
          {!closed && (
            <button type="button" className="g-btn small" onClick={() => setUploading(true)}>
              <IconUpload /> {T.upload}
            </button>
          )}
        </div>
      </Topbar>

      <div className="page">
        <div className="tiles">
          <div className="tile">
            <span>{T.docs}</span>
            <strong>{docs?.filter((d) => d.status === "ready").length ?? "—"}</strong>
          </div>
          <div className="tile">
            <span>{T.chunks}</span>
            <strong>{docs ? totalChunks.toLocaleString() : "—"}</strong>
          </div>
          <div className="tile">
            <span>{T.countries}</span>
            <strong>{docs ? countries.length : "—"}</strong>
          </div>
          <div className="tile">
            <span>{T.langs}</span>
            <strong>{docs ? new Set(docs.map((d) => d.language)).size : "—"}</strong>
          </div>
        </div>


        <p className="grow-hint">
          {closed ? T.closedHint.replace("{n}", String(docs?.filter((d) => d.status === "ready").length ?? "")) : `${T.growHint} ${T.uploadHint}`}
        </p>
        <div className="filters">
          <input className="input" placeholder={T.search} value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="select" value={layer} onChange={(e) => setLayer(e.target.value)}>
            <option value="">{T.allLayers}</option>
            <option value="normativo">{T.normativo}</option>
            <option value="guia">{T.guias}</option>
            <option value="caso">{T.casos}</option>
            <option value="academico">{T.academico}</option>
          </select>
          <select className="select" value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="">{T.allCountries}</option>
            {countries.map((c) => (
              <option key={c} value={c}>
                {countryName(c, lang)}
              </option>
            ))}
          </select>
        </div>

        {error && <div className="banner warn">{error}</div>}
        {!docs && !error && (
          <p className="muted">
            <Spinner /> {T.loading}
          </p>
        )}
        {docs && docs.length === 0 && (
          <div className="empty">
            <h3>{T.empty}</h3>
            <p>{T.emptyHint}</p>
          </div>
        )}

        <div className="doc-grid">
          {filtered.map((d) => (
            <article key={d.id} className="doc-card">
              <div className="doc-top">
                <span className={`pill layer-${d.layer}`}>{d.layer === "normativo" ? T.normativo : d.layer === "guia" ? T.guia : d.layer === "caso" ? T.caso : d.layer === "academico" ? T.academico : d.layer}</span>
                <span className="pill">{(T as Record<string, string>)[d.doc_type] || d.doc_type}</span>
                <span className="pill">{d.language.toUpperCase()}</span>
                {d.status !== "ready" && <span className={`pill status-${d.status}`}>{T[`status_${d.status}`]}</span>}
              </div>
              {d.mine && (
                <button
                  type="button"
                  className="icon-btn tiny doc-del"
                  aria-label={T.delete}
                  title={T.delete}
                  onClick={async () => {
                    if (!window.confirm(T.deleteConfirm.replace("{t}", d.title))) return;
                    try {
                      await deleteDocument(d.id);
                      load();
                    } catch (e) {
                      setError((e as Error).message);
                    }
                  }}
                >
                  <IconTrash />
                </button>
              )}
              {d.origin === "consulta" && <span className="from-query">{T.fromQuery}</span>}
              {d.origin === "usuario" && <span className="from-query uploaded">{d.mine ? T.uploadedByYou : T.uploadedByTeam}</span>}
              <h3 lang={shownTitle.get(d.id) !== d.title ? lang : d.language}>{shownTitle.get(d.id)}</h3>
              {d.authors && d.authors !== d.organization && <p className="small doc-authors">{d.authors}</p>}
              {[d.organization, d.country, d.year].some(Boolean) && (
                <p className="muted small">{[shownOrg.get(d.id), countryName(d.country, lang), d.year].filter(Boolean).join(" · ")}</p>
              )}
              <p className="small">
                {d.chunk_count} {d.chunk_count === 1 ? T.fragment : T.fragments}{d.pages ? ` · ${d.pages} ${T.pages}` : ""}
              </p>
              <div className="doc-actions">
                <button
                  type="button"
                  className="chip-btn ask-doc"
                  onClick={() => {
                    session.set("aria.pending", T.askQ.replace("{t}", d.title));
                    navigate("chat");
                  }}
                >
                  <IconChat /> {T.ask}
                </button>
                <button type="button" className="chip-btn focus-doc" title={T.focusTitle} onClick={() => focusOn(d)}>
                  <IconTarget /> {T.focus}
                </button>
                {d.file_url && (
                  <a className="chip-btn icon-only" href={d.file_url} target="_blank" rel="noreferrer" title={T.openPdf} aria-label={T.openPdf}>
                    <IconExternal />
                  </a>
                )}
                {d.source_url && (
                  <a
                    className="chip-btn icon-only"
                    href={d.source_url}
                    target="_blank"
                    rel="noreferrer"
                    title={d.doc_type === "articulo" ? T.openArticle : T.openSource}
                    aria-label={d.doc_type === "articulo" ? T.openArticle : T.openSource}
                  >
                    <IconExternal />
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>
      {uploading && (
        <UploadDialog
          countries={countries}
          onClose={() => {
            setUploading(false);
            load();
          }}
          onDone={(doc) => {
            setUploading(false);
            focusOn(doc, T.askQ.replace("{t}", doc.title));
          }}
        />
      )}
    </>
  );
}

// ------------------------------------------------------------------
