/*
 * Dados das OS: migração do formato salvo, limpeza do que não deve ser persistido, mescla entre
 * abas e backups, anonimização e cifragem de backup. Funções puras (sem DOM), testadas no Node.
 * Depende de: JKConteudo (conteudo.js) e JKRegras (regras.js).
 *
 * Formato salvo em localStorage "akross_jornadas_v1": { os: [OS…], schemaVersion }.
 * schemaVersion por OS:
 *   1 (ou ausente) — formato original;
 *   2 — ids estáveis no checklist "Por canal" e checks sem chaves de interface ("_…").
 */
(function (global) {
  'use strict';

  const R = global.JKRegras;
  const SCHEMA = 2;
  // Campos com nome ou e-mail de pessoas (removidos no "Backup sem dados pessoais").
  const PESSOAIS = ['requester', 'strategy', 'strategyEmail', 'developer', 'dbm'];
  const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

  // Remove do checklist o que é estado de interface: chaves e propriedades iniciadas por "_".
  function limparChecks(checks) {
    const out = {};
    Object.entries(checks || {}).forEach(([id, v]) => {
      if (id.startsWith('_')) return;
      if (v && typeof v === 'object') {
        const limpo = {};
        Object.entries(v).forEach(([k, x]) => { if (!k.startsWith('_')) limpo[k] = x; });
        if (Object.keys(limpo).length) out[id] = limpo;
      } else out[id] = v;
    });
    return out;
  }

  // Ids posicionais (schema 1) → ids estáveis "canal_<Canal>_<n>", preservando done, at e note.
  function migrarChecklist(o) {
    const mapa = R.mapaIdsAntigosDoChecklist(o.channels);
    const novos = {};
    Object.entries(o.checks || {}).forEach(([id, v]) => {
      const destino = mapa[id] || id;
      if (!(destino in novos) || mapa[id]) novos[destino] = v;
    });
    o.checks = novos;
  }

  // Normaliza uma OS de qualquer versão. Idempotente: rodar de novo não muda nada.
  function migrarOS(o) {
    o.channels = o.channels || (o.channel ? [o.channel] : []);
    o.messages = o.messages || {};
    o.checks = o.checks || {};
    o.events = o.events || [];
    o.segment = o.segment || {};
    o.query = o.query || {};
    o.copiados = o.copiados || {};
    o.tipos = o.tipos || {};
    const copies = {};
    Object.entries(o.copies || {}).forEach(([c, v]) => { copies[c] = typeof v === 'string' ? { texto: v } : (v || {}); });
    if (o.copy && o.channel && !copies[o.channel]) copies[o.channel] = { texto: o.copy };
    o.copies = copies;
    if ((Number(o.schemaVersion) || 1) < 2) migrarChecklist(o);
    o.checks = limparChecks(o.checks);
    o.schemaVersion = SCHEMA;
    return o;
  }

  // Cópia do estado pronta para gravar ou exportar (sem estado de interface).
  function paraPersistir(dados) {
    return { schemaVersion: SCHEMA, os: (dados.os || []).map(o => Object.assign({}, o, { checks: limparChecks(o.checks) })) };
  }

  const maisNova = (a, b) => String(a.updated || '') >= String(b.updated || '') ? a : b;

  // Mescla por id de OS; em conflito vence o "updated" mais recente (empate: fica a primeira lista).
  // excluir: ids apagados nesta aba, que não devem voltar pela outra lista.
  function mesclar(primeira, segunda, excluir) {
    const fora = new Set(excluir || []);
    const porId = new Map();
    (primeira || []).forEach(o => porId.set(o.id, o));
    const vindas = [], trocadas = [];
    (segunda || []).forEach(o => {
      if (fora.has(o.id)) return;
      const atual = porId.get(o.id);
      if (!atual) { porId.set(o.id, o); vindas.push(o.id); }
      else if (maisNova(atual, o) !== atual) { porId.set(o.id, o); trocadas.push(o.id); }
    });
    return { os: Array.from(porId.values()), vindas, trocadas };
  }

  // Gravação entre abas. "base" guarda o "updated" de cada OS na última leitura/gravação desta aba.
  // Uma OS editada aqui (sujas) cuja versão gravada mudou desde a base foi alterada também em outra
  // aba: é conflito e não é sobrescrita sem a pessoa decidir (forcar).
  function planejarGravacao(memoria, gravado, opcoes) {
    const op = Object.assign({ sujas: [], base: {}, excluidas: [], forcar: [] }, opcoes);
    const sujas = new Set(op.sujas), forcar = new Set(op.forcar), excluidas = new Set(op.excluidas);
    const deFora = new Map((gravado || []).map(o => [o.id, o]));
    const conflitos = [], gravar = [];
    const apagadasFora = [];
    (memoria || []).forEach(o => {
      const fora = deFora.get(o.id);
      deFora.delete(o.id);
      if (!fora) {
        // Já foi gravada antes e sumiu: outra aba apagou. Só volta se foi editada aqui.
        if (o.id in op.base && !sujas.has(o.id)) apagadasFora.push(o.id); else gravar.push(o);
        return;
      }
      const mudouFora = String(fora.updated || '') !== String(op.base[o.id] || '');
      if (sujas.has(o.id)) {
        if (mudouFora && !forcar.has(o.id)) { conflitos.push(o.id); gravar.push(fora); } else gravar.push(o);
      } else gravar.push(mudouFora ? maisNova(fora, o) : o);
    });
    // OS que só existem fora (criadas em outra aba) continuam, salvo as apagadas aqui.
    deFora.forEach((o, id) => { if (!excluidas.has(id)) gravar.push(o); });
    return { os: gravar.filter(o => !excluidas.has(o.id)), conflitos, apagadasFora };
  }

  // Backup sem dados pessoais: nomes dos campos pessoais e autores de comentários viram "[removido]",
  // e qualquer e-mail em qualquer texto da OS vira "[e-mail removido]".
  function anonimizar(dados) {
    const copia = paraPersistir(dados);
    copia.os = copia.os.map(o => {
      const a = JSON.parse(JSON.stringify(o).replace(EMAIL, '[e-mail removido]'));
      PESSOAIS.forEach(k => { if (a[k]) a[k] = '[removido]'; });
      Object.keys(a.sources || {}).forEach(k => { if (PESSOAIS.includes(k)) delete a.sources[k]; });
      (a.comments || []).forEach(c => { c.author = '[removido]'; });
      if (a.segment && a.segment.sourceComment) a.segment.sourceComment = '[removido]';
      return a;
    });
    copia.anonimizado = true;
    return copia;
  }

  // Reimportação: campos cujo valor no PDF difere do atual. Marcado por padrão quando o atual está vazio
  // ou veio do PDF anterior sem edição à mão (o.editados); edições manuais ficam desmarcadas.
  function diffReimportacao(o, valores) {
    const txt = (v) => String(v ?? '').trim();
    return Object.entries(valores || {}).filter(([k, v]) => txt(v) && txt(o[k]) !== txt(v)).map(([k, v]) => {
      const editado = !!(o.editados && o.editados[k]);
      const doPdf = !!(o.sources && o.sources[k]);
      return { campo: k, atual: o[k] ?? '', novo: v, editado, marcado: !txt(o[k]) || (doPdf && !editado) };
    });
  }

  // OS encerradas cuja última atualização é anterior a N dias.
  function encerradasAntigas(lista, dias, ehEncerrada, agora) {
    const limite = (agora || Date.now()) - dias * 864e5;
    return (lista || []).filter(o => ehEncerrada(o) && o.updated && Date.parse(o.updated) < limite);
  }

  // ------------------------------------------------- cifragem do backup (WebCrypto)
  // AES-GCM 256 com chave derivada da senha por PBKDF2-SHA256 (310 mil iterações).
  const ITERACOES = 310000;
  const b64 = (buf) => { let s = ''; new Uint8Array(buf).forEach(b => { s += String.fromCharCode(b); }); return btoa(s); };
  const deB64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function chave(senha, sal, iteracoes) {
    const subtle = global.crypto.subtle;
    const base = await subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey']);
    return subtle.deriveKey({ name: 'PBKDF2', salt: sal, iterations: iteracoes, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function cifrar(texto, senha) {
    const sal = global.crypto.getRandomValues(new Uint8Array(16)), iv = global.crypto.getRandomValues(new Uint8Array(12));
    const k = await chave(senha, sal, ITERACOES);
    const dados = await global.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(texto));
    return { formato: 'jornadas-akross-cifrado', versao: 1, kdf: 'PBKDF2-SHA256', iteracoes: ITERACOES, cifra: 'AES-GCM', sal: b64(sal), iv: b64(iv), dados: b64(dados) };
  }
  const estaCifrado = (j) => !!j && j.formato === 'jornadas-akross-cifrado';
  async function decifrar(pacote, senha) {
    const k = await chave(senha, deB64(pacote.sal), pacote.iteracoes || ITERACOES);
    try {
      const claro = await global.crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(pacote.iv) }, k, deB64(pacote.dados));
      return new TextDecoder().decode(claro);
    } catch (e) { throw new Error('senha incorreta ou arquivo alterado'); }
  }

  global.JKDados = { SCHEMA, PESSOAIS, limparChecks, migrarChecklist, migrarOS, paraPersistir, mesclar, planejarGravacao, diffReimportacao, anonimizar, encerradasAntigas, cifrar, decifrar, estaCifrado };
})(typeof window !== 'undefined' ? window : globalThis);
