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
    return r.concat(regra.regras(v), C.REGRA_LINK(Object.values(v).join(' ')), problemasVariaveis(o, canal));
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

  global.JKRegras = { idCanal, mapaIdsAntigosDoChecklist, tipoDe, camposDaOS, itensChecklist, problemasCopy, problemasVariaveis, copyVazia };
})(typeof window !== 'undefined' ? window : globalThis);
