/*
 * Conteúdo do processo Akross / Marketing Cloud: etapas do Hike, campos do briefing,
 * checklist de construção e regras de copy por canal.
 * Edite aqui para mudar textos e regras sem mexer na lógica do app (app.js).
 * Fontes: Manual Completo de Construção de Jornadas, Regras de Copys para Canais,
 * Documentação do Fluxo Hike, Checklist de Ativação e vídeos de treinamento.
 */
(function (global) {
  'use strict';

  const CANAIS = ['E-mail', 'SMS', 'RCS', 'Push', 'WhatsApp', 'WibPush'];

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
      'Credenciais APIGee/token liberados (canais custom) e Número da Campanha no Hike anotado.',
      'Colunas de personalização e medição conferidas.',
      'Segmento localizado: Email Studio › Subscribers › Shared Data Extensions › Customer 360 Segments › pasta do centro de custo › DE com o nº da OS.',
    ]],
    ['Dados: Query Studio, Data Extensions e Automation Studio', [
      'Query validada no Query Studio antes de salvar (prefixo ent., telefone com 13 dígitos para SMS/RCS, NBP_ADS_FLAG = 1, quarentena de 7 dias, corte de volume combinado com o DBM acima de 500 mil).',
      'DE de disparo criada na pasta do centro de custo: Is Sendable e Is Testable, retenção On por Individual Records, After 6 Months, campos tipados e Send Relationship pelo SubscriberKey.',
      'DE de histórico criada por Copy da DE de disparo.',
      'SQL 1 com destino _disparo em Overwrite; SQL 2 (SELECT * FROM disparo) com destino _historico em Append.',
      'Automação AUT_ com SQL 1 no Step 1 e SQL 2 no Step 2, em rascunho e sem Schedule.',
      'DE auxiliar, se houver: pedido ao DBM em TSV (separador Tab), sem dados pessoais desnecessários, com pasta, tipo de escrita e evidência das colunas.',
    ]],
    ['Jornada no canvas', [
      'Entry source e reentrada configurados (No re-entry ou Re-entry only after exiting).',
      'Decision Splits com Journey Data (estado na entrada) ou Contact Data (tempo real, para conversão e saída) conforme a regra.',
      'Wait by Attribute (Contact Data › 00000_WAIT › SubscriberKey › WAIT, D0 a D30) e, se preciso, Decision Split de dia da semana.',
      'Botão Validate sem erros e no máximo 200 atividades.',
    ]],
    ['Por canal', []],
    ['Teste e homologação', [
      'Jornada _test criada por cópia, com waits longos removidos.',
      'Entrada trocada para a Sid list a cross V2 (pasta do centro de custo 10MZBR6B13).',
      'Teste pedido no Teams, canal cross: "Favor ativar o teste da jornada <taxonomia>_test".',
      'Prints reais de cada canal recebidos e guardados.',
      'Checklist de Ativação do Drive preenchido, só com os canais usados.',
      'Aprovação formal do solicitante registrada (quem e quando).',
    ]],
    ['Ativação', [
      'E-mail ao SMIT com o checklist, os prints e as taxonomias da jornada e da automação.',
      'Confirmação do SMIT registrada.',
      'Automação: Schedule às 03:45, Weekdays, End Date igual ao encerramento do Hike, Save e Activate.',
      'Ticket do Hike finalizado.',
    ]],
  ];

  const CHECKLIST_CANAL = {
    SMS: ['Decision Split por Operadora_SMS: CELULAR CLAROMOVEL › shortcode 6885; CELULAR CONCORRENCIA › 29656 (só com verba aprovada); vazio › descartar. O vídeo 03 mostra 6887: confirme o shortcode vigente.',
      'Message Definition BR, keyword STRESSTEST com opt-in.', 'Blockout window das 20h às 9h.', 'Variáveis no formato %%Campo%%.'],
    RCS: ['Decision Split de RCS_Communication = 1 antes do envio, janela 9h–21h, retentativas e expiração definidas, alternativa para SMS ou e-mail.'],
    'E-mail': ['Tag de tracking antes do fechamento do body, %%unsub_center_url%% no rodapé, Einstein STO (24h) antes do envio, Engagement Split (bounces) antes do 2º e-mail, Einstein Frequency Split se aplicável.'],
    Push: ['Decision Split de Optin_MCM = 1 (ou Optin_MCR = 1), Phone_PUSH sem o 55, ação de clique definida (URL, OPEN_APP ou DEEP_LINK).'],
    WibPush: ['TemplateCode da iMusica, só Android com opt-in, texto estático sem acento, emoji ou variável, sufixo _WIB.'],
    WhatsApp: ['Template aprovado pela Meta com opção "envie sair", Sender Profile final 5049, telefone com 55 e plano de aquecimento para volumes altos.'],
  };

  // Regras de copy. partes: campos da mensagem; max: limite rígido; alerta: limite de leitura.
  const SEM_ACENTO = /[À-ÿ]/;
  const EMOJI = /\p{Extended_Pictographic}/u;
  const COPY = {
    SMS: { partes: [['texto', 'Texto', { max: 160, linhas: 4 }]], regras: (v) => {
      const r = [];
      if (SEM_ACENTO.test(v.texto || '')) r.push(['erro', 'Tem acento ou cedilha: o SMS muda de codificação e pode ser cobrado em dobro.']);
      if (EMOJI.test(v.texto || '')) r.push(['erro', 'Tem emoji: não use no SMS.']);
      if ((v.texto || '') && !/https?:\/\/|\bclaro\.|acesse|ligue|responda|toque|clique/i.test(v.texto)) r.push(['aviso', 'Não encontrei uma chamada para ação (link, "acesse", "ligue"…).']);
      return r; }, dica: 'Até 160 caracteres, sem acento, emoji ou caractere especial. Variáveis nativas: %%FirstName%%.' },
    RCS: { partes: [['titulo', 'Título (opcional)', { max: 30 }], ['texto', 'Texto', { max: 200, linhas: 4 }], ['botao', 'Texto do botão (opcional)', { max: 25 }], ['url', 'URL do botão', { mono: true }]], regras: (v) => {
      const r = [];
      if (v.botao && !v.url) r.push(['erro', 'Botão sem URL: o cliente clica e nada acontece.']);
      if (v.url && !/^https:\/\/\S+\.\S+/.test(v.url)) r.push(['erro', 'A URL do botão precisa ser completa, com https://.']);
      return r; }, dica: 'Texto simples ou card único: até 200 caracteres no texto e 30 no título. Carrossel: até 160 por card. Acento e emoji permitidos.' },
    Push: { partes: [['titulo', 'Título', { max: 30 }], ['texto', 'Corpo', { alerta: 100, max: 500, linhas: 3 }], ['acao', 'Ação do clique (URL, OPEN_APP ou DEEP_LINK)', { mono: true }]], regras: (v) => {
      const r = [];
      if (!v.titulo && v.texto) r.push(['aviso', 'Sem título: coloque o objetivo logo no título.']);
      return r; }, dica: 'Título até 30 caracteres. Corpo acima de 100 caracteres é cortado no banner da tela de bloqueio.' },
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

  global.JKConteudo = { CANAIS, ETAPAS, ETAPAS_ENCERRADAS, GRUPOS_BRIEFING, CHECKLIST, CHECKLIST_CANAL, COPY, REGRA_LINK };
})(window);
