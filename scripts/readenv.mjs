// Lee BACKEND/.env tolerando UTF-16 (Bloc de notas/PowerShell), BOM, CRLF,
// comillas y comentarios al final de la línea. También acepta ".env.txt".
import fs from "node:fs";
import path from "node:path";

export function findEnvFile(backendDir) {
  for (const name of [".env", ".env.txt", "env", "env.txt"]) {
    const p = path.join(backendDir, name);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function readEnv(file) {
  const buf = fs.readFileSync(file);
  let text;
  if (buf[0] === 0xff && buf[1] === 0xfe) text = buf.subarray(2).toString("utf16le");
  else if (buf[0] === 0xfe && buf[1] === 0xff) text = Buffer.from(buf.subarray(2)).swap16().toString("utf16le");
  else if (buf.length > 1 && buf[1] === 0 && buf[3] === 0) text = buf.toString("utf16le");
  else text = buf.toString("utf8");
  text = text.replace(/^﻿/, "");
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i < 1) continue;
    const key = line.slice(0, i).trim().replace(/^export\s+/, "");
    let value = line.slice(i + 1).trim();
    if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, "").trim();
    out[key] = value;
  }
  return out;
}
