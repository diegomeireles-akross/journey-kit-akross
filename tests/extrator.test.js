// Caracterização do mapear(): só funções puras, com fixtures sintéticas e anonimizadas.
const test = require('node:test');
const assert = require('node:assert/strict');
const { C, H } = require('./carregar');

const mapear = (nome) => H.mapear(require('./fixtures/' + nome + '.json'), { centrosCusto: C.CENTROS_CUSTO });

test('mapear(): OS limpa por camada de texto', () => {
  const r = mapear('os_limpa');
  assert.equal(r.modo, 'texto');
  assert.equal(r.values.number, '100001');
  assert.equal(r.values.title, 'Campanha Sintética de Teste');
  assert.equal(r.values.cost, '10MZBR1S13');
  assert.equal(r.values.stage, 'Aguardando Desenvolvimento');
  assert.equal(r.values.recurrence, 'Diário');
  assert.equal(r.values.taxonomy, '20260105_100001_MTC_A10_REN_A97_PRE_PRE_10MZBR1S13_SMS');
  assert.deepEqual(r.values.channels, ['SMS']);
  assert.equal(r.values.communicationLink, 'https://exemplo.com.br/a');
  assert.deepEqual(Object.keys(r.copies), ['SMS']);
  assert.deepEqual(r.comments, []);
  assert.deepEqual(r.segment, {});
});

test('mapear(): "Especificar:" é texto-modelo do Hike e não vira canal', () => {
  const r = mapear('os_limpa');
  assert.ok(!r.values.channels.includes('Push'));
  assert.ok(!('Push' in r.copies));
});

test('mapear(): corrige ruído de OCR no e-mail, na taxonomia e no centro de custo', () => {
  const r = mapear('os_ruido_dbm');
  assert.equal(r.modo, 'ocr');
  assert.equal(r.values.strategyEmail, 'pessoa.teste@claro.com.br');
  assert.equal(r.values.cost, '10MZBR1S13');
  assert.equal(r.values.taxonomy, '20261202_100002_MTC_A10_REN_A97_PRE_PRE_10MZBR1S13');
  assert.equal(r.values.taxonomyCount, 2);
  assert.deepEqual(r.values.channels, ['SMS', 'RCS']);
});

test('mapear(): lê o comentário do DBM (entrada, pasta, total, pontos de contato e prazos)', () => {
  const r = mapear('os_ruido_dbm');
  assert.equal(r.comments.length, 1);
  assert.equal(r.comments[0].author, 'Pessoa DBM Teste');
  assert.equal(r.comments[0].date, '09/12/2026 10:46');
  assert.deepEqual(r.segment, {
    columns: 'Telefone_SMS - numero de contato. - FLG_RCS_HABILITADO - flag de RCS.',
    entry: '20261202_100002_MTC_A10_REN_A97_PRE_PRE_10MZBR1S13',
    folder: '10MZBR1S13',
    total: '372.362',
    updateRule: 'atualizado diariamente às 3h30, até 01/01/2027.',
    deadline: '01/01/2027',
    publishTime: 'publicação leva entre 15 e 45 minutos para finalizar.',
    sourceComment: 'Pessoa DBM Teste · 09/12/2026 10:46',
  });
});

test('corrigirTaxonomias(): troca O/I por 0/1 nos blocos e aproxima o centro de custo', () => {
  const ctx = { data: '20261202', numero: '100002', centrosCusto: C.CENTROS_CUSTO };
  const tx = H.corrigirTaxonomias('20261202 100002 MTC A1O REN A97 PRE PRE 10MZBR1IS13 SMS', ctx);
  assert.equal(tx.base, '20261202_100002_MTC_A10_REN_A97_PRE_PRE_10MZBR1S13');
  assert.deepEqual(tx.sufixos, ['SMS']);
  // Limitação atual: "A9S7" (S lido no lugar de 7) só é corrigido quando outra linha vota a favor de A97.
  assert.equal(H.corrigirTaxonomias('20261202 100002 MTC A10 REN A9S7 PRE PRE 10MZBR1S13 SMS', ctx).base, '20261202_100002_MTC_A10_REN_A9S7_PRE_PRE_10MZBR1S13');
  assert.equal(H.aproximar('10MZBR1IS13', C.CENTROS_CUSTO), '10MZBR1S13');
  assert.equal(H.aproximar('99XXXX0000', C.CENTROS_CUSTO), '99XXXX0000');
});

test('copiaDaDescricao(): extrai RCS e SMS por marcadores', () => {
  const { G } = require('./carregar');
  const d = 'Público teste. IMAGEM RCS: https://exemplo.com.br/img.png ** RCS: Você tem um benefício. Botão: Ver consumo Link: https://exemplo.com.br/r (RCS não habilitado) SMS: Voce tem um beneficio. Acesse https://exemplo.com.br/s';
  const r = G.copiaDaDescricao(d);
  assert.equal(r.canais.RCS.imagem, 'https://exemplo.com.br/img.png');
  assert.equal(r.canais.RCS.texto, 'Você tem um benefício.');
  assert.equal(r.canais.RCS.botao, 'Ver consumo');
  assert.equal(r.canais.RCS.url, 'https://exemplo.com.br/r');
  assert.equal(r.canais.SMS.texto, 'Voce tem um beneficio. Acesse https://exemplo.com.br/s');
});
