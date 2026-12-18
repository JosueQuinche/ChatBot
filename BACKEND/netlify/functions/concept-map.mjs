// POST /api/concept-map — convierte un análisis en un mapa conceptual del dilema:
// actores, principios, normas citadas, riesgos, evidencia académica y opciones.
// Entrada: { query, answer, sources:[{n,title}], academic:[{n,authors,year}], lang }
import { requireUser } from "../../lib/auth.mjs";
import { handler, readJson, json, clampStr, HttpError } from "../../lib/http.mjs";
import { completeAux as complete } from "../../lib/llm.mjs";

export const NODE_TYPES = ["actor", "principio", "norma", "riesgo", "evidencia", "opcion"];
const LANG_NAME = { es: "español", pt: "portugués", en: "inglés" };

/** Valida y limpia el mapa devuelto por el modelo (ids únicos, tipos válidos, aristas existentes). */
export function cleanMap(raw, validRefs = new Set()) {
  const r = raw && typeof raw === "object" ? raw : {};
  const seen = new Set(["center"]);
  const nodes = (Array.isArray(r.nodes) ? r.nodes : [])
    .filter((n) => n && NODE_TYPES.includes(n.type) && n.label)
    .map((n, i) => {
      let id = String(n.id || `n${i + 1}`).replace(/[^\w-]/g, "").slice(0, 12) || `n${i + 1}`;
      while (seen.has(id)) id += "x";
      seen.add(id);
      const refs = (String(n.ref || "").match(/A?\d+/g) || []).filter((x) => validRefs.has(x));
      return { id, label: String(n.label).slice(0, 48), type: n.type, detail: String(n.detail || "").slice(0, 220), refs };
    })
    .slice(0, 16);
  const ids = new Set(["center", ...nodes.map((n) => n.id)]);
  const edges = (Array.isArray(r.edges) ? r.edges : [])
    .filter((e) => e && ids.has(String(e.from)) && ids.has(String(e.to)) && e.from !== e.to)
    .map((e) => ({ from: String(e.from), to: String(e.to), label: String(e.label || "").slice(0, 28) }))
    .slice(0, 30);
  // Todo nodo sin conexión se une al centro
  for (const n of nodes) if (!edges.some((e) => e.to === n.id || e.from === n.id)) edges.push({ from: "center", to: n.id, label: "" });
  return { title: String(r.title || "").slice(0, 90), center: String(r.center || r.title || "").slice(0, 70), nodes, edges };
}

export default handler(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "Método no permitido");
  requireUser(req);
  const b = await readJson(req, 120_000);
  const lang = ["es", "pt", "en"].includes(b.lang) ? b.lang : "es";
  const query = clampStr(b.query, 2000);
  const answer = clampStr(b.answer, 9000);
  if (!answer.trim()) throw new HttpError(400, "La consulta está vacía.");
  const sources = (Array.isArray(b.sources) ? b.sources : []).slice(0, 12).map((s) => `[${clampStr(s.n, 6)}] ${clampStr(s.title, 140)}`);
  const academic = (Array.isArray(b.academic) ? b.academic : []).slice(0, 6).map((a) => `[${clampStr(a.n, 6)}] ${clampStr(a.authors, 80)} (${clampStr(a.year, 6)})`);
  const validRefs = new Set([...(b.sources || []).map((s) => String(s.n)), ...(b.academic || []).map((a) => String(a.n))]);

  const out = await complete(
    [
      {
        role: "system",
        content: `Eres editor y docente de ética periodística. Conviertes un análisis en un MAPA CONCEPTUAL claro para un periodista.
Responde SOLO con JSON válido, en ${LANG_NAME[lang]}, con esta forma:
{"title":"título del caso (máx. 8 palabras)","center":"dilema central (máx. 7 palabras)",
 "nodes":[{"id":"n1","label":"máx. 5 palabras","type":"actor|principio|norma|riesgo|evidencia|opcion","detail":"una frase de máx. 20 palabras","ref":"1, A1 o vacío"}],
 "edges":[{"from":"center o id","to":"id","label":"máx. 3 palabras"}]}
Reglas: 9 a 14 nodos; al menos 2 actores, 2 principios, 1 riesgo y 2 opciones; "norma" = ley o código citado; "evidencia" = estudio académico [A1].
Usa en "ref" solo números de fuente que existan en la lista dada. Conecta principios con las normas que los respaldan y riesgos con las opciones que los mitigan. No inventes datos.`,
      },
      {
        role: "user",
        content: `CONSULTA:\n${query}\n\nFUENTES:\n${sources.join("\n") || "(ninguna)"}\n${academic.join("\n")}\n\nANÁLISIS:\n${answer}`,
      },
    ],
    { temperature: 0.2, maxTokens: 2200 },
  );
  const m = out.match(/\{[\s\S]*\}/);
  let map;
  try {
    map = cleanMap(JSON.parse(m ? m[0] : out), validRefs);
  } catch {
    throw new HttpError(502, "El modelo no devolvió un mapa válido. Inténtalo de nuevo.");
  }
  if (map.nodes.length < 3) throw new HttpError(502, "El modelo no devolvió un mapa válido. Inténtalo de nuevo.");
  return json({ map });
});

export const config = { path: "/api/concept-map" };
