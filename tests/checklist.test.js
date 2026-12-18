// Checklist por exceção: o que o sistema verifica, com que evidência, e como a pessoa contesta.
const test = require('node:test');
const assert = require('node:assert/strict');
const { C, R, osFicticia } = require('./carregar');
const D = globalThis.JKDados;
const B = '20260105_100001_MTC_A10_REN_A97_PRE_PRE_10MZBR1S13';

function osCorreta() {
  const o = osFicticia({ channels: ['SMS'], architecture: 'Journey Builder', title: 'Alerta de consumo', strategyEmail: 'pessoa@claro.com.br', stage: 'Campanha em Desenvolvimento',
    segment: { entry: B, total: '372.362', camposReais: ['SubscriberKey', 'NBP_ADS_FLAG', 'FirstName', 'FormattedE164PhoneNumber', 'Operadora_SMS'] },
    copies: { SMS: { texto: 'Oi %%FirstName%%, acesse https://exemplo.com.br/a' } } });
  return D.migrarOS(o);
}

test('OS correta: itens automáticos ficam verificados pelo sistema, com evidência', () => {
  const o = osCorreta(); const v = R.verificarChecklist(o);
  for (const id of ['0_0', '0_1', '0_4', '0_5', '1_6', 'canal_SMS_3']) {
    assert.equal(v[id].tipo, 'auto', id);
    assert.equal(v[id].estado, 'ok', id + ': ' + v[id].evidencia.join(' '));
    assert.ok(v[id].evidencia.length, id);
    assert.equal(R.situacaoItem(o, id, v), 'sistema');
    assert.ok(R.itemConcluido(o, id, v));
  }
  assert.match(v['1_6'].evidencia[0], /prefixo ent\. na DE de entrada, telefone com 13 dígitos, quarentena de 7 dias/);
  assert.match(v['0_1'].evidencia[0], /Domínio do e-mail: claro\.com\.br \(corporativo\)/);
  o.architecture = 'SMC (Salesforce)';
  assert.equal(R.verificarChecklist(o)['0_0'].estado, 'ok', 'grafia do Hike');
});

test('OS com divergências: o sistema aponta e leva ao campo certo', () => {
  const o = osCorreta();
  o.architecture = 'Journey Builder, Automation Studio'; o.title = B + ' teste'; o.strategyEmail = 'pessoa@gmail.com';
  o.copies.SMS.texto = 'Oi <<Apelido>>, acesse https://exemplo.com.br/a';
  o.segment.camposReais = ['SubscriberKey'];
  const v = R.verificarChecklist(o);
  assert.equal(v['0_0'].estado, 'divergente'); assert.equal(v['0_0'].alvo, 'architecture');
  assert.equal(v['0_1'].estado, 'divergente'); assert.match(v['0_1'].evidencia[0], /gmail\.com \(fora da lista corporativa\)/);
  assert.equal(v['0_4'].estado, 'divergente'); assert.match(v['0_4'].evidencia.join(' '), /não existem no segmento: .*FormattedE164PhoneNumber/);
  assert.equal(v.canal_SMS_3.estado, 'divergente');
  assert.equal(R.situacaoItem(o, '0_1', v), 'divergente');
  assert.ok(!R.itemConcluido(o, '0_1', v));
});

test('e-mail ilegível (erro de leitura) é divergência, não aprovação nem reprovação do domínio', () => {
  const o = osCorreta(); o.strategyEmail = 'pessoaOAexemplo.com.br';
  const v = R.verificarChecklist(o);
  assert.equal(v['0_1'].estado, 'divergente');
  assert.match(v['0_1'].evidencia[0], /não é um endereço válido/);
});

test('dados incompletos: fica pendente, nunca ok por falta de dado', () => {
  const o = D.migrarOS(osFicticia({ channels: ['SMS'], taxonomy: '', segment: {} }));
  const v = R.verificarChecklist(o);
  for (const id of ['0_0', '0_1', '0_4', '0_5', '1_6', '4_4', 'canal_SMS_3']) assert.equal(v[id].estado, 'pendente', id);
  assert.ok(!Object.values(v).some(x => x.tipo === 'auto' && x.estado === 'ok' && x !== v['5_3']));
});

test('corte acima de 500 mil: query sem TOP é divergência', () => {
  const o = osCorreta(); o.segment.total = '1.200.000'; o.query = { topManual: true, top: '' };
  const v = R.verificarChecklist(o);
  assert.equal(v['1_6'].estado, 'divergente');
  assert.match(v['1_6'].evidencia.join(' '), /Falta: corte de volume/);
});

test('contestar: o item volta para a pessoa; não se aplica conta como concluído', () => {
  const o = osCorreta(); const v = R.verificarChecklist(o);
  o.checks['0_5'] = { contestado: true };
  assert.equal(R.situacaoItem(o, '0_5', v), 'aberto');
  assert.ok(!R.itemConcluido(o, '0_5', v));
  o.checks['0_5'].done = true;
  assert.equal(R.situacaoItem(o, '0_5', v), 'feito');
  o.checks['1_5'] = { na: true };
  assert.equal(R.situacaoItem(o, '1_5', v), 'na');
  assert.ok(R.itemConcluido(o, '1_5', v));
  assert.ok(R.CONDICIONAIS.has('1_5'));
});

test('itens de apoio mostram o que o app sabe, mas não marcam sozinhos', () => {
  const o = osCorreta(); o.copiados.de_disparo = { valor: B + '_DISPARO', em: '2026-12-02T10:00:00.000Z' };
  const v = R.verificarChecklist(o, { prints: 3 });
  assert.equal(v['1_1'].tipo, 'apoio'); assert.match(v['1_1'].evidencia[0], /nome copiado em 02\/12/);
  assert.match(v['4_3'].evidencia[0], /3 prints anexados/);
  assert.equal(R.situacaoItem(o, '1_1', v), 'aberto');
});

test('checklist de ativação gerado e Hike finalizado vêm do histórico e da etapa', () => {
  const o = osCorreta(); o.events.push({ type: 'Checklist de Ativação gerado', detail: '3 prints', at: '2026-12-10T12:00:00.000Z' }); o.stage = 'Produção';
  const v = R.verificarChecklist(o);
  assert.equal(v['4_4'].estado, 'ok'); assert.match(v['4_4'].evidencia[0], /PPT gerado no app em 10\/12/);
  assert.equal(v['5_3'].estado, 'ok');
});

test('progresso conta os itens verificados pelo sistema', () => {
  const o = osCorreta(); const v = R.verificarChecklist(o);
  const itens = R.itensChecklist(o).flatMap(s => s.itens);
  const pelaPessoa = itens.filter(i => o.checks[i.id]?.done).length;
  const concluidos = itens.filter(i => R.itemConcluido(o, i.id, v)).length;
  assert.equal(pelaPessoa, 0);
  assert.ok(concluidos >= 6);
  assert.equal(C.CHECKLIST[1][1].length, 7, 'item 1_6 adicionado no fim da seção, sem mudar ids');
});
