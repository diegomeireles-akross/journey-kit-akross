// Carrega os scripts clássicos do app no Node (eles se registram em globalThis).
// Ordem igual à do index.html.
require('../canais.js');
require('../html.js');
require('../conteudo.js');
require('../geradores.js');
require('../regras.js');
require('../hike-extrator.js');
require('../dados.js');
require('../resumo.js');
require('../conhecimento.js');
require('../ia.js');

const C = globalThis.JKConteudo, G = globalThis.JKGeradores, R = globalThis.JKRegras, H = globalThis.HikeExtrator;

// OS mínima no formato salvo no localStorage (dados sintéticos).
function osFicticia(extra) {
  return Object.assign({
    id: 'os_teste', number: '100001', title: 'Campanha Sintética', taxonomy: '20260105_100001_MTC_A10_REN_A97_PRE_PRE_10MZBR1S13',
    cost: '10MZBR1S13', channels: ['SMS'], messages: {}, checks: {}, events: [], segment: {}, query: {}, copiados: {}, tipos: {}, copies: {},
  }, extra || {});
}

module.exports = { C, G, R, H, osFicticia };
