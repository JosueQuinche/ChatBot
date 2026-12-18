# ARIA · BACKEND

API serverless de ARIA en **Netlify Functions** (Node 18+, sin dependencias).
Implementa un RAG propio sobre **Supabase** (PostgreSQL + pgvector + Storage).

```
BACKEND/
├─ netlify.toml
├─ supabase/schema.sql         ← ejecutar una vez en Supabase (tablas, índices, búsqueda híbrida)
├─ lib/                        ← lógica compartida
│  ├─ retrieval.mjs            embedding → búsqueda híbrida RRF → reordenamiento → nivel de respaldo
│  ├─ embeddings.mjs           gemini-embedding-001 (768 dim, normalizado)
│  ├─ rerank.mjs               Jina reranker multilingüe
│  ├─ llm.mjs                  Groq (gpt-oss-120b) en streaming
│  ├─ prompt.mjs               instrucciones + contexto con fuentes numeradas [n]
│  ├─ lang.mjs                 detección ES/PT/EN y consulta léxica
│  ├─ web.mjs · dify.mjs       contexto web (Tavily) y motor Dify (opcionales)
│  ├─ supabase.mjs · http.mjs  cliente REST/Storage, CORS y errores
├─ netlify/functions/          ← un archivo por endpoint
└─ tests/                      ← npm test (lib, plus, security)
```

## Endpoints

| Método | Ruta | Uso |
|---|---|---|
| POST | `/api/auth` | Registro, inicio de sesión (correo o Google) · GET: usuario actual |
| POST | `/api/chat` | Conversación en streaming (SSE): `meta` → `token`… → `done`. Opción `compare` para comparar países |
| POST | `/api/tools` | Checklist antes de publicar, verificador de afirmaciones, rectificaciones |
| POST | `/api/image` | Ilustración generada con IA (Gemini o Pollinations), revisada con criterios éticos |
| POST | `/api/describe-image` | Revisión ética de una foto: riesgos, rostros e indicios de IA |
| POST | `/api/concept-map` | Mapa conceptual de un análisis |
| GET/POST | `/api/share` | Sala de redacción: compartir, comentar, aprobar |
| GET/POST | `/api/decisions` | Registro de decisiones con hash encadenado |
| GET | `/api/documents` | Biblioteca (solo documentos listos para usuarios) |
| POST | `/api/ingest` | Carga de documentos (clave `ADMIN_TOKEN`, la usa el cargador) |
| POST | `/api/retrieve` | Solo recuperación (pruebas) |
| POST | `/api/feedback` | 👍 / 👎 con motivo |
| GET | `/api/health` | Qué servicios están configurados (nunca devuelve claves) |

## Variables de entorno
Ver `.env.example`. Mínimo: `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `ADMIN_TOKEN`.
Recomendado: `JINA_API_KEY`. Opcional: `GOOGLE_CLIENT_ID`, `FACTCHECK_API_KEY`, `DATABASE_URL`, `IMAGE_PROVIDER`.

## Pruebas
```bash
npm test
```

El despliegue completo, paso a paso, está en `../GUIA_DESPLIEGUE.md`.
