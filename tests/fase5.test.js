// Fase 5: confiança do OCR e campos do PDF não reconhecidos.
const test = require('node:test');
const assert = require('node:assert/strict');
const { C, H } = require('./carregar');

const r = H.mapear(require('./fixtures/os_ocr_confianca.json'), { centrosCusto: C.CENTROS_CUSTO });

test('OCR: campo com confiança abaixo de 70 fica marcado para conferir', () => {
  assert.equal(r.sources.strategyEmail.confianca, 12);
  assert.equal(r.sources.strategyEmail.conferir, true);
  assert.equal(r.sources.cost.confianca, 91);
  assert.equal(r.sources.cost.conferir, undefined);
  assert.ok(r.baixaConfianca.includes('strategyEmail'));
  assert.ok(!r.baixaConfianca.includes('cost'));
});

test('OCR: célula que continua na página seguinte leva a menor confiança', () => {
  assert.equal(r.values.description, 'Texto que começa na página 2\ne continua na página 3');
  assert.equal(r.sources.description.confianca, 41);
});

test('transparência: pares não usados aparecem, sem a data vazia do Hike', () => {
  const rot = r.naoReconhecidos.map(x => x.rotulo);
  assert.deepEqual(rot, ['Atualizado por', 'Ciclo de Vida - Móvel']);
  assert.deepEqual(r.naoReconhecidos[1], { rotulo: 'Ciclo de Vida - Móvel', valor: 'O4-RENTABILIZACAO', pagina: 2, confianca: 33 });
});

test('camada de texto: sem confiança (não é OCR)', () => {
  const t = H.mapear(require('./fixtures/os_limpa.json'), { centrosCusto: C.CENTROS_CUSTO });
  assert.equal(t.sources.title.confianca, undefined);
  assert.deepEqual(t.baixaConfianca, []);
});
