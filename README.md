# Informes automatizados con IA

> **Cambio de proveedor (10 dic 2026, por indicación del responsable).** El análisis lo hace **OpenAI** (`gpt-4o-mini`, Chat Completions, credencial *OpenAI* ya creada en n8n) en lugar de Claude, y los emails salen por **Brevo** (credencial SMTP *BREVO HORECARENTABLE* ya creada en n8n, `smtp-relay.brevo.com:587`); no se usa ningún otro SMTP. En la revisión se corrigió además un error real: el adjunto del PDF estaba dentro de `options` del nodo de email, donde n8n lo ignora, así que los informes habrían llegado **sin PDF**; ahora `attachments: 'pdf'` es un parámetro propio del nodo. Detalle en `docs/guia-configuracion-uso.md` (§3 y §6).

Sistema de informes recurrentes por cliente: recoge datos, calcula variaciones, redacta el análisis con OpenAI, lo valida y genera un PDF listo para enviar. Suscripción de **249 €/mes**.

## Estado real

| | Estado |
|---|---|
| Código del flujo (cálculo, prompt, validación, maquetación) | ✅ Hecho y probado: 16 pruebas superadas |
| Flujo n8n (15 nodos de proceso, 3 notas + flujo de alertas) | ✅ Estructura validada · ✅ código de cada nodo ejecutado en un simulador · ⚠️ **no importado todavía en un n8n real** |
| PDFs de ejemplo (3 clientes) | ✅ Generados y verificados · el análisis lo redacté yo con el mismo esquema, **no vino de la API** |
| Llamada real a OpenAI, Gotenberg y envío con Brevo | ⚠️ **Sin probar** (no hay acceso desde este entorno) |
| Documentación, propuesta, portada y 4 imágenes | ✅ Hechas |
| Datos de cliente | ⚠️ Todos **ficticios** (marcados en cada PDF) |

Lo pendiente está detallado en `docs/plan-pruebas.md`, secciones 2 y 3.

## Qué pide el planteamiento y dónde está

| Planteamiento | Entregable |
|---|---|
| **Fase 1** · Flujo en n8n con programación recurrente por cliente y datos de entrada estructurados | `n8n/workflow-informes-ia.json` · formato de datos en `docs/guia-configuracion-uso.md` §4.1 |
| **Fase 2** · Prompts estructurados, resumen ejecutivo, conclusiones y recomendaciones, PDF profesional | `src/lib_prompt.js` · `docs/prompt-openai.md` · `src/lib_render.js` · `salida/pdf/` |
| **Fase 3** · Guía de configuración y uso (alta de cliente, ajustar fuentes, lanzar reporte) | `salida/docs/guia-configuracion-uso.pdf` |
| **Fase 3** · Portada y 4 imágenes de muestra | `salida/img/portada.png` · `muestra-1` a `muestra-4` |
| **Fase 3** · Propuesta comercial de 249 €/mes | `salida/docs/propuesta-comercial.pdf` |
| **Fase 4** · Simulaciones con varios clientes: formato PDF, ausencia de errores de la IA, entrega | `scripts/pruebas_ciclo.js` · `salida/docs/plan-pruebas.pdf` |
| **Primer entregable** · Flujo con datos de ejemplo → borrador con OpenAI → PDF de prueba | `node scripts/generar_pdfs.js` (o `--api` con tu clave) |
| **Prueba de 7 días** con 3-5 agencias | `docs/plan-pruebas.md` §5 · propuesta comercial |
| Demo en vídeo (mencionada en el margen de revisión) | `docs/guion-demo-video.md` |

**Tiempos medidos:** maquetar y generar cada PDF tarda entre 0,1 y 0,4 s en local. A eso se suma la llamada a OpenAI, que no se ha podido medir aquí.

## Diferencial y monetización

**Qué lo diferencia de «pedirle un informe a una IA»:**
1. **La IA redacta, el código calcula.** Las variaciones se calculan fuera del modelo, así que no inventa porcentajes.
2. **Nada sale sin validar.** Se bloquean las respuestas rotas o con indicadores inventados, y se señalan las cifras que no figuran en los datos.
3. **Modo revisión.** Los primeros ciclos llegan solo al responsable, que decide cuándo enviar al cliente.
4. **Aislamiento de fallos.** Si un cliente falla, los demás se generan y se avisa del motivo.
5. **Horizontal.** Un mismo formato de datos sirve para marketing, gestorías y consultoras (los 3 ejemplos lo demuestran).

**Economía.** El coste de IA estimado es de unos 0,001 USD por informe con `gpt-4o-mini` (verificar tarifa en <https://platform.openai.com/docs/pricing>): menos de 0,10 USD al mes por suscripción de 10 clientes. El coste real es el tiempo de alta y soporte de cada agencia, no la IA. Para el cliente, la suscripción compensa a partir de 7 clientes con los supuestos de ejemplo de la propuesta.

**Ideas para crecer** (no incluidas, por decidir): personalización de logotipo y colores, paquetes con más clientes, cuota de alta, descuento anual.

## Decisiones que te tocan a ti

- **Alcance de la suscripción.** El planteamiento solo fija el precio. Puse «hasta 10 clientes» como propuesta; cámbialo en `src/datos/oferta.json` y regenera (`node scripts/build_imagenes.js && python3 -I scripts/build_docs.py`).
- **Contacto.** La propuesta muestra `[tu email o web]`: sustitúyelo en `oferta.json`.
- **Licencia de n8n.** El modelo (el cliente solo recibe PDFs) es el permitido, pero al venderse como suscripción conviene confirmarlo con n8n antes de lanzar. Detalle y fuente en la guía, §8.
- **Fuentes de datos reales.** El planteamiento deja libertad a IT: el nodo de datos es un marcador para tu fuente.
- **No exploré la librería de plantillas de n8n** que sugiere el planteamiento: el flujo está construido desde cero.

## Cómo ejecutarlo

```bash
node scripts/generar_pdfs.js            # 3 PDFs de ejemplo en salida/pdf/
node scripts/validar_pdfs.js            # comprobaciones sobre los PDF
node scripts/simular_flujo.js           # ejecuta el código real de los nodos del flujo
node scripts/pruebas_ciclo.js           # 16 escenarios, incluidos fallos provocados
node scripts/validar_workflow.js        # estructura de los flujos n8n
OPENAI_API_KEY=... node scripts/generar_pdfs.js --api   # con Claude real
node scripts/build_workflow.js          # regenera los JSON de n8n tras tocar src/
```

Requiere Node 18+, Playwright con Chromium y las herramientas `pdfinfo`/`pdftotext` de Poppler. Los documentos en PDF se generan con `python3 -I scripts/build_docs.py` (módulo `markdown`).

## Estructura

```
n8n/       workflows importables
src/       código compartido (lib_*.js) · datos de ejemplo · análisis de muestra
scripts/   generación, simulación, pruebas y construcción
docs/      fuentes Markdown de la documentación
salida/    pdf/ (informes) · img/ (portada y muestras) · docs/ (guía, propuesta, plan de pruebas…)
```
