import { useApp, type Theme } from "../lib/app";
import type { Evidence, Lang } from "../lib/types";
import { IconMonitor, IconMoon, IconSun } from "./Icons";

export function ThemeSwitch() {
  const { theme, setTheme, t } = useApp();
  const opts: { v: Theme; icon: JSX.Element; label: string }[] = [
    { v: "light", icon: <IconSun />, label: t("theme.light") },
    { v: "system", icon: <IconMonitor />, label: t("theme.system") },
    { v: "dark", icon: <IconMoon />, label: t("theme.dark") },
  ];
  return (
    <div className="segmented" role="group" aria-label={t("menu.theme")}>
      {opts.map((o) => (
        <button key={o.v} type="button" aria-pressed={theme === o.v} title={o.label} aria-label={o.label} onClick={() => setTheme(o.v)}>
          {o.icon}
        </button>
      ))}
    </div>
  );
}

export function LangSelect() {
  const { lang, setLang, t } = useApp();
  return (
    <select className="select" value={lang} aria-label={t("menu.language")} onChange={(e) => setLang(e.target.value as Lang)}>
      <option value="es">ES</option>
      <option value="pt">PT</option>
      <option value="en">EN</option>
    </select>
  );
}

export function EvidenceBadge({ level }: { level: Evidence }) {
  const { t } = useApp();
  if (!level) return null;
  return (
    <span className={`badge ev-${level}`}>
      {t(`ev.${level}` as const)}
    </span>
  );
}

export function ScoreBar({ value }: { value: number | null | undefined }) {
  if (value == null) return null;
  const v = Math.max(0, Math.min(1, value));
  return (
    <span className="scorebar" title={v.toFixed(3)}>
      <span style={{ width: `${v * 100}%` }} />
    </span>
  );
}

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}
