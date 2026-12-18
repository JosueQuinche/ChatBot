// Indicador circular del uso diario (junto al botón de enviar) y aviso cuando
// se agota: cuántas consultas quedan hoy y la fecha y hora exactas del reinicio.
import { useEffect, useRef, useState } from "react";
import { useApp } from "../lib/app";
import { getUsage } from "../lib/api";
import { formatReset, useUsage, type Usage } from "../lib/usage";

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

export function useDailyUsage() {
  return useUsage(getUsage);
}

export function UsageRing({ usage }: { usage: Usage | null }) {
  const { t, lang } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!usage || (!usage.limit && !usage.exhausted)) return null;
  const pct = Math.max(0, Math.min(100, usage.percent));
  const level = usage.exhausted || pct >= 90 ? "bad" : pct >= 70 ? "warn" : "ok";
  const r = 11;
  const c = 2 * Math.PI * r;
  const when = formatReset(usage.reset_at, lang);
  const label = `${t("usage.title")}: ${pct} %`;

  return (
    <div className="usage" ref={ref}>
      <button
        type="button"
        className={`usage-ring ${level}`}
        aria-label={label}
        title={label}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <svg viewBox="0 0 28 28" aria-hidden="true">
          <circle className="track" cx="14" cy="14" r={r} />
          <circle className="bar" cx="14" cy="14" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} />
        </svg>
        <span className={`usage-pct ${pct >= 100 ? "full" : ""}`}>{pct}</span>
      </button>
      {open && (
        <div className="usage-pop" role="dialog" aria-label={t("usage.title")}>
          <strong>{t("usage.title")}</strong>
          <div className="usage-bar" aria-hidden="true">
            <span className={level} style={{ width: `${pct}%` }} />
          </div>
          {usage.exhausted === "plan" ? (
            <p>{t("usage.planOut")}</p>
          ) : (
            <p>{fill(t("usage.of"), { used: Math.min(usage.used, usage.limit), limit: usage.limit, pct })}</p>
          )}
          <p className="muted">{fill(t("usage.reset"), { when })}</p>
          <p className="small muted">{t("usage.note")}</p>
        </div>
      )}
    </div>
  );
}

/** Aviso sobre el cuadro de escribir cuando ya no quedan consultas hoy. */
export function UsageNotice({ usage }: { usage: Usage | null }) {
  const { t, lang } = useApp();
  if (!usage?.exhausted) return null;
  const when = formatReset(usage.reset_at, lang);
  return (
    <div className="usage-out" role="alert">
      <strong>{usage.exhausted === "plan" ? t("usage.planOut") : fill(t("usage.userOut"), { limit: usage.limit })}</strong>
      <span>{fill(t("usage.wait"), { when })}</span>
    </div>
  );
}
