// Sala de redacción: análisis compartidos con el editor (estado y comentarios) y el
// registro de decisiones editoriales con verificación de integridad.
import { useEffect, useState } from "react";
import { useApp } from "../lib/app";
import { listDecisions, myShares } from "../lib/api";
import type { Lang } from "../lib/types";
import { Topbar } from "../components/Topbar";
import { Spinner } from "../components/Controls";
import { NTXT } from "../components/NewsroomDialogs";
import { IconCopy, IconPrint, IconTeam, IconFile, IconLock, IconChat } from "../components/Icons";
import { useTranslatedList } from "../lib/translate";
import { RoomsList, RoomJoin } from "./RoomsList";
import { RoomPage } from "./RoomPage";
import { ROOM_TXT } from "../lib/roomText";

export const RTXT = {
  es: {
    title: "Sala de redacción", tabShared: "Compartidos con el editor", tabDecisions: "Registro de decisiones",
    sharedHint: "Desde un análisis, pulsa «Acciones → Compartir con el editor». Aquí ves su estado.",
    noShared: "Aún no compartiste análisis.", comments: "comentarios", open: "Abrir", copy: "Copiar enlace", copied: "Copiado",
    status: { pendiente: "Pendiente de revisión", aprobado: "Aprobado", cambios: "Cambios pedidos" }, by: "por",
    decHint: "Desde un análisis, pulsa «Acciones → Registrar decisión». Cada registro queda sellado con un hash encadenado.",
    noDec: "Aún no hay decisiones registradas.", chainOk: "Registro íntegro: ninguna decisión fue alterada", chainBad: "¡Atención! Se detectaron registros alterados o borrados",
    verified: "registros verificados", date: "Fecha", case: "Caso", decision: "Decisión", who: "Responsable", why: "Fundamento", sources: "Fuentes", hash: "Huella",
    intact: "Íntegro", altered: "Alterado", all: "Ver las de todo el equipo", csv: "Exportar CSV", print: "Imprimir / PDF", measures: "Medidas",
  },
  pt: {
    title: "Redação", tabShared: "Compartilhados com o editor", tabDecisions: "Registro de decisões",
    sharedHint: "Em uma análise, clique em «Ações → Compartilhar com o editor». Aqui você vê o status.",
    noShared: "Você ainda não compartilhou análises.", comments: "comentários", open: "Abrir", copy: "Copiar link", copied: "Copiado",
    status: { pendiente: "Aguardando revisão", aprobado: "Aprovado", cambios: "Alterações pedidas" }, by: "por",
    decHint: "Em uma análise, clique em «Ações → Registrar decisão». Cada registro é selado com um hash encadeado.",
    noDec: "Ainda não há decisões registradas.", chainOk: "Registro íntegro: nenhuma decisão foi alterada", chainBad: "Atenção! Foram detectados registros alterados ou apagados",
    verified: "registros verificados", date: "Data", case: "Caso", decision: "Decisão", who: "Responsável", why: "Fundamento", sources: "Fontes", hash: "Impressão",
    intact: "Íntegro", altered: "Alterado", all: "Ver as de toda a equipe", csv: "Exportar CSV", print: "Imprimir / PDF", measures: "Medidas",
  },
  en: {
    title: "Newsroom", tabShared: "Shared with the editor", tabDecisions: "Decision log",
    sharedHint: "From an analysis, click “Actions → Share with the editor”. Track its status here.",
    noShared: "You haven't shared any analysis yet.", comments: "comments", open: "Open", copy: "Copy link", copied: "Copied",
    status: { pendiente: "Awaiting review", aprobado: "Approved", cambios: "Changes requested" }, by: "by",
    decHint: "From an analysis, click “Actions → Log decision”. Each record is sealed with a chained hash.",
    noDec: "No decisions logged yet.", chainOk: "Log intact: no decision has been altered", chainBad: "Warning! Altered or deleted records were detected",
    verified: "records verified", date: "Date", case: "Case", decision: "Decision", who: "Owner", why: "Rationale", sources: "Sources", hash: "Fingerprint",
    intact: "Intact", altered: "Altered", all: "Show the whole team's", csv: "Export CSV", print: "Print / PDF", measures: "Measures",
  },
} as const;

export function NewsroomPage({ tab: initial, arg }: { tab?: string; arg?: string }) {
  // Una sala abierta ocupa toda la pantalla
  if (initial === "sala" && arg) return <RoomPage key={arg} id={arg} />;
  return <NewsroomTabs tab={initial} arg={arg} />;
}

function NewsroomTabs({ tab: initial, arg }: { tab?: string; arg?: string }) {
  const { lang, navigate } = useApp();
  const T = RTXT[lang as Lang];
  const D = NTXT[lang as Lang];
  const R = ROOM_TXT[lang as Lang];
  const tab = initial === "decisiones" ? "decisions" : initial === "compartidos" ? "shared" : initial === "unirse" ? "join" : "rooms";
  const [shares, setShares] = useState<any[] | null>(null);
  const [dec, setDec] = useState<{ decisions: any[]; chain_ok: boolean; total: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  // Títulos y textos en el idioma elegido (el registro original no se modifica: su huella sigue intacta)
  const shareTitles = useTranslatedList((shares || []).map((s) => String(s.title || "")));
  const decList = dec?.decisions || [];
  const decTitles = useTranslatedList(decList.map((d) => String(d.title || "")));
  const decWhy = useTranslatedList(decList.map((d) => String(d.rationale || "")));
  const decMeasures = useTranslatedList(decList.map((d) => String(d.measures || "")));

  useEffect(() => {
    setErr(null);
    if (tab === "shared") myShares().then(setShares).catch((e) => setErr(e.message));
    else if (tab === "decisions") listDecisions().then(setDec).catch((e) => setErr(e.message));
  }, [tab]);

  const linkOf = (t: string) => `${window.location.origin}${window.location.pathname}#/compartido/${t}`;
  const exportCsv = () => {
    if (!dec) return;
    const rows = [[T.date, T.case, T.decision, T.who, "rol", T.why, T.measures, T.sources, "hash", T.intact]];
    for (const d of dec.decisions)
      rows.push([new Date(d.created_at).toLocaleString(), d.title, D.decisions[d.decision as keyof typeof D.decisions] || d.decision, d.user_name, d.role, d.rationale, d.measures || "", (d.sources || []).join(" | "), d.hash, d.intact ? "sí" : "NO"]);
    const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
    a.download = "registro_decisiones_aria.csv";
    a.click();
  };

  return (
    <>
      <Topbar>
        <h1 className="page-title">{T.title}</h1>
      </Topbar>
      <div className="page newsroom">
        <div className="tool-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "rooms" || tab === "join"} onClick={() => navigate("redaccion")}>
            <span className="tool-ico"><IconChat /></span> {R.tab}
          </button>
          <button type="button" role="tab" aria-selected={tab === "shared"} onClick={() => navigate("redaccion/compartidos")}>
            <span className="tool-ico"><IconTeam /></span> {T.tabShared}
          </button>
          <button type="button" role="tab" aria-selected={tab === "decisions"} onClick={() => navigate("redaccion/decisiones")}>
            <span className="tool-ico"><IconFile /></span> {T.tabDecisions}
          </button>
        </div>
        {err && <div className="banner warn">{err}</div>}
        {tab === "rooms" && <RoomsList />}
        {tab === "join" && arg && <RoomJoin code={arg} />}

        {tab === "shared" && (
          <section className="dissolve">
            <p className="muted small">{T.sharedHint}</p>
            {!shares && !err && <Spinner />}
            {shares?.length === 0 && <div className="empty-box">{T.noShared}</div>}
            <div className="share-list">
              {shares?.map((s, i) => (
                <article key={s.id} className="share-card">
                  <div>
                    <span className={`status-chip st-${s.status}`}>{T.status[s.status as keyof typeof T.status]}</span>
                    {s.reviewer && s.status !== "pendiente" && (
                      <small className="muted">
                        {" "}
                        {T.by} {s.reviewer}
                      </small>
                    )}
                  </div>
                  <h3>{shareTitles[i]}</h3>
                  <p className="small muted">
                    {new Date(s.updated_at || s.created_at).toLocaleString()} · {s.comments} {T.comments}
                  </p>
                  <div className="row">
                    <button type="button" className="chip-btn" onClick={() => navigate(`compartido/${s.token}`)}>
                      {T.open} →
                    </button>
                    <button
                      type="button"
                      className="chip-btn"
                      onClick={() =>
                        navigator.clipboard?.writeText(linkOf(s.token)).then(() => {
                          setCopied(s.token);
                          setTimeout(() => setCopied(null), 1500);
                        })
                      }
                    >
                      <IconCopy /> {copied === s.token ? T.copied : T.copy}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {tab === "decisions" && (
          <section className="dissolve">
            <p className="muted small">{T.decHint}</p>
            {!dec && !err && <Spinner />}
            {dec && (
              <>
                <div className={`chain-banner ${dec.chain_ok ? "ok" : "bad"}`}>
                  {dec.chain_ok ? <IconLock /> : null} {dec.chain_ok ? T.chainOk : T.chainBad} · {dec.total} {T.verified}
                </div>
                <div className="row dec-tools">
                  <button type="button" className="chip-btn" disabled={!dec.decisions.length} onClick={exportCsv}>
                    ⬇ {T.csv}
                  </button>
                  <button type="button" className="chip-btn" disabled={!dec.decisions.length} onClick={() => window.print()}>
                    <IconPrint /> {T.print}
                  </button>
                </div>
                {dec.decisions.length === 0 && <div className="empty-box">{T.noDec}</div>}
                <div className="dec-list">
                  {dec.decisions.map((d, i) => (
                    <article key={d.id} className={`dec-card ${d.intact ? "" : "altered"}`}>
                      <header>
                        <span className={`decision-pill d-${d.decision}`}>{D.decisions[d.decision as keyof typeof D.decisions] || d.decision}</span>
                        <span className={`intact ${d.intact ? "ok" : "bad"}`}>{d.intact ? <><IconLock /> {T.intact}</> : T.altered}</span>
                      </header>
                      <h3>{decTitles[i]}</h3>
                      <p className="small muted">
                        {new Date(d.created_at).toLocaleString()} · {d.user_name} ({D.roles[d.role as keyof typeof D.roles] || d.role})
                      </p>
                      <p>
                        <b>{T.why}:</b> {decWhy[i]}
                      </p>
                      {d.measures && (
                        <p>
                          <b>{T.measures}:</b> {decMeasures[i]}
                        </p>
                      )}
                      {!!d.sources?.length && (
                        <details>
                          <summary>
                            {T.sources} ({d.sources.length})
                          </summary>
                          <ul className="small">
                            {d.sources.map((s: string) => (
                              <li key={s}>{s}</li>
                            ))}
                          </ul>
                        </details>
                      )}
                      <p className="hash small">
                        {T.hash}: <code title={d.hash}>{String(d.hash).slice(0, 20)}…</code>
                      </p>
                    </article>
                  ))}
                </div>
              </>
            )}
          </section>
        )}
      </div>
    </>
  );
}
