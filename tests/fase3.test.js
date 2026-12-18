// Fase 3: SMS GSM-7 × UCS-2, fonte única de canais, versão das regras e amostra aleatória.
const test = require('node:test');
const assert = require('node:assert/strict');
const { C, G, R, H, osFicticia } = require('./carregar');
const K = globalThis.JKCanais;

test('SMS: GSM-7 até 160 numa mensagem; acima, partes de 153', () => {
  assert.deepEqual(R.smsSegmentos('a'.repeat(160), 15).mensagens, 1);
  assert.deepEqual(R.smsSegmentos('a'.repeat(161), 15).mensagens, 2);
  assert.deepEqual(R.smsSegmentos('a'.repeat(306), 15).mensagens, 2);
  assert.deepEqual(R.smsSegmentos('a'.repeat(307), 15).mensagens, 3);
  assert.equal(R.smsSegmentos('Olá', 15).codificacao, 'UCS-2');
  assert.equal(R.smsSegmentos('Promocao é à Ç', 15).codificacao, 'GSM-7', 'é, à e Ç fazem parte do GSM-7');
});

test('SMS: UCS-2 com 70 numa mensagem e partes de 67', () => {
  assert.equal(R.smsSegmentos('ã' + 'a'.repeat(69), 15).mensagens, 1);
  assert.equal(R.smsSegmentos('ã' + 'a'.repeat(70), 15).mensagens, 2);
  assert.equal(R.smsSegmentos('ã' + 'a'.repeat(133), 15).mensagens, 2);
  assert.equal(R.smsSegmentos('ã' + 'a'.repeat(134), 15).mensagens, 3);
});

test('SMS: caracteres da tabela estendida contam 2; variáveis pelo tamanho estimado', () => {
  assert.equal(R.smsSegmentos('{}', 15).estimado, 4);
  const s = R.smsSegmentos('Oi %%FirstName%%, acesse <<Link>>', 15);
  assert.equal(s.variaveis, 2);
  assert.equal(s.estimado, 'Oi , acesse '.length + 30);
  assert.equal(R.smsSegmentos('Oi %%FirstName%%', 40).estimado, 3 + 40);
});

test('SMS: avisos de UCS-2 e de várias mensagens, mantendo o erro de acento', () => {
  const o = osFicticia({ copies: { SMS: { texto: 'Promoção imperdível: acesse https://exemplo.com.br/' + 'x'.repeat(40) } } });
  const r = R.problemasCopy(o, 'SMS');
  assert.ok(r.some(([t, m]) => t === 'erro' && /acento ou cedilha/.test(m)));
  assert.ok(r.some(([t, m]) => t === 'aviso' && /UCS-2 por causa de "ç", "ã", "í"/.test(m)));
  assert.ok(r.some(([t, m]) => t === 'aviso' && /vai em 2 mensagens em UCS-2/.test(m)));
  o.tamVariavel = 50; o.copies.SMS.texto = 'Oi %%FirstName%% acesse ' + 'a'.repeat(100);
  assert.ok(R.problemasCopy(o, 'SMS').some(([, m]) => /variáveis estimadas em 50 cada/.test(m)));
  assert.equal(R.tamanhoVariavel(osFicticia()), C.SMS_TAMANHO_VARIAVEL);
});

test('canais: uma única fonte para lista, ordem e sufixos', () => {
  assert.equal(C.CANAIS, K.LISTA);
  assert.equal(G.SUFIXO, K.SUFIXO);
  assert.deepEqual(K.LISTA, ['E-mail', 'SMS', 'RCS', 'Push', 'WhatsApp', 'WibPush']);
  assert.deepEqual(K.SUFIXO, { 'E-mail': 'EML', SMS: 'SMS', RCS: 'RCS', Push: 'PSH', WhatsApp: 'WPP', WibPush: 'WIB' });
});

test('canais: "WPS" é lido como WibPush (não vira WhatsApp por aproximação)', () => {
  const tx = H.corrigirTaxonomias('20261207 107035 MTC A21 ADS C51 ADS MOV 10MZBR6B13 WPS', { centrosCusto: C.CENTROS_CUSTO });
  assert.deepEqual(tx.sufixos, ['WPS']);
  assert.equal(K.CANAL_DO_SUFIXO[tx.sufixos[0]], 'WibPush');
  assert.equal(G.base('20261207_107035_MTC_A21_ADS_C51_ADS_MOV_10MZBR6B13_WPS'), '20261207_107035_MTC_A21_ADS_C51_ADS_MOV_10MZBR6B13');
});

test('domínios corporativos: mesma lista no diagnóstico e na correção de e-mail', () => {
  ['pessoa@claro.com.br', 'pessoa@akross.com.br', 'pessoa@embratel.com.br', 'pessoa@globalhitss.com', 'pessoa@netservicos.com.br'].forEach(e => assert.ok(K.ehCorporativo(e), e));
  ['pessoa@gmail.com', 'pessoa@exemplo.com.br', 'pessoa@clarofalso.com'].forEach(e => assert.ok(!K.ehCorporativo(e), e));
});

test('versão das regras exportada', () => {
  assert.match(C.RULES_VERSION, /^\d{4}\.\d{2}\.\d+$/);
  assert.match(C.RULES_REVIEWED_AT, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(C.AVISO_SHORTCODE, /6885.*6887/);
});

test('query: amostra aleatória só quando ligada e com TOP', () => {
  const B = '20260105_100001_MTC_A10_REN_A97_PRE_PRE_10MZBR1S13';
  const base = { entrada: 'X_100001', taxonomia: B, canais: ['SMS'], quarentena: 7, numero: '100001' };
  assert.doesNotMatch(G.queries(Object.assign({ top: '1000' }, base)).disparo, /ORDER BY/);
  assert.doesNotMatch(G.queries(Object.assign({ aleatorio: true }, base)).disparo, /ORDER BY/);
  const q = G.queries(Object.assign({ top: '1000', aleatorio: true }, base));
  assert.match(q.disparo, /^SELECT TOP 1000[\s\S]*\n {4}\)\nORDER BY NEWID\(\)$/);
  assert.ok(q.avisos.some(a => /Amostra aleatória/.test(a)));
});
