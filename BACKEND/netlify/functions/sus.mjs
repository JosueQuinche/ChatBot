// /api/sus — cuestionario SUS (System Usability Scale) dentro de ARIA (criterio 4.4 de la rúbrica).
//   POST { answers: [10 valores 1-5], role, comment } → guarda la respuesta y devuelve su puntuación
//   GET                                             → resumen anónimo: número de respuestas, media, mínimo y máximo
// Se guarda en la tabla de evaluaciones (eval_runs, label = "sus"); cada persona tiene una sola
// respuesta vigente: si vuelve a responder, se reemplaza la anterior.
import { requireUser } from "../../lib/auth.mjs";
import { handler, readJson, json, clampStr, HttpError } from "../../lib/http.mjs";
import { insert, select, remove, supabaseReady } from "../../lib/supabase.mjs";

const ROLES = ["estudiante", "periodista", "docente", "otro"];

/** Puntuación SUS (0-100): ítems impares aportan (x - 1); pares, (5 - x); la suma se multiplica por 2,5. */
export function susScore(answers) {
  if (!Array.isArray(answers) || answers.length !== 10 || !answers.every((x) => Number.isInteger(x) && x >= 1 && x <= 5)) return null;
  const sum = answers.reduce((acc, x, i) => acc + (i % 2 === 0 ? x - 1 : 5 - x), 0);
  return sum * 2.5;
}

/** Interpretación habitual (Bangor, Kortum y Miller, 2009). */
export function susGrade(score) {
  if (score >= 80.3) return "excelente";
  if (score >= 68) return "bueno";
  if (score >= 51) return "aceptable";
  return "deficiente";
}

export default handler(async (req) => {
  const s = requireUser(req);
  if (!supabaseReady()) throw new HttpError(500, "Falta configurar Supabase.");

  if (req.method === "POST") {
    const b = await readJson(req, 4_000);
    const answers = (Array.isArray(b.answers) ? b.answers : []).map(Number);
    const score = susScore(answers);
    if (score === null) throw new HttpError(400, "Responde las 10 afirmaciones con un valor de 1 a 5.");
    const role = ROLES.includes(b.role) ? b.role : "otro";
    await remove("eval_runs", `label=eq.sus&config->>user=eq.${encodeURIComponent(s.sub)}`).catch(() => {});
    await insert("eval_runs", [{ label: "sus", n_questions: 10, config: { user: s.sub, role, answers, score }, details: { comment: clampStr(b.comment, 600) || null } }], { returning: false });
    return json({ score, grade: susGrade(score) });
  }

  if (req.method === "GET") {
    const rows = await select("eval_runs", "select=config,created_at&label=eq.sus&order=created_at.desc&limit=500");
    const scores = rows.map((r) => Number(r.config?.score)).filter((x) => Number.isFinite(x));
    const byRole = {};
    for (const r of rows) {
      const k = ROLES.includes(r.config?.role) ? r.config.role : "otro";
      (byRole[k] ||= []).push(Number(r.config?.score));
    }
    const mean = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
    const mine = rows.find((r) => r.config?.user === s.sub);
    return json({
      n: scores.length,
      mean: mean === null ? null : Math.round(mean * 10) / 10,
      min: scores.length ? Math.min(...scores) : null,
      max: scores.length ? Math.max(...scores) : null,
      grade: mean === null ? null : susGrade(mean),
      by_role: Object.fromEntries(Object.entries(byRole).map(([k, v]) => [k, { n: v.length, mean: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 }])),
      mine: mine ? { score: mine.config.score, answers: mine.config.answers, role: mine.config.role } : null,
    });
  }

  throw new HttpError(405, "Método no permitido");
});

export const config = { path: "/api/sus" };
