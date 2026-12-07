/*
 * Jornadas Akross — interface.
 * Depende de: JKConteudo (conteudo.js), JKGeradores (geradores.js), HikeExtrator (hike-extrator.js).
 * Dados: localStorage "akross_jornadas_v1" (mesmo formato das versões anteriores).
 * Rotas: #/ (todas as OS) · #/os/<id>/<passo>
 */
(function () {
  'use strict';

  const C = window.JKConteudo, G = window.JKGeradores;
  const STORE = 'akross_jornadas_v1';
  const PASSOS = [
    ['briefing', 'Briefing'], ['nomes', 'Nomes'], ['queries', 'Segmento e queries'],
    ['copy', 'Canais'], ['checklist', 'Checklist'], ['historico', 'Histórico'],
  ];
  const ICONE_OK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tem = (v) => String(v ?? '').trim().length > 0;
  const uid = () => 'os_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  const agora = () => new Date().toISOString();
  const dataHora = (iso) => { try { const d = new Date(iso); return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };

  // ------------------------------------------------------------------ dados
  let data = carregar();
  let rota = lerRota();
  let importando = null; // { msg, pct }
  const canalCopyAtivo = {}; // por OS

  function carregar() {
    let d;
    try { d = JSON.parse(localStorage.getItem(STORE)); } catch (e) { d = null; }
    if (!d || !Array.isArray(d.os)) d = { os: [] };
    // Remove a OS fictícia criada pelas primeiras versões, se nunca foi usada.
    d.os = d.os.filter(o => !(o.title === 'Jornada fictícia de retenção' && (o.events || []).length <= 1));
    d.os.forEach(migrar);
    return d;
  }
  function migrar(o) {
    o.channels = o.channels || (o.channel ? [o.channel] : []);
    o.messages = o.messages || {};
    o.checks = o.checks || {};
    o.events = o.events || [];
    o.segment = o.segment || {};
    o.query = o.query || {};
    o.copiados = o.copiados || {};
    o.tipos = o.tipos || {};
    const copies = {};
    Object.entries(o.copies || {}).forEach(([c, v]) => { copies[c] = typeof v === 'string' ? { texto: v } : (v || {}); });
    if (o.copy && o.channel && !copies[o.channel]) copies[o.channel] = { texto: o.copy };
    o.copies = copies;
    return o;
  }
  function salvar() {
    try { localStorage.setItem(STORE, JSON.stringify(data)); }
    catch (e) { toast('Não foi possível salvar: o armazenamento do navegador está cheio. Baixe um backup e apague OS antigas.'); }
  }
  function log(o, tipo, detalhe) { o.events.unshift({ type: tipo, detail: detalhe, at: agora() }); o.updated = agora(); }
  function osAtual() { return data.os.find(o => o.id === rota.id); }

  let toastTimer;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2600);
  }
  async function copiarTexto(t) {
    try { await navigator.clipboard.writeText(t); }
    catch (e) {
      const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
  }

  // ------------------------------------------------------------------ rotas
  function lerRota() {
    const m = location.hash.match(/^#\/os\/([^/]+)(?:\/(\w+))?/);
    if (m) return { view: 'os', id: decodeURIComponent(m[1]), passo: PASSOS.some(p => p[0] === m[2]) ? m[2] : 'briefing' };
    return { view: 'home' };
  }
  function ir(hash) { if (location.hash === hash) render(); else location.hash = hash; }
  window.addEventListener('hashchange', () => { rota = lerRota(); render(); $('#main').scrollTo?.(0, 0); window.scrollTo(0, 0); });

  // --------------------------------------------------------- cálculos da OS
  const tipoDe = (o, c) => (C.TIPOS_CANAL[c] || []).includes(o.tipos[c]) ? o.tipos[c] : C.TIPO_PADRAO[c];
  function nomesDaOS(o) { return G.taxonomias(o.taxonomy, o.channels, o.messages, { numero: o.number, centroCusto: o.cost, tipos: Object.fromEntries((o.channels || []).map(c => [c, tipoDe(o, c)])) }); }
  function camposDaOS(o) {
    return G.campos({ canais: o.channels, tipoPessoa: o.personType, escolhas: o.query.campos || {}, personalizados: o.query.personalizados || [], colunasEntregues: o.segment.columns });
  }
  function queriesDaOS(o) {
    if (!o.query.topManual) o.query.top = G.sugerirTop(o.segment.total).top;
    if (o.query.quarentena === undefined || o.query.quarentena === '') o.query.quarentena = 7;
    const colunas = camposDaOS(o).filter(c => c.marcado).map(c => c.expr);
    return G.queries({ entrada: o.segment.entry, taxonomia: o.taxonomy, canais: o.channels, colunas, top: o.query.top, quarentena: o.query.quarentena, numero: o.number });
  }
  function itensQuery(o, q) {
    const b = G.base(o.taxonomy);
    if (!q.disparo) return [];
    const itens = [{ id: 'sql_disparo', nome: 'Query da DE de disparo', valor: q.disparo, dica: 'Teste no Query Studio e salve em QR_' + b + '_disparo · destino ' + b + '_disparo · Overwrite.' }];
    if (q.historico) itens.push({ id: 'sql_historico', nome: 'Query da DE de histórico', valor: q.historico, dica: 'Salve em QR_' + b + '_historico · destino ' + b + '_historico · Append. Roda depois da query de disparo.' });
    return itens;
  }
  function itensChecklist(o) {
    return C.CHECKLIST.map(([titulo, itens], si) => {
      const lista = itens.map((t, ii) => ({ id: si + '_' + ii, texto: t }));
      if (titulo === 'Por canal') {
        let ii = 0;
        (o.channels || []).forEach(c => (C.CHECKLIST_CANAL[c] || []).forEach(t => lista.push({ id: si + '_' + (ii++), texto: t, canal: c })));
      }
      return { titulo, itens: lista };
    }).filter(s => s.itens.length);
  }
  const marcado = (o, id, valor) => !!valor && o.copiados[id]?.valor === valor;

  function progresso(o) {
    const nomes = nomesDaOS(o).grupos.filter(g => !g.opcional).flatMap(g => g.itens);
    const qi = itensQuery(o, queriesDaOS(o));
    const chk = itensChecklist(o).flatMap(s => s.itens);
    const p = {
      nomes: { f: nomes.filter(i => marcado(o, i.id, i.valor)).length, t: nomes.length },
      queries: { f: qi.filter(i => marcado(o, i.id, i.valor)).length, t: qi.length || 2 },
      checklist: { f: chk.filter(i => o.checks[i.id]?.done).length, t: chk.length },
      revisado: !!o.revisado,
    };
    const f = p.nomes.f + p.queries.f + p.checklist.f + (p.revisado ? 1 : 0);
    const t = p.nomes.t + p.queries.t + p.checklist.t + 1;
    p.pct = t ? Math.round(f / t * 100) : 0;
    return p;
  }

  function parseData(v) {
    const t = String(v || '').trim();
    let m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
    m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  }
  function aaaammdd(v) { const d = parseData(v); return d ? '' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') : ''; }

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

  function diagnostico(o) {
    const bloq = [], aten = [], info = [];
    const cs = o.channels || [];
    const colunas = String(o.extraColumns || '') + ' ' + String(o.segment.columns || '');
    if (!tem(o.number)) bloq.push('Número do Hike não identificado.');
    if (!tem(o.title)) bloq.push('Título do caso de uso não informado.');
    if (!cs.length) bloq.push('Nenhum canal marcado para esta OS.');
    cs.filter(c => copyVazia(o, c)).forEach(c => bloq.push('Copy de ' + c + ' não encontrada no Hike. Peça o texto ao solicitante ou confirme onde ele está registrado.'));
    if (!tem(o.start)) bloq.push('Data de início da comunicação ausente.');
    if (!tem(o.taxonomy)) bloq.push('Taxonomia não informada: sem ela não há nomes para as peças.');

    if (!tem(o.end)) aten.push('Data de fim ausente: confirme a vigência (é o End Date da automação).');
    if (!tem(o.cost)) aten.push('Centro de custo não informado.');
    if (!tem(o.controlGroup)) aten.push('Grupo de controle universal não informado: toda jornada deve ter ganho mensurável.');
    if (!tem(o.measurement)) aten.push('Critérios de sucesso não informados.');
    if (!tem(o.communicationChoice)) aten.push('Tipo de comunicação com o cliente não informado.');
    if (o.architecture && !/salesforce|sfmc|smc/i.test(o.architecture)) aten.push('Arquitetura Martech não é SFMC: confirme a plataforma.');
    if (o.strategyEmail && !/@(claro\.com\.br|akross\.com\.br)$/i.test(o.strategyEmail)) aten.push('E-mail da estratégia pode não ser corporativo.');
    const hoje = new Date(new Date().toDateString());
    const fim = parseData(o.end); if (fim && fim < hoje) aten.push('Data de fim já passou.');
    if (o.taxonomy) {
      const p = G.base(o.taxonomy).split('_');
      if (o.number && p[1] && p[1] !== String(o.number)) aten.push('O número do Hike na taxonomia (' + p[1] + ') difere do campo Número do Hike.');
      if (o.created && p[0] && aaaammdd(o.created) && p[0] !== aaaammdd(o.created)) aten.push('A data da taxonomia (' + p[0] + ') difere de "Criado em".');
      if (o.cost && p.length > 1 && p[p.length - 1] !== o.cost) aten.push('O centro de custo da taxonomia difere do campo Centro de custo.');
    }
    if (o.extraColumns && /N\/A/i.test(o.extraColumns) && cs.length) aten.push('Colunas adicionais = N/A: confirme se a jornada não precisa de variáveis.');
    if (!tem(o.segment.entry)) aten.push('Segmento ainda não entregue pelo DBM (nome da DE de entrada).');
    else if (!tem(o.segment.columns)) aten.push('O DBM não listou as colunas entregues: confira no segmento antes de rodar a query.');
    if (cs.includes('RCS') && tem(o.segment.columns) && !/rcs/i.test(colunas)) aten.push('RCS: a flag de RCS habilitado não aparece nas colunas entregues.');
    if (cs.includes('Push') && tem(o.segment.columns) && !/opt.?in|mcm|mcr/i.test(colunas)) aten.push('Push: o opt-in do aplicativo não aparece nas colunas entregues.');
    if (cs.includes('E-mail') && tem(o.segment.columns) && !/e.?mail/i.test(colunas)) aten.push('E-mail: a coluna de e-mail não aparece nas colunas entregues.');
    const link = String(o.communicationLink || '');
    if (/^http:\/\//i.test(link)) aten.push('O link da comunicação usa http://: peça a versão https://.');
    cs.filter(c => !copyVazia(o, c) && problemasCopy(o, c).some(r => r[0] === 'erro')).forEach(c => aten.push('A copy de ' + c + ' fere as regras do canal (veja o passo Copy).'));
    if (o.dateTimezoneWarning) aten.push(o.dateTimezoneWarning);

    if ((o.otherChannels || []).length) info.push('A OS também pede canais fora do Journey Builder: ' + o.otherChannels.join(', ') + '.');
    if (o.extractionMode === 'ocr') info.push('Campos lidos por OCR: confira taxonomia, centro de custo, datas e e-mails com o PDF.');
    return { bloq, aten, info };
  }

  // ---------------------------------------------------------------- render
  function render() {
    renderSidebar();
    if (rota.view === 'os') {
      const o = osAtual();
      if (!o) { ir('#/'); return; }
      renderOS(o);
    } else renderHome();
  }

  function linksAtuais() {
    try { const l = JSON.parse(localStorage.getItem('akross_links')); if (Array.isArray(l)) return l; } catch (e) { /* padrão */ }
    return C.LINKS;
  }
  function renderLinks(editando) {
    const box = $('#links'); if (!box) return;
    const l = linksAtuais();
    box.innerHTML = editando
      ? '<textarea id="linksTxt" rows="6" aria-label="Links: um por linha, no formato Nome | URL">' + esc(l.map(([n, u]) => n + ' | ' + u).join('\n')) + '</textarea><div class="side-tools"><button class="icon-btn" id="linksSalvar">Salvar</button><button class="icon-btn" id="linksPadrao">Restaurar padrão</button></div><p class="hint">Um por linha: Nome | URL. Ficam só neste navegador.</p>'
      : '<div class="links-head"><span>Links úteis</span><button class="icon-btn" id="linksEditar">Editar</button></div>' + l.map(([n, u]) => '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(n) + '</a>').join('');
    $('#linksEditar')?.addEventListener('click', () => renderLinks(true));
    $('#linksSalvar')?.addEventListener('click', () => {
      const novos = $('#linksTxt').value.split('\n').map(x => x.split('|').map(y => y.trim())).filter(([n, u]) => n && /^https?:\/\//i.test(u || ''));
      try { localStorage.setItem('akross_links', JSON.stringify(novos)); } catch (e) { /* sem armazenamento */ }
      renderLinks(false);
    });
    $('#linksPadrao')?.addEventListener('click', () => { try { localStorage.removeItem('akross_links'); } catch (e) { /* */ } renderLinks(false); });
  }

  function renderSidebar() {
    const q = ($('#busca').value || '').toLowerCase();
    const lista = data.os.slice().sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')))
      .filter(o => !q || (o.number + ' ' + o.title).toLowerCase().includes(q));
    $('#listaOS').innerHTML = lista.map(o => {
      const p = progresso(o);
      return '<a class="os-link" href="#/os/' + encodeURIComponent(o.id) + '/briefing"' + (rota.id === o.id ? ' aria-current="page"' : '') + '>' +
        '<span class="num">' + esc(o.number || 'sem número') + '</span><span class="pct">' + p.pct + '%</span>' +
        '<span class="tit">' + esc(o.title || 'Sem título') + '</span><span class="bar"><i style="width:' + p.pct + '%"></i></span></a>';
    }).join('') || '<p class="vazio">' + (q ? 'Nenhuma OS encontrada.' : 'Nenhuma OS ainda.') + '</p>';
    $('#linkTodas').toggleAttribute('aria-current', rota.view === 'home');
  }

  // ------------------------------------------------------------ todas as OS
  const filtros = { etapa: '', canal: '' };
  function blocoImportando() {
    if (!importando) return '';
    return '<div class="importando" role="status"><b>Lendo o PDF da OS</b><span class="muted">' + esc(importando.msg) + '</span>' +
      '<div class="barra' + (importando.pct != null ? ' det' : '') + '"><i' + (importando.pct != null ? ' style="width:' + importando.pct + '%"' : '') + '></i></div>' +
      '<span class="hint">O arquivo é lido neste navegador e não é enviado a nenhum serviço.</span></div>';
  }
  function renderHome() {
    document.title = 'Jornadas Akross';
    const os = data.os;
    const abertas = os.filter(o => !C.ETAPAS_ENCERRADAS.includes(o.stage));
    const lista = os.filter(o => (!filtros.etapa || o.stage === filtros.etapa) && (!filtros.canal || (o.channels || []).includes(filtros.canal)))
      .sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')));
    const drop = '<div class="dropzone' + (os.length ? ' compacta' : '') + '" id="drop">' +
      (os.length
        ? '<strong>Nova OS</strong><span class="muted">Arraste aqui o PDF exportado do Hike ou</span><button class="btn btn-primary btn-sm" data-acao="importar">Escolher PDF</button>'
        : '<h2>Comece pela OS do Hike</h2><p>Arraste o PDF exportado do Hike para cá. O app lê o briefing, aponta o que falta e monta as taxonomias e as queries.</p>' +
          '<div style="display:flex;gap:8px;margin-top:6px"><button class="btn btn-primary" data-acao="importar">Escolher PDF</button><button class="btn" data-acao="nova">Criar OS em branco</button></div>' +
          '<p class="hint" style="margin-top:8px">Dica: no Hike, use Imprimir › Salvar como PDF do Chrome. A leitura fica instantânea e sem OCR.</p>') + '</div>';
    let corpo = '';
    if (os.length) {
      corpo = '<p class="stats"><span><b>' + abertas.length + '</b>em andamento</span><span><b>' + (os.length - abertas.length) + '</b>encerradas</span><span><b>' + os.length + '</b>no total</span></p>' +
        '<div class="filtros"><select id="fEtapa" aria-label="Filtrar por etapa"><option value="">Todas as etapas</option>' + C.ETAPAS.map(e => '<option' + (filtros.etapa === e ? ' selected' : '') + '>' + esc(e) + '</option>').join('') + '</select>' +
        '<select id="fCanal" aria-label="Filtrar por canal"><option value="">Todos os canais</option>' + C.CANAIS.map(c => '<option' + (filtros.canal === c ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></div>' +
        (lista.length ? '<table class="lista"><thead><tr><th>Hike</th><th>Título</th><th class="col-opc">Canais</th><th class="col-opc">Etapa</th><th>Progresso</th><th class="col-opc">Atualizada</th></tr></thead><tbody>' +
          lista.map(o => { const p = progresso(o); return '<tr data-id="' + esc(o.id) + '" tabindex="0"><td class="num">' + esc(o.number || '—') + '</td><td>' + esc(o.title || 'Sem título') + '</td><td class="col-opc">' + (o.channels || []).map(c => '<span class="chip">' + esc(c) + '</span>').join(' ') + '</td><td class="col-opc">' + esc(o.stage || '—') + '</td><td><span class="prog"><i><b style="width:' + p.pct + '%"></b></i>' + p.pct + '%</span></td><td class="col-opc muted">' + (o.updated ? dataHora(o.updated) : '—') + '</td></tr>'; }).join('') +
          '</tbody></table>' : '<p class="muted">Nenhuma OS com esses filtros.</p>');
    }
    $('#main').innerHTML = '<div class="home"><h1>Ordens de serviço</h1><p class="muted" style="margin:0 0 20px">Cada OS do Hike vira uma ficha de construção: briefing revisado, nomes copiados, queries prontas e checklist até a ativação.</p>' +
      blocoImportando() + drop + corpo + '</div>';
    ligarDrop($('#drop'));
    $('#fEtapa')?.addEventListener('change', e => { filtros.etapa = e.target.value; renderHome(); });
    $('#fCanal')?.addEventListener('change', e => { filtros.canal = e.target.value; renderHome(); });
    $$('.lista tbody tr').forEach(tr => {
      const abrir = () => ir('#/os/' + encodeURIComponent(tr.dataset.id) + '/briefing');
      tr.addEventListener('click', abrir);
      tr.addEventListener('keydown', e => { if (e.key === 'Enter') abrir(); });
    });
  }
  function ligarDrop(el) {
    if (!el) return;
    ['dragenter', 'dragover'].forEach(t => el.addEventListener(t, e => { e.preventDefault(); el.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(t => el.addEventListener(t, () => el.classList.remove('over')));
    el.addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) importarPDF(f, null); });
  }

  // ------------------------------------------------------------------ a OS
  function renderOS(o) {
    document.title = (o.number ? o.number + ' · ' : '') + 'Jornadas Akross';
    if (!$('#osHead') || $('#osHead').dataset.os !== o.id) $('#main').innerHTML = '<header class="os-head" id="osHead"></header><div class="page" id="osPage"></div>';
    renderHead(o);
    renderPasso(o);
  }

  const ROTULOS_REGUA = ['Data', 'Hike', 'Origem', 'Caso de uso', 'Objetivo', 'Produto', 'Público'];
  function regua(o) {
    const b = G.base(o.taxonomy);
    if (!b) return '<div class="ruler"><span class="sem">Sem taxonomia: informe no briefing para gerar os nomes.</span></div>';
    const p = b.split('_');
    return '<div class="ruler" aria-label="Taxonomia ' + esc(b) + '">' + p.map((v, i) => {
      const ultimo = i === p.length - 1 && p.length > 3;
      const lbl = ultimo ? 'Centro de custo' : (i < ROTULOS_REGUA.length && (p.length === 8 || i < 3) ? ROTULOS_REGUA[i] : 'Bloco ' + (i + 1));
      const k = i === 1 ? 'k-hike' : ultimo ? 'k-cc' : '';
      return '<span class="blk ' + k + '"><span class="val">' + esc(v) + '</span><span class="lbl">' + lbl + '</span></span>';
    }).join('') + '</div>';
  }

  function renderHead(o) {
    const head = $('#osHead');
    if (head.dataset.os !== o.id) {
      head.dataset.os = o.id;
      head.innerHTML = '<div class="os-head-inner">' +
        '<div class="os-title-row"><div><h1 class="os-title" id="hTitulo"></h1>' +
        '<div class="os-meta"><label>Etapa <select id="hEtapa">' + C.ETAPAS.map(e => '<option>' + esc(e) + '</option>').join('') + '</select></label><span id="hCanais"></span><span class="muted" id="hPct"></span></div></div>' +
        '<div class="os-actions"><button class="btn btn-quiet btn-sm" data-acao="reimportar" title="Ler de novo o PDF da OS (os campos lidos substituem os atuais)">Reimportar PDF</button><button class="btn btn-quiet btn-sm btn-danger" data-acao="excluir">Excluir</button></div></div>' +
        '<div id="hRegua"></div>' +
        '<nav class="steps" role="tablist">' + PASSOS.map(([id, nome], i) =>
          '<button class="step" role="tab" data-passo="' + id + '">' + (id === 'historico' ? '' : '<span class="n" data-num="' + (i + 1) + '"></span>') + '<span>' + nome + '</span><span class="cnt"></span></button>').join('') + '</nav></div>';
      $('#hEtapa').addEventListener('change', e => { const x = osAtual(); if (!x) return; x.stage = e.target.value; log(x, 'Etapa', x.stage); salvar(); renderSidebar(); });
      $$('#osHead [data-passo]').forEach(b => b.addEventListener('click', () => ir('#/os/' + encodeURIComponent(head.dataset.os) + '/' + b.dataset.passo)));
    }
    const p = progresso(o), d = diagnostico(o);
    const cs = o.channels || [];
    const errCopy = cs.filter(c => !copyVazia(o, c) && problemasCopy(o, c).some(r => r[0] === 'erro')).length;
    const semCopy = cs.filter(c => copyVazia(o, c)).length;
    const estado = {
      briefing: { ok: p.revisado, cnt: d.bloq.length ? d.bloq.length + (d.bloq.length > 1 ? ' bloqueantes' : ' bloqueante') : (p.revisado ? '' : 'revisar'), alerta: d.bloq.length > 0 },
      nomes: { ok: p.nomes.t > 0 && p.nomes.f === p.nomes.t, cnt: p.nomes.t ? p.nomes.f + '/' + p.nomes.t : '' },
      queries: { ok: tem(o.segment.entry) && p.queries.t > 0 && p.queries.f === p.queries.t, cnt: tem(o.segment.entry) ? p.queries.f + '/' + p.queries.t : 'sem segmento' },
      copy: { ok: cs.length > 0 && !errCopy && !semCopy, cnt: errCopy ? errCopy + ' com erro' : (semCopy ? semCopy + ' sem texto' : ''), alerta: errCopy > 0 },
      checklist: { ok: p.checklist.t > 0 && p.checklist.f === p.checklist.t, cnt: p.checklist.f + '/' + p.checklist.t },
      historico: {},
    };
    $('#hTitulo').innerHTML = '<span class="num">' + esc(o.number || '—') + '</span>' + esc(o.title || 'OS sem título');
    $('#hEtapa').value = C.ETAPAS.includes(o.stage) ? o.stage : C.ETAPAS[0];
    $('#hCanais').innerHTML = cs.length ? cs.map(c => '<span class="chip">' + esc(c) + '</span>').join(' ') : '<span class="muted">sem canais</span>';
    $('#hPct').textContent = p.pct + '% concluído';
    $('#hRegua').innerHTML = regua(o);
    $$('#osHead [data-passo]').forEach(b => {
      const e = estado[b.dataset.passo] || {};
      b.classList.toggle('ok', !!e.ok); b.classList.toggle('alerta', !!e.alerta);
      b.setAttribute('aria-selected', String(rota.passo === b.dataset.passo));
      const n = b.querySelector('.n'); if (n) n.textContent = e.ok ? '✓' : n.dataset.num;
      b.querySelector('.cnt').textContent = e.cnt || '';
    });
  }
  function atualizarCabecalho(o) { renderHead(o); renderSidebar(); }

  function renderPasso(o) {
    const fn = { briefing: pBriefing, nomes: pNomes, queries: pQueries, copy: pCopy, checklist: pChecklist, historico: pHistorico }[rota.passo] || pBriefing;
    $('#osPage').innerHTML = (importando && rota.view === 'os' ? blocoImportando() : '');
    const div = document.createElement('div'); $('#osPage').appendChild(div); fn(o, div);
  }

  // ------------------------------------------------------- passo: briefing
  function htmlDiag(o) {
    const d = diagnostico(o);
    const linhas = [].concat(d.bloq.map(t => ['bloq', 'Bloqueante', t]), d.aten.map(t => ['aten', 'Atenção', t]), d.info.map(t => ['info', 'Info', t]));
    const lista = linhas.length ? '<div class="diag">' + linhas.map(([k, r, t]) => '<div class="diag-row"><span class="sev ' + k + '">' + r + '</span><span>' + esc(t) + '</span></div>').join('') + '</div>'
      : '<p class="diag-ok">' + ICONE_OK + ' Nenhuma pendência automática. Confira o PDF original antes de seguir.</p>';
    const rev = o.revisado
      ? '<div class="revisao ok"><span>Briefing revisado em ' + dataHora(o.revisado) + '.</span><button class="btn btn-sm btn-quiet" data-acao="desrevisar">Desfazer</button></div>'
      : '<div class="revisao"><span>Conferiu os campos com o PDF e tratou os bloqueantes?</span><button class="btn btn-sm btn-primary" data-acao="revisar">Marcar briefing como revisado</button></div>';
    return lista + rev;
  }
  function pBriefing(o, el) {
    const campo = ([k, rot, op]) => {
      op = op || {};
      const v = o[k] ?? '';
      const fonte = o.sources?.[k] ? ' <span class="fonte" title="' + esc(o.sources[k].snippet || '') + '">p.' + esc(o.sources[k].page) + '</span>' : '';
      const cls = (op.mono ? 'mono ' : '') + (tem(v) ? '' : 'vazio-campo');
      const input = op.texto ? '<textarea id="f_' + k + '" data-f="' + k + '" class="' + cls + '" rows="3">' + esc(v) + '</textarea>'
        : '<input id="f_' + k + '" data-f="' + k + '" class="' + cls + '" value="' + esc(v) + '"' + (op.mono ? ' spellcheck="false"' : '') + '>';
      return '<div class="f' + (op.largo ? ' largo' : '') + '"><label for="f_' + k + '">' + esc(rot) + fonte + '</label>' + input + '</div>';
    };
    const abertos = ['Identificação', 'Vigência', 'Comunicação e mensuração'];
    el.innerHTML =
      '<section class="sec"><div class="sec-head"><div><h2>Diagnóstico da OS</h2><p>O que falta ou diverge no briefing, por gravidade.</p></div></div><div id="diag">' + htmlDiag(o) + '</div></section>' +
      '<section class="sec"><div class="sec-head"><div><h2>Canais</h2><p>Definem as atividades, os campos da query e as regras de copy.</p></div></div>' +
      '<div class="canal-tabs" role="group" aria-label="Canais da OS">' + C.CANAIS.map(c => '<button class="canal-tab" aria-pressed="' + (o.channels || []).includes(c) + '" aria-selected="' + (o.channels || []).includes(c) + '" data-canal="' + c + '">' + esc(c) + '</button>').join('') + '</div></section>' +
      C.GRUPOS_BRIEFING.map(g => '<details class="grupo"' + (abertos.includes(g.titulo) ? ' open' : '') + '><summary>' + esc(g.titulo) +
        ' <span class="hint">' + g.campos.filter(([k]) => tem(o[k])).length + ' de ' + g.campos.length + ' preenchidos</span></summary><div class="grid">' + g.campos.map(campo).join('') + '</div></details>').join('') +
      ((o.comments || []).length ? '<details class="grupo" open><summary>Comentários do Hike <span class="hint">' + o.comments.length + '</span></summary><div style="margin-top:8px">' +
        o.comments.map(c => '<div class="coment"><header>' + esc(c.author) + ' · ' + esc(c.date) + '</header><p>' + esc(c.text) + '</p></div>').join('') + '</div></details>' : '');

    $$('[data-f]', el).forEach(inp => {
      inp.addEventListener('input', () => { o[inp.dataset.f] = inp.value; inp.classList.toggle('vazio-campo', !tem(inp.value)); o.updated = agora(); salvar(); });
      inp.addEventListener('change', () => { log(o, 'Campo editado', inp.dataset.f); salvar(); $('#diag').innerHTML = htmlDiag(o); atualizarCabecalho(o); });
    });
    $$('[data-canal]', el).forEach(b => b.addEventListener('click', () => {
      const c = b.dataset.canal; const on = !(o.channels || []).includes(c);
      o.channels = on ? C.CANAIS.filter(x => x === c || o.channels.includes(x)) : o.channels.filter(x => x !== c);
      log(o, 'Canais', o.channels.join(', ') || 'nenhum'); salvar();
      b.setAttribute('aria-selected', on); b.setAttribute('aria-pressed', on);
      $('#diag').innerHTML = htmlDiag(o); atualizarCabecalho(o);
    }));
  }

  // ------------------------------------------------- itens copiáveis (comum)
  function htmlItem(o, it, n, sql) {
    const ok = marcado(o, it.id, it.valor);
    const quando = ok ? '<span class="quando">copiado em ' + dataHora(o.copiados[it.id].em) + '</span>' : '';
    const val = sql ? '<pre class="val" tabindex="0" data-campo="' + esc(it.id) + '">' + esc(it.valor) + '</pre>'
      : '<input class="val" readonly value="' + esc(it.valor) + '" data-campo="' + esc(it.id) + '" aria-label="' + esc(it.nome) + '">';
    return '<div class="ci' + (ok ? ' done' : '') + (sql ? ' sql' : '') + '" data-item="' + esc(it.id) + '">' +
      '<button class="chk" data-alternar="' + esc(it.id) + '" title="' + (ok ? 'Desmarcar' : 'Marcar como feito sem copiar') + '" aria-label="' + (ok ? 'Desmarcar ' : 'Marcar ') + esc(it.nome) + '"><span class="n">' + n + '</span>' + ICONE_OK + '</button>' +
      '<div><div class="nome">' + esc(it.nome) + quando + '</div>' + val + (it.dica ? '<div class="dica">' + esc(it.dica) + '</div>' : '') + '</div>' +
      '<button class="btn btn-sm copiar' + (ok ? ' btn-done' : '') + '" data-copiar="' + esc(it.id) + '">' + (ok ? 'Copiado' : 'Copiar') + '</button></div>';
  }
  function marcar(o, it) {
    if (marcado(o, it.id, it.valor)) return false;
    o.copiados[it.id] = { valor: it.valor, em: agora() };
    log(o, 'Copiado', it.nome); salvar(); return true;
  }
  // ---------------------------------------------------------- passo: nomes
  function pNomes(o, el) {
    el.innerHTML = '<section class="sec"><div class="sec-head"><div><h2>Taxonomia base</h2><p>Vem do campo Taxonomia da OS. O sufixo de canal é removido automaticamente.</p></div></div>' +
      '<div class="grid"><div class="f largo"><label for="baseTax">Taxonomia</label><input id="baseTax" class="mono" spellcheck="false" value="' + esc(o.taxonomy || '') + '" placeholder="AAAAMMDD_NUMEROHIKE_MTC_…_CENTRODECUSTO"></div></div>' +
      '<div id="nomesAvisos" class="notes"></div><div id="qtdMsgs"></div></section>' +
      '<section class="sec"><div class="sec-head"><div><h2>Nomes para construir</h2><p>Copie ao criar cada peça no Marketing Cloud e a etapa fica marcada. Também vale selecionar o campo e usar Ctrl+C.</p></div><span id="nomesProg"></span></div><div id="nomesLista"></div></section>';
    const lista = $('#nomesLista', el);
    const itens = [];
    const desenhar = () => {
      const r = nomesDaOS(o);
      $('#nomesAvisos', el).innerHTML = r.avisos.map(a => '<div class="note aviso">' + esc(a) + '</div>').join('');
      const cs = C.CANAIS.filter(c => (o.channels || []).includes(c));
      $('#qtdMsgs', el).innerHTML = cs.length ? '<div class="grid" style="margin-top:12px">' + cs.map(c => '<div class="f"><label for="m_' + c + '">Mensagens de ' + esc(c) + '</label><input id="m_' + c + '" type="number" min="1" max="20" data-msgs="' + esc(c) + '" value="' + (Number(o.messages[c]) || 1) + '"></div>').join('') + '</div>' : '';
      let n = 0;
      itens.length = 0;
      lista.innerHTML = r.grupos.map(g => '<div class="copy-group"><h3>' + esc(g.titulo) + (g.opcional ? ' <span class="muted" style="font-weight:400">opcional</span>' : '') + '</h3><div class="copy-list">' +
        g.itens.map(it => { n++; itens.push(it); return htmlItem(o, it, n, false); }).join('') + '</div></div>').join('') || '<p class="muted">Informe a taxonomia para gerar os nomes.</p>';
      const p = progresso(o).nomes;
      $('#nomesProg', el).innerHTML = p.t ? '<span class="pill' + (p.f === p.t ? ' ok' : '') + '">' + p.f + ' de ' + p.t + ' copiados</span>' : '';
      $$('[data-msgs]', el).forEach(i => i.addEventListener('change', () => { o.messages[i.dataset.msgs] = Math.max(1, Math.min(20, Number(i.value) || 1)); salvar(); desenhar(); atualizarCabecalho(o); }));
    };
    ligarItensDinamico(o, lista, () => itens, () => { desenhar(); atualizarCabecalho(o); });
    desenhar();
    $('#baseTax', el).addEventListener('input', e => { o.taxonomy = e.target.value.trim(); o.updated = agora(); salvar(); desenhar(); renderHead(o); });
    $('#baseTax', el).addEventListener('change', () => { log(o, 'Taxonomia', o.taxonomy); salvar(); renderSidebar(); });
  }

  // Versão do ligarItens que consulta a lista atual a cada evento (a lista muda quando a taxonomia muda).
  function ligarItensDinamico(o, raiz, obterItens, aoMudar) {
    const achar = (id) => obterItens().find(i => i.id === id);
    raiz.addEventListener('click', async e => {
      const b = e.target.closest('[data-copiar],[data-alternar]'); if (!b || !raiz.contains(b)) return;
      const it = achar(b.dataset.copiar || b.dataset.alternar); if (!it) return;
      if (b.dataset.copiar) { await copiarTexto(it.valor); marcar(o, it); toast('Copiado: ' + it.nome); }
      else if (marcado(o, it.id, it.valor)) { delete o.copiados[it.id]; log(o, 'Desmarcado', it.nome); salvar(); }
      else marcar(o, it);
      aoMudar();
    });
    raiz.addEventListener('focusin', e => {
      const v = e.target.closest('[data-campo]'); if (!v) return;
      if (v.select) v.select(); else { const r = document.createRange(); r.selectNodeContents(v); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    });
    raiz.addEventListener('copy', e => {
      const v = e.target.closest && e.target.closest('[data-campo]'); if (!v) return;
      const it = achar(v.dataset.campo); if (!it) return;
      setTimeout(() => { if (marcar(o, it)) { toast('Copiado: ' + it.nome); aoMudar(); } }, 0);
    });
  }

  // ------------------------------------------------- passo: segmento e queries
  function pQueries(o, el) {
    const seg = o.segment;
    el.innerHTML = '<section class="sec"><div class="sec-head"><div><h2>Segmentação de origem</h2><p>A DE do segmento criada pelo Data Cloud: Shared Data Extensions › Customer 360 Segments › pasta do centro de custo.</p></div></div>' +
      '<div class="grid"><div class="f largo"><label for="segEntry">Nome da segmentação</label><input id="segEntry" class="mono" spellcheck="false" value="' + esc(seg.entry || '') + '" placeholder="Cole o nome exato da DE do segmento"></div></div>' +
      '<div id="segFonte"></div><div id="segEntrega"></div></section><div id="qDep"></div>';

    const fonte = () => {
      $('#segFonte', el).innerHTML = seg.entry && seg.sourceComment ? '<p class="hint" style="margin:6px 0 0">Preenchido a partir do comentário de ' + esc(seg.sourceComment) + '.</p>' : '';
      const itens = [['Registros', seg.total], ['Pasta', seg.folder], ['Atualização', seg.updateRule], ['Data limite', seg.deadline], ['Publicação', seg.publishTime]].filter(x => tem(x[1]));
      $('#segEntrega', el).innerHTML = (itens.length || tem(seg.columns)) ? '<div class="entrega">' + itens.map(([k, v]) => '<div><span>' + k + '</span><b>' + esc(v) + '</b></div>').join('') +
        (tem(seg.columns) ? '<div style="grid-column:1/-1"><span>Colunas entregues pelo DBM</span><b style="font-weight:400">' + esc(seg.columns) + '</b></div>' : '') + '</div>' : '';
    };
    fonte();
    const dep = $('#qDep', el);
    const itensQ = [];
    const desenhar = () => {
      if (!tem(seg.entry)) {
        dep.innerHTML = '<section class="sec"><p class="muted">Informe o nome da segmentação para escolher os campos e gerar as queries das DEs de disparo e de histórico.</p></section>';
        itensQ.length = 0; return;
      }
      const q = queriesDaOS(o);
      const sug = G.sugerirTop(seg.total);
      const campos = camposDaOS(o);
      const secoes = [...new Set(campos.map(c => c.secao))];
      const nMarc = campos.filter(c => c.marcado).length;
      dep.innerHTML =
        '<section class="sec"><div class="sec-head"><div><h2>Volume e quarentena</h2></div></div><div class="grid">' +
        '<div class="f"><label for="qTop">Limite TOP por execução</label><input id="qTop" inputmode="numeric" value="' + esc(o.query.top || '') + '" placeholder="vazio = base inteira"><span class="hint">' + esc(sug.motivo) + '</span></div>' +
        '<div class="f"><label for="qQuar">Quarentena em dias</label><input id="qQuar" type="number" min="0" max="90" value="' + esc(o.query.quarentena) + '"><span class="hint">Padrão do processo: 7 dias sem reimpacto.</span></div></div></section>' +
        '<section class="sec"><div class="sec-head"><div><h2>Campos da DE de disparo</h2><p>Os padrões do manual para os canais desta OS já vêm marcados. O que estiver marcado entra na query.</p></div><span class="pill">' + nMarc + ' campos</span></div>' +
        '<div class="campos">' + secoes.map(s => '<div class="campos-sec"><h4>' + esc(s) + '</h4><div class="campo-opts">' + campos.filter(c => c.secao === s).map(c => {
          const trav = c.grupo === 'obrigatorio';
          const tags = (c.canais ? c.canais.filter(x => (o.channels || []).includes(x)).map(x => '<span class="tag canal">' + esc(x) + '</span>').join('') : '') +
            (c.naEntrega === true && !trav ? '<span class="tag tag-ok" title="Citado nas colunas entregues pelo DBM">entregue</span>' : '') +
            (c.naEntrega === false && c.marcado && !trav ? '<span class="tag tag-falta" title="Não aparece nas colunas listadas pelo DBM: confira no segmento">não listado</span>' : '') +
            (c.grupo === 'padrao' && c.padrao && !c.marcado ? '<span class="tag">padrão</span>' : '');
          return '<label class="campo' + (trav ? ' trav' : '') + '"><input type="checkbox" data-campo-q="' + esc(c.id) + '"' + (c.marcado ? ' checked' : '') + (trav ? ' disabled' : '') + '>' +
            '<span class="cn">' + esc(c.expr.replace(/\s+AS\s+/i, ' → ')) + tags + '</span><span class="cd">' + esc(c.desc) + '</span></label>';
        }).join('') + '</div></div>').join('') +
        '<div class="add-col"><input id="novaCol" placeholder="Outra coluna do segmento (ex.: Valor_Fatura ou Coluna AS Apelido)" spellcheck="false"><button class="btn btn-sm" id="addCol">Adicionar</button></div></div></section>' +
        '<section class="sec"><div class="sec-head"><div><h2>Queries</h2><p>Copie para o Query Studio. Mudar campos, TOP ou quarentena tira o check da query afetada.</p></div><span id="qProg"></span></div>' +
        '<div class="notes">' + q.avisos.map(a => '<div class="note">' + esc(a) + '</div>').join('') + '</div><div class="copy-list" id="qLista"></div></section>';
      itensQ.length = 0; itensQuery(o, q).forEach(i => itensQ.push(i));
      const lst = $('#qLista', dep);
      lst.innerHTML = itensQ.map((it, i) => htmlItem(o, it, i + 1, true)).join('');
      const p = progresso(o).queries;
      $('#qProg', dep).innerHTML = '<span class="pill' + (p.f === p.t ? ' ok' : '') + '">' + p.f + ' de ' + p.t + ' copiadas</span>';
      ligarItensDinamico(o, lst, () => itensQ, () => { desenhar(); atualizarCabecalho(o); });

      $('#qTop', dep).addEventListener('change', e => { o.query.top = e.target.value.replace(/\D/g, ''); o.query.topManual = true; salvar(); desenhar(); atualizarCabecalho(o); });
      $('#qQuar', dep).addEventListener('change', e => { o.query.quarentena = Math.max(0, Number(e.target.value) || 0); salvar(); desenhar(); atualizarCabecalho(o); });
      $$('[data-campo-q]', dep).forEach(cb => cb.addEventListener('change', () => {
        o.query.campos = o.query.campos || {}; o.query.campos[cb.dataset.campoQ] = cb.checked; salvar(); desenhar(); atualizarCabecalho(o);
      }));
      const add = () => {
        const v = $('#novaCol', dep).value.trim();
        if (!v) return;
        if (!/^[A-Za-z0-9_]+(\s+AS\s+[A-Za-z0-9_]+)?$/i.test(v)) { toast('Use só letras, números e _ (ou "Coluna AS Apelido").'); return; }
        o.query.personalizados = [...new Set([...(o.query.personalizados || []), v])]; log(o, 'Campo adicionado', v); salvar(); desenhar(); atualizarCabecalho(o);
      };
      $('#addCol', dep).addEventListener('click', add);
      $('#novaCol', dep).addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
    };
    desenhar();
    let t;
    $('#segEntry', el).addEventListener('input', e => {
      seg.entry = G.limparEntrada(e.target.value) ? e.target.value.trim() : '';
      delete seg.sourceComment; salvar(); fonte();
      clearTimeout(t); t = setTimeout(() => { desenhar(); atualizarCabecalho(o); }, 250);
    });
    $('#segEntry', el).addEventListener('change', () => { log(o, 'Segmentação de origem', seg.entry || 'removida'); salvar(); });
  }

  // ---------------------------------------------------------- passo: canais
  function pCopy(o, el) {
    const cs = C.CANAIS.filter(c => (o.channels || []).includes(c));
    if (!cs.length) { el.innerHTML = '<section class="sec"><p class="muted">Marque os canais da OS no passo Briefing.</p></section>'; return; }
    let canal = canalCopyAtivo[o.id] && cs.includes(canalCopyAtivo[o.id]) ? canalCopyAtivo[o.id] : cs[0];
    const estadoCanal = (c) => copyVazia(o, c) ? 'vazio' : (problemasCopy(o, c).some(r => r[0] === 'erro') ? 'erro' : '');
    const desenhar = () => {
      const regra = C.COPY[canal]; const v = o.copies[canal] = o.copies[canal] || {};
      const tipo = tipoDe(o, canal), opcoes = C.TIPOS_CANAL[canal] || [];
      const chave = canal + '/' + tipo;
      const guia = C.GUIA[chave] || [];
      const trechos = C.TRECHOS[chave] || [];
      const sintaxe = canal === 'WibPush' ? 'O WibPush não aceita variáveis.' : (tipo === 'custom' ? 'Variáveis: <<Campo>> com o nome exato da coluna (diferencia maiúsculas).' : 'Variáveis: %%Campo%% com o nome exato da coluna.');
      el.innerHTML = '<section class="sec"><div class="canal-tabs" role="tablist" aria-label="Canais">' + cs.map(c => '<button class="canal-tab" role="tab" aria-selected="' + (c === canal) + '" data-ccanal="' + c + '"><span class="dot ' + estadoCanal(c) + '"></span>' + esc(c) + ' <span class="hint" style="color:inherit;opacity:.75">' + (tipoDe(o, c) === 'custom' ? 'custom' : 'nativo') + '</span></button>').join('') + '</div>' +
        (opcoes.length > 1 ? '<div class="tipo-sel" role="radiogroup" aria-label="Tipo de atividade">' + opcoes.map(t => '<label><input type="radio" name="tipo" value="' + t + '"' + (t === tipo ? ' checked' : '') + '> ' + (t === 'custom' ? 'Custom Activity' : 'Atividade nativa') + '</label>').join('') + '</div>' : '') +
        '</section>' +
        '<section class="sec"><div class="sec-head"><div><h2>Copy de ' + esc(canal) + '</h2><p>' + esc(sintaxe) + '</p></div></div>' +
        '<div class="copy-layout"><div class="grid" style="grid-template-columns:1fr">' + regra.partes.map(([k, rot, op]) =>
          '<div class="f"><div class="lab"><label for="c_' + k + '">' + esc(rot) + '</label><span class="contador" id="cnt_' + k + '"></span></div>' +
          ((op.linhas || 1) > 1 ? '<textarea id="c_' + k + '" data-c="' + k + '" rows="' + op.linhas + '"' + (op.mono ? ' class="mono"' : '') + '>' + esc(v[k] || '') + '</textarea>' : '<input id="c_' + k + '" data-c="' + k + '" value="' + esc(v[k] || '') + '"' + (op.mono ? ' class="mono"' : '') + '>') + '</div>').join('') +
        '</div><aside class="regras"><h3>Regras de ' + esc(canal) + '</h3><p>' + esc(regra.dica) + '</p><div class="notes" id="cRes"></div></aside></div></section>' +
        (guia.length ? '<section class="sec"><div class="sec-head"><div><h2>Como configurar ' + (tipo === 'custom' ? 'a Custom de ' : 'o ') + esc(canal) + (tipo === 'custom' ? '' : ' nativo') + '</h2><p>Da Colinha MKT Cloud, do manual e dos vídeos de treinamento.</p></div></div><ol class="guia">' + guia.map(g => '<li>' + esc(g) + '</li>').join('') + '</ol></section>' : '') +
        (trechos.length ? '<section class="sec"><div class="sec-head"><div><h2>Trechos para colar no HTML</h2><p>Copie e cole no código do e-mail: a etapa fica marcada.</p></div></div><div class="copy-list" id="trechos"></div></section>' : '') +
        (chave === 'E-mail/nativo' ? '<section class="sec"><div class="sec-head"><div><h2>Einstein</h2></div></div><dl class="einstein">' + C.EINSTEIN.map(([t, d]) => '<dt>' + esc(t) + '</dt><dd>' + esc(d) + '</dd>').join('') + '</dl></section>' : '');
      const atualizar = () => {
        regra.partes.forEach(([k, , op]) => {
          const n = (v[k] || '').length, c = $('#cnt_' + k, el);
          const w = op.palavras ? ((v[k] || '').trim() ? v[k].trim().split(/\s+/).length : 0) : null;
          c.textContent = n + (op.max ? ' / ' + op.max : '') + ' caracteres' + (w != null ? ' · ' + w + ' palavras' : '');
          c.className = 'contador' + (op.max && n > op.max ? ' erro' : (op.alerta && n > op.alerta ? ' alerta' : ''));
        });
        const r = problemasCopy(o, canal);
        $('#cRes', el).innerHTML = copyVazia(o, canal) ? '<div class="note">Sem texto ainda.</div>' : (r.length ? r.map(([t, m]) => '<div class="note ' + t + '">' + esc(m) + '</div>').join('') : '<div class="note" style="border-left-color:var(--done)">Dentro das regras do canal.</div>');
        $$('[data-ccanal]', el).forEach(b => { b.querySelector('.dot').className = 'dot ' + estadoCanal(b.dataset.ccanal); });
      };
      atualizar();
      if (trechos.length) {
        const box = $('#trechos', el);
        const pintar = () => { box.innerHTML = trechos.map((t, i) => htmlItem(o, t, i + 1, t.valor.includes('\n'))).join(''); };
        pintar();
        ligarItensDinamico(o, box, () => trechos, pintar);
      }
      $$('[data-c]', el).forEach(i => {
        i.addEventListener('input', () => { v[i.dataset.c] = i.value; o.updated = agora(); salvar(); atualizar(); });
        i.addEventListener('change', () => { log(o, 'Copy editada', canal); salvar(); renderHead(o); });
      });
      $$('input[name="tipo"]', el).forEach(r => r.addEventListener('change', () => { o.tipos[canal] = r.value; log(o, 'Tipo de atividade', canal + ': ' + r.value); salvar(); desenhar(); renderHead(o); }));
      $$('[data-ccanal]', el).forEach(b => b.addEventListener('click', () => { canal = canalCopyAtivo[o.id] = b.dataset.ccanal; desenhar(); }));
    };
    desenhar();
  }

  // ------------------------------------------------------ passo: checklist
  function pChecklist(o, el) {
    const desenhar = () => {
      const secs = itensChecklist(o);
      el.innerHTML = '<section class="sec"><div class="sec-head"><div><h2>Checklist de construção e ativação</h2><p>Baseado no manual, no checklist de ativação do SMIT e no vídeo "Antes de ativar a jornada".</p></div></div>' +
        secs.map(s => { const f = s.itens.filter(i => o.checks[i.id]?.done).length; return '<div class="chk-sec"><h3>' + esc(s.titulo) + '<span class="pill' + (f === s.itens.length ? ' ok' : '') + '">' + f + '/' + s.itens.length + '</span></h3><div class="chk-list">' +
          s.itens.map(i => { const v = o.checks[i.id] || {}; return '<div class="chk-item' + (v.done ? ' feito' : '') + '"><input type="checkbox" id="k_' + i.id + '" data-k="' + i.id + '"' + (v.done ? ' checked' : '') + '>' +
            '<label for="k_' + i.id + '"><span class="txt">' + (i.canal ? '<span class="canal-pre">' + esc(i.canal) + ':</span> ' : '') + esc(i.texto) + '</span>' + (v.done && v.at ? '<br><span class="quando">feito em ' + dataHora(v.at) + '</span>' : '') + '</label>' +
            '<button class="btn btn-quiet btn-sm nota-btn" data-nota="' + i.id + '">' + (v.note ? 'Nota' : 'Anotar') + '</button>' +
            (v.note || v._abrir ? '<textarea data-n="' + i.id + '" placeholder="Observação, link de evidência, quem aprovou…">' + esc(v.note || '') + '</textarea>' : '') + '</div>'; }).join('') + '</div></div>'; }).join('') + '</section>';
      $$('[data-k]', el).forEach(cb => cb.addEventListener('change', () => {
        const v = o.checks[cb.dataset.k] = o.checks[cb.dataset.k] || {}; v.done = cb.checked; v.at = cb.checked ? agora() : null;
        log(o, 'Checklist', (cb.checked ? 'Concluído: ' : 'Reaberto: ') + cb.closest('.chk-item').querySelector('.txt').textContent.slice(0, 80)); salvar(); desenhar(); atualizarCabecalho(o);
      }));
      $$('[data-nota]', el).forEach(b => b.addEventListener('click', () => { const v = o.checks[b.dataset.nota] = o.checks[b.dataset.nota] || {}; v._abrir = true; desenhar(); $('[data-n="' + b.dataset.nota + '"]', el)?.focus(); }));
      $$('[data-n]', el).forEach(t => t.addEventListener('change', () => { const v = o.checks[t.dataset.n] = o.checks[t.dataset.n] || {}; v.note = t.value; delete v._abrir; salvar(); }));
    };
    desenhar();
  }

  // ------------------------------------------------------ passo: histórico
  function pHistorico(o, el) {
    el.innerHTML = '<section class="sec"><div class="sec-head"><div><h2>Histórico da OS</h2><p>Tudo o que foi feito nesta OS, do mais recente ao mais antigo.</p></div></div>' +
      '<div style="display:flex;gap:8px;margin-bottom:16px"><input id="nota" placeholder="Registrar uma nota (ex.: solicitante aprovou o layout por e-mail)" style="flex:1;padding:7px 10px;border:1px solid var(--line);border-radius:6px;background:var(--surface)"><button class="btn" id="addNota">Registrar</button></div>' +
      '<ol class="tl">' + (o.events || []).map(e => '<li><time>' + dataHora(e.at) + '</time><div><b>' + esc(e.type) + '</b> ' + esc(e.detail || '') + '</div></li>').join('') + '</ol></section>';
    const add = () => { const v = $('#nota', el).value.trim(); if (!v) return; log(o, 'Nota', v); salvar(); pHistorico(o, el); };
    $('#addNota', el).addEventListener('click', add);
    $('#nota', el).addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
  }

  // -------------------------------------------------------------- importação
  function novaOS() {
    return migrar({ id: uid(), number: '', title: '', channels: [], stage: C.ETAPAS[0], created: '', events: [], updated: agora() });
  }
  async function importarPDF(file, alvoId) {
    if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) { toast('Escolha o PDF exportado do Hike.'); return; }
    importando = { msg: 'Preparando…', pct: null };
    render();
    const aviso = (m) => {
      importando.msg = m; const pm = m.match(/(\d+)%/); importando.pct = pm ? +pm[1] : null;
      const box = $('.importando'); if (box) { box.querySelector('.muted').textContent = m; const bar = box.querySelector('.barra'); bar.classList.toggle('det', importando.pct != null); bar.querySelector('i').style.width = importando.pct != null ? importando.pct + '%' : ''; }
    };
    try {
      if (!window.HikeExtrator) throw new Error('o leitor de PDF não carregou (hike-extrator.js)');
      const bruto = await HikeExtrator.extrair(file, aviso);
      const r = HikeExtrator.mapear(bruto);
      const v = Object.assign({}, r.values); const canais = v.channels || []; delete v.channels; delete v.channel; delete v.copy;
      let o = alvoId ? data.os.find(x => x.id === alvoId) : null;
      if (!o && v.number) {
        const existente = data.os.find(x => String(x.number) === String(v.number));
        if (existente && confirm('A OS ' + v.number + ' já está no app. Atualizar a existente com os dados deste PDF?\n\nCancelar cria uma OS separada.')) o = existente;
      }
      const nova = !o;
      if (nova) { o = novaOS(); data.os.push(o); }
      Object.assign(o, v);
      o.channels = C.CANAIS.filter(c => canais.includes(c) || (o.channels || []).includes(c));
      Object.entries(r.copies || {}).forEach(([c, t]) => { o.copies[c] = o.copies[c] || {}; if (!Object.values(o.copies[c]).some(tem)) o.copies[c].texto = t; });
      o.sources = r.sources; o.comments = r.comments; o.otherChannels = r.outrosCanais; o.extractionMode = r.modo;
      Object.entries(r.segment || {}).forEach(([k, val]) => { if (tem(val) && !tem(o.segment[k])) o.segment[k] = val; });
      if (!o.stage && v.stage) o.stage = v.stage;
      o.revisado = null;
      log(o, nova ? 'OS criada pelo PDF' : 'PDF reimportado', file.name + ' · ' + (r.modo === 'ocr' ? 'OCR por célula' : 'camada de texto') + ' · ' + Object.keys(r.values).length + ' campos');
      salvar();
      importando = null;
      toast('OS ' + (o.number || '') + ' lida' + (r.modo === 'ocr' ? ' por OCR: confira os campos.' : '.'));
      ir('#/os/' + encodeURIComponent(o.id) + '/briefing');
    } catch (err) {
      importando = null; render();
      toast('Não foi possível ler o PDF: ' + err.message + '. Crie a OS em branco e preencha à mão.');
    }
  }

  // ------------------------------------------------------------- ações gerais
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-acao]'); if (!b) return;
    const o = osAtual();
    switch (b.dataset.acao) {
      case 'importar': $('#pdfInput').dataset.alvo = ''; $('#pdfInput').click(); break;
      case 'reimportar': $('#pdfInput').dataset.alvo = o?.id || ''; $('#pdfInput').click(); break;
      case 'nova': criarEmBranco(); break;
      case 'excluir':
        if (o && confirm('Excluir a OS ' + (o.number || o.title || '') + ' deste navegador? Isso não pode ser desfeito (a não ser por um backup).')) {
          data.os = data.os.filter(x => x.id !== o.id); salvar(); toast('OS excluída.'); ir('#/');
        }
        break;
      case 'revisar': if (o) { o.revisado = agora(); log(o, 'Briefing revisado', ''); salvar(); $('#diag').innerHTML = htmlDiag(o); atualizarCabecalho(o); } break;
      case 'desrevisar': if (o) { o.revisado = null; log(o, 'Revisão desfeita', ''); salvar(); $('#diag').innerHTML = htmlDiag(o); atualizarCabecalho(o); } break;
    }
  });
  function criarEmBranco() { const o = novaOS(); log(o, 'OS criada em branco', ''); data.os.push(o); salvar(); ir('#/os/' + encodeURIComponent(o.id) + '/briefing'); }

  $('#btnImportar').addEventListener('click', () => { $('#pdfInput').dataset.alvo = ''; $('#pdfInput').click(); });
  $('#btnNova').addEventListener('click', criarEmBranco);
  $('#pdfInput').addEventListener('change', e => { const f = e.target.files[0]; const alvo = e.target.dataset.alvo || null; e.target.value = ''; if (f) importarPDF(f, alvo); });
  $('#busca').addEventListener('input', renderSidebar);
  $('#btnTema').addEventListener('click', () => {
    const d = document.documentElement; d.dataset.theme = d.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('akross_theme', d.dataset.theme); } catch (e) { /* sem armazenamento */ }
  });
  $('#btnBackup').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'jornadas-akross-backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click(); URL.revokeObjectURL(a.href);
    toast('Backup baixado.');
  });
  $('#btnRestaurar').addEventListener('click', () => $('#jsonInput').click());
  $('#jsonInput').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const j = JSON.parse(await f.text()); if (!Array.isArray(j.os)) throw new Error('formato inválido');
      if (confirm('Substituir as ' + data.os.length + ' OS deste navegador pelas ' + j.os.length + ' do backup?')) { j.os.forEach(migrar); data = j; salvar(); toast('Backup restaurado.'); ir('#/'); }
    } catch (err) { toast('Não foi possível restaurar: ' + err.message + '.'); }
  });
  // Soltar um PDF em qualquer lugar da janela também importa.
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => { e.preventDefault(); if (e.target.closest && e.target.closest('#drop')) return; const f = e.dataTransfer?.files?.[0]; if (f) importarPDF(f, null); });

  salvar();
  renderLinks(false);
  render();
})();
