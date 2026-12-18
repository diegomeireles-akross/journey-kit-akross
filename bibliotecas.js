/*
 * Carregamento das bibliotecas de terceiros a partir de ./vendor, sob demanda.
 *
 * Nada é buscado fora do app: pdf.js, Tesseract.js (worker, núcleo wasm e modelo "por")
 * e PptxGenJS estão em ./vendor como scripts clássicos. Isso funciona aberto por file://
 * e publicado como página estática, sem nenhuma requisição externa.
 *
 * Por file://, o navegador bloqueia fetch e Worker de arquivos locais. Por isso:
 *  - o pdf.js roda com o "fake worker" (pdf.worker.min.js carregado como script);
 *  - o worker do Tesseract é um Blob montado aqui com o núcleo, um atalho de fetch para o
 *    modelo de português embutido e o código do worker, tudo num único arquivo.
 *
 * Expõe window.JK_LIBS, lido pelo hike-extrator.js. Para trocar versões: tools/atualizar-vendor.js.
 */
(function (global) {
  'use strict';

  const BASE = 'vendor/';
  const GRUPOS = {
    pdf: ['pdf.min.js', 'pdf.worker.min.js'],
    ocr: ['tesseract.min.js', 'tesseract-core.js', 'tesseract-worker.js', 'por-traineddata.js'],
    pptx: ['pptxgen.bundle.js'],
  };
  const carregados = {};

  function script(arquivo) {
    if (!carregados[arquivo]) {
      carregados[arquivo] = new Promise((ok, falha) => {
        const s = document.createElement('script');
        s.src = BASE + arquivo;
        s.onload = () => ok();
        s.onerror = () => { delete carregados[arquivo]; falha(new Error('não foi possível carregar ' + BASE + arquivo + ' (confira se a pasta vendor está junto do index.html)')); };
        document.head.appendChild(s);
      });
    }
    return carregados[arquivo];
  }

  async function carregar(grupo) {
    for (const a of GRUPOS[grupo]) await script(a); // em ordem: o pdf.js precisa existir antes do worker
  }

  // O worker do Tesseract busca "<langPath>/por.traineddata.gz" com fetch; o atalho responde com o modelo embutido.
  let urlWorker = null;
  function montarWorker() {
    if (urlWorker) return urlWorker;
    const E = global.JK_EMBUTIDO || {};
    if (!E['tesseract-core'] || !E['tesseract-worker'] || !E['por-traineddata']) throw new Error('arquivos do OCR incompletos em ./vendor');
    const atalho = 'self.__JK_POR=' + JSON.stringify(E['por-traineddata']) + ';(function(){var f=self.fetch;self.fetch=function(u){' +
      'if(String(u).indexOf("jk-embutido:")===0){var b=atob(self.__JK_POR),a=new Uint8Array(b.length);for(var i=0;i<b.length;i++)a[i]=b.charCodeAt(i);' +
      'return Promise.resolve(new Response(a));}return f.apply(self,arguments);};})();\n';
    urlWorker = URL.createObjectURL(new Blob([E['tesseract-core'], '\n;\n', atalho, E['tesseract-worker']], { type: 'text/javascript' }));
    return urlWorker;
  }

  global.JK_LIBS = Object.assign({
    carregar,
    pdfWorker: BASE + 'pdf.worker.min.js',
    async tesseract() {
      await carregar('ocr');
      return { workerPath: montarWorker(), workerBlobURL: false, langPath: 'jk-embutido:', cacheMethod: 'none', gzip: true };
    },
  }, global.JK_LIBS || {});
})(window);
