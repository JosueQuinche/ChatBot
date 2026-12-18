// Informe imprimible de un análisis (módulo generador de informes).
// Se descarga como PDF con «Imprimir → Guardar como PDF».
import { useMemo } from "react";
import { useApp } from "../lib/app";
import { useChats } from "../lib/chats";
import { renderAnswer } from "../lib/markdown";
import { Topbar } from "../components/Topbar";
import { IconPrint } from "../components/Icons";

const TXT = {
  es: {
    notFound: "No se encontró el análisis.", back: "Volver", title: "Informe del análisis", pdf: "Descargar PDF", head: "Informe de análisis ético",
    ident: "Identificación", id: "Identificador", date: "Fecha", dur: "Duración", engine: "Motor", count: "Consultas", query: "Consulta",
    situation: "Situación planteada:", page: "pág.", sources: "Fuentes consultadas", noSources: "No se utilizaron fuentes documentales.",
    academic: "Referencias académicas (APA 7)", usage: "Declaración de uso", locale: "es-EC",
    ev: { alto: "Respaldo documental alto", parcial: "Respaldo documental parcial", sin_respaldo: "Sin respaldo documental" },
    decl: "Este informe fue generado con ARIA, un asistente basado en inteligencia artificial que recupera fragmentos de códigos deontológicos, leyes y guías profesionales, y artículos científicos, y redacta un análisis orientativo. ARIA no emite dictámenes: las citas deben verificarse en los documentos originales y la decisión editorial corresponde exclusivamente al profesional que firma.",
  },
  pt: {
    notFound: "Análise não encontrada.", back: "Voltar", title: "Relatório da análise", pdf: "Baixar PDF", head: "Relatório de análise ética",
    ident: "Identificação", id: "Identificador", date: "Data", dur: "Duração", engine: "Motor", count: "Consultas", query: "Consulta",
    situation: "Situação apresentada:", page: "p.", sources: "Fontes consultadas", noSources: "Nenhuma fonte documental foi utilizada.",
    academic: "Referências acadêmicas (APA 7)", usage: "Declaração de uso", locale: "pt-BR",
    ev: { alto: "Respaldo documental alto", parcial: "Respaldo documental parcial", sin_respaldo: "Sem respaldo documental" },
    decl: "Este relatório foi gerado com a ARIA, uma assistente baseada em inteligência artificial que recupera trechos de códigos deontológicos, leis e guias profissionais, além de artigos científicos, e redige uma análise orientativa. A ARIA não emite pareceres: as citações devem ser verificadas nos documentos originais e a decisão editorial cabe exclusivamente ao profissional que assina.",
  },
  en: {
    notFound: "Analysis not found.", back: "Back", title: "Analysis report", pdf: "Download PDF", head: "Ethical analysis report",
    ident: "Identification", id: "Identifier", date: "Date", dur: "Duration", engine: "Engine", count: "Queries", query: "Query",
    situation: "Situation described:", page: "p.", sources: "Sources consulted", noSources: "No documentary sources were used.",
    academic: "Academic references (APA 7)", usage: "Statement of use", locale: "en-GB",
    ev: { alto: "High documentary support", parcial: "Partial documentary support", sin_respaldo: "No documentary support" },
    decl: "This report was generated with ARIA, an artificial-intelligence assistant that retrieves excerpts from codes of ethics, laws, professional guidelines and scientific articles, and drafts a guidance analysis. ARIA does not issue rulings: citations must be checked against the original documents and the editorial decision rests solely with the professional who signs.",
  },
} as const;

export function ReportPage({ chatId }: { chatId: string }) {
  const { navigate, lang, t } = useApp();
  const T = TXT[lang];
  const { chats } = useChats();
  const chat = chats.find((c) => c.id === chatId);

  const pairs = useMemo(() => {
    if (!chat) return [];
    const out: { q: string; a: (typeof chat.messages)[number] }[] = [];
    chat.messages.forEach((m, i) => {
      const next = chat.messages[i + 1];
      if (m.role === "user" && next?.role === "assistant" && !next.error) out.push({ q: m.content, a: next });
    });
    return out;
  }, [chat]);

  if (!chat) {
    return (
      <div className="page">
        <p>{T.notFound}</p>
        <button type="button" className="btn btn-ghost" onClick={() => navigate("chat")}>
          {T.back}
        </button>
      </div>
    );
  }

  const allSources = new Map<string, { title: string; org?: string | null; country?: string | null; year?: number | null; refs: Set<string> }>();
  pairs.forEach(({ a }) =>
    (a.sources || []).forEach((s) => {
      const key = s.title;
      if (!allSources.has(key)) allSources.set(key, { title: s.title, org: s.organization, country: s.country, year: s.year, refs: new Set() });
      allSources.get(key)!.refs.add([s.section, s.page ? `${T.page} ${s.page}` : null].filter(Boolean).join(", ") || "—");
    }),
  );
  const first = chat.messages[0]?.createdAt || chat.updatedAt;

  const academicRefs = [...new Set(pairs.flatMap(({ a }) => (a.academic || []).filter((x) => a.content.includes(`${x.n}]`)).map((x) => x.apa)))].sort();
  return (
    <>
      <Topbar>
        <h1 className="page-title">{T.title}</h1>
        <div className="top-tools">
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>
            <IconPrint /> {T.pdf}
          </button>
        </div>
      </Topbar>
      <div className="page report-wrap">
        <article className="report">
          <header className="report-head">
            <img src="/logo.svg" alt="" width={44} height={44} />
            <div>
              <h1>{T.head}</h1>
              <p>ARIA · {t("app.fullName")}</p>
            </div>
          </header>

          <h2>1. {T.ident}</h2>
          <table className="report-table">
            <tbody>
              <tr>
                <th>{T.id}</th>
                <td>{chat.id}</td>
              </tr>
              <tr>
                <th>{T.date}</th>
                <td>{new Date(first).toLocaleString(T.locale)}</td>
              </tr>
              <tr>
                <th>{T.dur}</th>
                <td>{Math.max(1, Math.round((chat.updatedAt - first) / 60000))} min</td>
              </tr>
              <tr>
                <th>{T.engine}</th>
                <td>{chat.engine === "aria" ? "ARIA · RAG" : "Dify"}</td>
              </tr>
              <tr>
                <th>{T.count}</th>
                <td>{pairs.length}</td>
              </tr>
            </tbody>
          </table>

          {pairs.map(({ q, a }, i) => {
            const refs = new Set([
              ...(a.sources || []).map((s) => String(s.n)),
              ...(a.web || []).map((w) => w.n),
              ...(a.academic || []).map((x) => x.n),
            ]);
            return (
              <section key={i} className="report-item">
                <h2>
                  {i + 2}. {T.query} {i + 1}
                </h2>
                <p className="report-q">
                  <b>{T.situation}</b> {q}
                </p>
                {a.evidence && <p className="report-ev">{T.ev[a.evidence]}</p>}
                <div className="report-answer" dangerouslySetInnerHTML={{ __html: renderAnswer(a.content, refs) }} />
                {!!a.sources?.length && (
                  <ol className="report-sources">
                    {a.sources.map((s) => (
                      <li key={s.n} value={s.n}>
                        <b>{s.title}</b>
                        {[s.section, s.page ? `${T.page} ${s.page}` : null].filter(Boolean).length > 0 &&
                          ` — ${[s.section, s.page ? `${T.page} ${s.page}` : null].filter(Boolean).join(", ")}`}
                        <br />
                        <span className="muted">«{(s.content || s.excerpt || "").slice(0, 280)}…»</span>
                      </li>
                    ))}
                  </ol>
                )}
                {!!a.academic?.length && (
                  <ul className="report-sources">
                    {a.academic.map((x) => (
                      <li key={x.n}>
                        [{x.n}] {x.apa}
                      </li>
                    ))}
                  </ul>
                )}
                {!!a.web?.length && (
                  <ul className="report-sources">
                    {a.web.map((w) => (
                      <li key={w.n}>
                        [{w.n}] {w.title} — {w.url}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}

          <h2>{pairs.length + 2}. {T.sources}</h2>
          <ul>
            {[...allSources.values()].map((s) => (
              <li key={s.title}>
                <b>{s.title}</b>
                {[s.org, s.country, s.year].filter(Boolean).length ? ` (${[s.org, s.country, s.year].filter(Boolean).join(", ")})` : ""} —{" "}
                {[...s.refs].join("; ")}
              </li>
            ))}
            {allSources.size === 0 && <li>{T.noSources}</li>}
          </ul>

          {academicRefs.length > 0 && (
            <>
              <h3>{T.academic}</h3>
              <ul className="apa-list">
                {academicRefs.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </>
          )}

          <h2>{pairs.length + 3}. {T.usage}</h2>
          <p className="small">{T.decl}</p>
        </article>
      </div>
    </>
  );
}
