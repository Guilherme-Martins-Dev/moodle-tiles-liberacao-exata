/* Script da sala do calendário avaliativo (moodle-tiles-liberacao-exata)
   Copyright (c) 2026 Guilherme Martins. Todos os direitos reservados.
   Uso, cópia e modificação dependem de autorização por escrito (ver LICENSE).
   https://github.com/Guilherme-Martins-Dev/moodle-tiles-liberacao-exata

   Novo modo "calendario_avaliativo" (ver doc/CALENDARIO_AVALIATIVO.md). Empacotado pelo gerador
   depois de psi-licenca.js e psi-calendario-motor.js, no fim de cada fragmento. É independente de
   psi-sala.js (modo da matrícula): as duas salas nunca rodam juntas.

   O que faz, com course.startdate (início) e course.enddate (término, exclusivo):
   1. Obtém as duas datas: serviço AJAX do próprio Moodle que lista os cursos do aluno (fonte
      estruturada, a validar no AVA); na falta dele, restrições nativas, cache curto e, por último,
      datas explícitas da configuração. Nunca inventa: sem fonte, o estado é "indeterminado" e a
      disponibilidade nativa continua valendo.
   2. Calcula as janelas (motor). A Final só conta como disponível se o Moodle a entrega ao aluno
      sem restrição (elegibilidade pela restrição nativa de Nota); o script não lê notas.
   3. Controla tiles, seções e atividades quiz/assign: trava na folga, oculta a NP2 antes da
      abertura e a Final enquanto indisponível. Nunca revela o que o Moodle ocultou.

   Limites (documentados, não escondidos): é controle na interface, no navegador. Não impede o acesso
   direto a /mod/quiz ou /mod/assign, nem JavaScript desligado: isso exige as datas nativas exatas
   do Questionário e da Tarefa (guia de configuração gerado). Não é bloqueio garantido pelo servidor.

   Diagnóstico: ?psiDebug=1 (console) e window.PsiAvaliacoes.diagnostico(). Só na prévia local
   (file: ou localhost): &psiAgora=AAAA-MM-DD[THH:MM[:SS]], &psiInicio e &psiFim; no AVA os
   parâmetros são ignorados. */
(function () {
  'use strict';

  var VERSAO = 2;
  if (window.PsiAvaliacoes && window.PsiAvaliacoes.v >= VERSAO) { window.PsiAvaliacoes.scan(); return; }

  var CFG = __PSI_AVAL__;
  var M = window.PsiCalendario;
  var DEPURAR = /[?&]psiDebug=1/.test(location.search);
  var cfgM = (window.M && window.M.cfg) || null;

  function log() {
    if (DEPURAR && window.console) console.info.apply(console, ['[PsiAvaliacoes]'].concat([].slice.call(arguments)));
  }
  var norma = M && M.normalizar(CFG);
  if (!norma || norma.erros.length) {
    if (window.console) console.error('[PsiAvaliacoes] configuração inválida: ' + (norma ? norma.erros.join(' | ') : 'motor ausente'));
    return;
  }
  var C = norma.cfg, TZ = C.timezone;
  C.restricoes.excluirN = C.restricoes.excluir.map(M.norm);
  norma.avisos.forEach(function (a) { log('aviso de configuração: ' + a); });

  // Seletores do Moodle 3.11 / Tiles (ajuste aqui se a versão do plugin usar outra marcação).
  var SEL_TILE = 'li.tile, [id^="tile-"]';
  var SEL_SECAO = 'li.section, [id^="section-"]';
  var SEL_ATIV = 'li.activity, li[id^="module-"]';
  var SEL_TITULO = '.sectionname, .section-title, [data-sectionname]';
  var SEL_RESTRICAO = '.availabilityinfo, .tile-restricted, [class*="restrict"], [class*="availability"]';
  var RE_SELO = /^(restrito|restricted)$/i;
  var CACHE_VALIDADE_MS = 6 * 3600 * 1000;

  var local = location.protocol === 'file:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  var desligado = false;       // licença não conferida: nada é controlado
  var base = null;             // { inicio, termino, origem } · null enquanto não confirmado
  var fase = 'verificando';    // verificando · ok · indeterminado
  var motivo = '';             // por que as datas não foram confirmadas
  var estados = {};            // chave -> estado atual (diagnóstico)
  var timer = null, ultimoLog = '';
  var estruturada = { pedida: false, pendente: false, dados: null }; // resposta do serviço do Moodle
  var pagina = { pedida: false, pendente: false, obs: [] };          // restrições da página do curso

  // ======================================================================
  // Utilidades
  // ======================================================================
  function ler(chave) { try { return JSON.parse(localStorage.getItem(chave)) || null; } catch (e) { return null; } }
  function gravar(chave, valor) { try { localStorage.setItem(chave, JSON.stringify(valor)); } catch (e) { } }
  function curso() {
    if (cfgM && cfgM.courseId > 1) return cfgM.courseId;
    var b = /(?:^|\s)course-(\d+)(?:\s|$)/.exec(document.body ? document.body.className : '');
    if (b && +b[1] > 1) return +b[1];
    var u = /\/course\/view\.php\?(?:.*&)?id=(\d+)/.exec(location.pathname + location.search);
    return u ? +u[1] : 0;
  }
  // Versão da configuração: muda quando prazos, aliases ou fuso mudam, e invalida o cache.
  var VERSAO_CFG = (function () {
    var s = JSON.stringify(M.paraRuntime(C)), h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  })();
  function chaveCache() { return 'psi-av-ref-' + curso() + '-' + VERSAO_CFG; }
  function chaveMapa() { return 'psi-av-secoes-' + curso() + '-' + VERSAO_CFG; }

  function textoDe(el) {
    var t = [];
    (function r(n) {
      if (n.nodeType === 3) t.push(n.nodeValue);
      else for (var i = 0; i < n.childNodes.length; i++) r(n.childNodes[i]);
    })(el);
    return t.join(' ');
  }
  function textoComAtributos(el) {
    return (el.textContent || '') + ' ' + String(el.outerHTML || '').replace(/&nbsp;/g, ' ').replace(/<[^>]*?\s(?:title|data-[\w-]*content|data-[\w-]*title)="([^"]*)"[^>]*>/g, ' $1 ');
  }
  function seloDe(el) {
    var els = el.querySelectorAll('*');
    for (var i = 0; i < els.length; i++) {
      if (!els[i].children.length && RE_SELO.test(els[i].textContent.trim()) && !isGerado(els[i])) return els[i];
    }
    return null;
  }
  function isGerado(el) { return !!(el.closest && el.closest('.psi-av-extra')); }
  // Aviso de restrição do servidor (os blocos gerados pelo script não contam).
  // Restrição da própria seção (a das atividades dentro dela não conta).
  function infoSecao(s) {
    var l = s.querySelectorAll('.section_availability');
    for (var i = 0; i < l.length; i++) if (!isGerado(l[i]) && !(l[i].closest && l[i].closest(SEL_ATIV))) return l[i];
    return null;
  }
  function infoNativa(el) {
    var l = el.querySelectorAll('.availabilityinfo, .section_availability');
    for (var i = 0; i < l.length; i++) if (!isGerado(l[i])) return l[i];
    return null;
  }
  function numeroDe(el, prefixo) {
    var d = el.getAttribute('data-section');
    if (d) return +d;
    var m = new RegExp('^' + prefixo + '-(\\d+)$').exec(el.id || '');
    return m ? +m[1] : null;
  }
  function editando() { return document.body && document.body.className.indexOf('editing') >= 0; }

  // Agora: relógio do navegador (só serve à interface; não é segurança). Simulação só no local.
  function agora() {
    var a = DEPURAR && local && /[?&]psiAgora=([\dT:-]+)/.exec(location.search), t = a ? M.lerIso(a[1], TZ) : null;
    return t != null ? t : Date.now();
  }
  function inicioSimulado() {
    function p(n) { var a = DEPURAR && local && new RegExp('[?&]' + n + '=([\\dT:-]+)').exec(location.search); return a ? M.lerIso(a[1], TZ) : null; }
    return { inicio: p('psiInicio'), termino: p('psiFim') };
  }
  function fmt(ms) { return M.formatar(ms, TZ, false); }
  function fmtHora(ms) { return M.formatar(ms, TZ, true); }
  function fmtMoodle(ms) { return M.formatarMoodle(ms, TZ); }
  // Último dia exibido ao aluno (o encerramento é exclusivo).
  function ultimoDia(j) { return j.realFim - 1000; }
  // Período por extenso; sem data de encerramento, só a abertura.
  function periodo(j) { return j.realFim == null ? 'A partir de ' + fmt(j.realInicio) : fmt(j.realInicio) + ' a ' + fmt(ultimoDia(j)); }

  // ======================================================================
  // Identificação: seções (tiles e abertas) e atividades
  // ======================================================================
  function chaveDoTexto(t) { return M.avaliacaoEm(C, t); }
  function tiles() {
    var lista = document.querySelectorAll(SEL_TILE), r = [];
    for (var i = 0; i < lista.length; i++) {
      var k = chaveDoTexto(textoDe(lista[i]));
      if (k) r.push({ el: lista[i], k: k, n: numeroDe(lista[i], 'tile') });
    }
    return r;
  }
  // Seção aberta: o banner traz data-psi-av="CHAVE"; sem ele, o nome da seção. Divergência = não controla.
  function chaveDaSecao(s) {
    var b = s.querySelector('[data-psi-av]'), cb = b ? b.getAttribute('data-psi-av') : null;
    if (cb && !C.avaliacoes[cb]) cb = null;
    var tit = s.querySelector(SEL_TITULO), ct = chaveDoTexto((tit ? textoDe(tit) : '') + ' ' + (s.getAttribute('aria-label') || '') + ' ' + (s.getAttribute('data-sectionname') || ''));
    if (cb && ct && cb !== ct) { log('seção com banner ' + cb + ' e nome de ' + ct + ': não controlada'); return null; }
    return cb || ct;
  }
  function secoes() {
    var lista = document.querySelectorAll(SEL_SECAO), r = [];
    for (var i = 0; i < lista.length; i++) {
      if (lista[i].matches && lista[i].matches(SEL_TILE)) continue;
      var k = chaveDaSecao(lista[i]);
      if (k) r.push({ el: lista[i], k: k, n: numeroDe(lista[i], 'section') });
    }
    return r;
  }
  function tipoDe(el) {
    for (var i = 0; i < M.TIPOS.length; i++) {
      var t = M.TIPOS[i];
      if (new RegExp('(^|\\s)(modtype_' + t + '|' + t + ')(\\s|$)').test(el.className)) return t;
    }
    for (var j = 0; j < M.TIPOS.length; j++) if (el.querySelector('a[href*="/mod/' + M.TIPOS[j] + '/"]')) return M.TIPOS[j];
    return null;
  }
  function nomeAtividade(el) {
    var n = el.querySelector('.instancename') || el.querySelector('a[href*="/mod/"]');
    if (!n) return '';
    var c = n.cloneNode(true), ocultos = c.querySelectorAll('.accesshide');
    for (var i = 0; i < ocultos.length; i++) ocultos[i].parentNode.removeChild(ocultos[i]);
    return c.textContent.trim();
  }
  // Janela de uma atividade: a da seção, encurtada pela exceção configurada. Excluída = null.
  function janelaDaAtividade(chave, nome, j) {
    var n = M.norm(nome);
    if (C.restricoes.excluirN.indexOf(n) >= 0) return null;
    C.restricoes.excecoes.forEach(function (x) {
      if (x.secao === chave && M.norm(x.atividade) === n) j = M.intersecao(C, j, base, x.janela);
    });
    return j;
  }

  // ======================================================================
  // Datas do curso (início e término)
  // ======================================================================
  // O texto original de cada restrição é guardado na primeira leitura: o que o script reescreve
  // depois nunca é fonte.
  function original(el) {
    if (el.__psiAvOrig == null) el.__psiAvOrig = textoComAtributos(el);
    return el.__psiAvOrig;
  }
  function observar(raiz) {
    var obs = [];
    function anotar(el, k) { M.lerDatas(original(el)).forEach(function (d) { if (d.dir) obs.push({ chave: k, dir: d.dir, a: d.a, m: d.m, d: d.d, h: d.h, mi: d.mi }); }); }
    var ts = raiz.querySelectorAll(SEL_TILE), i;
    for (i = 0; i < ts.length; i++) {
      var k = chaveDoTexto(textoDe(ts[i]));
      if (k && (seloDe(ts[i]) || ts[i].__psiAvSelo || infoNativa(ts[i]))) anotar(ts[i], k);
    }
    var ss = raiz.querySelectorAll(SEL_SECAO);
    for (i = 0; i < ss.length; i++) {
      if (ss[i].matches && ss[i].matches(SEL_TILE)) continue;
      var ks = chaveDaSecao(ss[i]);
      if (!ks) continue;
      var av = infoSecao(ss[i]);
      if (av) anotar(av, ks);
    }
    return obs;
  }

  // Cursos do próprio aluno, com startdate e enddate em segundos (serviço usado pelo painel do Moodle).
  function pedirCursos(classificacao) {
    var nome = 'core_course_get_enrolled_courses_by_timeline_classification';
    return fetch(cfgM.wwwroot + '/lib/ajax/service.php?sesskey=' + encodeURIComponent(cfgM.sesskey || '') + '&info=' + nome, {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([{ index: 0, methodname: nome, args: { classification: classificacao, limit: 0, offset: 0, sort: 'fullname' } }])
    }).then(function (r) { return r.json(); }).then(function (r) {
      var lista = r && r[0] && !r[0].error && r[0].data && r[0].data.courses;
      if (!lista) throw new Error('resposta sem lista de cursos');
      for (var i = 0; i < lista.length; i++) if (+lista[i].id === curso()) return lista[i];
      return null;
    });
  }
  function consultarEstruturada() {
    if (estruturada.pedida || !curso() || !window.fetch || !cfgM || !cfgM.sesskey) return;
    estruturada.pedida = estruturada.pendente = true;
    pedirCursos('all').then(function (c) { return c || pedirCursos('hidden'); }).then(function (c) {
      if (c && c.startdate) estruturada.dados = { inicio: c.startdate * 1000, termino: c.enddate ? c.enddate * 1000 : null };
      else log('serviço de cursos: este curso não está na lista do usuário');
    }).catch(function (e) { log('serviço de cursos indisponível: ' + (e && e.message)); }).then(function () {
      estruturada.pendente = false;
      scan();
    });
  }
  function consultarPagina() {
    if (pagina.pedida || !curso() || !window.fetch || !cfgM || document.readyState === 'loading') return;
    pagina.pedida = pagina.pendente = true;
    fetch(cfgM.wwwroot + '/course/view.php?id=' + curso(), { credentials: 'same-origin' })
      .then(function (r) { return r.text(); })
      .then(function (h) { pagina.obs = observar(new DOMParser().parseFromString(h, 'text/html')); })
      .catch(function () { })
      .then(function () { pagina.pendente = false; scan(); });
  }

  function definirBase(b, origem) {
    var problema = M.validarBase(b);
    if (problema) { falhar(problema + ' (' + origem + ')'); return; }
    var mudou = !base || base.inicio !== b.inicio || base.termino !== b.termino;
    base = { inicio: b.inicio, termino: b.termino, origem: origem };
    fase = 'ok';
    motivo = '';
    if (origem !== 'cache' && origem !== 'simulada' && origem !== 'explicita') gravar(chaveCache(), { inicio: b.inicio, termino: b.termino, ts: Date.now(), origem: origem });
    if (mudou) log('curso de ' + fmtHora(b.inicio) + ' a ' + fmtHora(b.termino) + ' (' + origem + ')');
  }
  function falhar(porque) {
    if (fase !== 'indeterminado' || motivo !== porque) log('datas do curso NÃO confirmadas: ' + porque);
    base = null;
    fase = 'indeterminado';
    motivo = porque;
  }
  function explicito(c) { return C[c] ? M.lerIso(C[c], TZ) : null; }
  function cacheValido() {
    var c = ler(chaveCache());
    return c && c.inicio && c.termino && Date.now() - c.ts < CACHE_VALIDADE_MS ? c : null;
  }

  // Ordem das fontes: simulada (local) > serviço do Moodle > restrições nativas desta página e da
  // página do curso > cache (validade curta) > datas explícitas da configuração.
  function descobrirDatas() {
    var sim = inicioSimulado();
    if (sim.inicio != null && sim.termino != null) { definirBase(sim, 'simulada'); return; }
    consultarEstruturada();
    var c = cacheValido();
    if (estruturada.dados) {
      var e = estruturada.dados, t = e.termino != null ? e.termino : explicito('terminoExplicito');
      definirBase({ inicio: e.inicio, termino: t }, 'serviço do Moodle');
      return;
    }
    if (estruturada.pendente) {
      if (c) definirBase(c, 'cache'); else { base = null; fase = 'verificando'; }
      return;
    }
    var aqui = M.inferirBase(C, observar(document));
    if (aqui.erro) { falhar('as restrições nativas divergem: ' + aqui.detalhe); return; }
    if (aqui.inicio != null && aqui.termino != null) { definirBase(aqui, 'restrições nativas'); return; }
    consultarPagina();
    var doc = pagina.obs.length ? M.inferirBase(C, pagina.obs) : {};
    var b = {
      inicio: aqui.inicio != null ? aqui.inicio : doc.inicio != null ? doc.inicio : c ? c.inicio : null,
      termino: aqui.termino != null ? aqui.termino : doc.termino != null ? doc.termino : c ? c.termino : null
    };
    var origem = aqui.inicio != null || aqui.termino != null || doc.inicio != null || doc.termino != null ? 'restrições nativas' : 'cache';
    if (b.inicio == null || b.termino == null) {
      if (pagina.pendente || document.readyState === 'loading') { base = null; fase = 'verificando'; return; }
      if (b.inicio == null) { b.inicio = explicito('inicioExplicito'); origem = 'explicita'; }
      if (b.termino == null) { b.termino = explicito('terminoExplicito'); origem = 'explicita'; }
    }
    if (b.inicio == null || b.termino == null) { falhar('nenhuma fonte confiável de ' + (b.inicio == null ? 'início' : 'término') + ' do curso'); return; }
    definirBase(b, origem);
  }

  // ======================================================================
  // Interface
  // ======================================================================
  function estilo() {
    if (document.getElementById('psi-av-estilo')) return;
    var st = document.createElement('style');
    st.id = 'psi-av-estilo';
    st.textContent =
      '.psi-av-oculto{display:none!important}' +
      '.psi-av-verificando ul.section,.psi-av-verificando [data-for="cmlist"]{visibility:hidden!important}' +
      '.psi-av-travada ul.section,.psi-av-travada [data-for="cmlist"],.psi-av-travada .section_availability:not(.psi-av-aviso){display:none!important}' +
      '.psi-av-aviso{margin:16px 0;padding:14px 16px;border-radius:8px;background:#F8F9FA;border:1px solid #DEE2E6}' +
      '.psi-av-aviso h3{margin:0 0 8px;font-size:1.2rem}' +
      '.psi-av-aviso .badge-info{background:#9FD8F5;color:#1E242B}' +
      '.psi-av-pilula{display:inline-block;margin-left:8px;padding:1px 7px;border-radius:4px;background:#9FD8F5;color:#1E242B;font-size:12px;font-weight:700;line-height:1.5;white-space:nowrap}' +
      '.psi-av-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:1090;max-width:90vw;padding:10px 16px;border-radius:8px;background:#1E242B;color:#fff;font-size:14px}' +
      estiloBanners();
    (document.head || document.documentElement).appendChild(st);
  }
  // CSS dos banners (o editor do Moodle pode remover <style>/@media do fragmento; por isso vem do runtime).
  // Só transform e opacity animam o layout; a transição de cor é só da pílula/chip. Tudo é desligado com
  // prefers-reduced-motion. Estados que escondem blocos: data-psi-av-visivel (lista de estados).
  function estiloBanners() {
    var c = '@keyframes psi-av-entra{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}' +
      '@keyframes psi-av-pulso{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.05);opacity:.8}}' +
      '[data-psi-av-anim]{animation:psi-av-entra .4s ease-out backwards}' +
      // A aba do logo desce da borda superior uma única vez.
      '@keyframes psi-av-desce{from{transform:translateY(-100%)}to{transform:none}}' +
      '[data-psi-av-aba]{animation:psi-av-desce .55s cubic-bezier(.2,.7,.2,1) backwards}';
    for (var n = 1; n <= 8; n++) c += '[data-psi-av-anim="' + n + '"]{animation-delay:' + (n * 70) + 'ms}';
    c += '[data-psi-av-card-status],[data-psi-av-situacao]{transition:background-color .35s ease,color .35s ease}' +
      '[data-psi-av-btn]{transition:transform .18s ease,opacity .18s ease}' +
      '[data-psi-av-btn]:hover{transform:translateY(-1px);opacity:.94}[data-psi-av-btn]:active{transform:none}' +
      '[data-psi-av-hover]{transition:transform .2s ease}[data-psi-av-hover]:hover{transform:translateY(-2px)}' +
      '.psi-av-banner a:focus-visible,.psi-av-banner button:focus-visible{outline:3px solid #14498c;outline-offset:3px}' +
      '[data-psi-av-card-situacao="finalizando"] [data-psi-av-card-status],[data-psi-av-situacao-valor="finalizando"]{animation:psi-av-pulso 2.6s ease-in-out infinite}';
    ['aguardando', 'disponivel', 'encerrado'].forEach(function (e) {
      c += '[data-psi-av-estado-visual="' + e + '"] [data-psi-av-visivel]:not([data-psi-av-visivel~="' + e + '"]){display:none!important}';
    });
    // Fórmula das médias: em telas estreitas troca a linha única pela pilha (um termo por linha).
    c += '@supports not (container-type:inline-size){@media (max-width:900px){.psi-av-fm-linha{display:none!important}.psi-av-fm-pilha{display:flex!important}}}' +
      '@supports (container-type:inline-size){[data-psi-av-bloco="media"]{container-type:inline-size}@container (max-width:700px){.psi-av-fm-linha{display:none!important}.psi-av-fm-pilha{display:flex!important}}}';
    c += '[data-psi-av-estado-visual="encerrado"] [data-psi-av-aviso-encerrado]{display:block!important}' +
      '@media (prefers-reduced-motion:reduce){[data-psi-av-anim],[data-psi-av-aba],[data-psi-av-card-situacao] [data-psi-av-card-status],[data-psi-av-situacao]{animation:none!important}' +
      '[data-psi-av-btn],[data-psi-av-hover],[data-psi-av-card-status],[data-psi-av-situacao]{transition:none!important}' +
      '[data-psi-av-btn]:hover,[data-psi-av-hover]:hover{transform:none!important}}';
    return c;
  }
  function limparExtras(el) {
    var ex = el.querySelectorAll('.psi-av-extra');
    for (var i = 0; i < ex.length; i++) ex[i].parentNode.removeChild(ex[i]);
  }
  function bloquear(ev) {
    if (!this.getAttribute('data-psi-av-trava')) return;
    if (ev.type === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ') return;
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
    aviso(this.getAttribute('data-psi-av-trava'));
  }
  var toast = null, toastTimer = null;
  function aviso(txt) {
    if (!document.body) return;
    if (!toast) { toast = document.createElement('div'); toast.className = 'psi-av-toast psi-av-extra'; toast.setAttribute('role', 'status'); document.body.appendChild(toast); }
    toast.textContent = txt;
    toast.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.style.display = 'none'; }, 4000);
  }
  // Texto do selo/aviso para um estado real.
  function rotulo(est, j) {
    if (est.real === 'aguardando') return 'Inicia em ' + fmt(j.realInicio);
    if (est.real === 'encerrado') return 'Prazo encerrado';
    if (est.real === 'disponivel') return '';
    return 'Indisponível no momento';
  }

  // Tile travado pelo script (o servidor ainda deixa abrir): mesma marcação do tile restrito do Tiles.
  function travarTile(el, txt) {
    if (el.getAttribute('data-psi-av-trava') === txt) return;
    destravarTile(el);
    el.setAttribute('data-psi-av-trava', txt);
    el.setAttribute('aria-disabled', 'true');
    if (!el.__psiAvBloqueio) {
      el.__psiAvBloqueio = true;
      el.addEventListener('click', bloquear, true);
      el.addEventListener('keydown', bloquear, true);
    }
    el.__psiAvClicavel = /(^|\s)tile-clickable(\s|$)/.test(el.className);
    el.className = el.className.replace(/(^|\s)tile-clickable(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim() + ' tile-restricted';
    var link = el.querySelector('a.tile-link');
    if (link && link.getAttribute('href')) { el.__psiAvHref = link.getAttribute('href'); link.removeAttribute('href'); }
    progresso(el, true);
    var topo = el.querySelector('.tiletopright');
    if (topo && !topo.querySelector('.fa-lock')) {
      var cad = document.createElement('i');
      cad.className = 'icon fa fa-lock fa-fw psi-av-extra';
      cad.setAttribute('role', 'img');
      cad.setAttribute('aria-label', 'Restrito');
      topo.appendChild(cad);
    }
    var info = document.createElement('div');
    info.className = 'availabilityinfo isrestricted isfullinfo psi-av-extra';
    var badge = document.createElement('span');
    badge.className = 'badge badge-info';
    badge.style.whiteSpace = 'nowrap';
    badge.textContent = txt;
    info.appendChild(badge);
    (el.querySelector('.tile-text') || el.querySelector('.tile-content') || el).appendChild(info);
  }
  // O Tiles flutua o indicador de progresso sobre a área do texto: com a pílula de prazo, ela cai sobre o título.
  function progresso(el, esconder) {
    var p = el.querySelector('.progress-indic');
    if (!p) return;
    if (esconder) { if (p.style.display !== 'none') { p.__psiAvDisp = p.style.display; p.style.display = 'none'; } }
    else if (p.__psiAvDisp !== undefined) { p.style.display = p.__psiAvDisp; p.__psiAvDisp = undefined; }
  }

  function destravarTile(el) {
    if (!el.getAttribute('data-psi-av-trava')) return;
    el.removeAttribute('data-psi-av-trava');
    el.removeAttribute('aria-disabled');
    el.className = el.className.replace(/(^|\s)tile-restricted(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim() + (el.__psiAvClicavel ? ' tile-clickable' : '');
    var link = el.querySelector('a.tile-link');
    if (link && el.__psiAvHref) link.setAttribute('href', el.__psiAvHref);
    progresso(el, false);
    limparExtras(el);
  }

  // Tile que o servidor já restringe: só troca o texto do selo (prazo exato em vez do da folga).
  function trocarSelo(el, txt) {
    var selo = el.__psiAvSelo || seloDe(el);
    if (!selo) return;
    original(el); // guarda a data original do plugin antes de reescrever
    el.__psiAvSelo = selo;
    if (!selo.__psiAvOriginal) selo.__psiAvOriginal = selo.textContent;
    if (selo.textContent !== txt) selo.textContent = txt;
  }
  function restaurarSelo(el) {
    var selo = el.__psiAvSelo;
    if (selo && selo.__psiAvOriginal != null) { selo.textContent = selo.__psiAvOriginal; selo.__psiAvOriginal = null; }
  }

  // Seção aberta: aviso no formato de restrição do plugin. Os conteúdos ficam ocultos por CSS.
  function avisoSecao(s, tipo, k, txt) {
    var chave = tipo + '|' + txt;
    s.classList.remove('psi-av-verificando');
    if (tipo === 'indeterminado') s.classList.remove('psi-av-travada'); else s.classList.add('psi-av-travada');
    if (s.__psiAvAviso && s.__psiAvAviso.parentNode && s.__psiAvAviso.getAttribute('data-psi-av-aviso') === chave) return;
    if (s.__psiAvAviso && s.__psiAvAviso.parentNode) s.__psiAvAviso.parentNode.removeChild(s.__psiAvAviso);
    var a = document.createElement('div');
    a.className = 'section_availability psi-av-aviso psi-av-extra';
    a.setAttribute('data-psi-av-aviso', chave);
    a.setAttribute('role', 'status');
    var h = document.createElement('h3');
    h.className = 'sectionname';
    h.textContent = C.avaliacoes[k].rotulo;
    var info = document.createElement('div');
    info.className = 'availabilityinfo isrestricted';
    var badge = document.createElement('span');
    badge.className = 'badge badge-info';
    badge.textContent = tipo === 'indeterminado' ? 'Atenção' : 'Restrito';
    info.appendChild(badge);
    info.appendChild(document.createTextNode(' ' + txt));
    a.appendChild(h);
    a.appendChild(info);
    // Dentro do conteúdo da seção, logo abaixo do banner (e não acima do título).
    var c = s.querySelector('.content') || s, sum = c.querySelector('.summary');
    if (sum && sum.parentNode === c) c.insertBefore(a, sum.nextSibling); else c.insertBefore(a, c.firstChild);
    s.__psiAvAviso = a;
  }
  function liberarSecao(s) {
    s.classList.remove('psi-av-verificando');
    s.classList.remove('psi-av-travada');
    if (s.__psiAvAviso && s.__psiAvAviso.parentNode) s.__psiAvAviso.parentNode.removeChild(s.__psiAvAviso);
    s.__psiAvAviso = null;
  }

  // Atividade quiz/assign: link bloqueado e pílula ao lado do nome. Atividade com restrição própria
  // do servidor (selo/availabilityinfo) é deixada como está.
  function travarAtividade(el, txt) {
    if (el.getAttribute('data-psi-av-trava') === txt) return;
    destravarAtividade(el);
    el.setAttribute('data-psi-av-trava', txt);
    if (!el.__psiAvBloqueio) {
      el.__psiAvBloqueio = true;
      el.addEventListener('click', bloquear, true);
      el.addEventListener('keydown', bloquear, true);
    }
    var alvo = el.querySelector('.activityinstance') || el.querySelector('.instancename') || el;
    var p = document.createElement('span');
    p.className = 'psi-av-pilula psi-av-extra';
    p.textContent = txt;
    alvo.appendChild(p);
  }
  function destravarAtividade(el) {
    if (!el.getAttribute('data-psi-av-trava')) return;
    el.removeAttribute('data-psi-av-trava');
    limparExtras(el);
  }

  // ======================================================================
  // Banners: estados e datas na própria página (somente leitura do motor)
  // ======================================================================
  var ROTULO_ESTADO = { nao_elegivel: 'Avaliação não liberada para você', nota_pendente: 'Aguardando a apuração da média', verificando: 'Verificando os prazos…', aguardando: 'Aguardando abertura', disponivel: 'Disponível', encerrado: 'Prazo encerrado', indeterminado: 'Não foi possível confirmar os prazos' };
  // Primeira atividade quiz/assign da seção que contém o banner (sem IDs fixos).
  function primeiraAtividade(banner) {
    var sec = banner.closest && banner.closest(SEL_SECAO);
    if (!sec) return null;
    var l = sec.querySelectorAll(SEL_ATIV);
    for (var i = 0; i < l.length; i++) {
      var tp = tipoDe(l[i]);
      if (!tp || C.restricoes.tiposAtividades.indexOf(tp) < 0 || l[i].getAttribute('data-psi-av-trava')) continue;
      var a = l[i].querySelector('a.aalink') || l[i].querySelector('a[href*="/mod/"]');
      if (a) return a;
    }
    return null;
  }
  function preencherBanners(janelas) {
    if (desligado) return;
    var els = document.querySelectorAll('[data-psi-av]'), i;
    mostrarElegiveis();
    for (i = 0; i < els.length; i++) {
      var k = els[i].getAttribute('data-psi-av'), j = janelas && janelas[k], e = estados[k];
      var est = fase === 'ok' && e ? e.real : fase === 'indeterminado' ? 'indeterminado' : 'verificando';
      els[i].setAttribute('data-psi-av-estado-visual', est);
      var alvo = els[i].querySelector('[data-psi-av-estado]');
      if (alvo) {
        var tf = tAtual == null ? agora() : tAtual, txt = ROTULO_ESTADO[est], per = false;
        if (est === 'aguardando' && j) { txt = 'Esta avaliação ainda não está aberta.'; per = true; }
        else if (est === 'encerrado' && j) { txt = 'Prazo encerrado.'; per = true; }
        else if (est === 'disponivel' && j && j.realFim == null) { txt = 'Disponível desde ' + fmt(j.realInicio) + ', sem data de encerramento.'; }
        else if (est === 'disponivel' && j) {
          var hora = fmtHora(j.realFim - 60000).slice(-5);
          txt = fmt(ultimoDia(j)) === fmt(tf) ? 'Encerra hoje às ' + hora + '.' : 'Disponível até ' + fmt(ultimoDia(j)) + ' às ' + hora + '.';
        }
        if (alvo.textContent !== txt) alvo.textContent = txt;
        var linhaPer = els[i].querySelector('[data-psi-av-periodo]');
        if (linhaPer) linhaPer.style.display = per ? 'block' : 'none';
      }
      var bir = els[i].querySelector('[data-psi-av-ir]');
      if (bir) {
        var vis = est === 'disponivel' && primeiraAtividade(els[i]) ? 'inline-flex' : 'none';
        if (bir.style.display !== vis) bir.style.display = vis;
      }
    }
    preencherCards(janelas);
    ligarAcoes();
    var linhas = document.querySelectorAll('[data-psi-av-datas]');
    for (i = 0; i < linhas.length; i++) {
      var kl = linhas[i].getAttribute('data-psi-av-datas'), jl = janelas && janelas[kl];
      var t = fase === 'ok' && jl && !jl.invalida ? periodo(jl) : fase === 'indeterminado' ? 'Não foi possível confirmar os prazos' : 'Verificando…';
      if (linhas[i].textContent !== t) linhas[i].textContent = t;
    }
  }

  // Linhas e cartões da Final nascem ocultos: só aparecem com a janela e a elegibilidade comprovadas.
  function mostrarElegiveis() {
    var l = document.querySelectorAll('[data-psi-av-so-elegivel]');
    for (var i = 0; i < l.length; i++) {
      var e = estados[l[i].getAttribute('data-psi-av-so-elegivel')], ver = fase === 'ok' && !!e && !!e.janela && !e.oculto;
      var alvo = ver ? l[i].getAttribute('data-psi-av-display') || '' : 'none';
      if (l[i].style.display !== alvo) l[i].style.display = alvo;
    }
  }

  // ======================================================================
  // Vista "prazos" do banner do calendário: cartões por avaliação e contagem regressiva
  // ======================================================================
  var CARTAO = {
    verificando: ['Verificando…', '#757575', '#f3f4f6'],
    indeterminado: ['Sem confirmação', '#757575', '#f3f4f6'],
    aguardando: ['A iniciar', '#1565c0', '#e3f2fd'],
    disponivel: ['No prazo', '#2e7d32', '#e8f5e9'],
    finalizando: ['Finalizando', '#b45309', '#fff3e0'],
    encerrado: ['Encerrado', '#b71c1c', '#ffebee'],
    nao_elegivel: ['Indisponível', '#757575', '#f3f4f6'],
    nota_pendente: ['Média pendente', '#757575', '#f3f4f6']
  };
  var relogio = null, tAtual = null;
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function contagem(ms) {
    // Mais de 48 h: só dias (sem segundos que mudam à toa); depois, horas, minutos e segundos.
    if (ms > 48 * 3600000) { var d = Math.floor(ms / 86400000); return d + (d === 1 ? ' dia' : ' dias'); }
    var h = Math.floor(ms / 3600000); ms -= h * 3600000;
    var m = Math.floor(ms / 60000); ms -= m * 60000;
    return h + 'h ' + p2(m) + 'm ' + p2(Math.floor(ms / 1000)) + 's';
  }
  function situacaoCartao(e, t) {
    if (!e || !e.janela || !CARTAO[e.real]) return fase === 'indeterminado' ? 'indeterminado' : 'verificando';
    if (e.real === 'disponivel' && e.janela.realFim != null && e.janela.realFim - t <= 48 * 3600000) return 'finalizando';
    return e.real;
  }
  function preencherCards(janelas) {
    var cards = document.querySelectorAll('[data-psi-av-card]');
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i], k = c.getAttribute('data-psi-av-card'), e = estados[k], j = janelas && janelas[k];
      var sit = fase === 'ok' ? situacaoCartao(e, tAtual == null ? agora() : tAtual) : fase === 'indeterminado' ? 'indeterminado' : 'verificando', st = CARTAO[sit];
      c.setAttribute('data-psi-av-card-situacao', sit);
      if (!c.hasAttribute('data-psi-av-card-sem-fundo')) c.style.background = st[2];
      var pil = c.querySelector('[data-psi-av-card-status]');
      if (pil) { if (pil.textContent !== st[0]) pil.textContent = st[0]; pil.style.background = st[1]; }
      var ini = c.querySelector('[data-psi-av-card-inicio]'), fim = c.querySelector('[data-psi-av-card-fim]');
      var vi = j && fase === 'ok' ? fmt(j.realInicio) : 'Não informado', vf = j && fase === 'ok' ? j.realFim != null ? fmt(ultimoDia(j)) : 'Sem data' : 'Não informado';
      if (ini && ini.textContent !== vi) ini.textContent = vi;
      if (fim && fim.textContent !== vf) fim.textContent = vf;
    }
    var chips = document.querySelectorAll('[data-psi-av-situacao]'), tc = tAtual == null ? agora() : tAtual;
    for (var q = 0; q < chips.length; q++) {
      var kc = chips[q].getAttribute('data-psi-av-situacao'), sc = fase === 'ok' ? situacaoCartao(estados[kc], tc) : fase === 'indeterminado' ? 'indeterminado' : 'verificando', dc = CARTAO[sc];
      chips[q].setAttribute('data-psi-av-situacao-valor', sc);
      if (chips[q].textContent !== dc[0]) chips[q].textContent = dc[0];
      chips[q].style.background = dc[1];
    }
    contar();
    garantirRelogio();
  }
  // Faixas de estado dos banners das seções (data-psi-av-vivo): contagem regressiva sem recarregar.
  var vivo = null;
  function garantirRelogio() {
    if (vivo || !document.querySelector('[data-psi-av-vivo]')) return;
    vivo = setInterval(function () {
      if (!document.querySelector('[data-psi-av-vivo]:not([data-psi-av-card-situacao="encerrado"]):not([data-psi-av-card-situacao="indeterminado"])')) { clearInterval(vivo); vivo = null; return; }
      if (!document.hidden) contar();
    }, 1000);
  }
  // Botão "mapa de notas": link montado com o endereço do próprio Moodle e o curso da página.
  function ligarAcoes() {
    var l = document.querySelectorAll('[data-psi-av-notas]'), id = curso();
    for (var i = 0; i < l.length; i++) {
      if (id && cfgM && cfgM.wwwroot != null) {
        var h = cfgM.wwwroot + '/grade/report/user/index.php?id=' + id;
        if (l[i].getAttribute('href') !== h) l[i].setAttribute('href', h);
        if (l[i].style.display === 'none') l[i].style.display = 'inline-flex';
      } else l[i].style.display = 'none';
    }
  }
  function contar() {
    var cards = document.querySelectorAll('[data-psi-av-card]'), t = agora();
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i], el = c.querySelector('[data-psi-av-card-timer]'), e = estados[c.getAttribute('data-psi-av-card')], txt = '';
      if (el) {
        if (fase === 'ok' && e && e.janela) {
          if (e.real === 'aguardando') txt = 'Abre em ' + contagem(Math.max(e.janela.realInicio - t, 0));
          else if (e.real === 'disponivel' && e.janela.realFim == null) txt = '';
          else if (e.real === 'disponivel') txt = 'Encerra em ' + contagem(Math.max(e.janela.realFim - t, 0));
          else txt = e.real === 'encerrado' ? 'Encerrado' : '';
        } else txt = c.hasAttribute('data-psi-av-vivo') ? '' : fase === 'indeterminado' ? 'Não foi possível confirmar os prazos' : 'Verificando…';
        if (c.hasAttribute('data-psi-av-vivo') && fase === 'ok' && e && e.real === 'encerrado') txt = '';
        if (el.textContent !== txt) el.textContent = txt;
      }
    }
  }
  // Alterna entre o banner e a lista de prazos; o relógio de 1 s só existe com a lista à vista.
  function alternarVista(raiz, vista) {
    var b = raiz.querySelector('[data-psi-av-vista="banner"]'), p = raiz.querySelector('[data-psi-av-vista="prazos"]');
    var bv = raiz.querySelector('[data-psi-av-ver="prazos"]'), bb = raiz.querySelector('[data-psi-av-ver="banner"]');
    if (!b || !p) return;
    var prazos = vista === 'prazos';
    b.style.display = prazos ? 'none' : 'block';
    p.style.display = prazos ? 'block' : 'none';
    if (bv) { bv.style.display = prazos ? 'none' : 'inline-flex'; bv.setAttribute('aria-expanded', prazos ? 'true' : 'false'); }
    if (bb) bb.style.display = prazos ? 'inline-flex' : 'none';
    var destino = prazos ? bb : bv;
    if (destino && raiz.contains(document.activeElement || raiz) && (!document.activeElement || document.activeElement === document.body || !document.activeElement.offsetParent)) { try { destino.focus(); } catch (e) { } }
    clearInterval(relogio); relogio = null;
    if (prazos) {
      contar();
      relogio = setInterval(function () {
        if (!raiz.isConnected || p.style.display === 'none') { clearInterval(relogio); relogio = null; return; }
        contar();
      }, 1000);
    }
  }
  // "Ir para a atividade": rolagem suave (instantânea com prefers-reduced-motion) até a primeira quiz/assign da seção.
  document.addEventListener('click', function (ev) {
    var ir = ev.target && ev.target.closest && ev.target.closest('[data-psi-av-ir]');
    if (!ir) return;
    ev.preventDefault();
    var ban = ir.closest('[data-psi-av]'), a = ban && primeiraAtividade(ban);
    if (!a) return;
    var reduz = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches, alvo = a.closest(SEL_ATIV) || a;
    if (alvo.scrollIntoView) alvo.scrollIntoView({ behavior: reduz ? 'auto' : 'smooth', block: 'center' });
    try { a.focus({ preventScroll: true }); } catch (e) { }
  });
  document.addEventListener('click', function (ev) {
    var b = ev.target && ev.target.closest && ev.target.closest('[data-psi-av-ver]');
    if (!b) return;
    var raiz = b.closest('[data-psi-av-cal]');
    if (raiz) { ev.preventDefault(); alternarVista(raiz, b.getAttribute('data-psi-av-ver')); }
  });

  // ======================================================================
  // Navegação: links/setas/menu para seção controlada que esteja fechada
  // ======================================================================
  var mapa = null;
  function atualizarMapa() {
    var lista = tiles(), m = {}, achou = false;
    lista.forEach(function (t) { if (t.n != null) { m[t.n] = t.k; achou = true; } });
    if (achou) { mapa = m; gravar(chaveMapa(), m); }
  }
  function lerMapa() { if (!mapa) mapa = ler(chaveMapa()); return mapa; }
  var SEL_NAV = 'a[href*="section="], a[href*="#section-"], a[data-section], button[data-section]';
  function destinoDe(el) {
    if (!el || !el.getAttribute || (el.closest && el.closest(SEL_TILE + ', .psi-av-aviso'))) return null;
    var href = el.getAttribute('href') || el.value || '', n = null;
    var m = /course\/view\.php\?(?:.*&)?section=(\d+)/.exec(href) || /#section-(\d+)$/.exec(href);
    if (m) n = +m[1];
    else if (el.getAttribute('data-section')) n = +el.getAttribute('data-section');
    return n == null || isNaN(n) ? null : n;
  }
  function chaveDoDestino(n, el) {
    var m = lerMapa(), k = m && m[n];
    if (k) return k;
    return chaveDoTexto((el.textContent || '') + ' ' + (el.getAttribute('title') || '') + ' ' + (el.getAttribute('aria-label') || ''));
  }
  // Estado visual de uma avaliação (ou null se nada a controlar).
  function fechada(k) {
    var e = estados[k];
    return fase === 'ok' && e && e.real !== 'disponivel' && e.janela && e.visual !== 'indeterminado' ? e : null;
  }
  function aoNavegar(ev) {
    try {
      if (desligado || !cfgM || editando()) return;
      var el = ev.target && ev.target.closest ? ev.target.closest(ev.type === 'change' ? 'select' : 'a, button') : null;
      if (!el) return;
      var alvo = el;
      if (ev.type === 'change') { alvo = el.options && el.options[el.selectedIndex]; if (!alvo) return; }
      var n = destinoDe(alvo);
      if (n == null) return;
      var k = chaveDoDestino(n, alvo), e = k && fechada(k);
      if (!e) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
      if (ev.type === 'change') el.selectedIndex = 0;
      var txt = rotulo(e, e.janela);
      aviso(C.avaliacoes[k].rotulo + ': ' + txt);
      var seguro = destinoSeguro();
      log('navegação para a seção ' + n + ' (' + k + ') bloqueada: ' + txt + (seguro != null ? ' · destino seguro: seção ' + seguro : ''));
      if (seguro != null) irPara(seguro);
    } catch (x) {
      if (window.console) console.error('[PsiAvaliacoes]', x);
    }
  }
  function destinoSeguro() {
    var t = C.navegacao.destinoSeguro;
    if (!t) return null;
    var lista = document.querySelectorAll(SEL_TILE), alvo = M.norm(t);
    for (var i = 0; i < lista.length; i++) {
      var tx = M.norm(textoDe(lista[i]));
      if ((' ' + tx + ' ').indexOf(' ' + alvo + ' ') >= 0) return numeroDe(lista[i], 'tile');
    }
    return null;
  }
  function irPara(n) {
    var link = document.querySelector('#tile-' + n + ' a.tile-link, li.tile[data-section="' + n + '"] a.tile-link');
    if (link && link.getAttribute('href')) { link.click(); return; }
    location.href = cfgM.wwwroot + '/course/view.php?id=' + curso() + '&section=' + n;
  }
  function marcarSetas() {
    var els = document.querySelectorAll(SEL_NAV);
    for (var i = 0; i < els.length; i++) {
      var el = els[i], n = destinoDe(el);
      if (n == null) continue;
      var k = chaveDoDestino(n, el), e = k && !desligado && fechada(k), txt = e ? C.avaliacoes[k].rotulo + ' · ' + rotulo(e, e.janela) : '';
      if (e) {
        if (el.getAttribute('data-psi-av-nav') === txt) continue;
        if (el.getAttribute('data-psi-av-nav') == null) el.__psiAvTitulo = el.getAttribute('title');
        el.setAttribute('data-psi-av-nav', txt);
        el.setAttribute('title', txt);
      } else if (el.getAttribute('data-psi-av-nav') != null) {
        el.removeAttribute('data-psi-av-nav');
        if (el.__psiAvTitulo != null) el.setAttribute('title', el.__psiAvTitulo); else el.removeAttribute('title');
      }
    }
  }

  // ======================================================================
  // Ciclo
  // ======================================================================
  function janelasDeAvaliacoes() {
    return base ? M.calcular(C, base) : null;
  }
  // Evidência de elegibilidade da Final: só o que o Moodle entrega ao aluno. Presente sem restrição
  // = liberada; presente com restrição = não liberada; ausente = sem evidência.
  function evidencia(k) {
    var achou = false, restrita = false;
    tiles().forEach(function (t) { if (t.k === k) { achou = true; if (t.el.__psiAvSelo || seloDe(t.el)) restrita = true; } });
    secoes().forEach(function (s) { if (s.k === k) { achou = true; if (infoSecao(s.el)) restrita = true; } });
    return !achou ? undefined : restrita ? 'nao_elegivel' : 'elegivel';
  }
  // Estado de cada avaliação no instante t (a janela só existe com as datas confirmadas).
  function calcularEstados(t) {
    estados = {};
    var js = janelasDeAvaliacoes();
    C.ordem.forEach(function (k) {
      if (!js) { estados[k] = { real: fase === 'indeterminado' ? 'indeterminado' : 'verificando' }; return; }
      var e = M.estado(js[k], t, js[k].final ? evidencia(k) : undefined);
      estados[k] = { real: e.real, nativoAberto: e.nativoAberto, visual: e.visual, oculto: e.oculto, janela: js[k] };
    });
    return js;
  }
  function ocultar(el, sim) { if (el.classList.contains('psi-av-oculto') !== sim) el.classList.toggle('psi-av-oculto', sim); }

  function aplicar(t) {
    tAtual = t;
    var editar = editando(), js = calcularEstados(t), controle = !desligado && !editar;
    // Tiles
    tiles().forEach(function (tl) {
      var e = estados[tl.k], servidor = !!(tl.el.__psiAvSelo || seloDe(tl.el));
      if (servidor && !tl.el.__psiAvSelo) tl.el.__psiAvSelo = seloDe(tl.el);
      var confirmado = controle && fase === 'ok' && e.janela && e.visual !== 'indeterminado';
      var txt = confirmado && e.real !== 'disponivel' ? rotulo(e, e.janela) : '';
      ocultar(tl.el, !!(confirmado && e.oculto));
      if (servidor) {
        if (txt && !e.nativoAberto && (e.real === 'aguardando' || e.real === 'encerrado')) trocarSelo(tl.el, txt); else restaurarSelo(tl.el);
        destravarTile(tl.el);
      } else if (txt) travarTile(tl.el, txt);
      else destravarTile(tl.el);
    });
    // Seções abertas
    secoes().forEach(function (s) {
      var e = estados[s.k];
      if (!controle) { liberarSecao(s.el); ocultar(s.el, false); return; }
      if (fase === 'ok' && e.janela && e.visual !== 'indeterminado') {
        ocultar(s.el, !!e.oculto);
        var txt = e.real === 'aguardando' ? 'Disponível a partir de ' + fmtMoodle(e.janela.realInicio) : e.real === 'disponivel' ? '' : rotulo(e, e.janela);
        if (txt) avisoSecao(s.el, e.real, s.k, txt); else liberarSecao(s.el);
      } else if (fase === 'verificando') { liberarSecao(s.el); s.el.classList.add('psi-av-verificando'); }
      else { ocultar(s.el, false); avisoSecao(s.el, 'indeterminado', s.k, 'Não foi possível confirmar os prazos. A disponibilidade segue as restrições do Moodle; o controle complementar de datas está indisponível.'); }
    });
    // Atividades quiz/assign das seções controladas
    var jan = {};
    if (js) C.ordem.forEach(function (k) { jan[k] = js[k]; });
    var ativs = document.querySelectorAll(SEL_ATIV);
    for (var i = 0; i < ativs.length; i++) {
      var at = ativs[i], tipo = tipoDe(at), sec = at.closest && (at.closest('li.section') || at.closest(SEL_SECAO));
      if (!tipo || C.restricoes.tiposAtividades.indexOf(tipo) < 0 || !C.restricoes.atividades || !sec || (sec.matches && sec.matches(SEL_TILE))) continue;
      var k = chaveDaSecao(sec);
      if (!k) continue;
      var ja = controle && fase === 'ok' && js && !infoNativa(at) ? janelaDaAtividade(k, nomeAtividade(at), js[k]) : null;
      if (!ja || ja.invalida) { destravarAtividade(at); continue; }
      var ea = M.estado(ja, t, ja.final ? evidencia(k) : undefined);
      jan[k + '#' + nomeAtividade(at)] = ja;
      if (ea.real === 'disponivel') destravarAtividade(at);
      else travarAtividade(at, rotulo(ea, ja));
    }
    preencherBanners(js);
    marcarSetas();
    return jan;
  }

  function resumo(t) {
    return 'agora ' + fmtHora(t) + ' · curso ' + (base ? fmtHora(base.inicio) + ' a ' + fmtHora(base.termino) + ' (' + base.origem + ')' : fase + (motivo ? ' (' + motivo + ')' : '')) + ' · '
      + C.ordem.map(function (k) { return k + ' ' + (estados[k] ? estados[k].real + (estados[k].visual ? '/' + estados[k].visual : '') : '?'); }).join(', ');
  }

  function agendar(jan, t) {
    clearTimeout(timer);
    var prox = M.proximaTransicao(jan, t);
    // Também reavalia 48 h e 24 h antes do fim ("Finalizando" e "Encerra hoje"), sem timers extras.
    Object.keys(jan).forEach(function (k) {
      var j = jan[k];
      if (!j || j.realFim == null) return;
      [48, 24].forEach(function (h) { var b = j.realFim - h * 3600000; if (b > t && (prox == null || b < prox)) prox = b; });
    });
    if (prox == null) return;
    // Um único timer para a próxima transição (setTimeout aceita no máximo 2^31-1 ms).
    timer = setTimeout(scan, Math.min(Math.max(prox - t, 0) + 250, 2147483647));
  }

  function scan() {
    try {
      if (!cfgM || !document.body) return;
      estilo();
      if (!desligado && !editando()) {
        if (tiles().length) atualizarMapa();
        descobrirDatas();
      }
      var t = agora(), jan = aplicar(t);
      agendar(jan, t);
      var r = resumo(t);
      if (r !== ultimoLog) { ultimoLog = r; log(r); }
    } catch (e) {
      if (window.console) console.error('[PsiAvaliacoes]', e);
    }
  }

  // Decisão rápida a cada mudança do DOM: a seção que acaba de chegar (AJAX do Tiles) nasce oculta
  // enquanto o início não está confirmado, em vez de piscar o conteúdo avaliativo.
  function rapido() {
    try {
      if (!cfgM || !document.body || desligado || editando()) return;
      estilo();
      if (fase === 'verificando') secoes().forEach(function (s) { if (!s.el.classList.contains('psi-av-verificando')) s.el.classList.add('psi-av-verificando'); });
    } catch (e) { }
  }

  function diagnostico() {
    var t = agora(), o = { versao: VERSAO, versaoConfig: VERSAO_CFG, fase: fase, motivo: motivo, desligado: desligado, agora: t, agoraLocal: fmtHora(t), timezone: TZ, curso: null, avaliacoes: {} };
    if (base) o.curso = { inicio: fmtHora(base.inicio), termino: fmtHora(base.termino), origem: base.origem };
    C.ordem.forEach(function (k) {
      var e = estados[k] || {};
      o.avaliacoes[k] = { real: e.real, visual: e.visual, nativoAberto: e.nativoAberto };
      if (e.janela) {
        var j = e.janela, h = function (ms) { return ms == null ? null : fmtHora(ms); };
        o.avaliacoes[k].realInicio = h(j.realInicio);
        o.avaliacoes[k].realFim = h(j.realFim);
        o.avaliacoes[k].nativoInicio = h(j.nativoInicio);
        o.avaliacoes[k].nativoFim = h(j.nativoFim);
        o.avaliacoes[k].folgaInicioMs = j.folgaInicioMs;
        o.avaliacoes[k].folgaFimMs = j.folgaFimMs;
      }
    });
    return o;
  }

  window.PsiAvaliacoes = { v: VERSAO, scan: scan, diagnostico: diagnostico };
  log('ativo · v' + VERSAO + ' · configuração ' + VERSAO_CFG);

  document.addEventListener('click', aoNavegar, true);
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') aoNavegar(ev); }, true);
  document.addEventListener('change', aoNavegar, true);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) scan(); });
  window.addEventListener('focus', scan);

  // O Tiles injeta o conteúdo das seções via AJAX: um único observador reavalia.
  if (window.MutationObserver) {
    var pendente = false;
    new MutationObserver(function () {
      rapido();
      if (pendente) return;
      pendente = true;
      setTimeout(function () { pendente = false; scan(); }, 300);
    }).observe(document.documentElement, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan);
  scan();

  // Licença do domínio (psi-licenca.js): se não for conferida, tudo o que foi controlado é desfeito.
  function desligar() {
    desligado = true;
    log('licença não conferida: script desativado');
    scan();
  }
  var lic = window.PsiLicenca;
  if (lic && lic.ok && lic.ok.then) lic.ok.then(function (v) { if (v !== true) desligar(); }, desligar);
  else desligar();
})();

// O formato Tiles foca o primeiro cartão ao abrir a sala; com o banner acima dele, a página já
// começava rolada para baixo. Nos primeiros segundos, sem interação do usuário, volta ao topo.
(function () {
  var w = window, d = document;
  if (w.psiTopo || w.location.hash || (d.body && /(^|\s)editing(\s|$)/.test(d.body.className))) return;
  w.psiTopo = true;
  var usou = false, inicio = Date.now();
  ['wheel', 'touchstart', 'mousedown', 'keydown'].forEach(function (t) { d.addEventListener(t, function () { usou = true; }, true); });
  d.addEventListener('focusin', function (e) {
    var el = e.target;
    if (usou || Date.now() - inicio > 8000 || !el || !/(^|\s)tile(\s|$)/.test(el.className || '')) return;
    w.setTimeout(function () { if (!usou) w.scrollTo(0, 0); }, 0);
  }, true);
})();
