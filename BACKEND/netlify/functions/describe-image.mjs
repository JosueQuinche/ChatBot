// POST /api/describe-image — revisión ética de una imagen con un modelo de visión (Gemini).
// Devuelve una descripción objetiva, los riesgos éticos detectados (menores, víctimas,
// datos personales…), la posición de los rostros (para difuminarlos en el navegador)
// e indicios de edición o generación con IA. Todo es orientativo: indicios, no pruebas.
import { requireUser } from "../../lib/auth.mjs";
import { geminiFetch } from "../../lib/models.mjs";
import { handler, readJson, json, HttpError } from "../../lib/http.mjs";

export const RISK_TYPES = [
  "menor", "victima", "herido_o_fallecido", "violencia_explicita", "desnudez", "persona_identificable",
  "datos_personales", "documento_identidad", "matricula_vehiculo", "ubicacion_identificable",
  "simbolo_sensible", "posible_ia", "posible_edicion", "marca_o_logo", "contenido_de_terceros",
];

const LANG_NAME = { es: "español", pt: "portugués", en: "inglés" };

const prompt = (lang) => `Eres editor gráfico y especialista en ética periodística. Revisa esta imagen ANTES de su publicación en un medio.
Responde en ${LANG_NAME[lang]} y SOLO con el JSON pedido.
- description: descripción objetiva (máx. 120 palabras): escena, personas (sin identificarlas por nombre), lugar aparente, texto visible.
- visible_text: texto legible en la imagen ("" si no hay).
- faces: cada rostro humano visible, con box_2d = [ymin, xmin, ymax, xmax] normalizado de 0 a 1000, y minor_likely = true si parece menor de 18 años. Lista vacía si no hay rostros.
- risks: riesgos éticos o legales para publicarla. type ∈ ${RISK_TYPES.join(", ")}. severity: alto | medio | bajo. detail: una frase concreta sobre ESTA imagen. No inventes riesgos: si no hay, lista vacía.
- ai_signals: indicios visuales de generación con IA o de manipulación (manos o texto deformes, iluminación incoherente, bordes de recorte, clonado…). Lista vacía si no ves ninguno. No afirmes que es falsa: describe indicios.`;

const SCHEMA = {
  type: "OBJECT",
  properties: {
    description: { type: "STRING" },
    visible_text: { type: "STRING" },
    faces: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { box_2d: { type: "ARRAY", items: { type: "INTEGER" } }, minor_likely: { type: "BOOLEAN" } },
        required: ["box_2d"],
      },
    },
    risks: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          type: { type: "STRING", enum: RISK_TYPES },
          severity: { type: "STRING", enum: ["alto", "medio", "bajo"] },
          detail: { type: "STRING" },
        },
        required: ["type", "severity", "detail"],
      },
    },
    ai_signals: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["description", "faces", "risks", "ai_signals"],
};

/** Normaliza y valida la revisión devuelta por el modelo. */
export function cleanReview(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const faces = (Array.isArray(r.faces) ? r.faces : [])
    .map((f) => ({ box: Array.isArray(f?.box_2d) ? f.box_2d.slice(0, 4).map((v) => Math.max(0, Math.min(1000, Number(v) || 0))) : [], minor: Boolean(f?.minor_likely) }))
    .filter((f) => f.box.length === 4 && f.box[2] > f.box[0] && f.box[3] > f.box[1])
    .slice(0, 40);
  const order = { alto: 0, medio: 1, bajo: 2 };
  const risks = (Array.isArray(r.risks) ? r.risks : [])
    .filter((x) => RISK_TYPES.includes(x?.type))
    .map((x) => ({ type: x.type, severity: ["alto", "medio", "bajo"].includes(x.severity) ? x.severity : "medio", detail: String(x.detail || "").slice(0, 300) }))
    .sort((a, b) => order[a.severity] - order[b.severity])
    .slice(0, 12);
  return {
    description: String(r.description || "").slice(0, 1500),
    visible_text: String(r.visible_text || "").slice(0, 500),
    faces,
    risks,
    ai_signals: (Array.isArray(r.ai_signals) ? r.ai_signals : []).map((s) => String(s).slice(0, 200)).slice(0, 6),
  };
}

export default handler(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "Método no permitido");
  requireUser(req);
  if (!process.env.GEMINI_API_KEY) throw new HttpError(500, "Falta GEMINI_API_KEY.");
  const b = await readJson(req, 6_000_000);
  const mime = String(b.mime_type || "");
  if (!/^image\/(png|jpe?g|webp|gif)$/.test(mime)) throw new HttpError(400, "Formato de imagen no admitido.");
  const data = String(b.data || "");
  if (!data || data.length > 5_500_000) throw new HttpError(413, "La imagen supera 4 MB.");
  const lang = ["es", "pt", "en"].includes(b.lang) ? b.lang : "es";

  const generationConfig = { temperature: 0.1, maxOutputTokens: 2500, responseMimeType: "application/json", responseSchema: SCHEMA };
  let res;
  try {
    ({ res } = await geminiFetch(
      "text",
      process.env.VISION_MODEL,
      { contents: [{ role: "user", parts: [{ text: prompt(lang) }, { inline_data: { mime_type: mime, data } }] }], generationConfig },
      { timeoutMs: 60_000 },
    ));
  } catch (e) {
    console.error("[ARIA] revisión de imagen:", e.message);
    throw new HttpError(e.status === 429 ? 429 : 502, e.status === 429 ? "Se alcanzó el límite gratuito de revisión de imágenes. Espera un minuto y vuelve a intentarlo." : "No se pudo revisar la imagen en este momento.");
  }
  const out = await res.json();
  const raw = (out.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("").trim();

  let review = null;
  try {
    review = cleanReview(JSON.parse(raw.replace(/^```(?:json)?|```$/g, "").trim()));
  } catch {
    review = null; // el modelo devolvió texto libre: se usa como descripción
  }
  const text = review
    ? [
        review.description,
        review.visible_text ? `Texto visible: «${review.visible_text}»` : "",
        review.faces.length ? `Rostros visibles: ${review.faces.length}${review.faces.some((f) => f.minor) ? " (al menos uno parece de un menor)" : ""}.` : "",
        review.risks.length ? `Riesgos detectados: ${review.risks.map((r) => `${r.type} (${r.severity}): ${r.detail}`).join("; ")}` : "Sin riesgos evidentes detectados.",
        review.ai_signals.length ? `Indicios de IA o edición: ${review.ai_signals.join("; ")}` : "",
      ]
        .filter(Boolean)
        .join("\n")
    : raw || "(sin descripción)";
  return json({ text, review });
});

export const config = { path: "/api/describe-image" };
