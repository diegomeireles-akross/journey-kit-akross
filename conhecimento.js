/*
 * O que o Claude precisa saber do processo para analisar uma OS. Vai junto em todo pedido ao Claude
 * (o Claude não guarda nada entre pedidos). Edite aqui quando o processo mudar e suba RULES_VERSION
 * em conteudo.js. Nunca coloque credenciais (Key, Secret, App do APIGee) neste arquivo.
 */
(function (global) {
  'use strict';

  const C = global.JKConteudo, K = global.JKCanais;

  function regrasDoProcesso() {
    const cfg = C.CONFIG;
    return [
      'PROCESSO: a Akross constrói jornadas no Salesforce Marketing Cloud (SFMC) para a Claro a partir de OS do Hike (Briefing Unificado). O DBM entrega o segmento pelo Data Cloud; quem constrói cria DEs, queries, automação e a jornada, testa e ativa.',
      'TAXONOMIA: [DATA aaaammdd]_[HIKE]_MTC_..._[CENTRO DE CUSTO]. Nada vem depois do centro de custo, salvo sufixos: _DISPARO e _HISTORICO (DEs), QR_ no início das queries, AUT_ no início da automação, sufixo de canal nas atividades (' + Object.entries(K.SUFIXO).map(([c, s]) => c + '=' + s).join(', ') + '), _test na jornada de teste e _V2 em nova versão.',
      'DE DE ENTRADA: a ativação do Data Cloud cria uma DE em Shared Data Extensions, na pasta do centro de custo, com o nome da taxonomia mais um sufixo técnico (ex.: _10MZBR1S13_1sgi..._I). Toda DE compartilhada é consultada com o prefixo ENT. antes dos colchetes: FROM ENT.[nome] e. Use o nome exato informado; se não houver, use o nome da taxonomia e avise que precisa ser conferido.',
      'QUERY DE DISPARO: lê a DE de entrada e grava na DE _DISPARO com Data Action Overwrite. Sempre: SubscriberKey, a flag de superabordagem/CAP pedida, GETDATE() AS Data_Entrada. Quarentena padrão de 7 dias: NOT EXISTS na DE _HISTORICO com Data_Entrada >= DATEADD(DAY, -7, GETDATE()). Base acima de 500 mil: TOP de 25% (sem ORDER BY, salvo pedido). Os apelidos (AS) precisam ser iguais aos nomes dos campos da DE de destino.',
      'QUERY DE HISTÓRICO: SELECT dos campos da DE _DISPARO para a DE _HISTORICO com Data Action Append. Chave primária do histórico: SubscriberKey + Data_Entrada, ou nenhuma (só SubscriberKey quebra o append quando o cliente volta depois da quarentena).',
      'TIPOS NO SFMC: o Data Cloud manda flags como Decimal(38,4), que o SFMC não aceita na DE de destino. Converta na query com CAST(campo AS INT) e crie o campo como Number. Campos Text continuam Text (compare com texto, ex.: = \'1\'). Telefone para SMS/RCS/WhatsApp tem 13 dígitos com 55 (E.164 sem +); LEN = 13 e o DDD é SUBSTRING(tel, 3, 2). Push (Phone_PUSH) e WibPush (Wibpush_Phone_Number) usam 11 dígitos, sem 55.',
      'COLUNAS: use as colunas que o DBM listou e que existem na DE de entrada. Quando o DBM indica um telefone de contato específico (ex.: Telefone_SMS, "opt-in e melhor contato"), ele substitui FormattedE164PhoneNumber. Flags de RCS do segmento (ex.: FLG_RCS_HABILITADO) substituem RCS_Available_Flag. Filtro de CAP: se o DBM diz que não aplicou o filtro no Data Cloud, ele entra no WHERE com a flag indicada (NBP_ADS_FLAG serve só para comunicação de ADS).',
      'FILTROS DA OS: DDDs bloqueados, exclusão de outros segmentos (NOT EXISTS na DE do segmento excluído), grupo de controle universal (quem é do grupo não recebe; confirme o valor que marca o grupo), canal único por cliente. Regras na Descrição do Caso de Uso valem tanto quanto os campos.',
      'JORNADA: entrada pela DE _DISPARO (Data Extension Entry Source) agendada pela automação (Schedule, Evaluate New Records Only = False porque a DE é sobrescrita). Automação: query de disparo, depois a de histórico, em horário depois da atualização do segmento (padrão do time 03:45, Weekdays, com End Date); recorrência e datas seguem a OS. Contact Entry: Re-entry anytime ou re-entry after exiting quando a jornada é recorrente.',
      'SPLITS: Decision Split usa Journey Data do evento de entrada (não Contact Data). Erro "event key ... does not match the journey\'s entry event key" significa condição criada com outro evento: refaça o split depois de salvar a entrada. Para RCS com fallback: split por flag de RCS = 1 → RCS; Remainder → SMS; nunca os dois canais ao mesmo cliente quando a OS pede.',
      'SMS: shortcode ' + cfg.SHORTCODE_CLARO + ' para CELULAR CLAROMOVEL e ' + cfg.SHORTCODE_CONCORRENCIA + ' para CELULAR CONCORRENCIA (só com verba); o vídeo 03 mostra ' + cfg.SHORTCODE_VIDEO + ' (a confirmar). Keyword ' + cfg.KEYWORD_SMS + ' com opt-in. Sem acento nem emoji; 160 caracteres em GSM-7, 70 em UCS-2; link com https.',
      'RCS: Custom Activity ' + '<taxonomia>_API_RCS_1 com callback <taxonomia>_CALLBACK_RCS_1; texto até 200, título até 30, botão até 25; imagem por URL pública. Variáveis em Custom Activity: <<Campo>>; em atividade nativa: %%Campo%%.',
      'TESTE E ATIVAÇÃO: jornada _test com a seed list ' + cfg.SEED_LIST + ' (pasta ' + cfg.PASTA_SEED_LIST + '), pedido no Teams canal ' + cfg.CANAL_TEAMS_TESTE + '; prints de evidência; e-mail ao SMIT para ativação; retorno no Hike.',
      'LGPD: não peça nem repita dados pessoais de clientes; em exemplos, mascare telefones. Nunca peça ou mostre credenciais.',
    ].join('\n');
  }

  global.JKConhecimento = { regrasDoProcesso };
})(typeof window !== 'undefined' ? window : globalThis);
