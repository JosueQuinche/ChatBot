import { useEffect, useRef, useState } from "react";
import { useApp } from "../lib/app";
import { useChats } from "../lib/chats";
import { useAuth } from "../lib/auth";
import { SUGGESTIONS } from "../lib/i18n";
import { conceptMap, describeImage, generateImage, localizeError, streamChat } from "../lib/api";
import { putImage } from "../lib/imagestore";
import { IMAGE_STYLES, imageStyleLabel } from "../components/GeneratedImage";
import { clientId, local, session, uid } from "../lib/storage";
import { extractPages } from "../lib/pdf";
import { readImageMeta, metaSummary } from "../lib/imagemeta";
import type { AcademicSource, Attachment, Engine, Message, Source, WebSource } from "../lib/types";
import { ImageLab } from "../components/ImageLab";
import { ConceptMapModal } from "../components/ConceptMap";
import { ExplorePanel } from "../components/ExplorePanel";
import { DecisionDialog, NTXT, ShareDialog } from "../components/NewsroomDialogs";
import { MessageView } from "../components/MessageView";
import { SourceDrawer } from "../components/SourceDrawer";
import { Topbar } from "../components/Topbar";
import { IconCap, IconClip, IconGlobe, IconPrint, IconSend, IconStop, IconX, IconChevron, IconTarget, IconFile, IconImage } from "../components/Icons";
import { Spinner } from "../components/Controls";
import { UsageNotice, UsageRing, useDailyUsage } from "../components/UsageRing";
import { useTranslated } from "../lib/translate";
import { ScrollProgress } from "../components/ScrollProgress";

// La persona ve un mensaje comprensible: si falló la red («Failed to fetch»), el aviso de conexión;
// si el servidor explicó el problema (límite, consulta vacía…), ese mensaje. Nunca trazas técnicas.
function friendlyError(e: unknown, netError: string) {
  const err = e as Error;
  if (!err?.message || err.name === "TypeError" || /failed to fetch|networkerror|load failed|fetch failed/i.test(err.message)) return netError;
  return err.message;
}

// «genera una imagen de…», «crie uma ilustração…», «make an infographic…»
const IMAGE_INTENT =
  /^(?:por favor[, ]*|please[, ]*)?(genera|gen[eé]rame|crea|cr[eé]ame|dibuja|dib[uú]jame|hazme|haz|dise[ñn]a|ilustra|gere|gera|crie|desenhe|fa[çc]a|generate|create|draw|make|design|illustrate)\b[^.?!\n]{0,40}?\b(imagen|ilustraci[oó]n|foto|fotograf[ií]a|representaci[oó]n|infograf[ií]a|dibujo|imagem|ilustra[çc][aã]o|infogr[aá]fico|desenho|image|illustration|picture|photo|infographic|drawing)/i;

const toBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = reject;
    r.readAsDataURL(file);
  });

/** Copia reducida (máx. 1600 px, JPEG) para la revisión con IA: pesa poco (límite de 4,5 MB por
 *  petición en Vercel), responde antes y gasta menos cuota. La foto original no se toca. */
async function toVisionImage(file: File): Promise<{ data: string; mime: string }> {
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * scale));
    c.height = Math.max(1, Math.round(img.naturalHeight * scale));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    return { data: c.toDataURL("image/jpeg", 0.85).split(",")[1] || "", mime: "image/jpeg" };
  } catch {
    return { data: await toBase64(file), mime: file.type };
  }
}

export function ChatPage() {
  const { t, lang, health, navigate } = useApp();
  const { user } = useAuth();
  const hour = new Date().getHours();
  const hello = { es: hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches", pt: hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite", en: hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening" }[lang];
  const { chats, activeId, create, update } = useChats();
  const chat = chats.find((c) => c.id === activeId) || null;
  const usage = useDailyUsage();
  const chatTitle = useTranslated(chat?.title || "", null, "plain", Boolean(chat)).text;

  const [engine, setEngine] = useState<Engine>(() => (local.get("aria.engine") === "dify" ? "dify" : "aria"));
  const [web, setWeb] = useState(false);
  const [imageMode, setImageMode] = useState(false);
  const [imageStyle, setImageStyle] = useState<string>("foto");
  const [academic, setAcademic] = useState(() => local.get("aria.academic") !== "0");
  const [lab, setLab] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"share" | "decision" | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [mapState, setMapState] = useState<{ msgId: string; loading: boolean; error: string | null } | null>(null);
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  // Documento en el que se enfoca la consulta (la referencia evita leer un valor desfasado al enviar)
  const [focus, setFocusState] = useState<{ id: string; title: string } | null>(null);
  const focusRef = useRef<{ id: string; title: string } | null>(null);
  const setFocus = (f: { id: string; title: string } | null) => {
    focusRef.current = f;
    setFocusState(f);
  };
  const [drawer, setDrawer] = useState<{ s: Source | null; w: WebSource | null; a?: AcademicSource | null } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const difyAvailable = Boolean(health?.services.dify);
  const webAvailable = Boolean(health?.services.web);

  useEffect(() => local.set("aria.engine", engine), [engine]);
  useEffect(() => local.set("aria.academic", academic ? "1" : "0"), [academic]);
  const academicAvailable = health?.services.academic !== false;
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [chat?.messages]);
  useEffect(() => {
    if (chat) setEngine(chat.engine);
  }, [chat?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------- Adjuntos ------------------------------
  async function addFiles(files: FileList | null) {
    if (!files) return;
    const patchAtt = (id: string, p: Partial<Attachment>) => setAttachments((a) => a.map((x) => (x.id === id ? { ...x, ...p } : x)));
    for (const file of Array.from(files).slice(0, 3 - attachments.length)) {
      const isImage = file.type.startsWith("image/");
      const id = uid();
      const att: Attachment = { id, name: file.name, kind: isImage ? "image" : "document", text: "", status: "processing" };
      if (isImage) {
        att.file = file;
        att.preview = URL.createObjectURL(file);
      }
      setAttachments((a) => [...a, att]);
      try {
        if (isImage) {
          if (file.size > 4 * 1024 * 1024) throw new Error(lang === "pt" ? "a imagem passa de 4 MB." : lang === "en" ? "the image exceeds 4 MB." : "la imagen supera 4 MB.");
          // 1) Metadatos en el propio navegador (inmediato, sin red)
          const meta = await readImageMeta(file).catch(() => null);
          patchAtt(id, { meta });
          setLab(id);
          // 2) Revisión ética con el modelo de visión
          let text = "";
          let review = null;
          let visionError: string | undefined;
          try {
            const small = await toVisionImage(file);
            const r = await describeImage(small.data, small.mime, lang);
            text = r.text;
            review = r.review;
          } catch (e) {
            visionError = (e as Error).message;
          }
          const full = [
            "REVISIÓN DE IMAGEN",
            text ? `Análisis visual: ${text}` : "Análisis visual no disponible.",
            meta ? `Metadatos del archivo: ${metaSummary(meta)}` : "",
          ]
            .filter(Boolean)
            .join("\n");
          patchAtt(id, { text: full.slice(0, 8000), review, visionError, status: "ready" });
        } else {
          let text = "";
          if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) text = (await extractPages(file)).join("\n\n");
          else text = await file.text();
          patchAtt(id, { text: text.slice(0, 8000), status: "ready" });
        }
      } catch (e) {
        setAttachments((a) => a.filter((x) => x.id !== id));
        if (att.preview) URL.revokeObjectURL(att.preview);
        alert(`${file.name}: ${(e as Error).message}`);
      }
    }
  }

  const removeAtt = (a: Attachment) => {
    if (a.preview) URL.revokeObjectURL(a.preview);
    setAttachments((x) => x.filter((y) => y.id !== a.id));
  };

  // --------------------------- Envío -------------------------------
  async function send(text?: string, opts: { compare?: string[] } = {}) {
    if (busy) {
      abortRef.current?.abort();
      return;
    }
    const query = (text ?? input).trim();
    if (!query || attachments.some((a) => a.status === "processing")) return;

    if (imageMode || IMAGE_INTENT.test(query)) {
      const st = imageMode ? imageStyle : /infogr/i.test(query) ? "infografia" : /ilustra|illustra|dibuj|desenh|draw/i.test(query) ? "ilustracion" : "foto";
      return sendImage(query, st);
    }
    // Sin consultas disponibles hoy: el aviso sobre el cuadro indica cuándo se restablece
    if (usage?.exhausted && Date.parse(usage.reset_at) > Date.now()) return;
    const current = chat || create(engine, query);
    const ready = attachments.filter((a) => a.status === "ready");
    const userMsg: Message = {
      id: uid(),
      role: "user",
      content: query,
      createdAt: Date.now(),
      attachments: ready.map((a) => ({
        name: a.name,
        kind: a.kind,
        risks: a.review ? a.review.risks.length : undefined,
        high: a.review ? a.review.risks.filter((r) => r.severity === "alto").length + (a.meta?.gps || a.meta?.aiMarkers.length ? 1 : 0) : undefined,
      })),
    };
    const botId = uid();
    const botMsg: Message = { id: botId, role: "assistant", content: "", createdAt: Date.now(), pending: true, engine };
    const history = current.messages.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content }));
    update(current.id, (c) => ({ ...c, engine, messages: [...c.messages, userMsg, botMsg] }));
    setInput("");
    if (inputRef.current) inputRef.current.style.height = "auto";
    setLab(null);
    setAttachments([]);
    setBusy(true);

    const patch = (fn: (m: Message) => Message) =>
      update(current.id, (c) => ({ ...c, messages: c.messages.map((m) => (m.id === botId ? fn(m) : m)) }));

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      await streamChat(
        {
          query,
          conversation_id: current.id,
          client_id: clientId(),
          lang,
          engine,
          web: web && webAvailable,
          academic: academic && academicAvailable,
          compare: opts.compare,
          focus_document: focusRef.current?.id,
          history,
          attachments: ready.map((a) => ({ name: a.name, text: a.text })),
          dify_conversation_id: current.difyConversationId || null,
        },
        (event, data) => {
          if (event === "meta")
            patch((m) => ({ ...m, sources: data.sources, web: data.web, academic: data.academic, evidence: data.evidence, lang: data.lang, engine: data.engine, redacted: data.redacted || 0 }));
          else if (event === "sources") patch((m) => ({ ...m, sources: data.sources }));
          else if (event === "token") patch((m) => ({ ...m, content: m.content + data.t }));
          else if (event === "done") {
            patch((m) => ({ ...m, pending: false, serverId: data.message_id, latencyMs: data.latency_ms, followups: Array.isArray(data.followups) ? data.followups.slice(0, 3) : [], followupsLang: ["es", "pt", "en"].includes(data.followups_lang) ? data.followups_lang : lang }));
            if (data.dify_conversation_id) update(current.id, (c) => ({ ...c, difyConversationId: data.dify_conversation_id }));
          } else if (event === "error") patch((m) => ({ ...m, pending: false, error: true, content: localizeError(data.message) }));
        },
        ctrl.signal,
      );
    } catch (e) {
      if ((e as Error).name === "AbortError") patch((m) => ({ ...m, pending: false, content: `${m.content}\n\n_${t("chat.stopped")}_` }));
      else patch((m) => ({ ...m, pending: false, error: true, content: friendlyError(e, t("chat.netError")) }));
    } finally {
      patch((m) => ({ ...m, pending: false }));
      abortRef.current = null;
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  // Imagen generada con IA (Gemini o Pollinations), revisada antes con criterios éticos
  async function sendImage(prompt: string, style: string) {
    const current = chat || create(engine, prompt);
    const imgId = uid();
    const botId = uid();
    const userMsg: Message = { id: uid(), role: "user", content: prompt, createdAt: Date.now() };
    const botMsg: Message = { id: botId, role: "assistant", content: "", createdAt: Date.now(), pending: true, image: { id: imgId, caption: "", provider: "", style, prompt } };
    update(current.id, (c) => ({ ...c, messages: [...c.messages, userMsg, botMsg] }));
    setInput("");
    if (inputRef.current) inputRef.current.style.height = "auto";
    setBusy(true);
    const patch = (fn: (m: Message) => Message) => update(current.id, (c) => ({ ...c, messages: c.messages.map((m) => (m.id === botId ? fn(m) : m)) }));
    try {
      const r = await generateImage(prompt, lang, style);
      if (!r.allowed || !r.image) {
        patch((m) => ({ ...m, pending: false, content: r.reason || "", image: { ...m.image!, blocked: true } }));
      } else {
        await putImage(imgId, r.image);
        patch((m) => ({ ...m, pending: false, content: r.caption || "", image: { ...m.image!, caption: r.caption || prompt, provider: r.provider || "" } }));
      }
    } catch (e) {
      patch((m) => ({ ...m, pending: false, error: true, image: undefined, content: friendlyError(e, t("chat.netError")) }));
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  // Consulta enfocada en un documento de la Biblioteca (botón «Solo este documento»)
  useEffect(() => {
    const raw = session.get("aria.focus");
    if (!raw) return;
    session.remove("aria.focus");
    try {
      const f = JSON.parse(raw);
      if (f?.id && f?.title) setFocus({ id: String(f.id), title: String(f.title) });
    } catch {
      /* valor inválido */
    }
  }, []);

  // Pregunta enviada desde la portada (Inicio)
  useEffect(() => {
    const pending = session.get("aria.pending");
    if (pending) {
      session.remove("aria.pending");
      send(pending);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const labAtt = attachments.find((a) => a.id === lab) || null;

  // Mapa conceptual de una respuesta (se guarda en el mensaje para no regenerarlo)
  async function openMap(msgId: string, force = false) {
    if (!chat) return;
    const idx = chat.messages.findIndex((x) => x.id === msgId);
    const m = chat.messages[idx];
    if (!m) return;
    if (m.map && !force) return setMapState({ msgId, loading: false, error: null });
    setMapState({ msgId, loading: true, error: null });
    const q = [...chat.messages.slice(0, idx)].reverse().find((x) => x.role === "user")?.content || "";
    try {
      const { map } = await conceptMap({
        query: q,
        answer: m.content,
        lang: m.lang || lang,
        sources: (m.sources || []).map((s) => ({ n: s.n, title: s.title })),
        academic: (m.academic || []).map((a) => ({ n: a.n, authors: a.authors, year: a.year })),
      });
      const chatId = chat.id;
      update(chatId, (c) => ({ ...c, messages: c.messages.map((x) => (x.id === msgId ? { ...x, map } : x)) }));
      setMapState({ msgId, loading: false, error: null });
    } catch (e) {
      setMapState({ msgId, loading: false, error: (e as Error).message });
    }
  }
  const mapMsg = mapState && chat ? chat.messages.find((x) => x.id === mapState.msgId) : null;

  const autosize = (el: HTMLTextAreaElement) => {
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  };

  return (
    <>
      <Topbar>
        <h1 className="page-title">{chat ? chatTitle : t("app.fullName")}</h1>
        <div className="top-tools">
          {difyAvailable && (
          <div className="segmented text" role="group" aria-label={t("chat.engine")}>
            <button type="button" aria-pressed={engine === "aria"} onClick={() => setEngine("aria")}>
              {t("chat.engine.aria")}
            </button>
            <button
              type="button"
              aria-pressed={engine === "dify"}
              onClick={() => setEngine("dify")}
            >
              {t("chat.engine.dify")}
            </button>
          </div>
          )}
          {academicAvailable && engine === "aria" && (
            <button
              type="button"
              data-tour="academic"
              className={`chip-btn ${academic ? "on" : ""}`}
              aria-pressed={academic}
              title={t("chat.academicHint")}
              onClick={() => setAcademic((v) => !v)}
            >
              <IconCap /> {t("chat.academic")}
            </button>
          )}
          {webAvailable && engine === "aria" && (
            <button type="button" className={`chip-btn ${web ? "on" : ""}`} aria-pressed={web} onClick={() => setWeb((v) => !v)}>
              <IconGlobe /> {t("chat.web")}
            </button>
          )}
          {chat && chat.messages.length > 1 && (
            <button type="button" className="chip-btn" data-tour="report" onClick={() => navigate(`informe/${chat.id}`)}>
              <IconPrint /> {t("chat.report")}
            </button>
          )}
          {chat && chat.messages.some((m) => m.role === "assistant" && !m.pending && !m.error) && (
            <div className="actions-menu" data-tour="actions">
              <button type="button" className="chip-btn" aria-expanded={actionsOpen} onClick={() => setActionsOpen((v) => !v)}>
                {t("chat.actions")} <IconChevron />
              </button>
              {actionsOpen && (
                <div className="actions-pop dissolve" onMouseLeave={() => setActionsOpen(false)}>
                  <button type="button" onClick={() => { setActionsOpen(false); setDialog("share"); }}>
                    {NTXT[lang].share}
                  </button>
                  <button type="button" onClick={() => { setActionsOpen(false); setDialog("decision"); }}>
                    {NTXT[lang].decide}
                  </button>
                  <button type="button" onClick={() => { setActionsOpen(false); navigate(`informe/${chat.id}`); }}>
                    {t("chat.report")}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </Topbar>

      <div className="scroll-wrap">
      <section className="messages" ref={listRef} aria-live="polite">
        {!chat || chat.messages.length === 0 ? (
          <div className="welcome">
            <h2>
              <img src="/logo.svg" alt="" width={34} height={34} />
              {hello}
              {user ? `, ${user.name.split(" ")[0]}` : ""}
            </h2>
            <p className="lead">{t("chat.lead")}</p>
            <p className="scope">{t("chat.scope")}</p>
            <div className="mode-cards">
              {SUGGESTIONS[lang].map((s) => (
                <button key={s.q} type="button" className="mode-card" onClick={() => send(s.q)}>
                  <span className="mode-label">{t(s.mode)}</span>
                  <span>{s.q}</span>
                </button>
              ))}
            </div>
            <ExplorePanel onAsk={(q, o) => send(q, o)} />
          </div>
        ) : (
          chat.messages.map((m) => (
            <MessageView
              key={m.id}
              message={m}
              onCite={(s, w, a) => setDrawer({ s, w, a })}
              onMap={m.role === "assistant" && !m.image && !m.pending && !m.error && m.content.length > 200 ? () => openMap(m.id) : undefined}
              onRegenerate={(p, st) => sendImage(p, st)}
              onFollow={(q) => send(q)}
              isLast={m.id === chat.messages[chat.messages.length - 1]?.id}
              onFeedback={(rating) =>
                update(chat.id, (c) => ({ ...c, messages: c.messages.map((x) => (x.id === m.id ? { ...x, feedback: rating } : x)) }))
              }
            />
          ))
        )}
      </section>
      <ScrollProgress target={listRef} />
      </div>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        {focus && (
          <div className="focus-chip">
            <span>
              <IconTarget /> {t("chat.focus")}: <strong>{focus.title}</strong>
            </span>
            <button type="button" className="icon-btn tiny" aria-label={t("chat.focusClear")} title={t("chat.focusClear")} onClick={() => setFocus(null)}>
              <IconX />
            </button>
          </div>
        )}
        {!!attachments.length && (
          <div className="attachments">
            {attachments.map((a) => {
              const nRisk = a.review?.risks.length || 0;
              const high = (a.review?.risks.filter((r) => r.severity === "alto").length || 0) + (a.meta?.gps || a.meta?.aiMarkers.length ? 1 : 0);
              return a.kind === "image" ? (
                <span key={a.id} className={`att att-img ${a.status}`}>
                  <button type="button" className="att-thumb" onClick={() => setLab(a.id)} aria-label={t("chat.reviewImage")}>
                    {a.preview && <img src={a.preview} alt="" />}
                  </button>
                  <span className="att-info">
                    <b>{a.name}</b>
                    {a.status === "processing" ? (
                      <small>
                        <Spinner /> {t("chat.reviewing")}
                      </small>
                    ) : (
                      <button type="button" className={`att-risk ${high ? "sev-alto" : nRisk ? "sev-medio" : "sev-ok"}`} onClick={() => setLab(a.id)}>
                        {a.review ? `${nRisk} ${t("chat.risks")}` : t("chat.metadata")} · {t("chat.reviewImage")}
                      </button>
                    )}
                  </span>
                  <button type="button" aria-label="×" onClick={() => removeAtt(a)}>
                    <IconX />
                  </button>
                </span>
              ) : (
                <span key={a.id} className={`att ${a.status}`}>
                  <IconFile /> {a.name}
                  {a.status === "processing" ? (
                    <>
                      <Spinner /> <small>{t("chat.processing")}</small>
                    </>
                  ) : (
                    <button type="button" aria-label="×" onClick={() => removeAtt(a)}>
                      <IconX />
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        )}
        {imageMode && (
          <div className="image-mode-bar dissolve">
            <span>{t("chat.imageMode")}</span>
            {IMAGE_STYLES.map((st) => (
              <button key={st} type="button" className={`chip-btn ${imageStyle === st ? "on" : ""}`} onClick={() => setImageStyle(st)}>
                {imageStyleLabel(lang, st)}
              </button>
            ))}
            <button type="button" className="icon-btn" aria-label="×" onClick={() => setImageMode(false)}>
              <IconX />
            </button>
          </div>
        )}
        <UsageNotice usage={usage} />
        <div className="composer-row">
          <label className="icon-btn" title={t("chat.attach")} aria-label={t("chat.attach")}>
            <input
              type="file"
              hidden
              multiple
              accept="application/pdf,.pdf,.txt,.md,image/png,image/jpeg,image/webp"
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <IconClip />
          </label>
          <button
            type="button"
            className={`icon-btn img-toggle ${imageMode ? "on" : ""}`}
            data-tour="image"
            title={t("chat.imageBtn")}
            aria-label={t("chat.imageBtn")}
            aria-pressed={imageMode}
            onClick={() => setImageMode((v) => !v)}
          >
            <IconImage />
          </button>
          <textarea
            ref={inputRef}
            rows={1}
            maxLength={4000}
            aria-label={t("chat.placeholder")}
            value={input}
            placeholder={imageMode ? t("chat.imagePh") : t("chat.placeholder")}
            onChange={(e) => {
              setInput(e.target.value);
              autosize(e.target);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
          />
          <UsageRing usage={usage} />
          <button type="submit" className={`send ${busy ? "stop" : ""}`} aria-label={busy ? "Stop" : "Send"}>
            {busy ? <IconStop /> : <IconSend />}
          </button>
        </div>
        <p className="disclaimer">
          {t("chat.disclaimer")}{" "}
          <button type="button" className="linklike" onClick={() => navigate("acerca")}>
            {t("chat.aboutLink")}
          </button>
          {input.length > 3500 && <span className="char-count"> · {input.length}/4000 · {t("chat.tooLong")}</span>}
        </p>
      </form>

      {drawer && <SourceDrawer source={drawer.s} web={drawer.w} academic={drawer.a} onClose={() => setDrawer(null)} />}
      {dialog === "share" && chat && <ShareDialog chat={chat} onClose={() => setDialog(null)} />}
      {dialog === "decision" && chat && <DecisionDialog chat={chat} onClose={() => setDialog(null)} />}
      {mapState && (
        <ConceptMapModal
          map={mapMsg?.map || null}
          loading={mapState.loading}
          error={mapState.error}
          onRetry={() => openMap(mapState.msgId, true)}
          onClose={() => setMapState(null)}
        />
      )}
      {labAtt && (
        <ImageLab
          att={labAtt}
          onClose={() => setLab(null)}
          onAsk={(q) => {
            setLab(null);
            send(q);
          }}
        />
      )}
    </>
  );
}
