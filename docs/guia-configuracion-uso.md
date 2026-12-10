# Guía de configuración y uso

**Informes automatizados con IA** · sistema de reportes recurrentes por cliente

> **Estado de verificación.** El código de todos los nodos se ha ejecutado y probado en un entorno que simula n8n (16 pruebas superadas) y la estructura del flujo está validada. **Todavía no se ha importado en una instancia real de n8n ni se ha llamado a la API real de OpenAI, a Gotenberg ni a Brevo.** La sección 9 lista lo que debes comprobar en tu primera ejecución.

## 1. Qué hace el sistema

Cada mes (o cada semana) el sistema recoge los datos de cada cliente, calcula las variaciones, pide a OpenAI que redacte el análisis, **valida** la respuesta y genera un PDF. Tú lo recibes para revisarlo (modo revisión) o lo recibe directamente el cliente (modo cliente).

```
Disparador (mensual o manual)
   └─ Clientes activos
        └─ por cada cliente:
             Datos del periodo → Cálculo de variaciones + petición → OpenAI
               → Validación → Maquetación (HTML A4) → PDF (Gotenberg) → Email
             (si algo falla: aviso al responsable y se continúa con el siguiente cliente)
```

Dos decisiones de diseño que conviene conocer:

- **La IA no hace aritmética.** Las variaciones (+16,3 %, −4,5 %…) se calculan en código y se le entregan hechas; OpenAI solo interpreta y redacta.
- **Nada llega al PDF sin validar.** Si la respuesta de OpenAI está rota, incompleta o se inventa un indicador, el informe no se genera y recibes un aviso.

## 2. Qué necesitas

| Pieza | Para qué | Notas |
|---|---|---|
| **n8n** (autoalojado) | Orquesta todo el flujo | Ver la sección 8 sobre licencia |
| **Gotenberg 8** (contenedor) | Convierte el HTML en PDF | Debe ser accesible desde n8n |
| **Credencial OpenAI** (ya creada en n8n) | Llamar a OpenAI | Tipo *OpenAI*, con tu API Key; se factura por uso, aparte de cualquier suscripción a ChatGPT |
| **Credencial SMTP de Brevo** (ya creada en n8n: `BREVO HORECARENTABLE`) | Enviar los emails | Relay SMTP de Brevo: `smtp-relay.brevo.com`, puerto 587 (STARTTLS), usuario [tu usuario SMTP de Brevo] |
| **Datos de cada cliente** | Alimentar los informes | Hojas de cálculo, analítica, CRM o API |

## 3. Puesta en marcha (una sola vez)

**Paso 1 · Arranca n8n y Gotenberg.** Un `docker-compose.yml` mínimo (fija versiones concretas en producción):

```yaml
services:
  n8n:
    image: n8nio/n8n:latest
    ports: ["5678:5678"]
    environment:
      - TZ=Europe/Madrid
      - GENERIC_TIMEZONE=Europe/Madrid
    volumes: ["n8n_data:/home/node/.n8n"]
  gotenberg:
    image: gotenberg/gotenberg:8     # no publiques su puerto al exterior
volumes:
  n8n_data:
```

Con ambos servicios en el mismo `docker-compose`, n8n alcanza Gotenberg en `http://gotenberg:3000`, que es la URL que usa el flujo.

**Paso 2 · Importa los dos flujos.** En n8n: *Workflows → Import from file*.
- `n8n/workflow-informes-ia.json` (flujo principal: 15 nodos de proceso y 3 notas explicativas)
- `n8n/workflow-alertas-error.json` (avisa por email si algo falla fuera del flujo principal)

**Paso 3 · Comprueba las credenciales (ya existen, no hay que crearlas).**
- **OpenAI**: en n8n, *Credentials* → abre la credencial **OpenAI** y pulsa *Test connection*. Debe decir que la conexión funciona. La clave **no** se escribe en el flujo ni en ningún archivo: vive cifrada en n8n.
- **Brevo**: abre la credencial **BREVO HORECARENTABLE** (tipo *SMTP*) y comprueba: *Host* `smtp-relay.brevo.com`, *Port* `587`, *SSL/TLS* desactivado (el puerto 587 negocia STARTTLS; activar SSL/TLS en ese puerto rompe la conexión), *User* [tu usuario SMTP de Brevo] y la clave SMTP de Brevo (no es la API key de Brevo; es la clave SMTP de *Settings → SMTP & API → SMTP* en Brevo). Pulsa *Test connection*.
- **Remitente verificado en Brevo**: el `remitente` del flujo debe ser un remitente verificado en Brevo (*Settings → Senders & IP*). Brevo rechaza los envíos desde remitentes no verificados, así que antes de la primera ejecución cambia `remitente` en el nodo **Clientes activos** por tu remitente verificado (por ejemplo, `informes@tudominio.com`). El valor actual, `informes@ejemplo-agencia.invalid`, es solo un marcador de ejemplo y **no enviará nada**.

**Paso 4 · Asígnalas.** Abre estos nodos y selecciona la credencial que ya existe: en **OpenAI: analizar y redactar** selecciona **OpenAI**; en **Entregar informe por email**, **Avisar al responsable** y **Avisar por email** (flujo de alertas) selecciona **BREVO HORECARENTABLE**. En *Settings* del flujo principal, elige como *Error workflow* el flujo «Alerta de errores — Informes IA».

**Paso 5 · Configura la agencia.** Abre el nodo **Clientes activos** y edita `CONFIG`:
- `agencia.nombre`, `email_responsable` y `remitente`.
- `modo_entrega`: déjalo en `"revision"` al empezar (ver 4.4).
- `modelo`: `gpt-4o-mini` por defecto. Si quieres más calidad de redacción, cambia a `gpt-4o` (cuesta unas 15 veces más por informe; ver §7).

**Paso 6 · Primera prueba.** Pulsa *Execute workflow* desde **Lanzar informes manualmente**. Con los datos de ejemplo recibirás 3 emails `[REVISIÓN]` con su PDF adjunto.

**Paso 7 · Actívalo.** Con el interruptor *Active*, el disparador mensual lanza los informes el día 1 a las 08:00 (hora de Madrid).

## 4. Operación

### 4.1 Dar de alta un cliente nuevo

1. En **Clientes activos**, añade un bloque a `CLIENTES`:
   ```js
   { id: "mi-cliente", nombre: "Mi Cliente S.L.", sector: "Sector · Subsector",
     activo: true, email_destino: "contacto@micliente.com" }
   ```
   El `id` debe ser único, sin espacios ni tildes.
2. Asegúrate de que tu fuente de datos devuelve la información de ese `id` (ver 4.2).
3. Escribe su `id` en `SOLO_CLIENTE` y lanza el flujo en modo revisión.
4. Revisa el PDF. Si es correcto, vuelve a dejar `SOLO_CLIENTE` vacío.

**Formato de los datos de cada cliente** (lo que debe devolver el nodo de datos):

| Campo | Contenido |
|---|---|
| `periodo` | `{ etiqueta, comparativa, comparativa_corta }`, p. ej. «Noviembre 2026» |
| `kpis[]` | 6 recomendados (hasta 8). Cada uno: `id`, `nombre`, `valor`, `anterior`, `unidad` (`num` · `eur` · `pct` · `h` · `nota` · `x`), `mejor` (`alto` · `bajo` · `neutral`) y, opcional, `objetivo` |
| `serie_mensual` | `{ nombre, etiquetas[], valores[] }`, los últimos 6 meses de un indicador |
| `canales` | Desglose por canal u origen, con `columnas[]`, `columna_grafico` y `filas[]` (opcional) |
| `controles[]` | Comprobaciones de coherencia: sumas y ratios (opcional, muy recomendable) |
| `notas_equipo` | Contexto que la IA puede usar: campañas, incidencias, cambios (opcional) |

`mejor` indica qué dirección es favorable: `alto` (más es mejor), `bajo` (menos es mejor, como el coste por lead) o `neutral` (sin valoración, como la inversión). Los ejemplos completos están en `src/datos/clientes.json`.

### 4.2 Conectar tus fuentes de datos reales

En la demo, el nodo **Obtener datos del periodo** lleva datos ficticios incrustados. Para producción, **sustitúyelo** por tu fuente (Google Sheets, Google Analytics 4, una API, tu CRM…) y haz que devuelva un elemento con la misma forma: `{ ...lo_que_recibe, datos: { periodo, kpis, … } }`.

Para calcular el periodo automáticamente (mes anterior frente al anterior a ese):

```js
function periodoMesAnterior(hoy) {
  const ini = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);
  const ant = new Date(hoy.getFullYear(), hoy.getMonth() - 2, 1);
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  const nombre = d => cap(d.toLocaleDateString('es-ES', { month: 'long' })) + ' ' + d.getFullYear();
  const corto = d => d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '') + '. ' + d.getFullYear();
  return { etiqueta: nombre(ini), comparativa: nombre(ant), comparativa_corta: corto(ant) };
}
```

Si tienes una sola hoja de cálculo con una pestaña por cliente, lo más sencillo es un nodo *Google Sheets* y un nodo *Code* que convierta las filas a este formato.

### 4.3 Lanzar un informe

- **Todos los clientes activos:** *Execute workflow* desde **Lanzar informes manualmente**.
- **Solo uno** (por ejemplo, repetir uno que falló): escribe su `id` en `SOLO_CLIENTE` dentro de **Clientes activos**.
- **Baja de un cliente:** `activo: false`.

### 4.4 Modo revisión y modo cliente

| | `"revision"` (recomendado al empezar) | `"cliente"` |
|---|---|---|
| Destinatario | El responsable de la agencia | El `email_destino` del cliente |
| Asunto | `[REVISIÓN] Informe …` | `Informe …` |
| Cuerpo del email | Avisos automáticos y notas de la IA | Saludo y titular, sin avisos internos |

**Qué revisar antes de reenviar al cliente** (unos 10-15 minutos por informe):
1. Lee los **avisos automáticos** del email; no bloquean, pero señalan lo dudoso.
2. Lee el titular y el resumen.
3. Contrasta **2 o 3 cifras** con tu fuente de datos.
4. Lee las recomendaciones: ¿son coherentes con lo que sabes del cliente?
5. Lee las **notas de la IA para el responsable**, si las hay.

Pasa a `"cliente"` cuando varios ciclos seguidos salgan sin correcciones.

### 4.5 Frecuencia semanal

Abre **Disparador mensual** y cambia la regla a semanal. Ajusta también las etiquetas de `periodo` en tu nodo de datos («Semana 48 de 2026», etc.).

### 4.6 Ajustar el análisis

El prompt está en la constante `SYSTEM_PROMPT` del nodo **Preparar petición a OpenAI** (documentado en `docs/prompt-openai.md`). Los límites de longitud del nodo **Validar respuesta de OpenAI** deben coincidir con los que pide el prompt. Si cambias el prompt, repite las pruebas (sección 9). La petición usa `temperature: 0.2` y `response_format: { type: 'json_object' }`, así que OpenAI devuelve solo un objeto JSON válido.

## 5. Qué controla el sistema antes de enviar

| Tipo | Qué ocurre | Ejemplos |
|---|---|---|
| **Error** (bloquea) | No se genera el PDF y recibes un aviso con el motivo | JSON inválido o truncado · falta un campo · KPI inventado · menos recomendaciones de las pedidas · respuesta cortada por `max_tokens` · texto con `undefined`, `NaN` o `null` |
| **Aviso** (no bloquea) | Se genera el PDF y el aviso va en el email de revisión | Cifra del texto que no aparece en los datos · suma de canales que no cuadra con el KPI · la IA indica que faltan datos · el texto parece estar en inglés |

Además: todo el texto de OpenAI se **escapa** antes de entrar en el PDF (no puede inyectar HTML), y un fallo en un cliente **no detiene** a los demás.

## 6. Solución de problemas

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| Aviso «JSON inválido o truncado» | OpenAI cortó la respuesta o añadió texto | Relanza ese cliente (`SOLO_CLIENTE`). Si se repite, sube `max_tokens` a 4000 |
| «La respuesta se cortó por límite de tokens» | `max_tokens` demasiado bajo | Súbelo en `CONFIG` |
| «metrica … no coincide con ningún KPI» | OpenAI cambió el nombre de un indicador | Relanza. Si persiste, acorta o simplifica los nombres de los KPI |
| Error 401 en el nodo de OpenAI | Clave incorrecta, sin saldo o credencial sin seleccionar | Revisa la credencial **OpenAI** en n8n (Test connection) y el saldo de la cuenta de OpenAI |
| Error 429 en el nodo de OpenAI | Límite de uso o de velocidad de la cuenta | El nodo reintenta 3 veces; si falla, relanza más tarde o revisa los límites en platform.openai.com |
| Error 500 en el nodo de OpenAI | Fallo temporal de OpenAI | El nodo reintenta 3 veces; si persiste, relanza más tarde |
| Brevo rechaza el envío (remitente no verificado) | El `remitente` no está verificado en Brevo | Verifica el remitente en Brevo (*Settings → Senders & IP*) y ponlo en `CONFIG` |
| El email no llega | Credencial Brevo mal configurada o filtro de spam | Comprueba host `smtp-relay.brevo.com`, puerto 587 y STARTTLS (ver §3, paso 3); revisa el remitente |
| Gotenberg: «connection refused» | n8n no alcanza `gotenberg:3000` | Comprueba que están en la misma red de Docker o cambia la URL del nodo |
| El PDF usa otra tipografía | Gotenberg no tiene la fuente Inter | Es normal. El diseño está probado con la fuente de reserva. Puedes instalar Inter en el contenedor si quieres idéntico aspecto |
| El PDF tiene 4 páginas | Textos o datos más largos de lo habitual | Normal: el diseño fluye y nada se corta. Si pasa de 4, revisa los datos |
| El email llega sin el PDF adjunto | El adjunto no está configurado | El nodo **Entregar informe por email** ya lleva `attachments: pdf` como parámetro propio; no lo muevas dentro de `options` (ahí n8n lo ignora y el email sale sin adjunto) |

## 7. Costes

**IA.** Con los tres ejemplos, cada informe usa unos 1.400 tokens de entrada y 1.100 de salida (estimación a partir del número de caracteres). Con `gpt-4o-mini` (0,15 USD por millón de tokens de entrada y 0,60 USD por millón de salida), cada informe cuesta **del orden de 0,001 USD**; con margen de seguridad para reintentos, unos 0,003 USD. Veinte clientes al mes suponen **menos de 0,10 USD**. Con `gpt-4o` el coste sería unas 15 veces mayor (del orden de 0,015 USD por informe).

> Tarifas de la página oficial de precios de OpenAI; **verifícalas** en <https://platform.openai.com/docs/pricing> antes de fijar tu margen.

**Envío (Brevo).** El plan gratuito de Brevo incluye 300 emails al día, de sobra para este volumen (20 clientes al mes son 20 emails). Si pasas a cientos de informes al mes, revisa el plan de Brevo que te convenga.

**Infraestructura.** Un servidor pequeño con Docker basta para n8n y Gotenberg. Los costes dependen de tu proveedor.

## 8. Privacidad y licencia

**Datos personales.** Los informes usan **métricas agregadas**. No envíes a la API datos personales (nombres de leads, emails, teléfonos). Si tratas datos de clientes de tus clientes, revisa los contratos de encargo de tratamiento y las condiciones de tratamiento de datos de tu proveedor de IA. Consulta con un asesor legal.

**Licencia de n8n.** Según la [FAQ oficial de licencia de n8n](https://docs.n8n.io/n8n-community-license/community-license/license-faq), el modelo permitido es el de este proyecto: tú ejecutas los flujos en **tu propia instancia** y tus clientes **solo reciben resultados** (aquí, el PDF), sin acceder a n8n ni poder crear o modificar flujos. También se admite usar n8n como motor en segundo plano de un producto, siempre que solo tu sistema se comunique con él. Queda **fuera** de la licencia comunitaria si el valor de lo que vendes procede principalmente de n8n, si los usuarios finales configuran flujos o si usas funciones Enterprise.

Como aquí se vende una **suscripción** apoyada en n8n, el encaje es probable pero **confírmalo con n8n antes de lanzar**: dudas de licencia en `license@n8n.io`; licencia comercial en `sales@n8n.io`. Esto no es asesoramiento legal.

**Alternativa.** La lógica central (cálculo, prompts, validación y maquetación) es JavaScript sin dependencias de n8n: puede ejecutarse con un script y un cron sin cambiar nada del código.

**La IA puede equivocarse.** Por eso existe el modo revisión y la validación de cifras. Mantén revisión humana al menos en los primeros ciclos de cada cliente.

## 9. Qué debes comprobar en la primera ejecución real

- [ ] Los dos flujos se importan sin errores y las credenciales quedan asignadas.
- [ ] El nodo **Maquetar informe PDF** se ejecuta (usa `Buffer` y `prepareBinaryData` de n8n).
- [ ] Gotenberg devuelve un PDF y el adjunto llega con el nombre `Informe_<cliente>_<periodo>.pdf`.
- [ ] La llamada real a OpenAI devuelve un JSON que pasa la validación. Si no, ajusta el prompt.
- [ ] El remitente de Brevo está verificado y el email de prueba llega con el PDF adjunto (nombre `Informe_<cliente>_<periodo>.pdf`).
- [ ] Provoca un fallo a propósito (clave API incorrecta en un cliente) y comprueba que llega el aviso y que el resto de clientes continúa.
- [ ] Compara 2-3 cifras de un PDF con tu fuente de datos.

## 10. Estructura del proyecto

```
n8n/        workflow-informes-ia.json · workflow-alertas-error.json
src/        lib_*.js (código del flujo) · datos/ (ejemplos) · analisis_ejemplo/
scripts/    generar_pdfs.js · simular_flujo.js · pruebas_ciclo.js · validar_*.js · build_*.js
docs/       esta guía · prompt · propuesta comercial · plan de pruebas
salida/     PDFs, imágenes y resultados de pruebas generados
```

Para regenerar los flujos tras tocar `src/`: `node scripts/build_workflow.js`. Para repetir las pruebas: `node scripts/pruebas_ciclo.js`. Para generar PDFs con OpenAI real desde tu máquina: `OPENAI_API_KEY=... node scripts/generar_pdfs.js --api`.
