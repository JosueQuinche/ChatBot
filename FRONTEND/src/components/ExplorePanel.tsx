// Explorar sin escribir: por principio ético, por país, por tipo de fuente, comparando
// países o practicando con un caso. Cada opción envía una pregunta preparada al chat.
import { useEffect, useState } from "react";
import { useApp } from "../lib/app";
import { listDocuments } from "../lib/api";
import type { Lang } from "../lib/types";

type Tab = "principios" | "paises" | "medios" | "fuentes" | "comparar" | "practicar";

const TXT = {
  es: {
    title: "Explorar", tabs: { principios: "Principios", paises: "Países", medios: "Tipos de medio", fuentes: "Fuentes", comparar: "Comparar países", practicar: "Practicar un caso" },
    principles: ["Veracidad y verificación", "Privacidad y datos personales", "Menores y víctimas", "Secreto profesional y fuentes", "Uso de inteligencia artificial", "Conflictos de interés", "Rectificación y réplica", "Propiedad intelectual", "Libertad de expresión", "Discriminación y discurso de odio"],
    qPrinciple: (p: string) => `¿Qué establecen los documentos sobre «${p}» en el ejercicio periodístico? Indica qué dice cada fuente, de qué país y tipo de documento es, y cita cada afirmación.`,
    qCountry: (c: string) => `¿Qué obligaciones y principios éticos establecen los documentos de ${c} para el trabajo periodístico? Organízalos por tema y cita cada uno.`,
    media: [
      ["Prensa escrita", "¿Qué dilemas éticos son propios de la prensa escrita y qué establecen los documentos para afrontarlos? Da ejemplos concretos y cita cada fuente."],
      ["Radio", "¿Qué dilemas éticos son propios de la radio y qué establecen los documentos para afrontarlos? Da ejemplos concretos y cita cada fuente."],
      ["Televisión", "¿Qué dilemas éticos son propios de la televisión y qué establecen los documentos para afrontarlos? Da ejemplos concretos y cita cada fuente."],
      ["Medios digitales", "¿Qué dilemas éticos son propios de los medios digitales y qué establecen los documentos para afrontarlos? Da ejemplos concretos y cita cada fuente."],
      ["Redes sociales", "¿Qué dilemas éticos son propios de las redes sociales y qué establecen los documentos para afrontarlos? Da ejemplos concretos y cita cada fuente."],
      ["Fotoperiodismo", "¿Qué dilemas éticos son propios de el fotoperiodismo y qué establecen los documentos para afrontarlos? Da ejemplos concretos y cita cada fuente."],
      ["Medios comunitarios", "¿Qué dilemas éticos son propios de los medios comunitarios y qué establecen los documentos para afrontarlos? Da ejemplos concretos y cita cada fuente."],
    ],
    types: [
      ["Leyes y constitución", "¿Qué aportan las leyes y la constitución del corpus al trabajo periodístico? Resume los derechos y límites más importantes, con citas."],
      ["Códigos deontológicos y normas profesionales", "¿Qué principios comparten los códigos deontológicos y normas profesionales del corpus? Cita cada uno."],
      ["Guías sobre IA en medios", "¿Qué recomiendan las guías del corpus sobre el uso de inteligencia artificial en los medios? Organízalo en buenas prácticas, con citas."],
      ["Artículos científicos guardados", "¿Qué dicen los artículos científicos de la biblioteca sobre ética periodística? Resume sus hallazgos principales con citas."],
    ],
    choose: "Elige 2 o 3 países y un tema", topic: "Tema", compare: "Comparar",
    qCompare: (cs: string[], t: string) => `Compara qué establecen los documentos de ${cs.join(", ")} sobre «${t}» para el trabajo periodístico.`,
    practiceText: "ARIA te plantea un caso realista basado en los documentos, con opciones. Tú decides y ARIA analiza tu decisión con las fuentes.",
    practiceLevels: [["Caso básico", "básico"], ["Caso intermedio", "intermedio"], ["Caso difícil", "difícil"]],
    qPractice: (lvl: string) => `Modo caso práctico (nivel ${lvl}): plantéame un caso realista de dilema ético periodístico basado en los documentos, con 3 opciones de acción (A, B, C). No me des la respuesta todavía: espera mi elección y después analízala citando las fuentes, señalando aciertos, riesgos y qué haría un editor responsable.`,
    noCountries: "La biblioteca aún no tiene países cargados.",
  },
  pt: {
    title: "Explorar", tabs: { principios: "Princípios", paises: "Países", medios: "Tipos de mídia", fuentes: "Fontes", comparar: "Comparar países", practicar: "Praticar um caso" },
    principles: ["Veracidade e checagem", "Privacidade e dados pessoais", "Crianças e vítimas", "Sigilo da fonte", "Uso de inteligência artificial", "Conflitos de interesse", "Correção e direito de resposta", "Propriedade intelectual", "Liberdade de expressão", "Discriminação e discurso de ódio"],
    qPrinciple: (p: string) => `O que estabelecem os documentos sobre «${p}» no exercício jornalístico? Indique o que diz cada fonte, de que país e tipo de documento é, e cite cada afirmação.`,
    qCountry: (c: string) => `Quais obrigações e princípios éticos os documentos de ${c} estabelecem para o trabalho jornalístico? Organize por tema e cite cada um.`,
    media: [
      ["Imprensa escrita", "Quais dilemas éticos são próprios da imprensa escrita e o que os documentos estabelecem para enfrentá-los? Dê exemplos concretos e cite cada fonte."],
      ["Rádio", "Quais dilemas éticos são próprios do rádio e o que os documentos estabelecem para enfrentá-los? Dê exemplos concretos e cite cada fonte."],
      ["Televisão", "Quais dilemas éticos são próprios da televisão e o que os documentos estabelecem para enfrentá-los? Dê exemplos concretos e cite cada fonte."],
      ["Mídia digital", "Quais dilemas éticos são próprios da mídia digital e o que os documentos estabelecem para enfrentá-los? Dê exemplos concretos e cite cada fonte."],
      ["Redes sociais", "Quais dilemas éticos são próprios das redes sociais e o que os documentos estabelecem para enfrentá-los? Dê exemplos concretos e cite cada fonte."],
      ["Fotojornalismo", "Quais dilemas éticos são próprios do fotojornalismo e o que os documentos estabelecem para enfrentá-los? Dê exemplos concretos e cite cada fonte."],
      ["Mídia comunitária", "Quais dilemas éticos são próprios da mídia comunitária e o que os documentos estabelecem para enfrentá-los? Dê exemplos concretos e cite cada fonte."],
    ],
    types: [
      ["Leis e constituição", "O que as leis e a constituição do acervo trazem para o trabalho jornalístico? Resuma os direitos e limites mais importantes, com citações."],
      ["Códigos deontológicos e normas profissionais", "Que princípios os códigos deontológicos e normas profissionais do acervo compartilham? Cite cada um."],
      ["Guias sobre IA na mídia", "O que os guias do acervo recomendam sobre o uso de inteligência artificial na mídia? Organize em boas práticas, com citações."],
      ["Artigos científicos salvos", "O que dizem os artigos científicos da biblioteca sobre ética jornalística? Resuma as principais conclusões com citações."],
    ],
    choose: "Escolha 2 ou 3 países e um tema", topic: "Tema", compare: "Comparar",
    qCompare: (cs: string[], t: string) => `Compare o que os documentos de ${cs.join(", ")} estabelecem sobre «${t}» para o trabalho jornalístico.`,
    practiceText: "A ARIA apresenta um caso realista baseado nos documentos, com opções. Você decide e a ARIA analisa sua decisão com as fontes.",
    practiceLevels: [["Caso básico", "básico"], ["Caso intermediário", "intermediário"], ["Caso difícil", "difícil"]],
    qPractice: (lvl: string) => `Modo caso prático (nível ${lvl}): apresente um caso realista de dilema ético jornalístico baseado nos documentos, com 3 opções de ação (A, B, C). Não dê a resposta ainda: espere minha escolha e depois analise-a citando as fontes, apontando acertos, riscos e o que faria um editor responsável.`,
    noCountries: "A biblioteca ainda não tem países carregados.",
  },
  en: {
    title: "Explore", tabs: { principios: "Principles", paises: "Countries", medios: "Outlet types", fuentes: "Sources", comparar: "Compare countries", practicar: "Practise a case" },
    principles: ["Truthfulness and verification", "Privacy and personal data", "Minors and victims", "Source confidentiality", "Use of artificial intelligence", "Conflicts of interest", "Corrections and right of reply", "Intellectual property", "Freedom of expression", "Discrimination and hate speech"],
    qPrinciple: (p: string) => `What do the documents establish about “${p}” in journalistic practice? Say what each source states, its country and document type, and cite every claim.`,
    qCountry: (c: string) => `What ethical obligations and principles do the documents from ${c} set for journalistic work? Organise them by topic and cite each one.`,
    media: [
      ["Print press", "Which ethical dilemmas are typical of print journalism and what do the documents establish to deal with them? Give concrete examples and cite each source."],
      ["Radio", "Which ethical dilemmas are typical of radio and what do the documents establish to deal with them? Give concrete examples and cite each source."],
      ["Television", "Which ethical dilemmas are typical of television and what do the documents establish to deal with them? Give concrete examples and cite each source."],
      ["Digital media", "Which ethical dilemmas are typical of digital media and what do the documents establish to deal with them? Give concrete examples and cite each source."],
      ["Social media", "Which ethical dilemmas are typical of social media and what do the documents establish to deal with them? Give concrete examples and cite each source."],
      ["Photojournalism", "Which ethical dilemmas are typical of photojournalism and what do the documents establish to deal with them? Give concrete examples and cite each source."],
      ["Community media", "Which ethical dilemmas are typical of community media and what do the documents establish to deal with them? Give concrete examples and cite each source."],
    ],
    types: [
      ["Laws and constitution", "What do the laws and constitution in the corpus contribute to journalistic work? Summarise the key rights and limits, with citations."],
      ["Codes of ethics and professional standards", "Which principles do the codes of ethics and professional standards in the corpus share? Cite each one."],
      ["Guidelines on AI in media", "What do the corpus guidelines recommend about using artificial intelligence in the media? Organise them as good practices, with citations."],
      ["Saved scientific articles", "What do the scientific articles in the library say about journalism ethics? Summarise their main findings with citations."],
    ],
    choose: "Choose 2 or 3 countries and a topic", topic: "Topic", compare: "Compare",
    qCompare: (cs: string[], t: string) => `Compare what the documents from ${cs.join(", ")} establish about “${t}” for journalistic work.`,
    practiceText: "ARIA sets you a realistic case based on the documents, with options. You decide and ARIA analyses your decision with the sources.",
    practiceLevels: [["Basic case", "basic"], ["Intermediate case", "intermediate"], ["Hard case", "hard"]],
    qPractice: (lvl: string) => `Practice case mode (${lvl} level): set me a realistic journalism-ethics dilemma based on the documents, with 3 courses of action (A, B, C). Don't give me the answer yet: wait for my choice and then analyse it citing the sources, pointing out strengths, risks and what a responsible editor would do.`,
    noCountries: "The library has no countries loaded yet.",
  },
} as const;

export function ExplorePanel({ onAsk }: { onAsk: (q: string, opts?: { compare?: string[] }) => void }) {
  const { lang, health } = useApp();
  const academicOn = health?.services.academic !== false;
  const T = TXT[lang as Lang];
  const [tab, setTab] = useState<Tab>("principios");
  const [countries, setCountries] = useState<string[]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [topic, setTopic] = useState<string>(T.principles[1]);

  useEffect(() => {
    listDocuments()
      .then((docs) => setCountries([...new Set(docs.filter((d) => d.status === "ready" && d.country).map((d) => d.country as string))].sort()))
      .catch(() => setCountries([]));
  }, []);
  useEffect(() => setTopic(T.principles[1]), [lang]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="explore" aria-label={T.title} data-tour="explore">
      <div className="explore-tabs" role="tablist">
        {(Object.keys(T.tabs) as Tab[]).filter((k) => k !== "comparar" || countries.length >= 2).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {T.tabs[k]}
          </button>
        ))}
      </div>
      <div className="explore-body dissolve" key={tab}>
        {tab === "principios" &&
          T.principles.map((p) => (
            <button key={p} type="button" className="explore-chip" onClick={() => onAsk(T.qPrinciple(p))}>
              {p}
            </button>
          ))}
        {tab === "paises" &&
          (countries.length ? (
            countries.map((c) => (
              <button key={c} type="button" className="explore-chip" onClick={() => onAsk(T.qCountry(c))}>
                {c}
              </button>
            ))
          ) : (
            <p className="small muted">{T.noCountries}</p>
          ))}
        {tab === "medios" &&
          T.media.map(([label, q]) => (
            <button key={label} type="button" className="explore-chip" onClick={() => onAsk(q)}>
              {label}
            </button>
          ))}
        {tab === "fuentes" &&
          T.types.filter((_, i) => academicOn || i < 3).map(([label, q]) => (
            <button key={label} type="button" className="explore-chip" onClick={() => onAsk(q)}>
              {label}
            </button>
          ))}
        {tab === "comparar" && (
          <div className="compare-box">
            <p className="small muted">{T.choose}</p>
            <div className="explore-row">
              {countries.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={sel.includes(c)}
                  className={`explore-chip ${sel.includes(c) ? "on" : ""}`}
                  onClick={() => setSel((x) => (x.includes(c) ? x.filter((y) => y !== c) : x.length < 3 ? [...x, c] : x))}
                >
                                    {c}
                </button>
              ))}
              {!countries.length && <p className="small muted">{T.noCountries}</p>}
            </div>
            <div className="explore-row">
              <label className="small">
                {T.topic}{" "}
                <select className="select" value={topic} onChange={(e) => setTopic(e.target.value)}>
                  {T.principles.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
              <button type="button" className="g-btn" disabled={sel.length < 2} onClick={() => onAsk(T.qCompare(sel, topic), { compare: sel })}>
                {T.compare}
              </button>
            </div>
          </div>
        )}
        {tab === "practicar" && (
          <div className="compare-box">
            <p className="small muted">{T.practiceText}</p>
            <div className="explore-row">
              {T.practiceLevels.map(([label, lvl]) => (
                <button key={lvl} type="button" className="explore-chip" onClick={() => onAsk(T.qPractice(lvl))}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
