/*
 * Análises do Claude no app (ler a OS, montar a query, desenhar a jornada, tirar dúvidas), pela API da
 * Anthropic com a chave da própria pessoa. A chave fica só neste navegador (localStorage "akross_claude"),
 * nunca vai para backup, resumo, código ou repositório. Cada chamada mostra o custo estimado.
 *
 * A parte pura (montar pedidos, ler e validar respostas) roda também no Node, nos testes.
 */
(function (global) {
  'use strict';

  const C = global.JKConteudo, R = global.JKRegras, G = global.JKGeradores;
  const CHAVE_CONFIG = 'akross_claude';
  const API = 'https://api.anthropic.com/v1/messages';

  // Preço por milhão de tokens (US$), da página de modelos da Anthropic em dez/2026. Só para estimativa.
  const MODELOS = [
    { id: 'claude-sonnet-5-5', nome: 'Sonnet 5.5 (equilíbrio, recomendado)', entrada: 2, saida: 10, leituraCache: 0.05 },
    { id: 'claude-opus-5-5', nome: 'Opus 5.5 (mais capaz, 2× o custo)', entrada: 4, saida: 20, leituraCache: 0.05 },
    { id: 'claude-haiku-5-5', nome: 'Haiku 5.5 (rápido e barato, para dúvidas simples)', entrada: 0.1, saida: 0.5, leituraCache: 0.1 },
  ];
  const MODELO_PADRAO = MODELOS[0].id;

  // ------------------------------------------------------------------ configuração local
  function lerConfig() {
    try { return Object.assign({ chave: '', modelo: MODELO_PADRAO, gastos: {} }, JSON.parse(global.localStorage.getItem(CHAVE_CONFIG) || '{}')); }
    catch (e) { return { chave: '', modelo: MODELO_PADRAO, gastos: {} }; }
  }
  function gravarConfig(cfg) { try { global.localStorage.setItem(CHAVE_CONFIG, JSON.stringify(cfg)); } catch (e) { /* sem armazenamento */ } }
  const ligado = () => !!lerConfig().chave;
  const chaveParece = (k) => /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(String(k || '').trim());
  const mes = (d) => (d || new Date()).toISOString().slice(0, 7);

  function custo(modelo, uso) {
    const m = MODELOS.find(x => x.id === modelo) || MODELOS[0];
    const u = uso || {};
    const entrada = (u.input_tokens || 0) * m.entrada + (u.cache_creation_input_tokens || 0) * m.entrada * 1.25 + (u.cache_read_input_tokens || 0) * m.entrada * m.leituraCache;
    return (entrada + (u.output_tokens || 0) * m.saida) / 1e6;
  }
  function registrarGasto(valor) {
    const cfg = lerConfig(); const k = mes();
    cfg.gastos = cfg.gastos || {}; cfg.gastos[k] = (cfg.gastos[k] || 0) + valor;
    gravarConfig(cfg);
  }
  const gastoDoMes = () => (lerConfig().gastos || {})[mes()] || 0;

  // ------------------------------------------------------------------ contexto da OS
  const tem = (v) => String(v ?? '').trim().length > 0;
  const CAMPOS = C.GRUPOS_BRIEFING.flatMap(g => g.campos.map(([k, rot]) => [k, rot]));
  // Fatos da OS, sem campos vazios, para ir no pedido.
  function fatosDaOS(o) {
    const campos = {};
    CAMPOS.forEach(([k, rot]) => { if (tem(o[k])) campos[k + ' (' + rot + ')'] = String(o[k]); });
    const out = {
      hike: o.number, etapa: o.stage, canais: o.channels || [], tipos: (o.channels || []).reduce((a, c) => (a[c] = R.tipoDe(o, c), a), {}),
      campos, copy: o.copies || {}, instrucoesOutros: o.otherInstructions || '',
      comentariosHike: (o.comments || []).map(c => ({ autor: c.author, data: c.date, texto: c.text })),
      segmento: o.segment || {}, camposNaoReconhecidosNoPdf: (o.naoReconhecidos || []).map(x => x.rotulo + ': ' + x.valor),
    };
    const lei = o.ia && o.ia.leitura && o.ia.leitura.dados;
    if (lei) out.analiseAnterior = { regras: lei.regras, instrucoes: lei.instrucoes, contradicoes: lei.contradicoes };
    return out;
  }
  const json = (v) => JSON.stringify(v, null, 1);

  // ------------------------------------------------------------------ pedidos (prompts)
  const SISTEMA = () => 'Você é especialista em Salesforce Marketing Cloud e no processo de construção de jornadas da Akross para a Claro. ' +
    'Responda em português do Brasil, direto e técnico. Baseie-se só na OS, nos dados enviados e nas regras abaixo; quando faltar informação, diga o que falta em vez de supor. ' +
    'Nunca invente nomes de DE, colunas ou valores que não estejam nos dados.\n\nREGRAS DO PROCESSO\n' + global.JKConhecimento.regrasDoProcesso();

  function pedidoLeitura(o, temPdf) {
    const chaves = CAMPOS.map(([k, rot]) => k + ' = ' + rot).join('; ');
    return (temPdf ? 'O PDF anexo é a OS do Hike. ' : 'Não há PDF anexo: use só os dados extraídos abaixo. ') +
      'Leia a OS inteira, inclusive a Descrição do Caso de Uso, os comentários e as instruções em "Comunicações – Outros". ' +
      'Compare com o que o app extraiu (abaixo) e aponte o que está errado ou faltando.\n\n' +
      'DADOS EXTRAÍDOS PELO APP\n' + json(fatosDaOS(o)) + '\n\n' +
      'Responda SOMENTE com um objeto JSON neste formato:\n' +
      '{"resumo": "3 a 5 frases: objetivo, público, canais, quando e regra principal",\n' +
      ' "campos": [{"campo": "<chave>", "valor": "<valor correto>", "motivo": "<por que corrigir ou preencher>"}],\n' +
      ' "copies": {"<Canal>": {"texto": "", "titulo": "", "botao": "", "url": "", "imagem": "", "assunto": ""}},\n' +
      ' "regras": ["regra de negócio que afeta query ou jornada, ex.: DDDs bloqueados, canal exclusivo, exclusões"],\n' +
      ' "instrucoes": ["instrução operacional para quem constrói"],\n' +
      ' "datas": {"inicio": "dd/mm/aaaa ou vazio", "fim": "", "envio": "data ou recorrência de envio"},\n' +
      ' "contradicoes": ["divergência dentro da OS, com onde aparece"],\n' +
      ' "perguntas": ["pergunta objetiva ao solicitante ou ao DBM"]}\n' +
      'Em "campos" use só estas chaves e só quando o valor do app estiver vazio ou errado: ' + chaves + '. ' +
      'Em "copies" use os canais ' + C.CANAIS.join(', ') + ' e só os que a OS tem; copie o texto exatamente como na OS. Listas vazias são válidas.';
  }

  function pedidoQuery(o, entrada) {
    const e = entrada || {};
    const b = G.base(o.taxonomy);
    return 'Monte as queries do Marketing Cloud desta OS.\n\n' +
      'OS\n' + json(fatosDaOS(o)) + '\n\n' +
      'DE DE ENTRADA: ' + (e.nomeEntrada || o.segment.entry || '(não informada)') + (e.compartilhada === false ? ' (NÃO está em Shared Data Extensions)' : ' (em Shared Data Extensions: use ENT.)') + '\n' +
      'DE DE DISPARO: ' + (b ? b + '_DISPARO' : '(sem taxonomia)') + '\nDE DE HISTÓRICO: ' + (b ? b + '_HISTORICO' : '(sem taxonomia)') + '\n' +
      'QUARENTENA: ' + R.quarentenaEfetiva(o) + ' dias. TOP: ' + (R.topEfetivo(o) || 'nenhum') + '.\n\n' +
      'COLUNAS DA DE DE ENTRADA (nome, tipo e tamanho, como copiadas do Marketing Cloud)\n' + (e.colunas || '(não informadas: use as colunas citadas pelo DBM e avise)') + '\n\n' +
      (tem(e.amostra) ? 'AMOSTRA DE VALORES (para entender formatos; não repita dados pessoais)\n' + e.amostra + '\n\n' : '') +
      (tem(e.observacoes) ? 'OBSERVAÇÕES DE QUEM CONSTRÓI\n' + e.observacoes + '\n\n' : '') +
      'Responda SOMENTE com um objeto JSON neste formato:\n' +
      '{"disparo": {"nome": "QR_..._DISPARO", "target": "nome da DE", "acao": "Overwrite", "sql": "SELECT ..."},\n' +
      ' "historico": {"nome": "QR_..._HISTORICO", "target": "nome da DE", "acao": "Append", "sql": "SELECT ..."},\n' +
      ' "camposDE": [{"nome": "", "tipo": "Text|Number|Decimal|Date|Phone|EmailAddress|Boolean", "tamanho": "", "pk": false, "origem": "coluna de entrada ou expressão"}],\n' +
      ' "filtros": [{"regra": "o que o filtro faz", "sql": "trecho do WHERE", "fonte": "onde a OS ou o DBM pede"}],\n' +
      ' "pendencias": ["o que precisa ser confirmado antes de rodar"],\n' +
      ' "perguntas": ["pergunta objetiva ao DBM ou ao solicitante"]}\n' +
      'O SQL deve ser T-SQL do SFMC, válido, com os apelidos iguais aos nomes de camposDE. Cada filtro do WHERE deve estar em "filtros".';
  }

  function pedidoJornada(o) {
    const q = o.ia && o.ia.query && o.ia.query.dados;
    return 'Desenhe a jornada no Journey Builder e a automação desta OS.\n\n' +
      'OS\n' + json(fatosDaOS(o)) + '\n\n' +
      'NOMES\n' + json(R.nomesDaOS(o).grupos.map(g => ({ grupo: g.titulo, itens: g.itens.map(i => i.nome + ': ' + i.valor) }))) + '\n\n' +
      (q ? 'QUERY DEFINIDA\n' + json({ camposDE: q.camposDE, filtros: q.filtros }) + '\n\n' : '') +
      'Responda SOMENTE com um objeto JSON neste formato:\n' +
      '{"entrada": {"fonte": "DE ...", "agendamento": "automação e passo que dispara", "frequencia": "", "horario": "", "inicio": "", "fim": "", "reentrada": ""},\n' +
      ' "automacao": [{"ordem": 1, "atividade": "nome", "o_que_faz": ""}],\n' +
      ' "fluxo": [<nó>],\n' +
      ' "configuracao": ["passo a passo curto para configurar no Journey Builder"],\n' +
      ' "riscos": ["o que pode dar errado e como evitar"]}\n' +
      'Cada <nó> é um de: {"tipo": "envio", "canal": "SMS|RCS|E-mail|Push|WhatsApp|WibPush", "atividade": "nome da atividade", "detalhe": ""}, ' +
      '{"tipo": "espera", "detalhe": "quanto ou até quando"}, ' +
      '{"tipo": "split", "nome": "pergunta do split", "campo": "campo do Journey Data", "caminhos": [{"rotulo": "", "condicao": "", "fluxo": [<nó>]}]}, ' +
      '{"tipo": "saida", "detalhe": ""}. Use os nomes da lista NOMES.';
  }

  function conversaInicial(o) {
    return 'Você vai tirar dúvidas de quem está construindo esta jornada. Responda curto, com o passo a passo quando for configuração, e com SQL quando for query.\n\nOS\n' + json(fatosDaOS(o)) +
      (o.ia && o.ia.query && o.ia.query.dados ? '\n\nQUERY ATUAL\n' + o.ia.query.dados.disparo.sql : '') +
      '\n\nNOMES\n' + json(R.nomesDaOS(o).grupos.flatMap(g => g.itens.map(i => i.nome + ': ' + i.valor)));
  }

  // ------------------------------------------------------------------ respostas
  // Lê o JSON de uma resposta: o texto todo, um bloco ```json ou do primeiro { ao último }.
  function extrairJSON(texto) {
    const t = String(texto || '').trim();
    const tentar = (s) => { try { return JSON.parse(s); } catch (e) { return undefined; } };
    let v = tentar(t); if (v !== undefined) return v;
    const cerca = t.match(/```(?:json)?\s*([\s\S]*?)```/); if (cerca) { v = tentar(cerca[1].trim()); if (v !== undefined) return v; }
    const i = t.indexOf('{'), j = t.lastIndexOf('}');
    if (i >= 0 && j > i) { v = tentar(t.slice(i, j + 1)); if (v !== undefined) return v; }
    throw new Error('a resposta do Claude não veio em JSON');
  }
  const lista = (v) => Array.isArray(v) ? v.map(x => typeof x === 'string' ? x.trim() : x).filter(x => x && (typeof x !== 'string' || x.length)) : [];
  const texto = (v) => typeof v === 'string' ? v.trim() : (v == null ? '' : String(v));
  const CHAVES_CAMPOS = new Set(CAMPOS.map(([k]) => k));
  const PARTES = ['texto', 'titulo', 'botao', 'url', 'imagem', 'assunto'];

  function normalizarLeitura(v) {
    const d = v && typeof v === 'object' ? v : {};
    const copies = {};
    Object.entries(d.copies || {}).forEach(([c, x]) => {
      if (!C.CANAIS.includes(c) || !x || typeof x !== 'object') return;
      const p = {}; PARTES.forEach(k => { if (tem(x[k])) p[k] = texto(x[k]); });
      if (Object.keys(p).length) copies[c] = p;
    });
    return {
      resumo: texto(d.resumo),
      campos: lista(d.campos).filter(c => c && CHAVES_CAMPOS.has(c.campo) && tem(c.valor)).map(c => ({ campo: c.campo, valor: texto(c.valor), motivo: texto(c.motivo) })),
      copies, regras: lista(d.regras).map(texto), instrucoes: lista(d.instrucoes).map(texto),
      datas: { inicio: texto(d.datas && d.datas.inicio), fim: texto(d.datas && d.datas.fim), envio: texto(d.datas && d.datas.envio) },
      contradicoes: lista(d.contradicoes).map(texto), perguntas: lista(d.perguntas).map(texto),
    };
  }

  function normalizarQuery(v) {
    const d = v && typeof v === 'object' ? v : {};
    const q = (x, acao) => ({ nome: texto(x && x.nome), target: texto(x && x.target), acao: texto(x && x.acao) || acao, sql: texto(x && x.sql) });
    const out = {
      disparo: q(d.disparo, 'Overwrite'), historico: q(d.historico, 'Append'),
      camposDE: lista(d.camposDE).filter(c => c && tem(c.nome)).map(c => ({ nome: texto(c.nome), tipo: texto(c.tipo), tamanho: texto(c.tamanho), pk: c.pk === true, origem: texto(c.origem) })),
      filtros: lista(d.filtros).filter(f => f && tem(f.regra)).map(f => ({ regra: texto(f.regra), sql: texto(f.sql), fonte: texto(f.fonte) })),
      pendencias: lista(d.pendencias).map(texto), perguntas: lista(d.perguntas).map(texto),
    };
    if (!tem(out.disparo.sql)) throw new Error('a resposta não trouxe a query de disparo');
    out.avisos = conferirQuery(out);
    return out;
  }
  // Conferências automáticas na query do Claude, para não depender só dela.
  function conferirQuery(q) {
    const a = [];
    const sql = q.disparo.sql;
    if (!/^\s*SELECT\b/i.test(sql)) a.push('A query de disparo não começa com SELECT.');
    if (/\b(INSERT|UPDATE|DELETE|DROP|MERGE|TRUNCATE)\b/i.test(sql + ' ' + q.historico.sql)) a.push('A query tem comando que altera dados (o SFMC só aceita SELECT).');
    // Apelidos ficam fora de parênteses: tira CAST(... AS INT), subconsultas e funções antes de procurar.
    let semParenteses = sql; for (let i = 0; i < 20 && /\([^()]*\)/.test(semParenteses); i++) semParenteses = semParenteses.replace(/\([^()]*\)/g, '');
    const apelidos = [...semParenteses.matchAll(/\bAS\s+\[?([A-Za-z_][\w]*)\]?/gi)].map(m => m[1].toLowerCase());
    const campos = q.camposDE.map(c => c.nome.toLowerCase());
    apelidos.filter(x => campos.length && !campos.includes(x)).forEach(x => a.push('O apelido "' + x + '" não está na lista de campos da DE de disparo.'));
    q.camposDE.filter(c => /decimal/i.test(c.tipo) && /38/.test(c.tamanho)).forEach(c => a.push('O campo ' + c.nome + ' está como Decimal 38: o SFMC não salva; use Number com CAST.'));
    if (!q.camposDE.some(c => c.pk)) a.push('Nenhum campo marcado como chave primária na DE de disparo.');
    return a;
  }

  function normalizarJornada(v) {
    const d = v && typeof v === 'object' ? v : {};
    const no = (n, prof) => {
      if (!n || typeof n !== 'object' || prof > 6) return null;
      const tipo = ['envio', 'espera', 'split', 'saida'].includes(n.tipo) ? n.tipo : null;
      if (!tipo) return null;
      if (tipo === 'split') return { tipo, nome: texto(n.nome), campo: texto(n.campo), caminhos: lista(n.caminhos).map(c => ({ rotulo: texto(c.rotulo), condicao: texto(c.condicao), fluxo: lista(c.fluxo).map(x => no(x, prof + 1)).filter(Boolean) })) };
      return { tipo, canal: texto(n.canal), atividade: texto(n.atividade), detalhe: texto(n.detalhe) };
    };
    const e = d.entrada || {};
    return {
      entrada: ['fonte', 'agendamento', 'frequencia', 'horario', 'inicio', 'fim', 'reentrada'].reduce((a, k) => (a[k] = texto(e[k]), a), {}),
      automacao: lista(d.automacao).filter(x => x && typeof x === 'object').map((x, i) => ({ ordem: Number(x.ordem) || i + 1, atividade: texto(x.atividade), o_que_faz: texto(x.o_que_faz) })),
      fluxo: lista(d.fluxo).map(x => no(x, 0)).filter(Boolean),
      configuracao: lista(d.configuracao).map(texto), riscos: lista(d.riscos).map(texto),
    };
  }

  // Desenho básico sem o Claude, a partir dos canais da OS (o Claude refina).
  function jornadaPadrao(o) {
    const b = G.base(o.taxonomy) || '<taxonomia>';
    const cs = o.channels || [];
    const envio = (c) => ({ tipo: 'envio', canal: c, atividade: b + '_' + (global.JKCanais.SUFIXO[c] || c) + '_1', detalhe: '' });
    let fluxo;
    if (cs.includes('RCS') && cs.includes('SMS')) {
      fluxo = [{ tipo: 'split', nome: 'Recebe RCS?', campo: 'flag de RCS (Journey Data)', caminhos: [
        { rotulo: 'Sim', condicao: 'flag de RCS = 1', fluxo: [envio('RCS'), { tipo: 'saida', detalhe: '' }] },
        { rotulo: 'Não (Remainder)', condicao: 'demais', fluxo: [envio('SMS'), { tipo: 'saida', detalhe: '' }] }] }];
      cs.filter(c => c !== 'RCS' && c !== 'SMS').forEach(c => fluxo.unshift(envio(c)));
    } else fluxo = cs.map(envio).concat([{ tipo: 'saida', detalhe: '' }]);
    return {
      entrada: { fonte: 'DE ' + b + '_DISPARO', agendamento: 'Automação AUT_' + b + ' (depois da query de disparo)', frequencia: o.recurrence || '', horario: '03:45 (padrão do time)', inicio: o.start || '', fim: o.end || '', reentrada: /di[aá]ri|semanal|recorr/i.test(o.recurrence || '') ? 'Re-entry anytime' : '' },
      automacao: [{ ordem: 1, atividade: 'QR_' + b + '_DISPARO', o_que_faz: 'Gera a base do dia (Overwrite)' }, { ordem: 2, atividade: 'QR_' + b + '_HISTORICO', o_que_faz: 'Acumula o histórico (Append)' }],
      fluxo, configuracao: [], riscos: [], padrao: true,
    };
  }

  // ------------------------------------------------------------------ chamada à API
  function erroAPI(status, corpo) {
    const tipo = corpo && corpo.error && corpo.error.type;
    const msg = corpo && corpo.error && corpo.error.message;
    const M = {
      401: 'Chave de API inválida ou revogada. Confira em Claude › Configurar.',
      403: 'A chave não tem permissão para este modelo ou foi bloqueada.',
      404: 'Modelo não encontrado para esta chave.',
      413: 'O pedido ficou grande demais (PDF ou texto). Tente sem o PDF.',
      429: 'Limite de uso da API atingido. Espere um pouco e tente de novo.',
      529: 'A API está sobrecarregada agora. Tente de novo em instantes.',
    };
    const e = new Error(M[status] || ('Erro da API (' + status + (tipo ? ', ' + tipo : '') + ')' + (msg ? ': ' + msg : '')));
    e.status = status; return e;
  }

  // Monta o corpo da chamada. pdfBase64 (opcional) vai em cache, para a conversa reaproveitar.
  function corpoChamada(opcoes) {
    const content = [];
    if (opcoes.pdfBase64) content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: opcoes.pdfBase64 }, cache_control: { type: 'ephemeral' } });
    const turnos = opcoes.turnos && opcoes.turnos.length ? opcoes.turnos : [{ role: 'user', content: opcoes.pedido }];
    const messages = turnos.map((t, i) => ({ role: t.role, content: i === 0 && content.length ? content.concat([{ type: 'text', text: t.content }]) : t.content }));
    const corpo = { model: opcoes.modelo, max_tokens: opcoes.maxTokens || 16000, system: [{ type: 'text', text: SISTEMA(), cache_control: { type: 'ephemeral' } }], messages };
    if (opcoes.stream) corpo.stream = true;
    return corpo;
  }

  async function chamar(opcoes) {
    const cfg = lerConfig();
    if (!cfg.chave) throw new Error('Configure sua chave de API do Claude (botão Claude na barra lateral).');
    const modelo = opcoes.modelo || cfg.modelo || MODELO_PADRAO;
    const corpo = corpoChamada(Object.assign({}, opcoes, { modelo }));
    const resp = await global.fetch(API, {
      method: 'POST', signal: opcoes.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': cfg.chave, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify(corpo),
    });
    if (!resp.ok) { let j = null; try { j = await resp.json(); } catch (e) { /* */ } throw erroAPI(resp.status, j); }
    let textoFinal = '', uso = {}, parada = '';
    if (opcoes.stream && resp.body && resp.body.getReader) {
      const leitor = resp.body.getReader(); const dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { value, done } = await leitor.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let k;
        while ((k = buf.indexOf('\n\n')) >= 0) {
          const bloco = buf.slice(0, k); buf = buf.slice(k + 2);
          const linha = bloco.split('\n').find(l => l.startsWith('data:')); if (!linha) continue;
          let ev; try { ev = JSON.parse(linha.slice(5)); } catch (e) { continue; }
          if (ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta') { textoFinal += ev.delta.text; if (opcoes.aoEscrever) opcoes.aoEscrever(textoFinal); }
          else if (ev.type === 'message_start' && ev.message) uso = Object.assign({}, ev.message.usage);
          else if (ev.type === 'message_delta') { if (ev.usage) uso = Object.assign(uso, ev.usage); if (ev.delta && ev.delta.stop_reason) parada = ev.delta.stop_reason; }
          else if (ev.type === 'error') throw erroAPI(0, ev);
        }
      }
    } else {
      const j = await resp.json();
      textoFinal = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
      uso = j.usage || {}; parada = j.stop_reason || '';
    }
    const valor = custo(modelo, uso);
    registrarGasto(valor);
    return { texto: textoFinal, uso, custo: valor, modelo, cortado: parada === 'max_tokens' };
  }

  global.JKIA = {
    MODELOS, MODELO_PADRAO, lerConfig, gravarConfig, ligado, chaveParece, custo, gastoDoMes,
    fatosDaOS, pedidoLeitura, pedidoQuery, pedidoJornada, conversaInicial, SISTEMA,
    extrairJSON, normalizarLeitura, normalizarQuery, normalizarJornada, conferirQuery, jornadaPadrao,
    corpoChamada, chamar,
  };
})(typeof window !== 'undefined' ? window : globalThis);
