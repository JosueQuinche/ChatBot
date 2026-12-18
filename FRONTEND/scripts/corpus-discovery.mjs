// Descubre los PDF de la carpeta corpus/ que no están en corpus.json y deduce sus
// metadatos (título, país, tipo de documento, capa e idioma) a partir del nombre del archivo.
// Si junto al PDF hay un .json con el mismo nombre, sus campos tienen prioridad:
//   corpus/ley-de-medios-peru.pdf + corpus/ley-de-medios-peru.json  {"title": "...", "country": "Perú", "year": 2004}
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const CORPUS_DIR = path.resolve(here, "../../corpus");

const COUNTRIES = [
  [/argentin|\barg\b|_arg|arg_|adepa|fopea/i, "Argentina"],
  [/ecuador|\bloc\b|cordicom/i, "Ecuador"],
  [/per[uú]\b|peru/i, "Perú"],
  [/colombia/i, "Colombia"],
  [/chile/i, "Chile"],
  [/m[eé]xic/i, "México"],
  [/espa[ñn]a|fape|spain/i, "España"],
  [/brasil|brazil|fenaj/i, "Brasil"],
  [/uruguay/i, "Uruguay"],
  [/bolivia/i, "Bolivia"],
  [/paraguay/i, "Paraguay"],
  [/venezuela/i, "Venezuela"],
  [/unesco|cidh|oea|\bfip\b|\bifj\b|rsf|unicef|\bops\b|internacional|international/i, "Internacional"],
];
const TYPES = [
  [/constituci[oó]n|\bley\b|ley[\d_-]|_ley|decreto|reglamento|estatuto/i, "ley", "normativo"],
  [/c[oó]digo|deontol[oó]g|[eé]tica|normas/i, "codigo", "normativo"],
  [/gu[ií]a|recomendaci|buenas[-_ ]pr[aá]cticas|\bia\b|inteligencia/i, "guia", "guia"],
  [/manual/i, "manual", "guia"],
  [/declaraci/i, "declaracion", "normativo"],
  [/caso|sentencia/i, "caso", "caso"],
];

const titleFrom = (file) =>
  path
    .basename(file, path.extname(file))
    .normalize("NFC")
    .replace(/^\s*\d+[\s._-]+/, "") // «7 trabajo periodistico» → «trabajo periodistico»
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^./, (c) => c.toUpperCase());

export function guessMeta(file) {
  const name = path.basename(file);
  const country = COUNTRIES.find(([re]) => re.test(name))?.[1] || null;
  const [, doc_type, layer] = TYPES.find(([re]) => re.test(name)) || [null, "codigo", "normativo"];
  const year = Number((name.match(/\b(19[5-9]\d|20[0-4]\d)\b/) || [])[1]) || null;
  const language = /brasil|brazil|jornal|fenaj|\.pt\b/i.test(name) ? "pt" : /\bthe\b|guidelines|ethics|journalism/i.test(name) ? "en" : "es";
  const base = titleFrom(file);
  const title = country && country !== "Internacional" && !base.toLowerCase().includes(country.toLowerCase()) ? `${country} ${base}` : base;
  return { title, organization: null, country, year, doc_type, layer, language };
}

/** Entradas para los PDF de corpus/ que no figuran en la lista (por ruta de archivo). */
export function discoverCorpus(list) {
  if (!fs.existsSync(CORPUS_DIR)) return [];
  const listed = new Set(list.filter((d) => d.file).map((d) => path.resolve(here, d.file).toLowerCase()));
  return fs
    .readdirSync(CORPUS_DIR)
    .filter((f) => f.toLowerCase().endsWith(".pdf"))
    .map((f) => path.join(CORPUS_DIR, f))
    .filter((full) => !listed.has(full.toLowerCase()))
    .map((full) => {
      const side = full.replace(/\.pdf$/i, ".json");
      let extra = {};
      try {
        if (fs.existsSync(side)) extra = JSON.parse(fs.readFileSync(side, "utf8"));
      } catch {
        /* metadatos opcionales con error: se usan los deducidos */
      }
      return { ...guessMeta(full), ...extra, file: path.relative(here, full), discovered: true };
    });
}
