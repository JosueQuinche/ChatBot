// Acerca de ARIA: qué es, cómo funciona, sus límites, qué datos guarda y la fecha de
// actualización de la biblioteca. Transparencia para el periodista (sin datos técnicos).
import { useEffect, useState } from "react";
import { useApp } from "../lib/app";
import { listDocuments } from "../lib/api";
import type { CorpusDocument, Lang } from "../lib/types";
import { Topbar } from "../components/Topbar";

const TXT = {
  es: {
    title: "Acerca de ARIA y privacidad",
    whatH: "¿Qué es ARIA?",
    what: "ARIA (Asistente de Respuesta Inteligente Argumentada) es un sistema automatizado de inteligencia artificial que ayuda a periodistas y estudiantes de comunicación a analizar dilemas éticos. No es una persona ni un abogado: orienta con documentos verificables y la decisión editorial es siempre tuya.",
    howH: "Cómo responde",
    how: [
      "Busca en la Biblioteca los fragmentos de leyes, códigos y guías más relacionados con tu pregunta.",
      "@@ACAD@@",
      "Redacta un análisis en 4 partes usando solo esos fragmentos y cita cada afirmación con su documento y página [1].",
      "Indica cuánto respaldo documental tiene la respuesta. Si no encuentra respaldo, lo dice.",
    ],
    limitsH: "Límites que debes conocer",
    limits: [
      "Puede equivocarse: verifica siempre la cita en el documento original (pulsa [1]).",
      "No sustituye la asesoría jurídica ni el criterio de tu editor.",
      "Solo conoce los documentos de su Biblioteca; fuera de ellos razona desde principios generales y lo avisa.",
      "Solo responde sobre periodismo, comunicación y ética de la información.",
      "Las imágenes que genera son ilustraciones con IA, no fotografías reales: deben publicarse marcadas como tales.",
    ],
    corpusH: "Biblioteca",
    corpus: (n: number, c: number, d: string) => `${n} ${n === 1 ? "documento" : "documentos"} de ${c} ${c === 1 ? "país" : "países"}. Última actualización: ${d}.`,
    privacyH: "Qué datos se guardan",
    privacy: [
      "Tu nombre y correo, para identificar tu cuenta. La contraseña se guarda cifrada (nunca en texto plano).",
      "Tus consultas y las respuestas, para trazabilidad y para mejorar ARIA. Antes de guardarlas se ocultan correos, teléfonos, documentos de identidad y tarjetas.",
      "Un registro de accesos (fecha, acción y dirección IP) para proteger el servicio contra abusos.",
      "Los análisis que compartes con tu editor y las decisiones que registras.",
      "Tu historial de chats y las imágenes generadas se guardan en tu propio navegador.",
      "Las claves de los servicios de IA están solo en el servidor; nunca llegan a tu navegador.",
      "No vendemos ni compartimos tus datos. Los textos se procesan con servicios de IA externos (Google Gemini, Groq, Jina, OpenAlex) solo para generar la respuesta.",
    ],
    tipH: "Buenas prácticas",
    tip: "No escribas datos personales de terceros si no son necesarios para el análisis. Si los escribes, ARIA los oculta antes de enviarlos al modelo.",
    credits: "Proyecto académico · UTPL · Introducción a la Inteligencia Artificial · Josue Quinche y Jean Iñiguez · Docente: Luis Rodrigo Barba Guamán",
  },
  pt: {
    title: "Sobre a ARIA e privacidade",
    whatH: "O que é a ARIA?",
    what: "A ARIA (Assistente de Resposta Inteligente Argumentada) é um sistema automatizado de inteligência artificial que ajuda jornalistas e estudantes de comunicação a analisar dilemas éticos. Não é uma pessoa nem um advogado: orienta com documentos verificáveis, e a decisão editorial é sempre sua.",
    howH: "Como responde",
    how: [
      "Busca na Biblioteca os trechos de leis, códigos e guias mais relacionados à sua pergunta.",
      "@@ACAD@@",
      "Redige uma análise em 4 partes usando apenas esses trechos e cita cada afirmação com seu documento e página [1].",
      "Indica quanto respaldo documental a resposta tem. Se não encontrar respaldo, avisa.",
    ],
    limitsH: "Limites que você deve conhecer",
    limits: [
      "Pode errar: verifique sempre a citação no documento original (clique em [1]).",
      "Não substitui a assessoria jurídica nem o critério do seu editor.",
      "Só conhece os documentos da Biblioteca; fora deles raciocina a partir de princípios gerais e avisa.",
      "Só responde sobre jornalismo, comunicação e ética da informação.",
      "As imagens que gera são ilustrações com IA, não fotografias reais: devem ser publicadas identificadas como tal.",
    ],
    corpusH: "Biblioteca",
    corpus: (n: number, c: number, d: string) => `${n} ${n === 1 ? "documento" : "documentos"} de ${c} ${c === 1 ? "país" : "países"}. Última atualização: ${d}.`,
    privacyH: "Que dados são guardados",
    privacy: [
      "Seu nome e e-mail, para identificar sua conta. A senha é guardada cifrada (nunca em texto puro).",
      "Suas consultas e as respostas, para rastreabilidade e para melhorar a ARIA. Antes de guardá-las, e-mails, telefones, documentos de identidade e cartões são ocultados.",
      "Um registro de acessos (data, ação e endereço IP) para proteger o serviço contra abusos.",
      "As análises que você compartilha com o editor e as decisões que registra.",
      "Seu histórico de chats e as imagens geradas ficam no seu próprio navegador.",
      "As chaves dos serviços de IA ficam só no servidor; nunca chegam ao seu navegador.",
      "Não vendemos nem compartilhamos seus dados. Os textos são processados por serviços de IA externos (Google Gemini, Groq, Jina, OpenAlex) apenas para gerar a resposta.",
    ],
    tipH: "Boas práticas",
    tip: "Não escreva dados pessoais de terceiros se não forem necessários para a análise. Se escrever, a ARIA os oculta antes de enviá-los ao modelo.",
    credits: "Projeto acadêmico · UTPL · Introdução à Inteligência Artificial · Josue Quinche e Jean Iñiguez · Docente: Luis Rodrigo Barba Guamán",
  },
  en: {
    title: "About ARIA and privacy",
    whatH: "What is ARIA?",
    what: "ARIA (Argued Intelligent Response Assistant) is an automated artificial-intelligence system that helps journalists and communication students analyse ethical dilemmas. It is not a person or a lawyer: it guides you with verifiable documents, and the editorial decision is always yours.",
    howH: "How it answers",
    how: [
      "It searches the Library for the excerpts of laws, codes and guidelines most related to your question.",
      "@@ACAD@@",
      "It writes a 4-part analysis using only those excerpts and cites every claim with its document and page [1].",
      "It shows how much documentary support the answer has. If it finds none, it says so.",
    ],
    limitsH: "Limits you should know",
    limits: [
      "It can be wrong: always check the citation in the original document (click [1]).",
      "It does not replace legal advice or your editor's judgement.",
      "It only knows the documents in its Library; beyond them it reasons from general principles and says so.",
      "It only answers about journalism, communication and information ethics.",
      "The images it generates are AI illustrations, not real photographs: publish them labelled as such.",
    ],
    corpusH: "Library",
    corpus: (n: number, c: number, d: string) => `${n} ${n === 1 ? "document" : "documents"} from ${c} ${c === 1 ? "country" : "countries"}. Last updated: ${d}.`,
    privacyH: "What data is stored",
    privacy: [
      "Your name and email, to identify your account. Your password is stored hashed (never in plain text).",
      "Your questions and the answers, for traceability and to improve ARIA. Emails, phone numbers, ID numbers and cards are hidden before saving.",
      "An access log (date, action and IP address) to protect the service from abuse.",
      "The analyses you share with your editor and the decisions you log.",
      "Your chat history and generated images are kept in your own browser.",
      "The AI service keys live only on the server; they never reach your browser.",
      "We do not sell or share your data. Texts are processed by external AI services (Google Gemini, Groq, Jina, OpenAlex) only to produce the answer.",
    ],
    tipH: "Good practice",
    tip: "Don't type third parties' personal data unless the analysis needs it. If you do, ARIA hides it before sending it to the model.",
    credits: "Academic project · UTPL · Introduction to Artificial Intelligence · Josue Quinche and Jean Iñiguez · Lecturer: Luis Rodrigo Barba Guamán",
  },
} as const;

export function AboutPage() {
  const { lang, health } = useApp();
  const T = TXT[lang as Lang];
  // Con la Biblioteca cerrada no se buscan artículos científicos: se explica qué consulta ARIA
  const closed = health?.library?.closed !== false;
  const ACAD = {
    es: closed ? "Solo consulta los documentos verificados de su Biblioteca: no busca en internet ni en otras fuentes." : "Busca artículos científicos en el idioma de tu pregunta y los cita como [A1].",
    pt: closed ? "Consulta apenas os documentos verificados da sua Biblioteca: não busca na internet nem em outras fontes." : "Busca artigos científicos no idioma da sua pergunta e os cita como [A1].",
    en: closed ? "It only consults the verified documents in its Library: it does not search the internet or other sources." : "It searches scientific articles in the language of your question and cites them as [A1].",
  }[lang as Lang];
  const [docs, setDocs] = useState<CorpusDocument[] | null>(null);
  useEffect(() => {
    listDocuments().then(setDocs).catch(() => setDocs([]));
  }, []);
  const ready = (docs || []).filter((d) => d.status === "ready");
  const last = ready.reduce((m, d) => (d.created_at > m ? d.created_at : m), "");
  const countries = new Set(ready.map((d) => d.country).filter(Boolean)).size;
  const locale = lang === "pt" ? "pt-BR" : lang === "en" ? "en-GB" : "es-EC";

  return (
    <>
      <Topbar>
        <h1 className="page-title">{T.title}</h1>
      </Topbar>
      <div className="page about" tabIndex={0} aria-label={T.title}>
        <article className="about-doc">
          <section>
            <h2>{T.whatH}</h2>
            <p>{T.what}</p>
          </section>
          <section>
            <h2>{T.howH}</h2>
            <ol>
              {T.how.map((x) => (x === "@@ACAD@@" ? ACAD : x)).map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ol>
          </section>
          <section className="about-limits">
            <h2>{T.limitsH}</h2>
            <ul>
              {T.limits.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </section>
          <section>
            <h2>{T.corpusH}</h2>
            <p>{docs ? T.corpus(ready.length, countries, last ? new Date(last).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" }) : "—") : "…"}</p>
          </section>
          <section>
            <h2>{T.privacyH}</h2>
            <ul>
              {T.privacy.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </section>
          <section>
            <h2>{T.tipH}</h2>
            <p>{T.tip}</p>
          </section>
          <p className="small muted">{T.credits}</p>
        </article>
      </div>
    </>
  );
}
