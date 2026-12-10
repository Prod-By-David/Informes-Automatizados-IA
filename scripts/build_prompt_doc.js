#!/usr/bin/env node
// Genera docs/prompt-openai.md a partir del código real (para que la documentación no se desincronice).
const fs = require('fs');
const path = require('path');
const RAIZ = path.resolve(__dirname, '..');
const { calcularDatos, controlesCoherencia } = require(path.join(RAIZ, 'src/lib_calculo.js'));
const { SYSTEM_PROMPT, construirPeticion } = require(path.join(RAIZ, 'src/lib_prompt.js'));
const config = JSON.parse(fs.readFileSync(path.join(RAIZ, 'src/datos/config.json'), 'utf8'));
const cliente = JSON.parse(fs.readFileSync(path.join(RAIZ, 'src/datos/clientes.json'), 'utf8')).find(c => c.id === 'sonrisa-norte');
const d = calcularDatos(cliente.datos);
const peticion = construirPeticion(config, cliente, d, controlesCoherencia(d));

const md = `# Prompt de OpenAI

Este documento se genera automáticamente desde \`src/lib_prompt.js\` (\`node scripts/build_prompt_doc.js\`). Es el prompt exacto que usa el flujo.

## Cómo está planteado

- **Rol y reglas** en el mensaje de *sistema*; **datos** en el mensaje de *usuario*, dentro de etiquetas XML.
- Las **variaciones llegan calculadas** (en código): la IA las cita, no las calcula.
- **Salida en JSON** con un esquema cerrado, para poder validarla y maquetarla sin interpretar texto libre.
- El contenido de los datos y de las notas del equipo se declara **información, no instrucciones** (protección frente a inyección de prompt); además se eliminan los caracteres \`<\` y \`>\` de las notas.
- \`temperature: 0.2\` (respuestas estables y fieles a los datos) y \`response_format: { type: 'json_object' }\` (OpenAI devuelve solo un objeto JSON válido).

## Mensaje de sistema

\`\`\`text
${SYSTEM_PROMPT}
\`\`\`

## Parámetros de la petición

\`\`\`json
${JSON.stringify({ model: peticion.model, max_tokens: peticion.max_tokens, temperature: peticion.temperature, response_format: peticion.response_format }, null, 2)}
\`\`\`

## Ejemplo de mensaje de usuario (cliente de ejemplo «${cliente.nombre}»)

\`\`\`text
${peticion.messages[1].content}
\`\`\`

## Validación de la respuesta

La respuesta se rechaza (no se genera el PDF) si: no es JSON válido, falta algún campo, los límites de longitud o de número de elementos no se cumplen, \`metrica\` no coincide con un KPI recibido, hay marcadores sin resolver, o la respuesta se cortó por \`max_tokens\`. Se **avisa** (sin bloquear) si el texto cita cifras que no aparecen en los datos de entrada. Código en \`src/lib_validar.js\`.
`;
fs.writeFileSync(path.join(RAIZ, 'docs/prompt-openai.md'), md);
console.log('✓ docs/prompt-openai.md (' + md.length + ' caracteres)');
