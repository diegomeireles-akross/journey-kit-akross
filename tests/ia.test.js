// Claude no app: pedidos, leitura das respostas, conferências e chamada à API (com fetch falso).
const test = require('node:test');
const assert = require('node:assert/strict');
const { C, osFicticia } = require('./carregar');
const IA = globalThis.JKIA, D = globalThis.JKDados;

// localStorage mínimo para a configuração da chave.
const guardado = {};
globalThis.localStorage = { getItem: k => (k in guardado ? guardado[k] : null), setItem: (k, v) => { guardado[k] = String(v); }, removeItem: k => { delete guardado[k]; } };

const os = () => { const o = osFicticia({ channels: ['SMS', 'RCS'], requester: 'Pessoa Sintética', description: 'RCS para habilitados e SMS para os demais. DDDs bloqueados 79 e 84.', segment: { entry: '20260105_100001_MTC_A10_REN_A97_PRE_PRE_10MZBR1S13', total: '372.362' } }); D.migrarOS(o); return o; };

test('regras do processo vão em todo pedido e não têm credenciais', () => {
  const s = IA.SISTEMA();
  assert.match(s, /ENT\./);
  assert.match(s, /CAST\(campo AS INT\)/);
  assert.match(s, /Journey Data/);
  assert.match(s, /6885/);
  assert.doesNotMatch(s, /[A-Za-z0-9+/]{32,}={0,2}/);
});

test('pedidos: leitura, query e jornada levam a OS e o formato esperado', () => {
  const o = os();
  const l = IA.pedidoLeitura(o, true);
  assert.match(l, /O PDF anexo é a OS do Hike/);
  assert.match(l, /DDDs bloqueados 79 e 84/);
  assert.match(l, /"campos": \[/);
  assert.match(IA.pedidoLeitura(o, false), /Não há PDF anexo/);
  const q = IA.pedidoQuery(o, { nomeEntrada: 'X_I', compartilhada: true, colunas: 'SubscriberKey Text 254\nFLG_RCS_HABILITADO Decimal 38,4' });
  assert.match(q, /DE DE ENTRADA: X_I \(em Shared Data Extensions: use ENT\.\)/);
  assert.match(q, /FLG_RCS_HABILITADO Decimal 38,4/);
  assert.match(q, /_DISPARO/);
  assert.match(IA.pedidoJornada(o), /"tipo": "split"/);
});

test('extrairJSON: aceita JSON puro, cercado ou com frase em volta', () => {
  assert.deepEqual(IA.extrairJSON('{"a":1}'), { a: 1 });
  assert.deepEqual(IA.extrairJSON('Aqui está:\n```json\n{"a":2}\n```'), { a: 2 });
  assert.deepEqual(IA.extrairJSON('Resultado: {"a":3} fim'), { a: 3 });
  assert.throws(() => IA.extrairJSON('sem json'), /não veio em JSON/);
});

test('normalizarLeitura: descarta campos e canais desconhecidos', () => {
  const r = IA.normalizarLeitura({ resumo: ' ok ', campos: [{ campo: 'end', valor: '31/12/2026', motivo: 'na descrição' }, { campo: 'inventado', valor: 'x' }, { campo: 'start', valor: '' }],
    copies: { SMS: { texto: 'Oi' }, Fax: { texto: 'x' }, RCS: { texto: '', botao: 'Ver' } }, regras: ['DDD 79 e 84', ''], perguntas: 'não é lista' });
  assert.equal(r.resumo, 'ok');
  assert.deepEqual(r.campos.map(c => c.campo), ['end']);
  assert.deepEqual(Object.keys(r.copies), ['SMS', 'RCS']);
  assert.deepEqual(r.copies.RCS, { botao: 'Ver' });
  assert.deepEqual(r.regras, ['DDD 79 e 84']);
  assert.deepEqual(r.perguntas, []);
});

test('normalizarQuery: confere apelidos, Decimal 38, chave e comandos proibidos', () => {
  const r = IA.normalizarQuery({ disparo: { sql: 'SELECT e.SubscriberKey, CAST(e.FLG AS INT) AS FLG_RCS, GETDATE() AS Data_Entrada FROM ENT.[X] e' }, historico: { sql: 'DELETE FROM X' },
    camposDE: [{ nome: 'SubscriberKey', tipo: 'Text', tamanho: '254' }, { nome: 'Data_Entrada', tipo: 'Date' }, { nome: 'FLG_DENTRO_CAP', tipo: 'Decimal', tamanho: '38,4' }] });
  assert.equal(r.disparo.acao, 'Overwrite');
  assert.equal(r.historico.acao, 'Append');
  const a = r.avisos.join(' | ');
  assert.match(a, /"flg_rcs" não está na lista/);
  assert.match(a, /FLG_DENTRO_CAP está como Decimal 38/);
  assert.match(a, /Nenhum campo marcado como chave primária/);
  assert.match(a, /altera dados/);
  assert.throws(() => IA.normalizarQuery({ disparo: {} }), /não trouxe a query/);
  // CAST(... AS INT) não conta como apelido
  const ok = IA.normalizarQuery({ disparo: { sql: 'SELECT CAST(LEFT(e.A, 2) AS INT) AS A, e.B FROM ENT.[X] e WHERE NOT EXISTS (SELECT 1 FROM [H] h WHERE h.B = e.B)' }, camposDE: [{ nome: 'A', pk: true }, { nome: 'B' }] });
  assert.deepEqual(ok.avisos, []);
});

test('normalizarJornada: mantém só nós válidos e limita a profundidade', () => {
  const r = IA.normalizarJornada({ entrada: { fonte: 'DE X' }, fluxo: [{ tipo: 'split', nome: 'Recebe RCS?', caminhos: [{ rotulo: 'Sim', fluxo: [{ tipo: 'envio', canal: 'RCS' }, { tipo: 'bomba' }] }] }, { tipo: 'saida' }, 'lixo'] });
  assert.equal(r.entrada.fonte, 'DE X');
  assert.equal(r.fluxo.length, 2);
  assert.deepEqual(r.fluxo[0].caminhos[0].fluxo.map(n => n.tipo), ['envio']);
});

test('jornadaPadrao: RCS + SMS vira split pela flag de RCS', () => {
  const j = IA.jornadaPadrao(os());
  assert.equal(j.fluxo[0].tipo, 'split');
  assert.deepEqual(j.fluxo[0].caminhos.map(c => c.fluxo[0].canal), ['RCS', 'SMS']);
  assert.match(j.entrada.fonte, /_DISPARO$/);
});

test('custo estimado por modelo, com cache', () => {
  assert.equal(IA.custo('claude-sonnet-5-5', { input_tokens: 1e6, output_tokens: 1e5 }), 2 + 1);
  assert.ok(Math.abs(IA.custo('claude-opus-5-5', { cache_read_input_tokens: 1e6 }) - 0.2) < 1e-9);
});

test('chave: formato, guardada à parte e fora do backup', () => {
  assert.ok(IA.chaveParece('sk-ant-api03-' + 'a'.repeat(40)));
  assert.ok(!IA.chaveParece('minha-senha'));
  IA.gravarConfig({ chave: 'sk-ant-api03-' + 'b'.repeat(40), modelo: 'claude-sonnet-5-5' });
  const backup = JSON.stringify(D.paraPersistir({ os: [os()] }));
  assert.doesNotMatch(backup, /sk-ant/);
});

test('chamar: cabeçalhos da API, PDF em cache, custo registrado', async () => {
  IA.gravarConfig({ chave: 'sk-ant-api03-' + 'c'.repeat(40), modelo: 'claude-sonnet-5-5', gastos: {} });
  let pedido = null;
  globalThis.fetch = async (url, init) => { pedido = { url, init, corpo: JSON.parse(init.body) };
    return { ok: true, status: 200, json: async () => ({ content: [{ type: 'thinking', thinking: '...' }, { type: 'text', text: '{"ok":true}' }], usage: { input_tokens: 1000, output_tokens: 500 }, stop_reason: 'end_turn' }) }; };
  const r = await IA.chamar({ pedido: 'Teste', pdfBase64: 'JVBERi0=' });
  assert.equal(pedido.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(pedido.init.headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.equal(pedido.init.headers['anthropic-version'], '2023-06-01');
  assert.equal(pedido.corpo.model, 'claude-sonnet-5-5');
  assert.equal(pedido.corpo.messages[0].content[0].type, 'document');
  assert.deepEqual(pedido.corpo.messages[0].content[0].cache_control, { type: 'ephemeral' });
  assert.equal(pedido.corpo.system[0].cache_control.type, 'ephemeral');
  assert.equal(r.texto, '{"ok":true}');
  assert.ok(r.custo > 0 && IA.gastoDoMes() === r.custo);
});

test('chamar: erro 401 vira mensagem clara; sem chave pede configuração', async () => {
  globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({ error: { type: 'authentication_error', message: 'invalid x-api-key' } }) });
  await assert.rejects(IA.chamar({ pedido: 'x' }), /Chave de API inválida/);
  IA.gravarConfig({ chave: '' });
  await assert.rejects(IA.chamar({ pedido: 'x' }), /Configure sua chave/);
});

test('chamar: streaming lê os pedaços de texto', async () => {
  IA.gravarConfig({ chave: 'sk-ant-api03-' + 'd'.repeat(40) });
  const eventos = [
    { type: 'message_start', message: { usage: { input_tokens: 10 } } },
    { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Olá, ' } },
    { type: 'content_block_delta', delta: { type: 'text_delta', text: 'mundo' } },
    { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 5 } },
  ].map(e => 'event: x\ndata: ' + JSON.stringify(e) + '\n\n').join('');
  const bytes = new TextEncoder().encode(eventos);
  globalThis.fetch = async () => ({ ok: true, status: 200, body: { getReader: () => { let lido = false; return { read: async () => lido ? { done: true } : (lido = true, { value: bytes, done: false }) }; } } });
  const parciais = [];
  const r = await IA.chamar({ turnos: [{ role: 'user', content: 'oi' }], stream: true, aoEscrever: t => parciais.push(t) });
  assert.equal(r.texto, 'Olá, mundo');
  assert.deepEqual(parciais, ['Olá, ', 'Olá, mundo']);
  assert.equal(r.uso.output_tokens, 5);
});
