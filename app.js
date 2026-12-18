/*
 * Akross Journey Kit — interface.
 * Depende de: JKConteudo (conteudo.js), JKGeradores (geradores.js), HikeExtrator (hike-extrator.js).
 * Dados: localStorage "akross_jornadas_v1" (mesmo formato das versões anteriores).
 * Rotas: #/ (todas as OS) · #/os/<id>/<passo>
 */
(function () {
  'use strict';

  const C = window.JKConteudo, G = window.JKGeradores, D = window.JKDados;
  const STORE = 'akross_jornadas_v1';
  const PASSOS = [
    ['briefing', 'Briefing'], ['nomes', 'Nomes'], ['queries', 'Segmento e queries'], ['jornada', 'Jornada'],
    ['copy', 'Canais'], ['checklist', 'Checklist'], ['ativacao', 'Ativação'], ['historico', 'Histórico'],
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
  // Estado de gravação entre abas: "base" é o updated de cada OS na última leitura/gravação desta aba.
  const sync = { base: {}, sujas: new Set(), excluidas: new Set(), forcar: new Set(), conflitos: [], externo: false, falhou: false };
  let data = carregar();
  let rota = lerRota();
  let importando = null; // { msg, pct }
  const canalCopyAtivo = {}; // por OS
  const notasAbertas = new Set(); // ids do checklist com a nota aberta (só na tela, não é gravado)

  function lerGravado() {
    try { const d = JSON.parse(localStorage.getItem(STORE)); return d && Array.isArray(d.os) ? d : null; } catch (e) { return null; }
  }
  function carregar() {
    const d = lerGravado() || { os: [] };
    // Remove a OS fictícia criada pelas primeiras versões, se nunca foi usada.
    d.os = d.os.filter(o => !(o.title === 'Jornada fictícia de retenção' && (o.events || []).length <= 1));
    d.os.forEach(o => { sync.base[o.id] = o.updated || ''; });
    d.os.forEach(migrar);
    return d;
  }
  function migrar(o) {
    D.migrarOS(o);
    corrigirSalva(o);
    return o;
  }
  function corrigirSalva(o) {
    const H = window.HikeExtrator;
    if (!H || !H.corrigirTaxonomias || !tem(o.taxonomy)) return;
    const ccs = C.CENTROS_CUSTO;
    const cost = o.cost ? H.aproximar(o.cost, ccs) : o.cost;
    const m = String(o.created || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
    const tx = H.corrigirTaxonomias(String(o.taxonomy).replace(/_(?=\d{8}_\d+_MTC_)/g, '\n').replace(/_/g, ' '),
      { data: m ? m[3] + m[2] + m[1] : '', numero: String(o.number || '').replace(/\D/g, ''), centroCusto: cost, centrosCusto: ccs });
    if (!tx) return;
    const nova = tx.base + (tx.sufixos.length === 1 ? '_' + tx.sufixos[0] : '');
    if (nova !== o.taxonomy || cost !== o.cost) {
      o.events = o.events || [];
      o.events.unshift({ type: 'Taxonomia corrigida', detail: o.taxonomy + ' → ' + nova + (cost !== o.cost ? ' · centro de custo ' + o.cost + ' → ' + cost : ''), at: new Date().toISOString() });
      o.taxonomy = nova; o.cost = cost;
      if (tx.linhas > 1) o.taxonomyCount = tx.linhas;
      const CANAL = window.JKCanais.CANAL_DO_SUFIXO;
      tx.sufixos.forEach(sf => { if (CANAL[sf] && !o.channels.includes(CANAL[sf])) o.channels.push(CANAL[sf]); });
    }
  }
  // salvar(): marca a OS aberta como editada e grava. Com { digitando: true } (eventos "input"),
  // espera ~400 ms sem novas teclas. salvarAgora() grava já e roda ao sair da página ou trocar de aba.
  let timerSalvar = null;
  function salvar(opcoes) {
    const o = osAtual();
    if (o) marcarEditada(o);
    clearTimeout(timerSalvar);
    if (opcoes && opcoes.digitando) timerSalvar = setTimeout(salvarAgora, 400);
    else salvarAgora();
  }
  function marcarEditada(o) { sync.sujas.add(o.id); o.updated = agora(); invalidar(o); }
  function salvarAgora() {
    clearTimeout(timerSalvar); timerSalvar = null;
    const gravado = lerGravado();
    const plano = D.planejarGravacao(data.os, gravado ? gravado.os : [], { sujas: [...sync.sujas], base: sync.base, excluidas: [...sync.excluidas], forcar: [...sync.forcar] });
    try {
      localStorage.setItem(STORE, JSON.stringify(D.paraPersistir({ os: plano.os })));
    } catch (e) {
      if (!sync.falhou) { sync.falhou = true; renderAvisos(); }
      return false;
    }
    plano.os.forEach(o => { sync.base[o.id] = o.updated || ''; });
    sync.sujas.forEach(id => { if (!plano.conflitos.includes(id)) sync.sujas.delete(id); });
    sync.forcar.clear();
    const mudouAviso = sync.falhou || String(sync.conflitos) !== String(plano.conflitos);
    sync.falhou = false; sync.conflitos = plano.conflitos;
    if (mudouAviso) renderAvisos();
    return true;
  }
  window.addEventListener('beforeunload', () => { if (timerSalvar) salvarAgora(); });
  window.addEventListener('pagehide', () => { if (timerSalvar) salvarAgora(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && timerSalvar) salvarAgora(); });
  // Outra aba gravou: avisa e oferece recarregar. As gravações desta aba passam a mesclar por OS.
  window.addEventListener('storage', e => { if (e.key === STORE && !sync.externo) { sync.externo = true; renderAvisos(); } });

  // Avisos persistentes no topo da área principal.
  function renderAvisos() {
    const box = $('#avisos'); if (!box) return;
    const itens = [];
    if (sync.falhou) itens.push('<div class="aviso erro" role="alert"><p><b>As últimas mudanças não foram gravadas.</b> O navegador recusou a gravação, provavelmente por falta de espaço. Baixe um backup agora e apague OS antigas.</p><button class="btn btn-primary btn-sm" data-acao="backup-agora">Baixar backup agora</button></div>');
    if (sync.conflitos.length) {
      const nomes = sync.conflitos.map(id => { const o = data.os.find(x => x.id === id); return o ? (o.number || o.title || 'sem número') : id; }).join(', ');
      itens.push('<div class="aviso erro" role="alert"><p><b>Conflito com outra aba.</b> A OS ' + esc(nomes) + ' foi alterada em outra aba depois que você começou a editar aqui. As suas mudanças nela ainda não foram gravadas.</p><button class="btn btn-quiet btn-sm" data-acao="recarregar">Recarregar e ficar com a versão da outra aba</button><button class="btn btn-primary btn-sm" data-acao="manter-minha">Gravar a minha versão</button></div>');
    } else if (sync.externo) itens.push('<div class="aviso" role="status"><p><b>Os dados foram alterados em outra aba.</b> Recarregue para ver a versão mais recente. Até lá, o que você gravar aqui é mesclado por OS, sem apagar o que a outra aba gravou.</p><button class="btn btn-primary btn-sm" data-acao="recarregar">Recarregar</button></div>');
    box.innerHTML = itens.join('');
    box.hidden = !itens.length;
  }

  function log(o, tipo, detalhe) { o.events.unshift({ type: tipo, detail: detalhe, at: agora() }); o.updated = agora(); }
  function osAtual() { return data.os.find(o => o.id === rota.id); }

  let toastTimer;
  // toast(msg) some em 2,6 s; com acao = { rotulo, fazer }, fica 8 s e mostra um botão (ex.: Desfazer).
  function toast(msg, acao) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.toggle('com-acao', !!acao);
    if (acao) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'toast-acao'; b.textContent = acao.rotulo;
      b.addEventListener('click', () => { clearTimeout(toastTimer); t.classList.remove('on', 'com-acao'); acao.fazer(); });
      t.appendChild(b);
    }
    t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on', 'com-acao'), acao ? 8000 : 2600);
  }
  async function copiarTexto(t) {
    try { await navigator.clipboard.writeText(t); }
    catch (e) {
      const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
  }

  // ------------------------------------------------------------------ foco e abas (WAI-ARIA)
  // Redesenhos trocam o HTML inteiro de um trecho: comFoco() devolve o foco ao elemento equivalente.
  const ATRIBUTOS_FOCO = ['id', 'data-copiar', 'data-alternar', 'data-campo', 'data-k', 'data-nota', 'data-n', 'data-ccanal', 'data-passo', 'data-c', 'data-f', 'data-usar', 'data-resp', 'data-ordem', 'data-canal'];
  function chaveFoco(el) {
    if (!el || el === document.body || !el.getAttribute) return null;
    for (const a of ATRIBUTOS_FOCO) { const v = el.getAttribute(a); if (v) return a === 'id' ? '#' + CSS.escape(v) : '[' + a + '="' + CSS.escape(v) + '"]'; }
    return null;
  }
  function comFoco(fn) {
    const k = chaveFoco(document.activeElement);
    fn();
    if (k && (!document.activeElement || document.activeElement === document.body)) { const el = document.querySelector(k); if (el) el.focus({ preventScroll: true }); }
  }
  // Abas: setas esquerda/direita, Home e End movem o foco e ativam a aba (ativação automática).
  function ligarAbas(lista, ativar) {
    lista.addEventListener('keydown', e => {
      const abas = $$('[role="tab"]', lista); const i = abas.indexOf(document.activeElement); if (i < 0) return;
      const alvo = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: abas.length - 1 }[e.key];
      if (alvo === undefined) return;
      e.preventDefault();
      const aba = abas[(alvo + abas.length) % abas.length];
      aba.focus(); ativar(aba, true);
    });
  }
  let focoNaAba = false; // a troca de passo veio do teclado na lista de abas: o foco fica na aba

  // ------------------------------------------------------------------ rotas
  function lerRota() {
    const m = location.hash.match(/^#\/os\/([^/]+)(?:\/(\w+))?/);
    if (m) return { view: 'os', id: decodeURIComponent(m[1]), passo: PASSOS.some(p => p[0] === m[2]) ? m[2] : 'briefing' };
    return { view: 'home' };
  }
  function ir(hash) { if (location.hash === hash) render(); else location.hash = hash; }
  window.addEventListener('hashchange', () => {
    const antes = rota;
    rota = lerRota(); render(); $('#main').scrollTo?.(0, 0); window.scrollTo(0, 0);
    // Entre passos da mesma OS, o foco vai para o título do passo (salvo quando veio das setas na lista de abas).
    if (rota.view === 'os' && antes.view === 'os' && antes.id === rota.id && antes.passo !== rota.passo && !focoNaAba) {
      const t = $('#osPage .passo-conteudo h2') || $('#osPage h2'); if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); }
    } else if (rota.view !== antes.view || rota.id !== antes.id) { const t = $('#main h1'); if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); } }
    focoNaAba = false;
  });

  // --------------------------------------------------------- cálculos da OS
  // Regras puras (testáveis no Node) ficam em regras.js.
  const R = window.JKRegras;
  const { verificarChecklist, situacaoItem, itemConcluido, CONDICIONAIS } = R;
  const { tipoDe, camposDaOS, itensChecklist, problemasCopy, copyVazia, nomesDaOS, topEfetivo, quarentenaEfetiva, queriesDaOS, camposInexistentes, itensQuery, marcado } = R;
  const guiaEtapa = (o) => C.GUIA_ETAPA[o.stage] || C.GUIA_ETAPA[C.ETAPAS[0]];

  // Cache por OS: a sidebar desenha o progresso de todas as OS a cada redesenho.
  // A OS editada é invalidada em marcarEditada(); as demais não mudam enquanto a pessoa digita.
  const cacheProgresso = new WeakMap();
  function invalidar(o) { cacheProgresso.delete(o); }
  function progresso(o) {
    let p = cacheProgresso.get(o);
    if (!p) { p = calcularProgresso(o); cacheProgresso.set(o, p); }
    return p;
  }
  function calcularProgresso(o) {
    const nomes = nomesDaOS(o).grupos.filter(g => !g.opcional).flatMap(g => g.itens);
    const qi = itensQuery(o, queriesDaOS(o));
    const chk = itensChecklist(o).flatMap(s => s.itens);
    const p = {
      nomes: { f: nomes.filter(i => marcado(o, i.id, i.valor)).length, t: nomes.length },
      queries: { f: qi.filter(i => marcado(o, i.id, i.valor)).length, t: qi.length || 2 },
      checklist: (() => { const ver = verificarChecklist(o); return { f: chk.filter(i => itemConcluido(o, i.id, ver)).length, t: chk.length }; })(),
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


  function diagnostico(o) {
    const bloq = [], aten = [], info = [];
    const cs = o.channels || [];
    const colunas = String(o.extraColumns || '') + ' ' + String(o.segment.columns || '');
    if (!tem(o.number)) bloq.push('Número do Hike não identificado.');
    if (!tem(o.title)) bloq.push('Título do caso de uso não informado.');
    if (!cs.length) bloq.push('Nenhum canal marcado para esta OS.');
    cs.filter(c => copyVazia(o, c)).forEach(c => bloq.push((o.copyCandidatas || []).length
      ? 'Copy de ' + c + ' não está no campo do canal, mas a descrição parece trazer o texto: escolha o trecho no passo Canais.'
      : 'Copy de ' + c + ' não encontrada no Hike. Peça o texto ao solicitante ou confirme onde ele está registrado.'));
    if (!tem(o.start)) bloq.push('Data de início da comunicação ausente.');
    if (!tem(o.taxonomy)) bloq.push('Taxonomia não informada: sem ela não há nomes para as peças.');

    if (!tem(o.end)) aten.push('Data de fim ausente: confirme a vigência (é o End Date da automação).');
    if (!tem(o.cost)) aten.push('Centro de custo não informado.');
    if (!tem(o.controlGroup)) aten.push('Grupo de controle universal não informado: toda jornada deve ter ganho mensurável.');
    if (!tem(o.measurement)) aten.push('Critérios de sucesso não informados.');
    if (!tem(o.communicationChoice)) aten.push('Tipo de comunicação com o cliente não informado.');
    if (o.architecture && !/salesforce|sfmc|smc/i.test(o.architecture)) aten.push('Arquitetura Martech não é SFMC: confirme a plataforma.');
    if (o.strategyEmail && !window.JKCanais.ehCorporativo(o.strategyEmail)) aten.push('E-mail da estratégia pode não ser corporativo.');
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
    const inexist = tem(o.segment.entry) ? camposInexistentes(o) : [];
    if (inexist.length) bloq.push('Campos marcados que não existem no segmento: ' + inexist.join(', ') + '. A query de disparo vai falhar.');
    if (cs.includes('RCS') && tem(o.segment.columns) && !/rcs/i.test(colunas)) aten.push('RCS: a flag de RCS habilitado não aparece nas colunas entregues.');
    if (cs.includes('Push') && tem(o.segment.columns) && !/opt.?in|mcm|mcr/i.test(colunas)) aten.push('Push: o opt-in do aplicativo não aparece nas colunas entregues.');
    if (cs.includes('E-mail') && tem(o.segment.columns) && !/e.?mail/i.test(colunas)) aten.push('E-mail: a coluna de e-mail não aparece nas colunas entregues.');
    const link = String(o.communicationLink || '');
    if (/^http:\/\//i.test(link)) aten.push('O link da comunicação usa http://: peça a versão https://.');
    cs.filter(c => !copyVazia(o, c) && problemasCopy(o, c).some(r => r[0] === 'erro')).forEach(c => aten.push('A copy de ' + c + ' fere as regras do canal (veja o passo Canais).'));
    if (o.dateTimezoneWarning) aten.push(o.dateTimezoneWarning);
    cs.filter(c => o.copyOrigem?.[c]?.fonte === 'descricao' && !copyVazia(o, c)).forEach(c => aten.push('Copy de ' + c + ' lida da descrição do caso de uso: confira se o texto está completo e no campo certo.'));
    const ROT = { description: 'Descrição do caso de uso' };
    const cortes = (o.cortados || []).map(k => ROT[k] || (k.startsWith('copy_') ? 'Copy de ' + k.slice(5) : (C.GRUPOS_BRIEFING.flatMap(g => g.campos).find(f => f[0] === k) || [k, k])[1]));
    if (cortes.length) aten.push('O PDF cortou o texto na borda da página em: ' + cortes.join(', ') + '. Confira o conteúdo completo no Hike ou exporte de novo pelo Chrome (Salvar como PDF).');
    if (tem(o.otherInstructions)) aten.push('Instrução em Comunicações – Outros: "' + o.otherInstructions + '". Trate no segmento ou na query.');

    if ((o.otherChannels || []).length) info.push('A OS também pede canais fora do Journey Builder: ' + o.otherChannels.join(', ') + '.');
    if (o.taxonomyCount > 1) info.push('A OS tem ' + o.taxonomyCount + ' taxonomias, uma por canal: os nomes usam a base comum.');
    if (o.extractionMode === 'ocr') info.push('Campos lidos por OCR: confira taxonomia, centro de custo, datas e e-mails com o PDF.');
    const duvidosos = Object.entries(o.sources || {}).filter(([k, f]) => f && f.conferir && !(o.editados || {})[k]).map(([k]) => (C.GRUPOS_BRIEFING.flatMap(g => g.campos).find(f => f[0] === k) || [k, k])[1]);
    if (duvidosos.length) aten.push('OCR com baixa confiança em: ' + duvidosos.join(', ') + '. Confira com o PDF (os campos estão marcados com "conferir").');
    if ((o.naoReconhecidos || []).length) info.push(o.naoReconhecidos.length + (o.naoReconhecidos.length > 1 ? ' campos do PDF não foram reconhecidos' : ' campo do PDF não foi reconhecido') + ': veja a lista no fim do briefing.');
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
  const filtros = { etapa: '', canal: '', andamento: false };
  // Ordenação da fila: coluna escolhida ou, sem escolha, início mais próximo.
  const ordem = { col: '', dir: 1 };
  const COLUNAS = [['num', 'Hike'], ['titulo', 'OS'], ['etapa', 'Etapa'], ['prox', 'Próximo passo'], ['inicio', 'Início'], ['pct', 'Progresso'], ['upd', 'Atualizada']];
  const CHAVE = {
    num: i => Number(i.o.number) || 0, titulo: i => String(i.o.title || '').toLowerCase(), etapa: i => C.ETAPAS.indexOf(i.o.stage),
    prox: i => i.n.texto, inicio: i => parseData(i.o.start) || 8.64e15, pct: i => i.pct, upd: i => String(i.o.updated || ''),
  };
  // Vigência: fim já passou ou acaba em até 7 dias (só para OS não encerradas).
  function vigencia(o) {
    const fim = parseData(o.end); if (!fim || C.ETAPAS_ENCERRADAS.includes(o.stage)) return null;
    const dias = Math.round((fim - new Date(new Date().toDateString())) / 864e5);
    if (dias < 0) return { cls: 'vencida', txt: 'Vigência encerrada em ' + fim.toLocaleDateString('pt-BR') };
    if (dias <= 7) return { cls: 'acabando', txt: dias === 0 ? 'Vigência termina hoje' : 'Vigência termina em ' + dias + (dias === 1 ? ' dia' : ' dias') };
    return null;
  }
  function blocoImportando() {
    if (!importando) return '';
    return '<div class="importando" role="status"><b>Lendo o PDF da OS</b><span class="muted">' + esc(importando.msg) + '</span>' +
      '<div class="barra' + (importando.pct != null ? ' det' : '') + '"><i' + (importando.pct != null ? ' style="width:' + importando.pct + '%"' : '') + '></i></div>' +
      '<span class="hint">O arquivo é lido neste navegador e não é enviado a nenhum serviço.</span></div>';
  }
  // Próximo passo concreto de uma OS e o grupo da fila: agir | aguardar | encerrada.
  function proximoPasso(o) {
    const g = guiaEtapa(o), p = progresso(o), d = diagnostico(o);
    const cs = o.channels || [];
    if (g.fase === 'encerrada') return { grupo: 'encerrada', texto: o.stage === 'Cancelada' ? 'Cancelada' : 'Em produção', passo: 'historico' };
    if (!o.revisado) return { grupo: 'agir', texto: 'Revisar o briefing' + (d.bloq.length ? ' (' + d.bloq.length + (d.bloq.length > 1 ? ' bloqueantes)' : ' bloqueante)') : ''), passo: 'briefing' };
    if (g.fase === 'revisar') return textoRetorno(o) && !marcado(o, 'retorno_solicitante', textoRetorno(o))
      ? { grupo: 'agir', texto: 'Mandar o retorno ao solicitante', passo: 'briefing' }
      : { grupo: 'aguardar', texto: 'Aguardar o solicitante enviar para aprovação', passo: 'briefing' };
    if (g.fase === 'aguardar') return { grupo: 'aguardar', texto: 'Aguardar: ' + o.stage, passo: 'briefing' };
    if (!g.espera.includes('nomes') && p.nomes.t && p.nomes.f < p.nomes.t) return { grupo: 'agir', texto: 'Criar as peças e copiar os nomes (' + p.nomes.f + '/' + p.nomes.t + ')', passo: 'nomes' };
    const erroCopy = cs.find(c => copyVazia(o, c) || problemasCopy(o, c).some(r => r[0] === 'erro'));
    if (!tem(o.segment.entry)) return erroCopy ? { grupo: 'agir', texto: 'Resolver a copy de ' + erroCopy, passo: 'copy' } : { grupo: 'aguardar', texto: 'Aguardar o segmento do DBM', passo: 'queries' };
    if (camposInexistentes(o).length) return { grupo: 'agir', texto: 'Corrigir campos que não existem no segmento', passo: 'queries' };
    if (p.queries.f < p.queries.t) return { grupo: 'agir', texto: 'Gerar e copiar as queries (' + p.queries.f + '/' + p.queries.t + ')', passo: 'queries' };
    if (erroCopy) return { grupo: 'agir', texto: 'Resolver a copy de ' + erroCopy, passo: 'copy' };
    if (p.checklist.f < p.checklist.t && g.fase !== 'ativar') return { grupo: 'agir', texto: 'Avançar o checklist (' + p.checklist.f + '/' + p.checklist.t + ')', passo: 'checklist' };
    if (o.stage === 'Produção') return { grupo: 'agir', texto: 'Agendar e ativar a automação', passo: 'ativacao' };
    return { grupo: 'agir', texto: 'Montar o pacote de ativação', passo: 'ativacao' };
  }
  function prazoInicio(o) {
    const d = parseData(o.start); if (!d) return { txt: '—', cls: '' };
    const dias = Math.round((d - new Date(new Date().toDateString())) / 864e5);
    const txt = d.toLocaleDateString('pt-BR') + ' · ' + (dias === 0 ? 'hoje' : dias > 0 ? 'em ' + dias + (dias > 1 ? ' dias' : ' dia') : 'há ' + (-dias) + (dias < -1 ? ' dias' : ' dia'));
    return { txt, cls: dias <= 3 && !['Produção', 'Ativação Nova Versão / Finalização', 'Cancelada'].includes(o.stage) ? 'urgente' : '' };
  }

  function renderHome() {
    document.title = 'Akross Journey Kit';
    const os = data.os;
    const abertas = os.filter(o => !C.ETAPAS_ENCERRADAS.includes(o.stage));
    const lista = os.filter(o => (!filtros.etapa || o.stage === filtros.etapa) && (!filtros.canal || (o.channels || []).includes(filtros.canal)) && (!filtros.andamento || !C.ETAPAS_ENCERRADAS.includes(o.stage)))
      .sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')));
    const drop = '<div class="dropzone' + (os.length ? ' compacta' : '') + '" id="drop">' +
      (os.length
        ? '<strong>Nova OS</strong><span class="muted">Arraste aqui o PDF exportado do Hike ou</span><button class="btn btn-primary btn-sm" data-acao="importar">Escolher PDF</button>'
        : '<h2>Comece pela OS do Hike</h2><p>Arraste o PDF exportado do Hike para cá. O app lê o briefing, aponta o que falta e monta as taxonomias e as queries.</p>' +
          '<div style="display:flex;gap:8px;margin-top:6px"><button class="btn btn-primary" data-acao="importar">Escolher PDF</button><button class="btn" data-acao="nova">Criar OS em branco</button></div>' +
          '<p class="hint" style="margin-top:8px">Dica: no Hike, use Imprimir › Salvar como PDF do Chrome. A leitura fica instantânea e sem OCR.</p>') + '</div>';
    let corpo = '';
    if (os.length) {
      const itens = lista.map(o => ({ o, n: proximoPasso(o), pz: prazoInicio(o), pct: progresso(o).pct }));
      const porPrazo = (a, b) => (parseData(a.o.start) || 8.64e15) - (parseData(b.o.start) || 8.64e15) || String(b.o.updated || '').localeCompare(String(a.o.updated || ''));
      const comparar = ordem.col ? (a, b) => { const x = CHAVE[ordem.col](a), y = CHAVE[ordem.col](b); return (x < y ? -1 : x > y ? 1 : 0) * ordem.dir || porPrazo(a, b); } : porPrazo;
      const linha = ({ o, n, pz, pct }) => {
        const vg = vigencia(o);
        const href = '#/os/' + encodeURIComponent(o.id) + '/' + (n.passo || 'briefing');
        return '<tr data-id="' + esc(o.id) + '" data-passo="' + n.passo + '"><td class="num"><a href="' + esc(href) + '" tabindex="-1">' + esc(o.number || '—') + '</a></td><td><div class="tit-os"><a href="' + esc(href) + '">' + esc(o.title || 'Sem título') + '</a></div><div class="hint">' + esc(o.stage || '—') + ' · ' + (o.channels || []).join(', ') + '</div>' +
          (vg ? '<div class="vig ' + vg.cls + '">' + esc(vg.txt) + '</div>' : '') + '</td>' +
          '<td class="prox">' + esc(n.texto) + '</td><td class="col-opc ' + pz.cls + '">' + esc(pz.txt) + '</td><td><span class="prog"><i><b style="width:' + pct + '%"></b></i>' + pct + '%</span></td><td class="col-opc quando">' + esc(o.updated ? dataHora(o.updated) : '—') + '</td></tr>';
      };
      const th = (col, rot, cls) => {
        const ativa = ordem.col === col;
        return '<th scope="col"' + (cls ? ' class="' + cls + '"' : '') + ' aria-sort="' + (ativa ? (ordem.dir > 0 ? 'ascending' : 'descending') : 'none') + '"><button type="button" class="ordena" data-ordem="' + col + '">' + rot + (ativa ? (ordem.dir > 0 ? ' ▲' : ' ▼') : '') + '</button></th>';
      };
      const cab = '<tr>' + th('num', 'Hike') + '<th scope="col"><button type="button" class="ordena" data-ordem="titulo">OS' + (ordem.col === 'titulo' ? (ordem.dir > 0 ? ' ▲' : ' ▼') : '') + '</button> <button type="button" class="ordena sub" data-ordem="etapa">etapa' + (ordem.col === 'etapa' ? (ordem.dir > 0 ? ' ▲' : ' ▼') : '') + '</button></th>' +
        th('prox', 'Próximo passo') + th('inicio', 'Início', 'col-opc') + th('pct', 'Progresso') + th('upd', 'Atualizada', 'col-opc') + '</tr>';
      const tabela = (titulo, desc, xs) => xs.length ? '<section class="fila">' + (titulo ? '<h2>' + titulo + ' <span class="pill">' + xs.length + '</span></h2><p class="hint">' + desc + '</p>' : '') +
        '<table class="lista"><thead>' + cab + '</thead><tbody>' + xs.sort(comparar).map(linha).join('') + '</tbody></table></section>' : '';
      const agir = itens.filter(i => i.n.grupo === 'agir'), aguardar = itens.filter(i => i.n.grupo === 'aguardar'), fim = itens.filter(i => i.n.grupo === 'encerrada');
      corpo = '<div class="filtros"><select id="fEtapa" aria-label="Filtrar por etapa"><option value="">Todas as etapas</option>' + C.ETAPAS.map(e => '<option' + (filtros.etapa === e ? ' selected' : '') + '>' + esc(e) + '</option>').join('') + '</select>' +
        '<select id="fCanal" aria-label="Filtrar por canal"><option value="">Todos os canais</option>' + C.CANAIS.map(c => '<option' + (filtros.canal === c ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select>' +
        '<label class="chk-inline"><input type="checkbox" id="fAndamento"' + (filtros.andamento ? ' checked' : '') + '> Só em andamento</label>' +
        (ordem.col ? '<button type="button" class="btn btn-quiet btn-sm" id="fOrdemPadrao">Ordenar por início</button>' : '') + '</div>' +
        (itens.length ? tabela('Agir agora', 'O próximo passo depende de você. Início mais próximo primeiro.', agir) +
          tabela('Aguardando outra área', 'Aprovação, segmento do DBM ou peças do negócio.', aguardar) +
          (fim.length && !filtros.andamento ? '<details class="fila-fim"><summary>Encerradas <span class="pill">' + fim.length + '</span></summary>' + tabela('', '', fim) + '</details>' : '')
          : '<p class="muted">Nenhuma OS com esses filtros.</p>');
    }
    const nAgir = os.filter(o => proximoPasso(o).grupo === 'agir').length;
    $('#main').innerHTML = '<div class="home"><h1>Sua fila</h1><p class="muted" style="margin:0 0 20px">' + (os.length ? nAgir + (nAgir === 1 ? ' OS pede' : ' OS pedem') + ' uma ação sua. Cada linha mostra o próximo passo; clique para ir direto a ele.' : 'Cada OS do Hike vira uma ficha de construção: briefing revisado, nomes copiados, queries prontas e checklist até a ativação.') + '</p>' +
      blocoImportando() + drop + corpo + '</div>';
    ligarDrop($('#drop'));
    $('#fEtapa')?.addEventListener('change', e => { filtros.etapa = e.target.value; renderHome(); });
    $('#fCanal')?.addEventListener('change', e => { filtros.canal = e.target.value; renderHome(); });
    $('#fAndamento')?.addEventListener('change', e => { filtros.andamento = e.target.checked; renderHome(); });
    $('#fOrdemPadrao')?.addEventListener('click', () => { ordem.col = ''; renderHome(); });
    $$('[data-ordem]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation();
      const col = b.dataset.ordem; ordem.dir = ordem.col === col ? -ordem.dir : (col === 'pct' || col === 'upd' ? -1 : 1); ordem.col = col;
      renderHome(); $('[data-ordem="' + col + '"]')?.focus();
    }));
    $$('.lista tbody tr').forEach(tr => {
      const abrir = () => ir('#/os/' + encodeURIComponent(tr.dataset.id) + '/' + (tr.dataset.passo || 'briefing'));
      // A linha inteira continua clicável; o teclado usa o link do título (um só ponto de foco por linha).
      tr.addEventListener('click', e => { if (!e.target.closest('a, button, input, select')) abrir(); });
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
    document.title = (o.number ? o.number + ' · ' : '') + 'Akross Journey Kit';
    if (!$('#osHead') || $('#osHead').dataset.os !== o.id) $('#main').innerHTML = '<header class="os-head" id="osHead"></header><div class="page" id="osPage" role="tabpanel"></div>';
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
      const rot9 = ['Data', 'Hike', 'Origem', 'Caso de uso', 'Objetivo', 'Obj. detalhado', 'Produto', 'Público'];
      const lbl = ultimo ? 'Centro de custo' : (p.length === 9 ? rot9[i] : (i < ROTULOS_REGUA.length && (p.length === 8 || i < 3) ? ROTULOS_REGUA[i] : 'Bloco ' + (i + 1)));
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
        '<div class="os-actions"><button class="btn btn-quiet btn-sm" data-acao="perguntar" title="Tirar dúvidas sobre esta OS com o Claude">Perguntar ao Claude</button><button class="btn btn-quiet btn-sm" data-acao="resumo" title="Resumo da OS para copiar (Markdown) ou imprimir em PDF">Exportar resumo</button><button class="btn btn-quiet btn-sm" data-acao="reimportar" title="Ler de novo o PDF da OS e escolher quais campos atualizar">Reimportar PDF</button><button class="btn btn-quiet btn-sm btn-danger" data-acao="excluir">Excluir</button></div></div>' +
        '<div id="hRegua"></div>' +
        '<div class="steps" role="tablist" aria-label="Passos da OS">' + PASSOS.map(([id, nome], i) =>
          '<button class="step" role="tab" id="aba_' + id + '" aria-controls="osPage" tabindex="-1" data-passo="' + id + '">' + (id === 'historico' ? '' : '<span class="n" data-num="' + (i + 1) + '"></span>') + '<span>' + nome + '</span><span class="cnt"></span></button>').join('') + '</div></div>';
      $('#hEtapa').addEventListener('change', e => { const x = osAtual(); if (!x) return; x.stage = e.target.value; log(x, 'Etapa', x.stage); salvar(); renderSidebar(); });
      $$('#osHead [data-passo]').forEach(b => b.addEventListener('click', () => ir('#/os/' + encodeURIComponent(head.dataset.os) + '/' + b.dataset.passo)));
      ligarAbas($('#osHead .steps'), (b) => { focoNaAba = true; ir('#/os/' + encodeURIComponent(head.dataset.os) + '/' + b.dataset.passo); });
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
      ativacao: (() => { const f = preChecagem(o).filter(x => x.estado === 'falta').length; return { ok: !f, cnt: f ? f + (f > 1 ? ' pendências' : ' pendência') : '' }; })(),
      jornada: { ok: !!(o.ia && o.ia.jornada), cnt: o.ia && o.ia.jornada ? 'Claude' : '' },
      historico: {},
    };
    $('#hTitulo').innerHTML = '<span class="num">' + esc(o.number || '—') + '</span>' + esc(o.title || 'OS sem título');
    $('#hEtapa').value = C.ETAPAS.includes(o.stage) ? o.stage : C.ETAPAS[0];
    $('#hCanais').innerHTML = cs.length ? cs.map(c => '<span class="chip">' + esc(c) + '</span>').join(' ') : '<span class="muted">sem canais</span>';
    $('#hPct').textContent = p.pct + '% concluído';
    $('#hRegua').innerHTML = regua(o);
    $$('#osHead [data-passo]').forEach(b => {
      const e = estado[b.dataset.passo] || {};
      const espera = !e.ok && guiaEtapa(o).espera.includes(b.dataset.passo);
      if (espera) e.cnt = 'aguarda etapa';
      b.classList.toggle('ok', !!e.ok); b.classList.toggle('alerta', !!e.alerta && !espera); b.classList.toggle('espera', espera);
      b.setAttribute('aria-selected', String(rota.passo === b.dataset.passo)); b.tabIndex = rota.passo === b.dataset.passo ? 0 : -1;
      const n = b.querySelector('.n'); if (n) n.textContent = e.ok ? '✓' : n.dataset.num;
      b.querySelector('.cnt').textContent = e.cnt || '';
    });
  }
  function atualizarCabecalho(o) { renderHead(o); renderSidebar(); }

  function renderPasso(o) {
    const fn = { briefing: pBriefing, nomes: pNomes, queries: pQueries, jornada: pJornada, copy: pCopy, checklist: pChecklist, ativacao: pAtivacao, historico: pHistorico }[rota.passo] || pBriefing;
    $('#osPage').innerHTML = (importando && rota.view === 'os' ? blocoImportando() : '') + htmlGuiaEtapa(o, rota.passo);
    $('#osPage').setAttribute('aria-labelledby', 'aba_' + rota.passo);
    const div = document.createElement('div'); div.className = 'passo-conteudo'; $('#osPage').appendChild(div); fn(o, div);
  }

  function htmlGuiaEtapa(o, passo) {
    const g = guiaEtapa(o);
    if (passo === 'historico') return '';
    const espera = g.espera.includes(passo)
      ? '<p class="guia-espera">Este passo depende de outra etapa. ' + esc(g.motivo) + ' Dá para adiantar, mas confira tudo de novo quando a OS avançar.</p>' : '';
    return '<div class="guia-etapa fase-' + g.fase + '" role="note"><div><span class="guia-rot">Etapa no Hike</span><b>' + esc(o.stage || C.ETAPAS[0]) + '</b></div><p>' + esc(g.agora) + '</p>' + espera + '</div>';
  }

  // Texto de retorno ao solicitante: só o que ele pode resolver no Hike.
  const INTERNO = /Comunicações – Outros|taxonomias, uma por canal|segmento ainda não entregue|DBM não listou|colunas entregues|Arquitetura Martech|OCR|fora do Journey Builder|não existem no segmento|na taxonomia \(|data da taxonomia|centro de custo da taxonomia/i;
  function textoRetorno(o) {
    const d = diagnostico(o);
    const bloq = d.bloq.filter(t => !INTERNO.test(t)), aten = d.aten.filter(t => !INTERNO.test(t));
    if (!bloq.length && !aten.length) return '';
    const nome = String(o.strategy || o.requester || '').trim().split(/\s+/)[0];
    const etapa = o.stage === 'Escrevendo Requisito Funcional' ? '\nComo a OS ainda está em Escrevendo Requisito Funcional, dá para ajustar direto no Hike antes de enviar para aprovação.\n' : '';
    return 'Olá' + (nome ? ', ' + nome : '') + '!\n\nRevisei a OS ' + (o.number || '') + (o.title ? ' (' + o.title + ')' : '') + ' e, para seguirmos sem retrabalho, preciso destes pontos:\n' +
      (bloq.length ? '\nImpedem o desenvolvimento:\n' + bloq.map(t => '- ' + t).join('\n') + '\n' : '') +
      (aten.length ? '\nPrecisam de confirmação:\n' + aten.map(t => '- ' + t).join('\n') + '\n' : '') + etapa + '\nObrigado!';
  }

  // ------------------------------------------------------- passo: briefing
  // Para onde cada pendência leva: um campo do briefing ou outro passo da OS.
  const ALVOS_DIAG = [
    [/^Número do Hike não/, 'number'], [/^Título do caso/, 'title'], [/^Nenhum canal marcado/, 'canais'],
    [/^Data de início/, 'start'], [/^Data de fim/, 'end'], [/^Taxonomia não informada|taxonomias, uma por canal|data da taxonomia|número do Hike na taxonomia/, 'taxonomy'],
    [/^Centro de custo não|centro de custo da taxonomia/, 'cost'], [/^Grupo de controle/, 'controlGroup'], [/^Critérios de sucesso/, 'measurement'],
    [/^Tipo de comunicação/, 'communicationChoice'], [/^Arquitetura Martech/, 'architecture'], [/^E-mail da estratégia/, 'strategyEmail'],
    [/^Colunas adicionais/, 'extraColumns'], [/^O link da comunicação/, 'communicationLink'], [/horário 21:00/, 'start'],
    [/^O PDF cortou/, 'description'], [/^Instrução em Comunicações/, 'passo:queries'],
    [/^Copy de |^A copy de /, 'passo:copy'],
    [/^Segmento ainda não|^O DBM não listou|^Campos marcados que não existem|^RCS: a flag|^Push: o opt-in|^E-mail: a coluna/, 'passo:queries'],
  ];
  const alvoDoDiagnostico = (t) => (ALVOS_DIAG.find(([re]) => re.test(t)) || [])[1] || '';
  const NOME_PASSO = Object.fromEntries(PASSOS);
  function irParaAlvo(o, alvo) {
    if (alvo.startsWith('passo:')) { ir('#/os/' + encodeURIComponent(o.id) + '/' + alvo.slice(6)); return; }
    const alvoEl = alvo === 'canais' ? $('.canal-tabs .canal-tab') : $('#f_' + alvo);
    if (!alvoEl) { toast('Campo não encontrado nesta tela.'); return; }
    const det = alvoEl.closest('details'); if (det) det.open = true;
    alvoEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
    alvoEl.focus({ preventScroll: true });
  }
  function htmlDiag(o) {
    const d = diagnostico(o);
    const linhas = [].concat(d.bloq.map(t => ['bloq', 'Bloqueante', t]), d.aten.map(t => ['aten', 'Atenção', t]), d.info.map(t => ['info', 'Info', t]));
    const botao = (t) => {
      const a = alvoDoDiagnostico(t); if (!a) return '';
      return '<button type="button" class="btn btn-quiet btn-sm diag-ir" data-ir="' + esc(a) + '">' + (a.startsWith('passo:') ? 'Abrir ' + esc(NOME_PASSO[a.slice(6)]) : 'Ir ao campo') + '</button>';
    };
    const lista = linhas.length ? '<div class="diag">' + linhas.map(([k, r, t]) => '<div class="diag-row"><span class="sev ' + k + '">' + r + '</span><span>' + esc(t) + '</span>' + botao(t) + '</div>').join('') + '</div>'
      : '<p class="diag-ok">' + ICONE_OK + ' Nenhuma pendência automática. Confira o PDF original antes de seguir.</p>';
    const rev = o.revisado
      ? '<div class="revisao ok"><span>Briefing revisado em ' + dataHora(o.revisado) + '.</span><button class="btn btn-sm btn-quiet" data-acao="desrevisar">Desfazer</button></div>'
      : '<div class="revisao"><span>Conferiu os campos com o PDF e tratou os bloqueantes?</span><button class="btn btn-sm btn-primary" data-acao="revisar">Marcar briefing como revisado</button></div>';
    return lista + rev;
  }
  // Pares rótulo | valor do PDF que nenhum campo do app usou: ficam visíveis para a pessoa conferir.
  function htmlNaoReconhecidos(o) {
    const xs = o.naoReconhecidos || [];
    if (!xs.length) return '';
    return '<details class="grupo"><summary>Campos do PDF não reconhecidos <span class="hint">' + xs.length + '</span></summary>' +
      '<p class="hint" style="margin:8px 0">O app não usa estes campos. Confira se algum traz informação da jornada (regra, filtro, copy) e copie para o campo certo.</p>' +
      '<div class="diff-tabela"><table><thead><tr><th scope="col">Rótulo no PDF</th><th scope="col">Valor</th><th scope="col">Página</th></tr></thead><tbody>' +
      xs.map(x => '<tr><th scope="row">' + esc(x.rotulo) + '</th><td>' + esc(x.valor) + (x.confianca != null && x.confianca < 70 ? ' <span class="tag tag-falta">OCR ' + esc(x.confianca) + '%</span>' : '') + '</td><td>' + esc(x.pagina) + '</td></tr>').join('') +
      '</tbody></table></div><button type="button" class="btn btn-quiet btn-sm" id="copiarNaoRec" style="margin-top:8px">Copiar lista</button></details>';
  }
  function pBriefing(o, el) {
    const campo = ([k, rot, op]) => {
      op = op || {};
      const v = o[k] ?? '';
      const fonte = o.sources?.[k] ? ' <span class="fonte" title="' + esc(o.sources[k].snippet || '') + '">p.' + esc(o.sources[k].page) + '</span>' +
        (o.sources[k].conferir && !o.editados?.[k] ? ' <span class="tag tag-falta" title="O OCR leu este campo com confiança ' + esc(o.sources[k].confianca) + '%. Confira com o PDF.">conferir · OCR ' + esc(o.sources[k].confianca) + '%</span>' : '') : '';
      const cls = (op.mono ? 'mono ' : '') + (tem(v) ? '' : 'vazio-campo');
      const input = op.texto ? '<textarea id="f_' + k + '" data-f="' + k + '" class="' + cls + '" rows="3">' + esc(v) + '</textarea>'
        : '<input id="f_' + k + '" data-f="' + k + '" class="' + cls + '" value="' + esc(v) + '"' + (op.mono ? ' spellcheck="false"' : '') + '>';
      return '<div class="f' + (op.largo ? ' largo' : '') + '"><label for="f_' + k + '">' + esc(rot) + fonte + '</label>' + input + '</div>';
    };
    const abertos = ['Identificação', 'Vigência', 'Comunicação e mensuração'];
    el.innerHTML =
      '<section class="sec"><div class="sec-head"><div><h2>Diagnóstico da OS</h2><p>O que falta ou diverge no briefing, por gravidade.</p></div></div><div id="diag">' + htmlDiag(o) + '</div><div id="retorno"></div></section>' +
      htmlLeitura(o) +
      '<section class="sec"><details class="modelo" id="modelo"><summary>Usar outra OS como modelo</summary><div id="modeloCorpo"></div></details></section>' +
      '<section class="sec"><div class="sec-head"><div><h2>Canais</h2><p>Definem as atividades, os campos da query e as regras de copy.</p></div></div>' +
      '<div class="canal-tabs" role="group" aria-label="Canais da OS">' + C.CANAIS.map(c => '<button class="canal-tab" aria-pressed="' + (o.channels || []).includes(c) + '" data-canal="' + c + '">' + esc(c) + '</button>').join('') + '</div></section>' +
      C.GRUPOS_BRIEFING.map(g => '<details class="grupo"' + (abertos.includes(g.titulo) ? ' open' : '') + '><summary>' + esc(g.titulo) +
        ' <span class="hint">' + g.campos.filter(([k]) => tem(o[k])).length + ' de ' + g.campos.length + ' preenchidos</span></summary><div class="grid">' + g.campos.map(campo).join('') + '</div></details>').join('') +
      htmlNaoReconhecidos(o) +
      ((o.comments || []).length ? '<details class="grupo" open><summary>Comentários do Hike <span class="hint">' + o.comments.length + '</span></summary><div style="margin-top:8px">' +
        o.comments.map(c => '<div class="coment"><header>' + esc(c.author) + ' · ' + esc(c.date) + '</header><p>' + esc(c.text) + '</p></div>').join('') + '</div></details>' : '');

    const itensRet = [];
    const boxRet = $('#retorno', el);
    const pintarRetorno = () => {
      const t = textoRetorno(o);
      itensRet.length = 0;
      if (!t) { boxRet.innerHTML = ''; return; }
      itensRet.push({ id: 'retorno_solicitante', nome: 'Retorno ao solicitante', valor: t, dica: 'Envie por e-mail ou como comentário no Hike. O texto acompanha o diagnóstico.' });
      boxRet.innerHTML = '<div class="copy-list" style="margin-top:14px">' + htmlItem(o, itensRet[0], '✉', true) + '</div>';
    };
    pintarRetorno();
    ligarItensDinamico(o, boxRet, () => itensRet, () => { pintarRetorno(); atualizarCabecalho(o); });
    pintarModelo(o, el);
    ligarLeitura(o, el, () => pBriefing(o, el));
    $('#copiarNaoRec', el)?.addEventListener('click', async () => { await copiarTexto(o.naoReconhecidos.map(x => x.rotulo + ': ' + x.valor + ' (p.' + x.pagina + ')').join('\n')); toast('Lista copiada.'); });
    const reDiag = () => { $('#diag').innerHTML = htmlDiag(o); pintarRetorno(); atualizarCabecalho(o); };
    $$('[data-f]', el).forEach(inp => {
      inp.addEventListener('input', () => { o[inp.dataset.f] = inp.value; (o.editados = o.editados || {})[inp.dataset.f] = true; inp.classList.toggle('vazio-campo', !tem(inp.value)); o.updated = agora(); salvar({ digitando: true }); });
      inp.addEventListener('change', () => { log(o, 'Campo editado', inp.dataset.f); salvar(); reDiag(); });
    });
    $$('[data-canal]', el).forEach(b => b.addEventListener('click', () => {
      const c = b.dataset.canal; const on = !(o.channels || []).includes(c);
      o.channels = on ? C.CANAIS.filter(x => x === c || o.channels.includes(x)) : o.channels.filter(x => x !== c);
      log(o, 'Canais', o.channels.join(', ') || 'nenhum'); salvar();
      b.setAttribute('aria-pressed', on);
      reDiag();
    }));
  }

  // Copia a configuração de construção de outra OS (canais, tipos, mensagens, campos da query e copy vazia).
  function pintarModelo(o, el) {
    const outras = data.os.filter(x => x.id !== o.id && ((x.channels || []).length || Object.keys(x.query?.campos || {}).length));
    const box = $('#modeloCorpo', el);
    if (!outras.length) { box.innerHTML = '<p class="hint" style="margin:10px 0 0">Ainda não há outra OS com canais configurados para usar como modelo.</p>'; return; }
    const mesmo = (x) => (x.cost && x.cost === o.cost ? 2 : 0) + (x.product && x.product === o.product ? 1 : 0);
    const ord = outras.slice().sort((a, b) => mesmo(b) - mesmo(a) || String(b.updated || '').localeCompare(String(a.updated || '')));
    box.innerHTML = '<p class="hint" style="margin:10px 0 8px">Traz canais, tipo de atividade, quantidade de mensagens, campos da query, quarentena e a copy dos canais que estiverem vazios. Não mexe no briefing nem no checklist.</p>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><select id="modeloSel" style="flex:1;min-width:260px;padding:7px 10px;border:1px solid var(--line);border-radius:6px;background:var(--surface)">' +
      ord.map(x => '<option value="' + esc(x.id) + '">' + esc((x.number || 's/ número') + ' · ' + (x.title || 'Sem título')) + (mesmo(x) >= 2 ? ' (mesmo centro de custo)' : '') + '</option>').join('') +
      '</select><button class="btn btn-sm" id="modeloAplicar">Aplicar modelo</button></div>';
    $('#modeloAplicar', el).addEventListener('click', () => {
      const m = data.os.find(x => x.id === $('#modeloSel', el).value); if (!m) return;
      o.channels = C.CANAIS.filter(c => (m.channels || []).includes(c) || (o.channels || []).includes(c));
      o.tipos = Object.assign({}, m.tipos || {}, o.tipos || {});
      o.messages = Object.assign({}, m.messages || {});
      o.query.campos = Object.assign({}, m.query?.campos || {});
      o.query.personalizados = [...(m.query?.personalizados || [])];
      if (m.query?.quarentena !== undefined) o.query.quarentena = m.query.quarentena;
      Object.entries(m.copies || {}).forEach(([c, v]) => { if (copyVazia(o, c)) o.copies[c] = Object.assign({}, v); });
      log(o, 'Modelo aplicado', 'OS ' + (m.number || m.title || m.id)); salvar();
      toast('Configuração da OS ' + (m.number || '') + ' aplicada.');
      renderOS(o);
    });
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
    $('#baseTax', el).addEventListener('input', e => { o.taxonomy = e.target.value.trim(); o.updated = agora(); salvar({ digitando: true }); desenhar(); renderHead(o); });
    $('#baseTax', el).addEventListener('change', () => { log(o, 'Taxonomia', o.taxonomy); salvar(); renderSidebar(); });
  }

  // Versão do ligarItens que consulta a lista atual a cada evento (a lista muda quando a taxonomia muda).
  function ligarItensDinamico(o, raiz, obterItens, aoMudar) {
    const achar = (id) => obterItens().find(i => i.id === id);
    const aoMudarOriginal = aoMudar;
    aoMudar = () => comFoco(aoMudarOriginal);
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
      '<div id="segFonte"></div><div id="segEntrega"></div>' +
      '<details class="conferir"' + ((seg.camposReais || []).length ? '' : ' open') + '><summary>Conferir com os campos reais do segmento <span class="hint" id="confResumo"></span></summary>' +
      '<p class="hint">No Marketing Cloud, abra a DE do segmento na aba Fields, selecione a tabela de campos e cole aqui. Também vale uma lista separada por vírgula.</p>' +
      '<textarea id="segCampos" rows="4" spellcheck="false" placeholder="SubscriberKey&#9;Text&#9;254&#10;FormattedE164PhoneNumber&#9;Phone&#10;…">' + esc(seg.camposColados || '') + '</textarea><div id="confExtras"></div></details>' +
      '</section><div id="qDep"></div>';

    const fonte = () => {
      $('#segFonte', el).innerHTML = seg.entry && seg.sourceComment ? '<p class="hint" style="margin:6px 0 0">Preenchido a partir do comentário de ' + esc(seg.sourceComment) + '.</p>' : '';
      const itens = [['Registros', seg.total], ['Pasta', seg.folder], ['Atualização', seg.updateRule], ['Data limite', seg.deadline], ['Publicação', seg.publishTime]].filter(x => tem(x[1]));
      $('#segEntrega', el).innerHTML = (itens.length || tem(seg.columns)) ? '<div class="entrega">' + itens.map(([k, v]) => '<div><span>' + k + '</span><b>' + esc(v) + '</b></div>').join('') +
        (tem(seg.columns) ? '<div style="grid-column:1/-1"><span>Colunas entregues pelo DBM</span><b style="font-weight:400">' + esc(seg.columns) + '</b></div>' : '') + '</div>' : '';
    };
    fonte();
    const conferencia = () => {
      const reais = seg.camposReais || [];
      $('#confResumo', el).textContent = reais.length ? reais.length + ' campos lidos' : 'ainda não conferido';
      const noCatalogo = new Set(camposDaOS(o).map(c => G.colunaOrigem(c.expr).toLowerCase()));
      const extras = reais.filter(c => !noCatalogo.has(c.toLowerCase()) && !/^(NBP_ADS_FLAG)$/i.test(c));
      $('#confExtras', el).innerHTML = extras.length ? '<div class="extras"><span class="hint">Campos do segmento fora da lista. Clique para incluir na query:</span>' + extras.map(c => '<button class="chip chip-add" data-addcol="' + esc(c) + '">+ ' + esc(c) + '</button>').join('') + '</div>' : '';
      $$('[data-addcol]', el).forEach(b => b.addEventListener('click', () => {
        o.query.personalizados = [...new Set([...(o.query.personalizados || []), b.dataset.addcol])]; log(o, 'Campo adicionado', b.dataset.addcol); salvar(); conferencia(); desenhar(); atualizarCabecalho(o);
      }));
    };
    let tc;
    $('#segCampos', el).addEventListener('input', e => {
      seg.camposColados = e.target.value; seg.camposReais = G.lerCamposColados(e.target.value); salvar({ digitando: true });
      clearTimeout(tc); tc = setTimeout(() => { conferencia(); desenhar(); atualizarCabecalho(o); }, 250);
    });
    $('#segCampos', el).addEventListener('change', () => { log(o, 'Campos do segmento conferidos', (seg.camposReais || []).length + ' campos'); salvar(); });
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
        '<div class="f"><label for="qTop">Limite TOP por execução</label><input id="qTop" inputmode="numeric" value="' + esc(topEfetivo(o)) + '" placeholder="vazio = base inteira"><span class="hint">' + esc(sug.motivo) + '</span></div>' +
        '<div class="f"><label class="chk-inline"><input type="checkbox" id="qAleatorio"' + (o.query.aleatorio ? ' checked' : '') + (tem(topEfetivo(o)) ? '' : ' disabled') + '> Amostra aleatória (ORDER BY NEWID())</label><span class="hint">Desligada por padrão. Sem ela, o TOP pega as primeiras linhas que o SQL devolver, sem ordem garantida. Só vale com TOP.</span></div>' +
        '<div class="f"><label for="qQuar">Quarentena em dias</label><input id="qQuar" type="number" min="0" max="90" value="' + esc(quarentenaEfetiva(o)) + '"><span class="hint">Padrão do processo: 7 dias sem reimpacto.</span></div></div></section>' +
        '<section class="sec"><div class="sec-head"><div><h2>Campos da DE de disparo</h2><p>Os padrões do manual para os canais desta OS já vêm marcados. O que estiver marcado entra na query.</p></div><span class="pill">' + nMarc + ' campos</span></div>' +
        '<div class="campos">' + secoes.map(s => '<div class="campos-sec"><h4>' + esc(s) + '</h4><div class="campo-opts">' + campos.filter(c => c.secao === s).map(c => {
          const trav = c.grupo === 'obrigatorio';
          const tags = (c.canais ? c.canais.filter(x => (o.channels || []).includes(x)).map(x => '<span class="tag canal">' + esc(x) + '</span>').join('') : '') +
            (c.noSegmento === true ? '<span class="tag tag-ok" title="Existe na DE do segmento">no segmento</span>' : '') +
            (c.noSegmento === false && c.marcado ? '<span class="tag tag-erro" title="Não existe na DE do segmento: a query vai falhar">não existe no segmento</span>' : '') +
            (c.noSegmento == null && c.naEntrega === true && !trav ? '<span class="tag tag-ok" title="Citado nas colunas entregues pelo DBM">entregue</span>' : '') +
            (c.noSegmento == null && c.naEntrega === false && c.marcado && !trav ? '<span class="tag tag-falta" title="Não aparece nas colunas listadas pelo DBM: confira no segmento">não listado</span>' : '') +
            (c.grupo === 'padrao' && c.padrao && !c.marcado ? '<span class="tag">padrão</span>' : '');
          return '<label class="campo' + (trav ? ' trav' : '') + '"><input type="checkbox" data-campo-q="' + esc(c.id) + '"' + (c.marcado ? ' checked' : '') + (trav ? ' disabled' : '') + '>' +
            '<span class="cn">' + esc(c.expr.replace(/\s+AS\s+/i, ' → ')) + tags + '</span><span class="cd">' + esc(c.desc) + '</span></label>';
        }).join('') + '</div></div>').join('') +
        '<div class="add-col"><input id="novaCol" placeholder="Outra coluna do segmento (ex.: Valor_Fatura ou Coluna AS Apelido)" spellcheck="false"><button class="btn btn-sm" id="addCol">Adicionar</button></div></div></section>' +
        '<section class="sec"><div class="sec-head"><div><h2>Queries</h2><p>Copie para o Query Studio. Mudar campos, TOP ou quarentena tira o check da query afetada.</p></div><span id="qProg"></span></div>' +
        '<div class="notes">' + q.avisos.map(a => /^ERRO: /.test(a) ? '<div class="note erro">' + esc(a.slice(6)) + '</div>' : '<div class="note">' + esc(a) + '</div>').join('') + '</div><div class="copy-list" id="qLista"></div></section>';
      itensQ.length = 0; itensQuery(o, q).forEach(i => itensQ.push(i));
      const lst = $('#qLista', dep);
      lst.innerHTML = itensQ.map((it, i) => htmlItem(o, it, i + 1, true)).join('');
      const p = progresso(o).queries;
      $('#qProg', dep).innerHTML = '<span class="pill' + (p.f === p.t ? ' ok' : '') + '">' + p.f + ' de ' + p.t + ' copiadas</span>';
      ligarItensDinamico(o, lst, () => itensQ, () => { desenhar(); atualizarCabecalho(o); });

      $('#qTop', dep).addEventListener('change', e => { o.query.top = e.target.value.replace(/\D/g, ''); o.query.topManual = true; salvar(); desenhar(); atualizarCabecalho(o); });
      $('#qAleatorio', dep)?.addEventListener('change', e => { o.query.aleatorio = e.target.checked; log(o, 'Amostra aleatória', e.target.checked ? 'ligada' : 'desligada'); salvar(); desenhar(); atualizarCabecalho(o); });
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
    conferencia();
    let t;
    $('#segEntry', el).addEventListener('input', e => {
      seg.entry = G.limparEntrada(e.target.value) ? e.target.value.trim() : '';
      delete seg.sourceComment; salvar({ digitando: true }); fonte();
      clearTimeout(t); t = setTimeout(() => { desenhar(); atualizarCabecalho(o); }, 250);
    });
    $('#segEntry', el).addEventListener('change', () => { log(o, 'Segmentação de origem', seg.entry || 'removida'); salvar(); });
    // Query com o Claude, para segmentos fora do padrão.
    const iaBox = document.createElement('div'); el.appendChild(iaBox);
    const pintarIA = () => comFoco(() => { iaBox.innerHTML = htmlQueryIA(o); ligarQueryIA(o, iaBox, pintarIA); });
    pintarIA();
  }

  // ---------------------------------------------------------- passo: canais
  function pCopy(o, el) {
    const cs = C.CANAIS.filter(c => (o.channels || []).includes(c));
    if (!cs.length) { el.innerHTML = '<section class="sec"><p class="muted">Marque os canais da OS no passo Briefing.</p></section>'; return; }
    let canal = canalCopyAtivo[o.id] && cs.includes(canalCopyAtivo[o.id]) ? canalCopyAtivo[o.id] : cs[0];
    const estadoCanal = (c) => copyVazia(o, c) ? 'vazio' : (problemasCopy(o, c).some(r => r[0] === 'erro') ? 'erro' : '');
    const TEXTO_ESTADO = { vazio: 'sem texto: ', erro: 'com erro: ', '': 'ok: ' };
    const desenhar = () => {
      const regra = C.COPY[canal]; const v = o.copies[canal] = o.copies[canal] || {};
      const tipo = tipoDe(o, canal), opcoes = C.TIPOS_CANAL[canal] || [];
      const chave = canal + '/' + tipo;
      const guia = C.GUIA[chave] || [];
      const trechos = C.TRECHOS[chave] || [];
      const sintaxe = canal === 'WibPush' ? 'O WibPush não aceita variáveis.' : (tipo === 'custom' ? 'Variáveis: <<Campo>> com o nome exato da coluna (diferencia maiúsculas).' : 'Variáveis: %%Campo%% com o nome exato da coluna.');
      el.innerHTML = '<section class="sec"><div class="canal-tabs" role="tablist" aria-label="Canais">' + cs.map(c => '<button class="canal-tab" role="tab" id="abaCanal_' + esc(c) + '" aria-controls="painelCanal" aria-selected="' + (c === canal) + '" tabindex="' + (c === canal ? 0 : -1) + '" data-ccanal="' + c + '"><span class="dot ' + estadoCanal(c) + '" aria-hidden="true"></span><span class="sr-only dot-txt">' + TEXTO_ESTADO[estadoCanal(c)] + '</span>' + esc(c) + ' <span class="hint" style="color:inherit;opacity:.75">' + (tipoDe(o, c) === 'custom' ? 'custom' : 'nativo') + '</span></button>').join('') + '</div>' +
        (opcoes.length > 1 ? '<div class="tipo-sel" role="radiogroup" aria-label="Tipo de atividade">' + opcoes.map(t => '<label><input type="radio" name="tipo" value="' + t + '"' + (t === tipo ? ' checked' : '') + '> ' + (t === 'custom' ? 'Custom Activity' : 'Atividade nativa') + '</label>').join('') + '</div>' : '') +
        '</section>' +
        '<section class="sec" id="painelCanal" role="tabpanel" aria-labelledby="abaCanal_' + esc(canal) + '"><div class="sec-head"><div><h2>Copy de ' + esc(canal) + '</h2><p>' + esc(sintaxe) + '</p></div></div>' +
        '<div class="copy-layout"><div class="grid" style="grid-template-columns:1fr">' + regra.partes.map(([k, rot, op]) =>
          '<div class="f"><div class="lab"><label for="c_' + k + '">' + esc(rot) + '</label><span class="contador" id="cnt_' + k + '"></span></div>' +
          ((op.linhas || 1) > 1 ? '<textarea id="c_' + k + '" data-c="' + k + '" rows="' + op.linhas + '"' + (op.mono ? ' class="mono"' : '') + '>' + esc(v[k] || '') + '</textarea>' : '<input id="c_' + k + '" data-c="' + k + '" value="' + esc(v[k] || '') + '"' + (op.mono ? ' class="mono"' : '') + '>') + '</div>').join('') +
        '</div><aside class="regras">' + htmlOrigemCopy(o, canal) + '<h3>Regras de ' + esc(canal) + '</h3><p>' + esc(regra.dica) + '</p>' +
        (canal === 'SMS' ? '<div class="note aviso">' + esc(C.AVISO_SHORTCODE) + '</div><div class="f f-mini"><label for="cTamVar">Tamanho estimado por variável</label><input id="cTamVar" type="number" min="0" max="200" value="' + esc(R.tamanhoVariavel(o)) + '"><span class="hint">Usado para estimar o tamanho real e o número de mensagens (padrão ' + C.SMS_TAMANHO_VARIAVEL + ').</span></div>' : '') +
        '<div class="notes" id="cRes"></div></aside></div></section>' +
        (guia.length ? '<section class="sec"><div class="sec-head"><div><h2>Como configurar ' + (tipo === 'custom' ? 'a Custom de ' : 'o ') + esc(canal) + (tipo === 'custom' ? '' : ' nativo') + '</h2><p>Da Colinha MKT Cloud, do manual e dos vídeos de treinamento.</p></div></div><ol class="guia">' + guia.map(g => '<li>' + esc(g) + '</li>').join('') + '</ol></section>' : '') +
        (trechos.length ? '<section class="sec"><div class="sec-head"><div><h2>Trechos para colar no HTML</h2><p>Copie e cole no código do e-mail: a etapa fica marcada.</p></div></div><div class="copy-list" id="trechos"></div></section>' : '') +
        (chave === 'E-mail/nativo' ? '<section class="sec"><div class="sec-head"><div><h2>Einstein</h2></div></div><dl class="einstein">' + C.EINSTEIN.map(([t, d]) => '<dt>' + esc(t) + '</dt><dd>' + esc(d) + '</dd>').join('') + '</dl></section>' : '');
      const atualizar = () => {
        regra.partes.forEach(([k, , op]) => {
          const n = (v[k] || '').length, c = $('#cnt_' + k, el);
          const w = op.palavras ? ((v[k] || '').trim() ? v[k].trim().split(/\s+/).length : 0) : null;
          let extra = '';
          if (canal === 'SMS' && k === 'texto' && n) {
            const sm = R.smsSegmentos(v[k], R.tamanhoVariavel(o));
            extra = (sm.variaveis ? ' · com variáveis (estimado): ' + sm.estimado : '') + ' · ' + sm.codificacao + ' · ' + sm.mensagens + (sm.mensagens === 1 ? ' mensagem' : ' mensagens');
          }
          c.textContent = n + (op.max ? ' / ' + op.max : '') + ' caracteres' + (w != null ? ' · ' + w + ' palavras' : '') + extra;
          c.className = 'contador' + (op.max && n > op.max ? ' erro' : (op.alerta && n > op.alerta ? ' alerta' : ''));
        });
        const r = problemasCopy(o, canal);
        $('#cRes', el).innerHTML = copyVazia(o, canal) ? '<div class="note">Sem texto ainda.</div>' : (r.length ? r.map(([t, m]) => '<div class="note ' + t + '">' + esc(m) + '</div>').join('') : '<div class="note" style="border-left-color:var(--done)">Dentro das regras do canal.</div>');
        $$('[data-ccanal]', el).forEach(b => { const e = estadoCanal(b.dataset.ccanal); b.querySelector('.dot').className = 'dot ' + e; b.querySelector('.dot-txt').textContent = TEXTO_ESTADO[e]; });
      };
      atualizar();
      if (trechos.length) {
        const box = $('#trechos', el);
        const pintar = () => { box.innerHTML = trechos.map((t, i) => htmlItem(o, t, i + 1, t.valor.includes('\n'))).join(''); };
        pintar();
        ligarItensDinamico(o, box, () => trechos, pintar);
      }
      $$('[data-c]', el).forEach(i => {
        i.addEventListener('input', () => { v[i.dataset.c] = i.value; o.updated = agora(); salvar({ digitando: true }); atualizar(); });
        i.addEventListener('change', () => { log(o, 'Copy editada', canal); salvar(); renderHead(o); });
      });
      $$('[data-usar]', el).forEach(bt => bt.addEventListener('click', () => {
        const parte = regra.partes.find(([k]) => k === 'texto') ? 'texto' : regra.partes[0][0];
        v[parte] = (o.copyCandidatas || [])[Number(bt.dataset.usar)] || '';
        o.copyOrigem = o.copyOrigem || {}; o.copyOrigem[canal] = { fonte: 'descricao', escolhida: true, cortado: (o.cortados || []).includes('description') };
        log(o, 'Copy escolhida da descrição', canal); salvar(); desenhar(); renderHead(o);
      }));
      $('#cTamVar', el)?.addEventListener('input', e => { o.tamVariavel = e.target.value === '' ? '' : Math.max(0, Number(e.target.value) || 0); salvar({ digitando: true }); atualizar(); });
      $$('input[name="tipo"]', el).forEach(r => r.addEventListener('change', () => { o.tipos[canal] = r.value; log(o, 'Tipo de atividade', canal + ': ' + r.value); salvar(); desenhar(); renderHead(o); }));
      const trocar = (b) => { canal = canalCopyAtivo[o.id] = b.dataset.ccanal; desenhar(); $('[data-ccanal="' + CSS.escape(canal) + '"]', el)?.focus(); };
      $$('[data-ccanal]', el).forEach(b => b.addEventListener('click', () => trocar(b)));
      ligarAbas($('.canal-tabs[role="tablist"]', el), trocar);
    };
    desenhar();
  }

  function htmlOrigemCopy(o, canal) {
    const og = o.copyOrigem?.[canal];
    let h = '';
    if (og && !copyVazia(o, canal)) {
      if (og.fonte === 'descricao') h += '<div class="note aviso">Texto ' + (og.escolhida ? 'escolhido' : 'lido') + ' da descrição do caso de uso. Confira se está completo.</div>';
      if (og.cortado) h += '<div class="note erro">O PDF cortou este texto na borda da página. Confira o conteúdo completo no Hike.</div>';
    }
    const cand = o.copyCandidatas || [];
    if (copyVazia(o, canal) && cand.length) {
      h += '<div class="candidatas"><h3>A descrição parece trazer a copy</h3>' + cand.map((t, i) => '<blockquote>' + esc(t) + '</blockquote><button class="btn btn-sm" data-usar="' + i + '">Usar como texto de ' + esc(canal) + '</button>').join('') + '</div>';
    }
    return h ? '<div class="origem">' + h + '</div>' : '';
  }

  // ------------------------------------------------------ passo: checklist
  // Checklist por exceção: o sistema verifica o que os dados da OS permitem (com evidência e opção de
  // contestar); a pessoa vê primeiro as divergências e o que só ela pode fazer.
  const ROTULO_SIT = { sistema: 'Verificado pelo sistema', divergente: 'Divergência', pendente: 'Ainda não dá para verificar', feito: 'Feito', na: 'Não se aplica', aberto: '' };
  const ORDEM_SIT = { divergente: 0, pendente: 1, aberto: 2, feito: 3, na: 4, sistema: 5 };
  function pChecklist(o, el) {
    const desenhar = () => comFoco(desenharSemFoco);
    const desenharSemFoco = () => {
      const ver = verificarChecklist(o, { prints: Object.values(printsMem[o.id] || {}).reduce((a, l) => a + l.length, 0) });
      const secs = itensChecklist(o);
      const todos = secs.flatMap(sc => sc.itens);
      const sit = Object.fromEntries(todos.map(i => [i.id, situacaoItem(o, i.id, ver)]));
      const n = (k) => todos.filter(i => sit[i.id] === k).length;
      const comVoce = todos.filter(i => ['aberto', 'pendente', 'divergente'].includes(sit[i.id])).length;
      const evid = (i) => { const a = ver[i.id]; if (!a) return ''; return '<ul class="evid">' + a.evidencia.map(e => '<li>' + esc(e) + '</li>').join('') + '</ul>' + (a.alvo && sit[i.id] !== 'sistema' ? '<button type="button" class="btn btn-quiet btn-sm" data-ir="' + esc(a.alvo) + '">' + (a.alvo.startsWith('passo:') ? 'Abrir ' + esc(NOME_PASSO[a.alvo.slice(6)]) : 'Ir ao campo') + '</button>' : ''); };
      const linha = (i) => {
        const v = o.checks[i.id] || {}, st = sit[i.id], a = ver[i.id];
        const marcavel = !(st === 'sistema');
        const quem = st === 'sistema' ? '' : (v.done && v.at ? '<span class="quando">feito em ' + dataHora(v.at) + (v.por === 'pessoa' || !v.por ? '' : '') + '</span>' : v.na && v.at ? '<span class="quando">não se aplica · ' + dataHora(v.at) + '</span>' : '');
        return '<div class="chk-item sit-' + st + (v.done || st === 'sistema' || st === 'na' ? ' feito' : '') + '">' +
          (marcavel ? '<input type="checkbox" id="k_' + i.id + '" data-k="' + i.id + '"' + (v.done ? ' checked' : '') + (v.na ? ' disabled' : '') + '>' : '<span class="auto-ok" aria-hidden="true">✓</span>') +
          '<div class="chk-corpo"><label' + (marcavel ? ' for="k_' + i.id + '"' : '') + '><span class="txt">' + (i.canal ? '<span class="canal-pre">' + esc(i.canal) + ':</span> ' : '') + esc(i.texto) + '</span></label>' +
          (ROTULO_SIT[st] ? ' <span class="sit sit-' + st + '">' + ROTULO_SIT[st] + (a && a.tipo === 'auto' && v.contestado ? '' : '') + '</span>' : '') +
          (a && a.tipo === 'apoio' ? ' <span class="sit sit-apoio">o app já sabe</span>' : '') + (v.contestado ? ' <span class="sit sit-contestado">contestado por você</span>' : '') +
          (quem ? '<br>' + quem : '') + evid(i) +
          (v.note || notasAbertas.has(i.id) ? '<textarea data-n="' + i.id + '" placeholder="Observação, link de evidência, quem aprovou…">' + esc(v.note || '') + '</textarea>' : '') + '</div>' +
          '<div class="chk-acoes">' +
          (a && a.tipo === 'auto' && st === 'sistema' ? '<button type="button" class="btn btn-quiet btn-sm" data-contestar="' + i.id + '" title="Discorda do sistema? O item volta para você marcar.">Contestar</button>' : '') +
          (a && a.tipo === 'auto' && v.contestado ? '<button type="button" class="btn btn-quiet btn-sm" data-aceitar="' + i.id + '">Voltar ao sistema</button>' : '') +
          (CONDICIONAIS.has(i.id) && !v.done ? '<button type="button" class="btn btn-quiet btn-sm" data-na="' + i.id + '">' + (v.na ? 'Se aplica' : 'Não se aplica') + '</button>' : '') +
          '<button class="btn btn-quiet btn-sm nota-btn" data-nota="' + i.id + '">' + (v.note ? 'Nota' : 'Anotar') + '</button></div></div>';
      };
      el.innerHTML = '<section class="sec"><div class="sec-head"><div><h2>Checklist de construção e ativação</h2><p>O sistema confere o que os dados da OS permitem e mostra a evidência. Você resolve as divergências e o que acontece fora do app.</p></div></div>' +
        '<div class="chk-resumo" role="status"><span><b>' + n('sistema') + '</b> verificados pelo sistema</span><span class="' + (n('divergente') ? 'tem' : '') + '"><b>' + n('divergente') + '</b> divergências</span><span><b>' + comVoce + '</b> com você</span><span><b>' + (n('feito') + n('na')) + '</b> feitos por você</span></div>' +
        secs.map(sc => {
          const f = sc.itens.filter(i => ['feito', 'sistema', 'na'].includes(sit[i.id])).length;
          const abertos = sc.itens.filter(i => sit[i.id] !== 'sistema').sort((x, y) => ORDEM_SIT[sit[x.id]] - ORDEM_SIT[sit[y.id]]);
          const doSistema = sc.itens.filter(i => sit[i.id] === 'sistema');
          return '<div class="chk-sec"><h3>' + esc(sc.titulo) + '<span class="pill' + (f === sc.itens.length ? ' ok' : '') + '">' + f + '/' + sc.itens.length + '</span></h3><div class="chk-list">' +
            abertos.map(linha).join('') +
            (doSistema.length ? '<details class="chk-sistema"><summary>' + doSistema.length + (doSistema.length > 1 ? ' itens verificados' : ' item verificado') + ' pelo sistema</summary>' + doSistema.map(linha).join('') + '</details>' : '') +
            '</div></div>';
        }).join('') + '</section>';
      const registrar = (id, campos, texto) => { o.checks[id] = Object.assign(o.checks[id] || {}, campos); log(o, 'Checklist', texto + ': ' + todos.find(i => i.id === id).texto.slice(0, 80)); salvar(); desenhar(); atualizarCabecalho(o); };
      $$('[data-k]', el).forEach(cb => cb.addEventListener('change', () => registrar(cb.dataset.k, { done: cb.checked, at: cb.checked ? agora() : null, por: 'pessoa' }, cb.checked ? 'Concluído' : 'Reaberto')));
      $$('[data-contestar]', el).forEach(b => b.addEventListener('click', () => { registrar(b.dataset.contestar, { contestado: true, at: agora() }, 'Contestado (sistema dizia ok; evidência: ' + ver[b.dataset.contestar].evidencia.join(' ') + ')'); notasAbertas.add(b.dataset.contestar); desenhar(); }));
      $$('[data-aceitar]', el).forEach(b => b.addEventListener('click', () => registrar(b.dataset.aceitar, { contestado: false, done: false }, 'Devolvido ao sistema')));
      $$('[data-na]', el).forEach(b => b.addEventListener('click', () => { const id = b.dataset.na; const na = !(o.checks[id] || {}).na; registrar(id, { na, at: na ? agora() : null }, na ? 'Não se aplica' : 'Voltou a se aplicar'); }));
      $$('[data-nota]', el).forEach(b => b.addEventListener('click', () => { notasAbertas.add(b.dataset.nota); desenhar(); $('[data-n="' + b.dataset.nota + '"]', el)?.focus(); }));
      $$('[data-n]', el).forEach(t => t.addEventListener('change', () => { const v = o.checks[t.dataset.n] = o.checks[t.dataset.n] || {}; v.note = t.value; notasAbertas.delete(t.dataset.n); salvar(); }));
    };
    desenhar();
  }

  // ------------------------------------------------------- passo: ativação
  const printsMem = {}; // { osId: { canal: [{ nome, url, w, h }] } } — só nesta aba, nunca salvo
  const CAMPOS_ELEGIBILIDADE = {
    'E-mail': [['EmailAddress']],
    SMS: [['FormattedE164PhoneNumber']],
    RCS: [['FormattedE164PhoneNumber'], ['RCS_Communication']],
    Push: [['Phone_PUSH'], ['Optin_MCM', 'Optin_MCR']],
    WhatsApp: [['FormattedE164PhoneNumber']],
    WibPush: [['Wibpush_Phone_Number'], ['Wibpush_Enabled_Flag']],
  };
  const feito = (o, id) => itemConcluido(o, id, verificarChecklist(o));

  function preChecagem(o) {
    const p = progresso(o), cs = o.channels || [], at = o.ativacao || {};
    const r = [];
    const add = (estado, texto, passo) => r.push({ estado, texto, passo });
    add(o.revisado ? 'ok' : 'falta', o.revisado ? 'Briefing revisado.' : 'Briefing ainda não revisado.', 'briefing');
    add(p.nomes.t && p.nomes.f === p.nomes.t ? 'ok' : 'falta', 'Nomes das peças copiados: ' + p.nomes.f + ' de ' + p.nomes.t + '.', 'nomes');
    if (!tem(o.segment.entry)) add('falta', 'Segmento de origem não informado.', 'queries');
    else add(p.queries.f === p.queries.t ? 'ok' : 'falta', 'Queries de disparo e histórico copiadas: ' + p.queries.f + ' de ' + p.queries.t + '.', 'queries');
    const inexist = tem(o.segment.entry) ? camposInexistentes(o) : [];
    if (inexist.length) add('falta', 'Campos marcados que não existem no segmento: ' + inexist.join(', ') + '.', 'queries');
    else add((o.segment.camposReais || []).length ? 'ok' : 'atencao', (o.segment.camposReais || []).length ? 'Campos da query conferidos com o segmento real.' : 'Campos da query ainda não conferidos com o segmento real.', 'queries');
    const marcados = new Set(camposDaOS(o).filter(c => c.marcado).map(c => c.id));
    cs.forEach(c => {
      const faltam = (CAMPOS_ELEGIBILIDADE[c] || []).filter(alts => !alts.some(a => marcados.has(a))).map(alts => alts.join(' ou '));
      if (c === 'SMS' && tipoDe(o, c) === 'nativo' && !marcados.has('Operadora_SMS')) faltam.push('Operadora_SMS');
      add(faltam.length ? 'falta' : 'ok', faltam.length ? c + ': faltam na DE de disparo os campos de contato ou opt-in ' + faltam.join(', ') + '.' : c + ': campos de contato e opt-in na DE de disparo.', 'queries');
    });
    const errCopy = cs.filter(c => copyVazia(o, c) || problemasCopy(o, c).some(x => x[0] === 'erro'));
    add(errCopy.length ? 'falta' : 'ok', errCopy.length ? 'Copy sem texto ou com erro: ' + errCopy.join(', ') + '.' : 'Copy de todos os canais dentro das regras.', 'copy');
    const total = Number(String(o.segment.total || '').replace(/\D/g, ''));
    if (total > 500000) add(tem(topEfetivo(o)) ? 'ok' : 'falta', tem(topEfetivo(o)) ? 'Base acima de 500 mil com TOP ' + Number(topEfetivo(o)).toLocaleString('pt-BR') + ' por execução.' : 'Base acima de 500 mil sem limite TOP: combine o corte com o DBM.', 'queries');
    const fim = parseData(o.end);
    add(fim && fim >= new Date(new Date().toDateString()) ? 'ok' : 'falta', fim ? (fim >= new Date(new Date().toDateString()) ? 'Data de fim (End Date da automação): ' + fim.toLocaleDateString('pt-BR') + '.' : 'A data de fim já passou: confirme a vigência.') : 'Data de fim não informada: é o End Date da automação.', 'briefing');
    const n = Number(at.atividades);
    add(n > 0 && n <= 200 ? 'ok' : 'falta', n > 0 ? (n <= 200 ? 'Jornada com ' + n + ' atividades (limite 200).' : 'Jornada com ' + n + ' atividades: acima do limite de 200.') : 'Informe a quantidade de atividades da jornada (limite 200).', 'ativacao');
    [['2_3', 'Validate sem erros no canvas.'], ['2_6', 'Bloqueio de disparo no fim de semana.'], ['4_0', 'Jornada _test criada.'], ['4_3', 'Prints de cada canal recebidos.'], ['4_5', 'Aprovação formal do solicitante.']]
      .forEach(([id, t]) => add(feito(o, id) ? 'ok' : 'falta', t + (feito(o, id) ? '' : ' Ainda não marcado no checklist.'), 'checklist'));
    return r;
  }

  function respostasSugeridas(o) {
    const p = progresso(o), at = o.ativacao || {};
    const pre = preChecagem(o);
    const optinOk = !pre.some(x => x.estado === 'falta' && /contato ou opt-in/.test(x.texto));
    const custom = (o.channels || []).filter(c => tipoDe(o, c) === 'custom');
    const sn = (b) => (b ? 'Sim' : 'Não');
    return {
      hike: sn(['Entrega / Solicitação de Ativação', 'Produção'].includes(o.stage)),
      taxonomia: sn(p.nomes.t > 0 && p.nomes.f === p.nomes.t),
      descricao: sn(feito(o, '2_4')),
      atividades: sn(Number(at.atividades) > 0 && Number(at.atividades) <= 200),
      optin: sn(optinOk && feito(o, '2_1')),
      fimsemana: sn(feito(o, '2_6')),
      custom: custom.length ? sn(itensChecklist(o).find(s => s.titulo === 'Por canal')?.itens.filter(i => custom.includes(i.canal)).every(i => feito(o, i.id))) : 'Sim',
      exit: sn(!!at.exit),
      entry: sn(feito(o, '2_0')),
      testes: sn(feito(o, '4_3') && feito(o, '4_5')),
    };
  }
  function respostas(o) { const s = respostasSugeridas(o), m = (o.ativacao || {}).respostas || {}; return Object.fromEntries(C.PERGUNTAS_FINAIS.map(([k]) => [k, m[k] || s[k]])); }

  function textosAtivacao(o) {
    const b = G.base(o.taxonomy), at = o.ativacao || {};
    const total = Number(String(o.segment.total || '').replace(/\D/g, ''));
    const volume = tem(topEfetivo(o)) ? 'TOP ' + Number(topEfetivo(o)).toLocaleString('pt-BR') + ' por execução' + (total ? ' (base de ' + total.toLocaleString('pt-BR') + ' registros)' : '') : (total ? 'base inteira (' + total.toLocaleString('pt-BR') + ' registros)' : 'base inteira');
    const ini = parseData(o.start), fim = parseData(o.end);
    const smit = 'Assunto: Solicitação de ativação ' + b + '\n\nOlá, time do SMIT!\n\nSolicito a ativação da jornada abaixo. O Checklist de Ativação, com os prints dos testes, segue em anexo.\n\n' +
      'OS do Hike: ' + (o.number || '') + (o.title ? ' (' + o.title + ')' : '') + '\nJornada: ' + b + '\nAutomação: AUT_' + b + '\nDE de disparo: ' + b + G.DISPARO + '\n' +
      'Canais: ' + (o.channels || []).map(c => c + ' (' + (tipoDe(o, c) === 'custom' ? 'Custom' : 'nativo') + ')').join(', ') + '\n' +
      'Atividades na jornada: ' + (at.atividades || '[informar]') + '\nVolume: ' + volume + '\n' +
      'Vigência: ' + (ini ? ini.toLocaleDateString('pt-BR') : '[início]') + ' a ' + (fim ? fim.toLocaleDateString('pt-BR') : '[fim]') + '\n\nObrigado!';
    const nome = String(o.strategy || o.requester || '').trim().split(/\s+/)[0];
    const solicitante = 'Assunto: Evidências de teste da OS ' + (o.number || '') + '\n\nOlá' + (nome ? ', ' + nome : '') + '!\n\nA jornada da OS ' + (o.number || '') + (o.title ? ' (' + o.title + ')' : '') + ' foi testada com a seed list. Seguem em anexo os prints de ' + (o.channels || []).join(', ') + '.\n\n' +
      'Pode conferir textos, imagens e links e me confirmar a aprovação por aqui? Com o seu ok, peço a ativação ao SMIT.\n\nObrigado!';
    const agenda = 'Automação: AUT_' + b + '\nSchedule: início às 03:45 · frequência Weekdays · End Date ' + (fim ? fim.toLocaleDateString('pt-BR') : '[data de fim da OS]') + '\nDepois: Save e Activate.';
    return { smit, solicitante, teste: C.CONFIG.MSG_TESTE_TEAMS.replace('{jornada}', b), agenda };
  }

  async function gerarPPT(o) {
    if (!window.PptxGenJS) await window.JK_LIBS.carregar('pptx');
    const b = G.base(o.taxonomy), at = o.ativacao || {}, prints = printsMem[o.id] || {};
    const pptx = new window.PptxGenJS();
    pptx.layout = 'LAYOUT_WIDE';
    const F = 'Arial', INK = '172026', QUIET = '5B6670', ACC = '0E6A7E';
    const topo = (sl, titulo) => { sl.addText(titulo, { x: 0.6, y: 0.4, w: 12.1, h: 0.7, fontFace: F, fontSize: 26, bold: true, color: INK }); sl.addShape(pptx.ShapeType.line, { x: 0.6, y: 1.15, w: 12.1, h: 0, line: { color: ACC, width: 2 } }); };
    let s = pptx.addSlide();
    s.addText('[' + b + ']', { x: 0.6, y: 1.6, w: 12.1, h: 0.7, fontFace: F, fontSize: 22, bold: true, color: ACC });
    s.addText('Checklist de Validação', { x: 0.6, y: 2.4, w: 12.1, h: 1, fontFace: F, fontSize: 40, bold: true, color: INK });
    s.addText('Jornada de teste: [' + b + '_test]', { x: 0.6, y: 3.6, w: 12.1, h: 0.5, fontFace: F, fontSize: 16, color: QUIET });
    s.addText('OS ' + (o.number || '') + (o.title ? ' · ' + o.title : ''), { x: 0.6, y: 4.2, w: 12.1, h: 0.5, fontFace: F, fontSize: 14, color: QUIET });
    s = pptx.addSlide(); topo(s, 'Evidências de testes');
    s.addText(C.AVISO_EVIDENCIAS, { x: 0.6, y: 1.5, w: 12.1, h: 2, fontFace: F, fontSize: 16, color: INK, valign: 'top' });
    s.addText('Quantidade de atividades: ' + (at.atividades || 'XX'), { x: 0.6, y: 4, w: 12.1, h: 0.6, fontFace: F, fontSize: 20, bold: true, color: ACC });
    (o.channels || []).forEach(c => {
      const imgs = prints[c] || [];
      const lotes = imgs.length ? Array.from({ length: Math.ceil(imgs.length / 4) }, (_, i) => imgs.slice(i * 4, i * 4 + 4)) : [[]];
      lotes.forEach((lote, li) => {
        const sl = pptx.addSlide(); topo(sl, 'Teste ' + c + (lotes.length > 1 ? ' (' + (li + 1) + '/' + lotes.length + ')' : ''));
        if (!lote.length) { sl.addText('[inserir as evidências dos testes desse canal]', { x: 0.6, y: 3, w: 12.1, h: 1, fontFace: F, fontSize: 18, color: QUIET, align: 'center' }); return; }
        const larg = 12.1 / lote.length, alt = 5.6;
        lote.forEach((im, i) => {
          const r = Math.min((larg - 0.3) / (im.w / 96), alt / (im.h / 96));
          const w = im.w / 96 * r, h = im.h / 96 * r;
          sl.addImage({ data: im.url, x: 0.6 + i * larg + (larg - w) / 2, y: 1.5 + (alt - h) / 2, w, h });
        });
      });
    });
    s = pptx.addSlide(); topo(s, 'Checklist final');
    const rs = respostas(o);
    s.addTable(C.PERGUNTAS_FINAIS.map(([k, q]) => [{ text: q, options: { fontFace: F, fontSize: 13, color: INK } }, { text: rs[k], options: { fontFace: F, fontSize: 13, bold: true, color: rs[k] === 'Sim' ? '16864F' : 'B3261E', align: 'center' } }]),
      { x: 0.6, y: 1.45, w: 12.1, colW: [10.6, 1.5], rowH: 0.5, border: { type: 'solid', pt: 0.75, color: 'C9D0CF' }, valign: 'middle' });
    await pptx.writeFile({ fileName: 'Checklist_Ativacao_' + (o.number || b) + '.pptx' });
  }

  function pAtivacao(o, el) {
    o.ativacao = o.ativacao || {};
    const at = o.ativacao;
    const itensCopia = [];
    const desenhar = () => {
      const pre = preChecagem(o);
      const faltas = pre.filter(x => x.estado === 'falta').length;
      const rs = respostas(o), sug = respostasSugeridas(o);
      const tx = textosAtivacao(o);
      const cs = o.channels || [];
      const prints = printsMem[o.id] = printsMem[o.id] || {};
      itensCopia.length = 0;
      itensCopia.push({ id: 'pedido_teste', nome: 'Pedido de teste no Teams (canal ' + C.CONFIG.CANAL_TEAMS_TESTE + ')', valor: tx.teste },
        { id: 'email_solicitante', nome: 'E-mail de evidências ao solicitante', valor: tx.solicitante, dica: 'Anexe o PPT gerado acima ou os prints.' },
        { id: 'email_smit', nome: 'E-mail de pedido de ativação ao SMIT', valor: tx.smit, dica: 'Anexe o Checklist de Ativação gerado nesta página.' },
        { id: 'agenda_automacao', nome: 'Agendamento da automação (depois da confirmação do SMIT)', valor: tx.agenda });
      const item = (id, n) => htmlItem(o, itensCopia.find(i => i.id === id), n, true);
      el.innerHTML =
        '<section class="sec"><div class="sec-head"><div><h2>Pré-checagem</h2><p>O que o DBM e o SMIT conferem antes de ativar. Resolva tudo o que está em vermelho para a jornada não voltar para o fim da fila.</p></div>' +
        '<span class="pill' + (faltas ? '' : ' ok') + '">' + (faltas ? faltas + (faltas > 1 ? ' pendências' : ' pendência') : 'Pronta para ativar') + '</span></div>' +
        '<div class="f" style="max-width:280px;margin-bottom:12px"><label for="atAtiv">Quantidade de atividades na jornada</label><input id="atAtiv" type="number" min="1" max="999" value="' + esc(at.atividades || '') + '" placeholder="veja no canvas"></div>' +
        '<ul class="pre">' + pre.map(x => '<li class="' + x.estado + '"><span class="ico" aria-hidden="true">' + (x.estado === 'ok' ? '✓' : x.estado === 'falta' ? '!' : '?') + '</span><span>' + esc(x.texto) + '</span>' +
          (x.estado !== 'ok' && x.passo !== 'ativacao' ? '<a href="#/os/' + encodeURIComponent(o.id) + '/' + x.passo + '">resolver</a>' : '') + '</li>').join('') + '</ul></section>' +
        '<section class="sec"><div class="sec-head"><div><h2>Teste com a seed list</h2><p>Copie a jornada para ' + esc(G.base(o.taxonomy)) + '_test, troque a entrada para a ' + esc(C.CONFIG.SEED_LIST) + ' e peça a ativação do teste.</p></div></div><div class="copy-list">' + item('pedido_teste', 1) + '</div></section>' +
        '<section class="sec"><div class="sec-head"><div><h2>Prints dos testes</h2><p>Anexe os prints de cada canal para entrarem no PPT. Eles ficam só nesta aba e não são salvos.</p></div></div>' +
        (cs.length ? '<div class="prints">' + cs.map(c => '<div class="print-canal"><div class="lab"><b>' + esc(c) + '</b><span class="hint">' + ((prints[c] || []).length === 1 ? '1 imagem' : (prints[c] || []).length + ' imagens') + '</span><label class="btn btn-sm">Anexar<input type="file" accept="image/*" multiple hidden data-print="' + esc(c) + '"></label>' +
          ((prints[c] || []).length ? '<button class="btn btn-sm btn-quiet" data-limpar="' + esc(c) + '">Limpar</button>' : '') + '</div><div class="thumbs">' + (prints[c] || []).map(im => '<img src="' + im.url + '" alt="Print de ' + esc(c) + ': ' + esc(im.nome) + '">').join('') + '</div></div>').join('') + '</div>'
          : '<p class="muted">Marque os canais da OS no passo Briefing.</p>') + '</section>' +
        '<section class="sec"><div class="sec-head"><div><h2>Checklist final</h2><p>As respostas vêm do que o app sabe desta OS. Ajuste o que for diferente: o PPT usa o que estiver aqui.</p></div></div>' +
        '<label class="exit"><input type="checkbox" id="atExit"' + (at.exit ? ' checked' : '') + '> A jornada tem Exit Criteria ou Goal configurados</label>' +
        '<table class="lista final"><tbody>' + C.PERGUNTAS_FINAIS.map(([k, q]) => '<tr><td>' + esc(q) + '</td><td class="resp"><select data-resp="' + k + '" class="' + (rs[k] === 'Sim' ? 'sim' : 'nao') + '"><option' + (rs[k] === 'Sim' ? ' selected' : '') + '>Sim</option><option' + (rs[k] === 'Não' ? ' selected' : '') + '>Não</option></select>' +
          ((at.respostas || {})[k] && at.respostas[k] !== sug[k] ? '<span class="hint" title="Diferente do que o app calculou">ajustado</span>' : '') + '</td></tr>').join('') + '</tbody></table>' +
        '<div style="margin-top:14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn btn-primary" id="gerarPPT">Baixar Checklist de Ativação (.pptx)</button><span class="hint">Mesmo modelo do Drive: capa, evidências, um slide por canal e checklist final.</span></div></section>' +
        '<section class="sec"><div class="sec-head"><div><h2>E-mails e agendamento</h2><p>Textos prontos com os dados desta OS. Copiar marca a etapa como feita.</p></div></div><div class="copy-list" id="atCopias">' + item('email_solicitante', 2) + item('email_smit', 3) + item('agenda_automacao', 4) + '</div></section>';
      $('#atAtiv', el).addEventListener('change', e => { at.atividades = e.target.value; log(o, 'Atividades na jornada', at.atividades); salvar(); desenhar(); atualizarCabecalho(o); });
      $('#atExit', el).addEventListener('change', e => { at.exit = e.target.checked; salvar(); desenhar(); });
      $$('[data-resp]', el).forEach(sel => sel.addEventListener('change', () => { at.respostas = at.respostas || {}; at.respostas[sel.dataset.resp] = sel.value; salvar(); desenhar(); }));
      $$('[data-print]', el).forEach(inp => inp.addEventListener('change', async () => {
        const c = inp.dataset.print; prints[c] = prints[c] || [];
        for (const f of inp.files) {
          const url = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });
          const dim = await new Promise(ok => { const im = new Image(); im.onload = () => ok([im.naturalWidth, im.naturalHeight]); im.onerror = () => ok([800, 1600]); im.src = url; });
          prints[c].push({ nome: f.name, url, w: dim[0], h: dim[1] });
        }
        desenhar();
      }));
      $$('[data-limpar]', el).forEach(bt => bt.addEventListener('click', () => { prints[bt.dataset.limpar] = []; desenhar(); }));
      $('#gerarPPT', el).addEventListener('click', async ev => {
        const bt = ev.currentTarget; bt.disabled = true; bt.textContent = 'Gerando…';
        try { await gerarPPT(o); log(o, 'Checklist de Ativação gerado', Object.values(printsMem[o.id] || {}).reduce((a, l) => a + l.length, 0) + ' prints'); salvar(); toast('Checklist de Ativação baixado.'); }
        catch (err) { toast('Não foi possível gerar o PPT: ' + err.message + '.'); }
        bt.disabled = false; bt.textContent = 'Baixar Checklist de Ativação (.pptx)';
      });
    };
    ligarItensDinamico(o, el, () => itensCopia, () => { desenhar(); atualizarCabecalho(o); });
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
      const pdf64 = await paraBase64(file).catch(() => null);
      const ccs = [...new Set(C.CENTROS_CUSTO.concat(data.os.map(x => x.cost).filter(c => /^\d{2}MZBR\w{4}$/.test(c || ''))))];
      const r = HikeExtrator.mapear(bruto, { centrosCusto: ccs });
      const v = Object.assign({}, r.values); const canais = v.channels || []; delete v.channels; delete v.channel; delete v.copy;
      let o = alvoId ? data.os.find(x => x.id === alvoId) : null;
      if (!o && v.number) {
        const existente = data.os.find(x => String(x.number) === String(v.number));
        if (existente && confirm('A OS ' + v.number + ' já está no app. Atualizar a existente com os dados deste PDF?\n\nCancelar cria uma OS separada.')) o = existente;
      }
      const nova = !o;
      let mudados = null;
      if (nova) { o = novaOS(); data.os.push(o); Object.assign(o, v); }
      else {
        importando = null; render();
        mudados = await escolherCamposReimportados(o, v, r.sources);
        if (!mudados) { toast('Reimportação cancelada. Nada mudou.'); return; }
        mudados.forEach(k => { o[k] = v[k]; if (o.editados) delete o.editados[k]; });
      }
      o.channels = C.CANAIS.filter(c => canais.includes(c) || (o.channels || []).includes(c));
      o.copyOrigem = o.copyOrigem || {};
      const desc = G.copiaDaDescricao(o.description);
      const PARTES = { RCS: ['titulo', 'texto', 'botao', 'url', 'imagem'], Push: ['titulo', 'texto'], 'E-mail': ['assunto', 'texto'] };
      const MARCADOR = { SMS: 'SMS', RCS: 'RCS', Push: 'Push', 'E-mail': 'E-mail', WhatsApp: 'WhatsApp', WibPush: 'WibPush' };
      Object.entries(r.copies || {}).forEach(([c, t]) => {
        o.copies[c] = o.copies[c] || {};
        if (Object.values(o.copies[c]).some(tem)) return;
        // O campo do canal também pode trazer "Título:", "Botão:", "Link:", "IMAGEM RCS:" no meio do texto.
        const p = G.copiaDaDescricao(MARCADOR[c] + ': ' + t).canais[c] || { texto: t };
        const d = desc.canais[c] || {};
        (PARTES[c] || ['texto']).forEach(k => { const val = p[k] || (k !== 'texto' ? d[k] : ''); if (val) o.copies[c][k] = val; });
        if (!o.copies[c].texto) o.copies[c].texto = t;
        // Rótulo do botão repetido no fim do texto (ex.: "… conectado. Acompanhe seu consumo") sai do corpo.
        if (o.copies[c].botao && o.copies[c].texto.trim().endsWith(o.copies[c].botao)) o.copies[c].texto = o.copies[c].texto.trim().slice(0, -o.copies[c].botao.length).trim();
        if (c === 'Push' && p.url && !o.copies[c].acao) o.copies[c].acao = p.url;
        o.copyOrigem[c] = { fonte: 'campo', cortado: (r.cortados || []).includes('copy_' + c) };
      });
      // Copy escrita na descrição do caso de uso: preenche os canais que ficaram sem texto.
      o.channels.forEach(c => {
        const d = desc.canais[c]; if (!d || !copyVazia(o, c)) return;
        o.copies[c] = {};
        (PARTES[c] || ['texto']).forEach(k => { if (d[k]) o.copies[c][k] = d[k]; });
        if (c === 'Push' && d.url) o.copies[c].acao = d.url;
        o.copyOrigem[c] = { fonte: 'descricao', cortado: (r.cortados || []).includes('description') };
      });
      o.copyCandidatas = desc.candidatas;
      o.cortados = r.cortados || [];
      o.naoReconhecidos = r.naoReconhecidos || [];
      if (pdf64) pdfMem[o.id] = pdf64;
      o.sources = nova ? r.sources : Object.assign({}, o.sources, Object.fromEntries((mudados || []).filter(k => r.sources[k]).map(k => [k, r.sources[k]])));
      o.comments = r.comments; o.otherChannels = r.outrosCanais; o.extractionMode = r.modo;
      Object.entries(r.segment || {}).forEach(([k, val]) => { if (tem(val) && !tem(o.segment[k])) o.segment[k] = val; });
      if (!o.stage && v.stage) o.stage = v.stage;
      o.revisado = null;
      log(o, nova ? 'OS criada pelo PDF' : 'PDF reimportado', file.name + ' · ' + (r.modo === 'ocr' ? 'OCR por célula' + (bruto.leitores > 1 ? ' (' + bruto.leitores + ' leitores)' : '') : 'camada de texto') + ' · ' + Math.round((bruto.ms || 0) / 1000) + ' s · ' +
        (nova ? Object.keys(r.values).length + ' campos' : (mudados.length ? 'campos atualizados: ' + mudados.map(rotuloCampo).join(', ') : 'nenhum campo alterado')));
      salvar();
      importando = null;
      toast('OS ' + (o.number || '') + ' lida' + (r.modo === 'ocr' ? ' por OCR: confira os campos.' : '.'));
      ir('#/os/' + encodeURIComponent(o.id) + '/briefing');
    } catch (err) {
      importando = null; render();
      toast('Não foi possível ler o PDF: ' + err.message + '. Crie a OS em branco e preencha à mão.');
    }
  }

  // ------------------------------------------------------------- reimportação com diff
  const ROTULOS_EXTRAS = { stage: 'Etapa', taxonomyCount: 'Quantidade de taxonomias', otherInstructions: 'Comunicações – Outros', dateTimezoneWarning: 'Aviso de fuso nas datas' };
  const rotuloCampo = (k) => ROTULOS_EXTRAS[k] || (C.GRUPOS_BRIEFING.flatMap(g => g.campos).find(f => f[0] === k) || [k, k])[1];
  async function escolherCamposReimportados(o, v, fontes) {
    const linhas = D.diffReimportacao(o, v);
    if (!linhas.length) return [];
    const r = await dialogo({
      titulo: 'Reimportar PDF da OS ' + (o.number || ''),
      corpo: '<p>Estes campos estão diferentes no PDF. Marcados por padrão: os vazios e os que vieram do PDF anterior sem edição sua. Edições feitas à mão ficam desmarcadas.</p>' +
        '<div class="diff-tabela"><table><thead><tr><th scope="col"><span class="sr-only">Aplicar</span></th><th scope="col">Campo</th><th scope="col">Valor atual</th><th scope="col">Valor do PDF</th></tr></thead><tbody>' +
        linhas.map(l => '<tr><td><input type="checkbox" name="c_' + esc(l.campo) + '" id="rc_' + esc(l.campo) + '"' + (l.marcado ? ' checked' : '') + '></td><th scope="row"><label for="rc_' + esc(l.campo) + '">' + esc(rotuloCampo(l.campo)) + '</label>' +
          (l.editado ? '<span class="tag tag-falta">editado à mão</span>' : '') + '</th><td>' + (tem(l.atual) ? esc(l.atual) : '<span class="muted">vazio</span>') + '</td><td>' + esc(l.novo) + '</td></tr>').join('') +
        '</tbody></table></div>',
      botoes: [{ valor: 'aplicar', texto: 'Aplicar os marcados', primario: true }],
    });
    if (!r) return null;
    return linhas.filter(l => r.campos['c_' + l.campo] === 'on').map(l => l.campo);
  }

  // ------------------------------------------------------------- exclusão com desfazer
  function excluirOS(o) {
    const i = data.os.indexOf(o);
    sync.excluidas.add(o.id); data.os.splice(i, 1); salvarAgora();
    ir('#/');
    toast('OS ' + (o.number || o.title || '') + ' excluída.', { rotulo: 'Desfazer', fazer: () => {
      sync.excluidas.delete(o.id); data.os.splice(Math.min(i, data.os.length), 0, o); sync.sujas.add(o.id); salvarAgora();
      toast('Exclusão desfeita.'); render();
    } });
  }

  // ------------------------------------------------------------- resumo da OS
  function abrirResumo(o) {
    const md = window.JKResumo.markdown(o);
    const d = document.createElement('dialog');
    d.className = 'dlg dlg-largo';
    d.innerHTML = '<div class="dlg-conteudo"><h2>Resumo da OS ' + esc(o.number || '') + '</h2>' +
      '<p class="hint">Evidência para o e-mail ao SMIT: identificação, nomes copiados, queries, copy validada, checklist com data e notas, e histórico. Não inclui credenciais nem nomes de pessoas.</p>' +
      '<label class="sr-only" for="resumoMd">Resumo em Markdown</label><textarea id="resumoMd" class="mono resumo-md" readonly rows="18"></textarea>' +
      '<div class="dlg-acoes"><button type="button" class="btn btn-primary" data-r="copiar">Copiar Markdown</button><button type="button" class="btn" data-r="imprimir">Imprimir ou salvar PDF</button><button type="button" class="btn btn-quiet" data-r="fechar">Fechar</button></div></div>';
    document.body.appendChild(d);
    d.querySelector('#resumoMd').value = md;
    d.addEventListener('close', () => d.remove());
    d.querySelector('[data-r=copiar]').addEventListener('click', async () => { await copiarTexto(md); log(o, 'Resumo exportado', 'Markdown copiado'); salvar(); toast('Resumo copiado.'); });
    d.querySelector('[data-r=imprimir]').addEventListener('click', () => {
      d.close();
      const box = document.createElement('div'); box.id = 'impressao'; box.className = 'impressao';
      box.innerHTML = window.JKResumo.paraHTML(md);
      document.body.appendChild(box); document.body.classList.add('imprimindo');
      const limpar = () => { box.remove(); document.body.classList.remove('imprimindo'); window.removeEventListener('afterprint', limpar); };
      window.addEventListener('afterprint', limpar);
      log(o, 'Resumo exportado', 'impressão/PDF'); salvar();
      window.print();
      setTimeout(() => { if (document.body.classList.contains('imprimindo') && !window.matchMedia('print').matches) limpar(); }, 1000);
    });
    d.querySelector('[data-r=fechar]').addEventListener('click', () => d.close());
    d.showModal();
  }

  // ------------------------------------------------------------- Claude (API com a chave da pessoa)
  const IA = window.JKIA;
  const pdfMem = {}; // PDF da OS em base64, só na memória desta aba (para o Claude ler)
  const ctlIA = {};  // AbortController por análise em andamento
  const brl = (v) => 'US$ ' + (v < 0.01 ? v.toFixed(4) : v.toFixed(2)).replace('.', ',');
  async function paraBase64(arquivo) {
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function renderIAInfo() {
    const el = $('#iaInfo'); if (!el) return;
    const cfg = IA.lerConfig();
    const m = IA.MODELOS.find(x => x.id === cfg.modelo) || IA.MODELOS[0];
    el.textContent = cfg.chave ? 'Claude ligado · ' + m.nome.split(' (')[0] + ' · ' + brl(IA.gastoDoMes()) + ' este mês' : 'Claude desligado';
    el.classList.toggle('ligado', !!cfg.chave);
  }
  async function configurarClaude() {
    const cfg = IA.lerConfig();
    const r = await dialogo({
      titulo: 'Claude no app',
      corpo: '<p>As análises usam a API da Anthropic com a <b>sua</b> chave. A chave fica só neste navegador: não vai para backup, resumo nem para o repositório. Os dados da OS (inclusive o PDF, quando você pede a leitura) vão para a API da Anthropic.</p>' +
        '<div class="f"><label for="iaChave">Chave de API</label><input id="iaChave" name="chave" type="password" autocomplete="off" spellcheck="false" placeholder="' + (cfg.chave ? 'chave salva (deixe vazio para manter)' : 'sk-ant-…') + '"><span class="hint">Crie no Console da Anthropic, de preferência num workspace com limite de gasto. Se a chave vazar, revogue no Console e crie outra.</span></div>' +
        '<div class="f"><label for="iaModelo">Modelo</label><select id="iaModelo" name="modelo">' + IA.MODELOS.map(m => '<option value="' + m.id + '"' + (m.id === cfg.modelo ? ' selected' : '') + '>' + esc(m.nome) + ' · US$ ' + String(m.entrada).replace('.', ',') + ' / ' + String(m.saida).replace('.', ',') + ' por milhão de tokens</option>').join('') + '</select></div>' +
        '<p class="hint">Gasto estimado neste mês, neste navegador: <b>' + brl(IA.gastoDoMes()) + '</b>. Uma leitura de OS costuma custar alguns centavos de dólar.</p>',
      botoes: [{ valor: 'salvar', texto: 'Salvar', primario: true }].concat(cfg.chave ? [{ valor: 'remover', texto: 'Remover chave', perigo: true }] : []),
    });
    if (!r) return;
    if (r.valor === 'remover') { cfg.chave = ''; IA.gravarConfig(cfg); toast('Chave removida deste navegador.'); renderIAInfo(); render(); return; }
    const nova = String(r.campos.chave || '').trim();
    if (nova && !IA.chaveParece(nova)) { toast('Isso não parece uma chave da Anthropic (começa com sk-ant-). Nada foi salvo.'); return; }
    if (nova) cfg.chave = nova;
    cfg.modelo = r.campos.modelo || cfg.modelo;
    IA.gravarConfig(cfg); renderIAInfo(); render();
    toast(cfg.chave ? 'Claude configurado.' : 'Escolha salva. Falta a chave de API.');
  }
  $('#btnClaude').addEventListener('click', configurarClaude);

  // Executa uma análise, mostra o progresso em `box` e guarda o resultado em o.ia[tipo].
  async function rodarIA(o, tipo, box, montar, normalizar, aoTerminar) {
    if (!IA.ligado()) { configurarClaude(); return; }
    ctlIA[o.id + tipo] = new AbortController();
    const inicio = Date.now();
    box.innerHTML = '<div class="ia-andamento" role="status"><span class="girando" aria-hidden="true"></span><span>O Claude está analisando… isso leva de 20 s a 2 min.</span><button type="button" class="btn btn-quiet btn-sm" data-ia-parar>Parar</button></div>';
    box.querySelector('[data-ia-parar]').addEventListener('click', () => ctlIA[o.id + tipo]?.abort());
    try {
      const pedido = montar();
      const r = await IA.chamar(Object.assign({ signal: ctlIA[o.id + tipo].signal }, pedido));
      if (r.cortado) throw new Error('a resposta passou do tamanho máximo. Tente de novo ou peça menos.');
      const dados = normalizar(IA.extrairJSON(r.texto));
      o.ia = o.ia || {};
      o.ia[tipo] = { em: agora(), modelo: r.modelo, custo: r.custo, segundos: Math.round((Date.now() - inicio) / 1000), comPdf: !!pedido.pdfBase64, dados };
      log(o, 'Claude: ' + ({ leitura: 'leitura da OS', query: 'query', jornada: 'desenho da jornada' })[tipo], r.modelo + ' · ' + brl(r.custo) + ' · ' + o.ia[tipo].segundos + ' s');
      salvar(); renderIAInfo();
      aoTerminar();
    } catch (e) {
      box.innerHTML = '<div class="aviso-ia erro" role="alert"><p><b>' + (e.name === 'AbortError' ? 'Análise interrompida.' : 'Não deu certo.') + '</b> ' + (e.name === 'AbortError' ? '' : esc(e.message || String(e))) + '</p></div>';
      renderIAInfo();
    } finally { delete ctlIA[o.id + tipo]; }
  }
  const rodapeIA = (x) => x ? '<p class="hint ia-meta">Feito em ' + esc(dataHora(x.em)) + ' · ' + esc((IA.MODELOS.find(m => m.id === x.modelo) || { nome: x.modelo }).nome.split(' (')[0]) + (x.comPdf ? ' · com o PDF' : ' · sem o PDF') + ' · ' + esc(brl(x.custo || 0)) + '</p>' : '';
  const semChave = () => '<p class="hint">Para usar, configure sua chave de API no botão <b>Claude</b> da barra lateral.</p>';
  const listaIA = (titulo, xs) => xs && xs.length ? '<h4>' + esc(titulo) + '</h4><ul class="ia-lista">' + xs.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '';

  // ---------- Briefing: leitura da OS
  function htmlLeitura(o) {
    const x = o.ia && o.ia.leitura, d = x && x.dados;
    const temPdf = !!pdfMem[o.id];
    let h = '<section class="sec ia-card"><div class="sec-head"><div><h2>Análise do Claude</h2><p>Lê a OS inteira, compara com o que o app extraiu e aponta campos a corrigir, copy, regras escondidas na descrição, contradições e perguntas.</p></div>' +
      (IA.ligado() ? '<button type="button" class="btn ' + (d ? 'btn-quiet' : 'btn-primary') + '" id="iaLer">' + (d ? 'Refazer a análise' : 'Analisar a OS com o Claude') + '</button>' : '') + '</div>';
    if (!IA.ligado()) return h + semChave() + '</section>';
    h += '<p class="hint">' + (temPdf ? 'O PDF importado nesta aba vai junto na análise.' : 'O PDF não está nesta aba: <label class="link-arquivo">escolha o PDF da OS<input type="file" accept="application/pdf" id="iaPdf" hidden></label> para uma leitura completa, ou analise só com os dados extraídos.') + '</p><div id="iaLeituraBox"></div>';
    if (!d) return h + '</section>';
    h += '<div class="ia-resultado">' + (d.resumo ? '<p class="ia-resumo">' + esc(d.resumo) + '</p>' : '');
    if (d.campos.length) {
      h += '<h4>Campos a corrigir ou preencher</h4><div class="diff-tabela"><table><thead><tr><th scope="col">Campo</th><th scope="col">No app</th><th scope="col">Sugestão do Claude</th><th scope="col"><span class="sr-only">Ação</span></th></tr></thead><tbody>' +
        d.campos.map((c, i) => { const igual = String(o[c.campo] ?? '').trim() === c.valor; return '<tr><th scope="row">' + esc(rotuloCampo(c.campo)) + '</th><td>' + (tem(o[c.campo]) ? esc(o[c.campo]) : '<span class="muted">vazio</span>') + '</td><td>' + esc(c.valor) + (c.motivo ? '<div class="hint">' + esc(c.motivo) + '</div>' : '') + '</td><td>' + (igual ? '<span class="tag tag-ok">aplicado</span>' : '<button type="button" class="btn btn-quiet btn-sm" data-ia-campo="' + i + '">Aplicar</button>') + '</td></tr>'; }).join('') +
        '</tbody></table></div>';
    }
    const canaisCopy = Object.keys(d.copies);
    if (canaisCopy.length) h += '<h4>Copy encontrada</h4>' + canaisCopy.map(c => '<div class="ia-copy"><div><b>' + esc(c) + '</b>' + Object.entries(d.copies[c]).map(([k, v]) => '<div><span class="hint">' + esc(k) + ':</span> ' + esc(v) + '</div>').join('') + '</div><button type="button" class="btn btn-quiet btn-sm" data-ia-copy="' + esc(c) + '">Usar como copy de ' + esc(c) + '</button></div>').join('');
    h += listaIA('Regras que afetam query e jornada', d.regras) + listaIA('Instruções para quem constrói', d.instrucoes) + listaIA('Contradições na OS', d.contradicoes) + listaIA('Perguntas ao solicitante ou ao DBM', d.perguntas);
    if (d.datas && (d.datas.inicio || d.datas.fim || d.datas.envio)) h += '<h4>Datas</h4><p>' + esc(['Início: ' + (d.datas.inicio || '—'), 'Fim: ' + (d.datas.fim || '—'), 'Envio: ' + (d.datas.envio || '—')].join(' · ')) + '</p>';
    return h + rodapeIA(x) + '</div></section>';
  }
  function ligarLeitura(o, el, redesenhar) {
    const box = $('#iaLeituraBox', el);
    $('#iaPdf', el)?.addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; pdfMem[o.id] = await paraBase64(f); toast('PDF pronto para a análise.'); redesenhar(); });
    $('#iaLer', el)?.addEventListener('click', () => rodarIA(o, 'leitura', box,
      () => ({ pedido: IA.pedidoLeitura(o, !!pdfMem[o.id]), pdfBase64: pdfMem[o.id] }), IA.normalizarLeitura, redesenhar));
    $$('[data-ia-campo]', el).forEach(b => b.addEventListener('click', () => {
      const c = o.ia.leitura.dados.campos[+b.dataset.iaCampo];
      o[c.campo] = c.valor; (o.editados = o.editados || {})[c.campo] = true;
      log(o, 'Campo corrigido pelo Claude', rotuloCampo(c.campo)); salvar(); redesenhar(); atualizarCabecalho(o);
    }));
    $$('[data-ia-copy]', el).forEach(b => b.addEventListener('click', () => {
      const c = b.dataset.iaCopy;
      o.copies[c] = Object.assign({}, o.copies[c] || {}, o.ia.leitura.dados.copies[c]);
      if (!o.channels.includes(c)) o.channels = C.CANAIS.filter(x => x === c || o.channels.includes(x));
      log(o, 'Copy aplicada pelo Claude', c); salvar(); toast('Copy de ' + c + ' aplicada. Confira no passo Canais.'); redesenhar(); atualizarCabecalho(o);
    }));
  }

  // ---------- Segmento e queries: query com o Claude
  function htmlQueryIA(o) {
    const x = o.ia && o.ia.query, d = x && x.dados, e = (o.ia && o.ia.entradaQuery) || {};
    let h = '<section class="sec ia-card"><div class="sec-head"><div><h2>Query com o Claude</h2><p>Para segmentos fora do padrão: o Claude usa as colunas reais da DE de entrada, o comentário do DBM e as regras da OS (flags, CAST, ENT., DDDs, exclusões).</p></div></div>';
    if (!IA.ligado()) return h + semChave() + '</section>';
    h += '<div class="grid">' +
      '<div class="f largo"><label for="iaEntrada">Nome real da DE de entrada</label><input id="iaEntrada" class="mono" spellcheck="false" value="' + esc(e.nomeEntrada || o.segment.entry || '') + '" placeholder="Copie das propriedades da DE (pode ter um sufixo do Data Cloud)"></div>' +
      '<div class="f"><label class="chk-inline"><input type="checkbox" id="iaShared"' + (e.compartilhada === false ? '' : ' checked') + '> Está em Shared Data Extensions (usa ENT.)</label></div>' +
      '<div class="f largo"><label for="iaColunas">Colunas da DE de entrada</label><textarea id="iaColunas" class="mono" rows="6" spellcheck="false" placeholder="Cole a aba Fields: nome, tipo e tamanho de cada coluna">' + esc(e.colunas || '') + '</textarea></div>' +
      '<div class="f largo"><label for="iaAmostra">Amostra de valores (opcional)</label><textarea id="iaAmostra" class="mono" rows="3" spellcheck="false" placeholder="3 ou 4 linhas, com telefones mascarados (ex.: 55119****2342)">' + esc(e.amostra || '') + '</textarea><span class="hint">Não cole dados reais de clientes: mascare telefones e ids.</span></div>' +
      '<div class="f largo"><label for="iaObs">Observações (opcional)</label><textarea id="iaObs" rows="2" placeholder="Ex.: o DBM confirmou que o filtro de CAP é FLG_DENTRO_CAP = 1">' + esc(e.observacoes || '') + '</textarea></div>' +
      '</div><div class="acoes-ia"><button type="button" class="btn ' + (d ? 'btn-quiet' : 'btn-primary') + '" id="iaQuery">' + (d ? 'Refazer a query' : 'Montar a query com o Claude') + '</button></div><div id="iaQueryBox"></div>';
    if (!d) return h + '</section>';
    h += '<div class="ia-resultado">' +
      (d.avisos.length ? '<div class="aviso-ia"><b>Conferência automática</b><ul class="ia-lista">' + d.avisos.map(a => '<li>' + esc(a) + '</li>').join('') + '</ul></div>' : '') +
      '<div class="copy-list" id="iaQueryItens"></div>' +
      (d.camposDE.length ? '<h4>Campos da DE de disparo e de histórico</h4><div class="diff-tabela"><table><thead><tr><th scope="col">Campo</th><th scope="col">Tipo</th><th scope="col">Tamanho</th><th scope="col">Chave</th><th scope="col">Origem</th></tr></thead><tbody>' +
        d.camposDE.map(c => '<tr><th scope="row" class="mono">' + esc(c.nome) + '</th><td>' + esc(c.tipo) + '</td><td>' + esc(c.tamanho) + '</td><td>' + (c.pk ? 'sim' : '') + '</td><td class="mono">' + esc(c.origem) + '</td></tr>').join('') + '</tbody></table></div>' : '') +
      (d.filtros.length ? '<h4>Filtros aplicados</h4><ul class="ia-lista">' + d.filtros.map(f => '<li><b>' + esc(f.regra) + '</b>' + (f.sql ? ' <code>' + esc(f.sql) + '</code>' : '') + (f.fonte ? ' <span class="hint">(' + esc(f.fonte) + ')</span>' : '') + '</li>').join('') + '</ul>' : '') +
      listaIA('Confirmar antes de rodar', d.pendencias) + listaIA('Perguntas ao DBM ou ao solicitante', d.perguntas) + rodapeIA(x) + '</div>';
    return h + '</section>';
  }
  function itensQueryIA(o) {
    const d = o.ia && o.ia.query && o.ia.query.dados; if (!d) return [];
    return [['ia_q_disparo', d.disparo], ['ia_q_historico', d.historico]].filter(([, q]) => tem(q.sql)).map(([id, q]) => ({
      id, nome: (id === 'ia_q_disparo' ? 'Query de disparo (Claude)' : 'Query de histórico (Claude)') + (q.nome ? ' · ' + q.nome : ''), valor: q.sql, codigo: true,
      dica: 'Target: ' + (q.target || '—') + ' · Data Action: ' + (q.acao || '—'),
    }));
  }
  function ligarQueryIA(o, el, redesenhar) {
    const box = $('#iaQueryBox', el); if (!box) return;
    const lerEntrada = () => {
      o.ia = o.ia || {};
      o.ia.entradaQuery = { nomeEntrada: $('#iaEntrada', el).value.trim(), compartilhada: $('#iaShared', el).checked, colunas: $('#iaColunas', el).value, amostra: $('#iaAmostra', el).value, observacoes: $('#iaObs', el).value };
      return o.ia.entradaQuery;
    };
    ['#iaEntrada', '#iaColunas', '#iaAmostra', '#iaObs'].forEach(s => $(s, el)?.addEventListener('input', () => { lerEntrada(); salvar({ digitando: true }); }));
    $('#iaShared', el)?.addEventListener('change', () => { lerEntrada(); salvar(); });
    $('#iaQuery', el)?.addEventListener('click', () => { const e = lerEntrada(); rodarIA(o, 'query', box, () => ({ pedido: IA.pedidoQuery(o, e) }), IA.normalizarQuery, redesenhar); });
    const lista = $('#iaQueryItens', el);
    if (lista) {
      const pintar = () => { lista.innerHTML = itensQueryIA(o).map(i => htmlItem(o, i, '✦', true)).join(''); };
      pintar();
      ligarItensDinamico(o, lista, () => itensQueryIA(o), () => { pintar(); atualizarCabecalho(o); });
    }
  }

  // ---------- Jornada: desenho
  function htmlNo(n) {
    if (n.tipo === 'split') return '<div class="j-no j-split"><div class="j-rot">Decision Split</div><b>' + esc(n.nome || 'Split') + '</b>' + (n.campo ? '<div class="hint">' + esc(n.campo) + '</div>' : '') +
      '<div class="j-caminhos">' + n.caminhos.map(c => '<div class="j-caminho"><div class="j-cond"><b>' + esc(c.rotulo || 'Caminho') + '</b>' + (c.condicao ? ' <span class="hint">' + esc(c.condicao) + '</span>' : '') + '</div>' + htmlFluxo(c.fluxo) + '</div>').join('') + '</div></div>';
    if (n.tipo === 'envio') return '<div class="j-no j-envio"><div class="j-rot">' + esc(n.canal || 'Envio') + '</div><code>' + esc(n.atividade || '') + '</code>' + (n.detalhe ? '<div class="hint">' + esc(n.detalhe) + '</div>' : '') + '</div>';
    if (n.tipo === 'espera') return '<div class="j-no j-espera"><div class="j-rot">Espera</div>' + esc(n.detalhe || '') + '</div>';
    return '<div class="j-no j-saida"><div class="j-rot">Saída</div>' + esc(n.detalhe || 'Exit') + '</div>';
  }
  const htmlFluxo = (fluxo) => '<div class="j-fluxo">' + (fluxo || []).map(htmlNo).join('<div class="j-seta" aria-hidden="true">↓</div>') + '</div>';
  function pJornada(o, el) {
    const x = o.ia && o.ia.jornada;
    const d = x ? x.dados : IA.jornadaPadrao(o);
    const e = d.entrada;
    const desenhar = () => pJornada(o, el);
    el.innerHTML = '<section class="sec"><div class="sec-head"><div><h2>Desenho da jornada</h2><p>' + (x ? 'Desenho feito pelo Claude a partir da OS, dos nomes e da query.' : 'Rascunho automático pelos canais da OS. Peça ao Claude para incluir as regras da OS (splits, exclusões, horários).') + '</p></div>' +
      (IA.ligado() ? '<button type="button" class="btn ' + (x ? 'btn-quiet' : 'btn-primary') + '" id="iaJornada">' + (x ? 'Refazer com o Claude' : 'Desenhar com o Claude') + '</button>' : '') + '</div>' +
      (IA.ligado() ? '' : semChave()) + '<div id="iaJornadaBox"></div>' +
      '<div class="j-desenho"><div class="j-no j-entrada"><div class="j-rot">Entrada</div><b>' + esc(e.fonte || '—') + '</b>' +
      '<div class="hint">' + esc([e.agendamento, e.frequencia && 'Frequência: ' + e.frequencia, e.horario && 'Horário: ' + e.horario, (e.inicio || e.fim) && 'Vigência: ' + (e.inicio || '?') + ' a ' + (e.fim || '?'), e.reentrada && 'Reentrada: ' + e.reentrada].filter(Boolean).join(' · ')) + '</div></div>' +
      '<div class="j-seta" aria-hidden="true">↓</div>' + htmlFluxo(d.fluxo) + '</div></section>' +
      (d.automacao.length ? '<section class="sec"><h2>Automação</h2><ol class="ia-lista">' + d.automacao.map(a => '<li><code>' + esc(a.atividade) + '</code> · ' + esc(a.o_que_faz) + '</li>').join('') + '</ol></section>' : '') +
      (d.configuracao.length || d.riscos.length ? '<section class="sec">' + (d.configuracao.length ? '<h2>Como configurar</h2><ol class="ia-lista">' + d.configuracao.map(t => '<li>' + esc(t) + '</li>').join('') + '</ol>' : '') + listaIA('Riscos e cuidados', d.riscos) + '</section>' : '') +
      (x ? '<section class="sec">' + rodapeIA(x) + '</section>' : '');
    $('#iaJornada', el)?.addEventListener('click', () => rodarIA(o, 'jornada', $('#iaJornadaBox', el), () => ({ pedido: IA.pedidoJornada(o) }), IA.normalizarJornada, desenhar));
  }

  // ---------- Dúvidas: conversa por OS
  function abrirConversa(o) {
    if (!IA.ligado()) { configurarClaude(); return; }
    o.ia = o.ia || {}; o.ia.conversa = o.ia.conversa || [];
    const d = document.createElement('dialog');
    d.className = 'dlg dlg-largo dlg-conversa';
    d.innerHTML = '<div class="dlg-conteudo"><h2>Perguntar ao Claude · OS ' + esc(o.number || '') + '</h2>' +
      '<p class="hint">O Claude já recebe a OS, os nomes, a query e as regras do processo' + (pdfMem[o.id] ? ', e o PDF desta aba' : '') + '. Cada pergunta custa alguns centavos de dólar.</p>' +
      '<div class="conversa" id="cvLista" aria-live="polite"></div>' +
      '<form id="cvForm" class="cv-form"><label class="sr-only" for="cvTexto">Sua pergunta</label><textarea id="cvTexto" rows="3" placeholder="Ex.: como configuro o split pela flag FLG_RCS_HABILITADO?"></textarea>' +
      '<div class="dlg-acoes"><button type="button" class="btn btn-quiet" id="cvLimpar">Limpar conversa</button><button type="button" class="btn btn-quiet" id="cvFechar">Fechar</button><button type="submit" class="btn btn-primary" id="cvEnviar">Enviar</button></div></form></div>';
    document.body.appendChild(d);
    const listaEl = d.querySelector('#cvLista');
    const bolha = (t) => '<div class="cv-msg cv-' + t.role + '"><div class="cv-quem">' + (t.role === 'user' ? 'Você' : 'Claude') + '</div><div class="cv-texto"></div></div>';
    const pintar = () => {
      listaEl.innerHTML = o.ia.conversa.length ? o.ia.conversa.map(bolha).join('') : '<p class="hint">Pergunte sobre configuração, query, regras da OS ou o próximo passo.</p>';
      $$('.cv-texto', listaEl).forEach((n, i) => { n.textContent = o.ia.conversa[i].content; });
      listaEl.scrollTop = listaEl.scrollHeight;
    };
    pintar();
    let ctl = null;
    d.querySelector('#cvFechar').addEventListener('click', () => { ctl?.abort(); d.close(); });
    d.addEventListener('close', () => { ctl?.abort(); d.remove(); });
    d.querySelector('#cvLimpar').addEventListener('click', () => { o.ia.conversa = []; salvar(); pintar(); });
    d.querySelector('#cvForm').addEventListener('submit', async ev => {
      ev.preventDefault();
      const t = d.querySelector('#cvTexto'); const pergunta = t.value.trim(); if (!pergunta) return;
      t.value = '';
      o.ia.conversa.push({ role: 'user', content: pergunta });
      o.ia.conversa = o.ia.conversa.slice(-20);
      pintar();
      listaEl.insertAdjacentHTML('beforeend', bolha({ role: 'assistant' }));
      const alvo = $$('.cv-texto', listaEl).pop(); alvo.textContent = 'Pensando…';
      const enviar = d.querySelector('#cvEnviar'); enviar.disabled = true;
      ctl = new AbortController();
      try {
        // O primeiro turno leva o contexto da OS; a conversa guardada vem depois.
        const turnos = [{ role: 'user', content: IA.conversaInicial(o) }, { role: 'assistant', content: 'Entendido. Pode perguntar.' }].concat(o.ia.conversa);
        const r = await IA.chamar({ turnos, pdfBase64: pdfMem[o.id], stream: true, maxTokens: 4000, signal: ctl.signal, aoEscrever: (txt) => { alvo.textContent = txt; listaEl.scrollTop = listaEl.scrollHeight; } });
        o.ia.conversa.push({ role: 'assistant', content: r.texto + (r.cortado ? '\n\n(resposta cortada no tamanho máximo)' : '') });
        log(o, 'Claude: pergunta', r.modelo + ' · ' + brl(r.custo)); salvar(); renderIAInfo();
      } catch (e) {
        o.ia.conversa.pop();
        alvo.textContent = e.name === 'AbortError' ? 'Pergunta cancelada.' : 'Não deu certo: ' + (e.message || e);
        t.value = pergunta;
      } finally { enviar.disabled = false; ctl = null; }
    });
    d.showModal();
    d.querySelector('#cvTexto').focus();
  }

  // ------------------------------------------------------------- diálogos
  // dialogo({ titulo, corpo (HTML), botoes: [{ valor, texto, primario, perigo }] }) → Promise(valor | null)
  function dialogo(op) {
    return new Promise(ok => {
      const d = document.createElement('dialog');
      d.className = 'dlg';
      d.innerHTML = '<form method="dialog"><h2>' + esc(op.titulo) + '</h2><div class="dlg-corpo">' + op.corpo + '</div><div class="dlg-acoes">' +
        op.botoes.map(b => '<button class="btn ' + (b.primario ? 'btn-primary' : 'btn-quiet') + (b.perigo ? ' btn-danger' : '') + '" value="' + esc(b.valor) + '">' + esc(b.texto) + '</button>').join('') +
        '<button class="btn btn-quiet" value="">Cancelar</button></div></form>';
      document.body.appendChild(d);
      let valor = null;
      d.addEventListener('close', () => { const form = d.querySelector('form'); const campos = Object.fromEntries(new FormData(form).entries()); d.remove(); ok(valor ? { valor, campos } : null); });
      d.querySelectorAll('.dlg-acoes button').forEach(b => b.addEventListener('click', () => { valor = b.value || null; }));
      d.showModal();
      const foco = d.querySelector('input, .dlg-acoes .btn-primary'); if (foco) foco.focus();
    });
  }

  // ------------------------------------------------------------- backup
  const BACKUP_KEY = 'akross_ultimo_backup';
  const diasDesde = (iso) => Math.floor((Date.now() - Date.parse(iso)) / 864e5);
  function renderBackupInfo() {
    const el = $('#backupInfo'); if (!el) return;
    let ultimo = null; try { ultimo = localStorage.getItem(BACKUP_KEY); } catch (e) { /* */ }
    const n = ultimo ? diasDesde(ultimo) : null;
    el.textContent = !ultimo ? 'Nenhum backup baixado' : n === 0 ? 'Backup feito hoje' : 'Backup há ' + n + (n === 1 ? ' dia' : ' dias');
    el.classList.toggle('velho', data.os.length > 0 && (n === null || n > 7));
  }
  function baixarArquivo(nome, texto) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
    a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const carimbo = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  function baixarBackupCompleto(prefixo) {
    salvarAgora();
    baixarArquivo((prefixo || 'jornadas-akross-backup') + '-' + carimbo() + '.json', JSON.stringify(D.paraPersistir(data), null, 2));
  }
  async function backup() {
    const r = await dialogo({
      titulo: 'Baixar backup',
      corpo: '<p class="aviso-lgpd"><b>O arquivo contém dados pessoais</b>: nomes e e-mails de solicitantes, responsáveis e autores de comentários do Hike. Guarde em local de acesso restrito e não envie por canais abertos (LGPD).</p>' +
        '<fieldset class="opcoes"><legend class="sr-only">Tipo de backup</legend>' +
        '<label><input type="radio" name="tipo" value="completo" checked> <span><b>Completo</b> · restaura tudo neste ou em outro navegador.</span></label>' +
        '<label><input type="radio" name="tipo" value="anonimo"> <span><b>Sem dados pessoais</b> · nomes viram "[removido]" e e-mails viram "[e-mail removido]". Serve para compartilhar ou relatar problemas; não substitui o completo.</span></label></fieldset>' +
        '<div class="f"><label for="bkSenha">Senha para proteger o arquivo (opcional)</label><input id="bkSenha" name="senha" type="password" autocomplete="new-password" placeholder="Deixe vazio para não cifrar"><span class="hint">Cifragem AES-GCM no navegador. Sem a senha não há como recuperar o conteúdo.</span></div>',
      botoes: [{ valor: 'baixar', texto: 'Baixar', primario: true }],
    });
    if (!r) return;
    salvarAgora();
    const anonimo = r.campos.tipo === 'anonimo';
    let conteudo = anonimo ? D.anonimizar(data) : D.paraPersistir(data);
    let texto = JSON.stringify(conteudo, null, 2);
    if (r.campos.senha) texto = JSON.stringify(await D.cifrar(texto, r.campos.senha), null, 2);
    baixarArquivo('jornadas-akross-' + (anonimo ? 'sem-dados-pessoais' : 'backup') + (r.campos.senha ? '-cifrado' : '') + '-' + carimbo() + '.json', texto);
    if (!anonimo) { try { localStorage.setItem(BACKUP_KEY, agora()); } catch (e) { /* */ } renderBackupInfo(); }
    toast(anonimo ? 'Backup sem dados pessoais baixado.' : 'Backup baixado.');
  }

  async function restaurar(arquivo) {
    let j;
    try { j = JSON.parse(await arquivo.text()); } catch (e) { toast('Esse arquivo não é um backup do app (JSON inválido).'); return; }
    if (D.estaCifrado(j)) {
      const s = await dialogo({ titulo: 'Backup protegido por senha', corpo: '<div class="f"><label for="rsSenha">Senha do arquivo</label><input id="rsSenha" name="senha" type="password" autocomplete="current-password" required></div>', botoes: [{ valor: 'abrir', texto: 'Abrir', primario: true }] });
      if (!s) return;
      try { j = JSON.parse(await D.decifrar(j, s.campos.senha || '')); } catch (e) { toast('Não foi possível abrir o backup: ' + e.message + '.'); return; }
    }
    if (!j || !Array.isArray(j.os)) { toast('Esse arquivo não é um backup do app.'); return; }
    const r = await dialogo({
      titulo: 'Restaurar backup',
      corpo: '<p>O arquivo tem ' + j.os.length + ' OS; este navegador tem ' + data.os.length + '.' + (j.anonimizado ? ' <b>Atenção:</b> é um backup sem dados pessoais (nomes e e-mails foram removidos).' : '') + '</p>' +
        '<ul class="pre"><li><b>Mesclar</b> junta as duas listas pela OS; quando a mesma OS está nos dois, fica a atualizada mais recentemente.</li><li><b>Substituir</b> apaga as OS deste navegador e deixa só as do arquivo.</li></ul>' +
        '<p class="hint">Antes de aplicar, o app baixa automaticamente uma cópia do estado atual.</p>',
      botoes: [{ valor: 'mesclar', texto: 'Mesclar', primario: true }, { valor: 'substituir', texto: 'Substituir', perigo: true }],
    });
    if (!r) return;
    if (data.os.length) baixarBackupCompleto('jornadas-akross-antes-de-restaurar');
    j.os.forEach(migrar);
    if (r.valor === 'substituir') data.os = j.os;
    else data.os = D.mesclar(data.os, j.os).os;
    // Restaurar é uma decisão explícita: grava a lista inteira, sem mesclar com outras abas.
    sync.sujas = new Set(data.os.map(o => o.id)); sync.forcar = new Set(sync.sujas); sync.base = {};
    sync.excluidas = new Set((lerGravado()?.os || []).map(o => o.id).filter(id => !data.os.some(o => o.id === id)));
    salvarAgora();
    toast(r.valor === 'substituir' ? 'Backup restaurado.' : 'Backup mesclado.');
    ir('#/');
  }

  async function limparEncerradas() {
    const ehEncerrada = (o) => C.ETAPAS_ENCERRADAS.includes(o.stage);
    const passo1 = await dialogo({
      titulo: 'Apagar OS encerradas',
      corpo: '<p>Apaga deste navegador as OS em Produção, Finalização ou Canceladas que não são atualizadas há mais de:</p><div class="f"><label for="lpDias">Dias sem atualização</label><input id="lpDias" name="dias" type="number" min="1" value="90" required></div>',
      botoes: [{ valor: 'ver', texto: 'Ver quais seriam apagadas', primario: true }],
    });
    if (!passo1) return;
    const dias = Math.max(1, Number(passo1.campos.dias) || 90);
    const alvo = D.encerradasAntigas(data.os, dias, ehEncerrada);
    if (!alvo.length) { toast('Nenhuma OS encerrada há mais de ' + dias + ' dias.'); return; }
    const r = await dialogo({
      titulo: 'Apagar ' + alvo.length + (alvo.length > 1 ? ' OS?' : ' OS?'),
      corpo: '<p>Estas OS serão apagadas deste navegador:</p><ul class="pre lista-apagar">' + alvo.map(o => '<li><b>' + esc(o.number || 'sem número') + '</b> · ' + esc(o.title || 'Sem título') + ' · ' + esc(o.stage) + ' · atualizada em ' + esc(dataHora(o.updated)) + '</li>').join('') + '</ul><p class="hint">Antes de apagar, o app baixa automaticamente um backup completo.</p>',
      botoes: [{ valor: 'apagar', texto: 'Apagar ' + alvo.length, primario: true, perigo: true }],
    });
    if (!r) return;
    baixarBackupCompleto('jornadas-akross-antes-de-limpar');
    const ids = new Set(alvo.map(o => o.id));
    ids.forEach(id => sync.excluidas.add(id));
    data.os = data.os.filter(o => !ids.has(o.id));
    salvarAgora();
    toast(alvo.length + (alvo.length > 1 ? ' OS apagadas.' : ' OS apagada.'));
    ir('#/');
  }

  // ------------------------------------------------------------- ações gerais
  document.addEventListener('click', e => {
    const alvo = e.target.closest('[data-ir]');
    if (alvo && osAtual()) { irParaAlvo(osAtual(), alvo.dataset.ir); return; }
    const b = e.target.closest('[data-acao]'); if (!b) return;
    const o = osAtual();
    switch (b.dataset.acao) {
      case 'importar': $('#pdfInput').dataset.alvo = ''; $('#pdfInput').click(); break;
      case 'reimportar': $('#pdfInput').dataset.alvo = o?.id || ''; $('#pdfInput').click(); break;
      case 'nova': criarEmBranco(); break;
      case 'excluir':
        if (o) excluirOS(o);
        break;
      case 'resumo': if (o) abrirResumo(o); break;
      case 'perguntar': if (o) abrirConversa(o); break;
      case 'backup-agora': baixarBackupCompleto(); try { localStorage.setItem(BACKUP_KEY, agora()); } catch (e) { /* cheio */ } renderBackupInfo(); break;
      case 'recarregar': location.reload(); break;
      case 'manter-minha': sync.conflitos.forEach(id => sync.forcar.add(id)); salvarAgora(); break;
      case 'revisar': if (o) { o.revisado = agora(); log(o, 'Briefing revisado', ''); salvar(); $('#diag').innerHTML = htmlDiag(o); atualizarCabecalho(o); } break;
      case 'desrevisar': if (o) { o.revisado = null; log(o, 'Revisão desfeita', ''); salvar(); $('#diag').innerHTML = htmlDiag(o); atualizarCabecalho(o); } break;
    }
  });
  function criarEmBranco() { const o = novaOS(); log(o, 'OS criada em branco', ''); data.os.push(o); salvar(); ir('#/os/' + encodeURIComponent(o.id) + '/briefing'); }

  $('#btnImportar').addEventListener('click', () => { $('#pdfInput').dataset.alvo = ''; $('#pdfInput').click(); });
  $('#btnNova').addEventListener('click', criarEmBranco);
  $('#pdfInput').addEventListener('change', e => { const f = e.target.files[0]; const alvo = e.target.dataset.alvo || null; e.target.value = ''; if (f) importarPDF(f, alvo); });
  $('#busca').addEventListener('input', renderSidebar);
  // Tema: sem escolha salva, segue o sistema (tema.js); o botão grava a escolha e indica o estado em aria-pressed.
  const atualizarBotaoTema = () => { const escuro = document.documentElement.dataset.theme === 'dark'; $('#btnTema').setAttribute('aria-pressed', String(escuro)); $('#btnTema').title = escuro ? 'Tema escuro ligado: clique para usar o claro' : 'Tema claro: clique para usar o escuro'; };
  $('#btnTema').addEventListener('click', () => {
    const d = document.documentElement; d.dataset.theme = d.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('akross_theme', d.dataset.theme); } catch (e) { /* sem armazenamento */ }
    atualizarBotaoTema();
  });
  window.addEventListener('jk-tema', atualizarBotaoTema);
  atualizarBotaoTema();
  $('#btnBackup').addEventListener('click', backup);
  $('#btnRestaurar').addEventListener('click', () => $('#jsonInput').click());
  $('#jsonInput').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) restaurar(f); });
  $('#btnLimpar').addEventListener('click', limparEncerradas);
  // Soltar um PDF em qualquer lugar da janela também importa.
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => { e.preventDefault(); if (e.target.closest && e.target.closest('#drop')) return; const f = e.dataTransfer?.files?.[0]; if (f) importarPDF(f, null); });

  salvarAgora(); // grava o que a migração normalizou
  renderLinks(false);
  renderBackupInfo();
  renderIAInfo();
  $('#versaoRegras').textContent = 'Regras ' + C.RULES_VERSION + ' · revisadas em ' + C.RULES_REVIEWED_AT.split('-').reverse().join('/');
  render();
})();
