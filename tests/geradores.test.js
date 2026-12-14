// Testes de caracterização: registram o comportamento ATUAL das regras de nomes e queries.
const test = require('node:test');
const assert = require('node:assert/strict');
const { G } = require('./carregar');

const B = '20260105_100001_MTC_A10_REN_A97_PRE_PRE_10MZBR1S13';

test('base(): remove sufixo de canal, versão e teste', () => {
  assert.equal(G.base(B + '_SMS'), B);
  assert.equal(G.base(B + '_RCS'), B);
  assert.equal(G.base(B + '_V2'), B);
  assert.equal(G.base(B + '_TEST'), B);
  assert.equal(G.base(' ' + B + ' '), B);
});

test('base(): fica só com a primeira de duas taxonomias emendadas ou em linhas', () => {
  assert.equal(G.base(B + '_SMS_' + B + '_RCS'), B);
  assert.equal(G.base(B + '_SMS\n' + B + '_RCS'), B);
});

test('base(): não corta blocos quando a taxonomia é curta', () => {
  assert.equal(G.base('20260105_100001_MTC_SMS'), '20260105_100001_MTC_SMS');
});

test('validarBase(): taxonomia correta não gera aviso', () => {
  assert.deepEqual(G.validarBase(B, '100001', '10MZBR1S13'), []);
});

test('validarBase(): aponta data, número, MTC, centro de custo e caracteres inválidos', () => {
  assert.deepEqual(G.validarBase('', '1', 'X'), ['Informe a taxonomia base (vem no campo Taxonomia da OS).']);
  const a = G.validarBase('2026010_10000X_ABC_A10_REN-X_10MZBR6B13', '100001', '10MZBR1S13');
  assert.ok(a.some(x => /1º bloco/.test(x)));
  assert.ok(a.some(x => /2º bloco/.test(x)));
  assert.ok(a.some(x => /3º bloco/.test(x)));
  assert.ok(a.some(x => /centro de custo da OS/.test(x)));
  assert.ok(a.some(x => /letras, números/.test(x)));
  assert.ok(G.validarBase('20260105_999_MTC_A10_10MZBR1S13', '100001').some(x => /difere da OS/.test(x)));
  assert.ok(G.validarBase('20260105_100001_MTC').some(x => /Taxonomia curta/.test(x)));
});

test('taxonomias(): nomes das DEs, queries e automação com sufixos em maiúsculas', () => {
  const t = G.taxonomias(B + '_SMS', ['SMS'], {}, { numero: '100001', centroCusto: '10MZBR1S13' });
  assert.equal(t.base, B);
  assert.deepEqual(t.avisos, []);
  const de = t.grupos[0].itens.map(i => i.valor);
  assert.deepEqual(de, [B + '_DISPARO', B + '_HISTORICO', 'QR_' + B + '_DISPARO', 'QR_' + B + '_HISTORICO', 'AUT_' + B]);
});

test('taxonomias(): jornada, teste e atividades por canal na ordem padrão', () => {
  const t = G.taxonomias(B, ['RCS', 'SMS'], { RCS: 2 }, {});
  const jb = t.grupos.find(g => g.titulo === 'Journey Builder').itens.map(i => i.valor);
  assert.deepEqual(jb, [B, B + '_test', B + '_SMS_1', B + '_RCS_1', B + '_RCS_2']);
});

test('taxonomias(): callbacks de RCS/WhatsApp e de e-mail custom; versão V2', () => {
  const t = G.taxonomias(B, ['RCS', 'E-mail'], {}, { tipos: { 'E-mail': 'custom' } });
  const cb = t.grupos.find(g => /Callbacks/.test(g.titulo));
  assert.ok(cb.opcional);
  assert.deepEqual(cb.itens.map(i => i.valor), [B + '_CALLBACK_EML_1', B + '_API_EML_CB', B + '_CALLBACK_RCS_1', B + '_API_RCS_1']);
  assert.equal(t.grupos.at(-1).itens[0].valor, B + '_V2');
});

test('taxonomias(): sem e-mail custom não há callback de e-mail; sem canal há aviso', () => {
  const t = G.taxonomias(B, ['E-mail'], {}, {});
  assert.ok(!t.grupos.some(g => /Callbacks/.test(g.titulo)));
  assert.ok(G.taxonomias(B, [], {}, {}).avisos.some(a => /Nenhum canal/.test(a)));
});

test('queries(): sem entrada não gera SQL', () => {
  const q = G.queries({ entrada: '', taxonomia: B, canais: ['SMS'] });
  assert.equal(q.disparo, '');
  assert.match(q.avisos[0], /nome da segmentação/);
});

test('queries(): um canal, com quarentena, entrada com "ent." e colchetes', () => {
  const q = G.queries({ entrada: 'ent.[20260105_100001_MTC_X]', taxonomia: B, canais: ['SMS'], top: '', quarentena: 7, numero: '100001' });
  assert.equal(q.disparo, [
    'SELECT',
    '    DE1.SubscriberKey,',
    '    DE1.NBP_ADS_FLAG AS Flag_Superabordagem,',
    '    GETDATE() AS Data_Entrada',
    'FROM ent.[20260105_100001_MTC_X] DE1',
    'WHERE DE1.NBP_ADS_FLAG = 1',
    '    AND (DE1.FormattedE164PhoneNumber IS NOT NULL AND LEN(DE1.FormattedE164PhoneNumber) = 13)',
    '    AND NOT EXISTS (',
    '        SELECT DE2.SubscriberKey',
    '        FROM [' + B + '_HISTORICO] DE2',
    '        WHERE DE2.SubscriberKey = DE1.SubscriberKey',
    '            AND CONVERT(DATE, DE2.Data_Entrada, 23) > DATEADD(DAY, -7, GETDATE())',
    '    )',
  ].join('\n'));
  assert.equal(q.historico, 'SELECT *\nFROM [' + B + '_DISPARO]');
  assert.deepEqual(q.avisos, []);
});

test('queries(): multicanal usa OU entre filtros de contato e avisa', () => {
  const q = G.queries({ entrada: 'X_100001', taxonomia: B, canais: ['E-mail', 'SMS', 'Push'], quarentena: 7 });
  assert.match(q.disparo, /AND \(\n        DE1\.EmailAddress IS NOT NULL\n        OR \(DE1\.FormattedE164PhoneNumber/);
  assert.match(q.disparo, /OR DE1\.Contract_Id_Minha_Claro_Movel IS NOT NULL/);
  assert.ok(q.avisos.some(a => /multicanal/.test(a)));
});

test('queries(): TOP e sem quarentena', () => {
  const q = G.queries({ entrada: 'X_100001', taxonomia: B, canais: ['SMS'], top: '150.000', quarentena: 0, numero: '100001' });
  assert.match(q.disparo, /^SELECT TOP 150000\n/);
  assert.doesNotMatch(q.disparo, /NOT EXISTS/);
  assert.ok(q.avisos.some(a => /Sem quarentena/.test(a)));
});

test('queries(): avisa quando a entrada não contém o número do Hike', () => {
  const q = G.queries({ entrada: 'OUTRA_DE', taxonomia: B, canais: ['SMS'], numero: '100001', quarentena: 7 });
  assert.ok(q.avisos.some(a => /não contém o número do Hike/.test(a)));
});

test('queries(): colunas escolhidas, SubscriberKey sempre primeiro e obrigatórios no fim', () => {
  const q = G.queries({ entrada: 'X', taxonomia: B, canais: ['RCS'], quarentena: 7,
    colunas: ['GETDATE() AS Data_Entrada', 'RCS_Available_Flag AS RCS_Communication', 'NBP_ADS_FLAG AS Flag_Superabordagem', 'nome inválido!'] });
  assert.deepEqual(q.colunas, ['DE1.SubscriberKey', 'DE1.RCS_Available_Flag AS RCS_Communication', 'GETDATE() AS Data_Entrada', 'DE1.NBP_ADS_FLAG AS Flag_Superabordagem']);
  assert.ok(q.avisos.some(a => /Coluna ignorada/.test(a)));
  assert.ok(q.avisos.some(a => /SubscriberKey é obrigatório/.test(a)));
});

test('sugerirTop(): até 500 mil sem TOP; acima, 25% arredondado para cima', () => {
  assert.equal(G.sugerirTop('').top, '');
  assert.equal(G.sugerirTop('500.000').top, '');
  assert.equal(G.sugerirTop('500001').top, '125001');
  assert.equal(G.sugerirTop('1.000.000').top, '250000');
});

test('campos(): obrigatórios e padrões por canal', () => {
  const marcados = (ctx) => G.campos(Object.assign({ escolhas: {}, personalizados: [] }, ctx)).filter(c => c.marcado).map(c => c.id);
  assert.deepEqual(marcados({ canais: ['E-mail'], tipoPessoa: 'PF' }), ['SubscriberKey', 'Flag_Superabordagem', 'Data_Entrada', 'FirstName', 'EmailAddress']);
  assert.deepEqual(marcados({ canais: ['SMS'], tipoPessoa: 'PF' }), ['SubscriberKey', 'Flag_Superabordagem', 'Data_Entrada', 'FirstName', 'FormattedE164PhoneNumber', 'Operadora_SMS']);
  assert.ok(marcados({ canais: ['RCS'] }).includes('RCS_Communication'));
});

test('campos(): pessoa jurídica marca Razao_Social', () => {
  const ids = G.campos({ canais: ['SMS'], tipoPessoa: 'Pessoa Jurídica', escolhas: {}, personalizados: [] }).filter(c => c.marcado).map(c => c.id);
  assert.ok(ids.includes('Razao_Social'));
  const pf = G.campos({ canais: ['SMS'], tipoPessoa: 'PF', escolhas: {}, personalizados: [] }).filter(c => c.marcado).map(c => c.id);
  assert.ok(!pf.includes('Razao_Social'));
});

test('limparEntrada() e lerCamposColados()', () => {
  assert.equal(G.limparEntrada(' ent.[A B] '), 'A_B');
  assert.deepEqual(G.lerCamposColados('Name\tData Type\nSubscriberKey\tText\nTelefone_SMS\tText\nsubscriberkey\tText'), ['SubscriberKey', 'Telefone_SMS']);
  assert.deepEqual(G.lerCamposColados('A, B; C'), ['A', 'B', 'C']);
});
