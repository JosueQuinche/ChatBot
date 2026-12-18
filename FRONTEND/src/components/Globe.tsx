// Globo de noticias: esfera de puntos que gira, con meridianos, focos de
// información que laten y arcos entre ciudades (sin imágenes ni internet).
import { useEffect, useRef } from "react";

// Ciudades con redacciones: [latitud, longitud]
const HUBS: [number, number][] = [
  [-0.18, -78.47], [-4.0, -79.2], [-34.6, -58.38], [-23.55, -46.63], [40.42, -3.7], [4.71, -74.07],
  [19.43, -99.13], [-12.05, -77.04], [38.72, -9.14], [51.5, -0.12], [40.71, -74.0], [48.85, 2.35],
];
const ARCS: [number, number][] = [[0, 2], [0, 4], [2, 3], [5, 6], [7, 0], [4, 8], [9, 10], [3, 8], [11, 4], [1, 5]];

const rad = (d: number) => (d * Math.PI) / 180;

function project(lat: number, lon: number, rot: number, tilt: number) {
  const la = rad(lat);
  const lo = rad(lon) + rot;
  let x = Math.cos(la) * Math.sin(lo);
  let y = Math.sin(la);
  let z = Math.cos(la) * Math.cos(lo);
  // inclinación del eje
  const y2 = y * Math.cos(tilt) - z * Math.sin(tilt);
  const z2 = y * Math.sin(tilt) + z * Math.cos(tilt);
  y = y2;
  z = z2;
  return { x, y, z };
}

export function Globe({ className = "" }: { className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let t0 = performance.now();

    // Puntos repartidos uniformemente (espiral de Fibonacci)
    const N = 1400;
    const pts: [number, number][] = [];
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2;
      const lat = (Math.asin(y) * 180) / Math.PI;
      const lon = ((i * 137.508) % 360) - 180;
      pts.push([lat, lon]);
    }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = c.getBoundingClientRect();
      c.width = Math.max(1, r.width * dpr);
      c.height = Math.max(1, r.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(c);

    const draw = (now: number) => {
      const w = c.clientWidth;
      const h = c.clientHeight;
      const css = getComputedStyle(c);
      const ink = css.getPropertyValue("--globe-ink").trim() || "#2b3033";
      const accent = css.getPropertyValue("--globe-accent").trim() || "#15bcdf";
      const R = Math.min(w, h) * 0.44;
      const cx = w / 2;
      const cy = h / 2;
      const rot = reduce ? 0.9 : ((now - t0) / 1000) * 0.12 + 0.9;
      const tilt = rad(-18);
      ctx.clearRect(0, 0, w, h);

      // halo
      const g = ctx.createRadialGradient(cx, cy, R * 0.6, cx, cy, R * 1.25);
      g.addColorStop(0, "rgba(21,188,223,0.10)");
      g.addColorStop(1, "rgba(21,188,223,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.25, 0, Math.PI * 2);
      ctx.fill();

      // contorno
      ctx.strokeStyle = ink;
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();

      // meridianos y paralelos
      ctx.globalAlpha = 0.12;
      for (let lon = -180; lon < 180; lon += 30) {
        ctx.beginPath();
        let started = false;
        for (let lat = -90; lat <= 90; lat += 4) {
          const p = project(lat, lon, rot, tilt);
          if (p.z < 0) {
            started = false;
            continue;
          }
          const X = cx + p.x * R;
          const Y = cy - p.y * R;
          if (!started) ctx.moveTo(X, Y);
          else ctx.lineTo(X, Y);
          started = true;
        }
        ctx.stroke();
      }
      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        let started = false;
        for (let lon = -180; lon <= 180; lon += 4) {
          const p = project(lat, lon, rot, tilt);
          if (p.z < 0) {
            started = false;
            continue;
          }
          const X = cx + p.x * R;
          const Y = cy - p.y * R;
          if (!started) ctx.moveTo(X, Y);
          else ctx.lineTo(X, Y);
          started = true;
        }
        ctx.stroke();
      }

      // puntos de la esfera
      ctx.fillStyle = ink;
      for (const [lat, lon] of pts) {
        const p = project(lat, lon, rot, tilt);
        if (p.z < 0) continue;
        ctx.globalAlpha = 0.18 + p.z * 0.45;
        const s = 0.6 + p.z * 1.1;
        ctx.fillRect(cx + p.x * R - s / 2, cy - p.y * R - s / 2, s, s);
      }

      // arcos entre redacciones
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.3;
      for (const [a, b] of ARCS) {
        const A = project(HUBS[a][0], HUBS[a][1], rot, tilt);
        const B = project(HUBS[b][0], HUBS[b][1], rot, tilt);
        if (A.z < 0.05 || B.z < 0.05) continue;
        const ax = cx + A.x * R, ay = cy - A.y * R, bx = cx + B.x * R, by = cy - B.y * R;
        const mx = (ax + bx) / 2, my = (ay + by) / 2;
        const lift = Math.hypot(bx - ax, by - ay) * 0.35;
        const nx = (mx - cx) / (Math.hypot(mx - cx, my - cy) || 1);
        const ny = (my - cy) / (Math.hypot(mx - cx, my - cy) || 1);
        ctx.globalAlpha = 0.55 * Math.min(A.z, B.z) + 0.15;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo(mx + nx * lift, my + ny * lift, bx, by);
        ctx.stroke();
      }

      // focos de información que laten
      const pulse = reduce ? 0.5 : ((now - t0) / 1600) % 1;
      HUBS.forEach(([lat, lon], i) => {
        const p = project(lat, lon, rot, tilt);
        if (p.z < 0) return;
        const X = cx + p.x * R;
        const Y = cy - p.y * R;
        const ph = (pulse + i * 0.13) % 1;
        ctx.globalAlpha = (1 - ph) * 0.6 * p.z;
        ctx.strokeStyle = accent;
        ctx.beginPath();
        ctx.arc(X, Y, 3 + ph * 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(X, Y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = ink;
      });
      ctx.globalAlpha = 1;
      if (!reduce) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={canvas} className={`globe ${className}`} aria-hidden="true" />;
}
