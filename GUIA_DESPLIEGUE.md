# ARIA: publicar en internet (Vercel)

> **En tu PC** basta con `npm start` (ver README). Esta guía es para publicar ARIA con una URL pública, que es lo que pide el criterio **7.1** de la rúbrica.

ARIA se publica como **un solo proyecto de Vercel**: la página (FRONTEND) y la API (BACKEND) van juntas, en la misma dirección. La base de datos sigue en **Supabase** y es la misma que usas en tu PC, así que la Biblioteca que cargaste con `npm start` ya está disponible en la versión publicada.

> **Antes de empezar: el plan gratuito de Vercel (Hobby) es solo para uso personal y no comercial.** Para la clase sirve. Si ARIA se va a ofrecer a empresas o clientes, hace falta el plan Pro de Vercel, o publicarla en Netlify (al final de esta guía), cuyo plan gratuito admite uso comercial.

---

## Paso 0 · Cambia las claves por otras nuevas

Las claves actuales se han mostrado en capturas y mensajes. Antes de publicar, crea claves nuevas y borra las anteriores:

| Servicio | Dónde | Variable |
|---|---|---|
| Supabase | supabase.com → tu proyecto → **Project Settings → API Keys** → crea una clave *secret* nueva | `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` |
| Google AI Studio | aistudio.google.com → **API keys** | `GEMINI_API_KEY` |
| Groq | console.groq.com → **API Keys** | `GROQ_API_KEY` |
| Jina | jina.ai → **API** | `JINA_API_KEY` |
| Google Fact Check (opcional) | console.cloud.google.com → **Credenciales** | `FACTCHECK_API_KEY` |
| Clave de administración | invéntala (larga, sin espacios) | `ADMIN_TOKEN` |

Pon las claves nuevas también en tu `BACKEND\.env` para que `npm start` siga funcionando.

## Paso 1 · Supabase activo y Biblioteca completa

1. En supabase.com, abre el proyecto. Si dice **paused**, pulsa **Restore project** y espera a que quede activo.
2. En tu PC revisa qué hay en Supabase con `npm run biblioteca`. Si aparecen documentos que no son de la Biblioteca verificada, bórralos con `npm run biblioteca -- --limpiar` (pide escribir SI).
3. Ejecuta `npm start` hasta que la terminal diga **«Biblioteca completa: 21 documentos listos (cerrada…)»**. Si dice «Faltan: …», déjalo cargar; si se agota la cuota diaria, repite al día siguiente. Comprueba al final con `npm run biblioteca` que salga **«Completa: 21/21 listos»**.
4. **Caché de respuestas (recomendado para Vercel).** En Supabase, abre **SQL Editor → New query**, pega esto y pulsa **Run** (una sola vez):
   ```sql
   create table if not exists answer_cache (
     key text primary key,
     value jsonb not null,
     created_at timestamptz not null default now()
   );
   alter table answer_cache enable row level security;
   ```
   Así, cuando varias personas hacen la misma pregunta, la respuesta sale al instante y no gasta cuota gratuita. Sin la tabla, ARIA funciona igual (la caché queda solo en memoria).
5. **El día anterior a la evaluación**, abre Supabase: los proyectos gratuitos se pausan tras una semana sin uso.

## Paso 2 · Sube el código a GitHub (criterio 8.2)

El `.gitignore` ya excluye `.env`, `node_modules` y los compilados: **las claves no se suben**.

1. En github.com → **New repository** → nombre `aria` → **Private** → **Create repository**.
2. En la carpeta del proyecto, en PowerShell (cada línea es un comando):
   ```bash
   git init
   ```
   ```bash
   git add .
   ```
   ```bash
   git commit -m "ARIA beta: RAG con biblioteca verificada, herramientas y pruebas"
   ```
   ```bash
   git branch -M main
   ```
   ```bash
   git remote add origin https://github.com/TU-USUARIO/aria.git
   ```
   ```bash
   git push -u origin main
   ```
3. Comprueba en GitHub que **no** aparece ningún archivo `.env` (sí debe aparecer `BACKEND/.env.example`).

> Para el criterio 8.2 cuenta el historial: a partir de ahora, haz un commit por cada mejora (`git add .`, `git commit -m "qué cambiaste"`, `git push`).

## Paso 3 · Crea el proyecto en Vercel

1. En **vercel.com**, entra con tu cuenta de GitHub → **Add New… → Project** → elige el repositorio `aria` → **Import**.
2. En la pantalla de configuración:
   - **Framework Preset:** *Other*.
   - **Root Directory:** deja la raíz del repositorio (donde está `vercel.json`).
   - **Build and Output Settings:** no cambies nada; los toma de `vercel.json`.
3. Abre **Environment Variables** y añade, una por una, las de tu `BACKEND\.env`:

   | Nombre | Valor |
   |---|---|
   | `SUPABASE_URL` | `https://xxxx.supabase.co` |
   | `SUPABASE_SERVICE_KEY` | la clave *secret* nueva |
   | `GEMINI_API_KEY` | la clave nueva |
   | `GROQ_API_KEY` | la clave nueva |
   | `ADMIN_TOKEN` | tu clave de administración |
   | `JINA_API_KEY` | la clave nueva |
   | `GOOGLE_CLIENT_ID` | el de Google Cloud (si usas «Continuar con Google») |
   | `FACTCHECK_API_KEY` | opcional |
   | `IMAGE_PROVIDER` | `auto` |
   | `GEMINI_FALLBACK` | `on` |

   No hace falta `ALLOWED_ORIGIN`: la página y la API están en la misma dirección.
4. Pulsa **Deploy** y espera a que termine (2–3 minutos).

## Paso 4 · Comprueba la publicación

1. Abre `https://TU-PROYECTO.vercel.app/api/health`. Debe mostrar `"ok":true` y `"library":{"closed":true}`.
2. Abre `https://TU-PROYECTO.vercel.app`, crea una cuenta y pregunta: «¿La Guía de ADEPA es obligatoria por ley?».
3. En **Biblioteca** deben verse los 21 documentos (6 países).

## Paso 5 · Inicio de sesión con Google (si lo usas)

En console.cloud.google.com → **Credenciales** → tu cliente OAuth → **Orígenes de JavaScript autorizados** → añade `https://TU-PROYECTO.vercel.app` → **Guardar**. Tarda unos minutos en aplicarse.

## Paso 6 · Pruebas sobre la versión publicada

En tu PC, en la carpeta del proyecto:
```bash
npm run bateria -- --api https://TU-PROYECTO.vercel.app --pausa 30
```
Genera el informe en `DOCUMENTACION/pruebas/` con las preguntas del cliente, todas con respaldo en la Biblioteca (y `--set paises` para las de otros países). Después:
- `npm run evaluar -- --api https://TU-PROYECTO.vercel.app` para las métricas de recuperación.
- Envía la URL a 5 personas externas para la **encuesta SUS** (menú de la cuenta → Encuesta de satisfacción).

---

## Límites que conviene conocer

| Límite | Qué hace ARIA |
|---|---|
| Cada función de Vercel tiene hasta **60 s** | Las respuestas tardan entre 5 y 15 s; sobra margen |
| Las peticiones admiten hasta **4,5 MB** | Las fotos se reducen a 1 600 px antes de revisarlas |
| Supabase gratuito **se pausa tras 7 días** sin uso | Ábrelo antes de cada presentación |
| Cuotas gratuitas de Groq y Gemini | Respaldo automático entre modelos; aviso claro si se agota la cuota diaria |

## Problemas frecuentes

| Síntoma | Causa | Solución |
|---|---|---|
| `/api/health` da error 500 | Falta alguna variable de entorno | Vercel → Settings → Environment Variables → revísalas → **Redeploy** |
| «No se puede conectar con Supabase» | Proyecto en pausa | Supabase → **Restore project** |
| La Biblioteca aparece vacía o incompleta | La carga no terminó | `npm run biblioteca` dice cuáles faltan; ejecuta `npm start` en tu PC hasta «Biblioteca completa» |
| El botón de Google no aparece o falla | Dominio no autorizado | Paso 5 |
| «Se alcanzó el límite diario…» | Cuota gratuita agotada | Espera a que se restablezca o activa la facturación |

---

## Alternativa: Netlify

Netlify admite uso comercial en su plan gratuito. El backend ya incluye `BACKEND/netlify.toml`:
1. Crea un sitio con base `BACKEND` (funciones en `netlify/functions`) y añade las mismas variables de entorno.
2. Crea otro sitio con base `FRONTEND`, comando `npm run build`, carpeta `dist` y la variable `VITE_API_URL=https://TU-BACKEND.netlify.app`.
3. En el sitio del backend añade `ALLOWED_ORIGIN=https://TU-FRONTEND.netlify.app`.
