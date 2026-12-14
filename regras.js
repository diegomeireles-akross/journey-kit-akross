/*
 * Regras puras da OS: checklist, validação de copy e campos da query.
 * Não dependem de DOM e rodam também no Node (testes em tests/).
 * Depende de: JKConteudo (conteudo.js), JKGeradores (geradores.js), carregados antes.
 */
(function (global) {
  'use strict';

  const C = global.JKConteudo, G = global.JKGeradores;
  const tem = (v) => String(v ?? '').trim().length > 0;

  const tipoDe = (o, c) => (C.TIPOS_CANAL[c] || []).includes(o.tipos[c]) ? o.tipos[c] : C.TIPO_PADRAO[c];
  function camposDaOS(o) {
    return G.campos({ canais: o.channels, tipoPessoa: o.personType, escolhas: o.query.campos || {}, personalizados: o.query.personalizados || [], colunasEntregues: o.segment.columns, camposReais: o.segment.camposReais || [] });
  }
  // Ids estáveis: "seção_item" nas seções fixas e "canal_<Canal>_<n>" na seção "Por canal"
  // (antes eram posicionais e trocavam de item quando um canal era marcado ou desmarcado).
  const idCanal = (c, k) => 'canal_' + c + '_' + k;
  function itensChecklist(o) {
    return C.CHECKLIST.map(([titulo, itens], si) => {
      const lista = itens.map((t, ii) => ({ id: si + '_' + ii, texto: t }));
      if (titulo === 'Por canal') (o.channels || []).forEach(c => (C.CHECKLIST_CANAL[c] || []).forEach((t, k) => lista.push({ id: idCanal(c, k), texto: t, canal: c })));
      return { titulo, itens: lista };
    }).filter(s => s.itens.length);
  }
  // Reproduz o algoritmo antigo (ids posicionais) para os canais da OS: { idAntigo: idNovo }.
  function mapaIdsAntigosDoChecklist(channels) {
    const si = C.CHECKLIST.findIndex(([t]) => t === 'Por canal');
    if (si < 0) return {};
    // No algoritmo antigo os itens de canal recomeçavam do 0 e colidiriam com itens fixos da seção;
    // como a seção não tem itens fixos, a correspondência é exata. Se um dia tiver, não há como separar.
    if (C.CHECKLIST[si][1].length) return {};
    const mapa = {};
    let ii = 0;
    (channels || []).forEach(c => (C.CHECKLIST_CANAL[c] || []).forEach((t, k) => { mapa[si + '_' + (ii++)] = idCanal(c, k); }));
    return mapa;
  }
  function problemasCopy(o, canal) {
    const regra = C.COPY[canal]; if (!regra) return [];
    const v = o.copies[canal] || {};
    const r = [];
    regra.partes.forEach(([k, rot, op]) => {
      const n = (v[k] || '').length;
      if (op.max && n > op.max) r.push(['erro', rot + ': ' + n + ' caracteres (máximo ' + op.max + ').']);
      if (op.palavras) { const w = (v[k] || '').trim() ? v[k].trim().split(/\s+/).length : 0; if (w > op.palavras) r.push(['aviso', rot + ': ' + w + ' palavras (referência ' + op.palavras + ').']); }
    });
    return r.concat(regra.regras(v), canal === 'SMS' ? problemasSMS(o) : [], C.REGRA_LINK(Object.values(v).join(' ')), problemasVariaveis(o, canal));
  }
  // ------------------------------------------------------------------ SMS: codificação e mensagens
  // GSM-7 (alfabeto padrão do SMS): 160 caracteres numa mensagem, 153 por parte quando é longa.
  // Qualquer caractere fora dele (ex.: á, ã, ç, ê, õ, emoji) muda a mensagem toda para UCS-2: 70 e 67.
  const GSM7 = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
  const GSM7_EXT = '^{}\\[~]|€\f'; // contam 2 caracteres cada
  const RE_VARIAVEL = /%%[A-Za-z0-9_]+%%|<<\$?[A-Za-z0-9_]+\$?>>/g;
  function smsSegmentos(texto, tamanhoVariavel) {
    const t = String(texto || '');
    const tam = Math.max(0, Number(tamanhoVariavel) || 0);
    const variaveis = (t.match(RE_VARIAVEL) || []).length;
    const semVar = t.replace(RE_VARIAVEL, '');
    const foraGsm = [...new Set([...semVar].filter(ch => !GSM7.includes(ch) && !GSM7_EXT.includes(ch)))];
    const ucs2 = foraGsm.length > 0;
    const unidades = (s) => ucs2 ? s.length : [...s].reduce((n, ch) => n + (GSM7_EXT.includes(ch) ? 2 : 1), 0);
    const estimado = unidades(semVar) + variaveis * tam;
    const [unico, parte] = ucs2 ? [70, 67] : [160, 153];
    return { codificacao: ucs2 ? 'UCS-2' : 'GSM-7', foraGsm, literal: t.length, variaveis, estimado, limite: unico,
      mensagens: estimado === 0 ? 0 : (estimado <= unico ? 1 : Math.ceil(estimado / parte)) };
  }
  const tamanhoVariavel = (o) => (o.tamVariavel === undefined || o.tamVariavel === '') ? C.SMS_TAMANHO_VARIAVEL : Number(o.tamVariavel);
  function problemasSMS(o) {
    const s = smsSegmentos((o.copies.SMS || {}).texto, tamanhoVariavel(o));
    const r = [];
    if (!s.literal) return r;
    if (s.codificacao === 'UCS-2') r.push(['aviso', 'Codificação UCS-2 por causa de ' + s.foraGsm.slice(0, 5).map(ch => '"' + ch + '"').join(', ') + ': o limite cai para 70 caracteres por mensagem (67 em mensagens longas).']);
    if (s.mensagens > 1) r.push(['aviso', 'Com ' + s.estimado + ' caracteres' + (s.variaveis ? ' (variáveis estimadas em ' + tamanhoVariavel(o) + ' cada)' : '') + ', o SMS vai em ' + s.mensagens + ' mensagens em ' + s.codificacao + ', cobradas uma a uma.']);
    return r;
  }
  function problemasVariaveis(o, canal) {
    if (canal === 'WibPush') return [];
    const texto = Object.values(o.copies[canal] || {}).join(' ');
    const tipo = tipoDe(o, canal), r = [];
    const nativas = [...texto.matchAll(/%%([A-Za-z0-9_]+)%%/g)].map(m => m[1]);
    const custom = [...texto.matchAll(/<<\$?([A-Za-z0-9_]+)\$?>>/g)].map(m => m[1]);
    if (tipo === 'custom' && nativas.some(n => !C.VARIAVEIS_SISTEMA.test(n))) r.push(['erro', 'Atividade Custom: use <<Campo>> nas variáveis, não %%Campo%%.']);
    if (tipo === 'nativo' && custom.length) r.push(['erro', 'Atividade nativa: use %%Campo%% nas variáveis, não <<Campo>>.']);
    const disponiveis = new Set(camposDaOS(o).filter(c => c.marcado).map(c => G.nomeSaida(c.expr).toLowerCase()));
    const faltam = [...new Set(nativas.concat(custom))].filter(n => !C.VARIAVEIS_SISTEMA.test(n) && !disponiveis.has(n.toLowerCase()));
    if (faltam.length) r.push(['aviso', 'Variável sem coluna marcada na DE de disparo: ' + faltam.join(', ') + '. Marque o campo no passo Segmento e queries.']);
    return r;
  }
  const copyVazia = (o, c) => !Object.values(o.copies[c] || {}).some(tem);

  function nomesDaOS(o) { return G.taxonomias(o.taxonomy, o.channels, o.messages, { numero: o.number, centroCusto: o.cost, tipos: Object.fromEntries((o.channels || []).map(c => [c, tipoDe(o, c)])) }); }
  // TOP e quarentena efetivos: o valor editado pela pessoa ou o sugerido. Não grava nada na OS.
  const topEfetivo = (o) => o.query.topManual ? (o.query.top || '') : G.sugerirTop(o.segment.total).top;
  const quarentenaEfetiva = (o) => (o.query.quarentena === undefined || o.query.quarentena === '') ? 7 : o.query.quarentena;
  function queriesDaOS(o) {
    const colunas = camposDaOS(o).filter(c => c.marcado).map(c => c.expr);
    const q = G.queries({ entrada: o.segment.entry, taxonomia: o.taxonomy, canais: o.channels, colunas, top: topEfetivo(o), quarentena: quarentenaEfetiva(o), numero: o.number, aleatorio: !!o.query.aleatorio });
    const faltam = camposInexistentes(o);
    if (q.disparo && faltam.length) q.avisos.unshift('ERRO: estes campos marcados não existem no segmento e a query vai falhar: ' + faltam.join(', ') + '. Desmarque ou corrija o nome.');
    return q;
  }
  function camposInexistentes(o) {
    return camposDaOS(o).filter(c => c.marcado && c.noSegmento === false).map(c => G.colunaOrigem(c.expr));
  }
  function itensQuery(o, q) {
    const b = G.base(o.taxonomy);
    if (!q.disparo) return [];
    const itens = [{ id: 'sql_disparo', nome: 'Query da DE de disparo', valor: q.disparo, dica: 'Teste no Query Studio e salve em QR_' + b + G.DISPARO + ' · destino ' + b + G.DISPARO + ' · Overwrite.' }];
    if (q.historico) itens.push({ id: 'sql_historico', nome: 'Query da DE de histórico', valor: q.historico, dica: 'Salve em QR_' + b + G.HISTORICO + ' · destino ' + b + G.HISTORICO + ' · Append. Roda depois da query de disparo.' });
    return itens;
  }
  const marcado = (o, id, valor) => !!valor && o.copiados[id]?.valor === valor;

  global.JKRegras = { smsSegmentos, tamanhoVariavel, nomesDaOS, topEfetivo, quarentenaEfetiva, queriesDaOS, camposInexistentes, itensQuery, marcado, idCanal, mapaIdsAntigosDoChecklist, tipoDe, camposDaOS, itensChecklist, problemasCopy, problemasVariaveis, copyVazia };
})(typeof window !== 'undefined' ? window : globalThis);
