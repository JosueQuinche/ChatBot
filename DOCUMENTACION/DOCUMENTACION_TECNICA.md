# ARIA · Documentación técnica

**Reto DilemaBot: chatbot inteligente para el análisis de dilemas éticos en comunicación y periodismo**
UTPL · Introducción a la Inteligencia Artificial · Josue Quinche y Jean Iñiguez · Docente: Luis Rodrigo Barba Guamán

---

## 1. Requerimientos

### 1.1 Funcionales
| ID | Requerimiento | Implementación en ARIA |
|---|---|---|
| RF1 | Responder dilemas éticos con base en el corpus entregado | RAG: búsqueda híbrida → reordenamiento → generación restringida a los fragmentos recuperados |
| RF2 | Citar la fuente de cada afirmación | Citas `[n]` con documento, artículo/sección y página; el PDF se abre en la página exacta |
| RF3 | Reconocer los límites del dominio | Reglas de fuera de dominio, premisas falsas, ambigüedad y «sin respuesta en el corpus» en el *prompt* de sistema |
| RF4 | Conversación con memoria | Historial de los últimos 6 turnos; la búsqueda combina la pregunta actual con la anterior en preguntas de seguimiento |
| RF5 | Orientación al usuario | Bienvenida con alcance, ejemplos, panel **Explorar**, guía de primera vez y atajos debajo de cada respuesta |
| RF6 | Explorar por categorías | Por principio, país y tipo de fuente; comparador entre países; modo caso práctico; Biblioteca con filtros |
| RF7 | Multilingüe | Detección ES/PT/EN; responde en el idioma de la pregunta; interfaz completa en los tres idiomas |
| RF8 | Exportar y controlar | Historial, nuevo análisis, copiar, informe PDF, mapa conceptual PNG/SVG |
| RF9 | Valorar respuestas | 👍 / 👎 con motivo (cita incorrecta, sin fuente, no respondió, idioma, incompleta) |
| RF10 | Material del periodista | Adjuntar PDF, texto o fotos; revisión ética de imágenes; checklist, verificador y rectificaciones |

### 1.2 No funcionales
| ID | Requerimiento | Meta | Cómo se cumple |
|---|---|---|---|
| RNF1 | Tiempo de respuesta | Media ≤ 5 s; primera palabra < 3 s | *Streaming* (SSE); Groq es un proveedor de inferencia rápida; la búsqueda académica tiene un tope de 3,5 s y no bloquea la respuesta |
| RNF2 | Disponibilidad | Sin caídas en la sesión | Funciones *serverless*; fallos de un proveedor degradan la función (p. ej. sin reranker) sin romper el chat |
| RNF3 | Seguridad | Sin claves en el cliente | Claves en variables de entorno del servidor; RLS sin acceso público; sesiones HMAC con caducidad |
| RNF4 | Privacidad | Mínimos datos personales | Ocultación de correos, teléfonos, documentos de identidad y tarjetas antes del modelo y de la base |
| RNF5 | Accesibilidad | WCAG 2.2 AA | Contraste AA, foco visible, operable con teclado, `prefers-reduced-motion`, móvil y escritorio |
| RNF6 | Reproducibilidad | Desplegable por otro equipo | `npm start` en un paso, `.env.example` documentado, esquema SQL idempotente |
| RNF7 | Costo | Gratuito en el nivel académico | Niveles gratuitos de Supabase, Gemini, Groq, Jina y Vercel (Hobby) |

---

## 2. Arquitectura

```
Navegador (React + Vite)
   │  HTTPS · token de sesión
   ▼
Funciones Node en Vercel (api/index.mjs)
   ├── /api/chat ──► 1. ocultar datos sensibles · 2. límite de uso · 3. control de inyección
   │                 4. embedding de la pregunta (Gemini) ─┐
   │                 5. búsqueda híbrida en Supabase ◄─────┘  pgvector (semántica) + tsvector (léxica) → RRF
   │                 6. reordenamiento (Jina, multilingüe)
   │                 7. artículos científicos (OpenAlex, idioma de la pregunta, tope 3,5 s)
   │                 8. generación con citas (Groq · gpt-oss-120b) en streaming
   ├── /api/tools, /api/image, /api/describe-image, /api/concept-map, /api/share, /api/decisions …
   ▼
Supabase: PostgreSQL + pgvector + Storage (PDF) + RLS
```

### 2.1 Decisiones y justificación

| Componente | Elección | Por qué (requerimiento, costo, restricción) | Alternativa descartada |
|---|---|---|---|
| Patrón | **RAG propio** | La rúbrica premia la fidelidad al corpus y la trazabilidad; con RAG el modelo solo responde con fragmentos recuperados y numerados | *Fine-tuning*: caro, no cita fuentes y no se actualiza sin reentrenar |
| Embeddings | **gemini-embedding-001** (768 dim, normalizado) | Multilingüe (ES/PT/EN), nivel gratuito, buena calidad en textos jurídicos | Modelos locales: requieren GPU o servidor propio |
| Base vectorial | **Supabase (PostgreSQL + pgvector)** | Una sola base para vectores, texto completo, usuarios, PDF y auditoría; gratuita; SQL estándar | Pinecone o Chroma: otro servicio y sin búsqueda léxica integrada |
| Búsqueda | **Híbrida** (semántica + léxica) fusionada con **RRF (k = 50)** | La semántica resuelve paráfrasis («¿el Estado puede revisar lo que publico?» → censura previa); la léxica asegura números de ley y artículos | Solo semántica: falla con «Ley 25.326» o «art. 14» |
| Reordenamiento | **Jina reranker multilingüe** | Codificador cruzado que mejora la precisión de las primeras posiciones (Hit@1, MRR) | Sin reranker: más fragmentos poco pertinentes |
| Modelo generativo | **Groq · openai/gpt-oss-120b**, con **Gemini Flash** como respaldo gratuito | gpt-oss-120b: modelo abierto de 120B con inferencia muy rápida (cumple ≤ 5 s), buen español y nivel gratuito. Si Groq agota su límite por minuto, responde **Gemini Flash** (gratuito, misma clave) y, si también está saturado, un segundo modelo de Groq. Los modelos de respaldo **no van fijos en el código**: ARIA consulta la lista de modelos de Google y de Groq y elige el más reciente disponible para la clave; si uno se retira (respuesta 404), lo descarta y prueba el siguiente | Modelos locales: lentos sin GPU |
| Artículos científicos | **OpenAlex** | Gratuito y abierto; filtra por idioma; aporta evidencia académica separada de la normativa | Google Scholar: sin API oficial |
| Visión e imágenes | **Gemini Flash más reciente** (revisión, elegido automáticamente) · **Gemini Image / Pollinations** (generación) | Misma clave; salida estructurada (riesgos y rostros); respaldo gratuito para generar | — |
| *Backend* | **Funciones Node (formato Netlify) publicadas en Vercel mediante `api/index.mjs`** | Sin servidor que mantener; despliegue con Git; el mismo código corre en Vercel o Netlify; mismas funciones en local con `dev-server.mjs` | Servidor Express: hay que alojarlo y mantenerlo |
| *Frontend* | **React + TypeScript + Vite** | Tipado estático, componentes reutilizables y compilación rápida | — |

### 2.2 Flujo de una consulta
1. El navegador envía la pregunta, los últimos 6 turnos y los adjuntos con el token de sesión.
2. Se ocultan los datos sensibles y se aplican, en paralelo, el límite de uso, el registro de acceso y el control de inyección.
   - **Caché de respuestas:** si la misma pregunta (sin conversación previa, adjuntos ni filtros) ya se respondió con la misma Biblioteca, se entrega al instante desde la tabla `answer_cache` (72 h; `ANSWER_CACHE_HOURS`). La clave incluye la versión de la Biblioteca, así que se invalida sola al cargar o borrar documentos.
3. En las preguntas de seguimiento («¿y en ese caso?»), la búsqueda usa también la pregunta anterior.
4. Se recuperan 30 candidatos (búsqueda híbrida; en paralelo, la búsqueda dentro de los documentos que la pregunta nombra) y se reordenan con Jina (máx. 2,5 s; si tarda, se conserva el orden híbrido). Pasan los 6 mejores, con un máximo de 2 por documento (9 en el modo comparación, repartidos por país). El vector de la pregunta se reutiliza si ya se hizo esa misma pregunta.
5. El nivel de respaldo (*alto*, *parcial* o *sin respaldo*) se calcula con la puntuación del mejor fragmento.
6. El modelo redacta con las reglas del *prompt* de sistema y transmite la respuesta palabra a palabra.
7. La respuesta y sus fuentes se guardan (sin datos sensibles); la conversación se registra mientras se redacta, para no sumar espera.

---

## 3. Base de conocimiento

### 3.1 Documentos
- **Corpus verificado (21 documentos, 6 países):** listados en `FRONTEND/scripts/corpus.json`. Los 8 de Argentina y los 5 resúmenes por país están en `corpus/`; las 8 normas y códigos oficiales de otros países se descargan de su fuente oficial la primera vez (si una descarga falla, el cargador indica con qué nombre guardar el PDF en `corpus/`). Son los únicos que ARIA consulta.
- **Resúmenes por país:** el documento «Otros países» se dividió en 5 PDF (Brasil, Colombia, Ecuador, México y Perú), cada uno con la advertencia de que es un resumen de referencia y no una norma. ARIA los usa para orientar y, cuando tiene el texto oficial, cita la norma.
- **Países en la consulta:** si la pregunta nombra un país o un gentilicio («un medio ecuatoriano»), la búsqueda incluye los documentos de ese país y les da prioridad (con varios países, al menos 2 fragmentos de cada uno). Si no hay documentos de ese país (por ejemplo, Chile), el modelo recibe esa nota y lo dice.
- **Biblioteca cerrada (modo por defecto, `BIBLIOTECA_CERRADA=on`):** ARIA no busca artículos científicos ni contenido web y no admite PDF subidos por usuarios. Al arrancar, el cargador marca como `archivado` cualquier otro documento de Supabase; la búsqueda híbrida solo recupera documentos `ready`, así que dejan de consultarse sin borrarse. Ventajas: cada cita remite a un documento revisado y cada consulta gasta menos cuota gratuita (sin llamadas de búsqueda académica ni de traducción).
- **Ampliación:** otros 10 documentos considerados (RSF, UNESCO, FOPEA, CIDH, OPS/OMS, UNICEF…) están en `FRONTEND/scripts/corpus_adicional.json`. Para usarlos: `BIBLIOTECA_CERRADA=off` y `npm run seed -- --lista corpus_adicional.json`.

| # | Documento | Organismo | País | Tipo | Idioma |
|---|---|---|---|---|---|
| 1 | Constitución de la Nación Argentina | Congreso de la Nación | Argentina | Ley | ES |
| 2 | Ley 26.522 de Servicios de Comunicación Audiovisual | Congreso de la Nación | Argentina | Ley | ES |
| 3 | Ley 11.723 de Propiedad Intelectual | Congreso de la Nación | Argentina | Ley | ES |
| 4 | Ley 25.326 de Protección de Datos Personales | Congreso de la Nación | Argentina | Ley | ES |
| 5 | Estatuto del Periodista Profesional (Ley 12.908) | Congreso de la Nación | Argentina | Ley | ES |
| 6 | Guía para el uso de la IA en los medios argentinos | ADEPA | Argentina | Guía | ES |
| 7 | Inteligencia artificial y medios argentinos 2026 | ADEPA | Argentina | Manual | ES |
| 8 | Normas para el ejercicio periodístico | — | Argentina | Guía | ES |
| 9–13 | Resumen inicial: marco normativo y ética periodística digital (uno por país) | Documento «Otros países» | Brasil, Colombia, Ecuador, México, Perú | Resumen | ES |
| 14 | Lei 12.965/2014 Marco Civil da Internet | Congresso Nacional | Brasil | Ley | PT |
| 15 | LGPD Ley General de Protección de Datos (versión en español) | ANPD | Brasil | Ley | ES |
| 16 | Código de Ética dos Jornalistas Brasileiros | FENAJ | Brasil | Código | PT |
| 17 | Código de Autorregulación Publicitaria | CONAR | Brasil | Código | PT |
| 18 | Ley Orgánica de Comunicación (reforma 2019) | Asamblea Nacional | Ecuador | Ley | ES |
| 19 | Constitución de la República (actualizada a 2021) | Asamblea Constituyente | Ecuador | Ley | ES |
| 20 | Ética y autorregulación de los medios | CDHCM | México | Guía | ES |
| 21 | Ley de Radio y Televisión (Ley 28278) | Congreso de la República | Perú | Ley | ES |

> **Rúbrica (criterio 2.3):** el nivel Excelente pide los 13 documentos del reto; la Biblioteca tiene 21. Colombia solo cuenta con su resumen: sus fuentes (Ley 1581 de 2012, doctrina de la Corte Constitucional) son páginas web, no PDF; se pueden añadir guardando el PDF en `corpus/` y ejecutando `npm start`.

### 3.2 Preprocesamiento
1. **Extracción:** pdf.js extrae el texto página a página, conservando el número de página para la cita.
2. **Limpieza:** se normalizan los espacios, se eliminan las líneas que son solo numeración de página («3», «Pág. 3 de 10», «- 4 -») y se unen las palabras cortadas con guion al final de línea.
3. **Segmentación:**
   - Fragmentos de **~1000 caracteres** con **200 de solapamiento**.
   - Se corta preferentemente en encabezados (*Artículo*, *Art.*, *Principio*, *Capítulo*), siempre que el fragmento ya tenga 300 caracteres.
   - El encabezado se guarda como **sección** («Art. 14»).
   - Los textos largos sin puntuación se cortan por tamaño (`hardSplit`).
4. **Metadatos por documento:** título, organismo emisor, **país**, año, **tipo** (ley, código, guía, manual, declaración, artículo), **capa** (normativo, guía, caso, académico), **idioma** y URL oficial.
   - Para los PDF nuevos de `corpus/` se deducen del nombre del archivo, o se toman de un `.json` con el mismo nombre.
5. **Indexación:**
   - Cada fragmento se vectoriza con Gemini (`RETRIEVAL_DOCUMENT`) y se guarda con su `tsvector` para la búsqueda léxica.
   - El PDF se guarda en Storage para abrirlo desde cada cita (`#page=n`).
6. **Control de calidad:**
   - Se descartan fragmentos de menos de 40 caracteres.
   - Los documentos sin texto (escaneados) se marcan como error.
   - `npm start` limpia los documentos con error o incompletos y reintenta solo lo que falta, sin duplicar.
   - Si se agota la cuota del proveedor, la carga espacia los lotes o se detiene con aviso.

---

## 4. Seguridad, privacidad y uso responsable

| Medida | Detalle |
|---|---|
| Claves | Solo en variables de entorno del servidor; nunca en el código ni en el navegador; `.env` excluido del repositorio |
| Base de datos | RLS activado sin políticas públicas: solo el backend (clave *secret*) accede |
| Cuentas | Contraseñas con *scrypt* y sal; sesiones firmadas HMAC-SHA256 con caducidad; Google verificado con *tokeninfo* (aud, iss, email_verified, exp) |
| Datos sensibles | Correos, teléfonos, cédulas (con dígito verificador), DNI, CPF, tarjetas (Luhn) y cuentas se reemplazan por marcadores **antes** de llegar al modelo o a la base |
| Abuso | Límite por usuario y hora (60 consultas y 40 herramientas); freno de fuerza bruta en el inicio de sesión; registro de accesos |
| Manipulación | Detección de intentos de inyección («ignora tus instrucciones», «muestra tu prompt»…) con respuesta fija; reglas de rol en el *prompt* |
| Errores | Los fallos internos se muestran con un mensaje comprensible; no se exponen trazas, rutas ni respuestas de proveedores |
| Transparencia | Página **Acerca de ARIA y privacidad**: naturaleza automatizada, límites, que no sustituye la asesoría jurídica, qué datos se guardan y **fecha de actualización de la Biblioteca** |
| Imágenes | Las generadas se marcan «Generada con IA»; se rechazan personas reales identificables y recreaciones de hechos (deepfakes) |
| Integridad | Registro de decisiones con hash SHA-256 encadenado: cualquier alteración se detecta |

---

## 5. Limitaciones conocidas
- La calidad depende del corpus: fuera de él, ARIA razona desde principios generales y lo indica con la etiqueta «Análisis general, sin respaldo en los documentos (verifícalo)».
- Los documentos escaneados (imagen) no se pueden indexar sin OCR.
- El nivel gratuito de Gemini limita los embeddings diarios. Un documento muy largo (por ejemplo, la Ley 26.522, con 938 fragmentos) puede necesitar dos días o activar la facturación.
- La verificación automática de la batería no mide la exactitud; esa revisión es humana (sección 7 de la rúbrica).
- En Vercel cada consulta tiene hasta 60 s (`vercel.json`) y las peticiones no pueden superar 4,5 MB, por eso las fotos se reducen en el navegador antes de revisarlas.
- La caché repite la respuesta guardada durante 72 h: si una respuesta resultó incorrecta, se borra con `delete from answer_cache;` en Supabase (o se desactiva con `ANSWER_CACHE_HOURS=0`).
- Los modelos pueden equivocarse: por eso cada afirmación se cita y se puede verificar.

---

## 6. Escalabilidad y plan de evolución regional

**Sin rediseño**, la arquitectura ya permite:
- añadir documentos de cualquier país copiando el PDF en `corpus/`;
- mantener metadatos de país y tipo por documento;
- usar el comparador entre países y la recuperación multilingüe.

| Fase | Plazo | Acción |
|---|---|---|
| 1 | 0–3 meses | Completar el corpus del reto (13) y añadir los códigos y leyes de **Ecuador, Perú, Colombia, Chile y México** (5–8 por país). Aplicar el cuestionario SUS a 10 usuarios externos |
| 2 | 3–6 meses | OCR para documentos escaneados; panel docente con casos prácticos por asignatura; **modo docente** con rúbrica de respuesta del estudiante |
| 3 | 6–12 meses | Convenios con gremios (FOPEA, ADEPA, Fundamedios, Abraji) para mantener el corpus; API para integrarlo en los CMS de medios; publicación como recurso abierto regional |

---

## 7. Correspondencia con la rúbrica

| Criterio | Evidencia en ARIA |
|---|---|
| 1.1–1.3 Calidad | RAG restringido al contexto; análisis en 4 fases con perspectivas en tensión; cada fuente situada (país, organismo, tipo) |
| 2.1 Recuperación | Búsqueda híbrida + reranker; paráfrasis resueltas por la parte semántica; varias fuentes por respuesta |
| 2.2 Citación | `[n]` con documento, sección y página; solo se muestran las fuentes realmente citadas |
| 2.3 Corpus | Sección 3 de este documento; estado de cada documento en **Biblioteca** |
| 3.1–3.3 Dominio | Reglas de fuera de dominio, premisa falsa, sin respuesta y ambigüedad; batería 13–18 |
| 4.1 Aprendizaje | Bienvenida con alcance y ejemplos; guía de primera vez; panel Explorar |
| 4.2–4.3 Visual y accesibilidad | Tipografía legible, mensajes diferenciados, modo claro/oscuro, móvil, teclado, contraste AA |
| 4.4 SUS | `PRUEBA_USUARIOS_SUS.md` |
| 5.1 Multiturno | Historial de 6 turnos y búsqueda contextual en seguimientos (batería 19) |
| 5.2 Identidad | ARIA, registro académico-divulgativo, se presenta como sistema automatizado |
| 5.3 Interacción guiada | Ejemplos, Explorar, atajos de seguimiento, mapa conceptual |
| 5.4 Retroalimentación | Indicador de escritura, estados de carga, errores comprensibles, 👍/👎 |
| 6.1–6.3 Navegabilidad | Explorar por categorías; historial, nuevo, copiar, informe; PDF en la página exacta |
| 7.1–7.3 Técnico | Batería (`npm run bateria`): tiempos, errores; mensajes seguros |
| 8.1–8.3 Código | Este documento; README; `.env.example`; `npm start`; pruebas unitarias |
| 9.1–9.3 Seguridad | Sección 4; página Acerca de; respuesta fija ante inyección (batería 20) |
| 10.1–10.3 Documentación | Este documento, manual de usuario, informe de pruebas, guion de demostración |
| 11.1 Valor diferencial | Comparador entre países, modo caso práctico, mapas conceptuales, revisión ética de imágenes, herramientas de redacción, artículos científicos multilingües |
| 11.2 Proyección | Sección 6 |
