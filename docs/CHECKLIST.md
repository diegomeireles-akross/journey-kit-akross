# Checklist por exceção

**Akross Journey Kit · dezembro de 2026**

## Contexto

O Akross Journey Kit apoia quem constrói jornadas no Salesforce Marketing Cloud para a Claro a partir da OS do Hike. O fluxo vai do PDF da
OS a nomes, queries, jornada, copy, checklist e ativação. O objetivo final é ativar uma jornada correta, testada e com evidências para o
SMIT. O checklist é o controle desse objetivo: nada pode sair do ar sem os itens resolvidos.

## Como funciona agora

O app confere sozinho o que os dados da OS permitem. Cada verificação mostra o resultado e a evidência usada. A pessoa vê primeiro as
divergências e o que só ela pode fazer; o que o sistema confirmou fica recolhido, com a evidência à vista e um botão **Contestar**.

| Tipo | O que o app faz | Quem conclui |
|---|---|---|
| **Automático** | Confirma ou refuta com os dados da OS. Estados: verificado, divergência ou "ainda não dá para verificar". | O sistema, quando confirma. A pessoa pode contestar e o item volta para ela. |
| **Com apoio** | A ação acontece fora do app (Marketing Cloud, Teams, e-mail). O app mostra o que já sabe: nome copiado, texto enviado, prints anexados, datas. | A pessoa. |
| **Julgamento humano** | Mostra o item, a nota e, quando cabe, "Não se aplica". | A pessoa. |

Nada é dado como feito por falta de dado: sem informação, o item fica "ainda não dá para verificar" e conta como pendente.

### Trilha de auditoria

- **Marcação da pessoa:** grava `done`, a data e `por: "pessoa"`.
- **Contestação e "Não se aplica":** gravam a data e entram no histórico da OS com o texto do item. A contestação registra também a evidência que o sistema tinha.
- **Verificações automáticas:** são recalculadas a cada abertura, a partir dos dados atuais da OS. Por isso uma correção posterior desfaz o "verificado" na hora.
- **Resumo da OS:** o documento de evidência ao SMIT traz cada item com "verificado pelo sistema" e a evidência, "não se aplica", "contestado" ou a data em que a pessoa marcou.

## Classificação dos itens

Legenda: **A** automático com os dados da OS · **B** com fonte externa (fora do alcance do app hoje; vira apoio) ·
**C** julgamento humano · **D** reescrito, fundido ou novo.

| Id | Item | Tipo | Como o app verifica ou apoia |
|---|---|---|---|
| 0_0 | Plataforma única e título sem taxonomia | A | Campo "Arquitetura Martech" com uma só plataforma do Marketing Cloud (o Hike escreve "SMC (Salesforce)") e título sem o padrão `aaaammdd_hike_MTC`. |
| 0_1 | E-mail do responsável corporativo | A | Domínio na lista de `canais.js`. Um e-mail ilegível (erro de leitura) vira divergência, não aprovação. |
| 0_2 | Aprovação de Produto | C, condicional | Apoio: mostra o campo "Pré-aprovado" da OS. Aceita "Não se aplica". |
| 0_3 | Credenciais e número da campanha | B → C, condicional, D | Reescrito para "Só canais Custom". Apoio: lista os canais Custom da OS. As credenciais continuam fora do app. |
| 0_4 | Colunas de personalização e medição | A | Campos marcados na query existem nos campos reais do segmento, e toda variável da copy tem coluna. Sem os campos reais colados, fica pendente. |
| 0_5 | Segmento localizado | A | Nome do segmento informado no app ou lido do comentário do DBM. |
| 1_0 | Query rodou no Query Studio | C, D | Reescrito: o conteúdo da query passou para o 1_6. Fica a execução no Query Studio e o volume conferido com o DBM. |
| 1_1 | DE de disparo criada | B → C | Apoio: nome da DE e se foi copiado no app. |
| 1_2 | DE de histórico criada | B → C | Apoio: nome da DE e se foi copiado. |
| 1_3 | Destinos e Data Actions das queries | B → C | Apoio: nomes QR_ e SQL copiados. |
| 1_4 | Automação em rascunho | B → C | Apoio: nome AUT_ copiado. |
| 1_5 | DE auxiliar | C, condicional | Aceita "Não se aplica". |
| 1_6 | Query confere com as regras (**novo**) | A, D | Prefixo `ent.`, telefone com 13 dígitos (SMS/RCS/WhatsApp), quarentena e TOP quando a base passa de 500 mil, na query gerada pelo app. |
| 2_0 | Entrada e reentrada | C | Apoio: recorrência da OS e nome da jornada. |
| 2_1 a 2_4 | Splits, waits, Validate e descrição | C | Configuração no canvas, sem como verificar daqui. |
| 2_2 | Wait by Attribute | C, condicional | Aceita "Não se aplica". |
| 2_5 | Criativos nas atividades | C | Apoio: canais sem texto ou com erro de copy no app. |
| 2_6 | Nenhum disparo no fim de semana | C | Sem apoio. Ver a pergunta 2 em "Perguntas ao time". |
| SMS_0 a SMS_2 | Split por operadora, Message Definition, blockout | C | Configuração no Marketing Cloud. |
| SMS_3 | Variáveis em `%%Campo%%` | A | Nenhuma variável `<<…>>` no texto de SMS do app. |
| RCS_0 | Split, janela, retentativas | C | Apoio: flag de RCS marcada na query. |
| E-mail_0 | Tracking, unsub, STO | C | Apoio: tag de tracking e `%%unsub_center_url%%` no HTML do app. |
| Push_0 | Opt-in, Phone_PUSH, ação de clique | C | Apoio: `Phone_PUSH` marcado na query. |
| WibPush_0 | Template, texto estático, sufixo | C | Apoio: texto sem acento, emoji ou variável e sufixo `_WIB` nos nomes. |
| WhatsApp_0 | Template aprovado | C | Configuração no Marketing Cloud. |
| 4_0 a 4_2 | Jornada de teste e pedido no Teams | C | Ação fora do app. |
| 4_3 | Prints recebidos | C | Apoio: prints anexados no passo Ativação, só nesta aba. |
| 4_4 | Checklist de Ativação preenchido | A | PPT gerado no app, com os canais da OS (pelo histórico). |
| 4_5 | Aprovação do solicitante | C | A nota guarda quem aprovou e quando. |
| 5_0 | E-mail ao SMIT | C | Apoio: texto do e-mail copiado no app. |
| 5_1 | Confirmação do SMIT | C | Ação fora do app. |
| 5_2 | Agendamento da automação | C | Apoio: End Date igual ao fim da OS e recorrência. |
| 5_3 | Ticket do Hike finalizado | A | Etapa registrada no app: Produção ou Finalização. Depende de a etapa estar atualizada. |
| 5_4 | Evidências ao solicitante | C | Apoio: texto do e-mail de evidências copiado. |

**Contagem:** 8 automáticos, 13 com apoio, 19 de julgamento humano (3 deles com "Não se aplica"), 2 reescritos e 1 novo.

## Por que o controle continua garantido

- **Nenhum item foi removido.** O 1_0 foi dividido: o conteúdo da query virou o 1_6, automático, e a execução no Query Studio continua com a pessoa.
- **O sistema só conclui com dado presente e coerente.** Falta de dado vira pendência, e dado ilegível vira divergência.
- **Toda decisão do sistema é contestável e auditável**, pela evidência e pelo histórico da OS.
- **Ações no Marketing Cloud continuam humanas.** Configuração no canvas, testes, aprovação e SMIT não são marcados pelo app.

## Perguntas ao time

1. **"Arquitetura Martech" é o campo certo para "plataforma única"?** Hoje o app aceita qualquer grafia do Marketing Cloud, como "SMC (Salesforce)" na OS 106990, desde que seja uma só.
2. **Item 2_6 × recorrência:** o 2_6 ("nenhum disparo no fim de semana") vale para jornadas com recorrência "Diário", como a 106990?
3. **Item 2_0 × reentrada:** o 2_0 cita "No re-entry ou Re-entry only after exiting". Jornadas diárias com quarentena não precisam de "Re-entry anytime"?
4. **Filtro de superabordagem:** o 1_0 mantém `NBP_ADS_FLAG = 1` como padrão, mas na 106990 o DBM indicou outro filtro de CAP. Vale sempre o filtro indicado pelo DBM?
5. **`brasilcenter.com.br`:** é domínio corporativo? Ele não está na lista.

## Próximos passos recomendados

| Prioridade | Melhoria | Por quê |
|---|---|---|
| Alta | Verificar a query do Claude, além da gerada pelo app, no item 1_6 | Para segmentos fora do padrão, a query usada é a do Claude. |
| Alta | Leitura do Claude preencher o checklist com as regras da OS (DDDs, exclusões, canal exclusivo) como itens próprios da OS | As regras escondidas na descrição viram controles explícitos. |
| Média | Conector do Marketing Cloud (API do SFMC) para confirmar DEs, queries e automação criadas | Os itens 1_1 a 1_4 e 5_2 passariam a automáticos. Exige credencial de API, liberação de TI e custo; fica para depois da validação. |
| Média | Leitura de e-mails (confirmação do SMIT, aprovação do solicitante) | Os itens 4_5 e 5_1 ganhariam evidência. Exige conector de e-mail e aval de LGPD. |
| Baixa | Ordem de exibição configurável dentro das seções (5_4 antes de 5_0) | A ordem lógica difere da ordem dos ids, que não podem mudar. |
