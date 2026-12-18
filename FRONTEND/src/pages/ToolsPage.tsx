// Herramientas de la redacción: checklist antes de publicar, verificador de afirmaciones
// y redactor de rectificaciones. Cada resultado cita sus fuentes y se puede copiar.
import { useMemo, useState } from "react";
import { useApp } from "../lib/app";
import { runTool } from "../lib/api";
import type { AcademicSource, Lang, Source, WebSource } from "../lib/types";
import { Topbar } from "../components/Topbar";
import { Spinner } from "../components/Controls";
import { SourceDrawer } from "../components/SourceDrawer";
import { IconCopy, IconCheck, IconSearch, IconPen } from "../components/Icons";

type Tab = "checklist" | "verify" | "rectify";

const TXT = {
  es: {
    title: "Herramientas", tabs: { checklist: "Checklist antes de publicar", verify: "Verificar una afirmación", rectify: "Redactar una rectificación" },
    intro: {
      checklist: "Pega tu borrador. ARIA marca datos personales, afirmaciones sin fuente, menores identificables, titulares engañosos y más, con la norma que aplica.",
      verify: "Escribe la declaración o el dato que circula. ARIA lo contrasta con verificadores, artículos científicos y tus documentos.",
      rectify: "Indica qué se publicó mal y cuál es el dato correcto. ARIA redacta la rectificación según los códigos de ética.",
    },
    headline: "Titular", draft: "Borrador de la nota", claim: "Afirmación a verificar", original: "Texto publicado (opcional)", error: "¿Qué estaba mal?", correction: "Dato correcto", outlet: "Nombre del medio (opcional)",
    phHeadline: "Ej.: Cae el asesino del barrio Norte", phDraft: "Pega aquí el texto que vas a publicar…", phClaim: "Ej.: «Los homicidios aumentaron 300 % en el último año»",
    phError: "Ej.: publicamos que el presupuesto era de 20 millones", phCorrection: "Ej.: el presupuesto es de 2 millones",
    run: { checklist: "Revisar borrador", verify: "Verificar", rectify: "Redactar rectificación" }, working: "Analizando…",
    need: { checklist: "Pega el borrador (al menos 40 caracteres) para activar el botón.", verify: "Escribe la afirmación completa (al menos 12 caracteres).", rectify: "Completa «¿Qué estaba mal?» y «Dato correcto» para activar el botón; el texto gris es solo un ejemplo." },
    score: "Puntaje", verdicts: { listo: "Listo para publicar", revisar: "Revisar antes de publicar", no_publicar: "No publicar todavía" },
    headlineIssue: "Titular", suggestion: "Propuesta", problem: "Problema", fix: "Cómo corregirlo", noIssues: "No se encontraron problemas. Revisa igualmente el contexto.",
    sensitive: { email: "Correo electrónico visible", phone: "Número de teléfono visible", id: "Documento de identidad visible", card: "Número de tarjeta visible", iban: "Cuenta bancaria visible" },
    sensitiveFix: "Elimínalo: no aporta al interés público y expone a la persona. Detectado en tu equipo y no enviado al modelo.",
    cats: { datos_personales: "Datos personales", afirmacion_sin_fuente: "Afirmación sin fuente", menor_identificable: "Menor identificable", titular_enganoso: "Titular engañoso", presuncion_inocencia: "Presunción de inocencia", lenguaje_discriminatorio: "Lenguaje discriminatorio", victimas: "Víctimas", conflicto_interes: "Conflicto de interés", derechos_autor: "Derechos de autor", ia_no_declarada: "IA no declarada", otro: "Otro" },
    sev: { alto: "alto", medio: "medio", bajo: "bajo" },
    v: { respaldada: "Respaldada", enganosa: "Engañosa", falsa: "Falsa", en_disputa: "En disputa", sin_evidencia: "Sin evidencia suficiente" },
    conf: "Confianza", confs: { alta: "alta", media: "media", baja: "baja" }, evidence: "Evidencia", stance: { apoya: "apoya", contradice: "contradice", contexto: "contexto" },
    next: "Próximos pasos para verificar", factcheckers: "Buscar en verificadores", published: "Verificaciones publicadas",
    noFact: "Para ver verificaciones publicadas por medios, añade FACTCHECK_API_KEY (Google Fact Check, gratuita) en BACKEND/.env.",
    sources: "Fuentes", rect: { headline: "Titular", body: "Texto de la rectificación", social: "Para redes sociales", update_note: "Nota al pie del artículo original", internal: "Nota interna (causa y prevención)", principles: "Principios aplicados" },
    copy: "Copiar", copied: "Copiado", disclaimer: "ARIA orienta; la decisión editorial es tuya. Verifica siempre las fuentes citadas.",
  },
  pt: {
    title: "Ferramentas", tabs: { checklist: "Checklist antes de publicar", verify: "Verificar uma afirmação", rectify: "Redigir uma correção" },
    intro: {
      checklist: "Cole seu rascunho. A ARIA marca dados pessoais, afirmações sem fonte, menores identificáveis, títulos enganosos e mais, com a norma aplicável.",
      verify: "Escreva a declaração ou o dado que circula. A ARIA o confronta com checadores, artigos científicos e seus documentos.",
      rectify: "Indique o que foi publicado errado e qual é o dado correto. A ARIA redige a correção segundo os códigos de ética.",
    },
    headline: "Título", draft: "Rascunho da matéria", claim: "Afirmação a verificar", original: "Texto publicado (opcional)", error: "O que estava errado?", correction: "Dado correto", outlet: "Nome do veículo (opcional)",
    phHeadline: "Ex.: Preso o assassino do bairro Norte", phDraft: "Cole aqui o texto que vai publicar…", phClaim: "Ex.: «Os homicídios aumentaram 300% no último ano»",
    phError: "Ex.: publicamos que o orçamento era de 20 milhões", phCorrection: "Ex.: o orçamento é de 2 milhões",
    run: { checklist: "Revisar rascunho", verify: "Verificar", rectify: "Redigir correção" }, working: "Analisando…",
    need: { checklist: "Cole o rascunho (pelo menos 40 caracteres) para ativar o botão.", verify: "Escreva a afirmação completa (pelo menos 12 caracteres).", rectify: "Preencha «O que estava errado?» e «Dado correto» para ativar o botão; o texto cinza é apenas um exemplo." },
    score: "Pontuação", verdicts: { listo: "Pronto para publicar", revisar: "Revisar antes de publicar", no_publicar: "Não publicar ainda" },
    headlineIssue: "Título", suggestion: "Sugestão", problem: "Problema", fix: "Como corrigir", noIssues: "Nenhum problema encontrado. Revise mesmo assim o contexto.",
    sensitive: { email: "E-mail visível", phone: "Número de telefone visível", id: "Documento de identidade visível", card: "Número de cartão visível", iban: "Conta bancária visível" },
    sensitiveFix: "Remova: não contribui para o interesse público e expõe a pessoa. Detectado no seu computador e não enviado ao modelo.",
    cats: { datos_personales: "Dados pessoais", afirmacion_sin_fuente: "Afirmação sem fonte", menor_identificable: "Menor identificável", titular_enganoso: "Título enganoso", presuncion_inocencia: "Presunção de inocência", lenguaje_discriminatorio: "Linguagem discriminatória", victimas: "Vítimas", conflicto_interes: "Conflito de interesse", derechos_autor: "Direitos autorais", ia_no_declarada: "IA não declarada", otro: "Outro" },
    sev: { alto: "alto", medio: "médio", bajo: "baixo" },
    v: { respaldada: "Comprovada", enganosa: "Enganosa", falsa: "Falsa", en_disputa: "Em disputa", sin_evidencia: "Sem evidência suficiente" },
    conf: "Confiança", confs: { alta: "alta", media: "média", baja: "baixa" }, evidence: "Evidências", stance: { apoya: "apoia", contradice: "contradiz", contexto: "contexto" },
    next: "Próximos passos para verificar", factcheckers: "Buscar em checadores", published: "Checagens publicadas",
    noFact: "Para ver checagens publicadas por veículos, adicione FACTCHECK_API_KEY (Google Fact Check, gratuita) em BACKEND/.env.",
    sources: "Fontes", rect: { headline: "Título", body: "Texto da correção", social: "Para redes sociais", update_note: "Nota no rodapé da matéria original", internal: "Nota interna (causa e prevenção)", principles: "Princípios aplicados" },
    copy: "Copiar", copied: "Copiado", disclaimer: "A ARIA orienta; a decisão editorial é sua. Verifique sempre as fontes citadas.",
  },
  en: {
    title: "Tools", tabs: { checklist: "Pre-publication checklist", verify: "Verify a claim", rectify: "Write a correction" },
    intro: {
      checklist: "Paste your draft. ARIA flags personal data, unsourced claims, identifiable minors, misleading headlines and more, with the applicable rule.",
      verify: "Type the statement or figure going around. ARIA checks it against fact-checkers, scientific articles and your documents.",
      rectify: "Say what was published wrong and what the correct fact is. ARIA drafts the correction according to codes of ethics.",
    },
    headline: "Headline", draft: "Story draft", claim: "Claim to verify", original: "Published text (optional)", error: "What was wrong?", correction: "Correct fact", outlet: "Outlet name (optional)",
    phHeadline: "E.g.: Northside killer arrested", phDraft: "Paste the text you are about to publish…", phClaim: "E.g.: “Homicides rose 300% last year”",
    phError: "E.g.: we reported the budget was 20 million", phCorrection: "E.g.: the budget is 2 million",
    run: { checklist: "Review draft", verify: "Verify", rectify: "Write correction" }, working: "Analysing…",
    need: { checklist: "Paste the draft (at least 40 characters) to enable the button.", verify: "Write the full claim (at least 12 characters).", rectify: "Fill in “What was wrong?” and “Correct fact” to enable the button; the grey text is only an example." },
    score: "Score", verdicts: { listo: "Ready to publish", revisar: "Review before publishing", no_publicar: "Do not publish yet" },
    headlineIssue: "Headline", suggestion: "Suggestion", problem: "Problem", fix: "How to fix it", noIssues: "No problems found. Still review the context.",
    sensitive: { email: "Visible email address", phone: "Visible phone number", id: "Visible ID number", card: "Visible card number", iban: "Visible bank account" },
    sensitiveFix: "Remove it: it adds no public interest and exposes the person. Detected on your device and never sent to the model.",
    cats: { datos_personales: "Personal data", afirmacion_sin_fuente: "Unsourced claim", menor_identificable: "Identifiable minor", titular_enganoso: "Misleading headline", presuncion_inocencia: "Presumption of innocence", lenguaje_discriminatorio: "Discriminatory language", victimas: "Victims", conflicto_interes: "Conflict of interest", derechos_autor: "Copyright", ia_no_declarada: "Undisclosed AI", otro: "Other" },
    sev: { alto: "high", medio: "medium", bajo: "low" },
    v: { respaldada: "Supported", enganosa: "Misleading", falsa: "False", en_disputa: "Disputed", sin_evidencia: "Not enough evidence" },
    conf: "Confidence", confs: { alta: "high", media: "medium", baja: "low" }, evidence: "Evidence", stance: { apoya: "supports", contradice: "contradicts", contexto: "context" },
    next: "Next steps to verify", factcheckers: "Search fact-checkers", published: "Published fact-checks",
    noFact: "To see fact-checks published by outlets, add FACTCHECK_API_KEY (Google Fact Check, free) to BACKEND/.env.",
    sources: "Sources", rect: { headline: "Headline", body: "Correction text", social: "For social media", update_note: "Footnote for the original story", internal: "Internal note (cause and prevention)", principles: "Principles applied" },
    copy: "Copy", copied: "Copied", disclaimer: "ARIA guides; the editorial decision is yours. Always check the cited sources.",
  },
} as const;

const CHECKERS = [
  { name: "Chequeado", url: (q: string) => `https://chequeado.com/?s=${encodeURIComponent(q)}` },
  { name: "Ecuador Chequea", url: (q: string) => `https://ecuadorchequea.com/?s=${encodeURIComponent(q)}` },
  { name: "Lupa", url: (q: string) => `https://lupa.uol.com.br/busca?q=${encodeURIComponent(q)}` },
  { name: "Maldita", url: (q: string) => `https://maldita.es/buscar/?s=${encodeURIComponent(q)}` },
  { name: "Google Fact Check", url: (q: string) => `https://toolbox.google.com/factcheck/explorer/search/${encodeURIComponent(q)}` },
];

function CopyBtn({ text, label, done }: { text: string; label: string; done: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className="chip-btn"
      onClick={() =>
        navigator.clipboard?.writeText(text).then(() => {
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        })
      }
    >
      <IconCopy /> {ok ? done : label}
    </button>
  );
}

function Refs({ refs, onOpen }: { refs: string[]; onOpen: (r: string) => void }) {
  if (!refs?.length) return null;
  return (
    <>
      {refs.map((r) => (
        <button key={r} type="button" className={`cite ${r.startsWith("A") ? "cite-acad" : r.startsWith("W") || r.startsWith("F") ? "cite-web" : ""}`} onClick={() => onOpen(r)}>
          {r}
        </button>
      ))}
    </>
  );
}

/** Resalta en el borrador los fragmentos señalados por la revisión. */
function Highlighted({ text, items }: { text: string; items: { excerpt: string; severity: string }[] }) {
  const parts = useMemo(() => {
    const marks = items
      .map((it, i) => ({ i, sev: it.severity, at: it.excerpt ? text.toLowerCase().indexOf(it.excerpt.toLowerCase().replace(/[.…]+$/, "")) : -1, len: it.excerpt.replace(/[.…]+$/, "").length }))
      .filter((m) => m.at >= 0 && m.len > 2)
      .sort((a, b) => a.at - b.at);
    const out: { t: string; m?: (typeof marks)[number] }[] = [];
    let pos = 0;
    for (const m of marks) {
      if (m.at < pos) continue;
      out.push({ t: text.slice(pos, m.at) }, { t: text.slice(m.at, m.at + m.len), m });
      pos = m.at + m.len;
    }
    out.push({ t: text.slice(pos) });
    return out;
  }, [text, items]);
  return (
    <div className="draft-view">
      {parts.map((p, k) =>
        p.m ? (
          <mark key={k} className={`hl sev-${p.m.sev}`} onClick={() => document.getElementById(`issue-${p.m!.i}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}>
            {p.t}
            <sup>{p.m.i + 1}</sup>
          </mark>
        ) : (
          <span key={k}>{p.t}</span>
        ),
      )}
    </div>
  );
}

export function ToolsPage({ initial }: { initial?: string }) {
  const { lang, navigate } = useApp();
  const T = TXT[lang as Lang];
  const tab: Tab = initial === "verificar" ? "verify" : initial === "rectificar" ? "rectify" : "checklist";
  const [form, setForm] = useState({ headline: "", draft: "", claim: "", original: "", error: "", correction: "", outlet: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<Record<Tab, any>>({ checklist: null, verify: null, rectify: null });
  const [drawer, setDrawer] = useState<{ s: Source | null; w: WebSource | null; a?: AcademicSource | null } | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const r = res[tab];

  async function run() {
    setBusy(true);
    setErr(null);
    try {
      const body =
        tab === "checklist"
          ? { tool: "checklist", lang, draft: form.draft, headline: form.headline }
          : tab === "verify"
            ? { tool: "verify", lang, claim: form.claim }
            : { tool: "rectify", lang, original: form.original, error: form.error, correction: form.correction, outlet: form.outlet };
      const out = await runTool(body);
      setRes((x) => ({ ...x, [tab]: { ...out, _draft: form.draft } }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const openRef = (ref: string) => {
    if (!r) return;
    if (ref.startsWith("A")) setDrawer({ s: null, w: null, a: r.academic?.find((a: AcademicSource) => a.n === ref) || null });
    else if (ref.startsWith("W")) setDrawer({ s: null, w: r.web?.find((w: WebSource) => w.n === ref) || null });
    else if (ref.startsWith("F")) {
      const f = r.factchecks?.find((x: any) => x.n === ref);
      if (f) window.open(f.url, "_blank", "noopener");
    } else setDrawer({ s: r.sources?.find((s: Source) => String(s.n) === ref) || null, w: null });
  };

  const canRun = tab === "checklist" ? form.draft.trim().length >= 40 : tab === "verify" ? form.claim.trim().length >= 12 : form.error.trim() && form.correction.trim();

  return (
    <>
      <Topbar>
        <h1 className="page-title">{T.title}</h1>
      </Topbar>
      <div className="page tools">
        <div className="tool-tabs" role="tablist">
          {(["checklist", "verify", "rectify"] as Tab[]).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => navigate(`herramientas/${k === "checklist" ? "checklist" : k === "verify" ? "verificar" : "rectificar"}`)}
            >
              <span className="tool-ico">{k === "checklist" ? <IconCheck /> : k === "verify" ? <IconSearch /> : <IconPen />}</span>
              {T.tabs[k]}
            </button>
          ))}
        </div>

        <section className="tool-card">
          <p className="tool-intro">{T.intro[tab]}</p>
          {tab === "checklist" && (
            <>
              <label className="field">
                <span>{T.headline}</span>
                <input className="input" value={form.headline} onChange={set("headline")} placeholder={T.phHeadline} />
              </label>
              <label className="field">
                <span>{T.draft}</span>
                <textarea className="input tall" value={form.draft} onChange={set("draft")} placeholder={T.phDraft} />
              </label>
            </>
          )}
          {tab === "verify" && (
            <label className="field">
              <span>{T.claim}</span>
              <textarea className="input" rows={3} value={form.claim} onChange={set("claim")} placeholder={T.phClaim} />
            </label>
          )}
          {tab === "rectify" && (
            <div className="form-grid">
              <label className="field wide">
                <span>{T.original}</span>
                <textarea className="input" rows={3} value={form.original} onChange={set("original")} />
              </label>
              <label className="field">
                <span>{T.error}</span>
                <textarea className="input" rows={2} value={form.error} onChange={set("error")} placeholder={T.phError} />
              </label>
              <label className="field">
                <span>{T.correction}</span>
                <textarea className="input" rows={2} value={form.correction} onChange={set("correction")} placeholder={T.phCorrection} />
              </label>
              <label className="field wide">
                <span>{T.outlet}</span>
                <input className="input" value={form.outlet} onChange={set("outlet")} />
              </label>
            </div>
          )}
          <div className="tool-actions">
            <button type="button" className="g-btn" disabled={!canRun || busy} onClick={run}>
              {busy ? (
                <>
                  <Spinner /> {T.working}
                </>
              ) : (
                T.run[tab]
              )}
            </button>
            {!canRun && !busy && <span className="tool-hint">{T.need[tab]}</span>}
            {tab === "verify" && form.claim.trim().length > 5 && (
              <div className="checker-links">
                <span className="small muted">{T.factcheckers}:</span>
                {CHECKERS.map((c) => (
                  <a key={c.name} className="chip-btn" href={c.url(form.claim.trim())} target="_blank" rel="noreferrer">
                    {c.name} ↗
                  </a>
                ))}
              </div>
            )}
          </div>
          {err && <div className="banner warn">{err}</div>}
        </section>

        {/* ------------------------- Resultados ------------------------- */}
        {r && tab === "checklist" && (
          <section className="tool-result dissolve">
            <div className={`verdict-bar v-${r.verdict}`}>
              <div className="score-ring" style={{ ["--p" as any]: r.score }}>
                <span>{r.score}</span>
              </div>
              <div>
                <strong>{T.verdicts[r.verdict as keyof typeof T.verdicts]}</strong>
                <p>{r.summary}</p>
              </div>
            </div>
            {!r.headline_ok && (
              <div className="headline-box">
                <b>{T.headlineIssue}:</b> {r.headline_issue}
                {r.headline_suggestion && (
                  <p>
                    <b>{T.suggestion}:</b> «{r.headline_suggestion}» <CopyBtn text={r.headline_suggestion} label={T.copy} done={T.copied} />
                  </p>
                )}
              </div>
            )}
            <div className="two-pane">
              <Highlighted text={r._draft} items={r.items} />
              <ol className="issue-list">
                {r.items.length === 0 && <li className="ok">{T.noIssues}</li>}
                {r.items.map((it: any, i: number) => (
                  <li key={i} id={`issue-${i}`} className={`issue sev-${it.severity}`}>
                    <div className="issue-head">
                      <b>
                        {i + 1}. {it.local ? T.sensitive[it.problem.split(":")[1] as keyof typeof T.sensitive] || T.cats.datos_personales : T.cats[it.category as keyof typeof T.cats]}
                      </b>
                      <span className="risk-sev">{T.sev[it.severity as keyof typeof T.sev]}</span>
                    </div>
                    {it.excerpt && <q>{it.excerpt}</q>}
                    {!it.local && (
                      <p>
                        <b>{T.problem}:</b> {it.problem}
                      </p>
                    )}
                    <p>
                      <b>{T.fix}:</b> {it.local ? T.sensitiveFix : it.fix} <Refs refs={it.refs} onOpen={openRef} />
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        )}

        {r && tab === "verify" && (
          <section className="tool-result dissolve">
            <div className={`verdict-bar vv-${r.verdict}`}>
              <div className="verdict-stamp">{T.v[r.verdict as keyof typeof T.v]}</div>
              <div>
                <p className="small muted">
                  {T.conf}: {T.confs[r.confidence as keyof typeof T.confs]}
                </p>
                <p>{r.summary}</p>
              </div>
            </div>
            {!!r.factchecks?.length && (
              <div className="tool-block">
                <h4>{T.published}</h4>
                <ul className="fact-list">
                  {r.factchecks.map((f: any) => (
                    <li key={f.n}>
                      <span className="cite static cite-web">{f.n}</span> «{f.claim}» → <b>{f.rating}</b> · {f.publisher}{" "}
                      <a href={f.url} target="_blank" rel="noreferrer">
                        ↗
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!r.services?.factcheck && <p className="small muted">{T.noFact}</p>}
            {!!r.evidence?.length && (
              <div className="tool-block">
                <h4>{T.evidence}</h4>
                <ul className="evidence-list">
                  {r.evidence.map((e: any, i: number) => (
                    <li key={i} className={`st-${e.stance}`}>
                      <Refs refs={[e.ref]} onOpen={openRef} /> <span className="stance">{T.stance[e.stance as keyof typeof T.stance]}</span> {e.note}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!!r.checks?.length && (
              <div className="tool-block">
                <h4>{T.next}</h4>
                <ol>
                  {r.checks.map((c: string, i: number) => (
                    <li key={i}>{c}</li>
                  ))}
                </ol>
              </div>
            )}
          </section>
        )}

        {r && tab === "rectify" && (
          <section className="tool-result dissolve">
            {(["headline", "body", "update_note", "social", "internal"] as const).map(
              (k) =>
                r[k] && (
                  <div key={k} className={`rect-block ${k === "body" ? "main" : ""}`}>
                    <div className="rect-head">
                      <h4>{T.rect[k]}</h4>
                      <CopyBtn text={r[k]} label={T.copy} done={T.copied} />
                    </div>
                    {k === "headline" ? <h3 className="rect-title">{r[k]}</h3> : <p>{r[k]}</p>}
                  </div>
                ),
            )}
            {!!r.principles?.length && (
              <div className="tool-block">
                <h4>{T.rect.principles}</h4>
                <ul>
                  {r.principles.map((p: any, i: number) => (
                    <li key={i}>
                      {p.text} {p.ref && <Refs refs={[p.ref]} onOpen={openRef} />}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
        {r && <p className="disclaimer center">{T.disclaimer}</p>}
      </div>
      {drawer && <SourceDrawer source={drawer.s} web={drawer.w} academic={drawer.a} onClose={() => setDrawer(null)} />}
    </>
  );
}
