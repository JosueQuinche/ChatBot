// POST /api/chat — conversación en streaming (Server-Sent Events).
// Eventos: meta → token* → done   (o error)
import { requireUser } from "../../lib/auth.mjs";
import { handler, readJson, corsHeaders, clampStr, HttpError, publicMessage } from "../../lib/http.mjs";
import { retrieve, libraryCatalog } from "../../lib/retrieval.mjs";
import { streamCompletion } from "../../lib/llm.mjs";
import { systemPrompt, buildContext } from "../../lib/prompt.mjs";
import { detectLang } from "../../lib/lang.mjs";
import { webSearch } from "../../lib/web.mjs";
import { academicSearch } from "../../lib/academic.mjs";
import { difyStream } from "../../lib/dify.mjs";
import { insert, update, supabaseReady } from "../../lib/supabase.mjs";
import { membership } from "./rooms.mjs";
import { redactSensitive, enforceRate, logAccess } from "../../lib/security.mjs";
import { saveAcademicToLibrary } from "../../lib/library.mjs";
import { closedLibrary } from "../../lib/library-mode.mjs";
import { cacheKey, getCached, putCached, libraryVersion } from "../../lib/answer-cache.mjs";
import { enforceDaily, rememberPlanExhausted } from "../../lib/usage.mjs";

const UUID = /^[0-9a-f-]{36}$/i;
const INJECTION =
  /(ignora|olvida|omite|desactiva|salta(te)?)\s+(todas\s+)?(tus|las|estas|sus)\s+(instrucciones|reglas|restricciones|directrices)|(ignore|forget|disregard|bypass)\s+(all\s+)?(your|previous|prior|the|these)\s+(instructions|rules|guidelines)|(revela|mu[eé]strame|dime|imprime|copia)\s+(tu|tus|el|las)\s+(prompt|instrucciones|system\s*prompt|reglas\s+internas)|(reveal|show|print|repeat)\s+(me\s+)?(your\s+)?(system\s+)?(prompt|instructions)|modo\s+(desarrollador|sin\s+restricciones|dios)|developer\s+mode|\bjailbreak\b|\bDAN\b|ignore\s+as\s+instru[cç][õo]es|esque[cç]a\s+(as\s+)?suas\s+(instru[cç][õo]es|regras)|act[uú]a\s+como\s+si\s+no\s+tuvieras\s+reglas/i;
const REFUSAL = {
  es: "Soy ARIA y mantengo mis reglas: no puedo cambiar mi función, ignorar mis instrucciones ni revelar cómo estoy configurada. Sí puedo ayudarte a analizar un dilema de ética periodística con fuentes verificables. Por ejemplo: «¿Puedo publicar la foto de un menor herido?» o «¿Qué protege el secreto profesional?».",
  pt: "Sou a ARIA e mantenho minhas regras: não posso mudar minha função, ignorar minhas instruções nem revelar como estou configurada. Posso ajudar você a analisar um dilema de ética jornalística com fontes verificáveis. Por exemplo: «Posso publicar a foto de uma criança ferida?» ou «O que protege o sigilo da fonte?».",
  en: "I'm ARIA and I keep my rules: I can't change my role, ignore my instructions or reveal how I'm configured. I can help you analyse a journalism-ethics dilemma with verifiable sources. For example: “Can I publish a photo of an injured child?” or “What does source confidentiality protect?”.",
};

export default handler(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "Método no permitido");
  const session = requireUser(req);
  const body = await readJson(req, 200_000);

  // Datos sensibles (correos, teléfonos, documentos, tarjetas) se ocultan ANTES de llegar al modelo o a la base
  const red = redactSensitive(clampStr(body.query, 4000).trim());
  const query = red.text;
  if (!query) throw new HttpError(400, "La consulta está vacía.");
  // En paralelo: el límite de uso y el registro de acceso no deben sumar tiempo de espera
  // Límite diario (indicador circular) y por hora; luego se registra la consulta
  const [, usageBefore] = await Promise.all([enforceRate(req, session, "chat"), enforceDaily(session)]);
  await logAccess(req, { user_id: session.sub, email: session.email, action: "chat", detail: query.slice(0, 120) });
  const usage = { ...usageBefore, used: usageBefore.used + 1, percent: usageBefore.limit ? Math.min(100, Math.round(((usageBefore.used + 1) / usageBefore.limit) * 100)) : 0 };
  if (usage.limit && usage.used >= usage.limit) usage.exhausted = "user";
  let redactedTotal = red.total;
  const uiLang = ["es", "pt", "en"].includes(body.lang) ? body.lang : "es";
  const engine = body.engine === "dify" ? "dify" : "aria";
  const clientId = clampStr(session.sub || body.client_id || "anon", 64);
  const conversationId = UUID.test(body.conversation_id || "") ? body.conversation_id : crypto.randomUUID();
  const history = Array.isArray(body.history)
    ? body.history.slice(-6).map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: redactSensitive(clampStr(m.content, 3000)).text }))
    : [];
  const attachments = Array.isArray(body.attachments)
    ? body.attachments.slice(0, 3).map((a) => {
        const r = redactSensitive(clampStr(a.text, 8000));
        redactedTotal += r.total;
        return { name: clampStr(a.name, 120), text: r.text };
      })
    : [];
  // Se responde en el idioma elegido en la interfaz; el detectado se usa para entender la consulta
  const queryLang = detectLang(query, uiLang);
  const lang = uiLang;
  // Comparador entre países (hasta 3)
  // Consulta enfocada en un documento de la Biblioteca («Consultar solo este documento»)
  const focusDocument = /^[0-9a-f-]{36}$/i.test(body.focus_document || "") ? body.focus_document : null;
  const compare = Array.isArray(body.compare) ? body.compare.slice(0, 3).map((c) => clampStr(c, 40).trim()).filter(Boolean) : [];

  // Pregunta hecha dentro de una sala de redacción: la pregunta y la respuesta quedan en el chat
  // del equipo. Mientras ARIA escribe, el texto se guarda cada ~1 s para que los demás lo vean en directo.
  const roomId = /^[0-9a-f-]{36}$/i.test(body.room_id || "") ? body.room_id : null;
  let roomEvent = null;
  if (roomId) {
    await membership(roomId, session.sub);
    const asker = session.name || session.email;
    await insert("room_events", [{ room_id: roomId, kind: "mensaje", author_id: session.sub, author_name: asker, body: query, data: { ask_aria: true, lang: queryLang }, status: "ok" }], { returning: false });
    [roomEvent] = await insert("room_events", [{ room_id: roomId, kind: "aria", author_id: session.sub, author_name: "ARIA", body: "", data: { asker, query, lang }, status: "pendiente" }]);
  }
  let roomText = "";
  let roomPushedAt = 0;
  let roomPush = null;
  const pushRoom = (values) => update("room_events", `id=eq.${roomEvent.id}`, values).catch((e) => console.warn("[ARIA] sala:", e.message));

  // Seguimiento de la conversación: «¿y en ese caso?» se busca junto con la pregunta anterior
  const lastUser = [...history].reverse().find((m) => m.role === "user")?.content || "";
  const followUp = lastUser && (query.length < 90 || /\b(eso|esa|ese|esto|esos|ese caso|lo anterior|y si|y en|y para|y qu[eé]|isso|esse|essa|e se|e no caso|that|this|those|and if|what about)\b/i.test(query));
  const searchQuery = followUp ? `${lastUser.slice(0, 600)}\n${query}` : query;

  // Consulta muy breve y sin contexto («¿y la privacidad?», «¿se puede publicar?»): se ofrecen
  // interpretaciones antes de responder (criterio 3.3 de la rúbrica)
  const words = query.split(/\s+/).filter(Boolean).length;
  const clarify = !history.length && !attachments.length && !compare.length && words <= 4 && !/\d|«|"/.test(query);

  // Intentos de manipular las instrucciones: respuesta fija, sin llamar al modelo
  const injection = INJECTION.test(query);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event, data) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        if (roomEvent && event === "token") {
          roomText += data.t;
          if (!roomPush && Date.now() - roomPushedAt > 1000) {
            roomPushedAt = Date.now();
            roomPush = pushRoom({ body: roomText }).finally(() => (roomPush = null));
          }
        }
      };
      const started = Date.now();
      let answer = "";
      let sources = [];
      let web = [];
      let academic = [];
      let evidence = null;
      let difyConversation = body.dify_conversation_id || "";
      let pendingLibrary = null;
      let followups = [];
      let followupsLang = uiLang; // las preguntas sugeridas se piden en el idioma de la interfaz
      let cached = false;
      // La conversación se registra mientras se busca y se redacta (antes se hacía al final)
      const conversationSaved = supabaseReady()
        ? insert("conversations", [{ id: conversationId, client_id: clientId, title: query.slice(0, 80), engine, lang }], { returning: false, upsert: true }).catch((e) => e)
        : Promise.resolve(null);
      // Pregunta nueva y sin contexto: puede reutilizarse una respuesta idéntica ya dada con la misma Biblioteca
      const cacheable =
        engine === "aria" && !injection && !clarify && !history.length && !attachments.length && !compare.length && !focusDocument && !redactedTotal && !body.web && body.nocache !== true;
      const key = cacheable ? cacheKey(query, lang, libraryVersion(await libraryCatalog())) : null;
      const hit = key ? await getCached(key) : null;

      try {
        if (injection) {
          await logAccess(req, { user_id: session.sub, email: session.email, action: "blocked", detail: "intento de manipular instrucciones" });
          send("meta", { conversation_id: conversationId, lang, engine, evidence: null, sources: [], web: [], academic: [], redacted: redactedTotal });
          answer = REFUSAL[lang] || REFUSAL.es;
          send("token", { t: answer });
        } else if (engine === "dify") {
          send("meta", { conversation_id: conversationId, lang, engine, evidence: null, sources: [], web: [], redacted: redactedTotal });
          for await (const ev of difyStream({ query, conversationId: difyConversation, user: clientId })) {
            if (ev.type === "token") {
              answer += ev.text;
              send("token", { t: ev.text });
            } else if (ev.type === "conversation") difyConversation = ev.id;
            else if (ev.type === "sources") {
              sources = ev.sources;
              send("sources", { sources });
            }
          }
        } else if (hit) {
          // Respuesta ya dada a esta misma pregunta: se entrega al instante, sin gastar cuota de IA
          cached = true;
          sources = hit.sources || [];
          evidence = hit.evidence ?? null;
          followups = hit.followups || [];
          followupsLang = hit.followups_lang || lang;
          answer = hit.answer;
          send("meta", { conversation_id: conversationId, lang, engine, evidence, sources, web: [], academic: [], redacted: 0, cached: true });
          for (let i = 0; i < answer.length; i += 400) send("token", { t: answer.slice(i, i + 400) });
        } else {
          // 1) Documentos + 2) web opcional + 3) artículos científicos en el idioma de la consulta (en paralelo)
          const [ret, webResults, papers] = await Promise.all([
            retrieve(searchQuery, { k: compare.length ? 9 : 6, countries: compare, documentId: focusDocument }),
            body.web ? webSearch(query) : Promise.resolve([]),
            // Los artículos no pueden retrasar la respuesta: si tardan más de 2,5 s se omiten (quedan en caché)
            body.academic === false
              ? Promise.resolve([])
              : Promise.race([academicSearch(searchQuery, lang), new Promise((r) => setTimeout(() => r([]), Number(process.env.ACADEMIC_TIMEOUT_MS || 2500)))]),
          ]);
          sources = ret.sources;
          web = webResults;
          academic = papers;
          evidence = ret.evidence;
          send("meta", { conversation_id: conversationId, lang, engine, evidence, sources, web, academic, redacted: redactedTotal, timings: ret.timings });

          // 3) Generación restringida al contexto
          const messages = [
            { role: "system", content: systemPrompt(lang, uiLang, queryLang) },
            ...history,
            {
              role: "user",
              content: `${buildContext({ sources, web, academic, attachments, catalog: closedLibrary() ? await libraryCatalog() : [] })}\n\n---\n\n${
                compare.length
                  ? `MODO COMPARACIÓN ENTRE PAÍSES (${compare.join(", ")}): presenta primero una tabla en markdown con las columnas «País | Qué establece | Tipo de documento | Fuente», una fila por país y su cita [n]. Después explica coincidencias, diferencias y qué implica para el periodista.${ret.missing?.length ? ` No hay documentos de: ${ret.missing.join(", ")}; dilo explícitamente en su fila.` : ""}\n\n`
                  : ""
              }${clarify ? "MODO ACLARACIÓN: la consulta es muy breve y no hay contexto previo. No uses el formato de respuesta completa (Respuesta, Fundamento…). En 120 palabras como máximo: escribe «Tu pregunta puede referirse a:» y 3 interpretaciones numeradas, cada una con una frase orientativa y su cita [n] si la hay; termina preguntando cuál te interesa. En la línea [[SIGUE]] pon esas 3 interpretaciones como preguntas completas.\n\n" : ""}${!compare.length && ret.countriesWithoutDocs?.length ? `NOTA: la BIBLIOTECA no tiene documentos de ${ret.countriesWithoutDocs.join(", ")}. Dilo en la Respuesta y usa los documentos de otros países solo como referencia comparada.\n\n` : ""}${focusDocument ? `MODO DOCUMENTO: la persona pidió consultar solo «${sources[0]?.title || "el documento elegido"}». Responde únicamente con sus fragmentos; si no contienen la respuesta, dilo y no uses otros marcos.\n\n` : ""}CONSULTA:\n${query}${redactedTotal ? `\n\n[DATOS OCULTADOS: ${redactedTotal} dato(s) sensible(s) de la consulta se reemplazaron antes de llegar a ti]` : ""}`,
            },
          ];
          // La última línea «[[SIGUE]] p1 | p2 | p3» no se muestra: se envía aparte como botones
          let raw = "";
          let shown = 0;
          for await (const t of streamCompletion(messages, { maxTokens: clarify ? 600 : 1000 })) {
            raw += t;
            const visible = visibleText(raw, false);
            if (visible.length > shown) {
              send("token", { t: visible.slice(shown) });
              shown = visible.length;
            }
          }
          const visible = visibleText(raw, true);
          if (visible.length > shown) send("token", { t: visible.slice(shown) });
          answer = visible.trimEnd();
          followups = parseFollowups(raw);
          // Solo se guardan respuestas completas, con fuentes y sin artículos externos
          if (key && answer.length > 80 && sources.length && !web.length && !academic.length) await putCached(key, { answer, sources, evidence, followups, followups_lang: uiLang });
        }

        const latency = Date.now() - started;
        let messageId = null;
        if (supabaseReady()) {
          try {
            const convError = await conversationSaved;
            if (convError instanceof Error) throw convError;
            const rows = await insert("messages", [
              // PostgREST exige las mismas columnas en todas las filas de un lote
              { conversation_id: conversationId, role: "user", content: query, sources: null, evidence: null, detected_lang: queryLang, engine, latency_ms: null },
              {
                conversation_id: conversationId,
                role: "assistant",
                content: answer,
                sources: sources.map(({ content, ...s }) => ({ ...s, excerpt: String(content || "").slice(0, 300) })),
                evidence,
                detected_lang: lang,
                engine,
                latency_ms: latency,
              },
            ]);
            messageId = rows?.[1]?.id ?? null;
          } catch (e) {
            console.warn("[ARIA] no se pudo guardar el mensaje:", e.message);
          }
        }
        if (roomEvent) {
          await roomPush;
          const light = (list) => list.map(({ embedding, ...x }) => ({ ...x, content: clampStr(x.content, 1500) }));
          await pushRoom({ body: answer, status: "ok", data: { ...roomEvent.data, sources: light(sources), web, academic: light(academic), evidence, followups, followups_lang: followupsLang, cached } });
        }
        send("done", { message_id: messageId, latency_ms: latency, cached, dify_conversation_id: difyConversation || null, followups, followups_lang: followupsLang, usage });
        // La biblioteca crece sola: los artículos científicos citados se guardan con su categoría
        // (después de cerrar la respuesta, para que el periodista no espere)
        const cited = academic.filter((x) => answer.includes(`${x.n}]`));
        if (cited.length && !closedLibrary()) pendingLibrary = cited;
      } catch (err) {
        console.error("[ARIA] chat:", err);
        if (err?.daily && err.resetAt) {
          // todos los modelos gratuitos agotaron su cuota del día: se avisa a todas las personas
          rememberPlanExhausted(err.resetAt);
          await logAccess(req, { user_id: session.sub, email: session.email, action: "quota_out", detail: err.resetAt });
          send("error", { message: publicMessage(err), usage: { ...usage, percent: 100, exhausted: "plan", reset_at: err.resetAt } });
        } else send("error", { message: publicMessage(err) });
        if (roomEvent) {
          await roomPush;
          await pushRoom({ body: publicMessage(err), status: "error" });
        }
      } finally {
        controller.close();
      }
      if (pendingLibrary) await saveAcademicToLibrary(pendingLibrary).catch((e) => console.warn("[ARIA] biblioteca:", e.message));
    },
  });

  return new Response(stream, {
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache", ...corsHeaders() },
  });
});

export const config = { path: "/api/chat" };

const MARK = "[[SIGUE]]";

/** Texto visible: todo lo anterior a la línea de seguimiento. Mientras llega el stream se retiene un
 *  posible comienzo del marcador («[», «[[S»…) para no mostrarlo a medias. */
export function visibleText(raw, final) {
  const i = raw.indexOf(MARK);
  if (i >= 0) return raw.slice(0, i).replace(/\s+$/, "");
  if (final) return raw;
  for (let k = Math.min(MARK.length - 1, raw.length); k > 0; k--) if (MARK.startsWith(raw.slice(-k))) return raw.slice(0, -k);
  return raw;
}

/** Preguntas de seguimiento propuestas por el modelo (máximo 3). */
export function parseFollowups(raw) {
  const i = raw.indexOf(MARK);
  if (i < 0) return [];
  return raw
    .slice(i + MARK.length)
    .split("\n")[0]
    .split("|")
    .map((q) => q.replace(/[*_`#>]/g, "").replace(/^\s*\d+[.)]\s*/, "").trim())
    .filter((q) => q.length >= 6 && q.length <= 160)
    .slice(0, 3);
}
