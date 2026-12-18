// Imagen generada con IA dentro de la conversación: siempre etiquetada como tal,
// con pie de foto y descarga que incluye la marca «Generada con IA» en la propia imagen.
import { useEffect, useState } from "react";
import { useApp } from "../lib/app";
import { getImage } from "../lib/imagestore";
import type { Lang, Message } from "../lib/types";
import { Spinner } from "./Controls";

const TXT: Record<Lang, { label: string; note: string; download: string; lost: string; again: string; generating: string; blocked: string; styles: Record<string, string> }> = {
  es: {
    label: "Generada con IA", note: "Ilustración, no es una fotografía real. Si la publicas, indícalo en el pie: «Imagen generada con IA».",
    download: "Descargar con marca", lost: "La imagen ya no está en este navegador.", again: "Generar de nuevo", generating: "Creando la imagen… (10–30 s)",
    blocked: "Petición no adecuada para una imagen periodística", styles: { foto: "Foto realista", ilustracion: "Ilustración", infografia: "Infografía" },
  },
  pt: {
    label: "Gerada com IA", note: "Ilustração, não é uma fotografia real. Se publicar, indique na legenda: «Imagem gerada com IA».",
    download: "Baixar com marca", lost: "A imagem não está mais neste navegador.", again: "Gerar novamente", generating: "Criando a imagem… (10–30 s)",
    blocked: "Pedido inadequado para uma imagem jornalística", styles: { foto: "Foto realista", ilustracion: "Ilustração", infografia: "Infográfico" },
  },
  en: {
    label: "AI-generated", note: "Illustration, not a real photograph. If you publish it, say so in the caption: “AI-generated image”.",
    download: "Download with label", lost: "The image is no longer in this browser.", again: "Generate again", generating: "Creating the image… (10–30 s)",
    blocked: "Request not suitable for a journalistic image", styles: { foto: "Realistic photo", ilustracion: "Illustration", infografia: "Infographic" },
  },
};

export const IMAGE_STYLES = ["foto", "ilustracion", "infografia"] as const;
export const imageStyleLabel = (lang: Lang, s: string) => TXT[lang].styles[s] || s;

export function GeneratedImage({ m, onRegenerate }: { m: Message; onRegenerate?: (prompt: string, style: string) => void }) {
  const { lang } = useApp();
  const T = TXT[lang];
  const img = m.image!;
  const [src, setSrc] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (img.id && !img.blocked && !m.pending) getImage(img.id).then(setSrc);
  }, [img.id, img.blocked, m.pending]);

  if (img.blocked)
    return (
      <div className="gen-blocked">
        <b>{T.blocked}</b>
        <p>{m.content}</p>
      </div>
    );
  if (m.pending)
    return (
      <div className="gen-skeleton">
        <Spinner /> {T.generating}
      </div>
    );

  const download = () => {
    if (!src) return;
    const i = new Image();
    i.onload = () => {
      const c = document.createElement("canvas");
      c.width = i.naturalWidth;
      c.height = i.naturalHeight;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(i, 0, 0);
      const h = Math.max(28, Math.round(c.height * 0.045));
      ctx.fillStyle = "rgba(0,0,0,0.62)";
      ctx.fillRect(0, c.height - h, c.width, h);
      ctx.fillStyle = "#fff";
      ctx.font = `600 ${Math.round(h * 0.5)}px Inter, Arial, sans-serif`;
      ctx.textBaseline = "middle";
      ctx.fillText(`${T.label} · ARIA · ${img.provider}`, Math.round(h * 0.4), c.height - h / 2);
      c.toBlob((b) => {
        if (!b) return;
        const a = document.createElement("a");
        a.href = URL.createObjectURL(b);
        a.download = `aria_ia_${img.id.slice(0, 6)}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }, "image/png");
    };
    i.src = src;
  };

  return (
    <figure className="gen-figure dissolve">
      {src ? (
        <div className="gen-frame">
          <img src={src} alt={img.caption} />
          <span className="gen-label">{T.label}</span>
        </div>
      ) : src === null ? (
        <div className="gen-skeleton">{T.lost}</div>
      ) : (
        <div className="gen-skeleton">
          <Spinner />
        </div>
      )}
      <figcaption>
        <span>{img.caption}</span>
        <small className="muted">
          {T.styles[img.style] || img.style} · {img.provider}
        </small>
        <small className="gen-note">{T.note}</small>
      </figcaption>
      <div className="gen-actions">
        {src && (
          <button type="button" className="chip-btn" onClick={download}>
            ⬇ {T.download}
          </button>
        )}
        {onRegenerate && (
          <button type="button" className="chip-btn" onClick={() => onRegenerate(img.prompt, img.style)}>
            ↻ {T.again}
          </button>
        )}
      </div>
    </figure>
  );
}
