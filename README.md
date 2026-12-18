# Akross Journey Kit

Ficha de construção de jornadas no Salesforce Marketing Cloud (Claro / Martech) a partir da OS do Hike.
Cada OS percorre sete passos: **Briefing → Nomes → Segmento e queries → Jornada → Canais → Checklist → Ativação**, mais o Histórico.

## Como usar

Abra o `index.html` no Chrome ou no Edge, direto do disco ou pela página publicada. Não há servidor, instalação nem build.
O app não faz nenhuma requisição para fora, nem para ler PDF por OCR (veja "Sem requisições externas"). A única exceção é opcional:
as análises do Claude, que chamam a API da Anthropic com a sua chave (veja "Claude no app").

1. **Importe o PDF da OS**: arraste o arquivo para a página ou use "Importar PDF do Hike". No Hike, prefira
   Imprimir › Salvar como PDF do Chrome, que mantém o texto e evita o OCR.
2. **Briefing**: o diagnóstico lista o que falta ou diverge, por gravidade (bloqueante, atenção, info), e cada item tem
   "Ir ao campo" ou "Abrir <passo>". O selo `p.N` mostra a página e o trecho de origem; em OCR, campos com confiança abaixo
   de 70% ganham a marca "conferir". No fim ficam os **campos do PDF não reconhecidos**, para não perder informação.
3. **Nomes**: os nomes de cada peça vêm na ordem de construção. Ao copiar, pelo botão ou com Ctrl+C, a etapa ganha o ✓.
4. **Segmento e queries**: informe o nome da segmentação de origem (vem preenchido quando o DBM o citou no comentário),
   escolha os campos da DE de disparo e copie as queries de disparo e de histórico. "Amostra aleatória (ORDER BY NEWID())"
   é opcional e fica desligada.
5. **Canais**: escolha o tipo de atividade (nativa ou Custom), valide a copy (limites, acentos, sintaxe e existência das variáveis;
   no SMS, codificação GSM-7 × UCS-2 e número de mensagens com variáveis estimadas), siga o passo a passo de configuração e copie
   os trechos obrigatórios do e-mail (tracking e footer).
6. **Checklist**: o sistema confere o que os dados da OS permitem, com evidência e botão Contestar; você vê primeiro as divergências
   e o que só você pode fazer. Detalhes e classificação de cada item em [`docs/CHECKLIST.md`](docs/CHECKLIST.md).
7. **Ativação**: confira a pré-checagem, anexe os prints dos testes e baixe o **Checklist de Ativação em PPT**. Os e-mails ao
   solicitante e ao SMIT e o agendamento da automação saem prontos para copiar.

**Exportar resumo** (no topo da OS) gera o documento de evidência para o SMIT: Markdown para copiar ou versão para imprimir/salvar
em PDF, com nomes copiados, queries, copy validada, checklist com datas e notas, e histórico. **Reimportar PDF** mostra o que mudou
campo a campo e preserva o que você editou à mão.

A tela inicial é a **sua fila**: cada OS aparece com o próximo passo concreto, separada entre "agir agora" e "aguardando outra
área", com ordenação por coluna, aviso de vigência vencida ou terminando e o filtro "Só em andamento". Excluir uma OS mostra
"Desfazer" por 8 segundos.

## Claude no app

Com a sua chave de API da Anthropic, o app pede ao Claude quatro análises. Sem chave, tudo o mais funciona como antes.

- **Ler a OS** (Briefing › Análise do Claude): lê o PDF inteiro, compara com o que o app extraiu e devolve resumo, campos a
  corrigir (com "Aplicar"), copy encontrada (com "Usar como copy"), regras escondidas na descrição, contradições e perguntas.
- **Montar a query** (Segmento e queries › Query com o Claude): para segmentos fora do padrão. Use o nome real da DE de entrada,
  as colunas com tipos copiadas da aba Fields e, se quiser, uma amostra mascarada. O Claude devolve as queries de disparo e
  histórico (copiáveis, com ✓), os campos e tipos das DEs, os filtros e o que confirmar. O app confere a resposta: apelidos fora
  da lista de campos, Decimal 38 na DE de destino, falta de chave primária e comandos que não são SELECT.
- **Desenhar a jornada** (passo Jornada): entrada, automação, splits, envios e saídas desenhados, com passo a passo e riscos.
  Sem o Claude, o passo mostra um rascunho a partir dos canais da OS.
- **Perguntar ao Claude** (topo da OS): conversa que já conhece a OS, os nomes, a query e as regras do processo.

Configuração: botão **Claude** na barra lateral. Cole a chave (crie no Console da Anthropic, de preferência num workspace com
limite de gasto) e escolha o modelo; o padrão é Sonnet 5.5. A chave fica só no `localStorage` deste navegador, em
`akross_claude`: não entra em backup, resumo, código nem repositório. Se ela vazar, revogue no Console e crie outra.

Custo: cada análise mostra o modelo, o tempo e o custo estimado, e a barra lateral soma o gasto do mês neste navegador. As regras e
o PDF vão com cache de prompt, então perguntas seguidas sobre a mesma OS custam menos. Os resultados ficam salvos na OS e só são
refeitos quando você pede.

O que vai para a API: os dados da OS, o PDF (só quando você pede a leitura e ele está aberto nesta aba) e o que você colar nos
campos. Não cole dados reais de clientes: mascare telefones e ids. As regras que o Claude segue estão em `conhecimento.js`.

## Dados, backup e várias abas

Os dados ficam no armazenamento local do navegador (`akross_jornadas_v1`, com `schemaVersion`; a migração é automática e
idempotente). A digitação grava em ~400 ms e a gravação é forçada ao sair da página. Se o navegador recusar a gravação, um aviso
fixo oferece "Baixar backup agora".

- **Backup**: baixa o JSON. Avisa que o arquivo tem nomes e e-mails (LGPD), oferece a versão **sem dados pessoais** e a
  **cifragem com senha** (AES-GCM + PBKDF2, no navegador). A barra lateral mostra há quantos dias foi o último backup completo
  e destaca depois de 7 dias.
- **Restaurar**: baixa antes uma cópia do estado atual e oferece **Mesclar** (por OS; fica a atualizada mais recentemente) ou
  **Substituir**. Backups antigos, de antes do `schemaVersion`, restauram normalmente.
- **Limpar**: apaga OS encerradas sem atualização há mais de N dias, mostrando a lista e baixando um backup antes.
- **Várias abas**: quando outra aba grava, aparece um aviso para recarregar. As gravações mesclam por OS e não sobrescrevem uma
  OS alterada na outra aba sem você escolher.

## Arquivos

| Arquivo | O que faz |
|---|---|
| `index.html` | Estrutura da página e Content-Security-Policy |
| `app.css` | Visual (tema claro e escuro, contraste AA) |
| `tema.js` | Aplica o tema salvo ou o do sistema antes de desenhar a página |
| `canais.js` | **Fonte única** de canais, ordem, sufixos e domínios corporativos |
| `html.js` | Modelo de HTML com escape automático (`html\`…\``) |
| `bibliotecas.js` | Carrega pdf.js, Tesseract.js e PptxGenJS de `./vendor`, sob demanda |
| `hike-extrator.js` | Leitura do PDF da OS (camada de texto ou OCR por célula, tudo local) |
| `geradores.js` | Taxonomias, catálogo de campos da query e geração das queries |
| `conteudo.local.js` | Opcional, fora do repositório: sobrescreve o bloco `CONFIG` |
| `conteudo.js` | **Conteúdo editável**: `CONFIG` com valores internos, etapas do Hike, campos do briefing, checklist, regras de copy e `RULES_VERSION` |
| `regras.js` | Regras puras: checklist, validação de copy (inclui SMS), campos e queries da OS |
| `dados.js` | Migração, gravação entre abas, mescla, anonimização, cifragem do backup e diff da reimportação |
| `resumo.js` | Resumo da OS em Markdown e HTML para impressão |
| `conhecimento.js` | Regras do processo que vão em todo pedido ao Claude (edite quando o processo mudar) |
| `ia.js` | Claude no app: pedidos, leitura e conferência das respostas, custo e chamada à API |
| `app.js` | Interface, rotas e estado |
| `vendor/` | Bibliotecas e fontes de terceiros (versões, hashes e licenças em `MANIFESTO.json` e `LICENCAS.md`) |
| `tools/atualizar-vendor.js` | Regera `./vendor` a partir de versões fixadas |
| `tests/` | Testes em Node (`node:test`), com fixtures sintéticas |

## Testes

```
npm test
```

Não há dependências: os testes usam só `node:test` e `node:assert` (Node 18 ou mais novo). Eles carregam os mesmos scripts do
navegador no Node e cobrem taxonomias, queries, campos, regras de copy, `mapear()` do extrator com fixtures sintéticas, migração,
gravação entre abas, backup, resumo, contraste dos tokens de cor e o escape do HTML. O GitHub Actions roda `npm test` a cada push.

## Sem requisições externas

Fora a API do Claude (só com chave configurada e só quando você pede uma análise), tudo vem de `./vendor`: pdf.js, Tesseract.js com o núcleo WebAssembly e o modelo de português, PptxGenJS e as fontes IBM Plex.
Aberto por `file://`, o navegador bloqueia `fetch`, `Worker` e fontes de arquivos locais; por isso o worker e o núcleo do OCR, o
modelo `por` e as fontes estão embutidos em arquivos `.js` e `.css`, que o navegador aceita. A CSP do `index.html` só permite
scripts do próprio app (`'self'`), workers `blob:` e WebAssembly.

Para conferir:

1. Abra o DevTools (F12) na aba **Network**, marque **Disable cache** e recarregue.
2. Importe um PDF com camada de texto e outro escaneado (OCR), gere o PPT e baixe um backup.
3. Filtre por `-file: -blob: -data:` (ou ordene pela coluna Domain): não deve aparecer nenhuma linha `http`/`https`, salvo
   `api.anthropic.com` quando você pediu uma análise do Claude.
4. Na aba **Console**, não deve haver erros de "Content Security Policy".

O único erro esperado no console é `conteudo.local.js` não encontrado, quando o arquivo opcional não existe.

## Atualizar as bibliotecas em `./vendor`

Versões atuais: pdfjs-dist 3.11.174, tesseract.js 5.1.1, tesseract.js-core 5.1.1, @tesseract.js-data/por 1.0.0 (4.0.0_best_int),
pptxgenjs 3.12.0, @fontsource/ibm-plex-sans 5.3.1 e @fontsource/ibm-plex-mono 5.3.2. Os hashes SHA-384 de cada arquivo gerado
ficam em `vendor/MANIFESTO.json`.

```
mkdir /tmp/libs && cd /tmp/libs
npm install pdfjs-dist@3.11.174 tesseract.js@5.1.1 tesseract.js-core@5.1.1 @tesseract.js-data/por@1.0.0 \
  pptxgenjs@3.12.0 @fontsource/ibm-plex-sans@5.3.1 @fontsource/ibm-plex-mono@5.3.2
cd -
node tools/atualizar-vendor.js /tmp/libs/node_modules
```

Para mudar uma versão, ajuste o `npm install` e o objeto `VERSOES` em `tools/atualizar-vendor.js`, rode de novo, confira a
importação por texto e por OCR e registre a mudança no `CHANGELOG.md`.

## Campos da DE de disparo

O catálogo em `geradores.js` vem do manual (query modelo e tabela da DE), do guia de criação de DEs e dos vídeos de treinamento.

- **Obrigatórios** (sempre na query): `SubscriberKey`, `NBP_ADS_FLAG AS Flag_Superabordagem` e `GETDATE() AS Data_Entrada`.
- **Padrão** (marcados quando a OS usa o canal, porque o CDP só entrega a coluna de canais pedidos no Hike):
  `FirstName`, `EmailAddress`, `FormattedE164PhoneNumber`, `Operadora_SMS`, `RCS_Available_Flag AS RCS_Communication`,
  `Contract_Id_Minha_Claro_Movel AS Phone_PUSH`, `Optin_MCM`, `Wibpush_Enabled_Flag` e `Razao_Social` (para pessoa jurídica).
- **Opcionais**: `LastName`, `Optin_MCR`, perfil (`Age_numeric`, `GenderId`, `City_Mobile`, `UF_Mobile`, `CountryId`, `Platform_Code`)
  e os exemplos de personalização do manual. Qualquer outra coluna pode ser adicionada à mão.

Os selos "entregue" e "não listado" cruzam cada campo com as colunas que o DBM citou no comentário da OS.

## Leitura do PDF

O extrator lê página a página: detecta a grade da tabela do Briefing Unificado, recorta cada célula e lê o texto pela camada de
texto do PDF ou, sem ela, por OCR em português restrito à célula, com até 3 leitores em paralelo (cerca de 30 s por OS de
3 páginas). Ele recompõe a taxonomia, corrige e-mails lidos com erro, extrai do comentário do DBM o segmento de entrada, a pasta,
o volume e as colunas, e lista os campos que não reconheceu. Os limiares da grade ficam em `CFG`, no topo de `hike-extrator.js`.

## Credenciais e informações internas

O app **não** guarda nem exibe credenciais do APIGee (Key, Secret, App). Elas devem ficar no cofre de senhas da equipe.
Não as coloque em `conteudo.js`, em `conteudo.local.js`, em issues ou em PRs: este repositório é público.

Valores operacionais internos (shortcodes, sender profile, keyword, seed list e pasta, mensagem de teste no Teams, remetente,
URLs internas e centros de custo) estão isolados no bloco `CONFIG` de `conteudo.js`. O time deve avaliar se podem ficar num
repositório público; para tirá-los daqui, mova-os para `conteudo.local.js` (já no `.gitignore`).

## Dados e LGPD

As OS trazem nomes e e-mails de colaboradores. O app processa tudo localmente, não guarda imagens das páginas e não envia
dados a terceiros. Não versione PDFs de OS nem backups JSON neste repositório (o `.gitignore` já bloqueia os dois).
O resumo da OS não inclui nomes de pessoas; o backup sem dados pessoais troca nomes e e-mails por marcadores.
