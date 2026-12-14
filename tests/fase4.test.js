// Fase 4: escape automático no HTML e contraste AA dos tokens de texto.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
require('./carregar');
const { html, cru, esc } = globalThis.JKHtml;

test('html``: escapa <, >, aspas e & nos valores', () => {
  const v = '<script>alert("x")</script> & \'y\'';
  const h = String(html`<p title="${v}">${v}</p>`);
  assert.equal(h, '<p title="&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;">&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;</p>');
  assert.doesNotMatch(h, /<script>/);
});

test('html``: fragmentos seguros, listas e valores vazios', () => {
  const itens = ['a<b', 'c&d'].map(t => html`<li>${t}</li>`);
  assert.equal(String(html`<ul>${itens}</ul>`), '<ul><li>a&lt;b</li><li>c&amp;d</li></ul>');
  assert.equal(String(html`<p>${cru('<b>ok</b>')}${null}${undefined}${false}${0}</p>`), '<p><b>ok</b>0</p>');
  assert.equal(esc('"&\''), '&quot;&amp;&#39;');
});

// Contraste WCAG 2.1 dos tokens de texto sobre os fundos, nos dois temas.
const css = fs.readFileSync(path.join(__dirname, '..', 'app.css'), 'utf8');
const bloco = (sel) => { const i = css.indexOf(sel + ' {'); return css.slice(i, css.indexOf('}', i)); };
const tokens = (b) => Object.fromEntries([...b.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map(m => [m[1], m[2]]));
const lum = (h) => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const razao = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

for (const [nome, sel] of [['claro', ':root'], ['escuro', '[data-theme="dark"]']]) {
  test('contraste AA (4,5:1) no tema ' + nome, () => {
    const t = tokens(bloco(sel));
    const fundos = ['bg', 'surface', 'sunken'];
    for (const f of ['ink', 'ink-2', 'ink-3', 'petrol', 'done', 'warn', 'danger']) {
      for (const b of fundos) assert.ok(razao(t[f], t[b]) >= 4.5, nome + ': --' + f + ' sobre --' + b + ' = ' + razao(t[f], t[b]).toFixed(2));
    }
    // texto pequeno sobre os fundos suaves (tags, avisos)
    for (const [f, b] of [['ink-3', 'warn-soft'], ['ink-3', 'danger-soft'], ['ink-3', 'petrol-soft'], ['warn', 'warn-soft'], ['danger', 'danger-soft'], ['done', 'done-soft']])
      assert.ok(razao(t[f], t[b]) >= 4.5, nome + ': --' + f + ' sobre --' + b + ' = ' + razao(t[f], t[b]).toFixed(2));
    assert.ok(razao(t['btn-ink'], t.btn) >= 4.5);
  });
}
