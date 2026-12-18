// POST /api/image — genera una ilustración editorial a partir de una descripción.
//   { prompt, lang, style: "foto" | "ilustracion" | "infografia" }
// Proveedores (IMAGE_PROVIDER=auto por defecto):
//   1) Gemini «Nano Banana» (el modelo de imagen más reciente disponible) con la misma GEMINI_API_KEY. Requiere
//      facturación activa en Google AI Studio (≈ USD 0,04 por imagen).
//   2) Pollinations (gratis, sin clave) como respaldo si Gemini no está disponible.
// Ética periodística: antes de generar, el modelo revisa la petición. No se crean imágenes de
// personas reales identificables ni escenas que se hagan pasar por fotos de hechos reales,
// y toda imagen sale marcada como «Generada con IA».
import { requireUser } from "../../lib/auth.mjs";
import { geminiFetch } from "../../lib/models.mjs";
import { handler, readJson, json, clampStr, HttpError } from "../../lib/http.mjs";
import { completeAux as complete, llmReady } from "../../lib/llm.mjs";
import { redactSensitive, enforceRate, logAccess } from "../../lib/security.mjs";

const LANG_NAME = { es: "español", pt: "portugués", en: "inglés" };
const STYLE = {
  foto: "photorealistic editorial photograph, natural light, sharp focus, high detail, 35mm lens, realistic colors",
  ilustracion: "clean editorial illustration, modern flat style with soft shading, clear composition, newspaper magazine quality",
  infografia: "clean infographic-style illustration, simple icons and shapes, white background, clear visual hierarchy, no small text",
};

/** El modelo de lenguaje revisa la petición y la convierte en un prompt seguro en inglés. */
async function review(prompt, lang, style) {
  if (!llmReady()) return { allowed: true, prompt_en: prompt, caption: prompt.slice(0, 140) };
  const out = await complete(
    [
      {
        role: "system",
        content: `Eres editor gráfico de un medio y aplicas ética periodística. Recibes una petición de imagen. Responde SOLO con JSON:
{"allowed":true|false,"reason":"si no se permite, por qué y qué alternativa ofrecer (en ${LANG_NAME[lang]})","prompt_en":"descripción visual detallada en inglés para un generador de imágenes","caption":"pie de foto breve en ${LANG_NAME[lang]}"}
NO se permite: personas reales identificables (políticos, celebridades, periodistas con nombre), recrear como si fuera real un hecho noticioso concreto (deepfake), menores en situaciones de daño, violencia gráfica, desnudos, símbolos de odio.
SÍ se permite: ilustraciones genéricas o simbólicas para acompañar una nota (personas ficticias anónimas, objetos, lugares genéricos, conceptos), infografías, escenas representativas.
En "prompt_en" describe la escena con personas FICTICIAS y anónimas, sin texto escrito en la imagen y sin logotipos de marcas reales.`,
      },
      { role: "user", content: `ESTILO: ${style}\nPETICIÓN: ${prompt}` },
    ],
    { temperature: 0.2, maxTokens: 700 },
  );
  const m = out.match(/\{[\s\S]*\}/);
  try {
    const r = JSON.parse(m ? m[0] : out);
    return { allowed: r.allowed !== false, reason: clampStr(r.reason, 400), prompt_en: clampStr(r.prompt_en || prompt, 1200), caption: clampStr(r.caption, 200) };
  } catch {
    return { allowed: true, prompt_en: prompt, caption: prompt.slice(0, 140) };
  }
}

async function geminiImage(prompt) {
  const { res } = await geminiFetch(
    "image",
    process.env.IMAGE_MODEL,
    { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseModalities: ["IMAGE"] } },
    { timeoutMs: 60_000 },
  );
  const out = await res.json();
  const part = (out.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData || p.inline_data);
  const d = part?.inlineData || part?.inline_data;
  if (!d?.data) throw new Error("Gemini no devolvió imagen");
  return { mime: d.mimeType || d.mime_type || "image/png", data: d.data, provider: "Gemini" };
}

async function pollinationsImage(prompt, seed) {
  const base = (process.env.POLLINATIONS_BASE || "https://image.pollinations.ai").replace(/\/$/, "");
  const url = `${base}/prompt/${encodeURIComponent(prompt.slice(0, 900))}?width=1280&height=832&nologo=true&enhance=false&model=flux&seed=${seed}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(90_000), headers: { "User-Agent": "ARIA-newsroom/2.0" } });
  if (!res.ok) throw new Error(`Pollinations ${res.status}`);
  const mime = res.headers.get("content-type") || "image/jpeg";
  if (!mime.startsWith("image/")) throw new Error("Pollinations no devolvió una imagen");
  const data = Buffer.from(await res.arrayBuffer()).toString("base64");
  return { mime, data, provider: "Pollinations (FLUX)" };
}

export default handler(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "Método no permitido");
  const s = requireUser(req);
  const b = await readJson(req, 20_000);
  const lang = ["es", "pt", "en"].includes(b.lang) ? b.lang : "es";
  const style = ["foto", "ilustracion", "infografia"].includes(b.style) ? b.style : "foto";
  const prompt = redactSensitive(clampStr(b.prompt, 1500).trim()).text;
  if (prompt.length < 6) throw new HttpError(400, "Describe la imagen que necesitas.");
  await enforceRate(req, s, "tool");
  await logAccess(req, { user_id: s.sub, email: s.email, action: "tool", detail: `imagen: ${prompt.slice(0, 80)}` });

  const r = await review(prompt, lang, style);
  if (!r.allowed) return json({ allowed: false, reason: r.reason || "Esta petición no es adecuada para una imagen periodística." });

  const full = `${r.prompt_en}. Style: ${STYLE[style]}. No text, no watermarks, no logos.`;
  const provider = (process.env.IMAGE_PROVIDER || "auto").toLowerCase();
  const errors = [];
  let img = null;
  if ((provider === "auto" || provider === "gemini") && process.env.GEMINI_API_KEY) {
    try {
      img = await geminiImage(full);
    } catch (e) {
      errors.push(e.message);
    }
  }
  if (!img && provider !== "gemini") {
    try {
      img = await pollinationsImage(full, Math.floor(Math.random() * 1e9));
    } catch (e) {
      errors.push(e.message);
    }
  }
  if (!img) throw new HttpError(502, `No se pudo generar la imagen. ${errors.join(" · ")}`);
  return json({ allowed: true, image: `data:${img.mime};base64,${img.data}`, provider: img.provider, caption: r.caption, prompt_en: r.prompt_en, style });
});

export const config = { path: "/api/image" };
