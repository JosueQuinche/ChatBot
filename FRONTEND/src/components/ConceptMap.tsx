// Mapa conceptual del dilema: el caso en el centro y, alrededor, actores, principios,
// normas citadas, riesgos, evidencia académica y opciones. Se descarga como PNG o SVG.
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../lib/app";
import type { ConceptMapData, Lang, MapNodeType } from "../lib/types";
import { LangSelect, Spinner } from "./Controls";
import { IconX } from "./Icons";

const ORDER: MapNodeType[] = ["principio", "norma", "evidencia", "opcion", "riesgo", "actor"];
const COLOR: Record<MapNodeType, string> = {
  actor: "#64748b", principio: "#0b8aa6", norma: "#2563eb", riesgo: "#dc2626", evidencia: "#7c3aed", opcion: "#16a34a",
};
const TXT: Record<Lang, { title: string; loading: string; png: string; svg: string; hint: string; retry: string; types: Record<MapNodeType, string>; sources: string }> = {
  es: {
    title: "Mapa conceptual", loading: "Construyendo el mapa del dilema…", png: "Descargar PNG", svg: "Descargar SVG", retry: "Reintentar",
    hint: "Pulsa un concepto para ver su explicación.", sources: "Fuentes",
    types: { actor: "Actores", principio: "Principios", norma: "Normas citadas", riesgo: "Riesgos", evidencia: "Evidencia académica", opcion: "Opciones" },
  },
  pt: {
    title: "Mapa conceitual", loading: "Construindo o mapa do dilema…", png: "Baixar PNG", svg: "Baixar SVG", retry: "Tentar novamente",
    hint: "Clique em um conceito para ver a explicação.", sources: "Fontes",
    types: { actor: "Atores", principio: "Princípios", norma: "Normas citadas", riesgo: "Riscos", evidencia: "Evidência acadêmica", opcion: "Opções" },
  },
  en: {
    title: "Concept map", loading: "Building the map of the dilemma…", png: "Download PNG", svg: "Download SVG", retry: "Retry",
    hint: "Click a concept to see its explanation.", sources: "Sources",
    types: { actor: "Actors", principio: "Principles", norma: "Cited rules", riesgo: "Risks", evidencia: "Academic evidence", opcion: "Options" },
  },
};

const W = 1200, H = 820, CX = W / 2, CY = H / 2 - 10;

/** Parte un texto en líneas de ~maxChars sin cortar palabras. */
function wrap(text: string, maxChars: number, maxLines = 3) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > maxChars && cur) {
      lines.push(cur);
      cur = w;
    } else cur = (cur + " " + w).trim();
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = lines[maxLines - 1].replace(/.{0,2}$/, "…");
  }
  return lines;
}

function layout(map: ConceptMapData) {
  const groups = ORDER.map((t) => map.nodes.filter((n) => n.type === t)).filter((g) => g.length);
  const total = map.nodes.length || 1;
  const pos: Record<string, { x: number; y: number; w: number; h: number; lines: string[] }> = {};
  let a0 = -Math.PI / 2 - (Math.PI * 2 * (groups[0]?.length || 1)) / total / 2;
  const sectors: { type: MapNodeType; mid: number }[] = [];
  for (const g of groups) {
    const span = (Math.PI * 2 * g.length) / total;
    sectors.push({ type: g[0].type, mid: a0 + span / 2 });
    g.forEach((n, i) => {
      const ang = a0 + (span * (i + 0.5)) / g.length;
      const ring = g.length > 2 && i % 2 ? 1.18 : 1;
      const rx = 430 * ring, ry = 285 * ring;
      const lines = wrap(n.label, 18, 2);
      const w = Math.max(...lines.map((l) => l.length)) * 8.4 + 34;
      const h = lines.length * 18 + 22;
      const x = Math.max(w / 2 + 8, Math.min(W - w / 2 - 8, CX + Math.cos(ang) * rx));
      const y = Math.max(h / 2 + 8, Math.min(H - h / 2 - 40, CY + Math.sin(ang) * ry));
      pos[n.id] = { x, y, w, h, lines };
    });
    a0 += span;
  }
  const cl = wrap(map.center || map.title, 20, 3);
  pos.center = { x: CX, y: CY, w: Math.max(...cl.map((l) => l.length)) * 10 + 48, h: cl.length * 22 + 34, lines: cl };
  return { pos, sectors };
}

export function ConceptMapModal({
  map,
  loading,
  error,
  onRetry,
  onClose,
}: {
  map: ConceptMapData | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onClose: () => void;
}) {
  const { lang } = useApp();
  const T = TXT[lang];
  const svg = useRef<SVGSVGElement>(null);
  const [sel, setSel] = useState<string | null>(null);
  const L = useMemo(() => (map ? layout(map) : null), [map]);
  const selected = map?.nodes.find((n) => n.id === sel) || null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const fileName = (map?.title || "mapa").toLowerCase().replace(/[^\p{L}\d]+/gu, "_").slice(0, 40);
  const serialize = () => {
    const clone = svg.current!.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    return new XMLSerializer().serializeToString(clone);
  };
  const save = (blob: Blob, ext: string) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${fileName}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const downloadSvg = () => save(new Blob([serialize()], { type: "image/svg+xml" }), "svg");
  const downloadPng = () => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = W * 2;
      c.height = H * 2;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => b && save(b, "png"), "image/png");
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(serialize());
  };

  return (
    <div className="lab-overlay" role="dialog" aria-modal="true" aria-label={T.title} onClick={onClose}>
      <div className="cmap" onClick={(e) => e.stopPropagation()}>
        <header className="lab-head">
          <div>
            <strong>{T.title}</strong>
            <span className="lab-name">{map?.title || "…"}</span>
          </div>
          <div className="lab-summary">
            {map && (
              <>
                <button type="button" className="lab-btn" onClick={downloadPng}>
                  ⬇ {T.png}
                </button>
                <button type="button" className="lab-btn" onClick={downloadSvg}>
                  {T.svg}
                </button>
              </>
            )}
          </div>
          <LangSelect />
          <button type="button" className="icon-btn" aria-label="×" onClick={onClose}>
            <IconX />
          </button>
        </header>

        <div className="cmap-body">
          {loading && (
            <div className="cmap-state">
              <Spinner /> {T.loading}
            </div>
          )}
          {error && !loading && (
            <div className="cmap-state">
              <p>{error}</p>
              <button type="button" className="g-btn" onClick={onRetry}>
                {T.retry}
              </button>
            </div>
          )}
          {map && L && !loading && (
            <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="cmap-svg" role="img" aria-label={map.title} fontFamily="Inter, Arial, sans-serif">
              <rect width={W} height={H} fill="#ffffff" />
              {/* aristas */}
              {map.edges.map((e, i) => {
                const a = L.pos[e.from], b = L.pos[e.to];
                if (!a || !b) return null;
                const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
                const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
                const bend = e.from === "center" || e.to === "center" ? 0 : 40;
                const qx = mx - (dy / len) * bend, qy = my + (dx / len) * bend;
                const node = map.nodes.find((n) => n.id === e.to) || map.nodes.find((n) => n.id === e.from);
                const col = node ? COLOR[node.type] : "#94a3b8";
                const dim = sel && e.from !== sel && e.to !== sel;
                return (
                  <g key={i} opacity={dim ? 0.15 : 1} className="cmap-edge" style={{ animationDelay: `${i * 30}ms` }}>
                    <path d={`M${a.x},${a.y} Q${qx},${qy} ${b.x},${b.y}`} fill="none" stroke={col} strokeOpacity={0.55} strokeWidth={2} />
                    {e.label && (
                      <text x={(a.x + 2 * qx + b.x) / 4} y={(a.y + 2 * qy + b.y) / 4 - 4} textAnchor="middle" fontSize={12} fill="#475569" stroke="#fff" strokeWidth={4} paintOrder="stroke">
                        {e.label}
                      </text>
                    )}
                  </g>
                );
              })}
              {/* centro */}
              <g className="cmap-node" onClick={() => setSel(null)} style={{ cursor: "pointer" }}>
                <rect x={L.pos.center.x - L.pos.center.w / 2} y={L.pos.center.y - L.pos.center.h / 2} width={L.pos.center.w} height={L.pos.center.h} rx={22} fill="#10181b" />
                {L.pos.center.lines.map((l, k) => (
                  <text key={k} x={L.pos.center.x} y={L.pos.center.y - ((L.pos.center.lines.length - 1) * 22) / 2 + k * 22 + 6} textAnchor="middle" fontSize={18} fontWeight={700} fill="#fff">
                    {l}
                  </text>
                ))}
                <circle cx={L.pos.center.x + L.pos.center.w / 2 - 12} cy={L.pos.center.y - L.pos.center.h / 2 + 12} r={5} fill="#15bcdf" />
              </g>
              {/* nodos */}
              {map.nodes.map((n, i) => {
                const p = L.pos[n.id];
                const col = COLOR[n.type];
                const dim = sel && sel !== n.id && !map.edges.some((e) => (e.from === sel && e.to === n.id) || (e.to === sel && e.from === n.id));
                return (
                  <g
                    key={n.id}
                    className="cmap-node"
                    opacity={dim ? 0.25 : 1}
                    style={{ cursor: "pointer", animationDelay: `${120 + i * 45}ms` }}
                    onClick={() => setSel(sel === n.id ? null : n.id)}
                  >
                    <rect x={p.x - p.w / 2} y={p.y - p.h / 2} width={p.w} height={p.h} rx={12} fill="#fff" stroke={col} strokeWidth={sel === n.id ? 3.5 : 2} />
                    <rect x={p.x - p.w / 2} y={p.y - p.h / 2} width={6} height={p.h} rx={3} fill={col} />
                    {p.lines.map((l, k) => (
                      <text key={k} x={p.x + 3} y={p.y - ((p.lines.length - 1) * 18) / 2 + k * 18 + 5} textAnchor="middle" fontSize={14} fontWeight={600} fill="#1e293b">
                        {l}
                      </text>
                    ))}
                    {!!n.refs.length && (
                      <text x={p.x + p.w / 2 - 4} y={p.y - p.h / 2 - 5} textAnchor="end" fontSize={11} fontWeight={700} fill={col}>
                        [{n.refs.join(", ")}]
                      </text>
                    )}
                  </g>
                );
              })}
              {/* leyenda */}
              <g transform={`translate(20, ${H - 26})`}>
                {ORDER.filter((t) => map.nodes.some((n) => n.type === t)).map((t, i) => (
                  <g key={t} transform={`translate(${i * 190}, 0)`}>
                    <rect width={14} height={14} rx={3} fill={COLOR[t]} />
                    <text x={20} y={12} fontSize={13} fill="#334155">
                      {T.types[t]}
                    </text>
                  </g>
                ))}
              </g>
            </svg>
          )}
        </div>
        {map && !loading && (
          <footer className="cmap-foot">
            {selected ? (
              <p>
                <b style={{ color: COLOR[selected.type] }}>{T.types[selected.type]} · </b>
                <b>{selected.label}</b> — {selected.detail}
                {!!selected.refs.length && (
                  <span className="muted">
                    {" "}
                    · {T.sources}: [{selected.refs.join(", ")}]
                  </span>
                )}
              </p>
            ) : (
              <p className="muted">{T.hint}</p>
            )}
          </footer>
        )}
      </div>
    </div>
  );
}
