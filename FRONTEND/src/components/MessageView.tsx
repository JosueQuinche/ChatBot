import { useEffect, useMemo, useState } from "react";
import { useApp } from "../lib/app";
import { renderAnswer } from "../lib/markdown";
import { runTool, sendFeedback } from "../lib/api";
import { countryName, retryTranslation, useNearViewport, useTranslated } from "../lib/translate";
import type { AcademicSource, Lang, Message, Source, WebSource } from "../lib/types";
import { EvidenceBadge, ScoreBar } from "./Controls";
import { GeneratedImage } from "./GeneratedImage";
import { IconCap, IconMap, IconCopy, IconFile, IconGlobe, IconThumbDown, IconThumbUp, IconLock } from "./Icons";

// Atajos de periodista bajo cada respuesta
const SUGGEST: Record<string, string> = { es: "Sigue preguntando", pt: "Continue perguntando", en: "Keep asking" };
const FOLLOW: Record<string, { label: string; q: string }[]> = {
  es: [
    { label: "Preguntas para la entrevista", q: "Prepárame 6 preguntas para entrevistar a las personas implicadas en este caso, cada una con su objetivo y el cuidado ético que requiere." },
    { label: "Resumen para mi editor", q: "Resume este análisis en 3 puntos claros para mi editor, con la recomendación y las fuentes clave." },
    { label: "Versión para redes", q: "Escribe un post breve y responsable para redes sociales sobre este tema, sin datos personales ni afirmaciones sin fuente." },
    { label: "Ilustración para la nota", q: "Crea una ilustración editorial para acompañar una nota sobre este tema, sin personas reales identificables." },
  ],
  pt: [
    { label: "Perguntas para a entrevista", q: "Prepare 6 perguntas para entrevistar as pessoas envolvidas neste caso, cada uma com seu objetivo e o cuidado ético necessário." },
    { label: "Resumo para o editor", q: "Resuma esta análise em 3 pontos claros para o meu editor, com a recomendação e as fontes principais." },
    { label: "Versão para redes", q: "Escreva um post curto e responsável para redes sociais sobre este tema, sem dados pessoais nem afirmações sem fonte." },
    { label: "Ilustração para a matéria", q: "Crie uma ilustração editorial para acompanhar uma matéria sobre este tema, sem pessoas reais identificáveis." },
  ],
  en: [
    { label: "Interview questions", q: "Prepare 6 questions to interview the people involved in this case, each with its purpose and the ethical care it requires." },
    { label: "Summary for my editor", q: "Summarise this analysis in 3 clear points for my editor, with the recommendation and the key sources." },
    { label: "Social media version", q: "Write a short, responsible social media post on this topic, with no personal data and no unsourced claims." },
    { label: "Illustration for the story", q: "Create an editorial illustration to accompany a story on this topic, with no identifiable real people." },
  ],
};

const REASONS = ["cita_incorrecta", "sin_fuente", "no_respondio", "idioma", "incompleta"] as const;

interface Props {
  message: Message;
  onCite: (s: Source | null, w: WebSource | null, a?: AcademicSource | null) => void;
  onFeedback: (rating: 1 | -1) => void;
  onMap?: () => void;
  readOnly?: boolean;
  onRegenerate?: (prompt: string, style: string) => void;
  onFollow?: (q: string) => void;
  isLast?: boolean;
}

// Traducciones de las preguntas sugeridas ya pedidas (idioma|preguntas → traducción)
const followCache = new Map<string, string[]>();

/** Preguntas «Sigue preguntando» en el idioma elegido: si se cambia el idioma con la
 *  respuesta en pantalla, se traducen (una sola vez por idioma) sin volver a consultar. */
function useFollowups(m: Message, lang: Lang, active: boolean) {
  const list = m.followups || [];
  const from = m.followupsLang || m.lang;
  const same = !list.length || from === lang;
  const key = `${lang}|${list.join("\n")}`;
  const [, bump] = useState(0);
  useEffect(() => {
    if (!active || same || followCache.has(key)) return;
    let alive = true;
    runTool<{ texts: string[] }>({ tool: "translate", lang, texts: list })
      .then((r) => {
        if (Array.isArray(r.texts) && r.texts.length === list.length) followCache.set(key, r.texts);
        if (alive) bump((n) => n + 1);
      })
      .catch(() => undefined); // si falla, se quedan en el idioma original
    return () => {
      alive = false;
    };
  }, [active, same, key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (same) return { items: list, loading: false };
  const tr = followCache.get(key);
  return { items: tr || list, loading: active && !tr };
}

function SourceCard({ s, onCite }: { s: Source; onCite: (s: Source | null, w: WebSource | null) => void }) {
  const { t, lang } = useApp();
  const title = useTranslated(s.title, (s.language as Lang) || null).text;
  return (
    <button type="button" className="source-card" onClick={() => onCite(s, null)}>
      <span className="cite static">{s.n}</span>
      <span className="source-main">
        <b>{title}</b>
        <small>{[s.section, s.page ? `${t("chat.page")} ${s.page}` : null, countryName(s.country, lang)].filter(Boolean).join(" · ")}</small>
      </span>
      <ScoreBar value={s.rerank_score ?? s.similarity ?? null} />
      {s.file_url && <IconFile />}
    </button>
  );
}

export function MessageView({ message: m, onCite, onFeedback, onMap, readOnly, onRegenerate, onFollow, isLast }: Props) {
  const { t, lang } = useApp();
  const [copied, setCopied] = useState(false);
  const [askReason, setAskReason] = useState(false);
  const [thanks, setThanks] = useState(false);
  const [original, setOriginal] = useState(false);

  // Contenido en el idioma elegido: las respuestas ya dadas se traducen al cambiar de idioma
  // (las citas textuales «…» y las marcas [n] se conservan); se puede ver el original.
  // Se traduce primero lo que está en pantalla (o cerca); lo demás, cuando la persona llega
  const [rootRef, near] = useNearViewport<HTMLDivElement>();
  const translatable = near && !m.pending && !m.error && !m.image && Boolean(m.content);
  const tr = useTranslated(
    m.content,
    m.role === "assistant" ? m.lang || null : null,
    m.role === "assistant" || m.content.length > 380 ? "md" : "plain",
    translatable && !original,
  );
  const shown = original || !translatable ? m.content : tr.text;
  const trFmt = m.role === "assistant" || m.content.length > 380 ? "md" : "plain";
  const trNote = translatable && !original && (tr.failed || tr.partial) ? (
    <p className="tr-note tr-failed">
      <IconGlobe /> {tr.failed ? t("tr.failed") : t("tr.partial")}
      <button type="button" className="linklike" onClick={() => retryTranslation(m.content, trFmt, lang)}>
        {t("tr.retry")}
      </button>
    </p>
  ) : translatable && (tr.translated || original || tr.loading) && (
    <p className="tr-note">
      <IconGlobe /> {tr.loading && !original ? t("tr.loading") : original ? t("tr.showingOriginal") : t("tr.auto")}
      {!tr.loading && (
        <button type="button" className="linklike" onClick={() => setOriginal((v) => !v)}>
          {original ? t("tr.showTranslation") : t("tr.showOriginal")}
        </button>
      )}
    </p>
  );

  const refs = useMemo(
    () => new Set([...(m.sources || []).map((s) => String(s.n)), ...(m.web || []).map((w) => w.n), ...(m.academic || []).map((a) => a.n)]),
    [m.sources, m.web, m.academic],
  );
  const html = useMemo(() => (m.role === "assistant" ? renderAnswer(shown, refs) : ""), [shown, m.role, refs]);
  const showFollow = Boolean(onFollow && isLast && !m.pending && !m.error && m.followups?.length);
  const follow = useFollowups(m, lang, showFollow);

  // Fuentes que la respuesta cita de verdad ([1], [2, 3]…)
  const cited = useMemo(() => {
    const set = new Set<string>();
    for (const g of m.content.matchAll(/\[((?:\d+\s*,\s*)*\d+)\]/g)) g[1].split(/\s*,\s*/).forEach((n) => set.add(n));
    return set;
  }, [m.content]);
  const citedSources = (m.sources || []).filter((s) => cited.has(String(s.n)));
  const otherSources = (m.sources || []).filter((s) => !cited.has(String(s.n)));
  // Si terminó sin citar nada, no hay respaldo documental aunque se hayan revisado documentos
  const evidence = !m.pending && m.engine !== "dify" && m.sources?.length && cited.size === 0 ? "sin_respaldo" : m.evidence ?? null;

  if (m.role === "user") {
    return (
      <div className="msg user" ref={rootRef}>
        <div className="bubble">
          {!!m.attachments?.length && (
            <div className="msg-files">
              {m.attachments.map((a) => (
                <span key={a.name}>
                  <IconFile /> {a.name}
                  {a.risks != null && (
                    <span className={`risk-tag ${a.high ? "sev-alto" : a.risks ? "sev-medio" : "sev-ok"}`}>
                      {a.risks} {t("chat.risks")}
                    </span>
                  )}
                </span>
              ))}
            </div>
          )}
          {shown}
          {trNote}
        </div>
      </div>
    );
  }

  if (m.image) {
    return (
      <div className="msg bot" ref={rootRef}>
        <img className="avatar" src="/logo.svg" alt="" />
        <div className="bubble">
          <GeneratedImage m={m} onRegenerate={readOnly ? undefined : onRegenerate} />
        </div>
      </div>
    );
  }

  const openRef = (ref: string) => {
    if (ref.startsWith("A")) onCite(null, null, m.academic?.find((a) => a.n === ref) || null);
    else if (ref.startsWith("W")) onCite(null, m.web?.find((w) => w.n === ref) || null);
    else onCite(m.sources?.find((s) => String(s.n) === ref) || null, null);
  };

  const rate = async (rating: 1 | -1, reason?: string) => {
    onFeedback(rating);
    setAskReason(false);
    setThanks(true);
    if (m.serverId) sendFeedback(m.serverId, rating, reason).catch(() => undefined);
  };

  return (
    <div className="msg bot" ref={rootRef}>
      <img className="avatar" src="/logo.svg" alt="" />
      <div className="bubble">
        <div className="msg-badges">
          <EvidenceBadge level={evidence} />
          {!!m.redacted && (
            <span className="badge redacted" title={t("chat.redactedHint")}>
              <IconLock /> {m.redacted} {t("chat.redacted")}
            </span>
          )}
          {m.lang && <span className="badge">{m.lang.toUpperCase()}</span>}
          {m.engine === "dify" && <span className="badge eng-dify">Dify</span>}
        </div>

        {m.pending && !m.content ? (
          <div className="typing" aria-label="…">
            <span />
            <span />
            <span />
          </div>
        ) : (
          <div
            className={`answer ${m.error ? "error" : ""}`}
            dangerouslySetInnerHTML={{ __html: html }}
            onClick={(e) => {
              const btn = (e.target as HTMLElement).closest<HTMLElement>(".cite");
              if (btn?.dataset.ref) openRef(btn.dataset.ref);
            }}
          />
        )}
        {trNote}

        {!!citedSources.length && (
          <div className="sources">
            <p className="sources-title">{t("chat.sources")}</p>
            <div className="source-list">
              {citedSources.map((s) => (
                <SourceCard key={s.n} s={s} onCite={onCite} />
              ))}
            </div>
          </div>
        )}
        {!m.pending && !!otherSources.length && (
          <details className="sources more">
            <summary>
              {t("chat.reviewed")} ({otherSources.length})
            </summary>
            <div className="source-list">
              {otherSources.map((s) => (
                <SourceCard key={s.n} s={s} onCite={onCite} />
              ))}
            </div>
          </details>
        )}

        {!!m.academic?.length && !m.pending && (
          <div className="sources academic">
            <p className="sources-title">
              <IconCap /> {t("chat.academicTitle")}
            </p>
            <div className="source-list">
              {[...m.academic]
                .sort((a, b) => Number(!m.content.includes(`${a.n}]`)) - Number(!m.content.includes(`${b.n}]`)))
                .map((a) => (
                  <button key={a.n} type="button" className={`source-card acad ${m.content.includes(`${a.n}]`) ? "" : "dim"}`} onClick={() => onCite(null, null, a)}>
                    <span className="cite static cite-acad">{a.n}</span>
                    <span className="source-main">
                      <b>{a.title}</b>
                      <small>{[a.authors, a.year, a.venue].filter(Boolean).join(" · ")}</small>
                    </span>
                    <span className="acad-tags">
                      {(a.title_lang || a.lang) && <span className="badge">{(a.title_lang || a.lang || "").toUpperCase()}</span>}
                      {a.translated && <span className="badge tr">{t("chat.translated")}</span>}
                      {a.oa && <span className="badge oa">{t("chat.oa")}</span>}
                    </span>
                  </button>
                ))}
            </div>
          </div>
        )}

        {!!m.web?.length && (
          <details className="sources">
            <summary>
              <IconGlobe /> {t("chat.webSources")} ({m.web.length})
            </summary>
            <div className="source-list">
              {m.web.map((w) => (
                <button key={w.n} type="button" className="source-card" onClick={() => onCite(null, w)}>
                  <span className="cite static cite-web">{w.n}</span>
                  <span className="source-main">
                    <b>{w.title}</b>
                    <small>{w.url.replace(/^https?:\/\//, "").split("/")[0]}</small>
                  </span>
                </button>
              ))}
            </div>
          </details>
        )}

        {!readOnly && !m.pending && !m.error && m.content && (
          <div className="msg-actions">
            <button
              type="button"
              className="chip-btn"
              onClick={() => {
                navigator.clipboard?.writeText(shown).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                });
              }}
            >
              <IconCopy /> {copied ? t("chat.copied") : t("chat.copy")}
            </button>
            {onMap && (
              <button type="button" className="chip-btn map-btn" onClick={onMap}>
                <IconMap /> {t("chat.map")}
              </button>
            )}
            {thanks || m.feedback ? (
              <span className="muted small">{t("chat.thanks")}</span>
            ) : (
              <>
                <button type="button" className="chip-btn" aria-label={t("chat.useful")} onClick={() => rate(1, "util")}>
                  <IconThumbUp />
                </button>
                <button type="button" className="chip-btn" aria-label={t("chat.notUseful")} onClick={() => setAskReason((v) => !v)}>
                  <IconThumbDown />
                </button>
              </>
            )}
            {askReason && (
              <div className="reasons">
                <span className="small muted">{t("chat.why")}</span>
                {REASONS.map((r) => (
                  <button key={r} type="button" className="chip-btn" onClick={() => rate(-1, r)}>
                    {t(`reason.${r}` as const)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {showFollow && onFollow && (
          <div className={`suggested dissolve ${follow.loading ? "translating" : ""}`} aria-label={SUGGEST[lang] || SUGGEST.es} aria-busy={follow.loading}>
            <span className="suggested-label">{SUGGEST[lang] || SUGGEST.es}</span>
            {follow.items.map((q) => (
              <button key={q} type="button" className="suggested-q" onClick={() => onFollow(q)}>
                <span aria-hidden="true">↳</span> {q}
              </button>
            ))}
          </div>
        )}
        {onFollow && isLast && !m.pending && !m.error && m.content.length > 200 && (
          <div className="followups dissolve">
            {(FOLLOW[lang] || FOLLOW.es).map((f) => (
              <button key={f.label} type="button" className="followup" onClick={() => onFollow(f.q)}>
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
