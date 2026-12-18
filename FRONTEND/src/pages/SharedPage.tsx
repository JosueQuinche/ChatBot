// Análisis compartido (#/compartido/<token>): el editor lee el análisis completo con sus
// fuentes, comenta y lo aprueba o pide cambios. El autor ve el estado y responde.
import { useEffect, useState } from "react";
import { useApp } from "../lib/app";
import { commentShare, getShare, reviewShare } from "../lib/api";
import type { AcademicSource, Lang, Message, Source, WebSource } from "../lib/types";
import { Topbar } from "../components/Topbar";
import { Spinner } from "../components/Controls";
import { MessageView } from "../components/MessageView";
import { SourceDrawer } from "../components/SourceDrawer";
import { RTXT } from "./NewsroomPage";
import { useTranslated } from "../lib/translate";

const TXT = {
  es: { from: "Compartido por", thread: "Comentarios", ph: "Escribe un comentario para el equipo…", send: "Comentar", approve: "Aprobar", changes: "↺ Pedir cambios", ownerNote: "Eres el autor: el editor debe aprobarlo.", none: "Sin comentarios todavía.", kinds: { aprobado: "aprobó el análisis", cambios: "pidió cambios" } },
  pt: { from: "Compartilhado por", thread: "Comentários", ph: "Escreva um comentário para a equipe…", send: "Comentar", approve: "Aprovar", changes: "↺ Pedir alterações", ownerNote: "Você é o autor: o editor deve aprová-lo.", none: "Ainda sem comentários.", kinds: { aprobado: "aprovou a análise", cambios: "pediu alterações" } },
  en: { from: "Shared by", thread: "Comments", ph: "Write a comment for the team…", send: "Comment", approve: "Approve", changes: "↺ Request changes", ownerNote: "You are the author: the editor must approve it.", none: "No comments yet.", kinds: { aprobado: "approved the analysis", cambios: "requested changes" } },
} as const;

export function SharedPage({ token }: { token: string }) {
  const { lang } = useApp();
  const T = TXT[lang as Lang];
  const R = RTXT[lang as Lang];
  const [data, setData] = useState<{ share: any; comments: any[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [drawer, setDrawer] = useState<{ s: Source | null; w: WebSource | null; a?: AcademicSource | null } | null>(null);

  const load = () => getShare(token).then(setData).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(kind: "comment" | "aprobado" | "cambios") {
    setBusy(true);
    try {
      if (kind === "comment") await commentShare(token, text);
      else await reviewShare(token, kind, text);
      setText("");
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const share = data?.share;
  const sharedTitle = useTranslated(share?.title || "", null, "plain", Boolean(share)).text;
  const messages: Message[] = (share?.payload?.messages || []).map((m: any, i: number) => ({ ...m, id: `s${i}`, createdAt: 0, engine: "aria" }));

  return (
    <>
      <Topbar>
        <h1 className="page-title">{share ? sharedTitle : "…"}</h1>
        {share && <span className={`status-chip st-${share.status}`}>{R.status[share.status as keyof typeof R.status]}</span>}
      </Topbar>
      {err && (
        <div className="page">
          <div className="banner warn">{err}</div>
        </div>
      )}
      {!data && !err && (
        <div className="page">
          <Spinner />
        </div>
      )}
      {share && (
        <div className="shared-layout">
          <section className="messages shared-msgs">
            <p className="small muted shared-from">
              {T.from} <b>{share.owner_name}</b> · {new Date(share.created_at).toLocaleString()}
            </p>
            {messages.map((m) => (
              <MessageView key={m.id} message={m} readOnly onCite={(s, w, a) => setDrawer({ s, w, a })} onFeedback={() => undefined} />
            ))}
          </section>
          <aside className="review-panel">
            <h3>{T.thread}</h3>
            <ul className="comment-list">
              {data!.comments.length === 0 && <li className="muted small">{T.none}</li>}
              {data!.comments.map((c) => (
                <li key={c.id} className={`comment k-${c.kind}`}>
                  <div className="comment-head">
                    <b>{c.author_name}</b>
                    {c.kind !== "comentario" && <span className={`status-chip st-${c.kind}`}>{T.kinds[c.kind as keyof typeof T.kinds]}</span>}
                    <small className="muted">{new Date(c.created_at).toLocaleString()}</small>
                  </div>
                  {c.body && c.body !== c.kind && <p>{c.body}</p>}
                </li>
              ))}
            </ul>
            <textarea className="input" rows={3} value={text} placeholder={T.ph} onChange={(e) => setText(e.target.value)} />
            <div className="review-actions">
              <button type="button" className="chip-btn" disabled={!text.trim() || busy} onClick={() => act("comment")}>
                {T.send}
              </button>
              <button type="button" className="chip-btn warn" disabled={busy} onClick={() => act("cambios")}>
                {T.changes}
              </button>
              {!share.is_owner && (
                <button type="button" className="g-btn" disabled={busy} onClick={() => act("aprobado")}>
                  {T.approve}
                </button>
              )}
            </div>
            {share.is_owner && <p className="small muted">{T.ownerNote}</p>}
          </aside>
        </div>
      )}
      {drawer && <SourceDrawer source={drawer.s} web={drawer.w} academic={drawer.a} onClose={() => setDrawer(null)} />}
    </>
  );
}
