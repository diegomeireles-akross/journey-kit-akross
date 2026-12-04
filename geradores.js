/*
 * Geradores de taxonomias e queries do processo Akross / Salesforce Marketing Cloud.
 * Regras do "Manual Completo de Construção de Jornadas" e do guia "Criação de DEs no Marketing Cloud".
 *
 * API: JKGeradores.taxonomias(taxonomia, canais, mensagensPorCanal) -> { base, avisos, grupos: [{ titulo, itens: [{ id, nome, valor, dica }] }] }
 *      JKGeradores.queries({ entrada, taxonomia, canais, top, quarentena, extras, numero }) -> { disparo, historico, avisos, colunas }
 *      JKGeradores.sugerirTop(total) -> { top, motivo }
 */
(function (global) {
  'use strict';

  const SUFIXO = { 'E-mail': 'EML', SMS: 'SMS', RCS: 'RCS', Push: 'PSH', WhatsApp: 'WPP', WibPush: 'WIB' };
  const CANAL_DO_SUFIXO = Object.fromEntries(Object.entries(SUFIXO).map(([c, s]) => [s, c]));
  const ORDEM_CANAIS = ['E-mail', 'SMS', 'RCS', 'Push', 'WhatsApp', 'WibPush'];
  const COM_CALLBACK = ['RCS', 'WhatsApp']; // canais custom em que o fluxo costuma ouvir o callback

  // Taxonomia base = até o centro de custo; remove sufixo de canal, versão ou teste que vier colado.
  function base(taxonomia) {
    let t = String(taxonomia || '').trim().replace(/\s+/g, '');
    const partes = t.split('_').filter(Boolean);
    while (partes.length > 5 && (CANAL_DO_SUFIXO[partes[partes.length - 1].toUpperCase()] || /^(V\d+|TEST|TESTE)$/i.test(partes[partes.length - 1]))) partes.pop();
    return partes.join('_');
  }

  function validarBase(b, numero, centroCusto) {
    const p = b.split('_'), avisos = [];
    if (!b) return ['Informe a taxonomia base (vem no campo Taxonomia da OS).'];
    if (!/^\d{8}$/.test(p[0] || '')) avisos.push('O 1º bloco deve ser a data AAAAMMDD.');
    if (!/^\d+$/.test(p[1] || '')) avisos.push('O 2º bloco deve ser o número do Hike.');
    if ((p[2] || '').toUpperCase() !== 'MTC') avisos.push('O 3º bloco deve ser MTC.');
    if (p.length < 5) avisos.push('Taxonomia curta: confira os blocos até o centro de custo.');
    if (numero && p[1] && String(numero) !== p[1]) avisos.push('O número do Hike na taxonomia (' + p[1] + ') difere da OS (' + numero + ').');
    if (centroCusto && p.length > 1 && p[p.length - 1].toUpperCase() !== String(centroCusto).toUpperCase())
      avisos.push('O último bloco (' + p[p.length - 1] + ') deveria ser o centro de custo da OS (' + centroCusto + ').');
    if (/[^A-Za-z0-9_]/.test(b)) avisos.push('A taxonomia só deve ter letras, números e "_".');
    return avisos;
  }

  function ordenarCanais(canais) { return ORDEM_CANAIS.filter(c => (canais || []).includes(c)); }

  function taxonomias(taxonomia, canais, mensagens, contexto) {
    const b = base(taxonomia);
    const ctx = contexto || {};
    const avisos = validarBase(b, ctx.numero, ctx.centroCusto);
    const cs = ordenarCanais(canais);
    if (!cs.length) avisos.push('Nenhum canal marcado: as atividades de comunicação aparecem quando você marcar os canais da OS.');
    const grupos = [];
    if (!b) return { base: b, avisos, grupos };

    grupos.push({ titulo: 'Data Extensions e Automation Studio', itens: [
      { id: 'de_disparo', nome: 'Data Extension de disparo', valor: b + '_disparo', dica: 'Email Studio › Subscribers › Data Extensions, na pasta do centro de custo. Marcar Is Sendable e Is Testable; retenção por Individual Records, 6 meses.' },
      { id: 'de_historico', nome: 'Data Extension de histórico', valor: b + '_historico', dica: 'Criar com o botão Copy a partir da DE de disparo.' },
      { id: 'qr_disparo', nome: 'Atividade SQL de disparo', valor: 'QR_' + b + '_disparo', dica: 'Destino: DE de disparo · gravação Overwrite.' },
      { id: 'qr_historico', nome: 'Atividade SQL de histórico', valor: 'QR_' + b + '_historico', dica: 'Destino: DE de histórico · gravação Append.' },
      { id: 'automacao', nome: 'Automação', valor: 'AUT_' + b, dica: 'Step 1: query de disparo · Step 2: query de histórico. Manter em rascunho até a autorização do SMIT.' },
    ] });

    const jb = [
      { id: 'jornada', nome: 'Jornada (produção)', valor: b, dica: 'Nada antes do centro de custo; complementos só depois dele.' },
      { id: 'jornada_teste', nome: 'Jornada de teste', valor: b + '_test', dica: 'Cópia da jornada apontando para a seed list, com waits curtos.' },
    ];
    cs.forEach(c => {
      const n = Math.max(1, Math.min(20, Number((mensagens || {})[c]) || 1));
      for (let i = 1; i <= n; i++) jb.push({ id: 'atv_' + SUFIXO[c] + '_' + i, nome: 'Atividade ' + c + ' ' + i, valor: b + '_' + SUFIXO[c] + '_' + i, canal: c });
    });
    grupos.push({ titulo: 'Journey Builder', itens: jb });

    const cb = [];
    cs.filter(c => COM_CALLBACK.includes(c)).forEach(c => {
      const n = Math.max(1, Math.min(20, Number((mensagens || {})[c]) || 1));
      for (let i = 1; i <= n; i++) {
        cb.push({ id: 'cb_de_' + SUFIXO[c] + '_' + i, nome: 'DE de callback ' + c + ' ' + i, valor: b + '_callback_' + SUFIXO[c] + '_' + i, dica: 'Copiar o modelo MODELO_CALLBACK_CUSTOM_RCS_WPP das Shared Data Extensions.' });
        cb.push({ id: 'cb_evt_' + SUFIXO[c] + '_' + i, nome: 'Evento Wait Until API Event ' + c + ' ' + i, valor: b + '_API_' + SUFIXO[c] + '_' + i, dica: 'Copiar a Event Definition Key gerada e colar na Custom Activity (callback = Sim).' });
      }
    });
    if (cb.length) grupos.push({ titulo: 'Callbacks (se a jornada usar)', opcional: true, itens: cb });

    grupos.push({ titulo: 'Nova versão (quando houver)', opcional: true, itens: [
      { id: 'jornada_v2', nome: 'Jornada com versão', valor: b + '_V2', dica: 'Ajuste o número da versão se já existir V2.' },
    ] });
    return { base: b, avisos, grupos };
  }

  // ------------------------------------------------------------------ queries

  function limparEntrada(e) {
    return String(e || '').trim().replace(/^ent\./i, '').replace(/^\[|\]$/g, '').trim().replace(/\s+/g, '_');
  }

  function sugerirTop(total) {
    const n = Number(String(total || '').replace(/\D/g, ''));
    if (!n) return { top: '', motivo: 'Total da base desconhecido: sem TOP. Ajuste se o DBM definir um corte.' };
    if (n <= 500000) return { top: '', motivo: 'Base com ' + n.toLocaleString('pt-BR') + ' registros (até 500 mil): pode puxar a base inteira.' };
    const top = Math.ceil(n * 0.25);
    return { top: String(top), motivo: 'Base com ' + n.toLocaleString('pt-BR') + ' registros (acima de 500 mil): sugerido 25% por execução. Confirme o corte com o DBM.' };
  }

  // Colunas de contato por canal, com os nomes usados nos segmentos da CDP.
  const COLUNAS = {
    'E-mail': ['EmailAddress'],
    SMS: ['FormattedE164PhoneNumber', 'Operadora_SMS'],
    RCS: ['FormattedE164PhoneNumber', 'RCS_Available_Flag AS RCS_Communication'],
    Push: ['Contract_Id_Minha_Claro_Movel AS Phone_PUSH', 'Optin_MCM'],
    WhatsApp: ['FormattedE164PhoneNumber'],
    WibPush: ['FormattedE164PhoneNumber', 'Wibpush_Enabled_Flag'],
  };
  const TELEFONE = '(DE1.FormattedE164PhoneNumber IS NOT NULL AND LEN(DE1.FormattedE164PhoneNumber) = 13)';
  const FILTRO = {
    'E-mail': 'DE1.EmailAddress IS NOT NULL',
    SMS: TELEFONE, RCS: TELEFONE, WhatsApp: TELEFONE, WibPush: TELEFONE,
    Push: 'DE1.Contract_Id_Minha_Claro_Movel IS NOT NULL',
  };

  function colunaSQL(c) {
    const m = String(c).trim().match(/^(?:DE1\.)?\[?([A-Za-z0-9_]+)\]?(?:\s+AS\s+\[?([A-Za-z0-9_]+)\]?)?$/i);
    if (!m) return null;
    return 'DE1.' + m[1] + (m[2] ? ' AS ' + m[2] : '');
  }

  function queries(op) {
    const avisos = [];
    const entrada = limparEntrada(op.entrada);
    const b = base(op.taxonomia);
    const cs = ordenarCanais(op.canais);
    if (!entrada) return { disparo: '', historico: '', avisos: ['Informe o nome da segmentação de origem para gerar as queries.'], colunas: [] };
    if (!b) avisos.push('Informe a taxonomia base (seção 2): ela dá nome às DEs usadas na query.');
    if (op.numero && !entrada.includes(String(op.numero))) avisos.push('O nome da segmentação não contém o número do Hike (' + op.numero + '): confira se é o segmento certo.');
    if (!cs.length) avisos.push('Nenhum canal marcado: a query sai sem colunas e filtros de contato.');

    const colunas = ['SubscriberKey'];
    cs.forEach(c => COLUNAS[c].forEach(x => colunas.push(x)));
    String(op.extras || '').split(/[\n,;]+/).map(s => s.trim()).filter(Boolean).forEach(x => {
      if (colunaSQL(x)) colunas.push(x); else avisos.push('Coluna adicional ignorada (nome inválido): ' + x);
    });
    colunas.push('NBP_ADS_FLAG AS Flag_Superabordagem');
    const vistas = new Set();
    const select = colunas.map(colunaSQL).filter(c => { const k = c.toLowerCase(); if (vistas.has(k)) return false; vistas.add(k); return true; });
    select.push('GETDATE() AS Data_Entrada');

    const filtros = [...new Set(cs.map(c => FILTRO[c]))];
    const top = String(op.top || '').replace(/\D/g, '');
    const dias = Math.max(0, Number(op.quarentena) || 0);

    let sql = 'SELECT' + (top ? ' TOP ' + top : '') + '\n    ' + select.join(',\n    ') +
      '\nFROM ent.[' + entrada + '] DE1' +
      '\nWHERE DE1.NBP_ADS_FLAG = 1';
    if (filtros.length === 1) sql += '\n    AND ' + filtros[0];
    else if (filtros.length > 1) sql += '\n    AND (\n        ' + filtros.join('\n        OR ') + '\n    )';
    if (dias > 0 && b) sql += '\n    AND NOT EXISTS (\n        SELECT DE2.SubscriberKey\n        FROM [' + b + '_historico] DE2\n        WHERE DE2.SubscriberKey = DE1.SubscriberKey\n            AND CONVERT(DATE, DE2.Data_Entrada, 23) > DATEADD(DAY, -' + dias + ', GETDATE())\n    )';

    if (filtros.length > 1) avisos.push('Jornada multicanal: o filtro de contato usa OU entre os canais. O opt-in de cada canal é validado nos Decision Splits da jornada.');
    if (cs.includes('Push')) avisos.push('Push: Phone_PUSH vem de Contract_Id_Minha_Claro_Movel. Confira o formato (com ou sem 55) antes de ativar.');
    if (dias === 0) avisos.push('Sem quarentena: o cliente pode ser reimpactado a cada execução.');

    const historico = b ? 'SELECT *\nFROM [' + b + '_disparo]' : '';
    return { disparo: sql, historico, avisos, colunas: select };
  }

  global.JKGeradores = { base, taxonomias, queries, sugerirTop, limparEntrada, SUFIXO };
})(typeof window !== 'undefined' ? window : globalThis);
