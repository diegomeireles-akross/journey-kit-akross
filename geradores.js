/*
 * Geradores de taxonomias e queries do processo Akross / Salesforce Marketing Cloud.
 * Regras do "Manual Completo de Construção de Jornadas" e do guia "Criação de DEs no Marketing Cloud".
 *
 * API: JKGeradores.taxonomias(taxonomia, canais, mensagensPorCanal) -> { base, avisos, grupos: [{ titulo, itens: [{ id, nome, valor, dica }] }] }
 *      JKGeradores.campos({ canais, tipoPessoa, escolhas, personalizados, colunasEntregues }) -> [{ id, expr, grupo, secao, marcado, padrao, naEntrega }]
 *      JKGeradores.queries({ entrada, taxonomia, canais, colunas, top, quarentena, numero }) -> { disparo, historico, avisos, colunas }
 *      JKGeradores.sugerirTop(total) -> { top, motivo }
 */
(function (global) {
  'use strict';

  // Sufixos das Data Extensions no padrão da squad (Colinha MKT Cloud): sempre em maiúsculas.
  const DISPARO = '_DISPARO', HISTORICO = '_HISTORICO';
  // Canais, ordem e sufixos vêm de canais.js (fonte única).
  const { SUFIXO, CANAL_DO_SUFIXO, LISTA: ORDEM_CANAIS } = global.JKCanais;
  const COM_CALLBACK = ['RCS', 'WhatsApp']; // canais custom em que o fluxo costuma ouvir o callback

  // Taxonomia base = até o centro de custo; remove sufixo de canal, versão ou teste que vier colado.
  function base(taxonomia) {
    let t = String(taxonomia || '').trim().split(/\s*\n\s*/)[0].replace(/\s+/g, '');
    // Duas taxonomias emendadas (ex.: …_SMS_20261202_106990_MTC_…_RCS): fica só a primeira.
    const seg = t.slice(1).search(/_\d{8}_\d+_MTC_/i);
    if (seg >= 0) t = t.slice(0, seg + 1);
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
      { id: 'de_disparo', nome: 'Data Extension de disparo', valor: b + DISPARO, dica: 'Email Studio › Subscribers › Data Extensions, na pasta do centro de custo. Marcar Is Sendable e Is Testable; retenção por Individual Records, 6 meses.' },
      { id: 'de_historico', nome: 'Data Extension de histórico', valor: b + HISTORICO, dica: 'Criar com o botão Copy a partir da DE de disparo.' },
      { id: 'qr_disparo', nome: 'Atividade SQL de disparo', valor: 'QR_' + b + DISPARO, dica: 'Destino: DE de disparo · gravação Overwrite.' },
      { id: 'qr_historico', nome: 'Atividade SQL de histórico', valor: 'QR_' + b + HISTORICO, dica: 'Destino: DE de histórico · gravação Append.' },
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
    const tipos = ctx.tipos || {};
    const comCallback = cs.filter(c => COM_CALLBACK.includes(c) || (c === 'E-mail' && tipos['E-mail'] === 'custom'));
    comCallback.forEach(c => {
      const n = Math.max(1, Math.min(20, Number((mensagens || {})[c]) || 1));
      const suf = SUFIXO[c];
      const modelo = c === 'E-mail' ? 'MODELO_CALLBACK_CUSTOM' : 'MODELO_CALLBACK_CUSTOM_RCS_WPP';
      for (let i = 1; i <= n; i++) {
        cb.push({ id: 'cb_de_' + suf + '_' + i, nome: 'DE de callback ' + c + ' ' + i, valor: b + '_CALLBACK_' + suf + '_' + i, dica: 'Duplicar ' + modelo + ' (raiz das Shared Data Extensions) na pasta do centro de custo.' });
        cb.push({ id: 'cb_evt_' + suf + '_' + i, nome: 'Evento Wait Until API Event ' + c + ' ' + i, valor: b + '_API_' + suf + (c === 'E-mail' ? '_CB' + (i > 1 ? '_' + i : '') : '_' + i), dica: 'Create New › copiar a Event Definition Key › colar na Custom Activity com "O disparo possui callback?" = Sim.' });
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

  // ------------------------------------------------------------ catálogo de campos
  // Fontes: Manual Completo de Construção de Jornadas (query modelo e tabela da DE de disparo), Colinha MKT Cloud (query de exemplo),
  // guia "Criação de DEs no Marketing Cloud" (query de exemplo) e vídeos 09, 10, 11, 13 e 14.
  // grupo: obrigatorio (sempre na query) · padrao (marcado por padrão) · opcional
  // canais: o campo só é padrão quando a OS usa um desses canais (o CDP só entrega a coluna de canais pedidos no Hike).
  const CAMPOS = [
    { id: 'SubscriberKey', expr: 'SubscriberKey', grupo: 'obrigatorio', secao: 'Obrigatórios', desc: 'Claro ID. Nome exigido pelas Custom Activities, relatórios e logs.' },
    { id: 'Flag_Superabordagem', expr: 'NBP_ADS_FLAG AS Flag_Superabordagem', grupo: 'obrigatorio', secao: 'Obrigatórios', desc: 'Trava de superabordagem do DBM; também é filtro da query.' },
    { id: 'Data_Entrada', expr: 'GETDATE() AS Data_Entrada', grupo: 'obrigatorio', secao: 'Obrigatórios', desc: 'Data da execução; base da quarentena no histórico.' },

    { id: 'FirstName', expr: 'FirstName', grupo: 'padrao', secao: 'Identificação e personalização', desc: 'Primeiro nome para personalizar (%%FirstName%%).' },
    { id: 'Razao_Social', expr: 'Razao_Social', grupo: 'padrao', pj: true, secao: 'Identificação e personalização', desc: 'Nome da empresa. Padrão quando o público é pessoa jurídica.' },
    { id: 'LastName', expr: 'LastName', grupo: 'opcional', secao: 'Identificação e personalização', desc: 'Sobrenome.' },

    { id: 'EmailAddress', expr: 'EmailAddress', grupo: 'padrao', canais: ['E-mail'], secao: 'Contato e elegibilidade', desc: 'E-mail. Nome obrigatório para o e-mail nativo.' },
    { id: 'FormattedE164PhoneNumber', expr: 'FormattedE164PhoneNumber', grupo: 'padrao', canais: ['SMS', 'RCS', 'WhatsApp'], secao: 'Contato e elegibilidade', desc: 'Telefone com 55 + DDD + número (13 dígitos). Nome exigido por SMS, RCS e WhatsApp.' },
    { id: 'Operadora_SMS', expr: 'Operadora_SMS', grupo: 'padrao', canais: ['SMS'], secao: 'Contato e elegibilidade', desc: 'Operadora da linha, para o Decision Split de shortcode (Claro × concorrência).' },
    { id: 'RCS_Communication', expr: 'RCS_Available_Flag AS RCS_Communication', grupo: 'padrao', canais: ['RCS'], secao: 'Contato e elegibilidade', desc: 'Flag de RCS habilitado (1/0), usada no Decision Split antes do RCS.' },
    { id: 'Phone_PUSH', expr: 'Contract_Id_Minha_Claro_Movel AS Phone_PUSH', grupo: 'padrao', canais: ['Push'], secao: 'Contato e elegibilidade', desc: 'Telefone do app Minha Claro Móvel, sem o 55 (DDD + número, 11 dígitos).' },
    { id: 'Optin_MCM', expr: 'Optin_MCM', grupo: 'padrao', canais: ['Push'], secao: 'Contato e elegibilidade', desc: 'Opt-in de Push no app Minha Claro Móvel (1/0).' },
    { id: 'Optin_MCR', expr: 'Optin_MCR', grupo: 'opcional', canais: ['Push'], secao: 'Contato e elegibilidade', desc: 'Opt-in de Push no app Minha Claro Residencial (1/0).' },
    { id: 'Wibpush_Enabled_Flag', expr: 'Wibpush_Enabled_Flag', grupo: 'padrao', canais: ['WibPush'], secao: 'Contato e elegibilidade', desc: 'Opt-in de WibPush (Android).' },
    { id: 'Wibpush_Phone_Number', expr: 'Wibpush_Phone_Number', grupo: 'padrao', canais: ['WibPush'], secao: 'Contato e elegibilidade', desc: 'Telefone do WibPush, sem o 55 (DDD + número).' },
    { id: 'Telefone_SMS', expr: 'Telefone_SMS', grupo: 'opcional', canais: ['SMS'], secao: 'Contato e elegibilidade', desc: 'Telefone do SMS como vem do CDP (aparece na query de exemplo da Colinha).' },

    { id: 'Age_numeric', expr: 'Age_numeric', grupo: 'opcional', secao: 'Perfil do cliente', desc: 'Idade.' },
    { id: 'GenderId', expr: 'GenderId', grupo: 'opcional', secao: 'Perfil do cliente', desc: 'Gênero.' },
    { id: 'City_Mobile', expr: 'City_Mobile', grupo: 'opcional', secao: 'Perfil do cliente', desc: 'Cidade da linha móvel.' },
    { id: 'UF_Mobile', expr: 'UF_Mobile', grupo: 'opcional', secao: 'Perfil do cliente', desc: 'UF da linha móvel.' },
    { id: 'CountryId', expr: 'CountryId', grupo: 'opcional', secao: 'Perfil do cliente', desc: 'País.' },
    { id: 'Platform_Code', expr: 'Platform_Code', grupo: 'opcional', secao: 'Perfil do cliente', desc: 'Plataforma do produto (pós, controle, pré…).' },

    { id: 'Valor_Fatura', expr: 'Valor_Fatura', grupo: 'opcional', secao: 'Personalização e mensuração (exemplos do manual)', desc: 'Só se pedido no Hike.' },
    { id: 'Data_Vencimento', expr: 'Data_Vencimento', grupo: 'opcional', secao: 'Personalização e mensuração (exemplos do manual)', desc: 'Só se pedido no Hike.' },
    { id: 'Descricao_Oferta', expr: 'Descricao_Oferta', grupo: 'opcional', secao: 'Personalização e mensuração (exemplos do manual)', desc: 'Só se pedido no Hike.' },
    { id: 'Data_Ativacao_DCC', expr: 'Data_Ativacao_DCC', grupo: 'opcional', secao: 'Personalização e mensuração (exemplos do manual)', desc: 'Exemplo de coluna de conversão.' },
  ];

  function chave(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function colunaOrigem(expr) { return String(expr).split(/\s+AS\s+/i)[0].replace(/^DE1\./, ''); }

  // Monta a lista de campos para a OS: marcado = escolha salva ou regra padrão.
  function campos(contexto) {
    const ctx = contexto || {};
    const cs = ctx.canais || [];
    const pj = /jur[ií]dica|\bpj\b|cnpj|pme/i.test(ctx.tipoPessoa || '');
    const escolhas = ctx.escolhas || {};
    const entrega = chave(ctx.colunasEntregues);
    // Campos reais do segmento (colados do Marketing Cloud): conferência exata, sem diferenciar maiúsculas.
    const reais = ctx.camposReais && ctx.camposReais.length ? new Set(ctx.camposReais.map(x => String(x).toLowerCase())) : null;
    const noSegmento = (expr) => { if (!reais) return null; const o = colunaOrigem(expr); return /^getdate\(\)$/i.test(o) ? null : reais.has(o.toLowerCase()); };
    const lista = CAMPOS.map(c => {
      const padrao = c.grupo === 'obrigatorio' || (c.grupo === 'padrao' && (c.canais ? c.canais.some(x => cs.includes(x)) : (c.pj ? pj : true)));
      const doCanal = !c.canais || c.canais.some(x => cs.includes(x));
      const nomes = [colunaOrigem(c.expr), c.id];
      return Object.assign({}, c, {
        padrao, doCanal,
        marcado: c.grupo === 'obrigatorio' ? true : (c.id in escolhas ? !!escolhas[c.id] : padrao),
        naEntrega: entrega ? nomes.some(n => entrega.includes(chave(n))) : null,
        noSegmento: noSegmento(c.expr),
      });
    });
    (ctx.personalizados || []).forEach(nome => {
      const expr = String(nome).trim();
      if (!expr) return;
      const id = 'custom:' + expr;
      lista.push({ id, expr, grupo: 'personalizado', secao: 'Adicionados por você', desc: 'Coluna informada manualmente.', padrao: true, doCanal: true,
        marcado: id in escolhas ? !!escolhas[id] : true, naEntrega: entrega ? entrega.includes(chave(colunaOrigem(expr))) : null, noSegmento: noSegmento(expr) });
    });
    return lista;
  }

  const TELEFONE = '(DE1.FormattedE164PhoneNumber IS NOT NULL AND LEN(DE1.FormattedE164PhoneNumber) = 13)';
  const FILTRO = {
    'E-mail': 'DE1.EmailAddress IS NOT NULL',
    SMS: TELEFONE, RCS: TELEFONE, WhatsApp: TELEFONE,
    WibPush: 'DE1.Wibpush_Phone_Number IS NOT NULL',
    Push: 'DE1.Contract_Id_Minha_Claro_Movel IS NOT NULL',
  };

  function colunaSQL(c) {
    const t = String(c).trim();
    if (/^GETDATE\(\)\s+AS\s+[A-Za-z0-9_]+$/i.test(t)) return t.replace(/^getdate\(\)/i, 'GETDATE()');
    const m = t.match(/^(?:DE1\.)?\[?([A-Za-z0-9_]+)\]?(?:\s+AS\s+\[?([A-Za-z0-9_]+)\]?)?$/i);
    if (!m) return null;
    return 'DE1.' + m[1] + (m[2] ? ' AS ' + m[2] : '');
  }

  // op.colunas: expressões já escolhidas (ex.: "RCS_Available_Flag AS RCS_Communication").
  function queries(op) {
    const avisos = [];
    const entrada = limparEntrada(op.entrada);
    const b = base(op.taxonomia);
    const cs = ordenarCanais(op.canais);
    if (!entrada) return { disparo: '', historico: '', avisos: ['Informe o nome da segmentação de origem para gerar as queries.'], colunas: [] };
    if (!b) avisos.push('Informe a taxonomia base (passo 2): ela dá nome às DEs usadas na query.');
    if (op.numero && !entrada.includes(String(op.numero))) avisos.push('O nome da segmentação não contém o número do Hike (' + op.numero + '): confira se é o segmento certo.');
    if (!cs.length) avisos.push('Nenhum canal marcado: a query sai sem filtro de contato.');

    const pedidas = (op.colunas && op.colunas.length ? op.colunas : ['SubscriberKey', 'NBP_ADS_FLAG AS Flag_Superabordagem', 'GETDATE() AS Data_Entrada']);
    const fim = [], meio = [];
    let temChave = false;
    pedidas.forEach(x => {
      const sql = colunaSQL(x);
      if (!sql) { avisos.push('Coluna ignorada (nome inválido): ' + x); return; }
      if (/^DE1\.SubscriberKey$/i.test(sql)) { temChave = true; return; }
      if (/AS (Flag_Superabordagem|Data_Entrada)$/i.test(sql)) fim.push(sql); else meio.push(sql);
    });
    const vistas = new Set();
    const select = ['DE1.SubscriberKey', ...meio, ...fim].filter(c => { const k = c.toLowerCase(); if (vistas.has(k)) return false; vistas.add(k); return true; });
    if (!temChave && op.colunas && op.colunas.length) avisos.push('SubscriberKey é obrigatório e foi incluído.');

    const filtros = [...new Set(cs.map(c => FILTRO[c]))];
    const top = String(op.top || '').replace(/\D/g, '');
    const dias = Math.max(0, Number(op.quarentena) || 0);

    let sql = 'SELECT' + (top ? ' TOP ' + top : '') + '\n    ' + select.join(',\n    ') +
      '\nFROM ent.[' + entrada + '] DE1' +
      '\nWHERE DE1.NBP_ADS_FLAG = 1';
    if (filtros.length === 1) sql += '\n    AND ' + filtros[0];
    else if (filtros.length > 1) sql += '\n    AND (\n        ' + filtros.join('\n        OR ') + '\n    )';
    if (dias > 0 && b) sql += '\n    AND NOT EXISTS (\n        SELECT DE2.SubscriberKey\n        FROM [' + b + HISTORICO + '] DE2\n        WHERE DE2.SubscriberKey = DE1.SubscriberKey\n            AND CONVERT(DATE, DE2.Data_Entrada, 23) > DATEADD(DAY, -' + dias + ', GETDATE())\n    )';

    // Opcional e desligado por padrão: sem ORDER BY, o TOP pega as primeiras linhas que o SQL devolver (sem ordem garantida).
    if (op.aleatorio && top) { sql += '\nORDER BY NEWID()'; avisos.push('Amostra aleatória: ORDER BY NEWID() sorteia a cada execução e é mais lento em bases grandes. Confirme com o time se essa é a intenção do corte.'); }
    if (filtros.length > 1) avisos.push('Jornada multicanal: o filtro de contato usa OU entre os canais. O opt-in de cada canal é validado nos Decision Splits da jornada.');
    if (dias === 0) avisos.push('Sem quarentena: o cliente pode ser reimpactado a cada execução.');

    const historico = b ? 'SELECT *\nFROM [' + b + DISPARO + ']' : '';
    return { disparo: sql, historico, avisos, colunas: select };
  }

  // Lê a lista de campos colada do Marketing Cloud (aba Fields da DE, uma linha por campo, colunas separadas por Tab)
  // ou uma lista simples separada por vírgula, ponto e vírgula ou quebra de linha.
  function lerCamposColados(texto) {
    const t = String(texto || '').trim();
    if (!t) return [];
    const linhas = t.includes('\n') ? t.split(/\r?\n/) : t.split(/[,;]+/);
    const ignorar = /^(name|field name|nome|campo|data type|tipo)$/i;
    const vistos = new Set(), out = [];
    linhas.forEach(l => {
      const c = l.split('\t')[0].trim().replace(/^\[|\]$/g, '');
      if (!c || ignorar.test(c) || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(c)) return;
      const k = c.toLowerCase(); if (vistos.has(k)) return; vistos.add(k); out.push(c);
    });
    return out;
  }


  // ------------------------------------------------------ copy dentro da descrição
  // Muitas OS trazem a copy na "Descrição do Caso de Uso" em vez do campo do canal.
  // 1) Com marcadores ("RCS:", "SMS:", "Push:", "Botão:", "Link:", "(RCS não habilitado)", "IMAGEM RCS:") → extrai por canal.
  // 2) Sem marcadores → sugere os trechos que soam como mensagem ao cliente, para a pessoa escolher.
  const MARCAS = [
    { re: /IMAGEM\s+(?:DO\s+)?RCS\s*:/gi, tipo: 'imagem', canal: 'RCS' },
    { re: /\(\s*RCS\s+n[ãa]o\s+habilitado\s*[);:]?\s*:?/gi, tipo: 'texto', canal: 'SMS' },
    { re: /\b(?:texto|copy|fraseologia|mensagem)?\s*(?:do\s+|de\s+)?SMS\s*:/gi, tipo: 'texto', canal: 'SMS' },
    { re: /\b(?:texto|copy|fraseologia|mensagem)?\s*(?:do\s+|de\s+)?RCS\s*:/gi, tipo: 'texto', canal: 'RCS' },
    { re: /\b(?:texto|copy|fraseologia|mensagem)?\s*(?:do\s+|de\s+)?push\s*:/gi, tipo: 'texto', canal: 'Push' },
    { re: /\b(?:texto|copy|fraseologia|mensagem)?\s*(?:do\s+|de\s+)?whats\s?app\s*:/gi, tipo: 'texto', canal: 'WhatsApp' },
    { re: /\b(?:texto|copy|fraseologia|mensagem)?\s*(?:do\s+|de\s+)?wib\s?push\s*:/gi, tipo: 'texto', canal: 'WibPush' },
    { re: /\b(?:texto|copy|corpo)?\s*(?:do\s+|de\s+)?e-?mail\s*:/gi, tipo: 'texto', canal: 'E-mail' },
    { re: /\bassunto\s*:/gi, tipo: 'assunto' },
    { re: /\bt[íi]tulo\s*:/gi, tipo: 'titulo' },
    { re: /\b(?:texto|corpo|mensagem)\s*:/gi, tipo: 'corpo' },
    { re: /\bbot[ãa]o\s*:/gi, tipo: 'botao' },
    { re: /\blink\s*:/gi, tipo: 'link' },
    { re: /\*\*/g, tipo: 'fim' },
  ];
  const PISTA_CLIENTE = /\b(voc[êe]|sua|seu|suas|seus|aproveite|clique|toque|acesse|ative|confira|garanta|leve|chegou|baixe|responda|ligue|pague|recarregue|ganhe)\b|!/i;
  const PISTA_BRIEFING = /\b(campanha|clientes|p[úu]blico|audi[êe]ncia|considerar|excluir|incluir|segmento|seed\s?list|base|jornada|disparo|disparos|objetivo|per[íi]odo|tabela|eleg[íi]veis|agendar|constru[çc][ãa]o|mau|meta)\b/i;

  function copiaDaDescricao(texto) {
    const t = String(texto || '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
    const out = { canais: {}, candidatas: [] };
    if (!t) return out;
    const achados = [];
    MARCAS.forEach(m => { m.re.lastIndex = 0; let x; while ((x = m.re.exec(t))) achados.push({ i: x.index, fim: x.index + x[0].length, tipo: m.tipo, canal: m.canal }); });
    achados.sort((a, b) => a.i - b.i || b.fim - a.fim);
    const marcas = achados.filter((a, k) => !achados.some((b, j) => j !== k && b.i <= a.i && b.fim >= a.fim && (b.fim - b.i) > (a.fim - a.i)));
    let canalAtual = null;
    marcas.forEach((m, k) => {
      const prox = marcas[k + 1];
      let trecho = t.slice(m.fim, prox ? prox.i : t.length).trim().replace(/^[:\-–\s]+/, '').replace(/[\s;,]+$/, '');
      if (m.tipo === 'fim') { canalAtual = null; return; }
      if (m.tipo === 'texto') { canalAtual = m.canal; if (trecho) (out.canais[canalAtual] = out.canais[canalAtual] || {}).texto = trecho; return; }
      if (m.tipo === 'imagem') { const u = trecho.match(/https?:\/\/\S+/); if (u) (out.canais.RCS = out.canais.RCS || {}).imagem = u[0]; return; }
      if (!canalAtual) return;
      const c = out.canais[canalAtual] = out.canais[canalAtual] || {};
      if (m.tipo === 'botao') c.botao = trecho;
      else if (m.tipo === 'link') { const u = trecho.match(/https?:\/\/\S+/); if (u) c.url = u[0].replace(/[),.;]+$/, ''); }
      else if (m.tipo === 'assunto') c.assunto = trecho;
      else if (m.tipo === 'titulo') c.titulo = trecho;
      else if (m.tipo === 'corpo') c.texto = trecho;
    });
    // Sem marcadores: frases que soam como mensagem ao cliente, agrupadas quando vizinhas.
    if (!Object.keys(out.canais).length) {
      const frases = t.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú])/);
      let grupo = [];
      const fechar = () => { if (grupo.length && grupo.some(f => PISTA_CLIENTE.test(f))) out.candidatas.push(grupo.join(' ')); grupo = []; };
      frases.forEach(f => {
        const cliente = PISTA_CLIENTE.test(f) && !PISTA_BRIEFING.test(f);
        const neutra = !PISTA_BRIEFING.test(f) && f.length < 60;
        if (cliente || (grupo.length && neutra)) grupo.push(f.trim()); else fechar();
      });
      fechar();
      // Remove frases do briefing que vieram grudadas no começo do trecho (ex.: "Excluir Android Não agendar…").
      out.candidatas = out.candidatas.map(c => c.replace(/^.*?(?=(A |O |Os |As |Você|Sua|Seu|Aproveite|Clique|Garanta)[A-Za-zÀ-ú])/, '')).filter(c => c.length >= 20);
    }
    return out;
  }

  function nomeSaida(expr) { const m = String(expr).match(/\s+AS\s+([A-Za-z0-9_]+)\s*$/i); return m ? m[1] : colunaOrigem(expr); }

  global.JKGeradores = { base, validarBase, taxonomias, queries, sugerirTop, limparEntrada, campos, CAMPOS, SUFIXO, DISPARO, HISTORICO, nomeSaida, lerCamposColados, colunaOrigem, copiaDaDescricao };
})(typeof window !== 'undefined' ? window : globalThis);
