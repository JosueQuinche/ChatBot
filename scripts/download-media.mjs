// Descarga los videos de la portada a FRONTEND/public/media para usarlos sin internet.
//   npm run media
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "FRONTEND", "public", "media");
const FILES = [
  ["aria-hero.mp4", "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260823_050407_500d0339-ab28-41c1-9688-132a74a3b5aa.mp4"],
  ["aria-about.mp4", "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260823_063501_2e2c8971-de1e-473a-8611-a0c9ae7ee186.mp4"],
];

export async function downloadMedia({ quiet = false } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  let ok = 0;
  for (const [name, url] of FILES) {
    const out = path.join(dir, name);
    if (fs.existsSync(out) && fs.statSync(out).size > 50_000) {
      ok++;
      continue;
    }
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 60_000);
      const res = await fetch(url, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(out, buf);
      ok++;
      if (!quiet) console.log(`✓ ${name} (${(buf.length / 1024 / 1024).toFixed(1)} MB)`);
    } catch (e) {
      // Plan B: curl (incluido en Windows 10/11), que a veces pasa donde Node no puede
      try {
        execFileSync(process.platform === "win32" ? "curl.exe" : "curl", ["-sSL", "--fail", "-o", out, url], { stdio: "ignore", timeout: 120_000 });
        if (fs.statSync(out).size > 50_000) {
          ok++;
          if (!quiet) console.log(`✓ ${name} (descargado con curl)`);
          continue;
        }
        throw new Error("archivo incompleto");
      } catch {
        try { fs.rmSync(out, { force: true }); } catch { /* nada */ }
        const cause = e.cause?.code || e.cause?.message || e.message;
        if (!quiet) console.log(`✗ ${name}: ${cause}`);
      }
    }
  }
  return ok === FILES.length;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const all = await downloadMedia();
  console.log(all ? "Videos listos en FRONTEND/public/media" : "Algún video no se pudo descargar: la portada lo tomará de internet o mostrará el respaldo.");
}
