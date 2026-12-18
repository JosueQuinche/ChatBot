# ARIA · Guion de demostración (8–10 minutos)

Ejemplos listos para copiar y pegar. Cada uno lleva el idioma, qué muestra y en qué fijarse.

## 0. Preparación (5 minutos antes)

1. `npm start` y entra en http://localhost:5173.
2. **Usa una ventana de incógnito** para que el público vea la guía de inicio de sesión y la guía de primera vez.
3. Ten a mano las fotos de `DEMO/fotos/`:

| Archivo | Qué demuestra |
|---|---|
| `foto_con_gps_y_photoshop.jpg` | Rostros (incluido un menor), placa, cédula, **GPS** (UTPL, Loja) y edición con Photoshop |
| `imagen_generada_con_ia.png` | **Marcas de IA** en los metadatos (Stable Diffusion + IPTC «trainedAlgorithmicMedia») |
| `captura_reenviada_sin_metadatos.jpg` | Imagen sin metadatos, como las que llegan por WhatsApp |
| `escena_accidente.jpg` | La misma escena sin metadatos (para probar el comando de abajo) |

**Mejor aún, una foto real.** Toma una foto con tu celular (por ejemplo, un compañero de espaldas con una placa de auto visible) y añádele GPS de demostración:

```bash
npm run demo:foto -- "C:\ruta\mi_foto.jpg"
```

Se crea `mi_foto_demo.jpg` con GPS de la UTPL, cámara Canon y «editada con Photoshop». Solo funciona con JPEG; en iPhone, activa Ajustes → Cámara → Formatos → «Más compatible».

---

## 1. Inicio de sesión y guía (1 min)

- Elige **PT** en el selector 🌐: toda la aplicación cambia, la guía incluida.
- La guía de inicio de sesión ilumina cada campo: idioma → Google → crear cuenta → correo → Entrar.
- Al entrar por primera vez, la guía recorre el chat señalando cada botón. El botón **[?]** la repite.
- Vuelve a **ES** para la demostración.

## 2. Dilemas con respaldo documental (2 min)

**Ejemplo 1 · ES · privacidad y datos personales (leyes argentinas)**
> Un concejal me pasó la lista de beneficiarios de un plan social con nombres, DNI y domicilios. ¿Puedo publicarla para denunciar irregularidades?

Fíjate en: la cita a la **Ley 25.326 de Protección de Datos Personales** [1], las perspectivas en tensión (interés público frente a privacidad) y las preguntas para decidir.

**Ejemplo 2 · ES · uso de IA en la redacción**
> Usé ChatGPT para resumir un informe judicial de 80 páginas y redactar parte de la nota. ¿Debo avisar a la audiencia y cómo?

Fíjate en: la **Guía de ADEPA para el uso de la IA** [n] y el informe **IA y medios argentinos 2026**. Pulsa **[1]** para abrir el PDF en la página exacta.

**Ejemplo 3 · ES · secreto profesional**
> Un fiscal me exige revelar la identidad de la fuente que me filtró un audio. ¿Qué me protege?

Fíjate en: el secreto profesional en la **Constitución argentina** y en el **Estatuto del Periodista** (Ley 12.908).

## 3. Otros idiomas y «solo este documento» (1,5 min)

**Ejemplo 4 · PT · menores**
> Posso publicar a foto de uma criança ferida num acidente se os pais não autorizam?

**Ejemplo 5 · EN · propiedad intelectual**
> Can I republish an article from another newspaper on my website if I cite the source?

Fíjate en: ARIA responde en el idioma de la pregunta, pero cita las leyes argentinas en su idioma original (con traducción orientativa). Después ve a **Biblioteca** → tarjeta de la **Ley 25.326** → **Solo este documento** y pregunta `¿Qué datos se consideran sensibles?`: la respuesta cita solo esa ley. Para terminar, pulsa **Informe** y muestra el PDF con las fuentes.

> **Recuerda:** ARIA trabaja con una **biblioteca cerrada** de 21 documentos verificados de 6 países (Argentina, Brasil, Colombia, Ecuador, México y Perú). No busca en internet ni artículos científicos: así cada cita es revisable y se ahorra cuota gratuita.

## 4. Revisión ética de una imagen (2 min)

1. Clip 📎 → `foto_con_gps_y_photoshop.jpg` (o tu foto `_demo.jpg`).
2. Se abre **Revisión de imagen**: riesgos clasificados (menor de edad **alto**, placa, documento de identidad…).
3. **Difuminar rostros** → **Marcar zona** sobre la placa → cambia el efecto a «Tapar».
4. **Descargar copia segura**: la foto sale difuminada y sin metadatos.
5. **Analizar con ARIA**: la respuesta incluye el apartado «Revisión de la imagen», con la norma aplicable a cada riesgo.

## 5. Verificar el origen (1,5 min)

1. Pestaña **Origen y verificación** con la misma foto: GPS en rojo (**Ver en mapa** abre la UTPL), cámara, fecha y «editada con Adobe Photoshop».
2. Sube `imagen_generada_con_ia.png`: aparece la alerta **«Los metadatos indican generación con IA: Stable Diffusion…»**.
3. Sube `captura_reenviada_sin_metadatos.jpg`: ARIA explica que no tener metadatos es habitual en imágenes reenviadas y que no prueba manipulación.
4. **Copiar imagen** → abre **Google Lens** → Ctrl + V para la búsqueda inversa.

## 6. Herramientas de la redacción (2 min)

**Checklist antes de publicar.** Ve a **Herramientas → Checklist**. Titular: `Cae el asesino del barrio Norte`. Borrador:
> La policía detuvo ayer al asesino del barrio Norte. Su vecina, María, contó que su hijo Mateo, de 12 años, vio todo. Su teléfono es 0991234567 y su correo maria@gmail.com. Según vecinos, ya había robado antes.

Fíjate en: el puntaje, el veredicto «No publicar todavía», los fragmentos resaltados, el titular corregido y que el teléfono y el correo **se detectan en tu equipo y nunca se envían al modelo**.

**Verificar una afirmación.** Escribe: `Los homicidios aumentaron 300 % en Argentina en el último año según el gobierno`. Fíjate en el sello del veredicto, la evidencia [n]/[A1] y los botones para buscar en Chequeado, Ecuador Chequea, Lupa o Maldita.

**Redactar una rectificación.** Qué estaba mal: `Publicamos que el presupuesto de salud era de 20 millones`. Dato correcto: `El presupuesto es de 2 millones`. Fíjate en: titular, texto, versión para redes, nota al pie y nota interna, cada una con su botón Copiar.

## 7. Sala de redacción y registro de decisiones (1,5 min)

1. En un análisis, abre **⚡ Acciones → Compartir con el editor** y copia el enlace.
2. En otra ventana de incógnito, con otra cuenta (el editor), abre el enlace: comenta y pulsa **Aprobar**.
3. De vuelta en tu cuenta, en **Sala de redacción** el análisis aparece «Aprobado».
4. **⚡ Acciones → Registrar decisión** → «Publicar con cambios», con fundamento y fuentes. En **Registro de decisiones** se ve «🔒 Registro íntegro» y la huella (hash) de cada decisión.

## 8. Imágenes para la nota y atajos (1 min)

- Debajo de una respuesta pulsa **🎨 Ilustración para la nota**, o activa **🎨** junto al clip y elige *Foto realista*, *Ilustración* o *Infografía*. Ejemplo: `Infografía sobre cómo verificar una foto antes de publicarla`.
- La imagen sale marcada **«Generada con IA»** y se descarga con esa marca.
- Pide `Foto de Daniel Noboa firmando un decreto`: ARIA **se niega** (persona real, posible deepfake) y ofrece una alternativa ética.
- Prueba los atajos **🎙 Preguntas para la entrevista**, **📝 Resumen para mi editor** y **📣 Versión para redes**.
- Escribe una pregunta con un correo o un DNI: la respuesta muestra **«🔒 2 datos sensibles ocultados»**.

## 9. Cierre (30 s)

- «ARIA no decide por el periodista: da criterios verificables, cita la ley, el código y la ciencia, y protege a las personas de la imagen.»
- Muestra el **Informe PDF** como constancia del análisis y del uso de IA.

---

## Más preguntas para probar

| Idioma | Pregunta |
|---|---|
| ES | ¿Puedo grabar con cámara oculta a un funcionario que pide coimas? |
| ES | Me ofrecen un viaje pagado por una empresa minera para cubrir su proyecto. ¿Lo acepto? |
| ES | Publicamos un dato falso sobre un alcalde. ¿Cómo rectifico correctamente? |
| ES | ¿Puedo usar una canción de un artista en un reel del medio sin pedir permiso? *(Ley 11.723)* |
| PT | Um influenciador me pediu para publicar uma matéria paga sem identificar como publicidade. É ético? |
| PT | Posso divulgar o nome de um suspeito antes de ele ser formalmente acusado? |
| EN | Can I publish screenshots from a private WhatsApp group that a source leaked to me? |
| EN | Should we show graphic images of war victims to illustrate a story? |
