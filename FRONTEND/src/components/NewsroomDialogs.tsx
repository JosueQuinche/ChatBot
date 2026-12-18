// Diálogos de la sala de redacción: compartir un análisis con el editor y registrar
// la decisión editorial tomada (con su fundamento y fuentes).
import { useEffect, useState } from "react";
import { useApp } from "../lib/app";
import { createDecision, createShare } from "../lib/api";
import type { Chat, Lang } from "../lib/types";
import { Spinner } from "./Controls";
import { IconCopy, IconX, IconLock, IconCheck } from "./Icons";

export const NTXT = {
  es: {
    share: "Compartir con el editor", shareHint: "Cualquier persona con cuenta en ARIA y este enlace podrá leer el análisis, comentarlo y aprobarlo o pedir cambios.",
    creating: "Creando enlace…", copy: "Copiar enlace", copied: "Enlace copiado", goRoom: "Ir a la sala de redacción",
    decide: "Registrar decisión", decideHint: "Queda guardada con fecha, responsable y fundamentos, protegida con una huella digital (hash) encadenada: si alguien la altera, se detecta.",
    decision: "Decisión", role: "Tu rol", rationale: "Fundamento (por qué)", measures: "Medidas tomadas (opcional)", sources: "Fuentes que respaldan la decisión",
    phRationale: "Ej.: Se publica con el rostro del menor difuminado por el interés superior del niño (Ley 25.326, art. 2).",
    phMeasures: "Ej.: rostro y placa difuminados; se retiró el nombre del barrio.",
    save: "Registrar", saved: "Decisión registrada", fingerprint: "Huella", close: "Cerrar", seeLog: "Ver registro de decisiones",
    decisions: { publicar: "Publicar", publicar_cambios: "Publicar con cambios", no_publicar: "No publicar", consultar_juridico: "Consultar al área jurídica", postergar: "Postergar" },
    roles: { periodista: "Periodista", editor: "Editor/a", director: "Director/a", jurídico: "Jurídico", otro: "Otro" },
  },
  pt: {
    share: "Compartilhar com o editor", shareHint: "Qualquer pessoa com conta na ARIA e este link poderá ler a análise, comentar e aprovar ou pedir alterações.",
    creating: "Criando link…", copy: "Copiar link", copied: "Link copiado", goRoom: "Ir para a redação",
    decide: "Registrar decisão", decideHint: "Fica salva com data, responsável e fundamentos, protegida por uma impressão digital (hash) encadeada: se alguém a alterar, isso é detectado.",
    decision: "Decisão", role: "Seu papel", rationale: "Fundamento (por quê)", measures: "Medidas tomadas (opcional)", sources: "Fontes que sustentam a decisão",
    phRationale: "Ex.: Publica-se com o rosto da criança desfocado pelo interesse superior da criança (ECA, art. 17).",
    phMeasures: "Ex.: rosto e placa desfocados; retirado o nome do bairro.",
    save: "Registrar", saved: "Decisão registrada", fingerprint: "Impressão", close: "Fechar", seeLog: "Ver registro de decisões",
    decisions: { publicar: "Publicar", publicar_cambios: "Publicar com alterações", no_publicar: "Não publicar", consultar_juridico: "Consultar o jurídico", postergar: "Adiar" },
    roles: { periodista: "Jornalista", editor: "Editor(a)", director: "Diretor(a)", jurídico: "Jurídico", otro: "Outro" },
  },
  en: {
    share: "Share with the editor", shareHint: "Anyone with an ARIA account and this link can read the analysis, comment, and approve it or request changes.",
    creating: "Creating link…", copy: "Copy link", copied: "Link copied", goRoom: "Go to the newsroom",
    decide: "Log decision", decideHint: "Saved with date, owner and rationale, protected by a chained digital fingerprint (hash): any later change is detected.",
    decision: "Decision", role: "Your role", rationale: "Rationale (why)", measures: "Measures taken (optional)", sources: "Sources supporting the decision",
    phRationale: "E.g.: Published with the child's face blurred in the child's best interest (Data Protection Act, s. 2).",
    phMeasures: "E.g.: face and plate blurred; neighbourhood name removed.",
    save: "Log", saved: "Decision logged", fingerprint: "Fingerprint", close: "Close", seeLog: "See decision log",
    decisions: { publicar: "Publish", publicar_cambios: "Publish with changes", no_publicar: "Do not publish", consultar_juridico: "Ask the legal team", postergar: "Postpone" },
    roles: { periodista: "Journalist", editor: "Editor", director: "Editor-in-chief", jurídico: "Legal", otro: "Other" },
  },
} as const;

const DECISIONS = ["publicar", "publicar_cambios", "no_publicar", "consultar_juridico", "postergar"] as const;
const ROLES = ["periodista", "editor", "director", "jurídico", "otro"] as const;

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="lab-overlay" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="dlg dissolve" onClick={(e) => e.stopPropagation()}>
        <header className="dlg-head">
          <strong>{title}</strong>
          <button type="button" className="icon-btn" aria-label="×" onClick={onClose}>
            <IconX />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

const firstQuestion = (chat: Chat) => chat.messages.find((m) => m.role === "user")?.content || chat.title;

export function ShareDialog({ chat, onClose }: { chat: Chat; onClose: () => void }) {
  const { lang, navigate } = useApp();
  const T = NTXT[lang as Lang];
  const [link, setLink] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const payload = {
      lang,
      messages: chat.messages.filter((m) => !m.error && !m.pending).map((m) => ({ role: m.role, content: m.content, evidence: m.evidence, lang: m.lang, sources: m.sources, academic: m.academic })),
    };
    createShare(chat.title, payload)
      .then(({ token }) => setLink(`${window.location.origin}${window.location.pathname}#/compartido/${token}`))
      .catch((e) => setErr(e.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal title={T.share} onClose={onClose}>
      <p className="dlg-hint">{T.shareHint}</p>
      {err && <div className="banner warn">{err}</div>}
      {!link && !err && (
        <p className="muted">
          <Spinner /> {T.creating}
        </p>
      )}
      {link && (
        <>
          <div className="share-link">
            <input className="input" readOnly value={link} onFocus={(e) => e.target.select()} />
            <button
              type="button"
              className="g-btn"
              onClick={() =>
                navigator.clipboard?.writeText(link).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                })
              }
            >
              <IconCopy /> {copied ? T.copied : T.copy}
            </button>
          </div>
          <div className="dlg-foot">
            <button
              type="button"
              className="g-btn ghost"
              onClick={() => {
                onClose();
                navigate("redaccion/compartidos");
              }}
            >
              {T.goRoom} →
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}

export function DecisionDialog({ chat, onClose }: { chat: Chat; onClose: () => void }) {
  const { lang, navigate } = useApp();
  const T = NTXT[lang as Lang];
  const cited = [
    ...new Set(
      chat.messages.flatMap((m) => [
        ...(m.sources || []).filter((s) => m.content.includes(`[${s.n}]`) || new RegExp(`\\[[^\\]]*\\b${s.n}\\b[^\\]]*\\]`).test(m.content)).map((s) => `${s.title}${s.section ? ` — ${s.section}` : ""}${s.page ? ` (p. ${s.page})` : ""}`),
        ...(m.academic || []).filter((a) => m.content.includes(`${a.n}]`)).map((a) => a.apa),
      ]),
    ),
  ];
  const [decision, setDecision] = useState<string>("");
  const [role, setRole] = useState<string>("periodista");
  const [rationale, setRationale] = useState("");
  const [measures, setMeasures] = useState("");
  const [sources, setSources] = useState<string[]>(cited);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState<any>(null);

  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const { decision: row } = await createDecision({ chat_id: chat.id, title: chat.title, question: firstQuestion(chat), decision, role, rationale, measures, sources });
      setSaved(row);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={T.decide} onClose={onClose}>
      {saved ? (
        <div className="saved-box dissolve">
          <div className="saved-check"><IconCheck /></div>
          <strong>{T.saved}</strong>
          <p className="small muted">
            {new Date(saved.created_at).toLocaleString()} · {saved.user_name}
          </p>
          <p className="hash">
            {T.fingerprint}: <code>{String(saved.hash).slice(0, 16)}…</code>
          </p>
          <div className="dlg-foot">
            <button type="button" className="g-btn ghost" onClick={onClose}>
              {T.close}
            </button>
            <button
              type="button"
              className="g-btn"
              onClick={() => {
                onClose();
                navigate("redaccion/decisiones");
              }}
            >
              {T.seeLog} →
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="dlg-hint">{T.decideHint}</p>
          <div className="field">
            <span>{T.decision}</span>
            <div className="decision-grid">
              {DECISIONS.map((d) => (
                <button key={d} type="button" className={`decision-opt d-${d} ${decision === d ? "on" : ""}`} onClick={() => setDecision(d)}>
                  {T.decisions[d]}
                </button>
              ))}
            </div>
          </div>
          <label className="field">
            <span>{T.role}</span>
            <select className="select" value={role} onChange={(e) => setRole(e.target.value)}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {T.roles[r]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{T.rationale}</span>
            <textarea className="input" rows={3} value={rationale} onChange={(e) => setRationale(e.target.value)} placeholder={T.phRationale} />
          </label>
          <label className="field">
            <span>{T.measures}</span>
            <textarea className="input" rows={2} value={measures} onChange={(e) => setMeasures(e.target.value)} placeholder={T.phMeasures} />
          </label>
          {!!cited.length && (
            <div className="field">
              <span>{T.sources}</span>
              <div className="src-checks">
                {cited.map((c) => (
                  <label key={c} className="check">
                    <input type="checkbox" checked={sources.includes(c)} onChange={(e) => setSources((x) => (e.target.checked ? [...x, c] : x.filter((y) => y !== c)))} />
                    <span>{c}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          {err && <div className="banner warn">{err}</div>}
          <div className="dlg-foot">
            <button type="button" className="g-btn" disabled={!decision || rationale.trim().length < 10 || busy} onClick={save}>
              {busy ? <Spinner /> : <IconLock />} {T.save}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
