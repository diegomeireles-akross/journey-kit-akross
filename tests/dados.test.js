// Fase 1: migração, gravação entre abas, backup e LGPD.
const test = require('node:test');
const assert = require('node:assert/strict');
const { C, R, osFicticia } = require('./carregar');
require('../dados.js');
const D = globalThis.JKDados;

const SI = C.CHECKLIST.findIndex(([t]) => t === 'Por canal');
const porCanal = (o) => R.itensChecklist(o).find(s => s.titulo === 'Por canal').itens;

test('checklist: ids estáveis por canal, iguais com ou sem outros canais', () => {
  const com = porCanal(osFicticia({ channels: ['E-mail', 'SMS', 'RCS'] }));
  const sem = porCanal(osFicticia({ channels: ['SMS', 'RCS'] }));
  assert.equal(com.find(i => i.canal === 'SMS').id, 'canal_SMS_0');
  assert.equal(sem.find(i => i.canal === 'SMS').id, 'canal_SMS_0');
  assert.deepEqual(com.filter(i => i.canal === 'SMS').map(i => i.id), sem.filter(i => i.canal === 'SMS').map(i => i.id));
  assert.equal(com[0].id, 'canal_E-mail_0');
});

test('migração 1.1: ids posicionais viram estáveis e preservam done, at e note', () => {
  const canais = ['E-mail', 'SMS', 'RCS'];
  const nSms = C.CHECKLIST_CANAL.SMS.length;
  // Algoritmo antigo: E-mail ocupa a posição 0, SMS as posições 1..nSms, RCS a seguinte.
  const antigo = { [SI + '_0']: { done: true, at: '2026-12-01T10:00:00Z', note: 'e-mail ok' },
    [SI + '_2']: { done: true, at: '2026-12-02T10:00:00Z' },
    [SI + '_' + (1 + nSms)]: { done: false, note: 'RCS pendente' },
    '0_0': { done: true, at: '2026-12-03T10:00:00Z' } };
  const o = D.migrarOS(osFicticia({ channels: canais, checks: JSON.parse(JSON.stringify(antigo)), schemaVersion: undefined }));
  assert.equal(o.schemaVersion, 2);
  assert.deepEqual(o.checks['canal_E-mail_0'], antigo[SI + '_0']);
  assert.deepEqual(o.checks.canal_SMS_1, antigo[SI + '_2']);
  assert.deepEqual(o.checks.canal_RCS_0, antigo[SI + '_' + (1 + nSms)]);
  assert.deepEqual(o.checks['0_0'], antigo['0_0']);
  assert.ok(!(SI + '_2' in o.checks));

  // Depois de migrada, remover o E-mail não troca o ✓ do SMS nem a nota do RCS.
  o.channels = ['SMS', 'RCS'];
  const itens = porCanal(o);
  const feitos = itens.filter(i => o.checks[i.id]?.done).map(i => i.id);
  assert.deepEqual(feitos, ['canal_SMS_1']);
  assert.equal(o.checks[itens.find(i => i.canal === 'RCS').id].note, 'RCS pendente');
});

test('migração é idempotente e o progresso do checklist fica igual', () => {
  const o = osFicticia({ channels: ['SMS', 'RCS'], checks: { [SI + '_0']: { done: true }, [SI + '_1']: { done: true }, '1_0': { done: true } } });
  const antes = Object.values(o.checks).filter(v => v.done).length;
  D.migrarOS(o);
  const uma = JSON.stringify(o);
  D.migrarOS(o);
  assert.equal(JSON.stringify(o), uma);
  const todos = R.itensChecklist(o).flatMap(s => s.itens);
  assert.equal(todos.filter(i => o.checks[i.id]?.done).length, antes);
});

test('migração: OS do formato antigo (copy em texto, canal único) continua legível', () => {
  const o = D.migrarOS({ id: 'x', channel: 'SMS', copy: 'Texto antigo', copies: { RCS: 'oi' } });
  assert.deepEqual(o.channels, ['SMS']);
  assert.deepEqual(o.copies, { RCS: { texto: 'oi' }, SMS: { texto: 'Texto antigo' } });
  assert.deepEqual(o.checks, {});
});

test('1.2: estado de interface ("_…") não é persistido', () => {
  const checks = { '0_0': { done: true, _abrir: true }, '0_1': { _abrir: true }, _tmp: { x: 1 } };
  assert.deepEqual(D.limparChecks(checks), { '0_0': { done: true } });
  const p = D.paraPersistir({ os: [osFicticia({ checks })] });
  assert.deepEqual(p.os[0].checks, { '0_0': { done: true } });
  assert.equal(p.schemaVersion, 2);
  assert.deepEqual(checks['0_0'], { done: true, _abrir: true }, 'não altera o estado em memória');
});

const os = (id, updated, extra) => Object.assign({ id, updated }, extra || {});

test('mesclar(): une por id e fica a OS com updated mais recente', () => {
  const r = D.mesclar([os('a', '2026-12-01'), os('b', '2026-12-05', { v: 'local' })], [os('b', '2026-12-03', { v: 'backup' }), os('c', '2026-12-02')]);
  assert.deepEqual(r.os.map(o => o.id).sort(), ['a', 'b', 'c']);
  assert.equal(r.os.find(o => o.id === 'b').v, 'local');
  assert.deepEqual(r.vindas, ['c']);
  const r2 = D.mesclar([os('b', '2026-12-01', { v: 'local' })], [os('b', '2026-12-09', { v: 'backup' })]);
  assert.equal(r2.os[0].v, 'backup');
  assert.deepEqual(r2.trocadas, ['b']);
});

test('planejarGravacao(): não sobrescreve OS mais nova de outra aba', () => {
  const base = { a: 't1', b: 't1' };
  // b não foi editada aqui; a outra aba gravou b em t2 → grava a versão de fora.
  const r = D.planejarGravacao([os('a', 't3', { v: 'aqui' }), os('b', 't1', { v: 'velha' })], [os('a', 't1'), os('b', 't2', { v: 'fora' })], { sujas: ['a'], base });
  assert.deepEqual(r.conflitos, []);
  assert.equal(r.os.find(o => o.id === 'a').v, 'aqui');
  assert.equal(r.os.find(o => o.id === 'b').v, 'fora');
});

test('planejarGravacao(): mesma OS editada nas duas abas é conflito até a pessoa decidir', () => {
  const memoria = [os('a', 't3', { v: 'aqui' })], fora = [os('a', 't2', { v: 'fora' })];
  const r = D.planejarGravacao(memoria, fora, { sujas: ['a'], base: { a: 't1' } });
  assert.deepEqual(r.conflitos, ['a']);
  assert.equal(r.os[0].v, 'fora', 'mantém a versão da outra aba');
  const forcado = D.planejarGravacao(memoria, fora, { sujas: ['a'], base: { a: 't1' }, forcar: ['a'] });
  assert.deepEqual(forcado.conflitos, []);
  assert.equal(forcado.os[0].v, 'aqui');
});

test('planejarGravacao(): mantém OS criadas em outra aba e respeita exclusões', () => {
  const r = D.planejarGravacao([os('a', 't1')], [os('a', 't1'), os('novo', 't2'), os('apagada', 't1')], { base: { a: 't1', apagada: 't1' }, excluidas: ['apagada'] });
  assert.deepEqual(r.os.map(o => o.id).sort(), ['a', 'novo']);
  // Apagada em outra aba e não editada aqui: não volta.
  const r2 = D.planejarGravacao([os('a', 't1'), os('x', 't1')], [os('a', 't1')], { base: { a: 't1', x: 't1' } });
  assert.deepEqual(r2.os.map(o => o.id), ['a']);
  assert.deepEqual(r2.apagadasFora, ['x']);
});

test('1.9b: backup sem dados pessoais', () => {
  const o = osFicticia({ requester: 'Pessoa Solicitante', strategy: 'Pessoa Estratégia', strategyEmail: 'pessoa.estrategia@claro.com.br',
    developer: 'Pessoa Dev', dbm: 'Pessoa DBM', description: 'Falar com fulano@exemplo.com.br',
    sources: { requester: { snippet: 'Solicitante: Pessoa Solicitante' }, title: { snippet: 'Título: x' } },
    comments: [{ author: 'Pessoa DBM', date: '01/12/2026', text: 'Dúvidas: pessoa.dbm@exemplo.com.br' }],
    segment: { sourceComment: 'Pessoa DBM · 01/12/2026', entry: 'X' } });
  const a = D.anonimizar({ os: [o] });
  const x = a.os[0];
  assert.equal(a.anonimizado, true);
  ['requester', 'strategy', 'strategyEmail', 'developer', 'dbm'].forEach(k => assert.equal(x[k], '[removido]'));
  assert.equal(x.comments[0].author, '[removido]');
  assert.equal(x.comments[0].text, 'Dúvidas: [e-mail removido]');
  assert.equal(x.description, 'Falar com [e-mail removido]');
  assert.ok(!('requester' in x.sources));
  assert.equal(x.segment.sourceComment, '[removido]');
  assert.equal(x.segment.entry, 'X');
  assert.doesNotMatch(JSON.stringify(a), /Pessoa|@exemplo|@claro/);
  assert.equal(o.requester, 'Pessoa Solicitante', 'não altera o original');
});

test('1.9c: encerradas há mais de N dias', () => {
  const agora = Date.parse('2026-12-14T12:00:00Z');
  const lista = [os('velha', '2026-08-01T00:00:00Z', { stage: 'Produção' }), os('recente', '2026-12-10T00:00:00Z', { stage: 'Produção' }), os('aberta', '2026-01-01T00:00:00Z', { stage: 'Briefing' })];
  const r = D.encerradasAntigas(lista, 90, o => o.stage === 'Produção', agora);
  assert.deepEqual(r.map(o => o.id), ['velha']);
});

test('1.9d: cifragem do backup com senha', async () => {
  const texto = JSON.stringify({ os: [osFicticia()] });
  const pacote = await D.cifrar(texto, 'senha-de-teste');
  assert.ok(D.estaCifrado(pacote));
  assert.doesNotMatch(JSON.stringify(pacote), /Campanha/);
  assert.equal(await D.decifrar(pacote, 'senha-de-teste'), texto);
  await assert.rejects(D.decifrar(pacote, 'errada'), /senha incorreta/);
});

test('1.8: CONFIG isola valores internos e aceita sobrescrita local', () => {
  assert.equal(C.CONFIG.SHORTCODE_CLARO, '6885');
  assert.match(C.CHECKLIST_CANAL.SMS[0], /shortcode 6885; CELULAR CONCORRENCIA › 29656 .* O vídeo 03 mostra 6887/);
  assert.equal(C.LINKS, C.CONFIG.LINKS);
  delete require.cache[require.resolve('../conteudo.js')];
  const salvo = globalThis.JKConteudo;
  globalThis.JK_CONFIG_LOCAL = { SHORTCODE_CLARO: '0000' };
  require('../conteudo.js');
  assert.match(globalThis.JKConteudo.CHECKLIST_CANAL.SMS[0], /shortcode 0000;/);
  delete globalThis.JK_CONFIG_LOCAL; globalThis.JKConteudo = salvo;
});
