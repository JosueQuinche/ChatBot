// Visor de PDF con pdf.js que resalta en celeste el fragmento citado.
// Sustituye al visor nativo del navegador (que no permite marcar texto).
// Las páginas se dibujan solo cuando se acercan a la vista; la página citada,
// su anterior y su siguiente se analizan para resaltar el fragmento, porque un
// fragmento puede empezar al final de una página y seguir en la otra.
import { useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import "../lib/pdf"; // configura el worker de pdf.js
import { highlightBoxes, type Box, type TextItemLike } from "../lib/highlight";

type Doc = Awaited<ReturnType<typeof pdfjs.getDocument>["promise"]>;

export function PdfViewer({
  url,
  page,
  fragment,
  title,
  labels,
  jump = 0,
  onError,
}: {
  url: string;
  page: number;
  fragment?: string;
  title: string;
  labels: { loading: string; page: string; error: string; marked: string; noMatch: string };
  /** cambia este número para volver a llevar la vista a la cita */
  jump?: number;
  onError?: () => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [ratio, setRatio] = useState(1.294); // alto/ancho estimado (A4 ≈ 1.414, carta ≈ 1.294)
  const [failed, setFailed] = useState(false);
  const [found, setFound] = useState<Record<number, number>>({});
  const target = Math.max(1, page || 1);

  useEffect(() => {
    let alive = true;
    setDoc(null);
    setFailed(false);
    setFound({});
    const task = pdfjs.getDocument({ url });
    task.promise
      .then(async (d) => {
        const first = await d.getPage(Math.min(target, d.numPages));
        const vp = first.getViewport({ scale: 1 });
        if (!alive) return;
        setRatio(vp.height / vp.width);
        setDoc(d);
      })
      .catch((e) => {
        console.warn("[ARIA] No se pudo abrir el PDF con pdf.js", e);
        if (alive) {
          setFailed(true);
          onError?.();
        }
      });
    return () => {
      alive = false;
      task.destroy();
    };
  }, [url]); // eslint-disable-line react-hooks/exhaustive-deps

  // Al cargar, se lleva la vista a la página citada
  useEffect(() => {
    if (!doc || !scroller.current) return;
    const el = scroller.current.querySelector<HTMLElement>(`[data-page="${Math.min(target, doc.numPages)}"]`);
    if (el) scroller.current.scrollTop = el.offsetTop - 8;
  }, [doc, target]);

  if (failed) return <p className="pdf-msg">{labels.error}</p>;
  if (!doc)
    return (
      <div className="pdfv" aria-busy="true">
        <p className="pdf-msg">{labels.loading}</p>
      </div>
    );

  const pages = Array.from({ length: doc.numPages }, (_, i) => i + 1);
  const total = Object.values(found).reduce((a, b) => a + b, 0);
  const status = !fragment || !(target in found) ? "" : total > 0 ? labels.marked : labels.noMatch;
  return (
    <>
    {status && (
      <p className={`pdf-status ${total ? "ok" : ""}`} role="status">
        {total > 0 && <span className="pdf-swatch" aria-hidden="true" />}
        {status}
      </p>
    )}
    <div className="pdfv" ref={scroller} role="document" aria-label={title}>
      {pages.map((n) => (
        <PdfPage
          key={n}
          doc={doc}
          n={n}
          ratio={ratio}
          root={scroller}
          fragment={fragment && Math.abs(n - target) <= 1 ? fragment : undefined}
          focus={n === target}
          jump={jump}
          label={`${labels.page} ${n}`}
          onMarks={(c) => setFound((f) => (f[n] === c ? f : { ...f, [n]: c }))}
        />
      ))}
    </div>
    </>
  );
}

function PdfPage({
  doc,
  n,
  ratio,
  root,
  fragment,
  focus,
  jump,
  label,
  onMarks,
}: {
  doc: Doc;
  n: number;
  ratio: number;
  root: React.RefObject<HTMLDivElement | null>;
  fragment?: string;
  focus: boolean;
  jump: number;
  label: string;
  onMarks: (count: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(focus);
  const [own, setOwn] = useState<number | null>(null);
  const [marks, setMarks] = useState<Box[]>([]);

  useEffect(() => {
    if (visible || !box.current) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setVisible(true), {
      root: root.current,
      rootMargin: "600px 0px",
    });
    io.observe(box.current);
    return () => io.disconnect();
  }, [visible, root]);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    let task: { cancel: () => void } | null = null;
    (async () => {
      const p = await doc.getPage(n);
      const base = p.getViewport({ scale: 1 });
      if (!alive || !canvas.current || !box.current) return;
      setOwn(base.height / base.width);
      // nitidez: ancho real del contenedor × densidad de píxeles (máx. 2)
      const cssW = box.current.clientWidth || 600;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vp = p.getViewport({ scale: (cssW / base.width) * dpr });
      const c = canvas.current;
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      const r = p.render({ canvasContext: c.getContext("2d")!, viewport: vp });
      task = r;
      await r.promise.catch(() => undefined);
      if (!alive || !fragment) return;
      const tc = await p.getTextContent();
      const items = (tc.items as TextItemLike[]).filter((it) => typeof it.str === "string");
      const found = highlightBoxes(items, fragment, base);
      if (!alive) return;
      setMarks(found);
      onMarks(found.length);
    })();
    return () => {
      alive = false;
      task?.cancel();
    };
  }, [visible, doc, n, fragment]); // eslint-disable-line react-hooks/exhaustive-deps

  // En la página citada, la vista baja hasta el primer resaltado
  useEffect(() => {
    if (!focus || !marks.length || !root.current || !box.current) return;
    const sc = root.current;
    const y = box.current.offsetTop + marks[0].y * box.current.clientHeight - 60;
    sc.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
  }, [focus, marks, root, jump]);

  return (
    <div
      ref={box}
      className="pdfv-page"
      data-page={n}
      style={{ aspectRatio: `1 / ${own ?? ratio}` }}
      aria-label={label}
    >
      <canvas ref={canvas} aria-hidden="true" />
      {marks.map((m, i) => (
        <span
          key={i}
          className="pdf-mark"
          style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w * 100}%`, height: `${m.h * 100}%` }}
        />
      ))}
      <span className="pdfv-num" aria-hidden="true">
        {n}
      </span>
    </div>
  );
}
