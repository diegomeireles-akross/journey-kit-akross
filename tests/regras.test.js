// Caracterização das regras de copy por canal e do checklist (comportamento ATUAL).
const test = require('node:test');
const assert = require('node:assert/strict');
const { C, R, osFicticia } = require('./carregar');

const problemas = (canal, copy, extra) => R.problemasCopy(osFicticia(Object.assign({ channels: [canal], copies: { [canal]: copy } }, extra)), canal);
const tipos = (r) => r.map(x => x[0]);
const texto = (r) => r.map(x => x[1]).join(' | ');

test('COPY: limites e dicas declarados por canal', () => {
  assert.deepEqual(Object.keys(C.COPY).sort(), ['E-mail', 'Push', 'RCS', 'SMS', 'WhatsApp', 'WibPush']);
  assert.equal(C.COPY.SMS.partes[0][2].max, 160);
  assert.equal(C.COPY.RCS.partes.find(p => p[0] === 'texto')[2].max, 200);
  assert.equal(C.COPY.RCS.partes.find(p => p[0] === 'titulo')[2].max, 30);
  assert.equal(C.COPY.RCS.partes.find(p => p[0] === 'botao')[2].max, 25);
  assert.deepEqual(C.COPY.Push.partes.find(p => p[0] === 'titulo')[2], { alerta: 30, max: 150 });
  assert.deepEqual(C.COPY.Push.partes.find(p => p[0] === 'texto')[2], { alerta: 100, max: 500, linhas: 3 });
  assert.equal(C.COPY.WhatsApp.partes[0][2].max, 1024);
});

test('SMS: texto limpo com link não tem problema', () => {
  assert.deepEqual(problemas('SMS', { texto: 'Ola! Acesse https://exemplo.com.br/a' }), []);
});

test('SMS: acento, emoji, tamanho, falta de chamada e http://', () => {
  assert.match(texto(problemas('SMS', { texto: 'Promoção imperdível' })), /acento ou cedilha/);
  assert.match(texto(problemas('SMS', { texto: 'Oferta 🎉 acesse' })), /emoji/);
  const longo = problemas('SMS', { texto: 'a'.repeat(161) + ' acesse' });
  assert.match(texto(longo), /Texto: 168 caracteres \(máximo 160\)/);
  assert.ok(tipos(problemas('SMS', { texto: 'Mensagem sem chamada' })).includes('aviso'));
  assert.match(texto(problemas('SMS', { texto: 'Acesse http://exemplo.com.br' })), /http:\/\//);
});

test('RCS: botão sem URL e URL incompleta', () => {
  assert.match(texto(problemas('RCS', { texto: 'Oi', botao: 'Ver' })), /Botão sem URL/);
  assert.match(texto(problemas('RCS', { texto: 'Oi', botao: 'Ver', url: 'exemplo.com' })), /https:\/\//);
  assert.deepEqual(problemas('RCS', { texto: 'Olá, você tem um benefício.', botao: 'Ver', url: 'https://exemplo.com.br/x' }), []);
});

test('Push: sem título é aviso; título acima de 150 é erro', () => {
  assert.deepEqual(tipos(problemas('Push', { texto: 'Corpo' })), ['aviso']);
  assert.ok(tipos(problemas('Push', { titulo: 'x'.repeat(151), texto: 'Corpo' })).includes('erro'));
});

test('E-mail: assunto curto e corpo acima de 200 palavras são avisos', () => {
  const r = problemas('E-mail', { assunto: 'Curto', texto: Array(201).fill('palavra').join(' ') });
  assert.deepEqual(tipos(r).sort(), ['aviso', 'aviso']);
});

test('WhatsApp: exige opção de descadastro', () => {
  assert.match(texto(problemas('WhatsApp', { texto: 'Olá!' })), /envie sair/);
  assert.deepEqual(problemas('WhatsApp', { texto: 'Olá! Para não receber, envie SAIR.' }), []);
});

test('WibPush: sem acento, sem variável, evita aspas', () => {
  const r = problemas('WibPush', { texto: 'Promoção "nova" %%FirstName%%' });
  assert.match(texto(r), /acento/);
  assert.match(texto(r), /variáveis/);
  assert.match(texto(r), /aspas/);
});

test('variáveis: nativo usa %%Campo%%, custom usa <<Campo>>', () => {
  assert.match(texto(problemas('SMS', { texto: 'Oi <<FirstName>> acesse' })), /nativa: use %%Campo%%/);
  assert.match(texto(problemas('RCS', { texto: 'Oi %%FirstName%%' })), /Custom: use <<Campo>>/);
  assert.match(texto(problemas('SMS', { texto: 'Oi %%Apelido%% acesse' })), /Variável sem coluna marcada.*Apelido/);
  assert.doesNotMatch(texto(problemas('SMS', { texto: 'Oi %%FirstName%% acesse' })), /Variável sem coluna/);
});

test('copyVazia()', () => {
  assert.equal(R.copyVazia(osFicticia({ copies: {} }), 'SMS'), true);
  assert.equal(R.copyVazia(osFicticia({ copies: { SMS: { texto: '  ' } } }), 'SMS'), true);
  assert.equal(R.copyVazia(osFicticia({ copies: { SMS: { texto: 'x' } } }), 'SMS'), false);
});

test('itensChecklist(): ids das seções fixas são "seção_item"', () => {
  const s = R.itensChecklist(osFicticia({ channels: [] }));
  assert.ok(s.every(sec => sec.itens.every(i => /^\d+_\d+$/.test(i.id))));
  assert.ok(!s.some(sec => sec.titulo === 'Por canal'));
});

test('itensChecklist(): seção "Por canal" hoje usa ids posicionais (muda ao trocar canais)', () => {
  const si = C.CHECKLIST.findIndex(([t]) => t === 'Por canal');
  const porCanal = (cs) => R.itensChecklist(osFicticia({ channels: cs })).find(s => s.titulo === 'Por canal').itens.filter(i => i.canal);
  const tres = porCanal(['E-mail', 'SMS', 'RCS']);
  const sms = porCanal(['SMS', 'RCS']);
  // Mesmo item de SMS recebe ids diferentes conforme a lista de canais: é o defeito que a fase 1.1 corrige.
  const idSmsComEmail = tres.find(i => i.canal === 'SMS').id;
  const idSmsSemEmail = sms.find(i => i.canal === 'SMS').id;
  assert.notEqual(idSmsComEmail, idSmsSemEmail);
  assert.equal(idSmsSemEmail, si + '_' + (C.CHECKLIST.find(([t]) => t === 'Por canal')[1].length + 0));
});
