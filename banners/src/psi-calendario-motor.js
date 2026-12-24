/* Motor do calendário avaliativo (moodle-tiles-liberacao-exata)
   Copyright (c) 2026 Guilherme Martins. Todos os direitos reservados.
   Uso, cópia e modificação dependem de autorização por escrito (ver LICENSE).
   https://github.com/Guilherme-Martins-Dev/moodle-tiles-liberacao-exata

   Código ÚNICO do novo modo "calendario_avaliativo": o gerador o carrega com require() e o runtime
   (psi-avaliacoes.js) o recebe empacotado no mesmo bloco de base64. Assim os prazos mostrados no
   guia de configuração e os calculados na sala saem da mesma função (paridade por construção).

   Nada aqui toca o DOM. Todas as datas são instantes (ms desde 1970) e as contas de calendário
   (somar dias, formatar) usam o fuso da instituição (calendario.timezone), nunca o do computador.

   Conceitos (especificação v1.3):
   · Duas referências independentes: course.startdate (início, D+0) e course.enddate (término,
     instante EXCLUSIVO). Nunca se deduz o término por duração fixa.
   · NP1 e NP2 encerram no término e se sobrepõem. A Final começa no término, dura o que for
     aprovado e depende de elegibilidade por nota, conferida pela restrição nativa do Moodle.
   · O plugin "Data relativa" pode não alcançar o instante exato. A diferença entre a janela
     nativa e a real é a folga, sempre >= 0, derivada aqui (nunca escrita no JSON).
   · Valores ausentes (null) são pendências: não habilitam nada e não viram zero. */
(function () {
  'use strict';

  var VERSAO = 2;
  var DIA_MS = 86400000;
  var TIPOS_VALIDOS = ['quiz', 'assign'];
  var UNIDADES = { minutos: 60000, horas: 3600000, dias: 86400000 };
  var ABERTURAS = ['exata', 'meses', 'conservadora'];
  var PADRAO = {
    limiteDias: 59,
    limiteSemanas: 52,
    excluirTermos: ['segunda chamada', '2 chamada', 'excepcional', 'reposicao', 'lancamento', 'lancamentos'],
  };

  // ======================================================================
  // Texto
  // ======================================================================
  function norm(t) {
    return String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function inteiro(v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v; }

  // ======================================================================
  // Fuso da instituição (Intl: sem depender do fuso do computador)
  // ======================================================================
  var formatadores = {};
  function formatador(tz) {
    if (!formatadores[tz]) {
      formatadores[tz] = new Intl.DateTimeFormat('en-US', {
        timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
        hour: 'numeric', minute: 'numeric', second: 'numeric',
      });
    }
    return formatadores[tz];
  }
  function fusoValido(tz) {
    try { formatador(tz).format(new Date(0)); return true; } catch (e) { return false; }
  }
  // Hora de parede no fuso: { a, m (1-12), d, h, mi, s }.
  function partes(ms, tz) {
    var r = {}, ps = formatador(tz).formatToParts(new Date(ms));
    for (var i = 0; i < ps.length; i++) if (ps[i].type !== 'literal') r[ps[i].type] = +ps[i].value;
    return { a: r.year, m: r.month, d: r.day, h: r.hour % 24, mi: r.minute, s: r.second };
  }
  // Instante da hora de parede (m 1-12; d, h, mi, s podem estourar: o calendário normaliza).
  function instante(a, m, d, h, mi, s, tz) {
    var alvo = Date.UTC(a, m - 1, d, h || 0, mi || 0, s || 0), palpite = alvo;
    for (var i = 0; i < 3; i++) {
      var p = partes(palpite, tz), visto = Date.UTC(p.a, p.m - 1, p.d, p.h, p.mi, p.s);
      if (visto === alvo) break;
      palpite += alvo - visto;
    }
    return palpite;
  }
  // Soma n dias de calendário (não 24 h) mantendo a hora de parede no fuso.
  function somarDias(ms, n, tz) {
    var p = partes(ms, tz);
    return instante(p.a, p.m, p.d + n, p.h, p.mi, p.s, tz);
  }
  // Soma n meses civis, limitando ao último dia do mês de destino (31/01 + 1 = 28 ou 29/02).
  function somarMeses(ms, n, tz) {
    var p = partes(ms, tz), alvo = p.m - 1 + n, a = p.a + Math.floor(alvo / 12), m = ((alvo % 12) + 12) % 12;
    var ultimo = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
    return instante(a, m + 1, Math.min(p.d, ultimo), p.h, p.mi, p.s, tz);
  }
  // Dias de calendário entre duas datas (ignora a hora).
  function diasEntre(de, ate, tz) {
    var x = partes(de, tz), y = partes(ate, tz);
    return Math.round((Date.UTC(y.a, y.m - 1, y.d) - Date.UTC(x.a, x.m - 1, x.d)) / DIA_MS);
  }
  var MESES_NOME = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  function p2(v) { return (v < 10 ? '0' : '') + v; }
  // "14/03/2027" ou, com hora, "14/03/2027 23:59".
  function formatar(ms, tz, comHora) {
    var p = partes(ms, tz), r = p2(p.d) + '/' + p2(p.m) + '/' + p.a;
    return comHora ? r + ' ' + p2(p.h) + ':' + p2(p.mi) : r;
  }
  // Como o Moodle pt_BR escreve: "15 março 2027, 00:00".
  function formatarMoodle(ms, tz) {
    var p = partes(ms, tz);
    return p.d + ' ' + MESES_NOME[p.m - 1] + ' ' + p.a + ', ' + p2(p.h) + ':' + p2(p.mi);
  }
  // Data de parede "AAAA-MM-DD" ou "AAAA-MM-DDTHH:MM[:SS]" interpretada no fuso -> instante, ou null.
  function lerIso(txt, tz) {
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(String(txt).trim());
    return m ? instante(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0), tz) : null;
  }

  // ======================================================================
  // Configuração: validação e normalização
  // ======================================================================
  function dataValida(t, tz) { return typeof t === 'string' && lerIso(t, tz) != null; }
  function percentual(v) { return typeof v === 'number' && isFinite(v) && v >= 0 && v <= 100; }

  // O que ainda falta para habilitar a Final em produção.
  function pendenciasFinal(a) {
    var p = [], el = a.elegibilidade || {};
    if (a.duracaoDias == null && !a.semEncerramento) p.push('duracaoDias (duração ou data limite da Final)');
    if (el.itemNota == null) p.push('elegibilidade.itemNota (item de nota oficial)');
    if (el.minimoPercentualInclusivo == null) p.push('elegibilidade.minimoPercentualInclusivo');
    if (el.maximoPercentualExclusivo == null) p.push('elegibilidade.maximoPercentualExclusivo');
    if (el.criterioConsolidacao == null) p.push('elegibilidade.criterioConsolidacao (quando a média está consolidada)');
    if (el.criterioConfirmado !== true) p.push('elegibilidade.criterioConfirmado (critério aprovado pela instituição)');
    return p;
  }

  // Devolve { erros, avisos, cfg }. cfg só é confiável quando erros está vazio. Não altera a entrada.
  function normalizar(entrada) {
    var erros = [], avisos = [], e = entrada || {};
    function erro(t) { erros.push(t); }

    var cal = e.calendario || {}, plug = cal.plugin || {};
    var cfg = {
      referenciaInicio: cal.referenciaInicio || 'course.startdate',
      referenciaTermino: cal.referenciaTermino || 'course.enddate',
      timezone: cal.timezone || 'America/Fortaleza',
      limiteDias: cal.limiteDiasPlugin == null ? PADRAO.limiteDias : cal.limiteDiasPlugin,
      limiteSemanas: cal.limiteSemanasPlugin == null ? PADRAO.limiteSemanas : cal.limiteSemanasPlugin,
      plugin: {
        zeroSuportado: plug.zeroSuportado == null ? null : plug.zeroSuportado,
        menorUnidade: plug.menorUnidade == null ? null : plug.menorUnidade,
        aposTermino: plug.aposTermino !== false,
      },
      inicioExplicito: cal.inicioExplicito || null,
      terminoExplicito: cal.terminoExplicito || null,
      avaliacoes: {}, ordem: [],
    };
    var tz = cfg.timezone;
    if (e.modo !== 'calendario_avaliativo') erro('modo deve ser "calendario_avaliativo"');
    if (cfg.referenciaInicio !== 'course.startdate') erro('calendario.referenciaInicio: só "course.startdate" é suportado');
    if (cfg.referenciaTermino !== 'course.enddate') erro('calendario.referenciaTermino: só "course.enddate" é suportado');
    if (!fusoValido(tz)) erro('calendario.timezone inválido: ' + tz);
    if (cal.duracaoDias !== undefined) erro('calendario.duracaoDias não é mais aceito: o término vem de course.enddate');
    if (!inteiro(cfg.limiteDias) || cfg.limiteDias < 1) erro('calendario.limiteDiasPlugin deve ser um inteiro >= 1');
    if (!inteiro(cfg.limiteSemanas) || cfg.limiteSemanas < 1) erro('calendario.limiteSemanasPlugin deve ser um inteiro >= 1');
    if (cfg.plugin.zeroSuportado !== null && typeof cfg.plugin.zeroSuportado !== 'boolean') erro('calendario.plugin.zeroSuportado deve ser true, false ou omitido (a validar)');
    if (cfg.plugin.menorUnidade !== null && !UNIDADES[cfg.plugin.menorUnidade]) erro('calendario.plugin.menorUnidade deve ser "minutos", "horas" ou "dias"');
    ['inicioExplicito', 'terminoExplicito'].forEach(function (c) {
      if (cfg[c] != null && !(fusoValido(tz) && dataValida(cfg[c], tz))) erro('calendario.' + c + ' deve ser "AAAA-MM-DD" ou "AAAA-MM-DDTHH:MM"');
    });

    var r = e.restricoes || {};
    cfg.restricoes = {
      secoes: r.secoes !== false,
      atividades: r.atividades !== false,
      tiposAtividades: r.tiposAtividades || TIPOS_VALIDOS.slice(),
      herdarPeriodoDaSecao: r.herdarPeriodoDaSecao !== false,
      excluir: r.excluir || [],
      excecoes: r.excecoes || [],
    };
    if (!Array.isArray(cfg.restricoes.tiposAtividades) || !cfg.restricoes.tiposAtividades.length) erro('restricoes.tiposAtividades deve ser uma lista não vazia');
    else cfg.restricoes.tiposAtividades.forEach(function (t) { if (TIPOS_VALIDOS.indexOf(t) < 0) erro('restricoes.tiposAtividades: tipo não suportado "' + t + '" (use quiz e/ou assign)'); });
    if (!Array.isArray(cfg.restricoes.excluir)) erro('restricoes.excluir deve ser uma lista de nomes');
    if (!Array.isArray(cfg.restricoes.excecoes)) erro('restricoes.excecoes deve ser uma lista');

    var n = e.navegacao || {};
    cfg.navegacao = { destinoSeguro: n.destinoSeguro || null, excluirTermos: n.excluirTermos || PADRAO.excluirTermos };
    if (cfg.navegacao.destinoSeguro != null && typeof cfg.navegacao.destinoSeguro !== 'string') erro('navegacao.destinoSeguro deve ser o título de uma seção');

    var av = e.avaliacoes, finais = 0;
    if (!av || typeof av !== 'object' || !Object.keys(av).length) erro('avaliacoes: defina ao menos uma avaliação');
    else {
      var vistos = {};
      Object.keys(av).forEach(function (k) {
        var a = av[k] || {}, ali = a.aliases, rot = 'avaliacoes.' + k;
        if (!/^[A-Za-z0-9_]+$/.test(k)) erro(rot + ': a chave deve ter só letras, números e _');
        if (!Array.isArray(ali) || !ali.length || ali.some(function (x) { return typeof x !== 'string' || !norm(x); })) { erro(rot + '.aliases deve ser uma lista de textos não vazios'); ali = []; }
        var normais = ali.map(norm);
        normais.forEach(function (x, i) {
          if (normais.indexOf(x) !== i) erro(rot + ': alias repetido "' + ali[i] + '"');
          if (vistos[x] && vistos[x] !== k) erro('alias "' + ali[i] + '" repetido em ' + vistos[x] + ' e ' + k);
          vistos[x] = k;
        });
        var out = { chave: k, rotulo: a.rotulo || k, aliases: ali, aliasesNorm: normais, final: a.inicio === 'course.enddate' };
        if (out.final) {
          finais++;
          out.inicio = { tipo: 'termino' };
          out.duracaoDias = a.duracaoDias == null ? null : a.duracaoDias;
          out.semEncerramento = a.semEncerramento === true;
          if (out.semEncerramento && out.duracaoDias !== null) erro(rot + ': use duracaoDias ou semEncerramento, não os dois');
          if (out.duracaoDias !== null && (!inteiro(out.duracaoDias) || out.duracaoDias < 1)) erro(rot + '.duracaoDias deve ser um inteiro >= 1 ou null (pendente)');
          var el = a.elegibilidade || {};
          if (el.fonte !== 'restricao_nativa_nota') erro(rot + '.elegibilidade.fonte deve ser "restricao_nativa_nota"');
          var min = el.minimoPercentualInclusivo, max = el.maximoPercentualExclusivo;
          if (min != null && !percentual(min)) erro(rot + '.elegibilidade.minimoPercentualInclusivo deve estar entre 0 e 100');
          if (max != null && !percentual(max)) erro(rot + '.elegibilidade.maximoPercentualExclusivo deve estar entre 0 e 100');
          if (percentual(min) && percentual(max) && min >= max) erro(rot + '.elegibilidade: o mínimo deve ser menor que o máximo');
          out.elegibilidade = el;
          out.pendencias = pendenciasFinal(out);
          out.ocultarAntes = true;
        } else {
          var ini = a.inicio || {};
          if (ini.tipo !== 'dias' && ini.tipo !== 'meses_civis') erro(rot + '.inicio deve ser { tipo: "dias" | "meses_civis", valor } ou "course.enddate"');
          else if (!inteiro(ini.valor) || ini.valor < 0) erro(rot + '.inicio.valor deve ser um inteiro >= 0');
          if (a.encerramento !== 'course.enddate') erro(rot + '.encerramento deve ser "course.enddate"');
          out.inicio = { tipo: ini.tipo, valor: ini.valor };
          out.semAberturaPlugin = a.aberturaRelativaPlugin === false;
          out.aberturaNativa = a.aberturaNativa || 'exata';
          if (ABERTURAS.indexOf(out.aberturaNativa) < 0) erro(rot + '.aberturaNativa deve ser "exata", "meses" ou "conservadora"');
          if (!out.semAberturaPlugin && ini.valor === 0) erro(rot + ': abertura em D+0 não usa condição no plugin; informe "aberturaRelativaPlugin": false');
          if (out.semAberturaPlugin && ini.valor !== 0) erro(rot + ': "aberturaRelativaPlugin": false só vale para abertura em D+0');
          out.ocultarAntes = a.ocultarAntesDaAbertura === true;
          out.pendencias = [];
        }
        out.pronta = !out.pendencias.length;
        cfg.avaliacoes[k] = out;
        cfg.ordem.push(k);
      });
      if (finais > 1) erro('só uma avaliação pode começar em course.enddate');
    }
    (Array.isArray(cfg.restricoes.excecoes) ? cfg.restricoes.excecoes : []).forEach(function (x, i) {
      var rt = 'restricoes.excecoes[' + i + ']';
      if (!x || typeof x.atividade !== 'string' || !norm(x.atividade)) erro(rt + '.atividade deve ser o nome da atividade');
      if (!x || !cfg.avaliacoes[x.secao]) erro(rt + '.secao deve ser uma chave de avaliacoes (a seção em que a atividade está)');
      var j = x && x.janela;
      if (!j || !inteiro(j.inicio) || !inteiro(j.encerramento) || j.inicio < 0 || j.inicio >= j.encerramento) erro(rt + '.janela deve ter inicio < encerramento (inteiros >= 0, em dias desde D+0)');
    });

    if (!erros.length) {
      if (cfg.plugin.zeroSuportado !== true && cfg.plugin.aposTermino) {
        avisos.push('encerramento pelo plugin usa folga de 1 ' + { minutos: 'minuto', horas: 'hora', dias: 'dia' }[cfg.plugin.menorUnidade || 'dias']
          + (cfg.plugin.menorUnidade ? '' : ' (menor unidade não confirmada: informe calendario.plugin.menorUnidade)')
          + '; valide no AVA se o plugin aceita 0 e informe calendario.plugin.zeroSuportado');
      }
      cfg.ordem.forEach(function (k) {
        var a = cfg.avaliacoes[k];
        if (a.pendencias.length) avisos.push(a.rotulo + ' NÃO habilitada em produção; falta: ' + a.pendencias.join('; '));
      });
    }
    return { erros: erros, avisos: avisos, cfg: erros.length ? null : cfg };
  }

  // ======================================================================
  // Plugin "Data relativa": conversão e folgas
  // ======================================================================
  // Dias exatos até limiteDias; acima, semanas (abertura para baixo, encerramento para cima).
  function converter(dias, papel, cfg) {
    if (!inteiro(dias) || dias < 0) throw new Error('deslocamento inválido: ' + dias);
    if (dias <= cfg.limiteDias) return { n: dias, u: 'dias', dias: dias };
    var n = papel === 'abertura' ? Math.floor(dias / 7) : Math.ceil(dias / 7);
    if (n > cfg.limiteSemanas) throw new Error('D+' + dias + ' exige ' + n + ' semanas, acima do limite do plugin (' + cfg.limiteSemanas + ')');
    return { n: n, u: 'semanas', dias: n * 7 };
  }
  // Menor passo em torno do término: 0 se o plugin aceitar zero; senão 1 da menor unidade
  // confirmada (sem confirmação, 1 dia, que nunca fecha cedo).
  function margem(cfg) {
    if (cfg.plugin.zeroSuportado === true) return { n: 0, u: cfg.plugin.menorUnidade || 'dias' };
    return { n: 1, u: cfg.plugin.menorUnidade || 'dias' };
  }
  function somarUnidade(ms, n, u, tz) { return u === 'dias' ? somarDias(ms, n, tz) : ms + n * UNIDADES[u]; }

  // ======================================================================
  // Janelas
  // ======================================================================
  // base: { inicio, termino } em ms (course.startdate e course.enddate).
  function validarBase(base) {
    if (!base || base.inicio == null) return 'data de início do curso ausente';
    if (base.termino == null) return 'data de término do curso ausente';
    if (base.termino <= base.inicio) return 'data de término anterior ou igual à de início';
    return null;
  }
  function aberturaReal(a, base, tz) {
    if (a.final) return base.termino;
    return a.inicio.tipo === 'meses_civis' ? somarMeses(base.inicio, a.inicio.valor, tz) : somarDias(base.inicio, a.inicio.valor, tz);
  }
  // Janela real e nativa de uma avaliação. nativoInicio null = sem condição de abertura no plugin;
  // realFim/nativoFim null = prazo pendente. invalida = o período não cabe no curso.
  function janela(cfg, a, base) {
    var tz = cfg.timezone, m = margem(cfg);
    var realInicio = aberturaReal(a, base, tz);
    var realFim = a.final ? (a.duracaoDias == null ? null : somarDias(base.termino, a.duracaoDias, tz)) : base.termino;
    var nativoInicio = null, nativoFim = null, abertura = null, encerramento = null;
    if (a.final) {
      if (m.n === 0) { nativoInicio = realInicio; abertura = { ref: 'apos_termino', n: 0, u: m.u }; }
      else { nativoInicio = somarUnidade(base.termino, -m.n, m.u, tz); abertura = { ref: 'antes_termino', n: m.n, u: m.u }; }
      if (a.semEncerramento) encerramento = { ref: 'sem_fim' };
      else if (a.duracaoDias != null) {
        var d = converter(a.duracaoDias, 'encerramento', cfg);
        nativoFim = somarDias(base.termino, d.dias, tz);
        encerramento = { ref: 'apos_termino', n: d.n, u: d.u };
      }
    } else {
      if (!a.semAberturaPlugin) {
        if (a.aberturaNativa === 'meses' && a.inicio.tipo === 'meses_civis') { nativoInicio = realInicio; abertura = { ref: 'apos_inicio', n: a.inicio.valor, u: 'meses' }; }
        else {
          var dias = a.aberturaNativa === 'conservadora' && a.inicio.tipo === 'meses_civis' ? 28 * a.inicio.valor : diasEntre(base.inicio, realInicio, tz);
          var c = converter(dias, 'abertura', cfg);
          nativoInicio = somarDias(base.inicio, c.dias, tz);
          abertura = { ref: 'apos_inicio', n: c.n, u: c.u };
        }
      }
      if (cfg.plugin.aposTermino) { nativoFim = somarUnidade(base.termino, m.n, m.u, tz); encerramento = { ref: 'apos_termino', n: m.n, u: m.u }; }
      else { nativoFim = base.termino; encerramento = { ref: 'data_exata' }; }
    }
    return {
      chave: a.chave, final: !!a.final, pronta: a.pronta, ocultarAntes: !!a.ocultarAntes,
      realInicio: realInicio, realFim: realFim, nativoInicio: nativoInicio, nativoFim: nativoFim,
      invalida: realFim != null && realInicio >= realFim,
      folgaInicioMs: nativoInicio == null ? 0 : Math.max(realInicio - nativoInicio, 0),
      folgaFimMs: nativoFim == null || realFim == null ? 0 : Math.max(nativoFim - realFim, 0),
      plugin: { abertura: abertura, encerramento: encerramento },
    };
  }
  // Exceção de uma atividade (dias desde D+0): só encurta a janela da seção, nunca amplia.
  function intersecao(cfg, j, base, excecao) {
    var tz = cfg.timezone, r = {}, k;
    for (k in j) r[k] = j[k];
    r.realInicio = Math.max(j.realInicio, somarDias(base.inicio, excecao.inicio, tz));
    var fim = somarDias(base.inicio, excecao.encerramento, tz);
    r.realFim = j.realFim == null ? fim : Math.min(j.realFim, fim);
    if (r.realFim < r.realInicio) r.realFim = r.realInicio;
    return r;
  }
  function calcular(cfg, base) {
    var r = {};
    cfg.ordem.forEach(function (k) { r[k] = janela(cfg, cfg.avaliacoes[k], base); });
    return r;
  }

  // Estado num instante. elegibilidade (só Final): 'elegivel' | 'nao_elegivel' | 'nota_pendente' |
  // ausente (sem evidência). real: calendário; nativoAberto: o que o plugin permite pelo tempo;
  // visual: o que a tela deve fazer.
  function estado(j, agora, elegibilidade) {
    var real;
    if (j.invalida) real = 'indeterminado';
    else if (agora < j.realInicio) real = 'aguardando';
    else if (j.realFim != null && agora >= j.realFim) real = 'encerrado';
    else if (!j.final) real = 'disponivel';
    else if (!j.pronta) real = 'indeterminado';
    else real = elegibilidade === 'elegivel' ? 'disponivel' : elegibilidade === 'nao_elegivel' || elegibilidade === 'nota_pendente' ? elegibilidade : 'indeterminado';
    var nativoAberto = (j.nativoInicio == null || agora >= j.nativoInicio) && (j.nativoFim == null || agora < j.nativoFim);
    var oculto = j.final ? real !== 'disponivel' && !(real === 'encerrado' && elegibilidade === 'elegivel') : real === 'aguardando' && j.ocultarAntes;
    var visual = real === 'disponivel' ? 'disponivel'
      : real === 'indeterminado' && !j.final ? 'indeterminado'
      : oculto ? 'oculto'
      : !nativoAberto ? 'bloqueio-nativo'
      : real === 'aguardando' ? 'travado-script' : 'encerrado-script';
    return { real: real, nativoAberto: nativoAberto, visual: visual, oculto: oculto };
  }
  // Próximo instante em que alguma janela muda de estado (real ou nativo), ou null.
  function proximaTransicao(janelas, agora) {
    var m = null;
    Object.keys(janelas).forEach(function (k) {
      var j = janelas[k];
      [j.realInicio, j.realFim, j.nativoInicio, j.nativoFim].forEach(function (t) { if (t != null && t > agora && (m === null || t < m)) m = t; });
    });
    return m;
  }

  // ======================================================================
  // Identificação de seções por nome/alias (normalizado, inequívoco)
  // ======================================================================
  // Chave da avaliação cujo alias aparece no texto, ou null. Textos de segunda chamada/excepcional
  // (navegacao.excluirTermos) e textos que casam com mais de uma avaliação não são aceitos.
  function avaliacaoEm(cfg, texto) {
    var n = ' ' + norm(texto) + ' ', achadas = {};
    if (!norm(texto)) return null;
    for (var i = 0; i < cfg.navegacao.excluirTermos.length; i++) {
      var t = norm(cfg.navegacao.excluirTermos[i]);
      if (t && n.indexOf(' ' + t + ' ') >= 0) return null;
    }
    cfg.ordem.forEach(function (k) {
      cfg.avaliacoes[k].aliasesNorm.forEach(function (al) {
        if (n.indexOf(' ' + al + ' ') >= 0) { achadas[k] = Math.max(achadas[k] || 0, al.length); }
      });
    });
    var chaves = Object.keys(achadas);
    // Mais de uma avaliação no mesmo texto = ambíguo.
    return chaves.length === 1 ? chaves[0] : null;
  }

  // ======================================================================
  // Data de início do curso: leitura das restrições nativas
  // ======================================================================
  var MESES = { jan: 1, fev: 2, feb: 2, mar: 3, abr: 4, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, set: 9, sep: 9, out: 10, oct: 10, nov: 11, dez: 12, dec: 12 };
  var RE_DIRECAO = /\b(a partir de|de|desde|from|ate|até|antes de|before|until)\s*[:,]?\s*$/i;
  // Todas as datas do texto (dd/mm/aaaa ou "21 outubro 2026", com hora se houver) e a direção da
  // palavra que as precede: 'de' (abertura), 'ate' (encerramento) ou null.
  function lerDatas(texto) {
    var t = String(texto), r = [], re = /\b(\d{1,2})(?:\/(\d{1,2})\/|º?\s+(?:de\s+)?([A-Za-zÀ-ÿ]{3,})\.?\s+(?:de\s+)?)(\d{4})\b/g, m;
    while ((m = re.exec(t))) {
      var mes = m[2] ? +m[2] : MESES[norm(m[3]).slice(0, 3)];
      if (!mes || mes < 1 || mes > 12) continue;
      var h = /^\s*(?:,|às|as|-)?\s*(\d{1,2}):(\d{2})/.exec(t.slice(m.index + m[0].length));
      var antes = RE_DIRECAO.exec(t.slice(Math.max(0, m.index - 24), m.index)), dir = null;
      if (antes) dir = /^(ate|até|antes de|before|until)$/i.test(antes[1]) ? 'ate' : 'de';
      r.push({ a: +m[4], m: mes, d: +m[1], h: h ? +h[1] : 0, mi: h ? +h[2] : 0, dir: dir, comHora: !!h });
    }
    return r;
  }

  // Datas-base a partir de observações { chave, dir, a, m, d, h, mi } das restrições nativas.
  // Término: "Até" de NP1/NP2 menos a margem. Início: "De" de uma abertura invertível.
  // Devolve { inicio, termino } (cada um pode ser null) ou { erro }.
  function inferirBase(cfg, observacoes) {
    var tz = cfg.timezone, m = margem(cfg), inicios = [], terminos = [];
    observacoes.forEach(function (o) {
      var a = cfg.avaliacoes[o.chave];
      if (!a || a.final) return;
      var ms = instante(o.a, o.m, o.d, o.h, o.mi, 0, tz);
      if (o.dir === 'ate') terminos.push(cfg.plugin.aposTermino ? somarUnidade(ms, -m.n, m.u, tz) : ms);
      else if (o.dir === 'de' && !a.semAberturaPlugin) {
        if (a.inicio.tipo === 'dias') inicios.push(somarDias(ms, -a.inicio.valor, tz));
        else if (a.aberturaNativa === 'conservadora') inicios.push(somarDias(ms, -28 * a.inicio.valor, tz));
        else {
          // Mês civil: aceita só se uma única data de início leva àquela abertura.
          var cand = [];
          for (var d = 27 * a.inicio.valor; d <= 32 * a.inicio.valor; d++) {
            var s = somarDias(ms, -d, tz);
            if (somarMeses(s, a.inicio.valor, tz) === ms) cand.push(s);
          }
          if (cand.length === 1) inicios.push(cand[0]);
        }
      }
    });
    var lista = [['início', inicios], ['término', terminos]];
    for (var i = 0; i < lista.length; i++) {
      var v = lista[i][1];
      if (v.some(function (x) { return Math.abs(x - v[0]) > 60000; })) {
        return { erro: 'conflito', detalhe: lista[i][0] + ': ' + v.map(function (x) { return formatar(x, tz, true); }).join(' ; ') };
      }
    }
    return { inicio: inicios.length ? inicios[0] : null, termino: terminos.length ? terminos[0] : null };
  }

  // Parte do que o runtime precisa da configuração (janelas e folgas são recalculadas lá).
  function paraRuntime(cfg) {
    return {
      modo: 'calendario_avaliativo',
      calendario: { referenciaInicio: cfg.referenciaInicio, referenciaTermino: cfg.referenciaTermino, timezone: cfg.timezone, limiteDiasPlugin: cfg.limiteDias, limiteSemanasPlugin: cfg.limiteSemanas, plugin: cfg.plugin, inicioExplicito: cfg.inicioExplicito, terminoExplicito: cfg.terminoExplicito },
      restricoes: cfg.restricoes,
      navegacao: cfg.navegacao,
      avaliacoes: cfg.ordem.reduce(function (o, k) {
        var a = cfg.avaliacoes[k], b = { rotulo: a.rotulo, aliases: a.aliases };
        if (a.final) { b.inicio = 'course.enddate'; b.duracaoDias = a.duracaoDias; b.semEncerramento = a.semEncerramento; b.elegibilidade = a.elegibilidade; }
        else { b.inicio = a.inicio; b.encerramento = 'course.enddate'; b.aberturaRelativaPlugin = !a.semAberturaPlugin; b.aberturaNativa = a.aberturaNativa; b.ocultarAntesDaAbertura = a.ocultarAntes; }
        o[k] = b;
        return o;
      }, {}),
    };
  }

  var api = {
    v: VERSAO, TIPOS: TIPOS_VALIDOS, DIA_MS: DIA_MS,
    norm: norm, fusoValido: fusoValido, partes: partes, instante: instante, somarDias: somarDias, somarMeses: somarMeses, diasEntre: diasEntre,
    formatar: formatar, formatarMoodle: formatarMoodle, lerIso: lerIso,
    normalizar: normalizar, converter: converter, margem: margem, validarBase: validarBase, janela: janela, calcular: calcular, intersecao: intersecao,
    estado: estado, proximaTransicao: proximaTransicao, avaliacaoEm: avaliacaoEm,
    lerDatas: lerDatas, inferirBase: inferirBase, paraRuntime: paraRuntime,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (typeof window !== 'undefined') window.PsiCalendario = window.PsiCalendario && window.PsiCalendario.v >= VERSAO ? window.PsiCalendario : api;
})();
