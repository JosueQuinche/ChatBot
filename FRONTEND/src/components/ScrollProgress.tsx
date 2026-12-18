// Barra de desplazamiento fina con estilo de barra de progreso.
// Sustituye a la barra nativa (oculta por CSS) en el historial y en el chat:
// la parte coloreada crece de arriba abajo según lo que se ha recorrido.
// Se puede arrastrar o pulsar sobre ella para saltar a otra parte.
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

interface Props {
  target: RefObject<HTMLElement | null>;
  /** etiqueta accesible, p. ej. «Historial» */
  label?: string;
}

export function ScrollProgress({ target, label }: Props) {
  const [state, setState] = useState({ progress: 0, visible: false, thumb: 1 });
  const [active, setActive] = useState(false);
  const idle = useRef<number | null>(null);
  const track = useRef<HTMLDivElement>(null);

  const measure = useCallback(() => {
    const el = target.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    setState({
      progress: max > 0 ? Math.min(1, Math.max(0, el.scrollTop / max)) : 0,
      visible: max > 4,
      thumb: el.scrollHeight > 0 ? el.clientHeight / el.scrollHeight : 1,
    });
  }, [target]);

  useEffect(() => {
    const el = target.current;
    if (!el) return;
    const onScroll = () => {
      measure();
      setActive(true);
      if (idle.current) window.clearTimeout(idle.current);
      idle.current = window.setTimeout(() => setActive(false), 900);
    };
    measure();
    el.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // el contenido cambia (mensajes en streaming, chats nuevos): se vuelve a medir
    const mo = new MutationObserver(measure);
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      ro.disconnect();
      mo.disconnect();
      if (idle.current) window.clearTimeout(idle.current);
    };
  }, [target, measure]);

  const jump = (clientY: number) => {
    const el = target.current;
    const bar = track.current;
    if (!el || !bar) return;
    const r = bar.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientY - r.top) / r.height));
    el.scrollTop = ratio * (el.scrollHeight - el.clientHeight);
  };

  if (!state.visible) return null;
  const pct = Math.round(state.progress * 100);
  return (
    <div
      ref={track}
      className={`scroll-progress ${active ? "active" : ""}`}
      role="scrollbar"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      onPointerDown={(e) => {
        e.preventDefault();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        setActive(true);
        jump(e.clientY);
      }}
      onPointerMove={(e) => {
        if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) jump(e.clientY);
      }}
      onPointerUp={() => setActive(false)}
    >
      <span className="sp-track">
        <span
          className="sp-fill"
          // arriba del todo ya se ve la porción visible; al final llega al 100 %
          style={{ height: `${(state.thumb + state.progress * (1 - state.thumb)) * 100}%` }}
        />
      </span>
    </div>
  );
}
