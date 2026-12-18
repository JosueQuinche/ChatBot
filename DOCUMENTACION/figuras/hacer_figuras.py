"""Figuras del informe de ARIA (colores institucionales del documento LaTeX)."""
import sys
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch
from matplotlib import font_manager

OUT = sys.argv[1]
for f in font_manager.findSystemFonts():
    if "Lato" in f:
        font_manager.fontManager.addfont(f)
plt.rcParams.update({"font.family": "Lato", "font.size": 11, "savefig.dpi": 220, "savefig.bbox": "tight", "savefig.pad_inches": 0.15})

AZUL = "#00529B"
VERDE = "#006E3C"
AMBAR = "#C47800"
ROJO = "#AA0000"
GRIS = "#F0F3F7"
TEXTO = "#1F2733"
SUAVE = "#5B6675"


def caja(ax, x, y, w, h, titulo, cuerpo="", borde=AZUL, fondo=GRIS, tsize=12, bsize=10, titulo_color=None):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.012,rounding_size=0.018", lw=1.6, ec=borde, fc=fondo))
    if cuerpo:
        ax.text(x + w / 2, y + h - 0.045, titulo, ha="center", va="top", fontsize=tsize, fontweight="bold", color=titulo_color or borde)
        ax.text(x + w / 2, y + h - 0.045 - 0.055, cuerpo, ha="center", va="top", fontsize=bsize, color=TEXTO, linespacing=1.45)
    else:
        ax.text(x + w / 2, y + h / 2, titulo, ha="center", va="center", fontsize=tsize, fontweight="bold", color=titulo_color or borde)


def flecha(ax, a, b, color=AZUL, estilo="-|>", lw=1.8, ls="-", rad=0.0):
    ax.add_patch(FancyArrowPatch(a, b, arrowstyle=estilo, mutation_scale=16, lw=lw, color=color, linestyle=ls, connectionstyle=f"arc3,rad={rad}"))


def lienzo(w, h):
    fig, ax = plt.subplots(figsize=(w, h))
    ax.set_xlim(-0.02, 1.02)
    ax.set_ylim(-0.02, 1.04)
    ax.axis("off")
    return fig, ax


# ---------------------------------------------------------------- 1. Problema
fig, ax = lienzo(11, 5.6)
caja(ax, 0.01, 0.42, 0.29, 0.50, "Criterios escritos",
     "Códigos deontológicos\nLeyes de comunicación y datos\nGuías sobre uso de IA\nDirectrices de UNICEF, OPS, CIDH\n\nExisten, pero su aplicación\nefectiva es poco estudiada (Porlezza\ny Schapals, 2024)")
caja(ax, 0.70, 0.42, 0.29, 0.50, "Decisión en la redacción",
     "Presión del cierre\nIA generativa en el flujo de trabajo\nFotos de menores y víctimas\nDatos personales y fuentes\n\nSe decide sin consultar\nlos criterios")
caja(ax, 0.355, 0.50, 0.29, 0.42, "Brecha",
     "Textos extensos, dispersos\ny en varios países e idiomas\n\nUso de IA sin comprender cómo\ngenera el contenido (Veenstra\net al., 2025)", borde=ROJO, fondo="#FBEDED", bsize=9.5)
flecha(ax, (0.30, 0.71), (0.355, 0.71), color=ROJO, estilo="-", lw=2, ls=(0, (4, 3)))
flecha(ax, (0.645, 0.71), (0.70, 0.71), color=ROJO, estilo="-", lw=2, ls=(0, (4, 3)))
caja(ax, 0.12, 0.02, 0.76, 0.31, "ARIA acerca los criterios al momento de decidir",
     "Responde con citas al documento y a la página exacta\nDistingue el respaldo documental del análisis general\nPresenta perspectivas en tensión y no decide por la persona",
     borde=VERDE, fondo="#E6F1EB", tsize=13, bsize=10)
flecha(ax, (0.155, 0.42), (0.155, 0.335), color=VERDE)
flecha(ax, (0.845, 0.335), (0.845, 0.42), color=VERDE)
ax.text(0.5, 0.405, "¿Qué dice la norma sobre este caso concreto?", ha="center", fontsize=11, style="italic", color=SUAVE)
fig.savefig(f"{OUT}/fig_problema.png")
plt.close(fig)

# ---------------------------------------------------------------- 2. Preocupaciones
datos = [("Privacidad y confidencialidad", 61.4, 62), ("Seguridad y daño", 51.5, 52), ("Justicia", 40.6, 41), ("Responsabilidad", 30.7, 31)]
fig, ax = plt.subplots(figsize=(10, 4.2))
y = range(len(datos))[::-1]
barras = ax.barh(list(y), [d[1] for d in datos], color=[AZUL, "#2F74B5", "#5E95C8", "#8DB4DA"], height=0.62)
for yi, (et, pct, n) in zip(y, datos):
    ax.text(pct + 1.2, yi, f"{pct:.1f} %  ({n} de 101)", va="center", fontsize=11, color=TEXTO)
ax.set_yticks(list(y))
ax.set_yticklabels([d[0] for d in datos], fontsize=12)
ax.set_xlim(0, 80)
ax.set_xlabel("Porcentaje de los 101 artículos revisados que trata cada tema", fontsize=11, color=SUAVE)
for s in ("top", "right", "left"):
    ax.spines[s].set_visible(False)
ax.spines["bottom"].set_color("#C9D1DB")
ax.tick_params(axis="y", length=0)
ax.tick_params(axis="x", colors=SUAVE)
ax.xaxis.grid(True, color="#E3E8EE", lw=0.8)
ax.set_axisbelow(True)
ax.set_title("Temas éticos más frecuentes en la IA conversacional", loc="left", fontsize=14, fontweight="bold", color=TEXTO, pad=12)
fig.text(0.01, -0.04, "Fuente: Rahsepar Meadi et al. (2025), revisión exploratoria PRISMA-ScR de 101 artículos.", fontsize=9.5, color=SUAVE)
fig.savefig(f"{OUT}/fig_preocupaciones.png")
plt.close(fig)

# ---------------------------------------------------------------- 3. Requisitos
fig, ax = lienzo(11, 5.4)
req = [
    ("Trazabilidad", "Calderón y Herrera (2025)\nZhou et al. (2024)", "Cada afirmación lleva su cita [n];\nel PDF se abre en la página exacta", AZUL, GRIS),
    ("Abstención o\nseñalización", "Al-Shamaileh et al. (2026)\nKhandakar et al. (2024)", "«Mis documentos no contienen…»;\nnivel de respaldo visible", AMBAR, "#FBF2E3"),
    ("Pluralidad de\nperspectivas", "Lamprou et al. (2025)", "Al menos dos lecturas\nen tensión en cada análisis", VERDE, "#E6F1EB"),
    ("Supervisión\nhumana", "Porlezza y Schapals (2024)\nRahsepar Meadi et al. (2025)", "Sin dictámenes; aprobación del\neditor; datos personales ocultos", ROJO, "#FBEDED"),
]
w = 0.215
for i, (nombre, fuente, impl, c, f) in enumerate(req):
    x = 0.015 + i * (w + 0.04)
    ax.text(x + w / 2, 0.86, fuente, ha="center", va="center", fontsize=9.5, color=TEXTO, linespacing=1.4)
    flecha(ax, (x + w / 2, 0.77), (x + w / 2, 0.63), color=c)
    caja(ax, x, 0.40, w, 0.21, nombre, borde=c, fondo=f, tsize=13)
    flecha(ax, (x + w / 2, 0.385), (x + w / 2, 0.25), color=c)
    ax.text(x + w / 2, 0.15, impl, ha="center", va="center", fontsize=9.8, color=TEXTO, linespacing=1.45)
ax.text(0.0, 1.0, "Fuente en la literatura  →  requisito  →  implementación en ARIA", fontsize=10.5, color=SUAVE, fontweight="bold", va="bottom")
fig.savefig(f"{OUT}/fig_requisitos.png")
plt.close(fig)

# ---------------------------------------------------------------- 4. Fases (semanas del semestre)
fases = [
    ("1. Comprensión", 1, 2, AZUL),
    ("2. Requerimientos", 2, 4, AZUL),
    ("3. Arquitectura", 4, 6, AZUL),
    ("4. Desarrollo · iteración 1 (Dify)", 6, 7.5, VERDE),
    ("4. Desarrollo · iteración 2 (código)", 7, 12, VERDE),
    ("5. Pruebas (alfa → beta)", 10, 14, AMBAR),
    ("6. Evaluación", 13, 15, AMBAR),
    ("7. Presentación", 15, 16.5, ROJO),
]
fig, ax = plt.subplots(figsize=(11, 4.6))
for i, (n, a, b, c) in enumerate(fases[::-1]):
    ax.barh(i, b - a, left=a, color=c, height=0.58, alpha=0.92)
ax.set_yticks(range(len(fases)))
ax.set_yticklabels([f[0] for f in fases[::-1]], fontsize=11)
ax.set_xlim(1, 17)
ax.set_xticks(range(1, 17))
ax.set_xticklabels([str(s) for s in range(1, 17)], fontsize=9.5, color=SUAVE)
ax.set_xlabel("Semana del semestre (octubre 2026 – enero 2027)", fontsize=11, color=SUAVE)
for s in ("top", "right", "left"):
    ax.spines[s].set_visible(False)
ax.spines["bottom"].set_color("#C9D1DB")
ax.tick_params(axis="y", length=0)
ax.xaxis.grid(True, color="#E3E8EE", lw=0.8)
ax.set_axisbelow(True)
for x, et in [(7.5, "Versión alfa"), (14, "Versión beta"), (16.5, "Prototipo final")]:
    ax.axvline(x, color=SUAVE, lw=1, ls=(0, (3, 3)))
    ax.text(x, len(fases) - 0.35, et, ha="center", fontsize=9.5, color=SUAVE)
ax.set_title("Distribución de las siete fases", loc="left", fontsize=14, fontweight="bold", color=TEXTO, pad=18)
fig.savefig(f"{OUT}/fig_fases.png")
plt.close(fig)

# ---------------------------------------------------------------- 5. Idiomas
fig, ax = lienzo(11, 5.0)
cols = [
    ("Idioma de la consulta", "Se detecta con palabras funcionales:\nespañol, portugués o inglés.\nSi es ambiguo, se usa el idioma\nde la interfaz.", AZUL, GRIS, "«¿Puedo publicar la foto\nde un menor herido?»"),
    ("Idioma del corpus", "Cada documento conserva su idioma\n(ES, PT, EN). Los embeddings\nmultilingües permiten recuperar\nentre idiomas.", VERDE, "#E6F1EB", "FENAJ (PT) · Carta de París (ES/PT)\nLey Orgánica de Comunicación (ES)"),
    ("Idioma de la respuesta", "Siempre el de la consulta.\nLas citas textuales van en su\nidioma original, con traducción\norientativa si hace falta.", AMBAR, "#FBF2E3", "«…a imagem da criança…»\n[traducción orientativa: …]"),
]
w = 0.30
for i, (t, cuerpo, c, f, ej) in enumerate(cols):
    x = 0.01 + i * (w + 0.045)
    caja(ax, x, 0.36, w, 0.56, t, cuerpo, borde=c, fondo=f, tsize=13, bsize=10.2)
    ax.text(x + w / 2, 0.47, ej, ha="center", va="center", fontsize=9.6, style="italic", color=SUAVE, linespacing=1.4)
    if i < 2:
        flecha(ax, (x + w + 0.005, 0.64), (x + w + 0.04, 0.64), color=TEXTO)
ax.text(0.5, 0.20, "Regla: la norma se cita tal como obliga, en su idioma original; la explicación se adapta a quien pregunta.",
        ha="center", fontsize=11, color=TEXTO, fontweight="bold")
ax.text(0.5, 0.10, "Los artículos científicos (OpenAlex) se buscan primero en el idioma de la consulta; si el resumen está en otro idioma, se traduce y se indica.",
        ha="center", fontsize=9.8, color=SUAVE)
fig.savefig(f"{OUT}/fig_idiomas.png")
plt.close(fig)
print("ok")
