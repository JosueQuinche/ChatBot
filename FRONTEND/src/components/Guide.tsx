// Guía de uso: recorrido que señala cada campo real de la pantalla.
// Se abre sola la primera vez que el usuario entra y después desde el botón [?].
import { useEffect, useState } from "react";
import { useApp } from "../lib/app";
import { useAuth } from "../lib/auth";
import { local } from "../lib/storage";
import type { Lang } from "../lib/types";
import { Tour, type TourLabels, type TourStep } from "./Tour";

type Key = "welcome" | "image" | "lang" | "tools" | "newsroom" | "actions" | "write" | "attach" | "examples" | "read" | "academic" | "report" | "new" | "library" | "account" | "help";

const TXT: Record<Lang, { labels: TourLabels; help: string; click: string; steps: Record<Key, [string, string]> }> = {
  es: {
    labels: { next: "Siguiente", back: "Atrás", done: "¡Empezar!", skip: "Saltar guía", of: "de" },
    help: "Guía de uso",
    click: "Aquí",
    steps: {
      welcome: ["Bienvenido a ARIA", "Tu asistente para decidir con ética en la redacción. Te muestro en 30 segundos dónde está cada cosa."],
      lang: ["Elige tu idioma", "Español, portugués o inglés: al cambiarlo aquí, cambia toda la aplicación al instante, guía incluida."],
      write: ["Escribe aquí tu caso", "Cuéntalo como se lo contarías a tu editor: qué pasó, qué quieres publicar y qué te preocupa. Puedes escribir en español, portugués o inglés: ARIA responde en el idioma en que escribas."],
      image: ["Crea imágenes para tu nota", "Con el botón de imagen pides una foto realista, una ilustración o una infografía. ARIA revisa que sea ética (sin personas reales ni montajes de hechos) y la marca como «Generada con IA». También puedes escribir «genera una imagen de…»."],
      attach: ["Adjunta una foto o un PDF", "Con el clip subes una imagen, una captura o un documento. Con las fotos, ARIA revisa los riesgos éticos, lee los metadatos (GPS, edición, IA) y te deja difuminar rostros."],
      examples: ["¿Sin ideas? Prueba un ejemplo", "Pulsa cualquiera de estas tarjetas para ver cómo responde ARIA."],
      read: ["Cómo leer la respuesta", "Llega en 4 partes: situación, principios, perspectivas y preguntas para decidir. Pulsa [1] para ver el fragmento exacto de la ley o el código y [A1] para ver el artículo científico."],
      academic: ["Artículos científicos", "Con este botón activo, ARIA busca investigación académica en el idioma de tu pregunta y la cita con formato APA."],
      report: ["Informe en PDF", "Cuando ARIA responda, arriba a la derecha aparecerá el botón «Informe» para descargar el análisis completo en PDF, con todas sus fuentes."],
      new: ["Nuevo análisis", "Empieza un caso nuevo cuando quieras. Tus análisis quedan en el historial."],
      tools: ["Herramientas", "Checklist antes de publicar (revisa tu borrador), verificador de afirmaciones y redactor de rectificaciones."],
      newsroom: ["Sala de redacción", "Comparte análisis con tu editor para que los apruebe y consulta el registro de decisiones del medio."],
      actions: ["Acciones del análisis", "Junto a «Informe» aparecerá «Acciones»: desde ahí compartes el análisis con tu editor o registras la decisión tomada, con fecha, responsable y fundamentos."],
      library: ["Biblioteca", "Aquí ves todos los documentos (leyes, códigos y guías) en los que se apoya ARIA."],
      account: ["Tu cuenta", "Cambia el idioma de toda la aplicación, el tema claro u oscuro, o cierra sesión."],
      help: ["¿Te perdiste?", "Pulsa este botón cuando quieras repetir esta guía. La decisión editorial siempre es tuya: ARIA orienta, no dictamina."],
    },
  },
  pt: {
    labels: { next: "Próximo", back: "Voltar", done: "Começar!", skip: "Pular guia", of: "de" },
    help: "Guia de uso",
    click: "Aqui",
    steps: {
      welcome: ["Bem-vindo à ARIA", "Sua assistente para decidir com ética na redação. Em 30 segundos mostro onde está cada coisa."],
      lang: ["Escolha o idioma", "Português, espanhol ou inglês: ao mudar aqui, todo o aplicativo muda na hora, inclusive o guia."],
      write: ["Escreva aqui o seu caso", "Conte como contaria ao seu editor: o que aconteceu, o que quer publicar e o que te preocupa. Escreva em português, espanhol ou inglês: a ARIA responde no idioma em que você escrever."],
      image: ["Crie imagens para sua matéria", "Com o botão de imagem você pede uma foto realista, uma ilustração ou um infográfico. A ARIA verifica se é ética (sem pessoas reais nem montagens de fatos) e a marca como «Gerada com IA». Também pode escrever «gere uma imagem de…»."],
      attach: ["Anexe uma foto ou um PDF", "Com o clipe você envia uma imagem, captura ou documento. Nas fotos, a ARIA revisa os riscos éticos, lê os metadados (GPS, edição, IA) e permite desfocar rostos."],
      examples: ["Sem ideias? Teste um exemplo", "Clique em qualquer um destes cartões para ver como a ARIA responde."],
      read: ["Como ler a resposta", "Chega em 4 partes: situação, princípios, perspectivas e perguntas para decidir. Clique em [1] para ver o trecho exato da lei ou do código e em [A1] para ver o artigo científico."],
      academic: ["Artigos científicos", "Com este botão ativo, a ARIA busca pesquisa acadêmica no idioma da sua pergunta e a cita em formato APA."],
      report: ["Relatório em PDF", "Quando a ARIA responder, no canto superior direito aparecerá o botão «Relatório» para baixar a análise completa em PDF, com todas as fontes."],
      new: ["Nova análise", "Comece um caso novo quando quiser. Suas análises ficam no histórico."],
      tools: ["Ferramentas", "Checklist antes de publicar (revisa seu rascunho), verificador de afirmações e redator de correções."],
      newsroom: ["Redação", "Compartilhe análises com seu editor para aprovação e consulte o registro de decisões do veículo."],
      actions: ["Ações da análise", "Ao lado de «Relatório» aparecerá «Ações»: ali você compartilha a análise com o editor ou registra a decisão tomada, com data, responsável e fundamentos."],
      library: ["Biblioteca", "Aqui você vê todos os documentos (leis, códigos e guias) em que a ARIA se apoia."],
      account: ["Sua conta", "Mude o idioma de todo o aplicativo, o tema claro ou escuro, ou saia da conta."],
      help: ["Se perdeu?", "Clique neste botão para repetir este guia. A decisão editorial é sempre sua: a ARIA orienta, não emite pareceres."],
    },
  },
  en: {
    labels: { next: "Next", back: "Back", done: "Get started!", skip: "Skip guide", of: "of" },
    help: "User guide",
    click: "Here",
    steps: {
      welcome: ["Welcome to ARIA", "Your assistant for ethical decisions in the newsroom. In 30 seconds I'll show you where everything is."],
      lang: ["Choose your language", "English, Spanish or Portuguese: change it here and the whole app switches instantly, guide included."],
      write: ["Type your case here", "Tell it as you would tell your editor: what happened, what you want to publish and what worries you. Write in English, Spanish or Portuguese: ARIA answers in the language you write in."],
      image: ["Create images for your story", "With the image button you ask for a realistic photo, an illustration or an infographic. ARIA checks it is ethical (no real people, no staged news events) and labels it “AI-generated”. You can also type “create an image of…”."],
      attach: ["Attach a photo or a PDF", "Use the paperclip to upload an image, screenshot or document. For photos, ARIA reviews ethical risks, reads metadata (GPS, editing, AI) and lets you blur faces."],
      examples: ["No ideas? Try an example", "Click any of these cards to see how ARIA answers."],
      read: ["How to read the answer", "It comes in 4 parts: situation, principles, perspectives and questions to decide. Click [1] to see the exact excerpt of the law or code and [A1] to see the scientific article."],
      academic: ["Scientific articles", "With this button on, ARIA searches academic research in the language of your question and cites it in APA style."],
      report: ["PDF report", "Once ARIA answers, a “Report” button appears at the top right to download the full analysis as a PDF, with all its sources."],
      new: ["New analysis", "Start a new case whenever you like. Your analyses stay in the history."],
      tools: ["Tools", "Pre-publication checklist (reviews your draft), claim verifier and correction writer."],
      newsroom: ["Newsroom", "Share analyses with your editor for approval and see the outlet's decision log."],
      actions: ["Analysis actions", "Next to “Report” you will see “Actions”: share the analysis with your editor or log the decision taken, with date, owner and rationale."],
      library: ["Library", "See every document (laws, codes and guidelines) ARIA relies on."],
      account: ["Your account", "Change the language of the whole app, the light or dark theme, or sign out."],
      help: ["Lost?", "Press this button whenever you want to replay this guide. The editorial decision is always yours: ARIA guides, it does not rule."],
    },
  },
};

const PARTS: Record<Lang, string[]> = {
  es: ["Situación", "Principios aplicables", "Perspectivas en tensión", "Preguntas para decidir"],
  pt: ["Situação", "Princípios aplicáveis", "Perspectivas em tensão", "Perguntas para decidir"],
  en: ["Situation", "Applicable principles", "Perspectives in tension", "Questions to decide"],
};

function ReadDemo({ lang }: { lang: Lang }) {
  const { t } = useApp();
  return (
    <div className="g-demo g-stack">
      <div className="g-badges">
        <span className="badge ev-alto">{t("ev.alto")}</span>
        <span className="badge ev-sin_respaldo">{t("ev.sin_respaldo")}</span>
      </div>
      <ol className="g-parts">
        {PARTS[lang].map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ol>
      <div className="g-row-cites">
        <span className="cite static">1</span> <span className="cite static cite-acad">A1</span>
      </div>
    </div>
  );
}

export function Guide() {
  const { lang, health } = useApp();
  const { user } = useAuth();
  const key = `aria.tour.v1.${user?.id || "anon"}`;
  const [open, setOpen] = useState(false);
  const T = TXT[lang];

  useEffect(() => {
    if (local.get(key)) return;
    const id = window.setTimeout(() => setOpen(true), 600); // espera a que la pantalla esté lista
    return () => window.clearTimeout(id);
  }, [key]);

  const close = () => {
    local.set(key, "1");
    setOpen(false);
  };

  const S = T.steps;
  const steps: TourStep[] = [
    {
      title: S.welcome[0],
      text: S.welcome[1],
      demo: (
        <div className="g-demo g-center">
          <img src="/logo.svg" alt="" width={52} height={52} />
        </div>
      ),
    },
    { target: '[data-tour="lang"]', title: S.lang[0], text: S.lang[1], hint: T.click },
    { target: ".composer-row textarea", title: S.write[0], text: S.write[1], hint: T.click },
    { target: ".composer-row label.icon-btn", title: S.attach[0], text: S.attach[1], hint: T.click },
    { target: '[data-tour="image"]', title: S.image[0], text: S.image[1], hint: T.click },
    { target: ".mode-cards", title: S.examples[0], text: S.examples[1] },
    { title: S.read[0], text: S.read[1], demo: <ReadDemo lang={lang} /> },
    ...(health?.services.academic !== false ? [{ target: '[data-tour="academic"]', title: S.academic[0], text: S.academic[1], hint: T.click }] : []),
    { target: '[data-tour="report"]', title: S.report[0], text: S.report[1], hint: T.click },
    { target: '[data-tour="actions"]', title: S.actions[0], text: S.actions[1], hint: T.click },
    { target: ".new-chat", title: S.new[0], text: S.new[1], hint: T.click },
    { target: '[data-tour="herramientas"]', title: S.tools[0], text: S.tools[1], hint: T.click },
    { target: '[data-tour="redaccion"]', title: S.newsroom[0], text: S.newsroom[1], hint: T.click },
    { target: '[data-tour="biblioteca"]', title: S.library[0], text: S.library[1], hint: T.click },
    { target: ".user-chip", title: S.account[0], text: S.account[1], hint: T.click },
    { target: ".help-fab", title: S.help[0], text: S.help[1], hint: T.click },
  ];

  return (
    <>
      <button type="button" className="help-fab" aria-label={T.help} title={T.help} onClick={() => setOpen(true)}>
        ?
      </button>
      {open && <Tour steps={steps} labels={T.labels} onClose={close} />}
    </>
  );
}
