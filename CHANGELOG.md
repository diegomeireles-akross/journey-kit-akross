# Changelog

Mudanças de regra de negócio (taxonomias, shortcodes, limites de copy, formato das queries) ficam registradas aqui.

## Não publicado

### Checklist por exceção
- O sistema verifica 8 itens só com os dados da OS: plataforma e título, e-mail corporativo, colunas, segmento, regras da query, variáveis do SMS, Checklist de Ativação gerado e etapa finalizada. Cada um mostra o resultado (verificado, divergência ou "ainda não dá para verificar"), a evidência e um botão **Contestar**.
- 13 itens ganham apoio: o app mostra o que já sabe (nome copiado, texto enviado, prints, datas), mas quem marca é a pessoa.
- A tela mostra primeiro divergências e pendências; os itens verificados ficam recolhidos por seção. O resumo no topo traz verificados, divergências, com você e feitos.
- "Não se aplica" nos itens condicionais (0_2, 0_3, 1_5, 2_2), registrado no histórico.
- **Mudança de texto de regra:** o item 1_0 passou a tratar só da execução no Query Studio e do volume; o conteúdo da query virou o item novo 1_6, automático. O item 0_3 foi reescrito para "Só canais Custom". Ids preservados; o 1_6 entrou no fim da seção.
- Progresso, pré-checagem da ativação e resumo da OS contam os itens verificados pelo sistema e trazem a evidência.
- Classificação completa e perguntas ao time em `docs/CHECKLIST.md`.

### Claude no app (API com a chave da pessoa)
- O app passa a se chamar **Akross Journey Kit** (título, barra lateral, README e resumo).
- Botão **Claude** na barra lateral: chave de API e modelo (Sonnet 5.5 por padrão; Opus 5.5 e Haiku 5.5 opcionais), guardados só em `localStorage` (`akross_claude`), fora de backup e resumo. Gasto estimado do mês na barra lateral.
- Briefing: "Análise do Claude" lê o PDF inteiro e devolve resumo, campos a corrigir (com "Aplicar"), copy, regras, contradições e perguntas.
- Segmento e queries: "Query com o Claude" usa o nome real da DE de entrada, as colunas com tipos e a amostra; devolve queries copiáveis, campos e tipos das DEs, filtros e pendências, com conferência automática (apelidos, Decimal 38, chave primária, só SELECT).
- Passo novo **Jornada**: desenho com entrada, automação, splits, envios e saídas (rascunho automático sem o Claude; desenho do Claude com passo a passo e riscos).
- "Perguntar ao Claude" no topo da OS: conversa por OS, com o contexto da OS e das regras, guardada na OS.
- `conhecimento.js` reúne as regras do processo enviadas em todo pedido; `ia.js` monta pedidos, valida respostas e calcula o custo.
- CSP passa a permitir `connect-src https://api.anthropic.com`. Sem chave configurada, o app continua sem nenhuma requisição externa.
- O resumo da OS inclui as queries do Claude, quando existem.
- Nenhuma regra de negócio dos geradores mudou.

### Fase 5 — extrator de PDF
- Memória: o PDF é lido página a página (renderiza, acha a grade, lê as células e libera canvas e tons de cinza antes da próxima). A decisão entre camada de texto e OCR vem de uma passada barata pelo texto de todas as páginas.
- OCR com 1 a 3 leitores do Tesseract em paralelo (scheduler), conforme os núcleos da máquina; se faltar memória para os extras, segue com os que subiram. Medição na OS 106990 (3 páginas, máquina de 2 núcleos): antes 41,4 s; com 1 leitor 35,1 s; com 2 leitores 28,4 s; com 3 leitores 30,4 s. Tempo e número de leitores ficam no histórico da OS.
- Transparência: "Campos do PDF não reconhecidos" (rótulo, valor e página, com botão de copiar) no fim do Briefing. Em OCR, cada campo guarda a confiança; abaixo de 70% aparece a marca "conferir · OCR N%" e um aviso no diagnóstico.
- Limiares da grade (`tinta` 245, `tintaTexto` 160, `linhaMin` 45%, `bordaMin` 90%), número de leitores e confiança mínima em `CFG`, com comentário do que cada um significa. Valores iguais aos anteriores.

### Fase 4 — acessibilidade e UX
- Contraste AA (4,5:1) para texto pequeno: `--ink-3` claro #75808a → #5f6a74, `--done` claro #16864f → #137544, `--ink-3` escuro #8794a0 → #95a2ae. Teste automático verifica todos os tokens de texto sobre os fundos nos dois temas.
- Tema segue o sistema (`prefers-color-scheme`) enquanto a pessoa não escolher; o botão Tema tem `aria-pressed`.
- Abas no padrão WAI-ARIA nos passos da OS e nos canais (tablist/tab/tabpanel, `aria-controls`, setas, Home/End, tabindex móvel). Os canais do briefing são botões de alternar só com `aria-pressed`.
- Foco preservado depois de redesenhos (checklist, itens copiáveis, abas de canal); ao trocar de passo pelo clique, o foco vai para o título do passo.
- Fila: link real no título e no número de cada OS (a linha continua clicável); pontos de status dos canais com texto para leitor de tela ("ok", "sem texto", "com erro").
- `html.js`: modelo de HTML com escape automático (`html\`…\``, `cru()`), com teste de `<`, `>`, aspas e `&`, para código novo. O HTML existente continua concatenado com `esc()`.
- Respeita `prefers-reduced-motion`; foco visível em todos os controles.

### Fase 3 — regras de copy e consistência
- **Regra nova (SMS):** detecção de GSM-7 × UCS-2 (160/153 e 70/67 caracteres por mensagem; tabela estendida conta 2) e estimativa de variáveis (`%%Campo%%`/`<<Campo>>`) por tamanho configurável por OS, padrão 15 (`SMS_TAMANHO_VARIAVEL`). Gera dois avisos novos (codificação UCS-2 e SMS em várias mensagens); o erro atual de acento e o limite literal de 160 continuam iguais. O contador mostra "com variáveis (estimado)", a codificação e o número de mensagens.
- **Fonte única de canais (`canais.js`):** lista, ordem, sufixos e domínios corporativos. Mudança de comportamento: o aviso "e-mail da estratégia pode não ser corporativo" passou a aceitar os mesmos domínios da correção de e-mail do extrator (claro, akross, embratel, netservicos, globalhitss); antes aceitava só claro.com.br e akross.com.br.
- **Leitura de taxonomia:** o sufixo `WPS` é reconhecido como WibPush (visto na OS 107035). Antes, o OCR o aproximava de `WPP` e marcava WhatsApp por engano. Os nomes gerados continuam com `_WIB`. A confirmar com o time qual é o sufixo oficial.
- `RULES_VERSION` e `RULES_REVIEWED_AT` em `conteudo.js`, exibidos no rodapé. O aviso do conflito de shortcode 6885 × 6887 aparece no painel de SMS do passo Canais.
- **Query:** opção "Amostra aleatória (ORDER BY NEWID())", desligada por padrão e só com TOP. Sem ela, o SQL gerado é idêntico ao anterior.

### Fase 2 — fluxo de trabalho
- "Exportar resumo" na OS: Markdown copiável e versão para impressão/PDF com identificação, nomes copiados (com data), queries finais, copy com o resultado da validação, checklist com data e notas, e histórico. Sem credenciais e sem nomes de pessoas.
- Reimportar PDF mostra a tabela campo | valor atual | valor do PDF com caixa por linha. Vêm marcados os campos vazios e os lidos do PDF anterior sem edição; edições à mão ficam desmarcadas. O histórico registra os campos alterados. Campos editados à mão passam a ser registrados em `o.editados`.
- Diagnóstico acionável: cada pendência tem "Ir ao campo" (abre o grupo, rola e foca) ou "Abrir <passo>".
- Fila: ordenação por Hike, OS, etapa, próximo passo, início, progresso e atualização; coluna "Atualizada"; aviso de vigência encerrada ou terminando em até 7 dias; filtro "Só em andamento".
- Excluir OS não pede mais confirmação: mostra "Desfazer" por 8 segundos.
- Texto do diagnóstico de copy passou a citar o passo "Canais" (antes "Copy").
- Nenhuma regra de negócio mudou.

### Fase 1 — integridade de dados e segurança
- **Checklist por canal (mudança de formato salvo):** ids estáveis `canal_<Canal>_<n>` no lugar dos posicionais. Migração automática (schemaVersion 2) reproduz o algoritmo antigo com os canais de cada OS e preserva `done`, `at` e `note`. O teste de caracterização dos ids posicionais foi substituído.
- Estado de interface (`_abrir` e qualquer chave iniciada por `_`) não é mais gravado nem exportado; a migração limpa o que já existia.
- `queriesDaOS()` não grava mais TOP e quarentena na OS: calcula os valores efetivos (o editado pela pessoa ou o sugerido). Sem mudança no SQL gerado.
- Progresso com cache por OS; digitação grava com debounce de 400 ms e a gravação é forçada ao sair da página ou trocar de aba.
- Falha de gravação mostra aviso persistente com "Baixar backup agora".
- Várias abas: aviso quando outra aba grava; gravação mescla por OS e não sobrescreve OS alterada em outra aba sem a pessoa decidir.
- Backup: data do último backup na barra lateral (destaque após 7 dias), aviso de LGPD, opção "sem dados pessoais", cifragem opcional com senha (AES-GCM + PBKDF2). Restaurar baixa antes uma cópia do estado atual e oferece Mesclar ou Substituir.
- "Limpar": apaga OS encerradas sem atualização há mais de N dias, com lista e backup automático antes.
- Bibliotecas em `./vendor` (pdf.js 3.11.174, Tesseract.js 5.1.1 com modelo `por`, PptxGenJS 3.12.0, IBM Plex), carregadas sob demanda; o app não faz nenhuma requisição externa, nem no OCR. CSP restritiva no `index.html`; o bootstrap do tema virou `tema.js`.
- Valores operacionais internos (shortcodes, sender profile, keyword, seed list e pasta, mensagem de teste no Teams, remetente, URLs e centros de custo) isolados no bloco `CONFIG` de `conteudo.js`, com sobrescrita opcional por `conteudo.local.js`. Os textos exibidos não mudaram.
- Nenhuma regra de negócio mudou.

### Fase 0 — rede de segurança
- Testes de caracterização em `tests/` (`npm test`, só `node:test`), rodando no GitHub Actions.
- `conteudo.js` e `hike-extrator.js` carregam também no Node.
- Regras puras de checklist e copy saíram de `app.js` para `regras.js` (`JKRegras`), sem mudança de comportamento.
- `JKGeradores.validarBase` passou a ser exportado (para teste).
- Nenhuma regra de negócio mudou.
- Limitação registrada em teste: "A9S7" numa taxonomia de linha única não é corrigido para "A97"; só há correção quando outra linha da OS vota pela forma certa.
