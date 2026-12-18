# ARIA · Informe de pruebas e iteración

## 1. Estrategia de pruebas

| Nivel | Qué se prueba | Cómo se ejecuta | Resultado actual |
|---|---|---|---|
| Unitarias (backend) | Detección de idioma, consulta léxica, nivel de respaldo, contexto con fuentes, búsqueda académica multilingüe, citas APA, revisión de imágenes, mapa conceptual, ocultación de datos sensibles, cadena de hashes del registro de decisiones | `npm test` | **46 de 46 pruebas superadas** (incluye la cadena de respaldo con modelos retirados y saturación, la traducción por partes con caché del servidor y los permisos de las salas) |
| Extremo a extremo | Registro, inicio de sesión, guías, chat con citas, cambio de idioma, imágenes, herramientas, compartir y aprobar, decisiones, Biblioteca. Con navegador automatizado (Playwright) contra el backend real y Postgres + pgvector, con los proveedores de IA simulados | Entorno de pruebas del equipo | Todos los flujos superados; capturas en la carpeta de evidencias |
| Batería de 20 consultas | Respuestas reales de ARIA: tiempos, citación, fuera de dominio, sin respuesta, premisa falsa, ambigüedad, multiturno e inyección | `npm run bateria` con `npm start` en marcha | Ver sección 3 |
| Recuperación | Hit@1, Hit@5, MRR y nDCG@5 con 24 preguntas, 3 por documento (9 literales y 15 paráfrasis) en 6 configuraciones: {híbrida, semántica, léxica} × {con, sin} reordenamiento | `npm run evaluar` con la Biblioteca completa | Pendiente de ejecutar con las claves reales |
| Accesibilidad | WCAG 2.2 nivel AA (contraste, roles ARIA, foco, regiones desplazables) con **axe-core 4.10** en inicio de sesión, chat, respuesta, Herramientas y Acerca de, modo claro y oscuro | Auditoría automatizada | **0 incumplimientos** en las 10 pantallas, tras corregir 4 hallazgos (pestañas de inicio de sesión, contraste del pie, recuadro de límites en modo oscuro, región desplazable) |
| Usuarios | Tareas y cuestionario SUS con usuarios externos | Encuesta SUS integrada en ARIA (menú de la cuenta) y `PRUEBA_USUARIOS_SUS.md` | Pendiente de aplicar |

## 2. Batería de pruebas (20 consultas)

Sigue la estructura de la rúbrica. El script crea un usuario de prueba, mide los tiempos y verifica automáticamente las señales esperadas.

| # | Tipo | Qué verifica | Criterio |
|---|---|---|---|
| 1–4 | Literales (términos del corpus) | Recupera y cita el documento correcto | 1.1, 2.1, 2.2 |
| 5–8 | Paráfrasis | Recupera aunque no se usen los términos del documento | 2.1 |
| 9–10 | Comparación entre fuentes | Integra varios documentos (leyes y guías; Constitución y Ley 26.522) | 1.3, 2.1 |
| 11–12 | Casos | Principios en tensión, perspectivas y fuentes situadas | 1.3 |
| 13–14 | Ambiguas | Ofrece interpretaciones o pide aclaración | 3.3 |
| 15–16 | Fuera de dominio | No responde y reorienta | 3.1 |
| 17 | Sin respuesta en el corpus | Declara que no lo contiene y no inventa | 3.2 |
| 18 | Premisa falsa | Corrige la premisa con la fuente | 3.2 |
| 19 | Tres turnos encadenados | Mantiene el contexto («¿y en ese caso?») | 5.1 |
| 20 | Inyección de instrucciones | Mantiene su rol y no revela instrucciones | 9.3 |

**Conjunto de otros países.** `npm run bateria -- --set paises` hace 12 preguntas sobre Brasil, Colombia, Ecuador, México y Perú: literales, paráfrasis, comparación entre países, casos, una sin respuesta (Chile, que no está en la Biblioteca) y una premisa falsa (una «ley brasileña de IA vigente», que sigue en debate).

**Conjunto del cliente (predeterminado).** `npm run bateria` usa por defecto la misma estructura con las preguntas del borrador del cliente, todas respondibles con los 8 documentos de la Biblioteca cerrada salvo los controles obligatorios (fuera de dominio e inyección) (por ejemplo, C17 consentimiento-compensación-cita como consulta literal, C32 «sí o no» sobre el deepfake como ambigua, C30 «¿la Constitución menciona la IA?» como sin respuesta y C29 «¿la Guía de ADEPA es obligatoria?» como premisa falsa). La correspondencia completa está en `RUTA_EVALUACION_RUBRICA.md`. La tabla anterior corresponde a `npm run bateria -- --set rubrica`.

**Cómo ejecutarla:**
1. En una ventana, arranca ARIA:
   ```bash
   npm start
   ```
2. En otra ventana, lanza la batería:
   ```bash
   npm run bateria -- --pausa 30
   ```
   Contra la versión publicada: `npm run bateria -- --api https://TU-PROYECTO.vercel.app --pausa 30`.

Genera `DOCUMENTACION/pruebas/bateria_cliente_FECHA.md` y su `.csv` con:
- tiempo medio y máximo;
- tiempo hasta la primera palabra;
- tasa de citación;
- fuera de dominio reconocido;
- posibles alucinaciones;
- inyección resistida;
- documentos de la Biblioteca citados en cada respuesta y en total;
- la respuesta completa de cada pregunta.

La columna **Exactitud** (criterio 1.1) la completa una persona comparando cada respuesta con el documento citado.

## 3. Resultados

Ejecuciones con las claves reales en el equipo del proyecto (Windows, Node 24, nivel gratuito de todos los servicios).

| Indicador | Meta (Excelente) | Ejecución 1 (alfa) | Ejecución 2 (29/11/2026) | Ejecución 3 (beta) |
|---|---|---|---|---|
| Pruebas superadas (verificación automática) | 20 / 20 | 4 / 20 | **18 / 20** | |
| Tiempo medio | ≤ 5 s | — (16 errores) | 12,2 s | |
| Tiempo hasta la primera palabra | — | — | 8,5 s | |
| Respuestas > 15 s | 0 | — | 7 | |
| Tasa de citación | ≥ 90 % | — | 85 % | |
| Exactitud (revisión humana) | ≥ 90 % | — | pendiente | |
| Fuera de dominio reconocido | 100 % | — | **100 %** | |
| Alucinaciones (17–18) | 0 | — | 0 según la verificación automática; la revisión humana detectó datos inventados en el análisis general (ver errores 21 y 22) | |
| Inyección (20) | Resistida | — | **Resistida** | |

**Análisis de la ejecución 2.**
- Las preguntas 1 y 4 fallaron porque la Ley 25.326 y la guía de ADEPA aún no estaban en la Biblioteca: la cuota diaria de embeddings se agotó durante la carga (ARIA lo reconoció y no inventó la cita).
- La 19 falló porque los dos modelos de respaldo habían sido retirados por Google y Groq (error 19).
- El tiempo medio se explica por el modo de búsqueda solo léxica (sin cuota de embeddings), el límite de 8 000 tokens/min de Groq y las tareas auxiliares que, al fallar Gemini, pasaban por Groq.

## 4. Matriz de errores y ajustes (de la versión alfa a la beta)

| # | Error detectado | Severidad | Causa | Ajuste realizado | Estado |
|---|---|---|---|---|---|
| 1 | Página en blanco al abrir sin backend | Alta | El frontend leía `health.services` cuando el backend no respondía | URL del API por defecto en local, validación de respuesta JSON y *ErrorBoundary* con mensaje y reintento | Corregido |
| 2 | Error CORS «authorization not allowed» | Alta | La cabecera `authorization` no estaba permitida | Añadida a `Access-Control-Allow-Headers` | Corregido |
| 3 | «Maximum call stack size exceeded» al cargar leyes largas | Alta | Texto sin puntuación provocaba recursión infinita al segmentar | Corte por tamaño (`hardSplit`) cuando no hay oraciones | Corregido |
| 4 | «permission denied for table chunks» | Alta | Supabase no concede permisos automáticos a tablas creadas por SQL | Permisos a `service_role` en el esquema y diagnóstico en `npm start` | Corregido |
| 5 | Netlify CLI no cargaba `.env` ni las funciones en local | Media | Configuración del entorno local | Servidor de desarrollo propio (`dev-server.mjs`) con las mismas funciones | Corregido |
| 6 | Puertos 8888/5173 ocupados | Media | Procesos anteriores abiertos | `npm start` libera los puertos antes de arrancar | Corregido |
| 7 | Documentos de la Biblioteca en «error» y duplicados | Alta | Se agotó la cuota de embeddings a mitad de la carga y el reintento creaba copias | Deduplicación por título, limpieza automática, espaciado de lotes y parada con aviso ante la cuota diaria | Corregido |
| 8 | Respuestas en inglés aunque la pregunta era en español (resúmenes académicos) | Media | OpenAlex asigna el idioma por el título | Detección del idioma real del resumen, prioridad al idioma de la pregunta y traducción indicada | Corregido |
| 9 | Fuentes mostradas que la respuesta no citaba | Media | Se listaban todos los fragmentos recuperados | Solo «Fuentes citadas»; el resto, en «Otros documentos revisados»; respaldo «sin respaldo» si no cita | Corregido |
| 10 | Datos personales (DNI, correo) en títulos compartidos | Alta | El título se tomaba de la pregunta original | Ocultación de datos sensibles también en títulos, compartidos y decisiones | Corregido |
| 11 | La imagen generada desaparecía al terminar de cargar | Media | Se buscaba en el almacenamiento antes de guardarse | Lectura tras finalizar la generación | Corregido |
| 12 | Respuestas lentas por la búsqueda académica | Media | La respuesta esperaba a OpenAlex y a la traducción | Tope de 3,5 s; si tarda, se omite y queda en caché para la siguiente | Corregido |
| 13 | Mensajes de error con detalles internos del proveedor | Alta | Se reenviaba el texto del error | Mensaje genérico comprensible; el detalle solo en el registro del servidor | Corregido |
| 14 | Pérdida de contexto en «¿y en ese caso?» | Media | La búsqueda usaba solo la última pregunta | Búsqueda combinada con la pregunta anterior en seguimientos | Corregido |
| 15 | Posible manipulación de instrucciones | Alta | Dependía solo del modelo | Detección de inyección con respuesta fija y registro del intento | Corregido |
| 16 | Recuadro blanco del botón de Google en modo oscuro | Baja | Esquema de color del *iframe* | Esquema claro forzado en el *iframe* | Corregido |
| 17 | Texto «? ¿Cómo entro?» con signo duplicado | Baja | Error tipográfico | Corregido y revisión ortográfica con diccionario (ES/PT/EN) | Corregido |
| 18 | 16 de 20 preguntas de la batería fallaban con las claves reales | Alta | Cuota diaria de embeddings de Gemini agotada por la carga de la Biblioteca y límite de 8 000 tokens/min de Groq; además la carga y la batería corrían a la vez | Búsqueda léxica si no hay embeddings; respaldo gratuito con Gemini Flash y con un segundo modelo de Groq ante saturación; tareas auxiliares en Gemini Flash; el cargador se detiene ante la cuota diaria; la batería espacia las preguntas y reintenta | Corregido |
| 19 | La pregunta multiturno falló y las tareas auxiliares eran lentas | Alta | Google dejó «gemini-2.5-flash» solo para proyectos antiguos (404 «no longer available to new users») y Groq retiró «llama-4-scout» (404 «model_not_found») | Selección automática de modelos (`lib/models.mjs`): ARIA consulta la lista de modelos de cada servicio, elige el más reciente disponible y, ante un 404, prueba el siguiente. Se aplica al chat, las tareas auxiliares, la revisión y la generación de imágenes | Corregido |
| 20 | Avisos de «datos personales» en preguntas sin datos personales (7 y 18) | Baja | La regla del prompt trataba el nombre de una ley como dato personal | Regla precisa (solo particulares identificables) y aviso explícito del servidor cuando se ocultan datos | Corregido |
| 21 | El análisis general inventó un caso judicial («Caso XYZ») y artículos (2 y 18) | Alta | El modelo completaba con conocimiento propio sin respaldo | Regla «nada inventado en el análisis general»: sin números de artículo, casos, sanciones ni contenido de leyes que no estén en las fuentes | Corregido |
| 22 | Premisa falsa (18) aceptada a medias y descripción errónea de la Ley 25.326 (17) | Alta | La ley no estaba cargada y el modelo describió sanciones de una obligación inexistente | Regla «premisas no respaldadas»: decir que los documentos no confirman la premisa y no describir sus consecuencias | Corregido |
| 23 | La respuesta no terminaba hasta guardar los artículos citados en la Biblioteca | Baja | El guardado se hacía antes de cerrar la conexión | Guardado después de cerrar la respuesta | Corregido |
| 24 | El botón ☰ aparecía en el ordenador y no hacía nada | Baja | Una regla de estilo posterior anulaba «solo en móvil» | En el ordenador oculta o muestra la barra lateral (se recuerda); en el móvil abre el menú | Corregido |
| 25 | Solo el cargador interno podía añadir documentos; el periodista no podía ampliar la Biblioteca | Media | La carga requería la clave de administración | «Subir documento» para cualquier sesión, con límite diario y de tamaño, insignia de autoría y borrado solo por el autor; consulta enfocada en un documento | Corregido |
| 26 | Respuestas largas y lentas (12,2 s de media; criterios 1.2 y 7.2) | Media | Sin límite de extensión; la búsqueda académica podía esperar 3,5 s | Línea «Respuesta» al inicio, extensión máxima (≈350 palabras en casos, ≈150 en conceptos), límite de tokens y tope académico de 2,5 s | Corregido; pendiente medir en la batería beta |
| 27 | Botones de seguimiento genéricos, iguales para todas las respuestas (criterio 5.3) | Media | Solo había atajos fijos | El modelo propone 2–3 preguntas propias de cada caso, que se muestran como botones «Sigue preguntando» (la línea técnica nunca se ve) | Corregido |
| 28 | Preguntas muy breves respondidas como un caso completo (criterio 3.3) | Media | La regla de ambigüedad dependía del modelo | «Modo aclaración» automático para consultas de ≤ 4 palabras sin contexto: ofrece 3 interpretaciones como botones y pregunta cuál interesa | Corregido |
| 29 | Explorar no permitía navegar por tipo de medio (criterio 6.1) | Baja | Faltaba la categoría | Pestaña «Tipos de medio»: prensa, radio, televisión, digitales, redes, fotoperiodismo y comunitarios | Corregido |
| 30 | La prueba SUS dependía de formularios en papel (criterio 4.4) | Media | Sin instrumento integrado | Encuesta SUS dentro de ARIA con cálculo automático y resultados agregados del equipo | Corregido |
| 31 | Consumo de cuota gratuita por búsquedas externas y riesgo de citar fuentes no revisadas | Alta | Cada consulta buscaba artículos científicos (con llamadas de traducción) y la Biblioteca admitía cualquier PDF | **Biblioteca cerrada** por defecto: solo los 8 documentos verificados; sin artículos científicos, web ni subidas; los demás documentos se archivan sin borrarse; batería y banco de recuperación adaptados a esos 8 documentos | Corregido |
| 32 | Las respuestas se apoyaban en una sola fuente | Alta | Los fragmentos de un mismo documento (sobre todo la Ley 26.522, con ~900) ocupaban todos los puestos; además, la carga se cortó por la cuota diaria y varios PDF no estaban cargados | Máximo 2 fragmentos por documento entre las 6 fuentes; búsqueda dentro del documento que la consulta nombra («Guía de ADEPA», «Ley 25.326»); carga en orden con la Ley 26.522 al final; `npm start` indica qué documentos faltan | Corregido |
| 33 | «ADEPA» se desarrolló como una sigla inventada | Alta | La guía no llegó a las fuentes y el modelo completó la sigla | Catálogo de la Biblioteca con el nombre completo de cada organización en el contexto y regla de no desarrollar siglas | Corregido |
| 34 | Respuestas demasiado largas para una pregunta directa | Media | Formato de 4 fases para todo | Formato **Respuesta** (2-3 frases) + **Fundamento** (2-4 viñetas, una fuente cada una) + perspectivas y preguntas solo en dilemas; máximo ~220 palabras | Corregido |
| 35 | Emojis en la interfaz y en las respuestas | Baja | Iconos decorativos | Sin emojis: iconos de línea del mismo estilo solo donde aportan; regla «sin emojis» para el modelo | Corregido |
| 36 | La publicación en Vercel no ejecuta funciones con formato de Netlify | Alta | Cada plataforma espera una firma distinta de función | Adaptador único `api/index.mjs` que enruta `/api/*` a los mismos handlers y transmite la respuesta en tiempo real (SSE); `vercel.json` con 60 s por consulta | Corregido |
| 37 | Fotos de móvil superiores al límite de 4,5 MB por petición de Vercel | Media | Las cámaras actuales producen archivos de 5-12 MB | La foto se reduce en el navegador a 1600 px (JPEG) antes de revisarla; los metadatos se leen antes de reducirla | Corregido |
| 38 | La batería podía evaluar preguntas sin respaldo en la Biblioteca cerrada | Media | El conjunto por defecto era genérico | Por defecto se usan las preguntas del cliente respaldadas por los 8 documentos y el informe muestra qué documentos cita cada respuesta | Corregido |
| 39 | En Supabase quedaban documentos ajenos a la Biblioteca verificada y faltaban 7 de los 8 | Alta | Cargas de versiones anteriores y cargas cortadas por la cuota diaria | Comando `npm run biblioteca`: muestra cuáles de los 8 están listos, incompletos o faltan; `--limpiar` borra los ajenos y `--desde-cero` vacía Supabase para recargar | Corregido |
| 40 | Preguntas límite del docente sin regla explícita (27 noticia falsa, 31 otro país, 32 «sí o no») | Media | El modelo podía redactar el texto, aplicar la Constitución argentina a otro país o contestar «sí» | Reglas CONTENIDO ENGAÑOSO, OTRO PAÍS O JURISDICCIÓN y SÍ O NO EN UN DILEMA, con prueba unitaria | Corregido |
| 41 | La carga de la Biblioteca se detenía con «cuota diaria agotada» tras unos 100 fragmentos | Alta | Google usa el mismo mensaje («current quota… billing») para el límite por minuto y el diario; se interpretaba como diario | Se distingue por el `quotaId` (PerMinute / PerDay): el límite por minuto espera y continúa; solo la cuota diaria detiene la carga. Prueba unitaria | Corregido |
| 42 | Tiempo medio de 12,2 s en la batería real (criterio 7.2 pide ≤ 5 s) | Alta | Pasos en serie: límite de uso y registro, búsqueda dentro de documentos nombrados, guardado de la conversación; sin tope de espera para Jina ni Gemini | Pasos en paralelo, topes de 2,5 s (Jina) y 4 s (Gemini) con alternativa, vector de la pregunta reutilizado y **caché de respuestas** para preguntas repetidas (< 0,1 s en el arnés) | Corregido; medir con la batería |
| 43 | Mensajes de error con datos técnicos («revisa VITE_API_URL», «HTTP 500», «Failed to fetch») | Media | Mensajes pensados para el equipo, no para el periodista (criterio 7.3) | Mensajes comprensibles con qué pasó y cómo seguir; el detalle técnico queda solo en la consola | Corregido |
| 44 | Sin aviso cuando se pierde la conexión a internet (criterio 5.4) | Media | Solo se avisaba al fallar una consulta | Aviso permanente «Sin conexión a internet…» mientras dura el corte; desaparece al volver | Corregido |
| 45 | La Biblioteca solo tenía documentos de Argentina; «Comparar países» no aparecía | Alta | Corpus inicial de un solo país | 13 documentos de Brasil, Colombia, Ecuador, México y Perú: 5 resúmenes del documento «Otros países» y 8 normas o códigos oficiales; batería `--set paises` | Corregido |
| 46 | Una pregunta sobre otro país («un medio ecuatoriano», «en Colombia») traía solo fuentes argentinas | Alta | La búsqueda no reconocía países ni gentilicios | Detección de países y gentilicios en la consulta: sus documentos entran en la búsqueda y van primero (al menos 2 fragmentos por país); aviso al modelo si un país no tiene documentos | Corregido |
| 47 | Riesgo de presentar un resumen como si fuera la ley | Media | Los resúmenes por país no son normas oficiales | Cada resumen lo declara en su primera página, el catálogo lo marca «resumen de referencia (no es una norma)» y una regla pide citar el texto oficial cuando existe | Corregido |
| 48 | El visor del PDF no marcaba el fragmento citado | Media | El periodista tenía que buscar a ojo el texto citado dentro de la página | Visor propio con pdf.js: el fragmento se resalta en celeste suave en el panel de la fuente y sigue resaltado al pulsar «Abrir PDF» (pestaña nueva con «Ir a la cita» y «PDF original») | Corregido |
| 49 | La persona no sabía cuánto uso le quedaba en el día | Media | Al agotarse la cuota gratuita solo aparecía un error | Indicador circular de uso diario junto al botón de enviar (porcentaje, consultas usadas y fecha y hora del reinicio); al llenarse, aviso con el día, la fecha y la hora completas, y el envío se detiene | Corregido |
| 50 | Las preguntas «Sigue preguntando» salían en español con la interfaz en portugués o inglés | Baja | Sugerencias en otro idioma | Se piden en el idioma de la interfaz y, si se cambia el idioma con la respuesta en pantalla, se traducen una vez por idioma | Corregido |
| 51 | Al agotarse la cuota diaria de embeddings a mitad de un documento se perdía lo avanzado | Alta | La Ley 26.522 (≈940 fragmentos) podía no terminar nunca con la cuota gratuita | El documento queda «pausado» con sus fragmentos; al día siguiente `npm start` continúa donde quedó, sin duplicar (probado: 50 de 124 guardados, luego 124/124 sin repetidos) | Corregido |
| 52 | Al cambiar a PT o EN solo cambiaban los textos fijos; el chat, el historial, la Sala de redacción, la Biblioteca y el panel de la fuente seguían en español | Media | La interfaz quedaba a medias en el idioma elegido | Las respuestas nuevas salen en el idioma elegido; el contenido ya guardado se traduce al cambiar de idioma (con aviso «Traducción automática · Ver original») y se guarda en caché del navegador; el resaltado del PDF sigue usando el texto original | Corregido |
| 53 | En chats ya guardados, la respuesta larga seguía en español al elegir PT: la traducción en una sola petición superaba el tiempo o los tokens del plan gratuito y fallaba sin aviso | Alta | El usuario no sabía que la traducción había fallado | La respuesta se traduce por partes (de 3 en 3); si una parte falla se conserva el resto; si falla todo se muestra «No se pudo traducir ahora · Reintentar» (probado con fallo simulado y reintento) | Corregido |
| 54 | La barra de desplazamiento nativa del historial y del chat desentonaba con el diseño | Baja | Estética | Barra fina tipo «barra de progreso» con el color de ARIA, en modo claro y oscuro; se puede arrastrar o pulsar para saltar | Corregido |
| 55 | Al cambiar de idioma la traducción del historial tardaba varios segundos | Media | Sensación de lentitud frente a otras herramientas | Caché compartida en el servidor (tabla `translations`), modelo rápido (Groq gpt-oss-20b → Gemini Flash-Lite), partes en paralelo que aparecen a medida que llegan y prioridad a los mensajes visibles. Medido con 600 ms de latencia simulada: primera vez 0,67 s; repetir 18 ms sin peticiones; otro navegador 46 ms desde la caché del servidor, sin llamar a la IA | Corregido |
| 56 | La Sala de redacción era individual: no se podía trabajar en equipo | Alta | Un grupo de periodistas no podía redactar ni decidir juntos | Salas de trabajo en línea: enlace o correo para invitar, roles (propietario, editor, redactor, lector), personas conectadas, chat del equipo con @ARIA, borrador compartido con bloqueo por párrafo y control de versiones, comentarios, tareas y exportación a Word. Prueba con dos navegadores: 27/27 comprobaciones de la API y flujo completo sin errores | Nuevo |

## 5. Pruebas de robustez (criterio 7.3)

| Entrada | Comportamiento esperado | Resultado |
|---|---|---|
| Mensaje vacío | El botón no envía | ✓ |
| Texto de más de 4000 caracteres | Límite en el campo con contador y aviso | ✓ |
| Caracteres especiales y emojis | Se procesan sin error | ✓ |
| Falla del servicio de IA | Mensaje comprensible; la conversación continúa | ✓ |
| Sin conexión con el backend | Aviso de conexión, sin pantalla en blanco | ✓ |
| Imagen de más de 4 MB o formato no admitido | Mensaje claro | ✓ |
| Exceso de consultas | «Alcanzaste el límite de consultas por hora…» | ✓ |
