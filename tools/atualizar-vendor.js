#!/usr/bin/env node
/*
 * Gera a pasta ./vendor a partir de um node_modules com as versões fixadas abaixo.
 *
 *   mkdir /tmp/libs && cd /tmp/libs && npm install pdfjs-dist@3.11.174 tesseract.js@5.1.1 \
 *     tesseract.js-core@5.1.1 @tesseract.js-data/por@1.0.0 pptxgenjs@3.12.0 \
 *     @fontsource/ibm-plex-sans@5.3.1 @fontsource/ibm-plex-mono@5.3.2
 *   node tools/atualizar-vendor.js /tmp/libs/node_modules
 *
 * Por que arquivos .js "embutidos": aberto por file://, o navegador bloqueia fetch, Worker e fontes
 * de arquivos locais. Scripts clássicos (<script src>) continuam permitidos; por isso o worker e o
 * núcleo do Tesseract, o modelo de português e as fontes viram strings/data URIs dentro de .js/.css.
 * O resultado não faz nenhuma requisição externa. Hashes e versões ficam em vendor/MANIFESTO.json.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const NM = process.argv[2];
if (!NM || !fs.existsSync(NM)) { console.error('Uso: node tools/atualizar-vendor.js <caminho/node_modules>'); process.exit(1); }
const DEST = path.join(__dirname, '..', 'vendor');
fs.mkdirSync(DEST, { recursive: true });

const VERSOES = {
  'pdfjs-dist': '3.11.174', 'tesseract.js': '5.1.1', 'tesseract.js-core': '5.1.1', '@tesseract.js-data/por': '1.0.0',
  pptxgenjs: '3.12.0', '@fontsource/ibm-plex-sans': '5.3.1', '@fontsource/ibm-plex-mono': '5.3.2',
};
for (const [pkg, v] of Object.entries(VERSOES)) {
  const real = JSON.parse(fs.readFileSync(path.join(NM, pkg, 'package.json'), 'utf8')).version;
  if (real !== v) { console.error(pkg + ': esperado ' + v + ', encontrado ' + real); process.exit(1); }
}

const ler = (rel, enc) => fs.readFileSync(path.join(NM, rel), enc);
const manifesto = { geradoEm: new Date().toISOString().slice(0, 10), versoes: VERSOES, arquivos: {} };
function gravar(nome, conteudo, origem) {
  fs.writeFileSync(path.join(DEST, nome), conteudo);
  manifesto.arquivos[nome] = { origem, sha384: 'sha384-' + crypto.createHash('sha384').update(conteudo).digest('base64'), bytes: Buffer.byteLength(conteudo) };
}
const embutir = (chave, valor) => 'window.JK_EMBUTIDO=window.JK_EMBUTIDO||{};window.JK_EMBUTIDO[' + JSON.stringify(chave) + ']=' + JSON.stringify(valor) + ';\n';

gravar('pdf.min.js', ler('pdfjs-dist/build/pdf.min.js'), 'pdfjs-dist/build/pdf.min.js');
// Carregado como script: o pdf.js usa o "fake worker" na thread principal (Worker por file:// é bloqueado).
gravar('pdf.worker.min.js', ler('pdfjs-dist/build/pdf.worker.min.js'), 'pdfjs-dist/build/pdf.worker.min.js');
gravar('tesseract.min.js', ler('tesseract.js/dist/tesseract.min.js'), 'tesseract.js/dist/tesseract.min.js');
gravar('tesseract-worker.js', embutir('tesseract-worker', ler('tesseract.js/dist/worker.min.js', 'utf8')), 'tesseract.js/dist/worker.min.js');
// Variante SIMD + LSTM (Chrome e Edge atuais); o OCR usa só o motor LSTM (oem 1).
gravar('tesseract-core.js', embutir('tesseract-core', ler('tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'utf8')), 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js');
gravar('por-traineddata.js', embutir('por-traineddata', ler('@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz').toString('base64')), '@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz');
gravar('pptxgen.bundle.js', ler('pptxgenjs/dist/pptxgen.bundle.js'), 'pptxgenjs/dist/pptxgen.bundle.js');

const fonte = (familia, pkg, peso) => {
  const f = pkg + '/files/' + pkg.split('/')[1] + '-latin-' + peso + '-normal.woff2';
  return '@font-face{font-family:"' + familia + '";font-style:normal;font-weight:' + peso + ';font-display:swap;src:url(data:font/woff2;base64,' + ler(f).toString('base64') + ') format("woff2");}\n';
};
gravar('fontes.css', '/* IBM Plex (SIL Open Font License 1.1), subconjunto latin, embutida para funcionar por file://. */\n' +
  [400, 500, 600, 700].map(p => fonte('IBM Plex Sans', '@fontsource/ibm-plex-sans', p)).join('') +
  [400, 500].map(p => fonte('IBM Plex Mono', '@fontsource/ibm-plex-mono', p)).join(''), '@fontsource/ibm-plex-sans, @fontsource/ibm-plex-mono');

fs.writeFileSync(path.join(DEST, 'MANIFESTO.json'), JSON.stringify(manifesto, null, 2) + '\n');
console.log('vendor/ atualizado:', Object.keys(manifesto.arquivos).join(', '));
