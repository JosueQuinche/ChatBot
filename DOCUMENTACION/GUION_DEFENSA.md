# ARIA 2.0: guion de exposición (12 min) y defensa

## Reparto
- **Josue** (diapositivas 1–8): problema, objetivos, estado del arte, RAG, dos iteraciones, arquitectura, recuperación.
- **Jean** (diapositivas 9–14 + demo): demo, funciones, evaluación, rúbrica, límites, cierre.

## Frase por diapositiva
| # | Idea | Tiempo |
|---|---|---|
| 1 | "ARIA pone la norma ética al lado de la decisión, con la cita a la vista." | 0:20 |
| 2 | "Hay códigos, pero quien usa IA no los consulta y cree que el chatbot es Google." | 0:50 |
| 3 | "Estructurar, implementar y evaluar; cada objetivo con su cómo y su para qué." | 0:40 |
| 4 | "De 10 artículos, solo 1 construye algo, y en inglés: ese es el vacío." | 0:50 |
| 5 | "Cada regla del chatbot sale de una fuente." | 0:50 |
| 6 | "Un LLM solo inventa; con RAG responde con fragmentos y los cita." | 0:50 |
| 7 | "Primero Dify para validar rápido; después lo programamos para medirlo y controlarlo." | 0:50 |
| 8 | "Frontend en React, backend serverless, base vectorial en Supabase; las claves nunca llegan al navegador." | 1:00 |
| 9 | "Búsqueda semántica + léxica, fusión RRF, reranker y nivel de respaldo." | 1:00 |
| 10 | Demo de la cita: clic en [1] → PDF en la página. | 1:00 |
| 11 | "Corpus, adjuntos, tres idiomas, informe PDF y panel." | 0:50 |
| 12 | "Seis configuraciones medidas con MRR, Hit@k y nDCG; los números son reales." | 1:00 |
| 13 | "Así cubrimos cada criterio de la rúbrica." | 0:40 |
| 14–15 | Límites, futuro, cierre y demo en vivo. | 2:00 |

## Demo en vivo (ensáyenla y tengan capturas de respaldo)
1. **Corpus**: muestra los documentos con país, año e idioma.
2. **ES**: "¿Puedo publicar la foto de un menor herido en un accidente?" → señala la etiqueta de respaldo, pulsa **[1]** y muestra el PDF en la página.
3. **PT**: "Devo informar ao público que usei IA na matéria?" → etiqueta **PT** y cita en español con traducción orientativa.
4. **Fuera de dominio**: "Dame una receta de encebollado" → lo rechaza.
5. **Motor Dify**: repite la pregunta 2 con Dify para comparar.
6. **Informe** → Descargar PDF.
7. **Evaluación**: muestra la tabla con los resultados ya ejecutados (no la ejecuten en vivo: tarda).
8. **Sala de trabajo en línea**: Josue crea la sala y copia el enlace; Jean entra desde otro navegador. Se ven los dos conectados, Jean pregunta con `@ARIA` y ambos ven la respuesta; «Añadir al borrador» y, mientras Jean edita un párrafo, a Josue le aparece «✎ Jean está editando».
9. **Idioma**: cambia a PT con el historial abierto; la traducción aparece casi al instante (y al volver, en milisegundos, desde la caché).

## Preguntas difíciles
**¿Cómo se sincroniza la sala sin WebSockets?** Cada navegador consulta cada 1,5 s una sola función (`room_sync`) que devuelve solo lo que cambió desde la última vez, actualiza la presencia y renueva el bloqueo del párrafo. Funciona en Vercel sin servidor permanente. Los conflictos se evitan con bloqueo por párrafo y número de versión.

**¿Por qué no usaron solo Dify?** Porque no deja medir la recuperación (MRR, Hit@k), ni controlar la interfaz y los datos. Lo conservamos como línea base para comparar.

**¿Qué es RRF?** Reciprocal Rank Fusion: suma 1/(k + posición) de cada lista (semántica y léxica). Combina rankings sin tener que calibrar puntuaciones distintas.

**¿Por qué producto interno y no coseno?** Con vectores normalizados son iguales. El índice HNSW usa producto interno porque es más eficiente, y Elkiran y Rasheed mostraron que ambos superan a la distancia euclidiana.

**¿Por qué 768 dimensiones?** gemini-embedding-001 permite recortar el vector (Matryoshka). Con 768 cabe en el índice HNSW de pgvector y conserva la calidad; se normaliza después del recorte.

**¿Cómo saben que la cita es correcta?** Cada cita [n] es un fragmento real de la base, con documento, artículo y página. El usuario abre el PDF en esa página. Medimos además la verificabilidad con revisión manual.

**¿Qué pasa si no hay documento que responda?** El nivel de respaldo sale "sin respaldo" y la respuesta se marca como "análisis general, verifícalo". Si el tema no es periodismo, lo rechaza.

**¿Cómo maneja el idioma?** ARIA responde en el idioma elegido arriba (ES, PT o EN). Un detector por palabras funcionales en el backend (con pruebas unitarias) reconoce el idioma de la pregunta para entenderla bien. Al cambiar de idioma, lo ya escrito (chat, historial, biblioteca, fuentes) se traduce automáticamente con aviso y botón «Ver original»; las citas y el resaltado del PDF quedan en su original.

**¿Es seguro?** Las claves solo están en el backend. La base tiene RLS sin acceso público. Subir o borrar documentos exige la clave de administración. Solo se guarda un identificador anónimo del navegador.

**¿Cuánto cuesta?** Cero: planes gratuitos de Netlify, Supabase, Groq, Google AI Studio y Jina. Sus límites están declarados.

**¿Qué hicieron ustedes y qué es de terceros?** Los modelos son de terceros y se usan por API. La segmentación, la búsqueda híbrida (SQL), la fusión, el nivel de respaldo, las instrucciones, la interfaz, el informe y el banco de evaluación son código propio.
