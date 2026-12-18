// Panel lateral de verificación: fragmento citado + PDF abierto en la página exacta.
import { useEffect, useState } from "react";
import { useApp } from "../lib/app";
import type { AcademicSource, Source, WebSource } from "../lib/types";
import { IconExternal, IconX } from "./Icons";
import { LangSelect, ScoreBar } from "./Controls";
import { PdfViewer } from "./PdfViewer";
import { viewerHref } from "../lib/highlight";
import { countryName, retryTranslation, useTranslated } from "../lib/translate";
import type { Lang } from "../lib/types";

export function SourceDrawer({
  source,
  web,
  academic,
  onClose,
}: {
  source?: Source | null;
  web?: WebSource | null;
  academic?: AcademicSource | null;
  onClose: () => void;
}) {
  const { t, lang } = useApp();
  const [copied, setCopied] = useState(false);
  const [original, setOriginal] = useState(false);
  const [fragOriginal, setFragOriginal] = useState(false);
  // Título, organismo y fragmento en el idioma elegido. El PDF se resalta con el texto ORIGINAL,
  // que es el que está en el documento.
  const srcLang = ((source?.language as Lang) || null) as Lang | null;
  const tTitle = useTranslated(source?.title || "", srcLang, "plain", Boolean(source)).text;
  const tOrg = useTranslated(source?.organization || "", null, "plain", Boolean(source?.organization)).text;
  const rawFrag = source?.content || source?.excerpt || "";
  const tFrag = useTranslated(rawFrag, srcLang, "md", Boolean(source) && !fragOriginal);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!source && !web && !academic) return null;
  const pdfSrc = source?.file_url ? `${source.file_url}#page=${source.page || 1}` : null;
  const cited = source?.content || source?.excerpt || "";

  return (
    <>
      <div className="drawer-scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label={t("src.verify")}>
        <header className="drawer-head">
          <div>
            <span className={`cite static ${academic ? "cite-acad" : ""}`}>{source ? source.n : web ? web.n : academic?.n}</span>
            <strong>{source ? tTitle : web ? web.title : academic?.title}</strong>
          </div>
          <LangSelect />
          <button type="button" className="icon-btn" aria-label={t("src.close")} onClick={onClose}>
            <IconX />
          </button>
        </header>

        {source && (
          <div className="drawer-body">
            <p className="meta">
              {[tOrg, countryName(source.country, lang), source.year].filter(Boolean).join(" · ")}
              {source.section && <span className="pill">{source.section}</span>}
              {source.page && (
                <span className="pill">
                  {t("chat.page")} {source.page}
                </span>
              )}
            </p>
            {source.rerank_score != null && (
              <p className="meta">
                {t("src.relevance")} <ScoreBar value={source.rerank_score} /> {source.rerank_score.toFixed(2)}
              </p>
            )}
            <blockquote className="fragment fragment-marked" lang={fragOriginal || !tFrag.translated ? srcLang || undefined : lang}>
              {plainFragment(fragOriginal ? cited : tFrag.text)}
            </blockquote>
            {!fragOriginal && (tFrag.failed || tFrag.partial) ? (
              <p className="tr-note tr-failed">
                {tFrag.failed ? t("tr.failed") : t("tr.partial")}
                <button type="button" className="linklike" onClick={() => retryTranslation(rawFrag, "md", lang)}>
                  {t("tr.retry")}
                </button>
              </p>
            ) : (tFrag.translated || tFrag.loading || fragOriginal) && (
              <p className="tr-note">
                {tFrag.loading && !fragOriginal ? t("tr.loading") : fragOriginal ? t("tr.showingOriginal") : t("tr.fragment")}
                {!tFrag.loading && (
                  <button type="button" className="linklike" onClick={() => setFragOriginal((v) => !v)}>
                    {fragOriginal ? t("tr.showTranslation") : t("tr.showOriginal")}
                  </button>
                )}
              </p>
            )}
            {pdfSrc && source.file_url ? (
              <>
                <div className="drawer-actions">
                  <a
                    className="btn btn-ghost"
                    href={viewerHref(source.file_url, source.page || 1, cited, source.title)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <IconExternal /> {t("chat.openPdf")} — {t("chat.page")} {source.page || 1}
                  </a>
                  <a className="btn btn-ghost btn-quiet" href={pdfSrc} target="_blank" rel="noreferrer">
                    {t("pdf.original")}
                  </a>
                </div>
                <PdfViewer
                  key={`${source.file_url}#${source.page}#${source.n}`}
                  url={source.file_url}
                  page={source.page || 1}
                  fragment={cited}
                  title={source.title}
                  labels={{
                    loading: t("pdf.loading"),
                    page: t("pdf.page"),
                    error: t("pdf.error"),
                    marked: t("pdf.marked"),
                    noMatch: t("pdf.noMatch"),
                  }}
                />
              </>
            ) : (
              source.source_url && (
                <a className="btn btn-ghost" href={source.source_url} target="_blank" rel="noreferrer">
                  <IconExternal /> {t("chat.openPdf")}
                </a>
              )
            )}
          </div>
        )}

        {academic && (
          <div className="drawer-body">
            <p className="meta">
              {[academic.authors, academic.year, academic.venue].filter(Boolean).join(" · ")}
              {(academic.title_lang || academic.lang) && <span className="pill">{(academic.title_lang || academic.lang || "").toUpperCase()}</span>}
              {academic.oa && <span className="pill">{t("chat.oa")}</span>}
              {academic.cited_by > 0 && (
                <span className="pill">
                  {academic.cited_by} {t("chat.citedBy")}
                </span>
              )}
              {academic.fallback && <span className="pill">{t("chat.otherLang")}</span>}
            </p>
            <p className="small muted abstract-head">
              {t("src.abstract")}
              {academic.translated && (
                <>
                  {" · "}
                  {(original ? "" : t("chat.translatedFrom").replace("{x}", t(`lang.${academic.abstract_lang || "en"}` as never) || academic.abstract_lang || ""))}
                  <button type="button" className="linklike" onClick={() => setOriginal((v) => !v)}>
                    {original ? t("chat.showTranslation") : t("chat.showOriginal")}
                  </button>
                </>
              )}
            </p>
            <blockquote className="fragment" lang={original ? academic.abstract_lang : undefined}>
              {original && academic.content_original ? academic.content_original : academic.content}
            </blockquote>
            <p className="apa">{academic.apa}</p>
            <div className="drawer-actions">
              <a className="btn btn-ghost" href={academic.url} target="_blank" rel="noreferrer">
                <IconExternal /> {t("chat.openArticle")}
              </a>
              {academic.pdf_url && (
                <a className="btn btn-ghost" href={academic.pdf_url} target="_blank" rel="noreferrer">
                  <IconExternal /> PDF
                </a>
              )}
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() =>
                  navigator.clipboard?.writeText(academic.apa).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  })
                }
              >
                {copied ? t("chat.apaCopied") : t("chat.copyApa")}
              </button>
            </div>
            <p className="small muted">OpenAlex · openalex.org</p>
          </div>
        )}

        {web && (
          <div className="drawer-body">
            {web.published && <p className="meta">{web.published}</p>}
            <blockquote className="fragment">{web.content}</blockquote>
            <a className="btn btn-ghost" href={web.url} target="_blank" rel="noreferrer">
              <IconExternal /> {new URL(web.url).hostname}
            </a>
          </div>
        )}
      </aside>
    </>
  );
}

/** El fragmento se muestra como texto: sin los asteriscos ni almohadillas del markdown. */
function plainFragment(text: string) {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(^|\s)\*(\S[^*]*?)\*(?=\s|[.,;:]|$)/g, "$1$2")
    .replace(/^#{1,6}\s+/gm, "");
}
