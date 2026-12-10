#!/usr/bin/env node
// Ejecuta el código real de los nodos del workflow n8n con una respuesta de OpenAI de muestra.
const fs = require('fs');
const path = require('path');
const { simular, RAIZ } = require('./lib_simulador.js');

(async () => {
  const res = await simular({
    respuestaOpenAI: async cliente => ({
      choices: [{ message: { role: 'assistant', content: fs.readFileSync(path.join(RAIZ, 'src/analisis_ejemplo', cliente.id + '.json'), 'utf8') }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }
    }),
    carpetaSalida: path.join(RAIZ, 'salida/simulacion_flujo')
  });
  res.forEach(r => {
    console.log((r.ok ? '✓ ' : '✗ ') + r.cliente + (r.pdf ? '  → ' + r.pdf.nombre + ' (' + Math.round(r.pdf.bytes / 1024) + ' KB)' : ''));
    console.log('   ruta: ' + r.ruta.join(' → '));
    if (r.email) console.log('   email: [' + r.email.modo + '] ' + r.email.asunto + ' → ' + r.email.destinatario);
    if (r.error_simulador) console.log('   ERROR: ' + r.error_simulador);
  });
  process.exit(res.every(r => r.ok) ? 0 : 1);
})();
