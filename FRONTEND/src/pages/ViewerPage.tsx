// Visor de documento a pantalla completa («Abrir PDF»): mantiene el fragmento
// citado resaltado en celeste. Los datos llegan en el enlace
// (#/visor?u=…&p=…&t=…&q=…), así funciona en una pestaña nueva.
import { useState } from "react";
import { useApp } from "../lib/app";
import { PdfViewer } from "../components/PdfViewer";
import { IconExternal } from "../components/Icons";

function params() {
  const h = window.location.hash;
  const i = h.indexOf("?");
  return new URLSearchParams(i >= 0 ? h.slice(i + 1) : "");
}

export function ViewerPage() {
  const { t } = useApp();
  const [jump, setJump] = useState(0);
  const q = params();
  const url = q.get("u") || "";
  const page = Number(q.get("p")) || 1;
  const title = q.get("t") || "PDF";
  const fragment = q.get("q") || "";
  // solo se abren documentos servidos por http(s)
  const safe = /^https?:\/\//i.test(url);

  return (
    <div className="viewer-page">
      <header className="viewer-head">
        <div className="viewer-title">
          <strong>{title}</strong>
          <span className="pill">
            {t("chat.page")} {page}
          </span>
        </div>
        <div className="viewer-actions">
          {fragment && (
            <button type="button" className="btn btn-ghost" onClick={() => setJump((j) => j + 1)}>
              {t("pdf.goCite")}
            </button>
          )}
          {safe && (
            <a className="btn btn-ghost" href={`${url}#page=${page}`} target="_blank" rel="noreferrer">
              <IconExternal /> {t("pdf.original")}
            </a>
          )}
        </div>
      </header>
      <main className="viewer-main">
        {safe ? (
          <PdfViewer
            url={url}
            page={page}
            fragment={fragment}
            title={title}
            jump={jump}
            labels={{
              loading: t("pdf.loading"),
              page: t("pdf.page"),
              error: t("pdf.error"),
              marked: t("pdf.marked"),
              noMatch: t("pdf.noMatch"),
            }}
          />
        ) : (
          <p className="pdf-msg">{t("pdf.error")}</p>
        )}
      </main>
    </div>
  );
}
