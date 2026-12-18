// Laboratorio de imagen: revisión ética (riesgos), verificación de origen
// (metadatos, credenciales C2PA, búsqueda inversa) y protección (difuminar rostros y
// descargar una copia sin metadatos). Todo el procesamiento de píxeles ocurre en el navegador.
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../lib/app";
import { metaFindings } from "../lib/imagemeta";
import type { Attachment, Lang, RiskType } from "../lib/types";
import { LangSelect, Spinner } from "./Controls";
import { IconExternal, IconX } from "./Icons";

type Rect = { x: number; y: number; w: number; h: number };
type Mode = "pixel" | "blur" | "solid";

const RISK: Record<Lang, Record<RiskType, string>> = {
  es: {
    menor: "Menor de edad", victima: "Víctima", herido_o_fallecido: "Personas heridas o fallecidas", violencia_explicita: "Violencia explícita",
    desnudez: "Desnudez", persona_identificable: "Persona identificable", datos_personales: "Datos personales visibles",
    documento_identidad: "Documento de identidad", matricula_vehiculo: "Matrícula de vehículo", ubicacion_identificable: "Ubicación identificable",
    simbolo_sensible: "Símbolo sensible", posible_ia: "Posible imagen generada con IA", posible_edicion: "Posible edición o montaje",
    marca_o_logo: "Marca o logotipo", contenido_de_terceros: "Contenido de terceros (derechos de autor)",
  },
  pt: {
    menor: "Menor de idade", victima: "Vítima", herido_o_fallecido: "Pessoas feridas ou mortas", violencia_explicita: "Violência explícita",
    desnudez: "Nudez", persona_identificable: "Pessoa identificável", datos_personales: "Dados pessoais visíveis",
    documento_identidad: "Documento de identidade", matricula_vehiculo: "Placa de veículo", ubicacion_identificable: "Localização identificável",
    simbolo_sensible: "Símbolo sensível", posible_ia: "Possível imagem gerada por IA", posible_edicion: "Possível edição ou montagem",
    marca_o_logo: "Marca ou logotipo", contenido_de_terceros: "Conteúdo de terceiros (direitos autorais)",
  },
  en: {
    menor: "Minor", victima: "Victim", herido_o_fallecido: "Injured or deceased people", violencia_explicita: "Graphic violence",
    desnudez: "Nudity", persona_identificable: "Identifiable person", datos_personales: "Visible personal data",
    documento_identidad: "ID document", matricula_vehiculo: "Licence plate", ubicacion_identificable: "Identifiable location",
    simbolo_sensible: "Sensitive symbol", posible_ia: "Possibly AI-generated", posible_edicion: "Possible editing or montage",
    marca_o_logo: "Brand or logo", contenido_de_terceros: "Third-party content (copyright)",
  },
};

const TXT = {
  es: {
    title: "Revisión de imagen", tabRisk: "Riesgos éticos", tabOrigin: "Origen y verificación", analyzing: "Analizando la imagen…",
    none: "No se detectaron riesgos evidentes. Revisa igualmente el contexto de la imagen.", high: "alto", medium: "medio", low: "bajo",
    risks: "riesgos", faces: "rostros", minors: "posible menor", signals: "Indicios visuales de IA o manipulación",
    desc: "Descripción", text: "Texto visible", ask: "Analizar con ARIA", askQ: (n: string) => `Analiza los riesgos éticos y legales de publicar esta imagen (${n}) y qué medidas debo tomar antes de publicarla.`,
    blurFaces: "Difuminar rostros", draw: "Marcar zona", undo: "Deshacer", clear: "Quitar todo", mode: "Efecto", pixel: "Pixelado", blur: "Desenfoque", solid: "Tapar",
    download: "Descargar copia segura", downloadHint: "Aplica lo difuminado y elimina todos los metadatos (GPS, cámara, autor).",
    drawHint: "Arrastra sobre la imagen para cubrir una zona (placa, documento, rostro…).",
    meta: "Metadatos del archivo", camera: "Cámara", date: "Fecha original", modified: "Modificada", software: "Software", author: "Autor / derechos",
    dims: "Dimensiones", size: "Tamaño", gps: "Ubicación GPS", c2pa: "Credenciales de contenido (C2PA)", yes: "Sí", no: "No", map: "Ver en mapa",
    reverse: "Búsqueda inversa", reverseHint: "Copia la imagen y pégala (Ctrl + V) en el buscador para ver si ya circuló antes, con otra fecha o en otro contexto.",
    copy: "Copiar imagen", copied: "Imagen copiada", copyFail: "Tu navegador no permite copiar: descarga la copia y súbela.",
    forensic: "Análisis forense", verifyC2pa: "Verificar credenciales",
    visionOff: "La revisión automática no está disponible", local: "Los metadatos se leyeron en tu equipo; la imagen no se sube a ningún buscador.",
    disclaimer: "Son indicios, no pruebas. Contrasta siempre con la fuente original antes de publicar.",
    f: {
      ai: "Los metadatos indican generación con IA: {x}.", gps: "La foto contiene coordenadas GPS ({x}): publicar el archivo original puede exponer a la fuente o a las personas. Descarga la copia segura.",
      edited: "Pasó por software de edición: {x}. No implica manipulación, pero conviene pedir el original.",
      c2pa: "Tiene credenciales de contenido (C2PA): verifica su historial de edición.", noexif: "Sin metadatos de cámara: es habitual en imágenes reenviadas por redes o mensajería; pide el archivo original.",
      author: "Autoría declarada: {x}. Comprueba los derechos de uso.",
    },
  },
  pt: {
    title: "Revisão de imagem", tabRisk: "Riscos éticos", tabOrigin: "Origem e verificação", analyzing: "Analisando a imagem…",
    none: "Nenhum risco evidente detectado. Revise mesmo assim o contexto da imagem.", high: "alto", medium: "médio", low: "baixo",
    risks: "riscos", faces: "rostos", minors: "possível menor", signals: "Indícios visuais de IA ou manipulação",
    desc: "Descrição", text: "Texto visível", ask: "Analisar com a ARIA", askQ: (n: string) => `Analise os riscos éticos e legais de publicar esta imagem (${n}) e quais medidas devo tomar antes de publicá-la.`,
    blurFaces: "Desfocar rostos", draw: "Marcar área", undo: "Desfazer", clear: "Remover tudo", mode: "Efeito", pixel: "Pixelado", blur: "Desfoque", solid: "Cobrir",
    download: "Baixar cópia segura", downloadHint: "Aplica o desfoque e remove todos os metadados (GPS, câmera, autor).",
    drawHint: "Arraste sobre a imagem para cobrir uma área (placa, documento, rosto…).",
    meta: "Metadados do arquivo", camera: "Câmera", date: "Data original", modified: "Modificada", software: "Software", author: "Autor / direitos",
    dims: "Dimensões", size: "Tamanho", gps: "Localização GPS", c2pa: "Credenciais de conteúdo (C2PA)", yes: "Sim", no: "Não", map: "Ver no mapa",
    reverse: "Busca reversa", reverseHint: "Copie a imagem e cole (Ctrl + V) no buscador para ver se já circulou antes, com outra data ou em outro contexto.",
    copy: "Copiar imagem", copied: "Imagem copiada", copyFail: "Seu navegador não permite copiar: baixe a cópia e envie-a.",
    forensic: "Análise forense", verifyC2pa: "Verificar credenciais",
    visionOff: "A revisão automática não está disponível", local: "Os metadados foram lidos no seu computador; a imagem não é enviada a nenhum buscador.",
    disclaimer: "São indícios, não provas. Confirme sempre com a fonte original antes de publicar.",
    f: {
      ai: "Os metadados indicam geração por IA: {x}.", gps: "A foto contém coordenadas GPS ({x}): publicar o arquivo original pode expor a fonte ou as pessoas. Baixe a cópia segura.",
      edited: "Passou por software de edição: {x}. Não implica manipulação, mas convém pedir o original.",
      c2pa: "Tem credenciais de conteúdo (C2PA): verifique o histórico de edição.", noexif: "Sem metadados de câmera: comum em imagens reenviadas por redes ou mensageiros; peça o arquivo original.",
      author: "Autoria declarada: {x}. Verifique os direitos de uso.",
    },
  },
  en: {
    title: "Image review", tabRisk: "Ethical risks", tabOrigin: "Origin & verification", analyzing: "Analysing the image…",
    none: "No obvious risks detected. Still review the context of the image.", high: "high", medium: "medium", low: "low",
    risks: "risks", faces: "faces", minors: "possible minor", signals: "Visual signs of AI or manipulation",
    desc: "Description", text: "Visible text", ask: "Analyse with ARIA", askQ: (n: string) => `Analyse the ethical and legal risks of publishing this image (${n}) and what steps I should take before publishing it.`,
    blurFaces: "Blur faces", draw: "Mark area", undo: "Undo", clear: "Clear all", mode: "Effect", pixel: "Pixelate", blur: "Blur", solid: "Cover",
    download: "Download safe copy", downloadHint: "Applies the blurring and strips all metadata (GPS, camera, author).",
    drawHint: "Drag over the image to cover an area (plate, document, face…).",
    meta: "File metadata", camera: "Camera", date: "Original date", modified: "Modified", software: "Software", author: "Author / rights",
    dims: "Dimensions", size: "Size", gps: "GPS location", c2pa: "Content Credentials (C2PA)", yes: "Yes", no: "No", map: "View on map",
    reverse: "Reverse image search", reverseHint: "Copy the image and paste it (Ctrl + V) into the search engine to see whether it circulated before, with another date or context.",
    copy: "Copy image", copied: "Image copied", copyFail: "Your browser can't copy images: download the copy and upload it.",
    forensic: "Forensic analysis", verifyC2pa: "Verify credentials",
    visionOff: "Automatic review is unavailable", local: "Metadata was read on your device; the image is not uploaded to any search engine.",
    disclaimer: "These are signals, not proof. Always check with the original source before publishing.",
    f: {
      ai: "Metadata indicates AI generation: {x}.", gps: "The photo contains GPS coordinates ({x}): publishing the original file can expose the source or the people in it. Download the safe copy.",
      edited: "It went through editing software: {x}. This doesn't mean manipulation, but ask for the original.",
      c2pa: "It carries Content Credentials (C2PA): check its edit history.", noexif: "No camera metadata: common for images forwarded via social media or messaging; ask for the original file.",
      author: "Declared authorship: {x}. Check usage rights.",
    },
  },
} as const;

const REVERSE = [
  { name: "Google Lens", url: "https://lens.google.com/" },
  { name: "TinEye", url: "https://tineye.com/" },
  { name: "Bing Visual Search", url: "https://www.bing.com/visualsearch" },
  { name: "Yandex Images", url: "https://yandex.com/images/" },
];

const faceRect = (b: number[]): Rect => {
  const [y0, x0, y1, x1] = b.map((v) => v / 1000);
  const padX = (x1 - x0) * 0.15, padY = (y1 - y0) * 0.15;
  const x = Math.max(0, x0 - padX), y = Math.max(0, y0 - padY);
  return { x, y, w: Math.min(1, x1 + padX) - x, h: Math.min(1, y1 + padY) - y };
};

function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, r: Rect, W: number, H: number, mode: Mode) {
  const x = Math.round(r.x * W), y = Math.round(r.y * H), w = Math.max(1, Math.round(r.w * W)), h = Math.max(1, Math.round(r.h * H));
  if (mode === "solid") {
    ctx.fillStyle = "#111";
    ctx.fillRect(x, y, w, h);
    return;
  }
  const block = Math.max(6, Math.round(Math.min(w, h) / 7));
  const canBlur = mode === "blur" && "filter" in ctx;
  if (canBlur) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.filter = `blur(${block}px)`;
    ctx.drawImage(img, 0, 0, W, H);
    ctx.filter = "none";
    ctx.restore();
    // refuerzo: un pixelado suave por debajo del desenfoque impide reconstruir rasgos
  }
  const sw = Math.max(1, Math.ceil(w / block)), sh = Math.max(1, Math.ceil(h / block));
  const small = document.createElement("canvas");
  small.width = sw;
  small.height = sh;
  const sctx = small.getContext("2d")!;
  sctx.drawImage(img, r.x * img.naturalWidth, r.y * img.naturalHeight, r.w * img.naturalWidth, r.h * img.naturalHeight, 0, 0, sw, sh);
  if (canBlur) {
    ctx.globalAlpha = 0.55;
    ctx.imageSmoothingEnabled = true;
  } else ctx.imageSmoothingEnabled = false;
  ctx.drawImage(small, 0, 0, sw, sh, x, y, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.globalAlpha = 1;
}

interface Props {
  att: Attachment;
  onClose: () => void;
  onAsk: (q: string) => void;
}

export function ImageLab({ att, onClose, onAsk }: Props) {
  const { lang } = useApp();
  const T = TXT[lang];
  const R = RISK[lang];
  const [tab, setTab] = useState<"risk" | "origin">("risk");
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [blurFaces, setBlurFaces] = useState(false);
  const [manual, setManual] = useState<Rect[]>([]);
  const [draft, setDraft] = useState<Rect | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [mode, setMode] = useState<Mode>("pixel");
  const [copied, setCopied] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  const review = att.review;
  const meta = att.meta;
  const faces = useMemo(() => (review?.faces || []).map((f) => ({ ...faceRect(f.box), minor: f.minor })), [review]);
  const rects = useMemo(() => [...(blurFaces ? faces : []), ...manual], [blurFaces, faces, manual]);
  const findings = meta ? metaFindings(meta) : [];
  const fmt = (s: string, v?: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v?.[k] ?? "");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (!att.preview) return;
    const i = new Image();
    i.onload = () => setImg(i);
    i.src = att.preview;
  }, [att.preview]);

  // Vista previa: imagen + zonas cubiertas + contornos de rostros detectados
  useEffect(() => {
    const c = canvas.current;
    if (!c || !img) return;
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const W = Math.round(img.naturalWidth * scale), H = Math.round(img.naturalHeight * scale);
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0, W, H);
    for (const r of rects) cover(ctx, img, r, W, H, mode);
    const lw = Math.max(2, W / 400);
    ctx.lineWidth = lw;
    if (!blurFaces)
      faces.forEach((f) => {
        ctx.strokeStyle = f.minor ? "#f59e0b" : "#15bcdf";
        ctx.setLineDash([lw * 3, lw * 2]);
        ctx.strokeRect(f.x * W, f.y * H, f.w * W, f.h * H);
      });
    if (draft) {
      ctx.strokeStyle = "#15bcdf";
      ctx.setLineDash([]);
      ctx.strokeRect(draft.x * W, draft.y * H, draft.w * W, draft.h * H);
    }
    ctx.setLineDash([]);
  }, [img, rects, faces, blurFaces, draft, mode]);

  const pos = (e: React.PointerEvent) => {
    const b = canvas.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), y: Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)) };
  };
  const toRect = (a: { x: number; y: number }, b: { x: number; y: number }): Rect => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });

  function render(blurred: boolean, maxSide = 4000) {
    if (!img) return null;
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const W = Math.round(img.naturalWidth * scale), H = Math.round(img.naturalHeight * scale);
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0, W, H);
    if (blurred) for (const r of rects) cover(ctx, img, r, W, H, mode);
    return c;
  }

  function download() {
    const c = render(true);
    c?.toBlob(
      (blob) => {
        if (!blob) return;
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${att.name.replace(/\.[^.]+$/, "")}_segura.jpg`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      },
      "image/jpeg",
      0.92,
    );
  }

  async function copy() {
    try {
      const c = render(false, 2000);
      const blob = await new Promise<Blob | null>((r) => c?.toBlob(r, "image/png"));
      if (!blob || !("ClipboardItem" in window)) throw new Error();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setCopied(T.copied);
    } catch {
      setCopied(T.copyFail);
    }
    setTimeout(() => setCopied(null), 3500);
  }

  const high = review?.risks.filter((r) => r.severity === "alto").length || 0;
  const sev = { alto: T.high, medio: T.medium, bajo: T.low } as const;

  return (
    <div className="lab-overlay" role="dialog" aria-modal="true" aria-label={T.title} onClick={onClose}>
      <div className="lab" onClick={(e) => e.stopPropagation()}>
        <header className="lab-head">
          <div>
            <strong>{T.title}</strong>
            <span className="lab-name">{att.name}</span>
          </div>
          <div className="lab-summary">
            {att.status === "processing" && !review ? (
              <span className="lab-chip">
                <Spinner /> {T.analyzing}
              </span>
            ) : (
              review && (
                <>
                  <span className={`lab-chip ${high ? "sev-alto" : review.risks.length ? "sev-medio" : "sev-ok"}`}>
                    {review.risks.length} {T.risks}
                  </span>
                  {!!faces.length && (
                    <span className="lab-chip">
                      {faces.length} {T.faces}
                    </span>
                  )}
                </>
              )
            )}
          </div>
          <LangSelect />
          <button type="button" className="icon-btn" aria-label="×" onClick={onClose}>
            <IconX />
          </button>
        </header>

        <div className="lab-body">
          <section className="lab-stage">
            <div className={`lab-canvas ${drawing ? "drawing" : ""}`}>
              {img ? (
                <canvas
                  ref={canvas}
                  onPointerDown={(e) => {
                    if (!drawing) return;
                    (e.target as HTMLElement).setPointerCapture(e.pointerId);
                    start.current = pos(e);
                  }}
                  onPointerMove={(e) => start.current && setDraft(toRect(start.current, pos(e)))}
                  onPointerUp={(e) => {
                    if (!start.current) return;
                    const r = toRect(start.current, pos(e));
                    start.current = null;
                    setDraft(null);
                    if (r.w > 0.01 && r.h > 0.01) setManual((m) => [...m, r]);
                  }}
                />
              ) : (
                <Spinner />
              )}
            </div>
            <div className="lab-tools">
              <button type="button" className={`lab-btn ${blurFaces ? "on" : ""}`} disabled={!faces.length} onClick={() => setBlurFaces((v) => !v)}>
                {T.blurFaces} {faces.length ? `(${faces.length})` : ""}
              </button>
              <button type="button" className={`lab-btn ${drawing ? "on" : ""}`} onClick={() => setDrawing((v) => !v)}>
                {T.draw}
              </button>
              <button type="button" className="lab-btn" disabled={!manual.length} onClick={() => setManual((m) => m.slice(0, -1))}>
                ↶ {T.undo}
              </button>
              <button
                type="button"
                className="lab-btn"
                disabled={!manual.length && !blurFaces}
                onClick={() => {
                  setManual([]);
                  setBlurFaces(false);
                }}
              >
                {T.clear}
              </button>
              <label className="lab-select">
                {T.mode}
                <select value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
                  <option value="pixel">{T.pixel}</option>
                  <option value="blur">{T.blur}</option>
                  <option value="solid">{T.solid}</option>
                </select>
              </label>
            </div>
            {drawing && <p className="lab-hint">{T.drawHint}</p>}
            <div className="lab-download">
              <button type="button" className="g-btn" onClick={download} disabled={!img}>
                ⬇ {T.download}
              </button>
              <small>{T.downloadHint}</small>
            </div>
          </section>

          <section className="lab-panel">
            <div className="lab-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={tab === "risk"} onClick={() => setTab("risk")}>
                {T.tabRisk}
              </button>
              <button type="button" role="tab" aria-selected={tab === "origin"} onClick={() => setTab("origin")}>
                {T.tabOrigin}
              </button>
            </div>

            {tab === "risk" ? (
              <div className="lab-scroll">
                {att.visionError && (
                  <p className="lab-note">
                    {T.visionOff}: {att.visionError}
                  </p>
                )}
                {!review && att.status === "processing" && (
                  <p className="lab-note">
                    <Spinner /> {T.analyzing}
                  </p>
                )}
                {review && (
                  <>
                    {review.risks.length ? (
                      <ul className="risk-list">
                        {review.risks.map((r, i) => (
                          <li key={i} className={`risk sev-${r.severity}`}>
                            <div>
                              <b>{R[r.type] || r.type}</b>
                              <span className="risk-sev">{sev[r.severity]}</span>
                            </div>
                            <p>{r.detail}</p>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="lab-note ok">{T.none}</p>
                    )}
                    {!!review.ai_signals.length && (
                      <div className="lab-block">
                        <h4>{T.signals}</h4>
                        <ul className="lab-ul">
                          {review.ai_signals.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div className="lab-block">
                      <h4>{T.desc}</h4>
                      <p>{review.description}</p>
                      {review.visible_text && (
                        <p className="small muted">
                          {T.text}: «{review.visible_text}»
                        </p>
                      )}
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="lab-scroll">
                {!!findings.length && (
                  <ul className="risk-list">
                    {findings.map((f) => (
                      <li key={f.key} className={`risk sev-${f.level === "info" ? "info" : f.level}`}>
                        <p>{fmt(T.f[f.key as keyof typeof T.f], f.vars)}</p>
                      </li>
                    ))}
                  </ul>
                )}
                {meta && (
                  <div className="lab-block">
                    <h4>{T.meta}</h4>
                    <dl className="meta-grid">
                      <dt>{T.dims}</dt>
                      <dd>
                        {meta.width}×{meta.height}px · {meta.format}
                      </dd>
                      <dt>{T.size}</dt>
                      <dd>{(meta.size / 1024).toFixed(0)} KB</dd>
                      <dt>{T.camera}</dt>
                      <dd>{[meta.make, meta.model, meta.lens].filter(Boolean).join(" · ") || "—"}</dd>
                      <dt>{T.date}</dt>
                      <dd>{meta.dateOriginal || "—"}</dd>
                      {meta.dateModified && (
                        <>
                          <dt>{T.modified}</dt>
                          <dd>{meta.dateModified}</dd>
                        </>
                      )}
                      <dt>{T.software}</dt>
                      <dd>{[meta.software, meta.creatorTool].filter(Boolean).join(" · ") || "—"}</dd>
                      {(meta.artist || meta.copyright) && (
                        <>
                          <dt>{T.author}</dt>
                          <dd>{[meta.artist, meta.copyright].filter(Boolean).join(" · ")}</dd>
                        </>
                      )}
                      <dt>{T.gps}</dt>
                      <dd>
                        {meta.gps ? (
                          <a href={`https://www.openstreetmap.org/?mlat=${meta.gps.lat}&mlon=${meta.gps.lon}#map=16/${meta.gps.lat}/${meta.gps.lon}`} target="_blank" rel="noreferrer">
                            {meta.gps.lat}, {meta.gps.lon} · {T.map} ↗
                          </a>
                        ) : (
                          T.no
                        )}
                      </dd>
                      <dt>{T.c2pa}</dt>
                      <dd>{meta.c2pa ? T.yes : T.no}</dd>
                    </dl>
                  </div>
                )}
                <div className="lab-block">
                  <h4>{T.reverse}</h4>
                  <p className="small muted">{T.reverseHint}</p>
                  <div className="lab-links">
                    <button type="button" className="lab-btn on" onClick={copy}>
                      ⧉ {T.copy}
                    </button>
                    {REVERSE.map((r) => (
                      <a key={r.name} className="lab-btn" href={r.url} target="_blank" rel="noreferrer">
                        {r.name} <IconExternal />
                      </a>
                    ))}
                  </div>
                  {copied && <p className="small lab-copied">{copied}</p>}
                </div>
                <div className="lab-block">
                  <h4>{T.forensic}</h4>
                  <div className="lab-links">
                    <a className="lab-btn" href="https://fotoforensics.com/" target="_blank" rel="noreferrer">
                      FotoForensics <IconExternal />
                    </a>
                    <a className="lab-btn" href="https://contentcredentials.org/verify" target="_blank" rel="noreferrer">
                      {T.verifyC2pa} <IconExternal />
                    </a>
                  </div>
                </div>
                <p className="small muted">{T.local}</p>
              </div>
            )}

            <footer className="lab-foot">
              <small>{T.disclaimer}</small>
              <button type="button" className="g-btn" disabled={att.status === "processing"} onClick={() => onAsk(T.askQ(att.name))}>
                {T.ask} →
              </button>
            </footer>
          </section>
        </div>
      </div>
    </div>
  );
}
