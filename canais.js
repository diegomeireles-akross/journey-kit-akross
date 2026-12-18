/*
 * Fonte única de canais e domínios corporativos. Carregado antes de todos os outros scripts.
 * Usado por geradores.js (sufixos dos nomes), conteudo.js (lista e ordem), hike-extrator.js
 * (leitura de sufixos e correção de e-mail por OCR) e app.js (diagnóstico).
 */
(function (global) {
  'use strict';

  // Ordem de exibição e de geração dos nomes.
  const LISTA = ['E-mail', 'SMS', 'RCS', 'Push', 'WhatsApp', 'WibPush'];
  // Sufixo de cada canal nas taxonomias geradas (padrão da squad).
  const SUFIXO = { 'E-mail': 'EML', SMS: 'SMS', RCS: 'RCS', Push: 'PSH', WhatsApp: 'WPP', WibPush: 'WIB' };
  // Sufixos aceitos só na LEITURA da taxonomia do Hike, além dos acima. "WPS" apareceu como WibPush
  // na OS 107035; sem esta entrada o OCR o aproximava de "WPP" (WhatsApp). A confirmar com o time.
  const SUFIXO_LIDO = { WPS: 'WibPush' };
  const CANAL_DO_SUFIXO = Object.assign(Object.fromEntries(Object.entries(SUFIXO).map(([c, s]) => [s, c])), SUFIXO_LIDO);

  // Domínios corporativos (sem o sufixo .com/.com.br). Servem para corrigir e-mails lidos por OCR
  // e para o aviso "e-mail da estratégia pode não ser corporativo".
  const DOMINIOS_CORPORATIVOS = ['claro', 'akross', 'embratel', 'netservicos', 'globalhitss'];
  const RE_CORPORATIVO = new RegExp('@(?:[\\w-]+\\.)*(?:' + DOMINIOS_CORPORATIVOS.join('|') + ')\\.com(?:\\.br)?$', 'i');
  const ehCorporativo = (email) => RE_CORPORATIVO.test(String(email || '').trim());

  global.JKCanais = { LISTA, SUFIXO, SUFIXO_LIDO, CANAL_DO_SUFIXO, DOMINIOS_CORPORATIVOS, ehCorporativo };
})(typeof window !== 'undefined' ? window : globalThis);
