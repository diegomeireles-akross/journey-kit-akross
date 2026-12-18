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

  // ------------------------------------------------------------------ checklist verificado pelo sistema
  // Cada item do checklist é de um de três tipos:
  //  auto   — o app confirma ou refuta só com os dados da OS; quando confirma, o item conta como feito
  //           ("verificado pelo sistema"), com a evidência à vista e a opção de contestar;
  //  apoio  — a ação acontece fora do app (Marketing Cloud, Teams, e-mail): o app mostra o que já sabe
  //           como evidência, mas quem marca é a pessoa;
  //  (sem regra) — exige julgamento humano.
  // Estados: ok, divergente (o app achou um problema) e pendente (não deu para verificar ainda).
  const CONDICIONAIS = new Set(['0_2', '0_3', '1_5', '2_2']); // podem ser marcados como "não se aplica"
  const copiado = (o, id, valor) => !!o.copiados[id] && (!valor || o.copiados[id].valor === valor);
  const quandoCopiado = (o, id) => o.copiados[id] ? ' em ' + o.copiados[id].em.slice(8, 10) + '/' + o.copiados[id].em.slice(5, 7) : '';
  function verificarChecklist(o, ctx) {
    const c = ctx || {};
    const cs = o.channels || [];
    const nomes = Object.fromEntries(nomesDaOS(o).grupos.flatMap(g => g.itens).map(i => [i.id, i.valor]));
    const v = {};
    const auto = (id, estado, evidencia, alvo) => { v[id] = { tipo: 'auto', estado, evidencia: [].concat(evidencia), alvo }; };
    const apoio = (id, evidencia, alvo) => { const e = [].concat(evidencia).filter(Boolean); if (e.length) v[id] = { tipo: 'apoio', estado: 'info', evidencia: e, alvo }; };
    const nomeCopiado = (id, rot) => nomes[id] ? rot + ' ' + nomes[id] + (copiado(o, id, nomes[id]) ? ': nome copiado' + quandoCopiado(o, id) + '.' : ': nome ainda não copiado no app.') : '';

    // 0_0 plataforma única (campo "Arquitetura Martech" do Hike) e título sem taxonomia
    const plat = String(o.architecture || '').trim(), titulo = String(o.title || '');
    const titTax = /\d{8}_\d+_MTC/i.test(titulo);
    if (!plat) auto('0_0', titTax ? 'divergente' : 'pendente', ['Arquitetura Martech não informada na OS.'].concat(titTax ? ['O título contém taxonomia.'] : []), titTax ? 'title' : 'architecture');
    else {
      // No Hike o valor aparece como "SMC (Salesforce)"; vale qualquer grafia do Marketing Cloud, desde que seja uma só.
      const unica = /journey|smc|salesforce|marketing cloud/i.test(plat) && !/[,;/+]|\s e\s/i.test(plat);
      auto('0_0', unica && !titTax ? 'ok' : 'divergente', ['Arquitetura Martech: ' + plat + (unica ? ' (só o Marketing Cloud).' : ' (mais de uma plataforma ou não é o Marketing Cloud).'), titTax ? 'O título contém taxonomia.' : 'Título sem taxonomia.'], unica ? 'title' : 'architecture');
    }
    // 0_1 e-mail corporativo
    if (!String(o.strategyEmail || '').trim()) auto('0_1', 'pendente', 'E-mail do responsável não informado na OS.', 'strategyEmail');
    else if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(String(o.strategyEmail).trim())) auto('0_1', 'divergente', 'O e-mail lido não é um endereço válido (provável erro de leitura do PDF): confira e corrija.', 'strategyEmail');
    else { const ok = global.JKCanais.ehCorporativo(o.strategyEmail); auto('0_1', ok ? 'ok' : 'divergente', 'Domínio do e-mail: ' + String(o.strategyEmail).split('@').pop() + (ok ? ' (corporativo).' : ' (fora da lista corporativa).'), 'strategyEmail'); }
    // 0_2 aprovação de Produto (apoio)
    apoio('0_2', String(o.preapproved || '').trim() ? 'Pré-aprovado na OS: ' + o.preapproved + '.' : '');
    // 0_3 credenciais (apoio: só canais Custom precisam)
    const custom = cs.filter(x => tipoDe(o, x) === 'custom');
    apoio('0_3', custom.length ? 'Canais Custom nesta OS: ' + custom.join(', ') + '. As credenciais ficam no cofre da equipe, nunca no app.' : 'Nenhum canal Custom: credenciais APIGee não são necessárias.');
    // 0_4 colunas de personalização e medição
    const reais = (o.segment.camposReais || []).length;
    const semColuna = cs.flatMap(x => problemasVariaveis(o, x).filter(r => /Variável sem coluna/.test(r[1])).map(r => x + ': ' + r[1]));
    if (!reais) auto('0_4', semColuna.length ? 'divergente' : 'pendente', semColuna.length ? semColuna : 'Cole os campos reais do segmento em Segmento e queries para o app conferir.', 'passo:queries');
    else {
      const falta = camposInexistentes(o);
      auto('0_4', falta.length || semColuna.length ? 'divergente' : 'ok', (falta.length ? ['Campos marcados que não existem no segmento: ' + falta.join(', ') + '.'] : ['Todos os campos marcados existem no segmento (' + reais + ' colunas conferidas).']).concat(semColuna), 'passo:queries');
    }
    // 0_5 segmento localizado
    if (String(o.segment.entry || '').trim()) auto('0_5', 'ok', 'Segmento: ' + o.segment.entry + (o.segment.sourceComment ? ' (do comentário do DBM no Hike).' : ' (informado no app).'), 'passo:queries');
    else auto('0_5', 'pendente', 'Segmento ainda não informado: aguarde o DBM ou cole o nome em Segmento e queries.', 'passo:queries');
    // 1_1 a 1_4: ações no Marketing Cloud, com os nomes como evidência
    apoio('1_1', nomeCopiado('de_disparo', 'DE'));
    apoio('1_2', nomeCopiado('de_historico', 'DE'));
    const sqlCop = ['sql_disparo', 'ia_q_disparo'].some(id => o.copiados[id]) && ['sql_historico', 'ia_q_historico'].some(id => o.copiados[id]);
    apoio('1_3', [nomeCopiado('qr_disparo', 'Query'), nomeCopiado('qr_historico', 'Query'), sqlCop ? 'SQL de disparo e de histórico copiados no app.' : 'SQL ainda não copiado no app.']);
    apoio('1_4', nomeCopiado('automacao', 'Automação AUT_ ·'));
    // 1_6 regras da query gerada pelo app
    const q = queriesDaOS(o);
    if (!q.disparo) auto('1_6', 'pendente', 'Sem query: informe o segmento de entrada.', 'passo:queries');
    else {
      const sql = q.disparo, falhas = [], oks = [];
      (/\bent\.\[/i.test(sql) ? oks : falhas).push('prefixo ent. na DE de entrada');
      if (cs.some(x => ['SMS', 'RCS', 'WhatsApp'].includes(x))) (/LEN\([^)]*\)\s*=\s*13/i.test(sql) ? oks : falhas).push('telefone com 13 dígitos');
      if (Number(quarentenaEfetiva(o)) > 0) (/NOT EXISTS/i.test(sql) && /DATEADD\(DAY,\s*-\d+/i.test(sql) ? oks : falhas).push('quarentena de ' + quarentenaEfetiva(o) + ' dias');
      const total = Number(String(o.segment.total || '').replace(/\D/g, ''));
      if (total > 500000) (/SELECT TOP \d+/i.test(sql) ? oks : falhas).push('corte de volume (base acima de 500 mil)');
      auto('1_6', falhas.length ? 'divergente' : 'ok', (oks.length ? ['Confere: ' + oks.join(', ') + '.'] : []).concat(falhas.length ? ['Falta: ' + falhas.join(', ') + '.'] : []), 'passo:queries');
    }
    // 2_0 entrada e reentrada (apoio)
    apoio('2_0', [o.recurrence ? 'Recorrência na OS: ' + o.recurrence + '.' : '', nomeCopiado('jornada', 'Jornada')]);
    // 2_5 criativos (apoio: copy validada no app)
    const comErro = cs.filter(x => problemasCopy(o, x).some(r => r[0] === 'erro'));
    const vazios = cs.filter(x => copyVazia(o, x));
    apoio('2_5', cs.length ? (vazios.length ? 'Sem texto no app: ' + vazios.join(', ') + '. ' : '') + (comErro.length ? 'Copy com erro: ' + comErro.join(', ') + '.' : (vazios.length ? '' : 'Copy de todos os canais validada no app.')) : '', 'passo:copy');
    // 4_3 prints (apoio: só existem na aba aberta)
    if (c.prints) apoio('4_3', c.prints + (c.prints > 1 ? ' prints anexados' : ' print anexado') + ' no passo Ativação (só nesta aba).');
    // 4_4 checklist de ativação gerado
    const ppt = (o.events || []).filter(e => /Checklist de Ativação gerado/.test(e.type)).pop();
    auto('4_4', ppt ? 'ok' : 'pendente', ppt ? 'PPT gerado no app em ' + ppt.at.slice(8, 10) + '/' + ppt.at.slice(5, 7) + ', com os canais da OS (' + cs.join(', ') + ').' : 'Gere o Checklist de Ativação no passo Ativação.', 'passo:ativacao');
    // 5_0 e-mail ao SMIT (apoio)
    apoio('5_0', o.copiados.email_smit ? 'Texto do e-mail ao SMIT copiado no app' + quandoCopiado(o, 'email_smit') + '.' : '', 'passo:ativacao');
    // 5_2 agendamento (apoio)
    apoio('5_2', [o.end ? 'End Date = fim da OS: ' + o.end + '.' : 'Fim da OS não informado.', o.recurrence ? 'Recorrência na OS: ' + o.recurrence + '.' : '']);
    // 5_3 ticket finalizado no Hike (pela etapa registrada no app)
    const fim = ['Produção', 'Ativação Nova Versão / Finalização'].includes(o.stage);
    auto('5_3', fim ? 'ok' : 'pendente', 'Etapa registrada no app: ' + (o.stage || '—') + (fim ? '.' : '. Atualize a etapa (topo da OS ou reimportando o PDF) quando o Hike for finalizado.'));
    // 5_4 evidências ao solicitante (apoio)
    apoio('5_4', o.copiados.email_solicitante ? 'Texto do e-mail de evidências copiado no app' + quandoCopiado(o, 'email_solicitante') + '.' : '', 'passo:ativacao');
    // Por canal
    if (cs.includes('SMS')) {
      const pv = problemasVariaveis(o, 'SMS').filter(r => /nativa/.test(r[1]));
      if (copyVazia(o, 'SMS')) auto('canal_SMS_3', 'pendente', 'Sem texto de SMS no app.', 'passo:copy');
      else auto('canal_SMS_3', pv.length ? 'divergente' : 'ok', pv.length ? pv.map(r => r[1]) : 'Nenhuma variável fora do formato %%Campo%% no texto de SMS.', 'passo:copy');
    }
    if (cs.includes('WibPush')) {
      const p = problemasCopy(o, 'WibPush').filter(r => r[0] === 'erro');
      apoio('canal_WibPush_0', [copyVazia(o, 'WibPush') ? 'Sem texto de WibPush no app.' : (p.length ? 'Texto com problema: ' + p.map(r => r[1]).join(' ') : 'Texto sem acento, emoji ou variável.'), nomes.atv_WIB_1 ? 'Atividade com sufixo _WIB: ' + nomes.atv_WIB_1 + '.' : ''], 'passo:copy');
    }
    if (cs.includes('E-mail')) {
      const t = Object.values(o.copies['E-mail'] || {}).join(' ');
      if (t) apoio('canal_E-mail_0', [/opencounter/i.test(t) ? 'Tag de tracking presente no HTML do app.' : 'Tag de tracking não encontrada no texto do app.', /unsub_center_url/i.test(t) ? '%%unsub_center_url%% presente.' : '%%unsub_center_url%% não encontrado no texto do app.'], 'passo:copy');
    }
    if (cs.includes('Push')) apoio('canal_Push_0', camposDaOS(o).some(x => x.marcado && /Phone_PUSH/.test(x.expr)) ? 'Phone_PUSH marcado na query (Contract_Id_Minha_Claro_Movel, sem 55).' : 'Phone_PUSH não está marcado na query.', 'passo:queries');
    if (cs.includes('RCS')) apoio('canal_RCS_0', camposDaOS(o).some(x => x.marcado && /RCS/.test(x.expr)) ? 'Flag de RCS marcada na query (RCS_Communication).' : 'Flag de RCS não marcada na query: confira a coluna do segmento.', 'passo:queries');
    return v;
  }
  // Situação de um item: considera o que a pessoa marcou, o "não se aplica", a contestação e o sistema.
  function situacaoItem(o, id, ver) {
    const m = o.checks[id] || {};
    const a = ver && ver[id];
    if (m.na) return 'na';
    if (m.done) return 'feito';
    if (a && a.tipo === 'auto' && !m.contestado) return a.estado === 'ok' ? 'sistema' : a.estado;
    return 'aberto';
  }
  const itemConcluido = (o, id, ver) => ['feito', 'sistema', 'na'].includes(situacaoItem(o, id, ver));

  global.JKRegras = { CONDICIONAIS, verificarChecklist, situacaoItem, itemConcluido, smsSegmentos, tamanhoVariavel, nomesDaOS, topEfetivo, quarentenaEfetiva, queriesDaOS, camposInexistentes, itensQuery, marcado, idCanal, mapaIdsAntigosDoChecklist, tipoDe, camposDaOS, itensChecklist, problemasCopy, problemasVariaveis, copyVazia };
})(typeof window !== 'undefined' ? window : globalThis);
