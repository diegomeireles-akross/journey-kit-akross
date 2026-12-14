/*
 * Modelo de HTML com escape automático: html`<p>${texto}</p>` escapa texto; cru(trecho) marca HTML já seguro.
 * Arrays são concatenados (cada item segue a mesma regra). Sem dependências; roda também no Node.
 */
(function (global) {
  'use strict';
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);
  function Cru(s) { this.valor = String(s ?? ''); }
  Cru.prototype.toString = function () { return this.valor; };
  const cru = (s) => new Cru(s);
  const valor = (v) => v instanceof Cru ? v.valor : Array.isArray(v) ? v.map(valor).join('') : (v === false || v === null || v === undefined) ? '' : esc(v);
  function html(partes, ...valores) {
    let out = partes[0];
    valores.forEach((v, i) => { out += valor(v) + partes[i + 1]; });
    return cru(out);
  }
  global.JKHtml = { html, cru, esc };
})(typeof window !== 'undefined' ? window : globalThis);
