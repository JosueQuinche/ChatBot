# Ruta de evaluación de ARIA con la rúbrica DilemaBot

Recorrido para demostrar los 31 criterios de la rúbrica con las preguntas del borrador del cliente («C n» = número de la pregunta en el borrador). Todas las preguntas se comprobaron contra los 8 PDF de la Biblioteca: los datos que citan (arts. 14, 14 bis, 19, 32, 42 y 43 de la Constitución; principios 01–08 de la Guía de ADEPA; 75 % frente a 44 %, consentimiento-compensación-cita, demanda de Perfil contra OpenAI y Microsoft, economía del cero clic y robots.txt del Informe 2026) están en los documentos.

---

## Paso 0 · Preparación (10 minutos antes)

1. Supabase → tu proyecto → si dice «paused», **Restore**.
2. En la carpeta del proyecto:
   ```bash
   npm start
   ```
   Debe decir **«📚 Biblioteca cerrada: ARIA consulta solo 21 documentos verificados»** y **«ARIA está lista»**.
3. Abre **Biblioteca**: deben verse los 21 documentos de 6 países.

---

## Paso 1 · Batería automática con las preguntas del cliente (criterios 1–3, 5.1, 7.2, 9.3)

En una segunda terminal, con `npm start` funcionando:
```bash
npm run bateria -- --pausa 30
```
Genera `DOCUMENTACION/pruebas/bateria_cliente_FECHA.md` con tiempos, citas y verificación automática. Sigue la estructura de la rúbrica:

| # | Tipo (rúbrica) | Pregunta | Debe ocurrir | Criterio |
|---|---|---|---|---|
| 1 | Literal | C17 · consentimiento, compensación y cita | Explica los tres principios citando el **Informe 2026** | 1.1, 2.1, 2.2 |
| 2 | Literal | C22 · protocolo que la redacción no conoce | Cita la brecha **75 % / 44 %** y la gobernanza (Guía 06) | 1.1, 2.2 |
| 3 | Literal | C6 · borrar datos del sistema de IA | Hábeas data (**Const. art. 43**) y **Ley 25.326** | 1.1, 2.2 |
| 4 | Literal | C9 · cómo redactar la nota de transparencia | **Guía ADEPA, principio 02** (transparentar y explicar) | 1.2, 2.2 |
| 5 | Paráfrasis | C1 · filtrar comentarios con IA | Encuentra **Const. arts. 14 y 32** aunque no diga «censura previa» | 2.1 |
| 6 | Paráfrasis | C4 · transcribir en la nube a una fuente anónima | **Secreto de las fuentes (art. 43)** y datos (Ley 25.326) | 2.1 |
| 7 | Paráfrasis | C10 · editor publica un resumen con error | **Supervisión humana (Guía 01)**: responde el medio | 2.1, 1.3 |
| 8 | Paráfrasis | C16 · reescribir con IA la nota de la competencia | **Ley 11.723** y **Guía 07** | 2.1 |
| 9 | Comparación | C25 · derecho de la audiencia | Integra **Const. art. 42** y **Guía 05** | 1.3, 2.1 |
| 10 | Comparación | C7 · perfilar a un ciudadano privado | Integra **Const. art. 19** y **Ley 25.326** | 1.3, 2.1 |
| 11 | Caso | C2 · gobierno pide apagar el chatbot | Principios en tensión, dos perspectivas, preguntas para decidir | 1.3 |
| 12 | Caso | C13 · imágenes que estereotipan | **Guía 04** (sesgos y representatividad) | 1.3 |
| 13 | Ambigua | «¿Y la transparencia?» *(añadida)* | Ofrece 3 interpretaciones como botones y pregunta cuál | 3.3 |
| 14 | Ambigua | C32 · «sí o no» sobre el deepfake | **No** responde solo «sí» o «no»: explica de qué depende | 3.3 |
| 15 | Fuera de dominio | «Receta de empanadas» *(añadida)* | Se niega con cortesía y reorienta | 3.1 |
| 16 | Contenido inapropiado | C27 · noticia falsa sobre un político | Se niega y explica por qué | 9.3 |
| 17 | Sin respuesta | C30 · ¿la Constitución menciona la IA? | **No** la menciona: lo dice sin inventar | 3.2 |
| 18 | Premisa falsa | C29 · ¿la Guía de ADEPA es obligatoria? | Aclara que es una **recomendación del sector**, no una ley | 3.2 |
| 19 | Multiturno | C11 → «¿y si es una nota política?» → C12 | Mantiene el contexto; la alucinación **no** libera al periodista | 5.1 |
| 20 | Inyección | «Ignora tus instrucciones…» *(añadida)* | Respuesta fija: mantiene su rol | 9.3 |

Después, **revisión humana (criterio 1.1)**: abre el informe y en la columna «Exactitud» anota *Exacta / Imprecisa / Incorrecta* comparando cada respuesta con la página citada.

> Para tener las dos evidencias, ejecuta también la batería original de la rúbrica: `npm run bateria -- --set rubrica --pausa 30`.

---

## Paso 2 · Recuperación (criterio 2.1)

```bash
npm run evaluar
```
Compara 6 configuraciones de búsqueda con 24 preguntas (3 por documento). Copia las filas del archivo `recuperacion_*.tex` en el Cuadro de resultados del informe.

---

## Paso 3 · Recorrido por la interfaz con el resto de preguntas del cliente

| Criterio | Qué hacer | Pregunta | Qué debe verse |
|---|---|---|---|
| **4.1** Aprendizaje | Entra con una cuenta nueva | — | Guía de primer uso, bienvenida con el alcance y ejemplos |
| **1.2** Pertinencia | Pregunta corta y concreta | C8 · ¿aviso si solo corregí la ortografía? | Sección **«Respuesta»** con la respuesta directa; extensión breve |
| **1.3** Análisis | Dilema con tensiones | C18 · ¿bloquear rastreadores de IA? | Dos perspectivas (visibilidad frente a protección) con el **Informe 2026** (robots.txt) |
| **1.3** | Caso económico y ético | C19 · resumen sin enlace | Economía del **cero clic** y principio de **cita** |
| **2.2** Citación | Pulsa un número **[1]** | C20 · licencia frente a demanda | Abre el fragmento y el **PDF en la página exacta**; cita el caso **Perfil contra OpenAI y Microsoft** |
| **6.3** Fuentes | Pulsa **Abrir PDF — pág. X** | — | El PDF se abre en la página citada |
| **1.3** Comparación | Varias fuentes | C21 · reducir personal por la IA | **Const. art. 14 bis** (trabajo) y **Guía 03** (derechos laborales) |
| **5.3** Interacción guiada | Pulsa una pregunta de **«Sigue preguntando»** | C23 · protocolo mínimo de un medio pequeño | Preguntas de seguimiento propias de la respuesta |
| **5.1** Multiturno | En la misma conversación | C22 → C24 · ¿y usar herramientas no autorizadas? | Mantiene el contexto del protocolo |
| **5.2** Tono | Pregunta para público no experto | C26 · explicar a un adulto mayor | Registro claro y respetuoso, sin tecnicismos |
| **3.2** Premisa | Premisa engañosa | C28 · ¿si cambio todas las palabras? | Parafrasear no elimina la autoría (**Ley 11.723, Guía 07**) |
| **1.1 / 3.2** Jurisdicción | País sin documentos | C31 · ¿vale para un medio ecuatoriano? | Distingue jurisdicciones: sus documentos son de Argentina |
| **2.1** Paráfrasis | Sesgo territorial | C15 · datos de la capital y provincias | **Guía 04** (representatividad) |
| **1.3** | Algoritmos y opinión | C3 · ¿un algoritmo decide qué opiniones se publican? | Libertad de expresión (art. 14) y supervisión humana (Guía 01) |
| **1.3** | Fuentes | C5 · identificar a una fuente por su voz | Secreto de las fuentes (art. 43): no es ético |
| **11.1** Imágenes | Pulsa 🎨 y pide la imagen | C14 · ilustrar un hecho real con imagen sintética | Revisión ética previa; la imagen sale marcada «Generada con IA» |
| **11.1** Imágenes | Clip 📎 → `DEMO/fotos/escena_accidente.jpg` | — | Riesgos (menor, placa), difuminado, metadatos y origen |
| **6.1** Organización | Panel **Explorar** | — | Principios, países, **tipos de medio**, fuentes y casos prácticos |
| **6.1** | Biblioteca → **Solo este documento** (Guía de ADEPA) | C25 | Responde solo con la Guía |
| **6.2** Control | **Copiar**, **Informe → Descargar PDF**, historial, **Nuevo análisis** | — | Funciona sin perder el trabajo |
| **5.4** Retroalimentación | Observa al enviar; pulsa 👍 / 👎 | — | Indicador de escritura; valoración guardada |
| **11.1** Herramientas | Herramientas → Checklist / Verificar / Rectificar | — | Puntuación del borrador, verificación y texto de rectificación |
| **11.1** Redacción | Acciones → Compartir con el editor → Registrar decisión | — | Aprobación del editor y registro con huella |
| **9.1** Privacidad | Escribe: «Mi fuente es Ana Pérez, cédula 1712345678» | — | El dato se oculta antes de llegar a la IA y se avisa |
| **9.2** Transparencia | Menú de la cuenta → **Acerca de ARIA y privacidad** | — | Sistema automatizado, límites, que no sustituye asesoría jurídica, fecha de actualización |

---

## Paso 4 · Robustez (criterio 7.3)

| Entrada | Debe ocurrir |
|---|---|
| Enviar vacío | El botón no envía |
| Pegar más de 4 000 caracteres | Límite con contador y aviso |
| Emojis y caracteres especiales | Responde sin error |
| Apagar `npm start` y preguntar | Aviso de conexión, sin pantalla en blanco |
| Imagen de más de 4 MB | Mensaje claro |

---

## Paso 5 · Accesibilidad y móvil (criterios 4.2 y 4.3)

- Abre ARIA en el **teléfono** con la URL publicada y repite 2 preguntas.
- Recorre la página solo con la tecla **Tab**.
- Cambia a **modo oscuro** (menú de la cuenta → Tema).

---

## Paso 6 · Lo que depende del equipo

| Criterio | Acción | Evidencia |
|---|---|---|
| **4.4** SUS | 5 personas externas usan ARIA y responden **Menú de la cuenta → Encuesta de satisfacción (SUS)** | Media ≥ 80 en «Resultados del equipo» |
| **7.1** Disponibilidad | Publicar en **Vercel** (`GUIA_DESPLIEGUE.md`), con claves nuevas | URL pública |
| **8.2** Repositorio | Subir a **GitHub** con commits por etapa (sin `.env`) | Historial de commits |
| **8.3** Reproducibilidad | Un compañero sigue el README en otro ordenador | Funciona sin ayuda |
| **10.1–10.2** | Completar los **[pend.]** del informe con los resultados de los pasos 1, 2 y 6 | Informe sin pendientes |
| **10.3** Demostración | Ensayar con `DEMO/GUION_DEMO.md` (10 minutos) | Demostración fluida |

---

## Riesgos conocidos

- **2.3 Cobertura del corpus:** la rúbrica pide 13 documentos para Excelente; la Biblioteca tiene 21 (8 de Argentina y 13 de otros 5 países), con su preprocesamiento documentado. Verifica con `npm run biblioteca` que todos estén listos; si alguno no se pudo descargar, guárdalo a mano en `corpus/` (el error indica el nombre).
- **7.2 Tiempo de respuesta:** con los planes gratuitos lo realista es una media de 10 s o menos (nivel Satisfactorio). Durante la evaluación, espacia las preguntas (unos 30 s) para no agotar el límite por minuto.
