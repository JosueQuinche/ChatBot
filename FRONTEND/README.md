# ARIA · FRONTEND

Interfaz web de ARIA en **React 18 + TypeScript + Vite**, desplegada en Netlify.

## Vistas
| Ruta | Vista |
|---|---|
| `#/chat` | Conversación con citas `[n]` que abren el PDF en la página exacta, nivel de respaldo, idioma detectado, adjuntos (PDF, TXT, imagen), motor ARIA/Dify, contexto web y valoración 👍/👎 |
| `#/corpus` | Documentos indexados con filtros; panel para subir PDF (extracción con pdf.js en el navegador, segmentación por artículos, vectorización por lotes con reintentos) |
| `#/evaluacion` | Banco de preguntas editable; compara configuraciones (híbrida, semántica, léxica, con/sin reranker) con Hit@1, Hit@k, MRR, nDCG@k y latencia; exporta CSV |
| `#/panel` | Uso real: consultas, latencia, satisfacción, respaldo e idiomas |
| `#/acerca` | Protocolo de 4 fases, arquitectura y estado de los servicios |
| `#/informe/:id` | Informe imprimible del análisis (Descargar PDF) |

Modo **claro / oscuro / sistema** e idioma de la interfaz **ES / PT / EN**.

## Desarrollo local
```bash
npm install
```
```bash
echo "VITE_API_URL=https://TU-BACKEND.netlify.app" > .env.local
```
```bash
npm run dev
```

## Despliegue
Netlify lee `netlify.toml` (build `npm run build`, publica `dist`). Define `VITE_API_URL` con la URL del BACKEND.
Guía completa: `../GUIA_DESPLIEGUE.md`.
