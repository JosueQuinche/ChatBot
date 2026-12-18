// Encuesta de satisfacción (SUS · System Usability Scale): 10 afirmaciones de 1 a 5.
// La responden las personas que prueban ARIA; el equipo ve la media sin datos personales.
import { useEffect, useState } from "react";
import { useApp } from "../lib/app";
import { getSus, sendSus, type SusSummary } from "../lib/api";
import { Topbar } from "../components/Topbar";
import { Spinner } from "../components/Controls";

const TX = {
  es: {
    title: "Encuesta de satisfacción",
    intro: "Usaste ARIA: cuéntanos qué tal. Son 10 afirmaciones rápidas (1 minuto). Marca de 1 (totalmente en desacuerdo) a 5 (totalmente de acuerdo). Es anónima para el resto del equipo.",
    items: [
      "Creo que me gustaría usar ARIA con frecuencia.",
      "ARIA me pareció innecesariamente compleja.",
      "ARIA me pareció fácil de usar.",
      "Creo que necesitaría ayuda de una persona con conocimientos técnicos para usar ARIA.",
      "Las funciones de ARIA están bien integradas.",
      "ARIA me pareció demasiado inconsistente.",
      "Imagino que la mayoría de las personas aprendería a usar ARIA muy rápido.",
      "ARIA me pareció muy difícil de usar.",
      "Me sentí muy seguro/a usando ARIA.",
      "Necesité aprender muchas cosas antes de poder usar ARIA.",
    ],
    low: "Totalmente en desacuerdo",
    high: "Totalmente de acuerdo",
    role: "Soy",
    roles: { estudiante: "Estudiante de comunicación", periodista: "Periodista", docente: "Docente", otro: "Otro" },
    comment: "¿Algo que mejorarías? (opcional)",
    send: "Enviar respuestas",
    missing: "Faltan {n} afirmaciones por responder.",
    thanks: "¡Gracias! Tu puntuación SUS es {s} de 100 ({g}).",
    again: "Responder de nuevo",
    results: "Resultados del equipo",
    responses: "respuestas",
    mean: "media",
    range: "rango",
    goal: "Meta de la rúbrica: 80 o más.",
    none: "Todavía no hay respuestas.",
    grades: { excelente: "excelente", bueno: "bueno", aceptable: "aceptable", deficiente: "deficiente" },
  },
  pt: {
    title: "Pesquisa de satisfação",
    intro: "Você usou a ARIA: conte como foi. São 10 afirmações rápidas (1 minuto). Marque de 1 (discordo totalmente) a 5 (concordo totalmente). É anônima para o resto da equipe.",
    items: [
      "Acho que gostaria de usar a ARIA com frequência.",
      "Achei a ARIA desnecessariamente complexa.",
      "Achei a ARIA fácil de usar.",
      "Acho que precisaria da ajuda de uma pessoa com conhecimentos técnicos para usar a ARIA.",
      "As funções da ARIA estão bem integradas.",
      "Achei a ARIA inconsistente demais.",
      "Imagino que a maioria das pessoas aprenderia a usar a ARIA muito rápido.",
      "Achei a ARIA muito difícil de usar.",
      "Senti-me muito seguro/a usando a ARIA.",
      "Precisei aprender muitas coisas antes de conseguir usar a ARIA.",
    ],
    low: "Discordo totalmente",
    high: "Concordo totalmente",
    role: "Sou",
    roles: { estudiante: "Estudante de comunicação", periodista: "Jornalista", docente: "Docente", otro: "Outro" },
    comment: "Algo que você melhoraria? (opcional)",
    send: "Enviar respostas",
    missing: "Faltam {n} afirmações para responder.",
    thanks: "Obrigado! Sua pontuação SUS é {s} de 100 ({g}).",
    again: "Responder de novo",
    results: "Resultados da equipe",
    responses: "respostas",
    mean: "média",
    range: "intervalo",
    goal: "Meta da rubrica: 80 ou mais.",
    none: "Ainda não há respostas.",
    grades: { excelente: "excelente", bueno: "bom", aceptable: "aceitável", deficiente: "deficiente" },
  },
  en: {
    title: "Satisfaction survey",
    intro: "You used ARIA: tell us how it went. 10 quick statements (1 minute). Rate from 1 (strongly disagree) to 5 (strongly agree). It is anonymous to the rest of the team.",
    items: [
      "I think that I would like to use ARIA frequently.",
      "I found ARIA unnecessarily complex.",
      "I thought ARIA was easy to use.",
      "I think that I would need the support of a technical person to be able to use ARIA.",
      "I found the various functions in ARIA were well integrated.",
      "I thought there was too much inconsistency in ARIA.",
      "I would imagine that most people would learn to use ARIA very quickly.",
      "I found ARIA very cumbersome to use.",
      "I felt very confident using ARIA.",
      "I needed to learn a lot of things before I could get going with ARIA.",
    ],
    low: "Strongly disagree",
    high: "Strongly agree",
    role: "I am a",
    roles: { estudiante: "Communication student", periodista: "Journalist", docente: "Lecturer", otro: "Other" },
    comment: "Anything you would improve? (optional)",
    send: "Send answers",
    missing: "{n} statements are still unanswered.",
    thanks: "Thank you! Your SUS score is {s} out of 100 ({g}).",
    again: "Answer again",
    results: "Team results",
    responses: "responses",
    mean: "mean",
    range: "range",
    goal: "Rubric target: 80 or more.",
    none: "No responses yet.",
    grades: { excelente: "excellent", bueno: "good", aceptable: "acceptable", deficiente: "poor" },
  },
} as const;

type Role = "estudiante" | "periodista" | "docente" | "otro";

export function SusPage() {
  const { lang } = useApp();
  const T = TX[lang];
  const [answers, setAnswers] = useState<(number | null)[]>(Array(10).fill(null));
  const [role, setRole] = useState<Role>("estudiante");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ score: number; grade: string } | null>(null);
  const [summary, setSummary] = useState<SusSummary | null>(null);

  const load = () => getSus().then(setSummary).catch(() => setSummary(null));
  useEffect(() => {
    load();
  }, []);

  const missing = answers.filter((a) => a === null).length;
  const grade = (g: string | null) => (g ? (T.grades as Record<string, string>)[g] || g : "");

  async function submit() {
    if (missing) return setError(T.missing.replace("{n}", String(missing)));
    setBusy(true);
    setError(null);
    try {
      const r = await sendSus(answers as number[], role, comment);
      setResult(r);
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Topbar>
        <h1 className="page-title">{T.title}</h1>
      </Topbar>
      <div className="page sus-page">
        {result ? (
          <div className="sus-thanks dissolve">
            <strong>{T.thanks.replace("{s}", String(result.score)).replace("{g}", grade(result.grade))}</strong>
            <button
              type="button"
              className="g-btn ghost"
              onClick={() => {
                setResult(null);
                setAnswers(Array(10).fill(null));
              }}
            >
              {T.again}
            </button>
          </div>
        ) : (
          <section className="sus-form">
            <p className="muted">{T.intro}</p>
            <label className="field sus-role">
              <span>{T.role}</span>
              <select className="select" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                {(Object.keys(T.roles) as Role[]).map((r) => (
                  <option key={r} value={r}>
                    {T.roles[r]}
                  </option>
                ))}
              </select>
            </label>
            <p className="sus-legend">
              <span>1 = {T.low}</span>
              <span>5 = {T.high}</span>
            </p>
            <ol className="sus-items">
              {T.items.map((item, i) => (
                <li key={i} className="sus-item">
                  <p id={`sus-q${i}`}>{item}</p>
                  <div className="sus-scale" role="radiogroup" aria-labelledby={`sus-q${i}`}>
                    {[1, 2, 3, 4, 5].map((v) => (
                      <label key={v} className={`sus-opt ${answers[i] === v ? "on" : ""}`}>
                        <input
                          type="radio"
                          name={`sus-${i}`}
                          value={v}
                          checked={answers[i] === v}
                          onChange={() => {
                            setAnswers((a) => a.map((x, j) => (j === i ? v : x)));
                            setError(null);
                          }}
                        />
                        <span>{v}</span>
                      </label>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
            <label className="field">
              <span>{T.comment}</span>
              <textarea className="input" rows={2} maxLength={600} value={comment} onChange={(e) => setComment(e.target.value)} />
            </label>
            <div className="tool-actions">
              <button type="button" className="g-btn" disabled={busy} onClick={submit}>
                {busy && <Spinner />} {T.send}
              </button>
              {error && <span className="tool-hint">{error}</span>}
            </div>
          </section>
        )}

        <section className="sus-results">
          <h2>{T.results}</h2>
          {summary && summary.n > 0 ? (
            <>
              <div className="tiles">
                <div className="tile">
                  <span>{T.responses}</span>
                  <strong>{summary.n}</strong>
                </div>
                <div className="tile">
                  <span>{T.mean}</span>
                  <strong>
                    {summary.mean} <small className="muted">({grade(summary.grade)})</small>
                  </strong>
                </div>
                <div className="tile">
                  <span>{T.range}</span>
                  <strong>
                    {summary.min}–{summary.max}
                  </strong>
                </div>
              </div>
              <p className="small muted">
                {Object.entries(summary.by_role)
                  .map(([r, v]) => `${(T.roles as Record<string, string>)[r] || r}: ${v.mean} (${v.n})`)
                  .join(" · ")}
                {" · "}
                {T.goal}
              </p>
            </>
          ) : (
            <p className="small muted">{T.none}</p>
          )}
        </section>
      </div>
    </>
  );
}
