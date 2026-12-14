# Changelog

Mudanças de regra de negócio (taxonomias, shortcodes, limites de copy, formato das queries) ficam registradas aqui.

## Não publicado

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
