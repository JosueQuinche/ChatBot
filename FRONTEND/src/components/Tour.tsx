// Recorrido guiado con foco: oscurece la pantalla, ilumina el campo real donde hay
// que hacer clic y muestra una nota con flecha que lo señala. Los pasos sin objetivo
// (o cuyo objetivo no está visible, p. ej. la barra lateral en el móvil) se muestran
// centrados o se omiten.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

export interface TourStep {
  target?: string;
  title: string;
  text: string;
  demo?: ReactNode;
  /** Si el objetivo no está visible, omitir el paso (en vez de mostrarlo centrado). */
  optional?: boolean;
  /** Texto corto sobre el campo iluminado, p. ej. «Haz clic aquí». */
  hint?: string;
}

export interface TourLabels {
  next: string;
  back: string;
  done: string;
  skip: string;
  of: string;
}

const visible = (el: Element | null): el is HTMLElement => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.right > 4 && r.left < window.innerWidth - 4 && r.bottom > 4 && r.top < window.innerHeight + 400;
};

export function Tour({ steps, labels, onClose }: { steps: TourStep[]; labels: TourLabels; onClose: () => void }) {
  // Pasos disponibles ahora mismo (los opcionales sin objetivo visible se omiten)
  const live = useMemo(() => steps.filter((s) => !s.optional || !s.target || visible(document.querySelector(s.target))), [steps]);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [tipSize, setTipSize] = useState({ w: 340, h: 200 });
  const step = live[Math.min(i, live.length - 1)];
  const last = i >= live.length - 1;

  const measure = useCallback(() => {
    const el = step?.target ? document.querySelector(step.target) : null;
    setRect(visible(el) ? el.getBoundingClientRect() : null);
    if (tip.current) setTipSize({ w: tip.current.offsetWidth, h: tip.current.offsetHeight });
  }, [step]);

  useLayoutEffect(() => {
    const el = step?.target ? document.querySelector(step.target) : null;
    if (visible(el)) el.scrollIntoView({ block: "nearest", inline: "nearest" });
    measure();
  }, [step, measure]);

  useEffect(() => {
    const id = window.setInterval(measure, 250); // sigue al campo si la página se mueve
    window.addEventListener("resize", measure);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setI((x) => Math.min(x + 1, live.length - 1));
      if (e.key === "ArrowLeft") setI((x) => Math.max(x - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [live.length, onClose]);

  if (!step) return null;

  // Posición de la nota respecto al campo iluminado
  const vw = window.innerWidth, vh = window.innerHeight, gap = 16, pad = 8;
  let style: React.CSSProperties = {};
  let arrow: React.CSSProperties | null = null;
  let side: "top" | "bottom" | "left" | "right" = "bottom";
  if (rect) {
    const hole = { x: rect.left - pad, y: rect.top - pad, w: rect.width + pad * 2, h: rect.height + pad * 2 };
    const spaceR = vw - (hole.x + hole.w), spaceB = vh - (hole.y + hole.h), spaceT = hole.y;
    if (hole.x + hole.w < vw * 0.4 && spaceR > tipSize.w + gap + 12) side = "right";
    else if (spaceB > tipSize.h + gap + 12) side = "bottom";
    else if (spaceT > tipSize.h + gap + 12) side = "top";
    else side = spaceB > spaceT ? "bottom" : "top";
    const clampX = (x: number) => Math.max(12, Math.min(vw - tipSize.w - 12, x));
    const clampY = (y: number) => Math.max(12, Math.min(vh - tipSize.h - 12, y));
    const cx = hole.x + hole.w / 2, cy = hole.y + hole.h / 2;
    if (side === "right") {
      const top = clampY(cy - tipSize.h / 2);
      style = { left: hole.x + hole.w + gap, top };
      arrow = { left: -7, top: Math.max(16, Math.min(tipSize.h - 16, cy - top)) - 7 };
    } else {
      const left = clampX(cx - tipSize.w / 2);
      style = side === "bottom" ? { left, top: hole.y + hole.h + gap } : { left, top: hole.y - gap - tipSize.h };
      arrow = { left: Math.max(16, Math.min(tipSize.w - 16, cx - left)) - 7, [side === "bottom" ? "top" : "bottom"]: -7 };
    }
  }

  return (
    <div className="tour-layer" role="dialog" aria-modal="true" aria-label={step.title}>
      {rect ? (
        <>
          <div
            key={`hole${rect ? "" : i}`}
            className="tour-hole"
            style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }}
          />
          {step.hint && (
            <span
              key={`h${i}`}
              className={`tour-hint ${rect.top < 44 ? "left" : ""}`}
              style={rect.top < 44 ? { left: rect.left - pad - 8, top: rect.top + rect.height / 2 } : { left: rect.left + rect.width / 2, top: rect.top - pad - 6 }}
            >
              {step.hint}
            </span>
          )}
        </>
      ) : (
        <div className="tour-dim" />
      )}
      <div key={i} ref={tip} className={`tour-tip ${rect ? `side-${side}` : "center"}`} style={rect ? style : undefined}>
        {rect && arrow && <span className="tour-arrow" style={arrow} />}
        <div className="tour-head">
          <span className="tour-count">
            {i + 1} {labels.of} {live.length}
          </span>
          <button type="button" className="g-skip" onClick={onClose}>
            {labels.skip}
          </button>
        </div>
        {step.demo}
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        <div className="g-foot">
          <div className="g-dots">
            {live.map((_, k) => (
              <button key={k} type="button" aria-label={`${k + 1}`} className={k === i ? "on" : ""} onClick={() => setI(k)} />
            ))}
          </div>
          <div className="g-actions">
            {i > 0 && (
              <button type="button" className="g-btn ghost" onClick={() => setI(i - 1)}>
                {labels.back}
              </button>
            )}
            <button type="button" className="g-btn" onClick={() => (last ? onClose() : setI(i + 1))}>
              {last ? labels.done : labels.next}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
