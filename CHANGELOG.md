# Changelog

Mudanças de regra de negócio (taxonomias, shortcodes, limites de copy, formato das queries) ficam registradas aqui.

## Não publicado

### Fase 0 — rede de segurança
- Testes de caracterização em `tests/` (`npm test`, só `node:test`), rodando no GitHub Actions.
- `conteudo.js` e `hike-extrator.js` carregam também no Node.
- Regras puras de checklist e copy saíram de `app.js` para `regras.js` (`JKRegras`), sem mudança de comportamento.
- `JKGeradores.validarBase` passou a ser exportado (para teste).
- Nenhuma regra de negócio mudou.
- Limitação registrada em teste: "A9S7" numa taxonomia de linha única não é corrigido para "A97"; só há correção quando outra linha da OS vota pela forma certa.
