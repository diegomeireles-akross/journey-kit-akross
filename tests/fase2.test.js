// Fase 2: resumo da OS e reimportação com diff.
const test = require('node:test');
const assert = require('node:assert/strict');
const { C, osFicticia } = require('./carregar');
const D = globalThis.JKDados, S = globalThis.JKResumo;

function osCompleta() {
  const o = osFicticia({ channels: ['SMS', 'RCS'], stage: 'Campanha em Desenvolvimento', start: '21/12/2026', end: '31/12/2026', recurrence: 'Diário',
    requester: 'Pessoa Solicitante', strategyEmail: 'pessoa@claro.com.br',
    copies: { SMS: { texto: 'Promoção: acesse https://exemplo.com.br/a' }, RCS: { texto: 'Olá <b>&</b> "você"', botao: 'Ver', url: 'https://exemplo.com.br/r' } },
    segment: { entry: '20260105_100001_MTC_A10_REN_A97_PRE_PRE_10MZBR1S13', total: '372.362' },
    events: [{ type: 'OS criada pelo PDF', detail: 'os.pdf', at: '2026-12-01T13:00:00Z' }] });
  D.migrarOS(o);
  const b = o.taxonomy;
  o.copiados = { de_disparo: { valor: b + '_DISPARO', em: '2026-12-02T13:00:00Z' } };
  o.checks = { '0_0': { done: true, at: '2026-12-03T13:00:00Z', note: 'conferido com o PDF' }, canal_SMS_0: { done: true, at: '2026-12-03T14:00:00Z' } };
  return o;
}

test('resumo: Markdown com identificação, nomes copiados, queries, copy validada, checklist e histórico', () => {
  const md = S.markdown(osCompleta(), '2026-12-14T13:00:00Z');
  assert.match(md, /^# Resumo da OS 100001 · Campanha Sintética/);
  assert.match(md, /- \*\*Taxonomia base:\*\* `20260105_100001_MTC_A10_REN_A97_PRE_PRE_10MZBR1S13`/);
  assert.match(md, /- \[x\] Data Extension de disparo: `20260105_100001_MTC_A10_REN_A97_PRE_PRE_10MZBR1S13_DISPARO` · copiado em/);
  assert.match(md, /- \[ \] Data Extension de histórico:/);
  assert.match(md, /```sql\nSELECT\n {4}DE1\.SubscriberKey/);
  assert.match(md, /### SMS \(nativo\)[\s\S]*Erro: Tem acento ou cedilha/);
  assert.match(md, /### Briefing e pré-requisitos \(\d+\/\d+\)/);
  assert.match(md, /- \[x\] Segmento localizado[^\n]*verificado pelo sistema · Evidência: Segmento: 20260105\\_100001/);
  assert.match(md, /Nota: conferido com o PDF/);
  assert.match(md, /## Histórico\n\n- \d{2}\/12\/2026 \d{2}:\d{2} · OS criada pelo PDF: os\.pdf/);
});

test('resumo: não inclui nomes de pessoas nem e-mails pessoais', () => {
  const md = S.markdown(osCompleta());
  assert.doesNotMatch(md, /Pessoa Solicitante|pessoa@claro/);
  // Sem nada com cara de chave ou token (o app não guarda credenciais).
  assert.doesNotMatch(md, /[A-Za-z0-9+/]{32,}={0,2}/);
});

test('resumo: HTML escapa o conteúdo (sem tags vindas da copy)', () => {
  const html = S.paraHTML(S.markdown(osCompleta()));
  assert.doesNotMatch(html, /<b>&<\/b>/);
  assert.match(html, /Olá &lt;b&gt;&amp;&lt;\/b&gt; &quot;você&quot;/);
  assert.match(html, /<pre><code>SELECT/);
  assert.match(html, /<li class="feito"><span class="caixa" aria-hidden="true">☑<\/span>/);
  assert.equal((html.match(/<ul>/g) || []).length, (html.match(/<\/ul>/g) || []).length);
});

test('reimportação: diff marca vazios e lidos do PDF; preserva edições manuais', () => {
  const o = osFicticia({ title: 'Título editado', cost: '', end: '30/12/2026', recurrence: 'Diário',
    sources: { title: { page: 1 }, end: { page: 1 }, recurrence: { page: 1 } }, editados: { title: true } });
  const d = D.diffReimportacao(o, { title: 'Título do PDF', cost: '10MZBR1S13', end: '31/12/2026', recurrence: 'Diário', start: '' });
  const por = Object.fromEntries(d.map(l => [l.campo, l]));
  assert.deepEqual(Object.keys(por).sort(), ['cost', 'end', 'title']);
  assert.equal(por.title.marcado, false);
  assert.equal(por.title.editado, true);
  assert.equal(por.cost.marcado, true);
  assert.equal(por.end.marcado, true);
});

test('reimportação: campo sem origem no PDF e já preenchido fica desmarcado', () => {
  const d = D.diffReimportacao(osFicticia({ title: 'Digitado na OS em branco' }), { title: 'Do PDF' });
  assert.equal(d[0].marcado, false);
});
