/*
 * Conteúdo do processo Akross / Marketing Cloud: etapas do Hike, campos do briefing,
 * checklist de construção e regras de copy por canal.
 * Edite aqui para mudar textos e regras sem mexer na lógica do app (app.js).
 * Fontes: Manual Completo de Construção de Jornadas, Regras de Copys para Canais,
 * Documentação do Fluxo Hike, Checklist de Ativação, Colinha MKT Cloud e vídeos de treinamento.
 * Credenciais (Key/Secret do APIGee) NUNCA devem ser colocadas aqui: o repositório é compartilhado.
 */
(function (global) {
  'use strict';

  // ==========================================================================================
  // CONFIG — valores operacionais internos da Claro / Martech
  // ------------------------------------------------------------------------------------------
  // Shortcodes, sender profile, keyword de SMS, seed list e pasta, remetente, mensagem de teste
  // no Teams, URLs internas e códigos de centro de custo. Nenhum é credencial, mas são informações
  // internas: o time deve avaliar se o repositório PÚBLICO pode contê-los. Para manter valores fora
  // do repositório, crie "conteudo.local.js" (já no .gitignore) com, por exemplo:
  //   window.JK_CONFIG_LOCAL = { SHORTCODE_CLARO: '…', LINKS: [['Hike', 'https://…']] };
  // O que estiver lá substitui o valor abaixo. Credenciais do APIGee NUNCA entram aqui nem lá.
  // ==========================================================================================
  const CONFIG = Object.assign({
    SHORTCODE_CLARO: '6885',             // SMS para CELULAR CLAROMOVEL
    SHORTCODE_CONCORRENCIA: '29656',     // SMS para CELULAR CONCORRENCIA (só com verba aprovada)
    SHORTCODE_VIDEO: '6887',             // valor mostrado no vídeo 03; conflito com 6885 a confirmar
    SENDER_PROFILE_FINAL: '5049',        // final do número do Sender Profile de WhatsApp
    KEYWORD_SMS: 'STRESSTEST',           // keyword de opt-in do SMS
    SEED_LIST: 'Sid list a cross V2',    // entrada da jornada de teste
    PASTA_SEED_LIST: '10MZBR6B13',       // pasta (centro de custo) da seed list
    CANAL_TEAMS_TESTE: 'cross',          // canal do Teams onde se pede o teste
    MSG_TESTE_TEAMS: 'Favor ativar o teste da jornada {jornada}_test',
    REMETENTE_EMAIL: 'relacionamento@minhaclaro.com.br',
    CENTROS_CUSTO: ['10MZBR6B13', '10MZBR7G70', '10MZBRGS77', '10MZBR7S02', '10MZBR1S20', '87MZBR6B30', '10MZBR6B28', '10MZBR7M28', '87MZBR1S04', '10MZBR1S13', '87MZBR4S24', '10MZBRGS78'],
    LINKS: [
      ['Hike', 'https://dtm-claro.inpaas.com/#!/home'],
      ['Marketing Cloud', 'https://mc.s11.exacttarget.com/cloud/#app/Marketing%20Cloud%20Dashboard/?ks=ks'],
      ['Portal Martech: vídeos tutoriais', 'https://corpclarobr.sharepoint.com/sites/PortalMartech/SitePages/V%C3%ADdeos-Tutoriais-Martech.aspx'],
      ['Portal Martech: Journey Builder e Custom Activity', 'https://corpclarobr.sharepoint.com/sites/PortalMartech/SitePages/Journey%20Builder%20e%20Custom%20Activity.aspx'],
    ],
  }, global.JK_CONFIG_LOCAL || {});

  const CANAIS = global.JKCanais.LISTA; // fonte única: canais.js

  const ETAPAS = ['Escrevendo Requisito Funcional', 'Aprovação Time Produto', 'Aprovação GOV Martech', 'Debriefing Responsável Fábrica',
    'Refinamento Data Cloud', 'Aguardando Dados', 'Criando Segmento Data Cloud', 'Liberação de Credenciais', 'Campanha em Desenvolvimento',
    'Aguardando Comunicação', 'Homologação', 'Entrega / Solicitação de Ativação', 'Produção', 'Ativação Nova Versão / Finalização', 'Pausada', 'Cancelada'];
  const ETAPAS_ENCERRADAS = ['Produção', 'Ativação Nova Versão / Finalização', 'Cancelada'];

  // Campos do briefing agrupados. largo: ocupa a linha inteira; texto: área de texto.
  const GRUPOS_BRIEFING = [
    { titulo: 'Identificação', campos: [
      ['number', 'Número do Hike'], ['title', 'Título do caso de uso', { largo: true }], ['taxonomy', 'Taxonomia', { largo: true, mono: true }],
      ['cost', 'Centro de custo', { mono: true }], ['created', 'Criado em'], ['updatedAt', 'Atualizado em'], ['statusLabel', 'Status no Hike'],
      ['architecture', 'Arquitetura Martech'], ['directorate', 'Diretoria'],
    ] },
    { titulo: 'Vigência', campos: [
      ['start', 'Início da comunicação'], ['end', 'Fim da comunicação'], ['recurrence', 'Tipo de recorrência'], ['recurrenceDetail', 'Detalhes da recorrência', { largo: true, texto: true }],
    ] },
    { titulo: 'Pessoas', campos: [
      ['requester', 'Solicitante'], ['strategy', 'Responsável pela estratégia'], ['strategyEmail', 'E-mail da estratégia'],
      ['developer', 'Desenvolvedor'], ['dbm', 'Responsável pelo segmento (DBM)'], ['squad', 'Squad'],
    ] },
    { titulo: 'Objetivo e público', campos: [
      ['objective', 'Objetivo'], ['objectiveDetail', 'Objetivo detalhado'], ['product', 'Produto'], ['audience', 'Público'],
      ['segmentBase', 'Base (móvel, residencial, prospect)'], ['platform', 'Plataforma'], ['personType', 'Tipo de pessoa'], ['regionals', 'Regionais'],
      ['controlGroup', 'Grupo de controle universal'], ['preapproved', 'Pré-aprovado'], ['capNbp', 'Filtro CAP/NBP'], ['efficiency', 'Eficiência / rentabilização'],
      ['campaignType', 'Tipo de campanha'], ['forum', 'Passou por fórum de aprovação'],
      ['excludedGroups', 'Grupos excluídos da ação', { largo: true, texto: true }], ['segmentDetails', 'Filtros e exclusões do segmento', { largo: true, texto: true }],
    ] },
    { titulo: 'Comunicação e mensuração', campos: [
      ['communicationChoice', 'Comunicação com o cliente', { largo: true }], ['communicationLink', 'Link da comunicação', { largo: true, mono: true }],
      ['extraColumns', 'Colunas adicionais pedidas', { largo: true, texto: true }], ['measurement', 'Critérios de sucesso', { largo: true, texto: true }],
      ['attachment', 'Anexo (comunicação, desenho)'], ['smsBalance', 'Saldo do centro de custo (SMS)'], ['description', 'Descrição do caso de uso', { largo: true, texto: true }],
    ] },
    { titulo: 'LGPD', campos: [
      ['lgpdObjective', 'Objetivo LGPD'], ['lgpdBasis', 'Enquadramento'], ['lgpdData', 'Tipos de dados', { largo: true }],
    ] },
  ];

  // Checklist. Os ids dos itens seguem a posição (seção_item) para manter o progresso já salvo.
  const CHECKLIST = [
    ['Briefing e pré-requisitos', [
      'Hike com plataforma única (Journey Builder) e título sem taxonomia.',
      'E-mail do responsável da jornada é corporativo.',
      'Aprovação de Produto, quando a frente exigir.',
      'Só canais Custom: credenciais APIGee/token liberados e número da campanha anotado no Hike.',
      'Colunas de personalização e medição conferidas.',
      'Segmento localizado: Email Studio › Subscribers › Shared Data Extensions › Customer 360 Segments › pasta do centro de custo › DE com o nº da OS.',
    ]],
    ['Dados: Query Studio, Data Extensions e Automation Studio', [
      'Query rodou sem erro no Query Studio antes de salvar, com o filtro de superabordagem pedido (NBP_ADS_FLAG = 1 no padrão) e o volume conferido com o DBM.',
      'DE de disparo criada na pasta do centro de custo: Is Sendable e Is Testable, retenção On por Individual Records, After 6 Months, campos tipados e Send Relationship pelo SubscriberKey.',
      'DE de histórico criada por Copy da DE de disparo.',
      'SQL 1 com destino _DISPARO em Overwrite; SQL 2 (SELECT * FROM _DISPARO) com destino _HISTORICO em Append.',
      'Automação AUT_ com SQL 1 no Step 1 e SQL 2 no Step 2, em rascunho e sem Schedule.',
      'DE auxiliar, se houver: pedido ao DBM em TSV (separador Tab), sem dados pessoais desnecessários, com pasta, tipo de escrita e evidência das colunas.',
      'Query gerada pelo app confere com as regras: prefixo ent., telefone com 13 dígitos (SMS/RCS/WhatsApp), quarentena e corte de volume acima de 500 mil.',
    ]],
    ['Jornada no canvas', [
      'Entry source e reentrada configurados (No re-entry ou Re-entry only after exiting).',
      'Decision Splits com Journey Data (estado na entrada) ou Contact Data (tempo real, para conversão e saída) conforme a regra.',
      'Wait by Attribute (Contact Data › 00000_WAIT › SubscriberKey › WAIT, D0 a D30) e, se preciso, Decision Split de dia da semana.',
      'Botão Validate sem erros e no máximo 200 atividades.',
      'Descrição da jornada preenchida no Journey Builder.',
      'Criativos e textos inseridos em cada atividade de canal.',
      'Nenhum disparo no fim de semana (Wait by Attribute com dias úteis).',
    ]],
    ['Por canal', []],
    ['Teste e homologação', [
      'Jornada _test criada por cópia, com waits longos removidos.',
      'Entrada trocada para a ' + CONFIG.SEED_LIST + ' (pasta do centro de custo ' + CONFIG.PASTA_SEED_LIST + ').',
      'Teste pedido no Teams, canal ' + CONFIG.CANAL_TEAMS_TESTE + ': "' + CONFIG.MSG_TESTE_TEAMS.replace('{jornada}', '<taxonomia>') + '".',
      'Prints reais de cada canal recebidos e guardados.',
      'Checklist de Ativação do Drive preenchido, só com os canais usados.',
      'Aprovação formal do solicitante registrada (quem e quando).',
    ]],
    ['Ativação', [
      'E-mail ao SMIT com o checklist, os prints e as taxonomias da jornada e da automação.',
      'Confirmação do SMIT registrada.',
      'Automação: Schedule às 03:45, Weekdays, End Date igual ao encerramento do Hike, Save e Activate.',
      'Ticket do Hike finalizado.',
      'Evidências dos testes enviadas ao solicitante antes do pedido de ativação.',
    ]],
  ];

  const CHECKLIST_CANAL = {
    SMS: ['Decision Split por Operadora_SMS: CELULAR CLAROMOVEL › shortcode ' + CONFIG.SHORTCODE_CLARO + '; CELULAR CONCORRENCIA › ' + CONFIG.SHORTCODE_CONCORRENCIA + ' (só com verba aprovada); vazio › descartar. O vídeo 03 mostra ' + CONFIG.SHORTCODE_VIDEO + ': confirme o shortcode vigente.',
      'Message Definition BR, keyword ' + CONFIG.KEYWORD_SMS + ' com opt-in.', 'Blockout window das 20h às 9h.', 'Variáveis no formato %%Campo%%.'],
    RCS: ['Decision Split de RCS_Communication = 1 antes do envio, janela 9h–21h, retentativas e expiração definidas, alternativa para SMS ou e-mail.'],
    'E-mail': ['Tag de tracking antes do fechamento do body, %%unsub_center_url%% no rodapé, Einstein STO (24h) antes do envio, Engagement Split (bounces) antes do 2º e-mail, Einstein Frequency Split se aplicável.'],
    Push: ['Decision Split de Optin_MCM = 1 (ou Optin_MCR = 1), Phone_PUSH sem o 55, ação de clique definida (URL, OPEN_APP ou DEEP_LINK).'],
    WibPush: ['TemplateCode da iMusica, só Android com opt-in, texto estático sem acento, emoji ou variável, sufixo _WIB.'],
    WhatsApp: ['Template aprovado pela Meta com opção "envie sair", Sender Profile final ' + CONFIG.SENDER_PROFILE_FINAL + ', telefone com 55 e plano de aquecimento para volumes altos.'],
  };

  // Versão das regras deste arquivo (exibida no rodapé). Atualize quando mudar qualquer regra.
  const RULES_VERSION = '2026.12.1';
  const RULES_REVIEWED_AT = '2026-12-14';
  // SMS: tamanho estimado de cada variável (%%Campo%% ou <<Campo>>) na contagem de mensagens. Editável por OS.
  const SMS_TAMANHO_VARIAVEL = 15;
  // Avisos de regra que precisam ficar visíveis enquanto não houver confirmação do time.
  const AVISO_SHORTCODE = 'Shortcode: o Manual e a Colinha usam ' + CONFIG.SHORTCODE_CLARO + ' para CELULAR CLAROMOVEL, mas o vídeo 03 mostra ' + CONFIG.SHORTCODE_VIDEO + '. Confirme o vigente antes de configurar.';

  // Regras de copy. partes: campos da mensagem; max: limite rígido; alerta: limite de leitura.
  const SEM_ACENTO = /[À-ÿ]/;
  const EMOJI = /\p{Extended_Pictographic}/u;
  const COPY = {
    SMS: { partes: [['texto', 'Texto', { max: 160, linhas: 4 }]], regras: (v) => {
      const r = [];
      if (SEM_ACENTO.test(v.texto || '')) r.push(['erro', 'Tem acento ou cedilha: o SMS muda de codificação e pode ser cobrado em dobro.']);
      if (EMOJI.test(v.texto || '')) r.push(['erro', 'Tem emoji: não use no SMS.']);
      if ((v.texto || '') && !/https?:\/\/|\bclaro\.|acesse|ligue|responda|toque|clique/i.test(v.texto)) r.push(['aviso', 'Não encontrei uma chamada para ação (link, "acesse", "ligue"…).']);
      return r; }, dica: 'Até 160 caracteres, sem acento, emoji ou caractere especial.' },
    RCS: { partes: [['titulo', 'Título (opcional)', { max: 30 }], ['texto', 'Texto', { max: 200, linhas: 4 }], ['botao', 'Texto do botão (opcional)', { max: 25 }], ['url', 'URL do botão', { mono: true }], ['imagem', 'URL da imagem (opcional)', { mono: true }]], regras: (v) => {
      const r = [];
      if (v.botao && !v.url) r.push(['erro', 'Botão sem URL: o cliente clica e nada acontece.']);
      if (v.url && !/^https:\/\/\S+\.\S+/.test(v.url)) r.push(['erro', 'A URL do botão precisa ser completa, com https://.']);
      return r; }, dica: 'Texto simples ou card único: até 200 caracteres no texto e 30 no título. Carrossel: até 160 por card. Acento e emoji permitidos.' },
    Push: { partes: [['titulo', 'Título', { alerta: 30, max: 150 }], ['texto', 'Corpo', { alerta: 100, max: 500, linhas: 3 }], ['acao', 'Ação do clique (URL, OPEN_APP ou DEEP_LINK)', { mono: true }]], regras: (v) => {
      const r = [];
      if (!v.titulo && v.texto) r.push(['aviso', 'Sem título: coloque o objetivo logo no título.']);
      return r; }, dica: 'Título: recomendado até 30 caracteres (a Custom aceita 150). Corpo: até 500, mas acima de 100 é cortado no banner da tela de bloqueio.' },
    'E-mail': { partes: [['assunto', 'Assunto', { min: 30, alerta: 50, linhas: 1 }], ['texto', 'Corpo (texto principal)', { linhas: 6, palavras: 200 }]], regras: (v) => {
      const r = [];
      if ((v.assunto || '').length > 0 && (v.assunto || '').length < 30) r.push(['aviso', 'Assunto curto: a referência é de 30 a 50 caracteres.']);
      return r; }, dica: 'Assunto de 30 a 50 caracteres (até 35 aparece inteiro no celular). Corpo ideal até 200 palavras. HTML precisa da tag de tracking e de %%unsub_center_url%%.' },
    WhatsApp: { partes: [['texto', 'Texto do template', { max: 1024, linhas: 6 }]], regras: (v) => {
      const r = [];
      if ((v.texto || '') && !/envie\s+sair/i.test(v.texto)) r.push(['erro', 'Falta a opção de descadastro: "envie sair…".']);
      return r; }, dica: 'Até 1.024 caracteres, template aprovado pela Meta e opção de descadastro "envie sair".' },
    WibPush: { partes: [['texto', 'Texto', { linhas: 3 }]], regras: (v) => {
      const r = [];
      if (SEM_ACENTO.test(v.texto || '') || EMOJI.test(v.texto || '')) r.push(['erro', 'WibPush não aceita acento, cedilha ou emoji.']);
      if (/%%|<<|\$\$/.test(v.texto || '')) r.push(['erro', 'WibPush não aceita variáveis: o texto é estático.']);
      if (/["'“”]/.test(v.texto || '')) r.push(['aviso', 'Evite aspas e caracteres especiais.']);
      return r; }, dica: 'Só Android. Texto estático, sem acento, emoji ou variável. Botões fixos: OK e Cancelar.' },
  };
  const REGRA_LINK = (texto) => /http:\/\//i.test(texto) ? [['erro', 'Link com http://: use https://.']] : [];


  // Tipo de atividade por canal. Nativo usa %%Campo%%; Custom usa <<Campo>> e credenciais do APIGee.
  const TIPOS_CANAL = { SMS: ['nativo', 'custom'], 'E-mail': ['nativo', 'custom'], WhatsApp: ['nativo'], RCS: ['custom'], Push: ['custom'], WibPush: ['custom'] };
  const TIPO_PADRAO = { SMS: 'nativo', 'E-mail': 'nativo', WhatsApp: 'nativo', RCS: 'custom', Push: 'custom', WibPush: 'custom' };

  // Passo a passo de configuração (Colinha MKT Cloud, manual e vídeos). Credenciais NÃO ficam aqui.
  const CREDENCIAIS = 'Credenciais do disparo: Chave do Token (Key), Senha do Token (Secret) e Nome do app do APIGee do centro de custo, mais o número da Campanha. Consulte-as no cofre da equipe; nunca cole credenciais no app, no Hike ou em e-mails.';
  const GUIA = {
    'SMS/nativo': [
      'Select Message (se já existir) ou New Message. Nome: taxonomia + _SMS_1.',
      'Message Definition: BR. Message Configuration: SHORTCODE.',
      'Delivery Options: SUBSCRIBE ALL CONTACTS TO A KEYWORD › ' + CONFIG.KEYWORD_SMS + ' › marcar Opt In.',
      'Use custom settings for this message › blockout window das 8:00 PM às 9:00 AM.',
      'Antes do SMS, Decision Split por Journey Data › Operadora_SMS: equal CELULAR CLAROMOVEL › shortcode ' + CONFIG.SHORTCODE_CLARO + '; equal CELULAR CONCORRENCIA › ' + CONFIG.SHORTCODE_CONCORRENCIA + ' (só com verba no centro de custo); nulo › descartar.',
    ],
    'SMS/custom': [
      'Arrastar Custom SMS. ' + CREDENCIAIS,
      'Destinatário: FormattedE164PhoneNumber (55 + DDD + número). Tipo de destinatário: apenas clientes Claro. Tipo de SMS: Comum. Claro ID: SubscriberKey.',
      'Mensagem: até 160 caracteres, variáveis no formato <<Campo>>.',
      'Regras: horário (padrão Anatel 9h–21h), retentativas (0 = só hoje, 1 = até D+1, 2 = até D+2), data de expiração, tipo de disparo (Recorrente, Prioritário ou Emergencial) e callback.',
    ],
    'RCS/custom': [
      'Antes do RCS, Decision Split pela flag de RCS habilitado (RCS_Communication = 1). Se falso, desviar para SMS ou Push, ou sair.',
      'Arrastar Custom RCS. ' + CREDENCIAIS,
      'Destinatário: FormattedE164PhoneNumber. Claro ID: SubscriberKey.',
      'Formatos: texto com ou sem botão (URL https completa ou discagem 0800), imagem ou vídeo (URL pública), card único (imagem, título, descrição, botão) ou carrossel (2 a 10 cards, tamanho pequeno ou médio).',
      'Regras: horário (9h–21h), retentativas (0 a 2) e expiração. Callback: veja os nomes de callback no passo Nomes.',
    ],
    'Push/custom': [
      'Antes do Push, Decision Split pelo opt-in do app (Optin_MCM = 1 no Minha Claro Móvel; Optin_MCR = 1 no Residencial). Sem push: outro canal ou fim.',
      'Arrastar a Custom Push do app (Móvel, Residencial ou Pay). ' + CREDENCIAIS,
      'Destinatário: Phone_PUSH, sem DDI (DDD + número, ex.: 11987654321). Claro ID: SubscriberKey.',
      'Título (até 150; ideal 30), corpo (até 500; ideal 100), imagem opcional (banner público) e evento de clique: URL, OPEN_APP ou DEEP_LINK.',
      'Regras: horário, retentativas (0 a 2) e expiração.',
    ],
    'WibPush/custom': [
      'Só clientes Claro com Android e opt-in de WibPush do CDP. TemplateCode pedido e aprovado pela iMusica.',
      'Nome da atividade: taxonomia + _WIB. ' + CREDENCIAIS,
      'Destinatário: Wibpush_Phone_Number (DDD + número, sem 55). Claro ID: SubscriberKey. Código do modelo: templateCode da iMusica.',
      'Texto estático, sem variáveis, acentos, aspas, cedilha ou emoji. Botões fixos OK e Cancelar. Janela 9h–21h.',
    ],
    'WhatsApp/nativo': [
      'Pedir o template por e-mail ao responsável de WhatsApp da Claro (contatos na Colinha), no modelo de solicitação: taxonomia, corpo, variáveis com exemplo, rodapé com "envie sair", botão e URL.',
      'Message Definition: Select Message › Template Message › Browse › pesquisar pela OS › conferir o sufixo do template › idioma português (Brasil) › variáveis (ex.: %%FirstName%%) › variável da URL › nome com a taxonomia.',
      'Message Configuration: Sender Profile com número final ' + CONFIG.SENDER_PROFILE_FINAL + ' › campo FormattedE164PhoneNumber.',
      'Aquecer o template com volumes crescentes e acompanhar a saúde do número e do template no Portal Martech.',
    ],
    'E-mail/nativo': [
      'Selecionar um e-mail já criado ou criar um HTML com o nome da taxonomia + _EML_1.',
      'No código-fonte, colocar a tag de tracking logo acima de <head> e o footer padrão obrigatório no fim da tabela (trechos abaixo).',
      'Assunto de 30 a 50 caracteres › Preview and Test com a DE de entrada › teste de produção.',
      'Message Configuration: selecionar o Sender Profile.',
      'Segundo e-mail na régua: Engagement Split antes dele (Message Metrics › Bounces).',
      'Einstein: STO imediatamente antes do envio (janela de 24 Hours); Frequency Split para desviar saturados; Scoring Split por persona ou probabilidade (detalhes abaixo).',
    ],
    'E-mail/custom': [
      'Pedir o templateCode à equipe técnica com o HTML, o centro de custo pagador, o assunto e o remetente (geralmente ' + CONFIG.REMETENTE_EMAIL + ').',
      'Nome da atividade: taxonomia + _EML. ' + CREDENCIAIS,
      'Destinatário: EmailAddress. Claro ID: SubscriberKey. Código do modelo: templateCode.',
      'Com parâmetros: inserir os campos na mesma ordem do template, ex.: <<EmailAddress>>, <<FirstName>>.',
      'Regras: janela de horário, retentativas (mínimo 1) e expiração. Callback de e-mail: nomes no passo Nomes; filtro eventtype equal Clique ou Leitura, ou event equal à URL do botão.',
    ],
  };

  const EINSTEIN = [
    ['Einstein STO', 'Segura cada e-mail nativo até o horário em que o cliente mais abre. Fica imediatamente antes do e-mail; janela recomendada de 24 Hours (há 4h, 12h, 48h, 72h, 7 dias ou Custom). Sem histórico, envia no fim da janela.'],
    ['Einstein Frequency Split', 'Antes do e-mail, separa por saturação: Under-saturated e On Target seguem para o e-mail; Almost Saturated vai para canais de menor atrito; Saturated vai obrigatoriamente para Push, RCS ou SMS, ou sai.'],
    ['Einstein Scoring Split', 'Antes do e-mail nativo, divide por persona (Loyalists, Selective Subscribers, Window Shoppers, Winback/Dormant) ou por probabilidade de abertura, clique, descadastro ou conversão. Dormant deve ir para Push ou RCS.'],
  ];

  // Trechos para copiar (com check) por canal/tipo.
  const TRECHOS = {
    'E-mail/nativo': [
      { id: 'snip_eml_tracking', nome: 'Tag de tracking (logo acima de <head>)', valor: '<custom name="opencounter" type="tracking" />' },
      { id: 'snip_eml_footer', nome: 'Footer padrão obrigatório (fim da tabela)', valor: [
        '<!-- INÍCIO DE FOOTER PADRÃO OBRIGATÓRIO -->',
        '<table border="0" align="center" width="100%" cellpadding="0" cellspacing="0" class="responsive-table" style="max-width: 700px; min-width: 600px; border-collapse: collapse;">',
        '    <tr>',
        '        <td align="center" valign="middle">',
        '            <table width="100%" bgcolor="#FFFFFF" border="0" cellspacing="0" cellpadding="5" align="center" class="responsive-table">',
        '                <tr>',
        '                    <td style="padding-top: 0px; padding-bottom:10px; font-family: \'AMX-Regular\', Arial, Helvetica, sans-serif; color:#444; font-size: 11px; line-height: 1.25; text-align: center;">',
        '                        Este e-mail foi enviado por:',
        '                        <b>%%Member_Busname%%</b><br>%%Member_Addr%% %%Member_City%%, %%Member_State%%,',
        '                        %%Member_PostalCode%%, %%Member_Country%%<br>',
        '                    </td>',
        '                </tr>',
        '            </table>',
        '            <table width="100%" bgcolor="#FFFFFF" border="0" cellspacing="0" cellpadding="5" align="center" class="responsive-table">',
        '                <tr>',
        '                    <td style="padding-top: 0px; padding-bottom:10px; font-family: \'AMX-Regular\', Arial, Helvetica, sans-serif; color:#444; font-size: 11px; line-height: 1.25; text-align: center;">',
        '                        <a href="%%unsub_center_url%%" alias="Unsubscribe" style="color: #444;">Descadastrar</a>',
        '                    </td>',
        '                    <td style="padding-top: 0px; padding-bottom:10px; font-family: \'AMX-Regular\', Arial, Helvetica, sans-serif; color:#444; font-size: 11px; line-height: 1.25; text-align: center;">',
        '                        <a href="%%unsub_center_url%%" alias="Unsubscribe" style="color: #444;">Unsubscribe</a>',
        '                    </td>',
        '                </tr>',
        '            </table>',
        '        </td>',
        '    </tr>',
        '</table>',
        '<!-- FIM DE FOOTER PADRÃO OBRIGATÓRIO -->',
      ].join('\n') },
    ],
  };

  // Centros de custo conhecidos: corrigem o que o OCR lê errado (ex.: 10MZBR1IS13 → 10MZBR1S13).
  // Os centros de custo das OS já salvas também entram na conta. Só códigos: nada de credenciais aqui.
  const CENTROS_CUSTO = CONFIG.CENTROS_CUSTO;

  // Variáveis de sistema do Marketing Cloud que não são colunas da DE.
  const VARIAVEIS_SISTEMA = /^(unsub_center_url|Member_\w+|emailaddr|subscriberkey|_subscriberkey|view_email_url|profile_center_url)$/i;

  // Links padrão (editáveis por pessoa no app; ficam só no navegador).
  const LINKS = CONFIG.LINKS;

  // O que fazer em cada etapa do Hike. fase: revisar | aguardar | preparar | construir | testar | ativar | encerrada.
  // espera: passos do app que ainda dependem de outra etapa (ids das rotas).
  const GUIA_ETAPA = {
    'Escrevendo Requisito Funcional': { fase: 'revisar', agora: 'Revise o briefing e mande as lacunas ao solicitante. É a única etapa em que o requisito ainda pode ser editado no Hike.', espera: ['nomes', 'queries'], motivo: 'A taxonomia ainda pode mudar e o segmento não existe.' },
    'Aprovação Time Produto': { fase: 'aguardar', agora: 'Aguarde a aprovação do time de produto. Use o tempo para revisar a copy e o desenho com o solicitante.', espera: ['nomes', 'queries'], motivo: 'A taxonomia ainda pode mudar e o segmento não existe.' },
    'Aprovação GOV Martech': { fase: 'aguardar', agora: 'Aguarde a Governança Martech: ela pode definir outra plataforma (SAS ou mídia paga).', espera: ['nomes', 'queries'], motivo: 'A plataforma ainda não está confirmada.' },
    'Debriefing Responsável Fábrica': { fase: 'preparar', agora: 'Tire as dúvidas no debriefing: confirme canais, tipo de atividade, colunas de personalização e se o centro de custo já tem credencial.', espera: ['queries'], motivo: 'O segmento ainda não foi criado.' },
    'Refinamento Data Cloud': { fase: 'construir', agora: 'Pode criar a jornada, as atividades e as DEs com os nomes. A query espera o segmento.', espera: ['queries'], motivo: 'O segmento ainda não foi criado.' },
    'Aguardando Dados': { fase: 'construir', agora: 'Há dependência de dados para o segmento. Adiante jornada, atividades e copy e registre no histórico o prazo informado.', espera: ['queries'], motivo: 'O segmento depende de uma fonte de dados.' },
    'Criando Segmento Data Cloud': { fase: 'construir', agora: 'Adiante jornada, atividades e copy. Quando o DBM comentar a entrega, informe o segmento e gere as queries.', espera: ['queries'], motivo: 'O segmento está sendo criado.' },
    'Liberação de Credenciais': { fase: 'construir', agora: 'As Custom Activities esperam a credencial do centro de custo. Atividades nativas, DEs e queries podem ser construídas.', espera: [], motivo: '' },
    'Campanha em Desenvolvimento': { fase: 'construir', agora: 'Construa: DEs, queries, automação em rascunho, jornada e atividades. Depois, a jornada _test.', espera: [], motivo: '' },
    'Aguardando Comunicação': { fase: 'aguardar', agora: 'Faltam peças do negócio (HTML, textos, imagens). Registre no histórico o que falta e siga com o resto da construção.', espera: [], motivo: '' },
    'Homologação': { fase: 'testar', agora: 'Rode a jornada _test com a seed list, colete os prints e peça a aprovação formal do solicitante.', espera: [], motivo: '' },
    'Entrega / Solicitação de Ativação': { fase: 'ativar', agora: 'Use o passo Ativação: confira a pré-checagem, gere o PPT do checklist e envie o pedido ao SMIT.', espera: [], motivo: '' },
    'Produção': { fase: 'ativar', agora: 'Com a confirmação do SMIT, agende a automação (03:45, Weekdays, End Date da OS) e ative.', espera: [], motivo: '' },
    'Ativação Nova Versão / Finalização': { fase: 'encerrada', agora: 'Jornada em produção. Para uma nova versão, use o sufixo _V2 depois do centro de custo.', espera: [], motivo: '' },
    'Pausada': { fase: 'aguardar', agora: 'OS pausada. Registre no histórico o motivo e a data prevista de retomada.', espera: [], motivo: '' },
    'Cancelada': { fase: 'encerrada', agora: 'OS cancelada.', espera: [], motivo: '' },
  };

  // "Checklist final" do PPT de Checklist de Ativação, na ordem do modelo do Drive.
  const PERGUNTAS_FINAIS = [
    ['hike', 'O Hike está na etapa correta?'],
    ['taxonomia', 'A taxonomia da jornada está correta?'],
    ['descricao', 'A descrição da jornada está preenchida?'],
    ['atividades', 'A jornada possui 200 atividades ou menos?'],
    ['optin', 'Há validação de opt-in para todos os canais utilizados no fluxo?'],
    ['fimsemana', 'Existe bloqueio para impedir o disparo das comunicações nos fins de semana?'],
    ['custom', 'Os campos das Custom Activities estão preenchidos corretamente?'],
    ['exit', 'Há Exit Criteria ou Goal configurados?'],
    ['entry', 'O Contact Entry está configurado corretamente?'],
    ['testes', 'Os testes foram recebidos e as comunicações estão de acordo com o layout? Os CTAs estão funcionando e direcionando corretamente?'],
  ];
  const AVISO_EVIDENCIAS = 'A versão oficial da jornada deve ser um draft gerado a partir da versão de teste. Os testes não devem se limitar às comunicações: é obrigatório validar se o comportamento do fluxo está de acordo com o esperado, possibilitando a identificação e a correção de eventuais erros de configuração. Para agilizar os testes, configure os waits como D0 ou em minutos.';

  global.JKConteudo = { RULES_VERSION, RULES_REVIEWED_AT, SMS_TAMANHO_VARIAVEL, AVISO_SHORTCODE, CONFIG, CANAIS, ETAPAS, ETAPAS_ENCERRADAS, GRUPOS_BRIEFING, CHECKLIST, CHECKLIST_CANAL, COPY, REGRA_LINK, TIPOS_CANAL, TIPO_PADRAO, GUIA, EINSTEIN, TRECHOS, VARIAVEIS_SISTEMA, LINKS, GUIA_ETAPA, PERGUNTAS_FINAIS, AVISO_EVIDENCIAS, CENTROS_CUSTO };
})(typeof window !== 'undefined' ? window : globalThis);
