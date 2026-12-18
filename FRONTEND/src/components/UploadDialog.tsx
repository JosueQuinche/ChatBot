// «Subir documento»: el periodista añade a la Biblioteca un PDF propio (libro, manual de estilo,
// ley de otro país, código de su medio). El texto se extrae y se segmenta en el navegador
// (pdf.js); el backend vectoriza los fragmentos por lotes. ARIA lo usa desde ese momento.
import { useEffect, useMemo, useState } from "react";
import { deleteDocument, ingest, uploadToSignedUrl } from "../lib/api";
import { useApp } from "../lib/app";
import { chunkPages, extractPages, type Chunk } from "../lib/pdf";
import { IconX } from "./Icons";
import { Spinner } from "./Controls";

const TYPES = ["libro", "ley", "codigo", "guia", "manual", "articulo", "declaracion", "caso"] as const;
type DocType = (typeof TYPES)[number];
// La capa se deduce del tipo: lo normativo se cita como norma; el resto, como guía o evidencia
const LAYER: Record<DocType, string> = { ley: "normativo", codigo: "normativo", declaracion: "normativo", caso: "caso", articulo: "academico", libro: "guia", guia: "guia", manual: "guia" };
const MAX_MB = 40;
const BATCH = 25;
const MAX_CHUNKS = 900; // igual que UPLOAD_MAX_CHUNKS del backend

const TX = {
  es: {
    title: "Subir documento a la Biblioteca",
    help: "Añade libros, manuales de estilo, leyes de otros países o el código de ética de tu medio. ARIA leerá el PDF, lo dividirá por artículos y lo usará para responder con citas a la página exacta.",
    file: "Archivo PDF (con texto seleccionable, no escaneado)",
    docTitle: "Título (así aparecerá en las citas)",
    authors: "Autor u organización",
    country: "País",
    year: "Año",
    type: "Tipo de documento",
    language: "Idioma del documento",
    types: { libro: "Libro", ley: "Ley", codigo: "Código de ética", guia: "Guía", manual: "Manual de estilo", articulo: "Artículo científico", declaracion: "Declaración", caso: "Caso documentado" },
    langs: { es: "Español", pt: "Portugués", en: "Inglés" },
    submit: "Subir y procesar",
    cancel: "Cancelar",
    close: "Cerrar",
    reading: "Leyendo página {i} de {n}…",
    split: "{p} páginas · {c} fragmentos ({s} con artículo o sección detectados)",
    uploadingPdf: "Guardando el PDF…",
    indexing: "Procesando fragmentos {i} de {n}…",
    done: "«{t}» ya está en la Biblioteca. Puedes consultarlo ahora.",
    exists: "Ya hay un documento con ese título en la Biblioteca.",
    scanned: "No se encontró texto: el PDF parece escaneado (una imagen). Usa una versión con texto seleccionable.",
    tooBig: "El archivo supera {m} MB.",
    tooMany: "Este PDF genera {c} fragmentos y el máximo por documento es {m}. Divídelo por capítulos y súbelos por separado.",
    notPdf: "Elige un archivo PDF.",
    needTitle: "Escribe un título.",
    quotaHint: "Los documentos grandes consumen la cuota gratuita diaria de la IA. Si se agota, vuelve a subirlo mañana.",
    ask: "Consultar este documento",
  },
  pt: {
    title: "Enviar documento para a Biblioteca",
    help: "Adicione livros, manuais de redação, leis de outros países ou o código de ética do seu veículo. A ARIA lê o PDF, divide-o por artigos e o usa para responder com citações da página exata.",
    file: "Arquivo PDF (com texto selecionável, não digitalizado)",
    docTitle: "Título (assim aparecerá nas citações)",
    authors: "Autor ou organização",
    country: "País",
    year: "Ano",
    type: "Tipo de documento",
    language: "Idioma do documento",
    types: { libro: "Livro", ley: "Lei", codigo: "Código de ética", guia: "Guia", manual: "Manual de redação", articulo: "Artigo científico", declaracion: "Declaração", caso: "Caso documentado" },
    langs: { es: "Espanhol", pt: "Português", en: "Inglês" },
    submit: "Enviar e processar",
    cancel: "Cancelar",
    close: "Fechar",
    reading: "Lendo página {i} de {n}…",
    split: "{p} páginas · {c} trechos ({s} com artigo ou seção detectados)",
    uploadingPdf: "Salvando o PDF…",
    indexing: "Processando trechos {i} de {n}…",
    done: "«{t}» já está na Biblioteca. Você pode consultá-lo agora.",
    exists: "Já existe um documento com esse título na Biblioteca.",
    scanned: "Nenhum texto encontrado: o PDF parece digitalizado (uma imagem). Use uma versão com texto selecionável.",
    tooBig: "O arquivo passa de {m} MB.",
    tooMany: "Este PDF gera {c} trechos e o máximo por documento é {m}. Divida-o por capítulos e envie-os separadamente.",
    notPdf: "Escolha um arquivo PDF.",
    needTitle: "Escreva um título.",
    quotaHint: "Documentos grandes consomem a cota gratuita diária da IA. Se ela acabar, envie novamente amanhã.",
    ask: "Consultar este documento",
  },
  en: {
    title: "Upload a document to the Library",
    help: "Add books, style guides, laws from other countries or your outlet's code of ethics. ARIA reads the PDF, splits it by article and uses it to answer with citations to the exact page.",
    file: "PDF file (with selectable text, not scanned)",
    docTitle: "Title (as it will appear in citations)",
    authors: "Author or organisation",
    country: "Country",
    year: "Year",
    type: "Document type",
    language: "Document language",
    types: { libro: "Book", ley: "Law", codigo: "Code of ethics", guia: "Guide", manual: "Style guide", articulo: "Scientific article", declaracion: "Declaration", caso: "Documented case" },
    langs: { es: "Spanish", pt: "Portuguese", en: "English" },
    submit: "Upload and process",
    cancel: "Cancel",
    close: "Close",
    reading: "Reading page {i} of {n}…",
    split: "{p} pages · {c} excerpts ({s} with a detected article or section)",
    uploadingPdf: "Saving the PDF…",
    indexing: "Processing excerpts {i} of {n}…",
    done: "“{t}” is now in the Library. You can query it now.",
    exists: "There is already a document with that title in the Library.",
    scanned: "No text found: the PDF looks scanned (an image). Use a version with selectable text.",
    tooBig: "The file exceeds {m} MB.",
    tooMany: "This PDF produces {c} excerpts and the maximum per document is {m}. Split it by chapter and upload the parts separately.",
    notPdf: "Choose a PDF file.",
    needTitle: "Write a title.",
    quotaHint: "Large documents use up the daily free AI quota. If it runs out, upload it again tomorrow.",
    ask: "Query this document",
  },
} as const;

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
const titleFromFile = (name: string) =>
  name
    .replace(/\.pdf$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^./, (c) => c.toUpperCase());

export function UploadDialog({ countries, onClose, onDone }: { countries: string[]; onClose: () => void; onDone: (doc: { id: string; title: string }) => void }) {
  const { lang } = useApp();
  const T = TX[lang];
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState({ title: "", authors: "", country: "", year: "", type: "libro" as DocType, language: lang as string });
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ text: string; pct: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string; title: string } | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const canSubmit = useMemo(() => !!file && form.title.trim().length > 2 && !busy, [file, form.title, busy]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [busy, onClose]);

  const pick = (f: File | null) => {
    setError(null);
    if (!f) return;
    if (f.type !== "application/pdf" && !/\.pdf$/i.test(f.name)) return setError(T.notPdf);
    if (f.size > MAX_MB * 1024 * 1024) return setError(fill(T.tooBig, { m: MAX_MB }));
    setFile(f);
    setForm((x) => ({ ...x, title: x.title || titleFromFile(f.name) }));
  };

  async function submit() {
    if (!file) return;
    if (form.title.trim().length < 3) return setError(T.needTitle);
    setBusy(true);
    setError(null);
    let docId: string | null = null;
    try {
      // 1) Texto y fragmentos en el navegador
      const pages = await extractPages(file, (i, n) => setProgress({ text: fill(T.reading, { i, n }), pct: (i / n) * 30 }));
      const chunks: Chunk[] = chunkPages(pages);
      if (!chunks.length) throw new Error(T.scanned);
      if (chunks.length > MAX_CHUNKS) throw new Error(fill(T.tooMany, { c: chunks.length, m: MAX_CHUNKS }));
      setProgress({ text: fill(T.split, { p: pages.length, c: chunks.length, s: chunks.filter((c) => c.section).length }), pct: 32 });

      // 2) PDF original (para abrir cada cita en su página) y registro del documento
      setProgress({ text: T.uploadingPdf, pct: 35 });
      const up = await ingest<{ path: string; upload_url: string }>({ action: "upload-url", filename: file.name });
      await uploadToSignedUrl(up.upload_url, file);
      const created = await ingest<{ document: { id: string; title: string }; exists?: boolean; max_chunks?: number | null }>({
        action: "create",
        doc: {
          title: form.title.trim(),
          organization: form.authors.trim() || null,
          authors: form.authors.trim() || null,
          country: form.country.trim() || null,
          year: Number(form.year) || null,
          doc_type: form.type,
          layer: LAYER[form.type],
          language: form.language,
          storage_path: up.path,
          pages: pages.length,
        },
      });
      if (created.exists) throw new Error(T.exists);
      docId = created.document.id;
      if (created.max_chunks && chunks.length > created.max_chunks) throw new Error(fill(T.tooMany, { c: chunks.length, m: created.max_chunks }));

      // 3) Vectorización por lotes
      for (let i = 0; i < chunks.length; i += BATCH) {
        setProgress({ text: fill(T.indexing, { i: Math.min(i + BATCH, chunks.length), n: chunks.length }), pct: 38 + (i / chunks.length) * 60 });
        await ingest({ action: "chunks", document_id: docId, chunks: chunks.slice(i, i + BATCH) });
      }
      await ingest({ action: "finish", document_id: docId });
      setProgress({ text: fill(T.done, { t: created.document.title }), pct: 100 });
      setDone({ id: docId, title: created.document.title });
    } catch (e) {
      // Una carga interrumpida no deja restos: se borra el documento a medias
      if (docId) await deleteDocument(docId).catch(() => ingest({ action: "fail", document_id: docId }).catch(() => {}));
      setError((e as Error).message);
      setProgress(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lab-overlay" role="dialog" aria-modal="true" aria-label={T.title} onClick={() => !busy && onClose()}>
      <div className="dlg dissolve upload-dlg" onClick={(e) => e.stopPropagation()}>
        <header className="dlg-head">
          <strong>{T.title}</strong>
          <button type="button" className="icon-btn" aria-label={T.close} onClick={onClose} disabled={busy}>
            <IconX />
          </button>
        </header>
        <p className="dlg-hint">{T.help}</p>

        {!done && (
          <div className="upload-form">
            <label className={`drop ${file ? "has-file" : ""}`}>
              <input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={(e) => pick(e.target.files?.[0] || null)} />
              <span>{file ? `${file.name} · ${(file.size / 1024 / 1024).toFixed(1)} MB` : T.file}</span>
            </label>
            <label className="field wide">
              <span>{T.docTitle}</span>
              <input className="input" value={form.title} onChange={set("title")} disabled={busy} maxLength={200} />
            </label>
            <label className="field">
              <span>{T.type}</span>
              <select className="select" value={form.type} onChange={set("type")} disabled={busy}>
                {TYPES.map((t) => (
                  <option key={t} value={t}>
                    {T.types[t]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{T.authors}</span>
              <input className="input" value={form.authors} onChange={set("authors")} disabled={busy} maxLength={200} />
            </label>
            <label className="field">
              <span>{T.country}</span>
              <input className="input" list="upload-countries" value={form.country} onChange={set("country")} disabled={busy} maxLength={80} />
              <datalist id="upload-countries">
                {["Ecuador", "Argentina", "Perú", "Colombia", "México", "Chile", "Bolivia", "Brasil", "España", "Internacional", ...countries]
                  .filter((c, i, a) => a.indexOf(c) === i)
                  .map((c) => (
                    <option key={c} value={c} />
                  ))}
              </datalist>
            </label>
            <label className="field">
              <span>{T.year}</span>
              <input className="input" inputMode="numeric" value={form.year} onChange={set("year")} disabled={busy} maxLength={4} />
            </label>
            <label className="field">
              <span>{T.language}</span>
              <select className="select" value={form.language} onChange={set("language")} disabled={busy}>
                {(["es", "pt", "en"] as const).map((l) => (
                  <option key={l} value={l}>
                    {T.langs[l]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        {progress && (
          <div className="upload-progress" aria-live="polite">
            <div className="bar">
              <i style={{ width: `${progress.pct}%` }} />
            </div>
            <span>
              {busy && <Spinner />} {progress.text}
            </span>
          </div>
        )}
        {error && <p className="upload-error">{error}</p>}
        {!done && !busy && <p className="dlg-hint small">{T.quotaHint}</p>}

        <div className="dlg-foot">
          {done ? (
            <>
              <button type="button" className="g-btn ghost" onClick={onClose}>
                {T.close}
              </button>
              <button type="button" className="g-btn" onClick={() => onDone(done)}>
                {T.ask}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="g-btn ghost" onClick={onClose} disabled={busy}>
                {T.cancel}
              </button>
              <button type="button" className="g-btn" onClick={submit} disabled={!canSubmit}>
                {busy ? <Spinner /> : null} {T.submit}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
