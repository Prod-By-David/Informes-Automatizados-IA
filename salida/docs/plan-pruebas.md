# Fase 4 · Plan de pruebas del ciclo recurrente

**Objetivo.** Comprobar, con ejecuciones completas y datos de prueba de varios clientes, que el sistema es estable, que el PDF tiene el formato correcto, que no hay errores de la IA sin detectar y que la entrega funciona, antes de comercializarlo.

## 1. Qué se ha probado ya (entorno simulado)

El código real de cada nodo del flujo se ejecuta en un entorno que imita n8n (`scripts/lib_simulador.js`). Cada escenario rompe a propósito **un solo cliente** y comprueba que los otros dos siguen generándose.

| ID | Prueba | Resultado | Detalle |
|---|---|---|---|
| F01 | Ciclo normal con 3 clientes | ✅ Superada | sonrisa:PDF tienda:PDF gestoria:PDF |
| F02 | OpenAI envuelve el JSON en ```json y añade texto | ✅ Superada | sonrisa:PDF tienda:PDF gestoria:PDF |
| F03 | OpenAI devuelve JSON truncado | ✅ Superada | sonrisa:PDF tienda:aviso gestoria:PDF |
| F04 | OpenAI inventa un KPI que no existe | ✅ Superada | sonrisa:PDF tienda:aviso gestoria:PDF |
| F05 | OpenAI se sale del esquema (3 recomendaciones → 1) | ✅ Superada | sonrisa:PDF tienda:aviso gestoria:PDF |
| F06 | OpenAI cita una cifra que no está en los datos | ✅ Superada | sonrisa:PDF tienda:PDF gestoria:PDF |
| F07 | API de OpenAI caída (error 500) | ✅ Superada | sonrisa:PDF tienda:aviso gestoria:PDF |
| F08 | Respuesta cortada por max_tokens | ✅ Superada | sonrisa:PDF tienda:aviso gestoria:PDF |
| F09 | Datos de entrada incoherentes (suma de canales ≠ KPI) | ✅ Superada | sonrisa:PDF tienda:PDF gestoria:PDF |
| F10 | Datos mínimos: cliente sin canales ni serie temporal | ✅ Superada | sonrisa:PDF tienda:PDF gestoria:PDF |
| F11 | Intento de inyección de prompt en las notas del equipo | ✅ Superada | sonrisa:PDF tienda:PDF gestoria:PDF |
| F12 | Modo «cliente»: el PDF va al email del cliente, sin avisos internos | ✅ Superada | sonrisa:PDF tienda:PDF gestoria:PDF |
| M01 | HTML/JS inyectado en el texto de OpenAI queda escapado en el informe | ✅ Superada |  |
| M02 | Caso extremo (8 KPI, 8 canales, textos al límite): no se pierde texto y el pie sale en cada página | ✅ Superada | 4 págs · 4 pies · 0 textos perdidos |
| M03 | Caso extremo con fuente de reserva (sin Inter): no se pierde texto y el pie sale en cada página | ✅ Superada | 4 págs · 4 pies · 0 textos perdidos |
| M04 | Los 3 clientes con fuente de reserva: ≤ 4 páginas, sin pérdida de texto | ✅ Superada | sonrisa:3p tienda:3p gestoria:3p |

**16 de 16 pruebas superadas.** En el detalle, «PDF» indica que ese cliente generó su informe y «aviso» que el sistema lo bloqueó y avisó al responsable.

**Cómo repetirlas:** `node scripts/pruebas_ciclo.js` (≈ 1 minuto). Además, `node scripts/validar_pdfs.js` comprueba cada PDF (páginas, tamaño, fuentes incrustadas, presencia de todos los KPI, hallazgos y recomendaciones, ausencia de `undefined`/`NaN`/`null`) y `node scripts/validar_workflow.js` valida la estructura de los flujos.

## 2. Lo que NO se ha podido probar aquí

Esta parte es la que falta para dar el sistema por validado. Debe hacerse en tu instalación real.

| Prueba | Por qué falta | Cómo hacerla |
|---|---|---|
| Importar los flujos en n8n | No hay una instancia de n8n en este entorno | Guía, sección 3 |
| Llamada real a la API de OpenAI | Sin clave de API ni red hacia la API | `OPENAI_API_KEY=... node scripts/generar_pdfs.js --api` o el flujo en n8n |
| Conversión real con Gotenberg | No hay contenedor Gotenberg | Primera ejecución en n8n |
| Envío real con Brevo | Sin remitente verificado en Brevo | Primera ejecución en n8n |
| Fuentes de datos reales | Los datos de ejemplo son ficticios | Sustituir el nodo de datos |

El análisis de los PDF de ejemplo lo redacté yo (la IA) en esta conversación siguiendo el mismo esquema y prompt, pero **no pasó por la API ni por n8n**. Con OpenAI real el texto variará: por eso la validación y el modo revisión existen.

## 3. Pruebas en tu entorno real (rellena al ejecutarlas)

Ejecuta el ciclo con **al menos 3 clientes** y anota:

| Comprobación | Criterio de éxito | Resultado |
|---|---|---|
| Importación y credenciales | Sin errores; credenciales asignadas | |
| Ejecución completa, 3 clientes | 3 emails `[REVISIÓN]` con PDF | |
| Tiempo total del ciclo | Anota los minutos totales | |
| Respuesta real de OpenAI | Pasa la validación en los 3 clientes | |
| Cifras | 2-3 cifras de cada PDF coinciden con la fuente | |
| Formato del PDF | A4, 2-4 páginas, sin cortes ni solapes | |
| Fallo provocado (clave incorrecta en un cliente) | Llega el aviso; los demás clientes se generan | |
| Ciclo repetido 3 veces (3 meses o 3 lanzamientos) | Resultados estables, sin errores nuevos | |

## 4. Criterio para dar el sistema por listo

- Las 8 comprobaciones anteriores en verde.
- Cero informes con cifras incorrectas sin señalar en 3 ciclos seguidos.
- El responsable invierte menos de 15 minutos de revisión por informe.

## 5. Piloto de 7 días con agencias

Según el planteamiento: ofrecer a **3-5 agencias o negocios** una prueba gratuita de 7 días con **1 o 2 de sus clientes reales**.

| Qué medir | Cómo |
|---|---|
| Tiempo manual actual por informe | Se lo preguntas a la agencia antes de empezar |
| Tiempo de revisión con el sistema | La agencia lo anota por informe |
| Correcciones necesarias | Nº de cambios que hizo antes de enviar |
| Satisfacción del cliente final | Pregunta corta tras recibir el informe |
| ¿Activaría la suscripción? | Sí / No / Con cambios, y por qué |

**Decisión tras el piloto:** si menos de 2 de cada 5 agencias lo activarían, revisa el mensaje comercial o el producto antes de invertir más.

## 6. Margen de revisión final (2 días)

Tras terminar las fases, dedica 2 días a: repetir el ciclo completo, comprobar la fiabilidad de las ejecuciones recurrentes y revisar los materiales comerciales. El guion de la demo en vídeo está en `docs/guion-demo-video.md`.
