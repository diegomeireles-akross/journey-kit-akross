/*
 * Extrator do PDF da OS do Hike (Briefing Unificado).
 *
 * O PDF exportado pelo Hike é uma tabela de duas colunas (rótulo | valor).
 * Quando é gerado pelo "Microsoft Print to PDF", o texto vira desenho e não
 * há camada de texto; quando é salvo pelo Chrome, a camada de texto existe.
 *
 * Estratégia (igual para os dois casos):
 *   1. renderiza cada página em canvas;
 *   2. detecta as linhas horizontais e as bordas verticais da grade;
 *   3. recorta cada célula;
 *   4. lê o texto da célula pela camada de texto do PDF ou, sem ela, por OCR
 *      (Tesseract.js, português) restrito ao retângulo da célula.
 *
 * Tudo roda no navegador: o PDF não é enviado a nenhum serviço.
 *
 * API: HikeExtrator.extrair(file, aoProgredir) -> { modo, paginas, linhas }
 *      HikeExtrator.mapear(resultado)        -> { values, sources, comments, segment, copies, outrosCanais }
 */
(function (global) {
  'use strict';

  // Bibliotecas: bibliotecas.js define JK_LIBS (carregar sob demanda a partir de ./vendor).
  const CFG = Object.assign({
    carregar: null, // async (grupo: 'pdf' | 'ocr') => void
    pdfWorker: 'vendor/pdf.worker.min.js',
    tesseract: {}, // opções para Tesseract.createWorker, ou função async que as devolve
    escala: 200 / 72, // 200 dpi: bom equilíbrio entre precisão do OCR e tempo
    // Limiares da detecção da grade (tons de cinza de 0 a 255):
    tinta: 245,        // pixel mais escuro que isso conta como tinta (a grade do Hike é cinza-claro, perto de 230)
    tintaTexto: 160,   // para dizer se uma célula tem conteúdo, só conta pixel bem escuro (texto, não grade)
    linhaMin: 0.45,    // linha horizontal da tabela: sequência contínua de tinta com pelo menos 45% da largura da página
    bordaMin: 0.9,     // borda vertical de uma faixa: coluna com tinta em pelo menos 90% da altura da faixa
    // OCR: quantos workers do Tesseract leem células em paralelo (cada um carrega o modelo, ~40 MB de memória).
    ocrWorkers: Math.max(1, Math.min(3, (global.navigator && global.navigator.hardwareConcurrency) || 2)),
    confiancaMin: 70,  // abaixo disso (0–100, do Tesseract) o campo lido por OCR é marcado para conferir
  }, global.JK_LIBS || {});

  const TINTA = CFG.tinta;

  // ---------------------------------------------------------------- geometria

  function tonsDeCinza(ctx, w, h) {
    const d = ctx.getImageData(0, 0, w, h).data;
    const g = new Uint8Array(w * h);
    for (let i = 0, p = 0; i < g.length; i++, p += 4) g[i] = (d[p] * 299 + d[p + 1] * 587 + d[p + 2] * 114) / 1000;
    return g;
  }

  // Linhas horizontais: maior sequência contínua de tinta >= CFG.linhaMin da largura.
  function linhasHorizontais(g, w, h) {
    const brutas = [];
    for (let y = 0; y < h; y++) {
      let run = 0, melhor = 0, ini = 0, melhorIni = 0;
      const base = y * w;
      for (let x = 0; x < w; x++) {
        if (g[base + x] < TINTA) { if (!run) ini = x; run++; if (run > melhor) { melhor = run; melhorIni = ini; } } else run = 0;
      }
      if (melhor >= w * CFG.linhaMin) brutas.push({ y, x0: melhorIni, x1: melhorIni + melhor - 1 });
    }
    const linhas = [];
    for (const l of brutas) {
      const ult = linhas[linhas.length - 1];
      if (ult && l.y - ult.yFim <= 3) { ult.yFim = l.y; ult.x0 = Math.min(ult.x0, l.x0); ult.x1 = Math.max(ult.x1, l.x1); }
      else linhas.push({ yIni: l.y, yFim: l.y, x0: l.x0, x1: l.x1 });
    }
    return linhas;
  }

  // Bordas verticais dentro de uma faixa: colunas com tinta em >= CFG.bordaMin da altura.
  function bordasVerticais(g, w, y0, y1, x0, x1) {
    const altura = y1 - y0;
    if (altura < 4) return [];
    const xs = [];
    for (let x = Math.max(0, x0 - 4); x <= Math.min(w - 1, x1 + 4); x++) {
      let tinta = 0;
      for (let y = y0; y < y1; y++) if (g[y * w + x] < TINTA) tinta++;
      if (tinta >= altura * CFG.bordaMin) xs.push(x);
    }
    const bordas = [];
    for (const x of xs) {
      const ult = bordas[bordas.length - 1];
      if (ult && x - ult.fim <= 3) ult.fim = x; else bordas.push({ ini: x, fim: x });
    }
    return bordas;
  }

  function temTinta(g, w, r) {
    let n = 0;
    for (let y = r.top; y < r.top + r.height; y++)
      for (let x = r.left; x < r.left + r.width; x++) if (g[y * w + x] < CFG.tintaTexto && ++n > 12) return true;
    return false;
  }

  // Até onde a borda esquerda da tabela continua a partir de y, para baixo (passo 1) ou para cima (passo -1).
  function fimDaBorda(g, w, h, x, y, passo) {
    let yy = y;
    while (yy > 0 && yy < h - 1 && (g[yy * w + x] < TINTA || g[yy * w + x + 1] < TINTA)) yy += passo;
    return yy;
  }

  // Divide a página em linhas de tabela; cada linha tem 1 célula (bloco largo) ou 2+ (rótulo | valor).
  // Também pega a célula que começa no fim da página (continua na próxima) e a que termina no topo (continuação).
  function celulasDaPagina(g, w, h) {
    const hs = linhasHorizontais(g, w, h);
    const faixas = [];
    for (let i = 0; i + 1 < hs.length; i++) {
      const a = hs[i], b = hs[i + 1];
      faixas.push({ y0: a.yFim + 1, y1: b.yIni, x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1) });
    }
    if (hs.length) {
      const ult = hs[hs.length - 1], pri = hs[0];
      // Borda esquerda descendo abaixo da última linha = célula que continua na próxima página.
      const xl = ult.x0;
      const fim = fimDaBorda(g, w, h, xl, ult.yFim + 2, 1);
      if (fim - ult.yFim > 18) faixas.push({ y0: ult.yFim + 1, y1: fim, x0: ult.x0, x1: ult.x1, quebra: 'fim' });
      // Borda esquerda subindo acima da primeira linha = continuação da página anterior.
      const ini = fimDaBorda(g, w, h, pri.x0, pri.yIni - 2, -1);
      if (pri.yIni - ini > 18) faixas.unshift({ y0: ini + 1, y1: pri.yIni, x0: pri.x0, x1: pri.x1, quebra: 'inicio' });
    }
    const linhas = [];
    for (const f of faixas) {
      const { y0, y1, x0, x1 } = f;
      if (y1 - y0 < 14) continue;
      const vs = bordasVerticais(g, w, y0 + 2, y1 - 2, x0, x1);
      // Sem borda à esquerda, a faixa é o espaço entre duas tabelas.
      if (!vs.length || vs[0].ini > x0 + 8) continue;
      // Quando a tabela passa da margem, a borda direita é cortada: usa a ponta da linha horizontal.
      let cortada = false;
      if (vs[vs.length - 1].fim < x1 - 8) {
        vs.push({ ini: x1, fim: x1 });
        // Texto encostado na borda cortada = conteúdo perdido na impressão.
        let tinta = 0;
        for (let y = y0 + 2; y < y1 - 2; y++) for (let x = x1 - 7; x < Math.min(w, x1 + 1); x++) if (g[y * w + x] < 160) tinta++;
        cortada = tinta > 6;
      }
      const celulas = [];
      for (let j = 0; j + 1 < vs.length; j++) {
        const r = { left: vs[j].fim + 4, top: y0 + 3, width: vs[j + 1].ini - vs[j].fim - 8, height: y1 - y0 - 6 };
        if (r.width > 6 && r.height > 6) celulas.push(r);
      }
      if (celulas.length) linhas.push({ y0, y1, celulas, cortada, quebra: f.quebra || null });
    }
    return linhas;
  }

  // ------------------------------------------------------------- leitura

  async function itensDeTexto(page, vp) {
    const tc = await page.getTextContent();
    return tc.items.filter(it => it.str && it.str.trim()).map(it => {
      const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
      return { x, y, s: it.str };
    });
  }

  function textoDosItens(itens, r) {
    const dentro = itens.filter(it => it.x >= r.left - 3 && it.x <= r.left + r.width && it.y >= r.top && it.y <= r.top + r.height + 6);
    dentro.sort((a, b) => (Math.abs(a.y - b.y) > 4 ? a.y - b.y : a.x - b.x));
    let out = '', yAnt = null;
    for (const it of dentro) { out += (yAnt !== null && Math.abs(it.y - yAnt) > 4 ? '\n' : (out ? ' ' : '')) + it.s; yAnt = it.y; }
    return out;
  }

  function limpar(t) { return String(t || '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim(); }

  // OCR com 1 a N workers. Se faltar memória para os extras, segue com os que subiram (mínimo 1).
  async function prepararOCR(avisar) {
    avisar('PDF sem camada de texto: preparando o OCR em português…');
    const opcoes = typeof CFG.tesseract === 'function' ? await CFG.tesseract() : CFG.tesseract;
    const T = global.Tesseract;
    if (!T) throw new Error('Tesseract.js não carregou (confira a pasta vendor).');
    const novo = async () => { const w = await T.createWorker('por', 1, opcoes); await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' }); return w; };
    const workers = [await novo()];
    for (let i = 1; i < CFG.ocrWorkers; i++) {
      try { workers.push(await novo()); } catch (e) { break; } // memória insuficiente: fica com os que já subiram
    }
    if (workers.length === 1) return { ler: (canvas, r) => workers[0].recognize(canvas, { rectangle: r }), encerrar: () => workers[0].terminate(), n: 1 };
    const sch = T.createScheduler();
    workers.forEach(w => sch.addWorker(w));
    return { ler: (canvas, r) => sch.addJob('recognize', canvas, { rectangle: r }), encerrar: () => sch.terminate(), n: workers.length };
  }

  // Lê o PDF página a página: renderiza, acha a grade, lê as células e libera a página antes da próxima.
  async function extrair(file, aoProgredir) {
    const avisar = aoProgredir || function () {};
    const inicio = Date.now();
    if (CFG.carregar) await CFG.carregar('pdf');
    if (!global.pdfjsLib) throw new Error('PDF.js não carregou (confira a pasta vendor).');
    global.pdfjsLib.GlobalWorkerOptions.workerSrc = CFG.pdfWorker;
    const pdf = await global.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const nPaginas = pdf.numPages;

    // 1ª passada, barata: conta os textos de cada página para decidir entre camada de texto e OCR.
    let comTexto = 0;
    for (let n = 1; n <= pdf.numPages; n++) { const page = await pdf.getPage(n); comTexto += (await page.getTextContent()).items.filter(it => it.str && it.str.trim()).length; }
    const modo = comTexto > 20 ? 'texto' : 'ocr';
    const ocr = modo === 'ocr' ? await prepararOCR(avisar) : null;

    const linhas = [];
    try {
      for (let n = 1; n <= pdf.numPages; n++) {
        avisar('Lendo a página ' + n + ' de ' + pdf.numPages + (ocr ? ' (OCR local' + (ocr.n > 1 ? ', ' + ocr.n + ' leitores' : '') + ')' : '') + '…');
        const page = await pdf.getPage(n);
        const vp = page.getViewport({ scale: CFG.escala });
        let canvas = document.createElement('canvas');
        canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        let g = tonsDeCinza(ctx, canvas.width, canvas.height);
        const w = canvas.width;
        const itens = modo === 'texto' ? await itensDeTexto(page, vp) : [];
        const faixas = celulasDaPagina(g, w, canvas.height);
        const lidas = faixas.map(l => l.celulas.map(r => {
          if (!temTinta(g, w, r)) return { texto: '', conf: null };
          if (modo === 'texto') return { texto: limpar(textoDosItens(itens, r)), conf: null };
          return ocr.ler(canvas, r).then(res => ({ texto: limpar(res.data.text), conf: Math.round(res.data.confidence) }));
        }));
        // Com vários leitores, as células da página são lidas em paralelo.
        let feitas = 0; const total = lidas.reduce((a, l) => a + l.length, 0);
        const prontas = await Promise.all(lidas.map(l => Promise.all(l.map(x => Promise.resolve(x).then(v => { feitas++; if (ocr && feitas % 5 === 0) avisar('Página ' + n + ' de ' + pdf.numPages + ': ' + Math.round(feitas / total * 100) + '% das células (OCR local)'); return v; })))));
        faixas.forEach((l, k) => linhas.push({ pagina: n, textos: prontas[k].map(c => c.texto), confs: prontas[k].map(c => c.conf), cortada: l.cortada, quebra: l.quebra }));
        // Libera a página: o canvas e o array de cinza não são mais necessários.
        canvas.width = 0; canvas.height = 0; canvas = null; g = null;
        page.cleanup();
      }
    } finally { if (ocr) await ocr.encerrar(); }
    await pdf.destroy();
    return { modo, paginas: nPaginas, linhas, ms: Date.now() - inicio, leitores: ocr ? ocr.n : 0 };
  }

  // ------------------------------------------------------------- mapeamento

  function norm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function semEspaco(s) { return norm(s).replace(/ /g, ''); }

  function bigramas(s) { const t = semEspaco(s), b = new Map(); for (let i = 0; i < t.length - 1; i++) { const k = t.slice(i, i + 2); b.set(k, (b.get(k) || 0) + 1); } return b; }
  function semelhanca(a, b) {
    const A = bigramas(a), B = bigramas(b); let inter = 0, na = 0, nb = 0;
    A.forEach(v => { na += v; }); B.forEach(v => { nb += v; });
    A.forEach((v, k) => { inter += Math.min(v, B.get(k) || 0); });
    return na + nb ? 2 * inter / (na + nb) : 0;
  }

  // Rótulos exatamente como aparecem no Briefing Unificado do Hike.
  const ROTULOS = {
    number: ['Nr Jornada'],
    created: ['Criado em'],
    updatedAt: ['Atualizado em'],
    stage: ['Etapa Atual Fluxo', 'Etapa Atual'],
    statusLabel: ['Status'],
    architecture: ['Arquitetura Martech'],
    dbm: ['Responsável Segmento'],
    squad: ['Squad Responsável Martech'],
    developer: ['Especialista Responsável Martech (Desenvolvedor)'],
    requester: ['Solicitante'],
    title: ['Título Caso de Uso'],
    description: ['Descrição do Caso de Uso'],
    cost: ['Centro de Custo'],
    directorate: ['Diretoria Responsável'],
    strategy: ['Responsável pela Estratégia'],
    strategyEmail: ['E-mail Responsável Estratégia'],
    objective: ['Objetivo'],
    objectiveDetail: ['Objetivo Detalhado'],
    capNbp: ['Indicador de filtro CAP/NBP'],
    lgpdObjective: ['Objetivo LGPD'],
    lgpdData: ['Tipos de Dados que Serão Utilizados (LGPD)'],
    lgpdBasis: ['Enquadramento (LGPD)'],
    product: ['Produto Abordado'],
    audience: ['Público Abordado'],
    start: ['Data de Início Da Comunicação'],
    end: ['Data de Fim da Comunicação'],
    recurrence: ['Tipo de Recorrência'],
    recurrenceDetail: ['Detalhes da Recorrência'],
    taxonomy: ['Taxonomia'],
    controlGroup: ['Grupo de controle universal'],
    preapproved: ['Pré-Aprovado'],
    campaignType: ['Tipo de Campanha (transacional/não transacional)'],
    forum: ['A campanha passou por algum fórum de aprovação/alinhamento?'],
    efficiency: ['Eficiência/Rentabilização'],
    segmentBase: ['Público Abordado (Móvel/Residencial/Prospect)'],
    regionals: ['Selecione as Regionais que devem receber a comunicação'],
    platform: ['Plataforma'],
    personType: ['Tipo Pessoa'],
    extraColumns: ['Colunas/Variáveis adicionais do segmento'],
    measurement: ['Quais os critérios de sucesso da sua ação?'],
    excludedGroups: ['Selecione os grupos que devem ser EXCLUÍDOS da ação'],
    communicationChoice: ['Qual comunicação irá ser feita com o Cliente'],
    attachment: ['Anexo de comunicação, desenho e outros'],
    smsBalance: ['Saldo do centro de custo (SMS)'],
    communicationLink: ['Link da comunicação', 'URL da comunicação'],
  };

  const CANAIS = [
    ['SMS', 'Comunicações - SMS'], ['E-mail', 'Comunicações - E-mail'], ['RCS', 'Comunicações - RCS'],
    ['WhatsApp', 'Comunicações - Whatsapp'], ['Push', 'Comunicações - Push'], ['WibPush', 'Comunicações - Wibpush'],
  ];
  const OUTROS_CANAIS = ['Comunicações - Telemarketing (ativo)', 'Comunicações - PS8', 'Comunicações - Popup', 'Comunicações - Notify',
    'Comunicações - URA', 'Comunicações - Advertising Studio', 'Comunicações - PZN Server Side'];

  function distancia(a, b) {
    a = String(a); b = String(b);
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  // Aproxima um código lido por OCR do mais parecido numa lista conhecida (até 2 erros).
  function aproximar(cod, lista) {
    const c = String(cod || '').toUpperCase().replace(/\s+/g, '');
    if (!c || !lista || !lista.length) return c;
    if (lista.includes(c)) return c;
    let melhor = null, dist = 3;
    lista.forEach(x => { const dd = distancia(c, x); if (dd < dist) { dist = dd; melhor = x; } });
    return melhor || c;
  }
  const K = global.JKCanais; // canais e domínios: canais.js
  const SUFIXOS = Object.keys(K.CANAL_DO_SUFIXO);
  const soDigitos = (t) => String(t).toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/S/g, '5').replace(/B/g, '8').replace(/\D/g, '');
  // Corrige uma ou mais taxonomias lidas por OCR usando o que se sabe da OS e votação entre as linhas.
  function corrigirTaxonomias(texto, ctx) {
    ctx = ctx || {};
    const linhas = String(texto || '').split(/\n+/).map(l => l.trim()).filter(l => /^\d{6,}[\s_]/.test(l) || /MTC/i.test(l));
    if (!linhas.length) return null;
    const toks = linhas.map(l => l.toUpperCase().split(/[\s_\-—–]+/).filter(Boolean));
    const sufixos = [];
    toks.forEach(t => { const u = t[t.length - 1]; const s2 = aproximar(u, SUFIXOS); if (SUFIXOS.includes(s2) && distancia(u, s2) <= 1) { t.pop(); sufixos.push(s2); } });
    const n = Math.max(...toks.map(t => t.length));
    const formato = (x) => /^[A-Z]\d{2}$/.test(x) || /^[A-Z]{3}$/.test(x) || /^[A-Z]\d[A-Z]$/.test(x) || /^[A-Z]{2}\d$/.test(x);
    const base = [];
    for (let i = 0; i < n; i++) {
      let cands = toks.map(t => t[i]).filter(Boolean);
      if (i === 0) { const d = soDigitos(cands[0]); base.push(ctx.data && distancia(d, ctx.data) <= 2 ? ctx.data : d); continue; }
      if (i === 1) { const d = soDigitos(cands[0]); base.push(ctx.numero && distancia(d, ctx.numero) <= 1 ? ctx.numero : d); continue; }
      if (i === 2) { base.push('MTC'); continue; }
      if (i === n - 1) { base.push(aproximar(ctx.centroCusto || cands[0], ctx.centrosCusto)); continue; }
      cands = cands.map(x => /^[A-Z]/.test(x) && /\d/.test(x.slice(1)) ? x[0] + x.slice(1).replace(/O/g, '0').replace(/[IL]/g, '1') : x);
      base.push(cands.find(formato) || cands.sort((a, b) => cands.filter(y => y === b).length - cands.filter(y => y === a).length)[0]);
    }
    return { base: base.join('_'), sufixos: [...new Set(sufixos)], linhas: linhas.length };
  }

  // A taxonomia é fixa (blocos separados por "_"); o OCR troca "_" por espaço.
  function corrigirTaxonomia(t) {
    const s = String(t || '').trim().replace(/[\s\-—–]+/g, '_').replace(/_+/g, '_');
    return /^\d{8}_\d+_MTC_/i.test(s) ? s.toUpperCase() : String(t || '').trim();
  }

  // O OCR costuma ler "@" como "(Q", "(D" ou "©" e separar pontos com espaço.
  function corrigirEmail(e) {
    let s = String(e || '').replace(/\s+/g, '');
    const dominio = '(?=(?:' + K.DOMINIOS_CORPORATIVOS.join('|') + ')[\\w.-]*\\.com)';
    s = s.replace(/[(\[{][A-Za-z©]?@/, '@');
    if (!s.includes('@')) s = s.replace(new RegExp('[(\\[{][A-Za-z©]?' + dominio, 'i'), '@');
    if (!s.includes('@')) s = s.replace(new RegExp('©?' + dominio, 'i'), '@');
    return s;
  }

  function secaoDe(texto) {
    const k = semEspaco(texto);
    if (/1geral/.test(k)) return 'geral';
    if (/2publicosegmento/.test(k)) return 'segmento';
    if (/3comunicacao/.test(k)) return 'comunicacao';
    if (/^comentarios$/.test(k)) return 'comentarios';
    return null;
  }

  function lerComentarios(blocos) {
    const texto = blocos.join('\n');
    const partes = texto.split(/(?=Comentado por )/i).map(s => s.trim()).filter(Boolean);
    return partes.map(p => {
      const m = p.match(/^Comentado por\s+(.+?)\s*(?:\(([^)]*)\))?\s*[-–]\s*(\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2})/i);
      return { author: m ? m[1].trim() : 'Não identificado', date: m ? m[3] : 'Não identificada', text: m ? p.slice(m[0].length).trim() : p };
    });
  }

  // O comentário do DBM/Data Cloud traz o nome da entrada (segmento) e detalhes de entrega.
  function lerSegmento(comentarios) {
    const seg = {};
    for (const c of comentarios) {
      const t = c.text.replace(/\s+/g, ' ');
      const e = t.match(/Entrada:?\s*(\d{8}[\s_]+\d+[\s_]+MTC[\s_][A-Z0-9_\s]+?)(?=\s+(?:Pasta|Total|Pontos|Contract|Demais)\b|$)/i);
      const col = t.match(/Pontos de contato:?\s*(.+?)(?=\s+Ap[oó]s a autoriza|\s+Lembrete|$)/i);
      if (col) seg.columns = col[1].replace(/^[-–\s]+/, '').trim();
      if (e) seg.entry = corrigirTaxonomia(e[1]);
      const p = t.match(/Pasta de entrada:?\s*([^\s].*?)(?=\s+(?:Total|Pontos|Contract|Demais|Ap[oó]s)\b|$)/i);
      if (p) seg.folder = p[1].trim();
      const n = t.match(/Total de registros?(?: ativados)?:?\s*([\d.]+)/i);
      if (n) seg.total = n[1];
      const a = t.match(/(atualizado\s+diariamente[^.]*\.)/i);
      if (a) seg.updateRule = a[1].trim();
      const d = t.match(/at[eé]\s+(\d{2}\/\d{2}\/\d{4})/i);
      if (d) seg.deadline = d[1];
      const pub = t.match(/publica[cç][aã]o leva[^.]*\./i);
      if (pub) seg.publishTime = pub[0];
      if (seg.entry) seg.sourceComment = c.author + ' · ' + c.date;
    }
    return seg;
  }

  // Menor confiança entre as células lidas por OCR (null quando nada veio do OCR).
  function menorConf(atual, confs) {
    const v = (confs || []).filter(c => typeof c === 'number');
    if (!v.length) return atual == null ? null : atual;
    return Math.min(atual == null ? 100 : atual, ...v);
  }

  function mapear(res, opcoes) {
    opcoes = opcoes || {};
    const pares = [], blocosComentario = [], filtros = [];
    let secao = null;
    for (const l of res.linhas) {
      const nao = l.textos.filter(Boolean);
      if (!nao.length) continue;
      // Continuação da célula que começou no fim da página anterior.
      if (l.quebra === 'inicio' && pares.length && l.textos.length >= 2 && !l.textos[0]) {
        const ant = pares[pares.length - 1];
        ant.valor = (ant.valor + '\n' + l.textos.slice(1).join(' ')).trim();
        ant.conf = menorConf(ant.conf, (l.confs || []).slice(1));
        ant.cortada = ant.cortada || l.cortada;
        continue;
      }
      const s = secaoDe(nao.join(' '));
      if (s) { secao = s; continue; }
      if (secao === 'comentarios' || /^Comentado por /i.test(nao[0])) { secao = 'comentarios'; blocosComentario.push(l.textos.join(' ')); continue; }
      if (l.textos.length >= 2) {
        const rotulo = l.textos[0], valor = l.textos.slice(1).join(' ').trim();
        if (!rotulo || /^[.\-—\s]*$/.test(rotulo)) continue;
        pares.push({ rotulo, valor, pagina: l.pagina, secao, cortada: !!l.cortada, conf: menorConf(null, (l.confs || []).slice(1)) });
      }
    }

    const values = {}, sources = {}, usados = new Set();
    const achar = (rotulos) => {
      for (const r of rotulos) { // 1º: igualdade exata após normalizar (evita "Objetivo" × "Objetivo Detalhado")
        const i = pares.findIndex((p, k) => !usados.has(k) && norm(p.rotulo) === norm(r));
        if (i >= 0) return i;
      }
      let melhor = -1, nota = 0.82; // 2º: semelhança, para tolerar erros do OCR
      for (const r of rotulos) pares.forEach((p, k) => { if (usados.has(k)) return; const s = semelhanca(p.rotulo, r); if (s > nota) { nota = s; melhor = k; } });
      return melhor;
    };
    for (const [campo, rotulos] of Object.entries(ROTULOS)) {
      const i = achar(rotulos);
      if (i < 0) continue;
      usados.add(i);
      let v = pares[i].valor;
      if (/31\/12\/1969/.test(v)) v = ''; // data "vazia" do Hike (epoch)
      if (/^Especificar\s*:/i.test(v)) v = ''; // texto-modelo do formulário, não preenchido
      if (v) {
        values[campo] = v;
        const conf = pares[i].conf;
        sources[campo] = { page: pares[i].pagina, snippet: pares[i].rotulo + ': ' + v.slice(0, 140), cortado: pares[i].cortada || undefined,
          confianca: conf != null ? conf : undefined, conferir: conf != null && conf < CFG.confiancaMin ? true : undefined };
      }
    }
    const cortados = Object.entries(sources).filter(([, f]) => f.cortado).map(([k]) => k);

    if (values.number) values.number = values.number.replace(/\D/g, '');
    if (values.cost) values.cost = aproximar(values.cost, opcoes.centrosCusto);
    let sufixosTax = [];
    if (values.taxonomy) {
      const m = String(values.created || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
      const tx = corrigirTaxonomias(values.taxonomy, { data: m ? m[3] + m[2] + m[1] : '', numero: values.number, centroCusto: values.cost, centrosCusto: opcoes.centrosCusto });
      if (tx) { values.taxonomy = tx.base + (tx.sufixos.length === 1 ? '_' + tx.sufixos[0] : ''); sufixosTax = tx.sufixos; if (tx.linhas > 1) values.taxonomyCount = tx.linhas; }
      else values.taxonomy = corrigirTaxonomia(values.taxonomy);
    }
    if (values.strategyEmail) values.strategyEmail = corrigirEmail(values.strategyEmail);


    // Comunicações por canal
    const copies = {}, outrosCanais = [];
    for (const [canal, rotulo] of CANAIS) {
      const i = achar([rotulo]);
      if (i >= 0) { usados.add(i); if (pares[i].valor && !/^Especificar\s*:/i.test(pares[i].valor)) { copies[canal] = pares[i].valor; sources['copy_' + canal] = { page: pares[i].pagina, snippet: rotulo, cortado: pares[i].cortada || undefined }; if (pares[i].cortada) cortados.push('copy_' + canal); } }
    }
    // "Comunicações - Outros" costuma trazer instruções (filtros, exclusões), não um canal.
    const iOutros = achar(['Comunicações - Outros']);
    if (iOutros >= 0) { usados.add(iOutros); if (pares[iOutros].valor) values.otherInstructions = pares[iOutros].valor; }
    for (const rotulo of OUTROS_CANAIS) {
      const i = achar([rotulo]);
      if (i >= 0) { usados.add(i); if (pares[i].valor) outrosCanais.push(rotulo.replace('Comunicações - ', '')); }
    }

    // Canais: comunicações preenchidas + escolha declarada + sufixo da taxonomia
    const canais = new Set(Object.keys(copies));
    const escolha = values.communicationChoice || '';
    [['SMS', /\bSMS\b/i], ['RCS', /\bRCS\b/i], ['E-mail', /e-?mail/i], ['Push', /\bpush\b/i], ['WhatsApp', /whats\s?app/i], ['WibPush', /wib\s?push/i]]
      .forEach(([c, re]) => { if (re.test(escolha)) canais.add(c); });
    const CANAL_SUF = K.CANAL_DO_SUFIXO;
    const suf = CANAL_SUF[String(values.taxonomy || '').split('_').pop()];
    if (suf) canais.add(suf);
    sufixosTax.forEach(x => canais.add(CANAL_SUF[x]));
    values.channels = [...canais];
    values.channel = suf || values.channels[0] || '';
    if (values.channel && copies[values.channel]) values.copy = copies[values.channel];

    const url = Object.values(copies).join(' ').match(/https?:\/\/[^\s<>"']+/i);
    if (!values.communicationLink && url) values.communicationLink = url[0].replace(/[),.;]+$/, '');

    // Filtros do segmento que não viraram campo próprio
    pares.forEach((p, k) => { if (!usados.has(k) && p.secao === 'segmento' && p.valor) filtros.push(p.rotulo + ': ' + p.valor); });
    const resumo = [values.segmentBase && 'Base: ' + values.segmentBase, values.platform && 'Plataforma: ' + values.platform,
      values.regionals && 'Regionais: ' + values.regionals, values.personType && 'Tipo pessoa: ' + values.personType, ...filtros,
      values.excludedGroups && 'Grupos excluídos: ' + values.excludedGroups].filter(Boolean);
    if (resumo.length) values.segmentDetails = resumo.join('\n');

    if (['created', 'updatedAt', 'start', 'end'].some(k => /\b21:00(:00)?\b/.test(values[k] || '')))
      values.dateTimezoneWarning = 'Datas com horário 21:00 no PDF: o Hike costuma gravar meia-noite UTC e exibir em horário de Brasília (o dia pretendido pode ser o seguinte). Confirmar com o solicitante.';

    const comments = lerComentarios(blocosComentario);
    const segment = lerSegmento(comments);
    // Transparência: pares rótulo | valor que nenhum campo do app usou (com valor e fora do texto-modelo do Hike).
    const naoReconhecidos = pares.filter((p, k) => !usados.has(k) && p.valor && !/^Especificar\s*:/i.test(p.valor) && !/31\/12\/1969/.test(p.valor) && !/^Comunica[cç][oõ]es\s*-/i.test(p.rotulo))
      .map(p => ({ rotulo: p.rotulo, valor: p.valor, pagina: p.pagina, confianca: p.conf != null ? p.conf : undefined }));
    const baixaConfianca = Object.entries(sources).filter(([, f]) => f.conferir).map(([k]) => k);
    return { values, sources, comments, segment, copies, outrosCanais, cortados, naoReconhecidos, baixaConfianca, modo: res.modo, pares };
  }

  global.HikeExtrator = { extrair, mapear, corrigirTaxonomia, corrigirTaxonomias, aproximar, _interno: { celulasDaPagina, norm, semelhanca } };
})(typeof window !== 'undefined' ? window : globalThis);
