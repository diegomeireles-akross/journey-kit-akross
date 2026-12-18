/*
 * Resumo da OS para evidência (e-mail ao SMIT): Markdown copiável e HTML para impressão/PDF.
 * Funções puras (sem DOM), testadas no Node. Depende de JKConteudo, JKGeradores e JKRegras.
 * Não inclui credenciais (o app não guarda nenhuma) nem nomes de pessoas.
 */
(function (global) {
  'use strict';

  const C = global.JKConteudo, G = global.JKGeradores, R = global.JKRegras;
  const tem = (v) => String(v ?? '').trim().length > 0;
  const dataHora = (iso) => {
    const d = new Date(iso); if (isNaN(d)) return '';
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  };
  // Texto de uma linha em Markdown: sem quebras e sem caracteres que viram formatação.
  const linha = (v) => String(v ?? '').replace(/\s*\n\s*/g, ' ').replace(/([\\`*_[\]|])/g, '\\$1').trim();
  const codigo = (v) => '`' + String(v ?? '').replace(/`/g, "'") + '`';

  function markdown(o, agora) {
    const L = [];
    const b = G.base(o.taxonomy);
    const cs = o.channels || [];
    L.push('# Resumo da OS ' + linha(o.number || 'sem número') + (tem(o.title) ? ' · ' + linha(o.title) : ''), '');
    L.push('Gerado em ' + dataHora(agora || new Date().toISOString()) + ' pelo Akross Journey Kit' + (C.RULES_VERSION ? ' (regras ' + C.RULES_VERSION + ')' : '') + '.', '');

    L.push('## Identificação', '');
    const total = Number(String(o.segment.total || '').replace(/\D/g, ''));
    const top = R.topEfetivo(o);
    [['Hike', o.number], ['Título', o.title], ['Etapa', o.stage], ['Centro de custo', o.cost], ['Taxonomia base', b ? codigo(b) : ''],
      ['Canais', cs.map(c => c + ' (' + (R.tipoDe(o, c) === 'custom' ? 'Custom' : 'nativo') + ')').join(', ')],
      ['Vigência', (o.start || '?') + ' a ' + (o.end || '?')], ['Recorrência', o.recurrence],
      ['Segmento de entrada', o.segment.entry ? codigo(o.segment.entry) : ''], ['Registros no segmento', total ? total.toLocaleString('pt-BR') : ''],
      ['Volume por execução', top ? 'TOP ' + Number(top).toLocaleString('pt-BR') : (total ? 'base inteira' : '')], ['Quarentena', R.quarentenaEfetiva(o) + ' dias'],
      ['Briefing revisado', o.revisado ? dataHora(o.revisado) : 'não']]
      .filter(([, v]) => tem(v)).forEach(([k, v]) => L.push('- **' + k + ':** ' + (String(v).startsWith('`') ? v : linha(v))));
    L.push('');

    L.push('## Nomes', '');
    const nomes = R.nomesDaOS(o);
    if (!nomes.grupos.length) L.push('Sem taxonomia: não há nomes.', '');
    nomes.grupos.forEach(g => {
      L.push('### ' + linha(g.titulo) + (g.opcional ? ' (se usar)' : ''), '');
      g.itens.forEach(i => {
        const cp = R.marcado(o, i.id, i.valor) ? o.copiados[i.id] : null;
        L.push('- [' + (cp ? 'x' : ' ') + '] ' + linha(i.nome) + ': ' + codigo(i.valor) + (cp ? ' · copiado em ' + dataHora(cp.em) : ''));
      });
      L.push('');
    });

    L.push('## Queries', '');
    const q = R.queriesDaOS(o);
    const iq = R.itensQuery(o, q);
    if (!iq.length) L.push(q.avisos[0] ? linha(q.avisos[0]) : 'Sem segmento de entrada: queries não geradas.', '');
    iq.forEach(i => {
      const cp = R.marcado(o, i.id, i.valor) ? o.copiados[i.id] : null;
      L.push('### ' + linha(i.nome) + (cp ? ' · copiada em ' + dataHora(cp.em) : ''), '', '```sql', i.valor, '```', '');
    });
    q.avisos.filter(a => iq.length).forEach(a => L.push('- Aviso: ' + linha(a)));
    const qi = o.ia && o.ia.query && o.ia.query.dados;
    if (qi) {
      [['Query de disparo (Claude)', qi.disparo], ['Query de histórico (Claude)', qi.historico]].filter(([, x]) => x && x.sql).forEach(([nome, x]) => {
        L.push('', '### ' + nome + ' · ' + linha(x.target) + ' · ' + linha(x.acao), '', '```sql', x.sql, '```');
      });
      qi.filtros.forEach(f => L.push('- Filtro: ' + linha(f.regra)));
      L.push('');
    }
    if (iq.length && q.avisos.length) L.push('');

    L.push('## Copy por canal', '');
    if (!cs.length) L.push('Nenhum canal marcado.', '');
    cs.forEach(c => {
      L.push('### ' + c + ' (' + (R.tipoDe(o, c) === 'custom' ? 'Custom' : 'nativo') + ')', '');
      const v = o.copies[c] || {};
      const partes = (C.COPY[c] ? C.COPY[c].partes : [['texto', 'Texto']]).filter(([k]) => tem(v[k]));
      if (!partes.length) L.push('Sem texto.', '');
      partes.forEach(([k, rot]) => L.push('- **' + linha(rot) + ':** ' + linha(v[k])));
      if (partes.length) {
        const probs = R.problemasCopy(o, c);
        L.push('- **Validação:** ' + (probs.length ? probs.length + (probs.length > 1 ? ' apontamentos' : ' apontamento') : 'sem apontamentos'));
        probs.forEach(([t, msg]) => L.push('  - ' + (t === 'erro' ? 'Erro' : 'Aviso') + ': ' + linha(msg)));
        L.push('');
      }
    });

    L.push('## Checklist', '');
    const ver = R.verificarChecklist(o);
    R.itensChecklist(o).forEach(sec => {
      const feitos = sec.itens.filter(i => R.itemConcluido(o, i.id, ver)).length;
      L.push('### ' + linha(sec.titulo) + ' (' + feitos + '/' + sec.itens.length + ')', '');
      sec.itens.forEach(i => {
        const v = o.checks[i.id] || {}, st = R.situacaoItem(o, i.id, ver), a = ver[i.id];
        const marca = ['feito', 'sistema', 'na'].includes(st) ? 'x' : ' ';
        const quem = st === 'sistema' ? ' · verificado pelo sistema' : st === 'na' ? ' · não se aplica' : st === 'divergente' ? ' · divergência' : (v.done && v.at ? ' · ' + dataHora(v.at) : '');
        const prova = a && (st === 'sistema' || st === 'divergente' || v.contestado) ? ' · Evidência: ' + linha(a.evidencia.join(' ')) : '';
        L.push('- [' + marca + '] ' + (i.canal ? i.canal + ': ' : '') + linha(i.texto) + quem + (v.contestado ? ' · contestado' : '') + prova + (tem(v.note) ? ' · Nota: ' + linha(v.note) : ''));
      });
      L.push('');
    });

    L.push('## Histórico', '');
    if (!(o.events || []).length) L.push('Sem eventos.');
    (o.events || []).forEach(e => L.push('- ' + dataHora(e.at) + ' · ' + linha(e.type) + (tem(e.detail) ? ': ' + linha(e.detail) : '')));
    return L.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  // Converte o Markdown gerado acima (subconjunto conhecido) em HTML, escapando todo o texto.
  const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function inline(t) {
    let h = escHtml(t);
    h = h.replace(/`([^`]*)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    return h.replace(/\\([\\`*_[\]|])/g, '$1');
  }
  function paraHTML(md) {
    const out = [];
    const linhas = md.split('\n');
    let lista = 0, i = 0;
    const fechar = (ate) => { while (lista > ate) { out.push('</ul>'); lista--; } };
    while (i < linhas.length) {
      const l = linhas[i];
      if (l.startsWith('```')) {
        fechar(0); const bloco = []; i++;
        while (i < linhas.length && !linhas[i].startsWith('```')) bloco.push(linhas[i++]);
        out.push('<pre><code>' + escHtml(bloco.join('\n')) + '</code></pre>'); i++; continue;
      }
      const h = l.match(/^(#{1,3}) (.*)$/);
      const li = l.match(/^( *)- (?:\[( |x)\] )?(.*)$/);
      if (h) { fechar(0); out.push('<h' + h[1].length + '>' + inline(h[2]) + '</h' + h[1].length + '>'); }
      else if (li) {
        const nivel = li[1].length / 2 + 1;
        if (nivel > lista) { while (lista < nivel) { out.push('<ul>'); lista++; } } else fechar(nivel);
        out.push('<li' + (li[2] ? ' class="' + (li[2] === 'x' ? 'feito' : 'aberto') + '"' : '') + '>' + (li[2] ? '<span class="caixa" aria-hidden="true">' + (li[2] === 'x' ? '☑' : '☐') + '</span> ' : '') + inline(li[3]) + '</li>');
      } else if (l.trim()) { fechar(0); out.push('<p>' + inline(l) + '</p>'); }
      else fechar(0);
      i++;
    }
    fechar(0);
    return out.join('\n');
  }

  global.JKResumo = { markdown, paraHTML };
})(typeof window !== 'undefined' ? window : globalThis);
