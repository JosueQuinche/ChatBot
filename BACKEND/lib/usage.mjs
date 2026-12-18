// Uso diario de ARIA (indicador circular de la interfaz).
//  · Cada persona tiene un número de consultas por día (DAILY_LIMIT_CHAT, 30 por defecto)
//    que se reinicia a medianoche de USAGE_TZ (America/Guayaquil por defecto).
//  · Si los servicios gratuitos de IA (Groq y su respaldo Gemini) agotan su cuota diaria,
//    se registra en access_log («quota_out») con la hora en que vuelven, y todas las
//    personas ven el aviso con la fecha y la hora del reinicio.
// Los proveedores no informan cuánta cuota queda: el porcentaje sale de las consultas
// que cuenta el servidor frente al límite diario.
import { HttpError } from "./http.mjs";
import { select, supabaseReady } from "./supabase.mjs";

export const dailyLimit = () => Math.max(0, Number(process.env.DAILY_LIMIT_CHAT ?? 30) || 0);
export const usageZone = () => process.env.USAGE_TZ || "America/Guayaquil";

/** Inicio del día actual y próxima medianoche (instantes UTC) en la zona horaria dada. */
export function dayWindow(tz = usageZone(), now = new Date()) {
  let parts;
  try {
    parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
        .formatToParts(now)
        .map((p) => [p.type, p.value]),
    );
  } catch {
    return dayWindow("UTC", now);
  }
  const y = Number(parts.year), mo = Number(parts.month) - 1, d = Number(parts.day);
  const localAsUtc = Date.UTC(y, mo, d, Number(parts.hour) % 24, Number(parts.minute), Number(parts.second));
  const offset = Math.round((localAsUtc - Math.floor(now.getTime() / 1000) * 1000) / 60000) * 60000;
  return { start: new Date(Date.UTC(y, mo, d) - offset), reset: new Date(Date.UTC(y, mo, d + 1) - offset) };
}

let planCache = { at: 0, value: null };

/** Hora (ISO) en que vuelven los servicios gratuitos si hoy se agotaron; null si están disponibles. */
export async function planExhaustedUntil() {
  if (!supabaseReady()) return planCache.value && Date.parse(planCache.value) > Date.now() ? planCache.value : null;
  if (Date.now() - planCache.at < 30_000) return planCache.value && Date.parse(planCache.value) > Date.now() ? planCache.value : null;
  try {
    const rows = await select("access_log", "select=detail&action=eq.quota_out&order=created_at.desc&limit=1");
    const until = rows?.[0]?.detail;
    planCache = { at: Date.now(), value: until && Date.parse(until) > Date.now() ? until : null };
  } catch {
    planCache = { at: Date.now(), value: null };
  }
  return planCache.value;
}

/** Se llama cuando todos los modelos gratuitos respondieron «límite diario». */
export function rememberPlanExhausted(untilIso) {
  planCache = { at: Date.now(), value: untilIso };
}

/** Consultas de hoy de una persona. */
export async function usageFor(session) {
  const limit = dailyLimit();
  const { start, reset } = dayWindow();
  let used = 0;
  if (supabaseReady() && session?.sub) {
    try {
      const rows = await select(
        "access_log",
        `select=id&user_id=eq.${encodeURIComponent(session.sub)}&action=eq.chat&created_at=gte.${encodeURIComponent(start.toISOString())}&limit=${(limit || 1000) + 1}`,
      );
      used = rows.length;
    } catch {
      used = 0; // si la tabla aún no existe, no bloquea
    }
  }
  const plan = await planExhaustedUntil();
  const userOut = limit > 0 && used >= limit;
  return {
    used,
    limit,
    percent: plan ? 100 : limit ? Math.min(100, Math.round((used / limit) * 100)) : 0,
    reset_at: plan && (!userOut || Date.parse(plan) > reset.getTime()) ? plan : reset.toISOString(),
    day_reset_at: reset.toISOString(),
    time_zone: usageZone(),
    exhausted: plan ? "plan" : userOut ? "user" : null,
  };
}

/** Lanza 429 (con el detalle de uso) si la persona o los servicios gratuitos agotaron el día. */
export async function enforceDaily(session) {
  const usage = await usageFor(session);
  if (usage.exhausted) {
    const err = new HttpError(
      429,
      usage.exhausted === "plan"
        ? "Se agotaron por hoy los planes gratuitos de IA que usa ARIA."
        : `Usaste tus ${usage.limit} consultas de hoy.`,
    );
    err.extra = { usage };
    throw err;
  }
  return usage;
}
