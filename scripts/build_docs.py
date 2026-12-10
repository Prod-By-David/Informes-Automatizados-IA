#!/usr/bin/env python3
"""Convierte los documentos Markdown de docs/ en PDF (salida/docs/).

- Sustituye las condiciones de la oferta ({{precio_mes}}, etc.) desde src/datos/oferta.json.
- Inserta en el plan de pruebas la tabla de resultados reales (salida/resultados_pruebas.json).
"""
import html
import json
import re
from pathlib import Path

import markdown
from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parent.parent
DOCS = RAIZ / "docs"
SALIDA = RAIZ / "salida" / "docs"
SALIDA.mkdir(parents=True, exist_ok=True)

oferta = json.loads((RAIZ / "src/datos/oferta.json").read_text(encoding="utf-8"))


def sustituir(texto: str) -> str:
    for k, v in oferta.items():
        texto = texto.replace("{{" + k + "}}", str(v))
    restos = re.findall(r"\{\{[^}]+\}\}", texto)
    if restos:
        raise SystemExit(f"Marcadores sin resolver: {restos}")
    return texto


def tabla_resultados() -> str:
    ruta = RAIZ / "salida" / "resultados_pruebas.json"
    if not ruta.exists():
        return "_Ejecuta `node scripts/pruebas_ciclo.js` para generar los resultados._"
    filas = json.loads(ruta.read_text(encoding="utf-8"))
    out = ["| ID | Prueba | Resultado | Detalle |", "|---|---|---|---|"]
    for f in filas:
        detalle = (f.get("detalle") or "").replace("|", "/")
        out.append(f"| {f['id']} | {f['nombre']} | {'✅ Superada' if f['ok'] else '❌ Falla'} | {detalle} |")
    ok = sum(1 for f in filas if f["ok"])
    out.append("")
    out.append(f"**{ok} de {len(filas)} pruebas superadas.** "
               "En el detalle, «PDF» indica que ese cliente generó su informe y «aviso» que el sistema lo bloqueó y avisó al responsable.")
    return "\n".join(out)


CSS = """
@page { size: A4; }
* { box-sizing: border-box; }
body { font-family: 'Inter','Helvetica Neue',Arial,'Liberation Sans',sans-serif; color:#191919; font-size:10pt; line-height:1.5; }
h1 { font-size:24pt; line-height:1.15; color:#0e3d7e; margin:0 0 6px; letter-spacing:-.01em; }
h2 { font-size:14pt; color:#0e3d7e; margin:22px 0 8px; padding-bottom:4px; border-bottom:2px solid #dce8f7; break-after:avoid; }
h3 { font-size:11.5pt; color:#257de0; margin:16px 0 6px; break-after:avoid; }
h1 + h3 { font-size:13pt; color:#4a4f57; font-weight:500; margin-top:0; }
p { margin:6px 0; }
ul, ol { margin:6px 0 6px 20px; padding:0; break-inside:avoid; }
li { margin:3px 0; }
a { color:#257de0; }
code { font-family:'DejaVu Sans Mono','Liberation Mono',monospace; font-size:8.6pt; background:#eef1f5; padding:1px 4px; border-radius:3px; }
pre { background:#f5f7fa; border:1px solid #e3e6ea; border-radius:6px; padding:9px 11px; overflow:hidden; break-inside:avoid; }
pre code { background:none; padding:0; font-size:8.2pt; line-height:1.4; white-space:pre-wrap; word-break:break-word; }
table { width:100%; border-collapse:collapse; margin:8px 0 12px; font-size:9pt; break-inside:auto; }
th { background:#0e3d7e; color:#fff; text-align:left; padding:5px 8px; font-weight:600; }
th code { background:rgba(255,255,255,.2); color:#fff; }
td { padding:5px 8px; border-bottom:1px solid #e3e6ea; vertical-align:top; }
tr { break-inside:avoid; }
tr:nth-child(even) td { background:#f8f9fb; }
blockquote { margin:10px 0; padding:9px 14px; background:#fff6e5; border-left:4px solid #f0a020; border-radius:0 6px 6px 0; break-inside:avoid; }
blockquote p { margin:2px 0; }
img { max-width:88%; border-radius:8px; border:1px solid #e3e6ea; margin:8px 0 2px; break-inside:avoid; }
em { color:#5b6068; }
hr { border:none; border-top:1px solid #e3e6ea; margin:14px 0; }
"""

PIE = ("<div style=\"font-size:7.5pt;color:#8a9099;width:100%;text-align:center;font-family:Arial,sans-serif;\">"
       "{titulo} · página <span class=\"pageNumber\"></span> de <span class=\"totalPages\"></span></div>")


def a_html(md_texto: str, titulo: str) -> str:
    md_texto = md_texto.replace("- [ ] ", "- ☐ ")
    cuerpo = markdown.markdown(md_texto, extensions=["tables", "fenced_code", "sane_lists"])
    cuerpo = cuerpo.replace("../salida/img/", "../img/")
    return ("<!doctype html><html lang='es'><head><meta charset='utf-8'><title>" + html.escape(titulo)
            + "</title><style>" + CSS + "</style></head><body>" + cuerpo + "</body></html>")


documentos = [
    ("guia-configuracion-uso", "Guía de configuración y uso", True),
    ("propuesta-comercial", "Propuesta comercial", True),
    ("plan-pruebas", "Plan de pruebas", True),
    ("guion-demo-video", "Guion de la demo en vídeo", True),
    ("prompt-openai", "Prompt de OpenAI", True),
]

with sync_playwright() as p:
    nav = p.chromium.launch()
    for nombre, titulo, a_pdf in documentos:
        texto = (DOCS / f"{nombre}.md").read_text(encoding="utf-8")
        texto = sustituir(texto)
        if "<!--RESULTADOS-->" in texto:
            texto = texto.replace("<!--RESULTADOS-->", tabla_resultados())
        (SALIDA / f"{nombre}.md").write_text(texto, encoding="utf-8")
        ruta_html = SALIDA / f"{nombre}.html"
        ruta_html.write_text(a_html(texto, titulo), encoding="utf-8")
        if a_pdf:
            pag = nav.new_page()
            pag.goto(ruta_html.as_uri(), wait_until="load")
            pag.pdf(path=str(SALIDA / f"{nombre}.pdf"), format="A4", print_background=True,
                    margin={"top": "16mm", "bottom": "18mm", "left": "16mm", "right": "16mm"},
                    display_header_footer=True, header_template="<span></span>",
                    footer_template=PIE.format(titulo=html.escape(titulo)))
            pag.close()
        ruta_html.unlink()
        print(f"✓ {nombre}.pdf")
    nav.close()
