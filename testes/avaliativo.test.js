// moodle-tiles-liberacao-exata · Copyright (c) 2026 Guilherme Martins. Todos os direitos reservados.
// Uso, cópia e modificação dependem de autorização por escrito (ver LICENSE).
//
// Testes do modo "calendario_avaliativo": motor (banners/src/psi-calendario-motor.js), gerador
// (banners/avaliativo.js) e runtime (banners/src/psi-avaliacoes.js, em jsdom), sobre o exemplo
// fictício banners/dados.avaliativo.exemplo.json. 'npm test' gera exemplo-avaliativo/saida/ antes.
//
// Cenário de referência (especificação v1.3): curso de 04/01/2027 00h00 a 01/04/2027 00h00 (exclusivo),
// America/Fortaleza. NP1 do início ao término · NP2 um mês civil após o início, até o término ·
// Final do término em diante, só para elegíveis (3 dias no exemplo, valor FICTÍCIO).
// Todos os dados são fictícios. ava.exemplo.edu tem licença de demonstração; ava.outro.edu, nenhuma.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { webcrypto } = require('crypto');
const { JSDOM, VirtualConsole } = require('jsdom');
const motor = require('../banners/src/psi-calendario-motor.js');
const av = require('../banners/avaliativo.js');

const RAIZ = path.join(__dirname, '..');
const SAIDA = path.join(RAIZ, 'exemplo-avaliativo', 'saida');
const DADOS = JSON.parse(fs.readFileSync(path.join(RAIZ, 'banners', 'dados.avaliativo.exemplo.json'), 'utf8'));
const TZ = 'America/Fortaleza';
const W = 'https://ava.exemplo.edu';
const CURSO = 101;
const URL0 = `${W}/course/view.php?id=${CURSO}`;
const T = iso => motor.lerIso(iso, TZ);
const REF = ['2027-01-04', '2027-04-01'];
const vc = () => new VirtualConsole().sendTo(console, { omitJSDOMErrors: true });

// ---------------------------------------------------------------- utilitários
let falhas = 0, total = 0;
function ok(cond, msg) {
  total++;
  if (cond) console.log('  ok   ' + msg);
  else { falhas++; console.log('  FALHA ' + msg); }
}
function titulo(t) { console.log('\n' + t); }
const clone = o => JSON.parse(JSON.stringify(o));
const espera = ms => new Promise(r => setTimeout(r, ms));

const INICIO = "(function () {\n'use strict';";
function blocos(arquivo, pasta = SAIDA) {
  const b = /atob\("([^"]+)"/.exec(fs.readFileSync(path.join(pasta, arquivo), 'utf8'))[1];
  const r = decodeURIComponent(escape(Buffer.from(b, 'base64').toString('binary')));
  const i1 = r.indexOf(INICIO, 1), i2 = r.indexOf(INICIO, i1 + 1);
  return { licenca: r.slice(0, i1), motor: r.slice(i1, i2), aval: r.slice(i2), tudo: r };
}
// Gera uma variante do exemplo (dados modificados) numa pasta temporária.
function variante(mod) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'psi-av-'));
  const d = clone(DADOS);
  mod(d);
  fs.writeFileSync(path.join(dir, 'dados.json'), JSON.stringify(d));
  const r = spawnSync(process.execPath, [path.join(RAIZ, 'banners', 'gerar.js'), `--dados=${path.join(dir, 'dados.json')}`, `--saida=${path.join(dir, 'saida')}`, `--preview=${path.join(dir, 'p.html')}`], { encoding: 'utf8' });
  return { dir: path.join(dir, 'saida'), status: r.status, saida: r.stdout + r.stderr };
}

// ---------------------------------------------------------------- ambiente jsdom
function ambiente(w) {
  w.M = { cfg: { wwwroot: W, sesskey: 'S', userId: 7 } };
  w.__logs = [];
  w.console.info = (...a) => w.__logs.push(a.join(' '));
  w.console.error = (...a) => w.__logs.push('ERR ' + a.join(' '));
  w.console.warn = (...a) => w.__logs.push('WARN ' + a.join(' '));
  Object.defineProperty(w.crypto, 'subtle', { configurable: true, value: {
    importKey: (f, k, alg, ext, usos) => webcrypto.subtle.importKey(f, { ...k }, { ...alg }, ext, [...usos]),
    verify: (alg, chave, ass, msg) => webcrypto.subtle.verify({ ...alg }, chave, Buffer.from(ass), Buffer.from(msg)),
  } });
  w.SpeechSynthesisUtterance = function (t) { this.text = t; };
  w.speechSynthesis = { speak() { } };
}
// Abre a página no instante `agora` (ISO no fuso da instituição). curso: datas devolvidas pelo serviço
// do Moodle (null = serviço recusado). inicial: HTML da página do curso. cache: itens do localStorage.
async function pagina(corpo, { url = URL0, agora, bloco, cache = {}, inicial = '<html></html>', curso = REF, lento = null, corpoClasse = '', host = null } = {}) {
  const b = bloco || blocos('avaliacao_np1.html');
  const u = host ? url.replace('ava.exemplo.edu', host) : url;
  const dom = new JSDOM(`<!doctype html><body class="format-tiles course-${CURSO} ${corpoClasse}">${corpo}</body>`,
    { url: `${u}${u.includes('?') ? '&' : '?'}psiDebug=1`, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc() });
  const w = dom.window, Real = w.Date, t0 = T(agora);
  w.Date = class extends Real {
    constructor(...args) { if (args.length) super(...args); else super(t0); }
    static now() { return t0; }
  };
  ambiente(w);
  Object.entries(cache).forEach(([k, v]) => w.localStorage.setItem(k, JSON.stringify(v)));
  w.__buscas = [];
  w.__servico = 0;
  w.fetch = u2 => {
    let r;
    if (/service\.php/.test(u2)) {
      w.__servico++;
      const lista = curso ? [{ id: CURSO, startdate: T(curso[0]) / 1000, enddate: curso[1] ? T(curso[1]) / 1000 : 0 }] : null;
      r = { json: () => Promise.resolve(lista ? [{ error: false, data: { courses: lista } }] : [{ error: true }]) };
    } else { w.__buscas.push(u2); r = { text: () => Promise.resolve(inicial) }; }
    return lento ? lento.then(() => r) : Promise.resolve(r);
  };
  w.eval(b.licenca);
  w.eval(b.motor);
  w.eval(b.aval);
  if (!lento) await espera(15);
  return w;
}
const fim = w => { try { w.close(); } catch (e) { } };

// Marcação do format_tiles (Moodle 3.11). restricao: texto do tooltip do plugin ("De 15 março 2027, 00:00").
const tile = (n, t, restricao) => `<li class="tile ${restricao ? 'tile-restricted' : 'tile-clickable'}" id="tile-${n}" data-section="${n}">
 <a class="tile-link" ${restricao ? '' : `href="${URL0}&amp;section=${n}"`} data-section="${n}">
  <div class="tile-content"><div class="tiletopright pull-right"></div>
   <div class="tile-text"><span class="tile-textinner"><h3>${t}</h3></span>
   ${restricao ? `<div class="availabilityinfo isrestricted isfullinfo"><span class="badge badge-info" data-html="true" data-toggle="tooltip" title="&lt;div class=&quot;availabilityinfo isrestricted&quot;&gt;
    &lt;span class=&quot;badge badge-info&quot;&gt;Restrito&lt;/span&gt; Disponível se: ${restricao}
&lt;/div&gt;">Restrito</span></div>` : ''}
   </div></div></a></li>`;
const tiles = (...ts) => `<ul class="tiles">${ts.join('')}</ul>`;
const ativ = (cmid, tipo, nome, extra = '') => `<li class="activity ${tipo} modtype_${tipo}" id="module-${cmid}"><div class="activityinstance"><a class="aalink" href="${W}/mod/${tipo}/view.php?id=${cmid}"><span class="instancename">${nome} <span class="accesshide">${tipo}</span></span></a></div>${extra}</li>`;
const secao = (n, chave, nome, atividades = '') => `<li class="section main" id="section-${n}" data-section="${n}"><div class="content">
  <h3 class="sectionname">${nome}</h3>
  <div class="summary"><div class="psi-banner" data-psi-av="${chave}"><h2>${nome}</h2><p data-psi-av-estado>x</p></div></div>
  <div class="section-navigation"></div>
  <ul class="section">${atividades}</ul></div></li>`;
const clicar = (w, sel) => { const ev = new w.MouseEvent('click', { bubbles: true, cancelable: true }); w.document.querySelector(sel).dispatchEvent(ev); return ev.defaultPrevented; };
const diag = w => w.PsiAvaliacoes.diagnostico();

// Tiles da sala em cada fase do plugin (o que o servidor mostra a um aluno).
const NP1 = 'Avaliação NP1 (Questionários)', NP2 = 'Avaliação NP2', FIN = 'Avaliação Final (Recuperação de Nota)';
const DE = (d) => `De ${d}`, ATE = (d) => `Até ${d}`;

async function main() {
  // ============================================================ 1. Configuração
  titulo('Motor · configuração');
  const r0 = motor.normalizar(DADOS), cfg = r0.cfg;
  ok(r0.erros.length === 0 && cfg, 'exemplo do repositório é válido');
  ok(r0.avisos.some(a => /aceita 0/.test(a) && /menor unidade não confirmada/.test(a)), 'aviso: folga de encerramento enquanto zero/unidade do plugin não forem validados');
  ok(!('duracaoDias' in DADOS.calendario) && !/"20(27|28)-/.test(JSON.stringify([DADOS.calendario, DADOS.avaliacoes])), 'configuração sem duração fixa e sem datas de 2027 nas regras');
  const inv = mod => { const d = clone(DADOS); mod(d); return motor.normalizar(d).erros; };
  ok(inv(d => { d.modo = 'legado'; }).length > 0, 'modo diferente é rejeitado');
  ok(inv(d => { d.calendario.duracaoDias = 87; }).some(e => /enddate/.test(e)), 'duracaoDias fixa não é mais aceita');
  ok(inv(d => { d.avaliacoes.NP1.inicio = 0; }).some(e => /tipo/.test(e)), 'início precisa declarar o tipo');
  ok(inv(d => { d.avaliacoes.NP2.inicio.valor = 1.5; }).some(e => /inteiro/.test(e)), 'número não inteiro');
  ok(inv(d => { d.avaliacoes.NP2.encerramento = 87; }).some(e => /course\.enddate/.test(e)), 'encerramento de NP1/NP2 só pelo término do curso');
  ok(inv(d => { d.avaliacoes.NP1.aberturaRelativaPlugin = true; }).some(e => /D\+0/.test(e)), 'NP1 (D+0) não admite condição de abertura no plugin');
  ok(inv(d => { d.avaliacoes.NP2.aliases = ['Avaliação NP1']; }).some(e => /repetido/.test(e)), 'alias duplicado');
  ok(inv(d => { d.calendario.timezone = 'Marte/Olimpo'; }).some(e => /timezone/.test(e)), 'fuso inválido');
  ok(inv(d => { d.restricoes.tiposAtividades = ['forum']; }).some(e => /forum/.test(e)), 'tipo de atividade fora de quiz/assign');
  ok(inv(d => { d.avaliacoes.FINAL.elegibilidade.maximoPercentualExclusivo = 30; }).some(e => /menor que o máximo/.test(e)), 'faixa de nota invertida');
  ok(inv(d => { d.avaliacoes.FINAL.elegibilidade.minimoPercentualInclusivo = 140; }).some(e => /0 e 100/.test(e)), 'percentual fora da escala');
  ok(inv(d => { d.avaliacoes.FINAL.duracaoDias = 0; }).some(e => /duracaoDias/.test(e)), 'duração da Final inválida');
  const pend = clone(DADOS);
  pend.avaliacoes.FINAL.duracaoDias = null;
  Object.assign(pend.avaliacoes.FINAL.elegibilidade, { itemNota: null, minimoPercentualInclusivo: null, criterioConfirmado: false });
  const rp = motor.normalizar(pend);
  ok(rp.erros.length === 0 && !rp.cfg.avaliacoes.FINAL.pronta && rp.cfg.avaliacoes.FINAL.pendencias.length === 4, 'Final com pendências: válida para simular, não habilitada (null não vira zero)');
  ok(rp.cfg.avaliacoes.NP1.pronta && rp.cfg.avaliacoes.NP2.pronta, 'NP1 e NP2 prontas independentemente da Final');
  ok(inv(() => { }).length === 0, 'sobreposição NP1/NP2 é intencional e válida');

  // ============================================================ 2. Janelas, plugin e folgas
  titulo('Motor · janelas e folgas');
  const base = { inicio: T('2027-01-04'), termino: T('2027-04-01') };
  const js = motor.calcular(cfg, base), f = (ms, h) => motor.formatar(ms, TZ, h);
  ok(f(js.NP1.realInicio, true) === '04/01/2027 00:00' && f(js.NP1.realFim, true) === '01/04/2027 00:00', 'NP1: do início ao término (87 dias)');
  ok(motor.diasEntre(js.NP1.realInicio, js.NP1.realFim, TZ) === 87 && motor.diasEntre(js.NP2.realInicio, js.NP2.realFim, TZ) === 56, 'durações da oferta de referência: 87 e 56 dias');
  ok(f(js.NP2.realInicio) === '04/02/2027' && js.NP2.realFim === base.termino, 'NP2: um mês civil depois (04/02), até o término');
  ok(js.FINAL.realInicio === base.termino && f(js.FINAL.realFim) === '04/04/2027', 'Final: começa no término; duração configurada');
  ok(js.NP1.nativoInicio === null && js.NP1.plugin.abertura === null && js.NP1.folgaInicioMs === 0, 'NP1: sem condição relativa de abertura (nem data inventada, nem folga)');
  ok(js.NP2.plugin.abertura.n === 31 && js.NP2.plugin.abertura.u === 'dias' && js.NP2.folgaInicioMs === 0, 'NP2: 31 dias após o início nesta oferta, sem folga');
  ok(js.NP1.plugin.encerramento.ref === 'apos_termino' && f(js.NP1.nativoFim, true) === '02/04/2027 00:00' && js.NP1.folgaFimMs === 86400000, 'unidade não confirmada: não deve 1 dia após o término (nunca fecha cedo)');
  const com = plugin => { const d = clone(DADOS); d.calendario.plugin = plugin; return motor.calcular(motor.normalizar(d).cfg, base); };
  ok(f(com({ menorUnidade: 'minutos' }).NP1.nativoFim, true) === '01/04/2027 00:01', 'com minutos confirmados: 1 minuto após o término');
  ok(com({ zeroSuportado: true }).NP1.nativoFim === base.termino, 'com zero suportado: folga nula');
  ok(com({ aposTermino: false }).NP1.plugin.encerramento.ref === 'data_exata', 'sem referência "após o término": data exata, nunca "1 dia antes"');
  ok(f(com({ menorUnidade: 'minutos' }).FINAL.nativoInicio, true) === '31/03/2027 23:59', 'Final: abertura nativa 1 minuto antes do término (exige data exata no servidor)');
  const cons = clone(DADOS); cons.avaliacoes.NP2.aberturaNativa = 'conservadora';
  const jc = motor.calcular(motor.normalizar(cons).cfg, base);
  ok(f(jc.NP2.nativoInicio) === '01/02/2027' && jc.NP2.folgaInicioMs === 3 * 86400000, 'variante de 28 dias: 3 dias de folga inicial declarada');
  const mes = clone(DADOS); mes.avaliacoes.NP2.aberturaNativa = 'meses';
  ok(motor.calcular(motor.normalizar(mes).cfg, base).NP2.plugin.abertura.u === 'meses', 'unidade "mês", quando confirmada');
  const sm = (d, n) => f(motor.somarMeses(T(d), n || 1, TZ));
  ok(sm('2027-01-29') === '28/02/2027' && sm('2027-01-31') === '28/02/2027' && sm('2028-01-31') === '29/02/2028' && sm('2027-03-31') === '30/04/2027' && sm('2027-12-15') === '15/01/2028', 'mês civil: limita ao último dia do mês de destino (28, 29, 30 dias e virada de ano)');
  ok(sm('2027-01-04') === '04/02/2027' && f(motor.somarDias(T('2027-01-04'), 30, TZ)) === '03/02/2027', 'mês civil (04/02) difere de 30 dias corridos (03/02)');
  const outroFim = motor.calcular(cfg, { inicio: base.inicio, termino: T('2027-05-15T18:00') });
  ok(outroFim.NP1.realFim === T('2027-05-15T18:00') && outroFim.NP2.realInicio === js.NP2.realInicio && outroFim.FINAL.realInicio === outroFim.NP1.realFim, 'mudar só o término: NP1/NP2 encerram na nova data e a Final acompanha; a NP2 não muda');
  const curto = motor.calcular(cfg, { inicio: base.inicio, termino: T('2027-01-25') });
  ok(curto.NP2.invalida && motor.estado(curto.NP2, T('2027-01-10')).real === 'indeterminado', 'curso menor que um mês: NP2 com diagnóstico, sem janela inválida');
  ok(/término/.test(motor.validarBase({ inicio: base.inicio, termino: null })) && /anterior/.test(motor.validarBase({ inicio: base.termino, termino: base.inicio })) && motor.validarBase(base) === null, 'término ausente ou anterior ao início: calendário não confirmado');

  // ============================================================ 3. Matriz e elegibilidade
  titulo('Motor · matriz de homologação');
  av.MATRIZ.forEach(([iso, nome, real, visual, eleg]) => {
    const t = T(iso), certo = Object.keys(real || {}).every(k => motor.estado(js[k], t, eleg).real === real[k])
      && Object.keys(visual || {}).every(k => motor.estado(js[k], t, eleg).visual === visual[k]);
    ok(certo, `${nome}: estados conforme a especificação`);
  });
  ok(motor.estado(js.FINAL, T('2027-04-01'), 'nota_pendente').real === 'nota_pendente', 'nota pendente não habilita');
  ok(motor.estado(js.FINAL, T('2027-03-15'), 'elegivel').oculto === true, 'Final oculta antes do término mesmo para elegíveis');
  ok(motor.estado(motor.calcular(rp.cfg, base).FINAL, T('2027-04-02'), 'elegivel').real === 'indeterminado', 'Final com pendências nunca fica disponível');
  ok(motor.estado(js.FINAL, T('2027-04-04'), 'elegivel').real === 'encerrado' && motor.estado(js.FINAL, T('2027-04-04'), 'elegivel').oculto === false, 'prazo da Final encerra; quem fez continua vendo como encerrada');

  const semFim = clone(DADOS); semFim.avaliacoes.FINAL.duracaoDias = null; semFim.avaliacoes.FINAL.semEncerramento = true;
  const jsf = motor.calcular(motor.normalizar(semFim).cfg, base).FINAL;
  ok(jsf.pronta && jsf.realFim === null && jsf.nativoFim === null && motor.estado(jsf, T('2028-01-01'), 'elegivel').real === 'disponivel', 'Final sem encerramento: habilitada e disponível para elegíveis sem data de fim');
  ok(inv(d => { d.avaliacoes.FINAL.semEncerramento = true; }).some(e => /não os dois/.test(e)), 'duração e "sem encerramento" juntos: erro');
  const vsf = variante(d => { d.avaliacoes.FINAL = semFim.avaliacoes.FINAL; });
  const hsf = fs.readFileSync(path.join(vsf.dir, '00_calendario.html'), 'utf8').replace(/<script>[\s\S]*<\/script>/, '');
  const wsf = await pagina(tiles(tile(3, NP1), tile(4, NP2), tile(5, FIN)) + hsf, { agora: '2027-05-20T10:00', bloco: blocos('00_calendario.html', vsf.dir) });
  ok(wsf.document.querySelector('[data-psi-av-datas="FINAL"]').textContent === 'A partir de 01/04/2027' && wsf.document.querySelector('[data-psi-av-card="FINAL"] [data-psi-av-card-fim]').textContent === 'Sem data', 'Final sem encerramento: o banner mostra só a abertura');
  fim(wsf);

  // ============================================================ 4. Fuso
  titulo('Motor · fuso');
  const script = `const m=require(${JSON.stringify(path.join(RAIZ, 'banners', 'src', 'psi-calendario-motor.js'))});const c=m.normalizar(${JSON.stringify(DADOS)}).cfg;const j=m.calcular(c,{inicio:m.lerIso('2027-01-04','America/Fortaleza'),termino:m.lerIso('2027-04-01','America/Fortaleza')});console.log(JSON.stringify([j.NP2.realInicio,j.NP1.realFim,j.FINAL.realFim,m.formatar(j.NP2.realInicio,'America/Fortaleza',true)]))`;
  const saidaTz = tz => spawnSync(process.execPath, ['-e', script], { env: { ...process.env, TZ: tz }, encoding: 'utf8' }).stdout.trim();
  const emFortaleza = saidaTz('America/Fortaleza');
  ok(emFortaleza && saidaTz('Asia/Tokyo') === emFortaleza && saidaTz('America/Los_Angeles') === emFortaleza, 'mesmas janelas com o computador em outros fusos');

  // ============================================================ 5. Aliases e exceções
  titulo('Motor · seções e atividades');
  const ae = t => motor.avaliacaoEm(cfg, t);
  ok(ae('Avaliação NP1') === 'NP1' && ae('Avaliação NP1 (Questionários)') === 'NP1' && ae('  AVALIAÇÃO   np2 ') === 'NP2', 'aliases com normalização');
  ok(ae('Avaliação Final (Recuperação de Nota)') === 'FINAL' && ae('Avaliação Final') === 'FINAL', 'Final reconhecida');
  ok(ae('Avaliação NP2 (Online) · 2ª Chamada') === null && ae('Avaliação NP2 excepcional') === null && ae('Lançamento de notas NP1') === null && ae('Lançamento de notas da avaliação final') === null, 'segunda chamada, excepcional e lançamentos fora do escopo');
  ok(ae('Avaliação NP1 e Avaliação NP2') === null && ae('Pesquisa de Satisfação') === null, 'ambíguo ou sem relação: ignorado');
  const ex = (i, e) => motor.intersecao(cfg, js.NP2, base, { inicio: i, encerramento: e });
  ok(ex(0, 400).realInicio === js.NP2.realInicio && ex(0, 400).realFim === js.NP2.realFim, 'exceção nunca amplia a janela da seção');
  ok(f(ex(40, 50).realInicio) === '13/02/2027' && f(ex(40, 50).realFim) === '23/02/2027', 'exceção pode encurtar');

  // ============================================================ 6. Datas-base a partir das restrições
  titulo('Motor · leitura de datas e inferência');
  const dd = motor.lerDatas('Restrito Disponível se: De 4 fevereiro 2027, 00:00 e Até 2 abril 2027, 00:00');
  ok(dd.length === 2 && dd[0].dir === 'de' && dd[1].dir === 'ate' && dd[0].d === 4 && dd[0].m === 2, 'direção, dia, mês e hora do texto do Moodle');
  const obs = (chave, dir, a, m, d) => ({ chave, dir, a, m, d, h: 0, mi: 0 });
  let inf = motor.inferirBase(cfg, [obs('NP2', 'de', 2027, 2, 4), obs('NP1', 'ate', 2027, 4, 2)]);
  ok(inf.inicio === base.inicio && inf.termino === base.termino, 'início pela abertura da NP2 e término pelo "Até" (menos a margem), independentes');
  inf = motor.inferirBase(cfg, [obs('NP1', 'ate', 2027, 4, 2)]);
  ok(inf.inicio === null && inf.termino === base.termino, 'o término não serve para deduzir o início');
  ok(motor.inferirBase(cfg, [obs('NP1', 'ate', 2027, 4, 2), obs('NP2', 'ate', 2027, 4, 9)]).erro === 'conflito', 'datas divergentes: conflito');
  ok(motor.inferirBase(cfg, [obs('FINAL', 'de', 2027, 4, 1)]).termino === null, 'datas da Final não entram na inferência');
  ok(motor.inferirBase(cfg, [obs('NP2', 'de', 2027, 2, 28)]).inicio === null, 'mês civil ambíguo (28/02): não escolhe um início');

  // ============================================================ 7. Gerador
  titulo('Gerador · saídas do novo modo');
  const arquivos = fs.readdirSync(SAIDA);
  ok(['00_calendario.html', 'avaliacao_np1.html', 'avaliacao_np2.html', 'avaliacao_final.html', 'guia_configuracao.md', 'matriz_homologacao.md', '_runtime_moodle.html'].every(a => arquivos.includes(a)), 'fragmentos, guia, matriz e plano B gerados');
  const guiaTxt = fs.readFileSync(path.join(SAIDA, 'guia_configuracao.md'), 'utf8');
  ok(/\| NP1 \| \*\*sem restrição relativa de abertura\*\* \| não deve: 1 dia após a data de conclusão do curso \| sem limite inferior \| 1 dia \|/.test(guiaTxt), 'guia: NP1 sem abertura no plugin');
  ok(/\| NP2 \| deve: 31 dias depois da data de início do curso \|/.test(guiaTxt), 'guia: NP2 pelo número de dias da oferta');
  ok(/Nota/.test(guiaTxt) && /data limite \(cut-off\)/.test(guiaTxt) && /Backup\/restauração/.test(guiaTxt) && !/13 semanas/.test(guiaTxt), 'guia: Nota, datas nativas, backup; sem as 13 semanas');
  ok(fs.readFileSync(path.join(SAIDA, 'matriz_homologacao.md'), 'utf8').split('\n').filter(l => /^\| 2027-/.test(l)).length === av.MATRIZ.length, 'matriz com todos os cenários');
  const vp = variante(d => { d.avaliacoes.FINAL = pend.avaliacoes.FINAL; });
  const gp = fs.readFileSync(path.join(vp.dir, 'guia_configuracao.md'), 'utf8');
  ok(vp.status === 0 && /NÃO habilitada/.test(vp.saida) && !fs.existsSync(path.join(vp.dir, 'avaliacao_final.html')) && /não configurar em produção/.test(gp), 'Final pendente: sem fragmento de produção, com diagnóstico no guia');
  ok(!/data-psi-av-so-elegivel|data-psi-av-datas="FINAL"/.test(fs.readFileSync(path.join(vp.dir, '00_calendario.html'), 'utf8').replace(/<script>[\s\S]*<\/script>/, '')), 'Final pendente: fora do calendário');
  const hCalBase = fs.readFileSync(path.join(SAIDA, '00_calendario.html'), 'utf8').replace(/<script>[\s\S]*<\/script>/, '');
  ok((hCalBase.match(/data-psi-av-so-elegivel="FINAL"[^>]*style="[^"]*display:none/g) || []).length === 2, 'calendário: linha e cartão da Final nascem ocultos (também sem JavaScript)');
  const frag = fs.readFileSync(path.join(SAIDA, 'avaliacao_np1.html'), 'utf8');
  ok(/^<!--.*Guilherme Martins.*-->/.test(frag) && /Desenvolvido por Guilherme Martins/.test(frag), 'fragmento traz autoria e crédito');
  ok(!/\d{2}\/\d{2}\/\d{4}/.test(frag.replace(/<script>[\s\S]*<\/script>/, '').replace(/^<!--.*-->/, '')), 'sem JavaScript o fragmento não mostra datas');
  const preview = fs.readFileSync(path.join(RAIZ, 'exemplo-avaliativo', 'preview.html'), 'utf8');
  ok(/Estado nativo simulado/.test(preview) && /Estado real do calendário/.test(preview) && /Elegibilidade da Final/.test(preview) && /fictícios/.test(preview), 'prévia separa estado nativo, real, elegibilidade e visual');
  const pv = new JSDOM(preview, { runScripts: 'dangerously', virtualConsole: vc() }).window;
  ok(pv.document.querySelectorAll('#tab tbody tr').length === 3 && pv.document.querySelectorAll('#mat tbody tr').length === av.MATRIZ.length, 'prévia executa e preenche as tabelas');
  const invalida = variante(d => { d.avaliacoes.NP2.encerramento = 3; });
  ok(invalida.status !== 0 && /ERRO/.test(invalida.saida), 'configuração inválida: o gerador recusa e explica');
  const legado = spawnSync(process.execPath, [path.join(RAIZ, 'banners', 'gerar.js'), `--dados=${path.join(RAIZ, 'banners', 'dados.exemplo.json')}`, `--saida=${fs.mkdtempSync(path.join(os.tmpdir(), 'psi-leg-'))}`, `--preview=${path.join(os.tmpdir(), 'psi-leg-p.html')}`, '--tratadas=sem-fotos'], { encoding: 'utf8' });
  ok(legado.status === 0 && /banners/.test(legado.stdout), 'modo da matrícula continua funcionando');
  const limpo = a => fs.readFileSync(path.join(RAIZ, 'banners', 'src', a), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('//')).join('\n');
  const embutido = blocos('avaliacao_np1.html').motor;
  ok(embutido.trim() === limpo('psi-calendario-motor.js').trim(), 'paridade: motor empacotado igual ao do repositório');
  const emb = new JSDOM('', { runScripts: 'outside-only' }).window;
  emb.eval(embutido);
  ok(JSON.stringify(emb.PsiCalendario.calcular(emb.PsiCalendario.normalizar(motor.paraRuntime(cfg)).cfg, base)) === JSON.stringify(js), 'paridade: runtime e gerador calculam as mesmas janelas');

  // ============================================================ 8. Runtime · datas do curso
  titulo('Runtime · datas do curso, tiles e estados (jsdom)');
  const T1 = tiles(tile(3, NP1), tile(4, NP2, DE('4 fevereiro 2027, 00:00')), tile(5, FIN, DE('1 abril 2027, 00:00')), tile(6, 'Avaliação NP2 (Online) · 2ª Chamada', DE('4 fevereiro 2027, 00:00')), tile(7, 'Lançamento de notas NP1'));
  const q$ = (w, x) => w.document.querySelector(x);
  const oculto = (w, x) => q$(w, x).classList.contains('psi-av-oculto');
  let w = await pagina(T1, { agora: '2027-01-20T10:00' }), d = diag(w);
  ok(d.fase === 'ok' && d.curso.origem === 'serviço do Moodle' && d.curso.inicio === '04/01/2027 00:00' && d.curso.termino === '01/04/2027 00:00', 'primeira visita, cache vazio: datas pelo serviço do Moodle');
  ok(d.avaliacoes.NP1.real === 'disponivel' && d.avaliacoes.NP2.real === 'aguardando' && d.avaliacoes.FINAL.real === 'aguardando', '20/01: só a NP1 aberta');
  ok(oculto(w, '#tile-4') && oculto(w, '#tile-5') && !oculto(w, '#tile-3'), 'NP2 e Final ocultas antes da abertura');
  ok(q$(w, '#tile-6 .badge').textContent === 'Restrito' && !oculto(w, '#tile-6') && !oculto(w, '#tile-7'), 'segunda chamada e lançamento de notas intocados');
  const chave = Array.from({ length: w.localStorage.length }, (_, i) => w.localStorage.key(i)).find(k => /^psi-av-ref-101-/.test(k));
  const salvo = JSON.parse(w.localStorage.getItem(chave));
  ok(salvo.inicio === base.inicio && salvo.termino === base.termino && !/-7$/.test(chave) && !/elegiv/.test(JSON.stringify(salvo)), 'cache: só as datas do curso, sem dado de aluno');
  const fresco = iso => ({ [chave]: { ...salvo, ts: T(iso) - 60000 } });
  fim(w);

  w = await pagina(tiles(tile(3, NP1), tile(4, NP2), tile(5, FIN, DE('1 abril 2027, 00:00'))), { agora: '2027-02-04T00:00' });
  ok(diag(w).avaliacoes.NP1.real === 'disponivel' && diag(w).avaliacoes.NP2.real === 'disponivel' && !oculto(w, '#tile-4') && oculto(w, '#tile-5'), '04/02 00h00: NP1 e NP2 abertas ao mesmo tempo; Final oculta');
  fim(w);

  const T3 = tiles(tile(3, NP1), tile(4, NP2), tile(5, FIN));
  w = await pagina(T3 + '', { agora: '2027-04-01T00:00' });
  d = diag(w);
  ok(d.avaliacoes.NP1.visual === 'encerrado-script' && d.avaliacoes.NP2.visual === 'encerrado-script', '01/04 00h00: NP1 e NP2 encerradas pelo script (folga do plugin)');
  const t4 = q$(w, '#tile-4');
  ok(t4.getAttribute('data-psi-av-trava') === 'Prazo encerrado' && /tile-restricted/.test(t4.className) && !t4.querySelector('a.tile-link').getAttribute('href') && !!t4.querySelector('.fa-lock'), 'tile travado como o restrito do Tiles');
  ok(clicar(w, '#tile-4 a.tile-link') === true && /encerrado/i.test(q$(w, '.psi-av-toast').textContent), 'clique bloqueado com aviso');
  ok(d.avaliacoes.FINAL.real === 'disponivel' && !oculto(w, '#tile-5') && !q$(w, '#tile-5').getAttribute('data-psi-av-trava'), 'Final liberada pelo Moodle (sem restrição) e no prazo: disponível');
  const antes = w.document.querySelectorAll('.psi-av-extra').length;
  w.PsiAvaliacoes.scan(); w.PsiAvaliacoes.scan(); w.eval(blocos('avaliacao_np1.html').aval);
  ok(w.document.querySelectorAll('.psi-av-extra').length === antes && w.PsiAvaliacoes.v === 2, 'varreduras e scripts repetidos não duplicam nada');
  fim(w);

  w = await pagina(tiles(tile(3, NP1), tile(4, NP2), tile(5, FIN, 'Sua nota no item Média regular (item fictício)')), { agora: '2027-04-01T10:00' });
  ok(diag(w).avaliacoes.FINAL.real === 'nao_elegivel' && oculto(w, '#tile-5'), 'Final restrita pelo Moodle (nota): não disponível');
  fim(w);
  w = await pagina(tiles(tile(3, NP1), tile(4, NP2)), { agora: '2027-04-01T10:00' });
  ok(diag(w).avaliacoes.FINAL.real === 'indeterminado' && !q$(w, '#tile-5'), 'Final ausente do DOM (oculta pelo Moodle): sem evidência, nada é recriado');
  fim(w);

  w = await pagina(tiles(tile(3, NP1, ATE('2 abril 2027, 00:00')), tile(4, NP2, ATE('2 abril 2027, 00:00')), tile(5, FIN)), { agora: '2027-04-02T00:00' });
  ok(diag(w).avaliacoes.NP1.visual === 'bloqueio-nativo' && q$(w, '#tile-3 .badge').textContent === 'Prazo encerrado' && !q$(w, '#tile-3').getAttribute('data-psi-av-trava'), 'após o limite do plugin: bloqueio nativo, o script só ajusta o texto');
  fim(w);

  // Término alterado, início mantido.
  w = await pagina(T3, { agora: '2027-04-10T10:00', curso: ['2027-01-04', '2027-05-01'], cache: fresco('2027-04-10T10:00') });
  d = diag(w);
  ok(d.curso.termino === '01/05/2027 00:00' && d.avaliacoes.NP1.real === 'disponivel' && d.avaliacoes.NP2.realInicio === '04/02/2027 00:00', 'término alterado: a fonte do Moodle vence o cache');
  fim(w);

  // Serviço recusado: restrições nativas (início pela NP2, término pelo "Até").
  w = await pagina(tiles(tile(3, NP1, ATE('2 abril 2027, 00:00')), tile(4, NP2, DE('4 fevereiro 2027, 00:00'))), { agora: '2027-01-20T10:00', curso: null });
  d = diag(w);
  ok(d.fase === 'ok' && d.curso.origem === 'restrições nativas' && d.curso.inicio === '04/01/2027 00:00' && d.curso.termino === '01/04/2027 00:00', 'sem serviço: datas pelas restrições nativas');
  fim(w);
  w = await pagina(T3, { agora: '2027-02-10T10:00', curso: null, cache: fresco('2027-02-10T10:00') });
  ok(diag(w).curso.origem === 'cache', 'sem serviço e sem restrições: cache válido');
  fim(w);

  // Timer único.
  const registro = [];
  const bTimer = blocos('avaliacao_np1.html');
  const wt = await pagina(T1 + secao(3, 'NP1', NP1) + secao(3, 'NP1', NP1), { agora: '2027-02-03T23:59:50' });
  const st = wt.setTimeout.bind(wt), ct = wt.clearTimeout.bind(wt);
  wt.setTimeout = (fn, ms) => { const id = st(fn, ms); registro.push({ id, ms, vivo: true }); return id; };
  wt.clearTimeout = id => { const r = registro.find(x => x.id === id); if (r) r.vivo = false; ct(id); };
  wt.PsiAvaliacoes.scan(); wt.PsiAvaliacoes.scan();
  const scans = registro.filter(x => x.ms !== 300 && x.vivo);
  ok(scans.length === 1 && scans[0].ms === 10250, 'um único timer para a próxima transição (04/02 00h00)');
  fim(wt);

  const wa = await pagina(T1, { agora: '2027-02-10T10:00' }), wb = await pagina(T1, { agora: '2027-02-10T10:00' });
  wb.M.cfg.userId = 99; wb.PsiAvaliacoes.scan();
  ok(JSON.stringify(diag(wa).avaliacoes) === JSON.stringify(diag(wb).avaliacoes), 'dois alunos: mesmos prazos, qualquer que seja a matrícula');
  fim(wa); fim(wb);

  // ============================================================ 9. Seção aberta e atividades
  titulo('Runtime · seção aberta e atividades quiz/assign');
  const url2 = `${URL0}&section=4`;
  const ATIVS = ativ(11, 'quiz', 'Questionário NP2') + ativ(12, 'assign', 'Tarefa NP2') + ativ(13, 'forum', 'Fórum de dúvidas') + ativ(14, 'assign', 'Tarefa com restrição própria', '<div class="availabilityinfo isrestricted">Restrito Disponível se: De 4 fevereiro 2027</div>');
  const SEC_NP2 = secao(4, 'NP2', NP2, ATIVS);
  const trava = id => q$(w, id).getAttribute('data-psi-av-trava');
  let liberar; const lento = new Promise(r => { liberar = r; });
  w = await pagina(SEC_NP2, { url: url2, agora: '2027-04-01T09:00', lento, bloco: blocos('avaliacao_np2.html') });
  await espera(30);
  ok(q$(w, '#section-4').classList.contains('psi-av-verificando') && diag(w).fase === 'verificando', 'enquanto verifica, o conteúdo avaliativo fica oculto');
  liberar(); await espera(60);
  const s4 = q$(w, '#section-4');
  ok(s4.classList.contains('psi-av-travada') && /Prazo encerrado/.test(s4.querySelector('.psi-av-aviso').textContent) && s4.querySelector('[data-psi-av-estado]').textContent === 'Prazo encerrado.', 'seção aberta por link depois do término: travada');
  ok(trava('#module-11') === 'Prazo encerrado' && trava('#module-12') === 'Prazo encerrado' && trava('#module-13') == null && trava('#module-14') == null, 'quiz e tarefa controlados; fórum e atividade com restrição própria preservados');
  ok(clicar(w, '#module-11 a.aalink') === true && clicar(w, '#module-13 a.aalink') === false, 'clique no Questionário bloqueado; no Fórum, livre');
  fim(w);
  w = await pagina(SEC_NP2, { url: url2, agora: '2027-01-20T09:00', bloco: blocos('avaliacao_np2.html') });
  ok(oculto(w, '#section-4'), 'NP2 antes da abertura: seção oculta na interface');
  fim(w);
  w = await pagina(SEC_NP2, { url: url2, agora: '2027-03-31T12:00', bloco: blocos('avaliacao_np2.html') });
  ok(!oculto(w, '#section-4') && !q$(w, '#section-4').classList.contains('psi-av-travada') && trava('#module-11') == null && q$(w, '#section-4 [data-psi-av-estado]').textContent === 'Encerra hoje às 23:59.', 'último dia: livre, "Encerra hoje às 23:59."');
  fim(w);

  // ============================================================ 10. Exclusões e exceções
  titulo('Runtime · exclusões e exceções de atividades');
  const vx = variante(x => {
    x.restricoes.excluir = ['Questionário de treino'];
    x.restricoes.excecoes = [{ atividade: 'Questionário curto', secao: 'NP1', janela: { inicio: 0, encerramento: 30 } }, { atividade: 'Questionário longo', secao: 'NP1', janela: { inicio: 0, encerramento: 400 } }];
  });
  const SEC_NP1 = secao(3, 'NP1', NP1, ativ(21, 'quiz', 'Questionário curto') + ativ(22, 'quiz', 'Questionário longo') + ativ(23, 'quiz', 'Questionário de treino') + ativ(24, 'quiz', 'Questionário 01'));
  w = await pagina(SEC_NP1, { url: `${URL0}&section=3`, agora: '2027-02-20T10:00', bloco: blocos('avaliacao_np1.html', vx.dir) });
  ok(trava('#module-21') === 'Prazo encerrado' && trava('#module-22') == null && trava('#module-23') == null && trava('#module-24') == null, 'exceção encurta; exclusão fica livre; as demais seguem a seção');
  fim(w);
  w = await pagina(SEC_NP1, { url: `${URL0}&section=3`, agora: '2027-04-01T10:00', bloco: blocos('avaliacao_np1.html', vx.dir) });
  ok(trava('#module-22') === 'Prazo encerrado' && trava('#module-23') == null, 'exceção que tentava ampliar não passa do término');
  fim(w);

  // ============================================================ 11. Sem fonte confiável
  titulo('Runtime · sem fonte confiável');
  w = await pagina(SEC_NP2, { url: url2, agora: '2027-03-18T09:00', curso: null, inicial: '<html><body></body></html>', bloco: blocos('avaliacao_np2.html') });
  await espera(60);
  d = diag(w);
  ok(d.fase === 'indeterminado' && d.curso === null && /nenhuma fonte/.test(d.motivo) && w.__buscas.length === 1, 'sem serviço, restrições ou cache: indeterminado (uma busca da página do curso)');
  ok(/Não foi possível confirmar os prazos/.test(q$(w, '#section-4 .psi-av-aviso').textContent) && !oculto(w, '#section-4') && trava('#module-11') == null, 'avisa e mantém a disponibilidade nativa');
  fim(w);
  w = await pagina(T3, { agora: '2027-03-10T10:00', curso: ['2027-01-04', null] });
  ok(diag(w).fase === 'indeterminado' && /término/.test(diag(w).motivo) && !oculto(w, '#tile-5'), 'curso sem data de término: não inventa duração');
  fim(w);
  w = await pagina(T3, { agora: '2027-03-10T10:00', curso: ['2027-04-01', '2027-01-04'] });
  ok(diag(w).fase === 'indeterminado' && /anterior/.test(diag(w).motivo), 'término anterior ao início: diagnóstico');
  fim(w);
  w = await pagina(tiles(tile(3, NP1, ATE('2 abril 2027, 00:00')), tile(4, NP2, ATE('9 abril 2027, 00:00'))), { agora: '2027-03-10T10:00', curso: null });
  ok(diag(w).fase === 'indeterminado' && /divergem/.test(diag(w).motivo), 'restrições em conflito: indeterminado');
  fim(w);
  const ve = variante(x => { x.calendario.inicioExplicito = '2027-01-04'; x.calendario.terminoExplicito = '2027-04-01'; });
  w = await pagina(SEC_NP2, { url: url2, agora: '2027-03-18T09:00', curso: null, bloco: blocos('avaliacao_np2.html', ve.dir) });
  await espera(60);
  ok(diag(w).curso && diag(w).curso.origem === 'explicita' && diag(w).avaliacoes.NP2.real === 'disponivel', 'datas explícitas: só como último recurso, com a origem registrada');
  fim(w);

  // ============================================================ 12. Navegação, edição, licença
  titulo('Runtime · navegação, edição e licença');
  const NAV = `<a id="seta" class="next_section" href="${URL0}&amp;section=4">Avaliação NP2 ►</a>`;
  w = await pagina(T3 + NAV, { agora: '2027-04-01T09:00' });
  ok(clicar(w, '#seta') === true && /Prazo encerrado/.test(q$(w, '#seta').getAttribute('title')), 'seta para seção encerrada bloqueada e identificada');
  ok(clicar(w, '#tile-5 a.tile-link') === false, 'Final disponível e navegação geral preservadas');
  fim(w);
  const vd = variante(x => { x.navegacao.destinoSeguro = 'Pesquisa de Satisfação'; });
  w = await pagina(tiles(tile(3, NP1), tile(4, NP2), tile(9, 'Pesquisa de Satisfação')) + NAV, { agora: '2027-04-01T09:00', bloco: blocos('avaliacao_np1.html', vd.dir) });
  let foi = 0;
  q$(w, '#tile-9 a.tile-link').addEventListener('click', e => { foi++; e.preventDefault(); });
  clicar(w, '#seta');
  ok(foi === 1, 'destino seguro configurável');
  fim(w);
  w = await pagina(T3, { agora: '2027-04-01T09:00', corpoClasse: 'editing' });
  ok(w.document.querySelectorAll('[data-psi-av-trava], .psi-av-extra, .psi-av-oculto').length === 0, 'modo de edição: nada é travado nem ocultado');
  fim(w);
  w = await pagina(T3, { agora: '2027-04-01T09:00', host: 'ava.outro.edu', url: 'https://ava.outro.edu/course/view.php?id=101' });
  await espera(40);
  ok(w.document.querySelectorAll('[data-psi-av-trava], .psi-av-oculto').length === 0 && diag(w).desligado === true, 'domínio sem licença: controle desativado');
  fim(w);
  w = await pagina(T3, { agora: '2027-03-18T09:00', url: `${URL0}&psiAgora=2027-01-05&psiInicio=2027-06-01&psiFim=2027-07-01` });
  ok(diag(w).curso.inicio === '04/01/2027 00:00' && diag(w).agoraLocal === '18/03/2027 09:00', 'parâmetros de simulação ignorados no domínio do AVA');
  fim(w);
  w = await pagina(T3, { agora: '2027-03-18T09:00', host: 'localhost', url: 'http://localhost/course/view.php?id=101&psiAgora=2027-01-05T08:30:15&psiInicio=2027-01-04&psiFim=2027-04-01' });
  ok(diag(w).agoraLocal === '05/01/2027 08:30' && diag(w).curso.origem === 'simulada', 'na prévia local a simulação vale');
  fim(w);

  // ============================================================ 13. Calendário
  titulo('Runtime · banner do calendário');
  const cal = `<ul>${['NP1', 'NP2', 'FINAL'].map(k => `<li><span data-psi-av-datas="${k}">x</span></li>`).join('')}</ul>`;
  w = await pagina(T3 + cal, { agora: '2027-03-18T09:00', bloco: blocos('00_calendario.html') });
  const dt = k => q$(w, `[data-psi-av-datas="${k}"]`).textContent;
  ok(dt('NP1') === '04/01/2027 a 31/03/2027' && dt('NP2') === '04/02/2027 a 31/03/2027' && dt('FINAL') === '01/04/2027 a 03/04/2027', 'calendário mostra só os prazos acadêmicos (sem folgas)');
  fim(w);
  w = await pagina('<ul class="tiles"></ul>' + cal, { agora: '2027-03-18T09:00', curso: null, bloco: blocos('00_calendario.html') });
  await espera(60);
  ok(dt('NP2') === 'Não foi possível confirmar os prazos', 'sem fonte: sem datas inventadas');
  fim(w);
  const soCal = hCalBase;
  w = await pagina(T3 + soCal, { agora: '2027-03-18T09:00', bloco: blocos('00_calendario.html') });
  const finais = () => [...w.document.querySelectorAll('[data-psi-av-so-elegivel="FINAL"]')].map(e => e.style.display).join('|');
  ok(finais() === 'none|none', 'antes do término a Final não aparece no calendário, mesmo para elegíveis');
  fim(w);
  w = await pagina(T3 + soCal, { agora: '2027-04-02T09:00', bloco: blocos('00_calendario.html') });
  ok(finais() === 'flex|', 'depois do término, elegível: linha e cartão da Final aparecem');
  fim(w);
  w = await pagina(tiles(tile(3, NP1), tile(4, NP2)) + soCal, { agora: '2027-04-02T09:00', bloco: blocos('00_calendario.html') });
  ok(finais() === 'none|none', 'sem evidência de elegibilidade: Final continua oculta');
  fim(w);

  // ============================================================ 14. Banner principal (layout)
  titulo('Abertura da sala no topo');
  {
    const { JSDOM } = require('jsdom');
    const rt = fs.readFileSync(path.join(__dirname, '..', 'banners', 'src', 'psi-avaliacoes.js'), 'utf8');
    const trecho = rt.slice(rt.indexOf('// O formato Tiles foca'));
    const abrir = antes => {
      const d = new JSDOM('<ul><li class="tile tile-clickable" tabindex="0">A</li></ul>', { runScripts: 'outside-only', url: 'http://localhost/course/view.php?id=1' });
      const w = d.window; w.voltas = 0; w.scrollTo = () => { w.voltas++; }; w.setTimeout = f => f(); w.eval(trecho);
      if (antes) antes(w);
      w.document.querySelector('li').focus();
      return w.voltas;
    };
    ok(abrir() === 1, 'foco automático no cartão devolve a página ao topo');
    ok(abrir(w => w.document.dispatchEvent(new w.Event('wheel'))) === 0, 'depois que o usuário interage, não mexe na rolagem');
  }

  titulo('Banner principal · imagens em base64, vista de prazos e crédito');
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const dirImg = fs.mkdtempSync(path.join(os.tmpdir(), 'psi-av-img-'));
  fs.writeFileSync(path.join(dirImg, 'fundo.png'), PNG);
  fs.writeFileSync(path.join(dirImg, 'logo.png'), PNG);
  const comImg = variante(d => { d.imagens = { fundo: path.relative(RAIZ, path.join(dirImg, 'fundo.png')), logo: path.relative(RAIZ, path.join(dirImg, 'logo.png')) }; d.oferta.periodo = '2026.2.1'; });
  const htmlImg = fs.readFileSync(path.join(comImg.dir, '00_calendario.html'), 'utf8');
  const semScript = h => h.slice(0, h.indexOf('<script'));
  ok(comImg.status === 0 && (htmlImg.match(/data:image\/png;base64,/g) || []).length === 2, 'fundo e logo entram em base64 no fragmento do calendário');
  ok(/url\('data:image\/png;base64,/.test(htmlImg) && /<img src="data:image\/png;base64,/.test(htmlImg), 'fundo no CSS e logo na tag img, ambos em data URI');
  ok(!/\d{2}\/\d{2}\/\d{4}/.test(semScript(htmlImg)) && !/20\d\d-\d\d-\d\d/.test(semScript(htmlImg)), 'nenhuma data acadêmica fixa no HTML do banner');
  ok(/Calendário Avaliativo/.test(htmlImg) && !/2026\.2\.1/.test(htmlImg), 'título fixo "Calendário Avaliativo", sem o nome do período');
  ok(!/data:image/.test(fs.readFileSync(path.join(SAIDA, '00_calendario.html'), 'utf8')), 'sem imagens configuradas, o banner usa só cores (exemplo versionado sem imagens)');
  const semArq = variante(d => { d.imagens = { fundo: 'img/teste/nao-existe.jpg' }; });
  ok(semArq.status !== 0 && /não encontrado|arquivo não/.test(semArq.saida), 'imagem inexistente interrompe a geração com mensagem clara');

  const fragCal = semScript(htmlImg);
  w = await pagina(T3 + fragCal, { agora: '2027-03-31T10:00', bloco: blocos('00_calendario.html', comImg.dir) });
  const docu = () => w.document, qb = s => docu().querySelector(s);
  const visivel = s => qb(s).style.display !== 'none';
  ok(['NP1', 'NP2', 'FINAL'].map(k => qb('[data-psi-av-datas="' + k + '"]').textContent).join('|') === '04/01/2027 a 31/03/2027|04/02/2027 a 31/03/2027|01/04/2027 a 03/04/2027', 'tabela do banner preenchida pelo script (prazos acadêmicos)');
  ok(visivel('[data-psi-av-vista="banner"]') && !visivel('[data-psi-av-vista="prazos"]'), 'a vista inicial é o banner');
  ok(docu().querySelectorAll('.psi-credito').length === 1 && qb('.psi-av-calendario').lastElementChild.className === 'psi-credito', 'um único crédito do autor, como filho direto e último do banner');
  qb('[data-psi-av-ver="prazos"]').click();
  ok(!visivel('[data-psi-av-vista="banner"]') && visivel('[data-psi-av-vista="prazos"]') && !visivel('[data-psi-av-ver="prazos"]') && visivel('[data-psi-av-ver="banner"]'), 'botão "Ver prazos" mostra os cartões e troca o botão');
  const cartao = k => qb('[data-psi-av-card="' + k + '"]');
  const sit = k => cartao(k).querySelector('[data-psi-av-card-status]').textContent;
  ok(sit('NP1') === 'Finalizando' && sit('NP2') === 'Finalizando' && sit('FINAL') === 'A iniciar', 'estados dos cartões: finalizando (menos de 48 h) e a iniciar');
  const rel = k => cartao(k).querySelector('[data-psi-av-card-timer]').textContent;
  ok(/^Encerra em 14h 00m 00s$/.test(rel('NP1')) && /^Encerra em 14h 00m 00s$/.test(rel('NP2')) && /^Abre em 14h/.test(rel('FINAL')), 'contagem regressiva calculada pelo instante simulado');
  ok(cartao('NP2').querySelector('[data-psi-av-card-inicio]').textContent === '04/02/2027' && cartao('NP2').querySelector('[data-psi-av-card-fim]').textContent === '31/03/2027', 'cartão mostra início e último dia (encerramento exclusivo)');
  qb('[data-psi-av-ver="banner"]').click();
  ok(visivel('[data-psi-av-vista="banner"]') && !visivel('[data-psi-av-vista="prazos"]') && visivel('[data-psi-av-ver="prazos"]'), '"Voltar ao banner" restaura a vista inicial');
  fim(w);

  // ============================================================ 15. Banners das seções (layout padronizado)
  titulo('Banners das seções · moldura única, blocos de conteúdo e mapa de notas');
  const lerFrag = (dir, a) => fs.readFileSync(path.join(dir, a), 'utf8');
  ['avaliacao_np1.html', 'avaliacao_np2.html', 'avaliacao_final.html', '00_calendario.html'].forEach(a => {
    const h = lerFrag(comImg.dir, a);
    ok((h.match(/data:image\/png;base64,/g) || []).length === 2 && /Desenvolvido por/.test(h) && !/2026\.2\.1/.test(semScript(h)), a + ': mesmo fundo e logo em base64, crédito e sem o nome do período');
    ok(/data-psi-av-logo/.test(h) && !/background:#fff;padding:14px 16px/.test(h) && /max-width:1080px/.test(h), a + ': mesma moldura (selo do logo sobre o fundo verde, sem faixa branca, e largura)');
  });
  const hNp1 = semScript(lerFrag(comImg.dir, 'avaliacao_np1.html'));
  ok(/data-psi-av="NP1"/.test(hNp1) && /data-psi-av-estado/.test(hNp1) && /data-psi-av-datas="NP1"/.test(hNp1) && /data-psi-av-card="NP1"/.test(hNp1), 'banner da NP1 mantém o marcador da seção e a faixa de estado dinâmica');
  ok(/Composição das avaliações/.test(hNp1) && /Cálculo da média/.test(hNp1) && /data-psi-av-notas/.test(hNp1) && /Média da Disciplina/.test(hNp1), 'NP1: composição, cálculo da média e botão do mapa de notas');
  const hFin = semScript(lerFrag(comImg.dir, 'avaliacao_final.html'));
  ok(/≥/.test(hFin) && />Aprovado</.test(hFin) && /Recuperação de Nota/.test(hFin), 'Final: fórmula com ≥, selo "Aprovado" e título de recuperação');
  ok(!/\d{2}\/\d{2}\/\d{4}/.test(hNp1 + hFin), 'banners das seções sem data acadêmica fixa');
  ok(/\*\*/.test(JSON.stringify(DADOS.conteudo)) && !/\*\*/.test(hNp1), 'marcação **destaque** vira negrito dourado (sem asteriscos no HTML)');
  const xss = variante(d => { d.conteudo.NP2.blocos[1].titulo = '<img src=x onerror=1>'; });
  ok(xss.status === 0 && !/<img src=x/.test(lerFrag(xss.dir, 'avaliacao_np2.html')) && /&lt;img src=x/.test(lerFrag(xss.dir, 'avaliacao_np2.html')), 'texto do conteúdo é escapado');
  const ruim = variante(d => { d.conteudo.NP9 = { blocos: [] }; d.conteudo.NP1.blocos[0].tipo = 'inexistente'; });
  ok(ruim.status !== 0 && /avaliação inexistente/.test(ruim.saida) && /tipo deve ser um de/.test(ruim.saida), 'conteúdo inválido (avaliação inexistente e tipo de bloco desconhecido) interrompe a geração');
  const semConteudo = variante(d => { delete d.conteudo; });
  ok(semConteudo.status === 0 && /data-psi-av-estado/.test(lerFrag(semConteudo.dir, 'avaliacao_np2.html')), 'sem conteudo, o banner da seção ainda mostra cabeçalho e estado');

  // Runtime: banner da NP1 completo na página
  const URLN = `${URL0}&section=3`;
  w = await pagina(SEC_NP1.replace(/<div class="summary">[\s\S]*?<\/div><\/div>/, '<div class="summary"></div>') + hNp1, { url: URLN, agora: '2027-02-25T10:00', bloco: blocos('avaliacao_np1.html', comImg.dir) });
  await espera(60);
  const faixaNp1 = w.document.querySelector('[data-psi-av="NP1"] [data-psi-av-card="NP1"]');
  ok(faixaNp1 && faixaNp1.querySelector('[data-psi-av-card-status]').textContent === 'No prazo', 'faixa de estado da NP1: "No prazo"');
  ok(/^Encerra em 3\d dias$/.test(faixaNp1.querySelector('[data-psi-av-card-timer]').textContent) && /^\d\d\/\d\d\/\d{4} a \d\d\/\d\d\/\d{4}$/.test(faixaNp1.querySelector('[data-psi-av-datas]').textContent), 'faixa mostra contagem regressiva e o período calculados');
  ok(faixaNp1.style.background === '' || !/243, 244, 246/.test(faixaNp1.style.background), 'faixa escura não recebe o fundo claro dos cartões');
  const lnk = w.document.querySelector('[data-psi-av-notas]');
  ok(lnk && lnk.getAttribute('href') === W + '/grade/report/user/index.php?id=101', 'botão do mapa de notas aponta para o relatório do curso (endereço do próprio Moodle, sem domínio fixo no código)');
  ok(w.document.querySelectorAll('[data-psi-av="NP1"] > .psi-credito').length === 1, 'banner da seção tem um único crédito, como filho direto');
  fim(w);


  // ============================================================ 16. Reestruturação (pareceres): faixa, encerrado, ir, fórmula, calendário, animações
  titulo('Banners · faixa enxuta, estado encerrado, "ir para a atividade", fórmula, calendário e animações');
  const hNp2 = semScript(lerFrag(comImg.dir, 'avaliacao_np2.html')), hCal = semScript(lerFrag(comImg.dir, '00_calendario.html'));
  // Estrutura única nos quatro banners
  ['avaliacao_np1.html', 'avaliacao_np2.html', 'avaliacao_final.html'].forEach(a => {
    const h = semScript(lerFrag(comImg.dir, a));
    const ord = ['<h2', 'data-psi-av-card='].map(x => h.indexOf(x)).concat(h.search(/data-psi-av-bloco="(?!encerrado)/));
    ok(ord.every((x, i) => x > 0 && (i === 0 || x > ord[i - 1])) && /data-psi-av-ir/.test(h) && /data-psi-av-periodo/.test(h), a + ': mesma ordem (cabeçalho, faixa, blocos) e botão "ir"');
  });
  ok(/>Ver prazos com contagem regressiva</.test(hCal) && /Voltar ao banner</.test(hCal) && !/Clique Para|Voltar Ao/.test(hCal), 'calendário: rótulos "Ver prazos" / "Voltar ao banner"');
  ok(hCal.indexOf('data-psi-av-ver="prazos"') > hCal.indexOf('</ol>') && !/Entenda as cores|Disciplina (Azul|Verde|Amarela)/.test(hCal), 'calendário: "Ver prazos" fica depois do percurso e sem legenda de cores das disciplinas');
  ok(/data-psi-av-situacao="NP1"/.test(hCal) && !/data-psi-av-hoje|Hoje:/.test(hCal), 'calendário: chip de situação por avaliação e sem a linha "Hoje" (redundante)');
  // Nenhum texto de conteúdo abaixo de 12 px nos fragmentos (o crédito do autor é constante legada, fora deste teste)
  ['avaliacao_np1.html', 'avaliacao_np2.html', 'avaliacao_final.html', '00_calendario.html'].forEach(a => {
    const h = semScript(lerFrag(comImg.dir, a)).replace(/<div class="psi-credito"[\s\S]*$/, '');
    ok(![...h.matchAll(/font-size:(\d+(?:\.\d+)?)px/g)].some(m => +m[1] < 12), a + ': nenhum font-size abaixo de 12 px');
  });
  // visivelEm / encerrado: geração e validação
  ok(/data-psi-av-bloco="cartoes" data-psi-av-anim="3" data-psi-av-visivel="aguardando disponivel"/.test(hNp2) && /data-psi-av-bloco="destaque"[^>]*data-psi-av-visivel="aguardando disponivel"/.test(hNp2), 'NP2: blocos de orientações marcados para sumir no encerrado');
  ok(!/data-psi-av-bloco="grupos"[^>]*data-psi-av-visivel/.test(hNp1), 'bloco sem visivelEm aparece sempre (sem atributo)');
  ok(!/data-psi-av-aviso-encerrado/.test(hNp1 + hNp2), 'sem conteudo[K].encerrado não há cartão repetindo "Prazo encerrado"');
  const encCfg = variante(d => { d.conteudo.NP2.encerrado = { titulo: 'Avaliação encerrada', texto: 'Veja a **segunda chamada**.' }; });
  ok(encCfg.status === 0 && /Avaliação encerrada/.test(lerFrag(encCfg.dir, 'avaliacao_np2.html')) && /<strong[^>]*>segunda chamada<\/strong>/.test(lerFrag(encCfg.dir, 'avaliacao_np2.html')), 'conteudo[K].encerrado personaliza o aviso (com **destaque**)');
  const visRuim = variante(d => { d.conteudo.NP2.blocos[0].visivelEm = ['encerrando']; d.conteudo.NP1.encerrado = { texto: 'x' }; });
  ok(visRuim.status !== 0 && /visivelEm deve ser uma lista/.test(visRuim.saida) && /encerrado\.titulo/.test(visRuim.saida), 'visivelEm e encerrado inválidos interrompem a geração');
  // Fórmula inequívoca
  ok(/aria-label="Avaliação NP1 mais Avaliação NP2, tudo dividido por 2, é igual a Média da Disciplina"/.test(hNp1) && /border-top:3px solid #12261f;padding-top:8px;text-align:center;"><span[^>]*>2</.test(hNp1) && />÷ 2</.test(hNp1), 'média: fração (NP1 + NP2 sobre 2) na linha, "÷ 2" na pilha e leitura por extenso');
  ok(/aria-label="Média da Disciplina mais Avaliação Final, tudo dividido por 2, é maior ou igual a 5,0, Aprovado"/.test(hFin), 'Final: leitura por extenso com ≥ e selo');
  // Runtime: faixa, encerrado, ir, calendário
  const ATV = ativ(31, 'quiz', 'Questionário NP2') + ativ(32, 'assign', 'Tarefa NP2');
  const secNp2 = '<li class="section main" id="section-4" data-section="4"><div class="content"><h3 class="sectionname">' + NP2 + '</h3><div class="summary">' + hNp2 + '</div><ul class="section">' + ATV + '</ul></div></li>';
  const blNp2 = blocos('avaliacao_np2.html', comImg.dir);
  const estadoDe = (agora, extra = '') => pagina(secNp2 + extra, { url: url2, agora, bloco: blNp2 });
  w = await estadoDe('2027-02-03T10:00');
  const ban = () => w.document.querySelector('[data-psi-av="NP2"]');
  const fx = () => ban().querySelector('[data-psi-av-card="NP2"]');
  const exibido = el => { for (let e = el; e && e !== w.document.body; e = e.parentElement) if (e.style.display === 'none') return false; return true; };
  ok(fx().querySelector('[data-psi-av-card-status]').textContent === 'A iniciar' && ban().querySelector('[data-psi-av-estado]').textContent === 'Esta avaliação ainda não está aberta.', 'A iniciar: pílula + uma frase principal');
  ok(/^Abre em 14h 00m 00s$/.test(fx().querySelector('[data-psi-av-card-timer]').textContent) && exibido(ban().querySelector('[data-psi-av-periodo]')) && ban().querySelector('[data-psi-av-datas]').textContent === '04/02/2027 a 31/03/2027', 'A iniciar: contagem em dias e linha de período (sem repetir "abre em")');
  ok(!exibido(ban().querySelector('[data-psi-av-ir]')), '"Ir para a atividade" oculto antes de abrir');
  ok(ban().getAttribute('data-psi-av-estado-visual') === 'aguardando' && /\[data-psi-av-estado-visual="encerrado"\] \[data-psi-av-visivel\]:not\(\[data-psi-av-visivel~="encerrado"\]\)\{display:none!important\}/.test(w.document.getElementById('psi-av-estilo').textContent), 'runtime injeta a regra que esconde blocos por estado');
  fim(w);
  w = await estadoDe('2027-03-30T10:00');
  ok(fx().querySelector('[data-psi-av-card-status]').textContent === 'Finalizando' && ban().querySelector('[data-psi-av-estado]').textContent === 'Disponível até 31/03/2027 às 23:59.' && !exibido(ban().querySelector('[data-psi-av-periodo]')), 'Disponível (menos de 48 h, não é o último dia): frase "Disponível até ... às 23:59." e sem linha de período');
  ok(/^Encerra em 1 dia$|^Encerra em \d+h \d\dm \d\ds$/.test(fx().querySelector('[data-psi-av-card-timer]').textContent), 'contagem coerente com a regra de 48 h');
  const bir = ban().querySelector('[data-psi-av-ir]');
  let rolou = null; w.document.querySelector('#module-31').scrollIntoView = function (o) { rolou = o; };
  ok(exibido(bir), '"Ir para a atividade" visível quando disponível e há quiz/assign na seção');
  bir.click();
  ok(rolou && rolou.behavior === 'smooth' && w.document.activeElement === w.document.querySelector('#module-31 a.aalink'), 'clique rola suavemente até a primeira atividade e foca o link');
  fim(w);
  w = await estadoDe('2027-03-31T10:00');
  ok(fx().querySelector('[data-psi-av-card-status]').textContent === 'Finalizando' && ban().querySelector('[data-psi-av-estado]').textContent === 'Encerra hoje às 23:59.' && fx().getAttribute('data-psi-av-card-situacao') === 'finalizando', 'Finalizando: reforço "Encerra hoje às 23:59." e marca de situação para o pulso');
  ok(/^Encerra em 13h 59m \d\ds$|^Encerra em 14h 00m 00s$/.test(fx().querySelector('[data-psi-av-card-timer]').textContent) && /psi-av-pulso/.test(w.document.getElementById('psi-av-estilo').textContent), 'menos de 48 h: horas/minutos/segundos; pulso sutil definido');
  fim(w);
  w = await estadoDe('2027-04-05T10:00');
  ok(ban().getAttribute('data-psi-av-estado-visual') === 'encerrado' && ban().querySelector('[data-psi-av-estado]').textContent === 'Prazo encerrado.' && exibido(ban().querySelector('[data-psi-av-periodo]')) && fx().querySelector('[data-psi-av-card-timer]').textContent === '' && !exibido(ban().querySelector('[data-psi-av-ir]')), 'Encerrado: frase única, período visível, sem contagem e sem botão "ir"');
  fim(w);
  w = await pagina(hNp2, { url: url2, agora: '2027-03-30T10:00', bloco: blNp2 });
  ok(!exibido(w.document.querySelector('[data-psi-av-ir]')), '"Ir" fica oculto quando a seção não tem quiz/assign no DOM');
  fim(w);
  // Calendário: chips, "Hoje" e alternância
  w = await pagina(T3 + hCal, { agora: '2027-03-31T10:00', bloco: blocos('00_calendario.html', comImg.dir) });
  const chip = k => w.document.querySelector('[data-psi-av-situacao="' + k + '"]');
  ok(chip('NP1').textContent === 'Finalizando' && chip('NP2').textContent === 'Finalizando' && chip('FINAL').textContent === 'A iniciar' && chip('NP2').getAttribute('data-psi-av-situacao-valor') === 'finalizando', 'calendário: chip de situação por avaliação preenchido pelo runtime');
  ok(!w.document.querySelector('[data-psi-av-hoje]') && !/Hoje:/.test(w.document.body.textContent), 'calendário: sem a linha "Hoje: dd/mm/aaaa" (redundante)');
  fim(w);
  // Animações: só transform/opacity, reduced-motion, sem timers novos
  w = await pagina(T3 + hCal, { agora: '2027-03-31T10:00', bloco: blocos('00_calendario.html', comImg.dir) });
  const css = w.document.getElementById('psi-av-estilo').textContent;
  ok(/@keyframes psi-av-entra\{from\{opacity:0;transform:translateY\(10px\)\}to\{opacity:1;transform:none\}\}/.test(css) && /\.4s/.test(css), 'entrada: fade + 10 px em 400 ms');
  const kf = [...css.matchAll(/@keyframes [\w-]+\{([\s\S]*?\})\}/g)].map(m => m[1]).join('');
  ok(!/(width|height|top|left|margin|padding)\s*:/.test(kf) && /transform/.test(kf) && /opacity/.test(kf), 'keyframes só usam transform e opacity');
  const rm = css.slice(css.indexOf('@media (prefers-reduced-motion:reduce)'));
  ok(css.includes('@media (prefers-reduced-motion:reduce)') && /animation:none!important/.test(rm) && /transition:none!important/.test(rm) && /transform:none!important/.test(rm), 'prefers-reduced-motion desliga animações, transições e deslocamento do hover');
  ok(/\[data-psi-av-btn\]:hover/.test(css) && /\[data-psi-av-hover\]:hover/.test(css) && /focus-visible\{outline:3px/.test(css), 'hover em botões/cartões e foco visível por teclado');
  ok(!/infinite/.test(css.replace(/\[data-psi-av-card-situacao="finalizando"\][^}]*\}/, '')), 'único loop infinito: o pulso do estado "Finalizando"');
  fim(w);
  // ============================================================ 16. Fórmula da média no celular
  titulo('Fórmula da média · versão em pilha para telas estreitas');
  const hF1 = semScript(fs.readFileSync(path.join(comImg.dir, 'avaliacao_np1.html'), 'utf8'));
  const hF2 = semScript(fs.readFileSync(path.join(comImg.dir, 'avaliacao_final.html'), 'utf8'));
  const pilhaDe = h => (/<div class="psi-av-fm-pilha"[\s\S]*?<\/div>(?=<\/div><div style="max-width:860px|<\/div><\/div><\/div>)/.exec(h) || [''])[0];
  ok((hF1.match(/psi-av-fm-linha/g) || []).length === 1 && (hF1.match(/psi-av-fm-pilha/g) || []).length === 1, 'NP1: a fórmula tem a linha única e a pilha');
  ok(/class="psi-av-fm-pilha" aria-hidden="true" style="display:none;flex-direction:column/.test(hF1), 'a pilha nasce oculta (sem o runtime, vale a linha única)');
  ok(/role="img" aria-label="[^"]*Avaliação NP1[^"]*Avaliação NP2[^"]*" data-psi-av-formula/.test(hF1), 'o texto acessível com a conta por extenso fica no contêiner (as duas versões são aria-hidden)');
  const pNp1 = pilhaDe(hF1).replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
  ok(/Avaliação NP1\|\+\|Avaliação NP2\|÷ 2\|=\|Média da Disciplina/.test(pNp1), 'pilha da NP1: termos, "+", "÷ 2", "=" e resultado, um por linha e na ordem');
  const pFin = pilhaDe(hF2).replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
  ok(/Média da Disciplina\|\+\|Avaliação Final\|÷ 2\|≥\|5,0\|Aprovado/.test(pFin), 'pilha da Final: com "≥", a nota mínima e o selo "Aprovado"');
  w = await pagina(T3, { agora: '2027-03-18T09:00', bloco: blocos('avaliacao_np1.html', comImg.dir) });
  const cssFm = w.document.getElementById('psi-av-estilo').textContent;
  ok(/@container \(max-width:700px\)\{\.psi-av-fm-linha\{display:none!important\}\.psi-av-fm-pilha\{display:flex!important\}/.test(cssFm), 'runtime: container query troca a linha pela pilha abaixo de 700 px do bloco');
  ok(/@supports not \(container-type:inline-size\)\{@media \(max-width:900px\)/.test(cssFm), 'runtime: sem container query, usa a largura da janela como alternativa');
  fim(w);

  // ============================================================ 17. Correções do QA (rodada 2)
  titulo('QA · sem laço de varredura, contraste e alvo de toque');
  w = await pagina(T3 + fragCal, { agora: '2027-02-05T10:00', bloco: blocos('00_calendario.html', comImg.dir) });
  await espera(900);
  let nMut = 0;
  const obsDom = new w.MutationObserver(l => { nMut += l.length; });
  obsDom.observe(w.document.body, { childList: true, subtree: true, characterData: true });
  await espera(1300);
  obsDom.disconnect();
  ok(nMut === 0, 'calendário: depois de estabilizar, nenhuma mutação no DOM (sem laço de varredura; ' + nMut + ' mutações em 1,3 s)');
  fim(w);
  const hNp2b = semScript(fs.readFileSync(path.join(comImg.dir, 'avaliacao_np2.html'), 'utf8'));
  w = await pagina(SEC_NP2.replace(/<div class="summary">[\s\S]*?<\/div><\/div>/, '<div class="summary"></div>') + hNp2b, { url: url2, agora: '2027-03-31T10:00', bloco: blocos('avaliacao_np2.html', comImg.dir) });
  await espera(80);
  const pilNp2 = w.document.querySelector('[data-psi-av="NP2"] [data-psi-av-card-status]');
  ok(pilNp2 && pilNp2.textContent === 'Finalizando' && pilNp2.style.background === 'rgb(180, 83, 9)', 'pílula "Finalizando" usa #b45309 (branco sobre ele passa de 4,5:1)');
  fim(w);
  const lumRel = c => { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(x => x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  ok(1.05 / (lumRel('#b45309') + 0.05) >= 4.5, 'contraste do texto branco sobre #b45309 é de pelo menos 4,5:1');
  ok(/data-psi-av-ir data-psi-av-btn style="[^"]*min-height:44px;display:none;"/.test(hNp1), 'botão "Ir para a atividade" tem alvo de toque de 44 px');

  // ============================================================ 19. Boas-vindas e aba do logo
  titulo('Boas-vindas (dados.boasVindas) e aba do logo presa ao topo');
  const capaCal = semScript(fs.readFileSync(path.join(SAIDA, '00_calendario.html'), 'utf8'));
  ok(DADOS.boasVindas && /Estudo Dirigido/.test(DADOS.boasVindas.titulo) && !/uniateneu/i.test(JSON.stringify(DADOS.boasVindas)), 'exemplo: boas-vindas de Estudo Dirigido, sem nome de instituição real');
  ok(capaCal.indexOf(DADOS.boasVindas.titulo) > 0 && capaCal.indexOf(DADOS.boasVindas.texto) > capaCal.indexOf(DADOS.boasVindas.titulo) && capaCal.indexOf(DADOS.boasVindas.texto) < capaCal.indexOf('data-psi-av-vista'), 'calendário: título e texto das boas-vindas na capa, antes das duas vistas');
  ok(['avaliacao_np1.html', 'avaliacao_np2.html', 'avaliacao_final.html'].every(a => !fs.readFileSync(path.join(SAIDA, a), 'utf8').includes(DADOS.boasVindas.titulo)), 'boas-vindas só no banner principal');
  const bvX = variante(d => { d.boasVindas = { titulo: '<b>Oi</b>', texto: 'Texto **forte**' }; });
  const hBvX = semScript(fs.readFileSync(path.join(bvX.dir, '00_calendario.html'), 'utf8'));
  ok(bvX.status === 0 && /&lt;b&gt;Oi&lt;\/b&gt;/.test(hBvX) && /<strong[^>]*>forte<\/strong>/.test(hBvX), 'boas-vindas: texto escapado, com **destaque**');
  [['não é objeto', 'olá'], ['sem texto', { titulo: 'Oi' }], ['título vazio', { titulo: '  ', texto: 'x' }]].forEach(([rot, v]) => {
    const r = variante(d => { d.boasVindas = v; });
    ok(r.status !== 0 && /boasVindas/.test(r.saida), 'boas-vindas inválida (' + rot + ') interrompe a geração');
  });
  const semBv = variante(d => { delete d.boasVindas; });
  ok(semBv.status === 0 && /sem "boasVindas"/.test(semBv.saida) && />Calendário Avaliativo<\/h2>/.test(fs.readFileSync(path.join(semBv.dir, '00_calendario.html'), 'utf8')), 'sem boasVindas: aviso no gerador e "Calendário Avaliativo" como título da capa');
  ['00_calendario.html', 'avaliacao_np1.html', 'avaliacao_np2.html', 'avaliacao_final.html'].forEach(a => {
    const h = semScript(fs.readFileSync(path.join(comImg.dir, a), 'utf8'));
    ok(/<div data-psi-av-logo style="[^"]*border-top:2px solid #07382a;/.test(h) && /border:2px solid #ffcf1f;border-top:0;border-radius:0 0 14px 14px/.test(h) && !/data-psi-av-logo style="[^"]*margin/.test(h) && /border-radius:0 0 14px 14px/.test(h) && /<div data-psi-av-aba [^>]*><div /.test(h), a + ': logo em aba que nasce da borda superior, sem vão');
    ok(![...h.matchAll(/<(span|div|p)\b[^>]*><\/\1>/g)].length, a + ': nenhum elemento vazio (o editor do Moodle os remove)');
  });
  ok(/\[data-psi-av-aba\]\{animation:psi-av-desce/.test(css) && /prefers-reduced-motion:reduce\)\{\[data-psi-av-anim\],\[data-psi-av-aba\]/.test(css), 'a aba desce uma vez e respeita prefers-reduced-motion');

  // ============================================================ Aviso de média
  titulo('NP1 · aviso de média em destaque');
  const posAv = ['data-psi-av-card=', 'data-psi-av-bloco="grupos"', 'data-psi-av-bloco="media"', 'data-psi-av-bloco="aviso-media"'].map(x => hNp1.indexOf(x));
  ok(posAv[0] > 0 && posAv[0] < posAv[1] && posAv[1] < posAv[2] && posAv[2] < posAv[3] && /role="note"/.test(hNp1), 'explicação da nota vem depois do cálculo da média');
  ok(/<strong>7,0 ou mais:<\/strong> Aprovado/.test(hNp1) && /<strong>4,0 a 6,9:<\/strong> Avaliação Final/.test(hNp1) && (hNp1.match(/Atenção:/g) || []).length === 1, 'duas faixas e o texto "Atenção" uma única vez');
  ok(/border:2px solid #07382a;"><div[^>]*>Avaliação NP1/.test(hNp1) && !/border-top:4px/.test(hNp1), 'grupo da página marcado, sem a barra superior');
  const avRuim = variante(d => { d.conteudo.NP1.avisoMedia = { faixas: [{ faixa: 'x' }] }; });
  ok(avRuim.status !== 0 && /avisoMedia\.texto/.test(avRuim.saida) && /faixas\[0\]\.resultado/.test(avRuim.saida), 'avisoMedia incompleto interrompe a geração');
  const avMin = variante(d => { d.conteudo.NP1.avisoMedia = { texto: '<b>só texto</b>' }; });
  const hMin = lerFrag(avMin.dir, 'avaliacao_np1.html');
  ok(avMin.status === 0 && /&lt;b&gt;só texto/.test(hMin) && !/média mínima<\/div>/.test(hMin) && !/<ul style="list-style:none;display:flex/.test(hMin), 'só o texto é obrigatório, e continua escapado');

  // ============================================================ 18. Subtítulo por estado
  titulo('Subtítulo · subtituloVisivelEm');
  const hNp2s = semScript(fs.readFileSync(path.join(comImg.dir, 'avaliacao_np2.html'), 'utf8'));
  ok(/<p data-psi-av-visivel="aguardando disponivel" style="margin:0;color:rgba\(255,255,255,\.92\)[^>]*>Leia atentamente/.test(hNp2s), 'NP2: o subtítulo só aparece em aguardando e disponível (some no encerrado)');
  const hNp1s = semScript(fs.readFileSync(path.join(comImg.dir, 'avaliacao_np1.html'), 'utf8'));
  ok(!/<p data-psi-av-visivel="[^"]*" style="margin:0;color:rgba\(255,255,255,\.92\)/.test(hNp1s), 'NP1: sem subtituloVisivelEm, o subtítulo continua em todos os estados');

  console.log(`\n${total - falhas}/${total} verificações ok${falhas ? ` · ${falhas} FALHA(S)` : ''}`);
  process.exit(falhas ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
