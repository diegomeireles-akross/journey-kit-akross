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

## Taxonomias e queries

`geradores.js` gera, a partir da taxonomia base da OS, os nomes de cada peça na ordem de construção
(DEs, atividades SQL e automação; jornada, teste e atividades por canal; callbacks e nova versão) e,
a partir do **nome da segmentação de origem** (Data Cloud), as queries das DEs de disparo e de histórico.
A query de disparo segue o modelo do manual: prefixo `ent.`, `NBP_ADS_FLAG = 1`, filtro de contato por canal,
quarentena (padrão de 7 dias) e `TOP` sugerido de 25% para bases acima de 500 mil registros.

Cada nome e cada query tem um botão **Copiar**. Ao copiar (pelo botão ou com Ctrl+C no campo), a etapa ganha o ✓ verde,
com data e hora. Se o texto mudar depois (taxonomia, canais, TOP…), o check daquela etapa cai sozinho.
A OS é salva automaticamente na primeira cópia.

## Bibliotecas (CDN)

- PDF.js 3.11.174 (cdnjs)
- Tesseract.js 5 (jsDelivr), que baixa o modelo de português no primeiro uso

Para usar cópias locais, defina `window.JK_LIBS` antes de carregar `hike-extrator.js`
(`pdfWorker` e `tesseract: { workerPath, corePath, langPath }`).

## Dados e LGPD

As OS trazem nomes e e-mails de colaboradores e, às vezes, telefones da seed list. O app processa tudo localmente,
não guarda as imagens das páginas e não envia dados a terceiros. Não versione PDFs de OS ou backups JSON neste repositório.
