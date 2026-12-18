# ARIA · Asistente de Respuesta Inteligente Argumentada

Chatbot para **periodistas y estudiantes de comunicación** que analiza dilemas éticos con **RAG propio**: cada afirmación cita el documento, el artículo y la página del PDF original. Funciona en español, portugués e inglés.

**Reto DilemaBot · UTPL · Introducción a la Inteligencia Artificial**
Equipo: Josue Quinche y Jean Iñiguez · Docente: Luis Rodrigo Barba Guamán

---

## Qué hace

| Para el periodista | Detalle |
|---|---|
| **Consultar** | Análisis en 4 fases (situación, principios, perspectivas, preguntas para decidir) con citas **[1]** al documento y página, Responde **solo con los 8 documentos verificados** de la Biblioteca (biblioteca cerrada). Nivel de respaldo documental visible. |
| **Explorar** | Por principio ético, por país, por tipo de fuente, **comparador entre países** y **modo caso práctico**. |
| **Imágenes** | Revisión ética de fotos (menores, víctimas, datos), difuminado de rostros, metadatos (GPS, edición, IA), búsqueda inversa y generación de ilustraciones marcadas «Generada con IA». |
| **Herramientas** | Checklist antes de publicar, verificador de afirmaciones (verificadores y Google Fact Check) y redactor de rectificaciones. |
| **Sala de redacción** | Compartir un análisis con el editor (comentar, aprobar o pedir cambios) y registro de decisiones con hash encadenado. |
| **Biblioteca verificada** | 21 documentos de 6 países: los 8 de Argentina (constitución, leyes, guías de ADEPA y normas profesionales) y 13 de Brasil, Colombia, Ecuador, México y Perú (un resumen por país del documento «Otros países» y las normas y códigos oficiales que cita). La pestaña «Comparar países» los contrasta. «Solo este documento» enfoca la respuesta en uno. Con la biblioteca abierta (`BIBLIOTECA_CERRADA=off`) se suman artículos científicos y la subida de PDF. |
| **Salidas** | Informe PDF con referencias APA, mapa conceptual en PNG/SVG, copiar respuesta, historial. |
| **Seguridad** | Datos sensibles ocultados antes de llegar a la IA, límite de uso por hora, resistencia a la manipulación de instrucciones, claves solo en el servidor. |

## Puesta en marcha (un solo comando)

Requisitos: **Node.js 20 o superior** y una cuenta gratuita en Supabase, Google AI Studio (Gemini) y Groq.

1. Copia la plantilla y completa tus claves:
   ```bash
   cp BACKEND/.env.example BACKEND/.env
   ```
2. En la carpeta del proyecto:
   ```bash
   npm start
   ```
   En Windows también puedes hacer doble clic en `INICIAR_ARIA.bat`.

`npm start` hace lo siguiente:
- instala las dependencias y valida el `.env`;
- comprueba Supabase, Gemini y Groq, y crea las tablas si existe `DATABASE_URL`;
- arranca el backend (8888) y el frontend (5173);
- **carga la Biblioteca**: los PDF de `corpus/` más la lista de `FRONTEND/scripts/corpus.json`;
- abre el navegador.

Sin `DATABASE_URL`, ejecuta una vez `BACKEND/supabase/schema.sql` en Supabase → SQL Editor. Si ya lo habías ejecutado antes, basta con `BACKEND/supabase/salas.sql` (salas de trabajo en línea y caché de traducciones).

## Variables de entorno (`BACKEND/.env`)

| Variable | Obligatoria | Para qué |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | Sí | Base de datos, vectores y PDF (clave *secret*, nunca la *publishable*) |
| `GEMINI_API_KEY` | Sí | Embeddings (gemini-embedding-001), revisión de imágenes y generación de imágenes |
| `GROQ_API_KEY` | Sí | Modelo generativo (openai/gpt-oss-120b) |
| `ADMIN_TOKEN` | Sí | Clave que usa el cargador de la Biblioteca |
| `GOOGLE_CLIENT_ID` | No | Botón «Continuar con Google» |
| `JINA_API_KEY` | Recomendada | Reordenamiento multilingüe de fuentes |
| `GEMINI_FALLBACK` | No | `on` (por defecto): si Groq se satura, responde Gemini Flash con la misma clave de Gemini |
| `DATABASE_URL` | No | Crea las tablas automáticamente |
| `FACTCHECK_API_KEY` | No | Verificaciones publicadas por medios (Google Fact Check Tools) |
| `BIBLIOTECA_CERRADA` | No | `on` (por defecto): solo los documentos verificados de `corpus.json`, sin artículos científicos, web ni subidas; `off` para abrirla |
| `IMAGE_PROVIDER` | No | `auto`: Gemini si tiene facturación y, si no, Pollinations (gratis) |
| `RATE_LIMIT_CHAT`, `RATE_LIMIT_TOOLS` | No | Límite de uso por usuario y hora (60 / 40) |
| `RATE_LIMIT_TRANSLATE`, `RATE_LIMIT_ROOM` | No | Traducciones y acciones en salas por usuario y hora (800 / 600). Lo que ya está en la caché del servidor no cuenta |
| `TRANSLATE_PROVIDER` | No | `auto` (por defecto): Groq rápido → Gemini Flash-Lite → proveedor auxiliar |
| `TRANSLATE_GROQ_MODEL`, `TRANSLATE_GEMINI_MODEL` | No | Modelos para traducir (`openai/gpt-oss-20b`; Gemini se elige solo, primero los «lite») |
| `DAILY_LIMIT_CHAT` | No | Consultas por persona y día que muestra el indicador circular junto al botón de enviar (30; `0` = sin límite) |
| `USAGE_TZ` | No | Zona horaria de la medianoche en que se reinicia el contador diario (`America/Guayaquil`) |
| `ANSWER_CACHE_HOURS` | No | Horas que se reutiliza la respuesta a una pregunta idéntica (72; `0` la desactiva). Ahorra cuota y responde al instante |

Las claves **nunca** están en el código ni llegan al navegador. `.env` está excluido del repositorio.

## Comandos

| Comando | Para qué |
|---|---|
| `npm start` | Todo el entorno local en un paso |
| `npm run check` | Solo diagnóstico de claves y servicios |
| `npm run seed` | Cargar o completar la Biblioteca |
| `npm run biblioteca` | Ver cuáles de los documentos verificados están listos en Supabase y cuáles faltan |
| `npm run biblioteca -- --limpiar` | Borrar de Supabase todo lo que no sea de la Biblioteca verificada (pide confirmación) |
| `npm run biblioteca -- --desde-cero` | Borrar TODOS los documentos de Supabase para volver a cargarlos con `npm start` |
| `npm run bateria` | Batería de 20 pruebas con las preguntas del cliente, respondidas solo con la Biblioteca; informe en `DOCUMENTACION/pruebas/` con columna «Documentos citados» |
| `npm run bateria -- --api https://TU-PROYECTO.vercel.app` | La misma batería contra la versión publicada |
| `npm run bateria -- --set paises` | 12 preguntas sobre Brasil, Colombia, Ecuador, México y Perú (incluye una sin respuesta y una premisa falsa) |
| `npm run bateria -- --set rubrica` | Batería original de la rúbrica |
| `npm run evaluar` | Recuperación: Hit@1, Hit@5, MRR y nDCG en 6 configuraciones (filas listas para el informe en LaTeX) |
| `npm test` | Pruebas unitarias del backend |
| `npm run demo:foto -- foto.jpg` | Añade GPS y edición de demostración a una foto |
| `npm run reset` | Empezar de cero: borra usuarios y conversaciones (conserva la Biblioteca) |

## Biblioteca verificada y cómo ampliarla

Por defecto ARIA está en **biblioteca cerrada**: responde solo con los documentos de `FRONTEND/scripts/corpus.json` (PDF de `corpus/` o descargados de su fuente oficial) y archiva (sin borrar) cualquier otro documento de Supabase al arrancar. Así cada consulta gasta menos cuota gratuita.

Para añadir un documento verificado, copia el PDF en la carpeta **`corpus/`** y ejecuta `npm start`: pasa a formar parte de la biblioteca cerrada.
- País, tipo de documento y capa se deducen del nombre del archivo.
- Para fijarlos tú, crea un `.json` con el mismo nombre del PDF:

```json
{ "title": "Perú Ley de Radio y Televisión", "country": "Perú", "year": 2004, "doc_type": "ley", "layer": "normativo", "organization": "Congreso de la República" }
```

## Estructura

```
ARIA_Proyecto/
├─ FRONTEND/   React 18 + TypeScript + Vite · interfaz, guía, herramientas, revisión de imágenes
│  └─ scripts/ cargador de la Biblioteca (pdf.js → fragmentos → backend), corpus.json, detección de PDF
├─ api/        adaptador de Vercel: una sola función que enruta /api/* a los handlers del BACKEND
├─ BACKEND/    funciones HTTP (Node, sin framework) · RAG, seguridad, herramientas
│  ├─ lib/     retrieval · embeddings · rerank · llm · prompt · academic · security · library
│  ├─ netlify/functions/  un archivo por endpoint (los usa Vercel a través de api/)
│  ├─ supabase/schema.sql tablas, búsqueda híbrida (pgvector + texto completo, RRF), RLS
│  └─ tests/   pruebas unitarias (node --test)
├─ corpus/     PDF de la Biblioteca (se cargan solos)
├─ scripts/    start · reset · bateria · demo-foto
├─ DEMO/       guion de demostración y fotos de prueba
├─ vercel.json configuración de publicación en Vercel
└─ DOCUMENTACION/ documentación técnica, manual, informe de pruebas, prueba con usuarios (SUS), informe y presentación
```

## Documentación

- [`DOCUMENTACION/DOCUMENTACION_TECNICA.md`](DOCUMENTACION/DOCUMENTACION_TECNICA.md): requerimientos, arquitectura justificada, base de conocimiento, seguridad, limitaciones y plan de evolución.
- [`DOCUMENTACION/MANUAL_DE_USUARIO.md`](DOCUMENTACION/MANUAL_DE_USUARIO.md): guía para periodistas.
- [`DOCUMENTACION/INFORME_PRUEBAS.md`](DOCUMENTACION/INFORME_PRUEBAS.md): batería, matriz de errores y mejoras de alfa a beta.
- [`DOCUMENTACION/PRUEBA_USUARIOS_SUS.md`](DOCUMENTACION/PRUEBA_USUARIOS_SUS.md): tareas y cuestionario SUS.
- [`DOCUMENTACION/RUTA_EVALUACION_RUBRICA.md`](DOCUMENTACION/RUTA_EVALUACION_RUBRICA.md): recorrido paso a paso para demostrar los 31 criterios de la rúbrica con las preguntas del cliente.
- [`GUIA_DESPLIEGUE.md`](GUIA_DESPLIEGUE.md): publicación en Vercel (y alternativa en Netlify).
- [`DEMO/GUION_DEMO.md`](DEMO/GUION_DEMO.md): demostración de 10 minutos.
