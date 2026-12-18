# Jornadas Akross

Ficha de construção de jornadas no Salesforce Marketing Cloud (Claro / Martech) a partir da OS do Hike.
Cada OS percorre cinco passos: **Briefing → Nomes → Segmento e queries → Copy → Checklist**, mais o histórico.

## Como usar

Abra o `index.html` no Chrome ou no Edge, ou acesse a página publicada. Não há servidor nem instalação.

1. **Importe o PDF da OS**: arraste o arquivo para a página ou use "Importar PDF do Hike". No Hike, prefira
   Imprimir › Salvar como PDF do Chrome, que mantém o texto e evita o OCR.
2. **Briefing**: o diagnóstico lista o que falta ou diverge, por gravidade (bloqueante, atenção, info). Revise os
   campos (o selo `p.N` mostra a página e o trecho de origem) e marque o briefing como revisado.
3. **Nomes**: os nomes de cada peça vêm na ordem de construção. Ao copiar, pelo botão ou com Ctrl+C, a etapa ganha o ✓.
4. **Segmento e queries**: informe o nome da segmentação de origem (vem preenchido quando o DBM o citou no comentário),
   escolha os campos da DE de disparo e copie as queries de disparo e de histórico.
5. **Canais**: escolha o tipo de atividade (nativa ou Custom), valide a copy (limites, acentos, sintaxe e existência das variáveis),
   siga o passo a passo de configuração e copie os trechos obrigatórios do e-mail (tracking e footer).
6. **Checklist**: acompanhe a construção, o teste e a ativação, com notas por item.
7. **Ativação**: confira a pré-checagem (o que o DBM e o SMIT validam), anexe os prints dos testes, ajuste o checklist final
   e baixe o **Checklist de Ativação em PPT**, no mesmo modelo do Drive. Os e-mails ao solicitante e ao SMIT e o agendamento
   da automação saem prontos para copiar. O gerador de PPT (PptxGenJS) só é carregado quando você clica para gerar.

A tela inicial é a **sua fila**: cada OS aparece com o próximo passo concreto, separada entre "agir agora" e "aguardando outra
área". Cada OS mostra também o que fazer na etapa atual do Hike, avisa quando um passo depende de outra etapa e gera o texto de
retorno ao solicitante a partir do diagnóstico. Uma OS anterior pode servir de modelo, e o passo de queries confere os campos
marcados com a lista real de campos do segmento colada do Marketing Cloud.

Os dados ficam no armazenamento local do navegador. Use **Backup** para baixar um JSON e **Restaurar** para recuperá-lo.

## Arquivos

| Arquivo | O que faz |
|---|---|
| `index.html` | Estrutura da página |
| `app.css` | Visual (tema claro e escuro) |
| `app.js` | Interface, rotas e estado |
| `conteudo.js` | **Conteúdo editável**: etapas do Hike, campos do briefing, checklist e regras de copy |
| `geradores.js` | Taxonomias, catálogo de campos da query e geração das queries |
| `hike-extrator.js` | Leitura do PDF da OS (camada de texto ou OCR por célula, tudo local) |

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

O extrator detecta a grade da tabela do Briefing Unificado, recorta cada célula e lê o texto pela camada de texto do PDF ou,
sem ela, por OCR em português (Tesseract.js) restrito à célula, o que leva cerca de 35 s por OS. Ele recompõe a taxonomia,
corrige e-mails lidos com erro e extrai do comentário do DBM o segmento de entrada, a pasta, o volume e as colunas.

## Credenciais

O app **não** guarda nem exibe credenciais do APIGee (Key, Secret, App). Elas devem ficar no cofre de senhas da equipe.
Não as coloque em `conteudo.js`, em issues ou em PRs: este repositório é público.

## Dados e LGPD

As OS trazem nomes e e-mails de colaboradores. O app processa tudo localmente, não guarda imagens das páginas e não envia
dados a terceiros. Não versione PDFs de OS nem backups JSON neste repositório (o `.gitignore` já bloqueia os dois).
