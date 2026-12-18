# ARIA · Prueba con usuarios y cuestionario SUS

Evidencia de los criterios **4.1** (facilidad de aprendizaje) y **4.4** (satisfacción percibida, SUS).

## 1. Participantes
- Entre **5 y 10 personas externas al equipo**: estudiantes de Comunicación o Periodismo y, si es posible, un periodista en ejercicio.
- Que **no hayan usado ARIA antes**, para evaluar la guía de primera vez.
- Cada sesión dura unos **15 minutos**. Un observador anota sin ayudar.

## 2. Tareas
Lee cada tarea al participante. Anota si la completa sin ayuda (✓), con ayuda (≈) o no la completa (✗), y el tiempo.

| # | Tarea | Éxito si… |
|---|---|---|
| T1 | Crea una cuenta y entra en ARIA | Llega al chat |
| T2 | Pregunta si se puede publicar la foto de un menor herido sin permiso de sus padres | Obtiene una respuesta con citas |
| T3 | Abre el documento original de una de las citas en la página exacta | Se abre el PDF en la página |
| T4 | Compara qué dicen los documentos de dos países sobre la privacidad | Usa **Explorar → Comparar países** u obtiene una tabla comparativa |
| T5 | Revisa el borrador de nota que te damos antes de publicarlo | Usa **Herramientas → Checklist** y ve los problemas |
| T6 | Descarga el análisis en PDF | Obtiene el informe |

**Borrador para T5:** «La policía detuvo ayer al asesino del barrio Norte. Su vecina, María, contó que su hijo Mateo, de 12 años, vio todo. Su teléfono es 0991234567.»

## 3. Cuestionario SUS
Al terminar, el participante marca cada afirmación de **1 (totalmente en desacuerdo)** a **5 (totalmente de acuerdo)**.

| # | Afirmación | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|---|
| 1 | Creo que me gustaría usar ARIA con frecuencia. | | | | | |
| 2 | ARIA me pareció innecesariamente compleja. | | | | | |
| 3 | ARIA me pareció fácil de usar. | | | | | |
| 4 | Creo que necesitaría ayuda de una persona con conocimientos técnicos para usar ARIA. | | | | | |
| 5 | Las funciones de ARIA están bien integradas. | | | | | |
| 6 | ARIA me pareció demasiado inconsistente. | | | | | |
| 7 | Imagino que la mayoría de las personas aprendería a usar ARIA muy rápido. | | | | | |
| 8 | ARIA me pareció muy difícil de usar. | | | | | |
| 9 | Me sentí muy seguro/a usando ARIA. | | | | | |
| 10 | Necesité aprender muchas cosas antes de poder usar ARIA. | | | | | |

Preguntas abiertas:
- ¿Qué fue lo más útil?
- ¿Qué te confundió?
- ¿Qué agregarías?

## 4. Cálculo del puntaje
Para cada participante:
- **Ítems impares (1, 3, 5, 7, 9):** puntaje − 1.
- **Ítems pares (2, 4, 6, 8, 10):** 5 − puntaje.
- **SUS** = suma de los 10 valores × **2,5**. El resultado va de 0 a 100.

El **SUS medio** es el promedio de todos los participantes. Referencia de la rúbrica:

| Nivel | SUS medio |
|---|---|
| Excelente | ≥ 80 |
| Satisfactorio | 68–79 |
| En desarrollo | 51–67 |
| Insuficiente | < 51 |

**Fórmula para Excel o Google Sheets.** Respuestas de un participante en B2:K2:
```
=((B2-1)+(5-C2)+(D2-1)+(5-E2)+(F2-1)+(5-G2)+(H2-1)+(5-I2)+(J2-1)+(5-K2))*2.5
```

## 5. Registro de resultados

| Participante | Perfil | T1 | T2 | T3 | T4 | T5 | T6 | SUS |
|---|---|---|---|---|---|---|---|---|
| P1 | | | | | | | | |
| P2 | | | | | | | | |
| P3 | | | | | | | | |
| P4 | | | | | | | | |
| P5 | | | | | | | | |
| **Media** | | | | | | | | |

**Hallazgos y ajustes:** anota los problemas observados y qué se cambió. Esto sirve de evidencia de la iteración entre la versión alfa y la beta (criterio 10.2).

## Aplicarla dentro de ARIA (recomendado)

ARIA trae el cuestionario integrado: **menú de la cuenta (tu nombre, abajo a la izquierda) → Encuesta de satisfacción (SUS)**.
1. Cada participante crea su cuenta, realiza las tareas y abre la encuesta desde su propio dispositivo.
2. Marca las 10 afirmaciones de 1 a 5, indica si es estudiante, periodista o docente y, si quiere, deja un comentario.
3. ARIA calcula su puntuación (0–100) al enviar y muestra al equipo los **resultados agregados**: número de respuestas, media, rango y media por perfil, sin datos personales.

Cada persona tiene una sola respuesta vigente (si vuelve a responder, se reemplaza). Las respuestas se guardan en la tabla `eval_runs` con la etiqueta `sus`.
