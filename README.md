# Journey Kit Akross

App web para construir jornadas no Salesforce Marketing Cloud (Claro / Martech) a partir da OS do Hike:
lê o PDF do Briefing Unificado, diagnostica o que falta, gera as taxonomias de cada peça e acompanha as etapas
de construção, teste e ativação.

## Como usar

Abra o `index.html` no navegador (Chrome ou Edge). Não há servidor nem instalação.
Os dados ficam no armazenamento local do navegador: use **Exportar JSON** para fazer backup.

## Leitura do PDF do Hike

O extrator fica em `hike-extrator.js` e roda inteiro no navegador. O PDF não é enviado a nenhum serviço.

1. Renderiza cada página e detecta a grade da tabela do Briefing Unificado (linhas horizontais e bordas verticais).
2. Recorta cada célula (rótulo | valor).
3. Lê o texto da célula:
   - pela **camada de texto** do PDF, quando existe (PDF salvo pelo "Salvar como PDF" do Chrome), que é exato e rápido;
   - por **OCR em português** (Tesseract.js) restrito à célula, quando o PDF não tem texto ("Microsoft Print to PDF"),
     o que leva ~35 s por OS.
4. Casa os rótulos com os campos conhecidos do Hike, recompõe a taxonomia (o OCR troca `_` por espaço),
   corrige e-mails lidos com erro e extrai do comentário do DBM o segmento de entrada, a pasta, o volume e as colunas.

**Recomendação:** exporte a OS pelo Chrome (Imprimir → Salvar como PDF) para evitar o OCR.

## Bibliotecas (CDN)

- PDF.js 3.11.174 (cdnjs)
- Tesseract.js 5 (jsDelivr), que baixa o modelo de português no primeiro uso

Para usar cópias locais, defina `window.JK_LIBS` antes de carregar `hike-extrator.js`
(`pdfWorker` e `tesseract: { workerPath, corePath, langPath }`).

## Dados e LGPD

As OS trazem nomes e e-mails de colaboradores e, às vezes, telefones da seed list. O app processa tudo localmente,
não guarda as imagens das páginas e não envia dados a terceiros. Não versione PDFs de OS ou backups JSON neste repositório.
