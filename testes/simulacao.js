// moodle-tiles-liberacao-exata · Copyright (c) 2026 Guilherme Martins. Todos os direitos reservados.
// Uso, cópia e modificação dependem de autorização por escrito (ver LICENSE).
//
// Simulação visual do calendário avaliativo: uma página por instante crítico (prazos e folgas),
// com a marcação do Tiles como o SERVIDOR a entregaria a um aluno naquele instante (restrições do
// plugin "Data relativa" calculadas pelo motor) e o runtime real dos fragmentos gerados.
//   node testes/simulacao.js   ->  exemplo-avaliativo/simulacao/index.html + cenario_NN.html
// Abrir com file:// (a data simulada vale só em file:/localhost). Dados fictícios.
'use strict';
const fs = require('fs');
const path = require('path');
const motor = require('../banners/src/psi-calendario-motor.js');

const RAIZ = path.join(__dirname, '..');
const SAIDA = path.join(RAIZ, 'exemplo-avaliativo', 'saida');
const DEST = path.join(RAIZ, 'exemplo-avaliativo', 'simulacao');
const DADOS = JSON.parse(fs.readFileSync(path.join(RAIZ, 'banners', 'dados.avaliativo.exemplo.json'), 'utf8'));
const cfg = motor.normalizar(DADOS).cfg, TZ = cfg.timezone;
const BASE = { inicio: motor.lerIso(DADOS.oferta.inicioReferencia, TZ), termino: motor.lerIso(DADOS.oferta.terminoReferencia, TZ) };
const js = motor.calcular(cfg, BASE);
const epoca = ms => Math.floor(ms / 1000);
const frag = f => fs.readFileSync(path.join(SAIDA, f), 'utf8').replace(/^<!--.*-->\r?\n/, '');

// [instante, rótulo, a Final é entregue pelo Moodle ao aluno (elegível)?]
const CENARIOS = [
  ['2027-01-03T23:59:59', '03/01 23h59min59s · 1 s antes de iniciar', true],
  ['2027-01-04T00:00:00', '04/01 00h00 · NP1 abre', true],
  ['2027-02-03T23:59:59', '03/02 23h59min59s · 1 s antes da NP2', true],
  ['2027-02-04T00:00:00', '04/02 00h00 · NP2 abre junto da NP1', true],
  ['2027-03-31T23:59:59', '31/03 23h59min59s · último segundo do período regular', true],
  ['2027-04-01T00:00:00', '01/04 00h00 · regular encerrado, Final para elegível', true],
  ['2027-04-01T00:00:00', '01/04 00h00 · regular encerrado, aluno não elegível', false],
  ['2027-04-02T00:00:00', '02/04 00h00 · plugin também bloqueia NP1 e NP2', true],
  ['2027-04-04T00:00:00', '04/04 00h00 · Final encerrada (prazo fictício)', true],
];
const NOMES = { NP1: 'Avaliação NP1', NP2: 'Avaliação NP2', FINAL: 'Avaliação Final' };
const SEC = { NP1: 3, NP2: 4, FINAL: 5 };

// O que o plugin Data relativa mostra ao aluno naquele instante (servidor): nada se aberto;
// "De <abertura>" antes da janela nativa; "Até <fim>" depois dela.
function restricao(k, agora, elegivel) {
  const j = js[k];
  if (j.final && !elegivel) return 'Sua nota no item Média regular (item fictício)';
  if (j.nativoInicio != null && agora < j.nativoInicio) return 'De ' + motor.formatarMoodle(j.nativoInicio, TZ);
  if (j.nativoFim != null && agora >= j.nativoFim) return 'Até ' + motor.formatarMoodle(j.nativoFim, TZ);
  return null;
}
const tile = (n, t, r) => `<li class="tile ${r ? 'tile-restricted' : 'tile-clickable'}" id="tile-${n}" data-section="${n}">
 <a class="tile-link" ${r ? '' : `href="#section-${n}"`} data-section="${n}">
  <div class="tile-content"><div class="tiletopright pull-right">${r ? '<i class="icon fa fa-lock fa-fw" title="Restrito">🔒</i>' : ''}</div>
   <div class="tile-text"><span class="tile-textinner"><h3>${t}</h3></span>
   ${r ? `<div class="availabilityinfo isrestricted isfullinfo"><span class="badge badge-info" data-html="true" data-toggle="tooltip" title="&lt;div class=&quot;availabilityinfo isrestricted&quot;&gt;&lt;span class=&quot;badge badge-info&quot;&gt;Restrito&lt;/span&gt; Disponível se: ${r}&lt;/div&gt;">Restrito</span></div>` : ''}
   </div></div></a></li>`;
const ativ = (id, tipo, nome) => `<li class="activity ${tipo} modtype_${tipo}" id="module-${id}"><div class="activityinstance"><a class="aalink" href="#mod-${id}"><span class="instancename">${nome} <span class="accesshide">${tipo}</span></span></a></div></li>`;

function secaoAberta(k, agora, elegivel) {
  const r = restricao(k, agora, elegivel), n = SEC[k];
  const conteudo = r
    ? `<div class="section_availability"><div class="availabilityinfo isrestricted"><span class="badge badge-info">Restrito</span> Disponível se: ${r}</div></div>`
    : `<ul class="section">${ativ(n * 10 + 1, 'quiz', `Questionário ${k}`)}${ativ(n * 10 + 2, 'assign', `Tarefa ${k}`)}${ativ(n * 10 + 3, 'forum', 'Fórum de dúvidas')}</ul>`;
  return `<li class="section main" id="section-${n}" data-section="${n}"><div class="content"><h3 class="sectionname">${NOMES[k]}</h3><div class="summary">${frag(`avaliacao_${k.toLowerCase()}.html`)}</div>${conteudo}</div></li>`;
}

const ESTILO = `body{margin:0;background:#EEF2F6;color:#1E242B;font:14px/1.45 'Segoe UI',Arial,sans-serif}
.topo{background:#1E242B;color:#fff;padding:10px 16px;font-size:13px}.topo b{color:#9FD8F5}
main{max-width:1050px;margin:0 auto;padding:12px 16px 40px}h2{font-size:15px;margin:18px 0 6px;color:#4A5563;text-transform:uppercase;letter-spacing:.06em}
.tiles{display:flex;flex-wrap:wrap;gap:12px;list-style:none;margin:0;padding:0}
.tile{position:relative;width:235px;min-height:110px;border-radius:6px;background:#1672CE;color:#fff;overflow:hidden}
.tile a{color:inherit;text-decoration:none;display:block;padding:12px;min-height:86px}.tile h3{font-size:16px;margin:0 0 8px;font-weight:600}
.tile-restricted{background:#7B8794}.tile-restricted a{cursor:not-allowed}.tiletopright{float:right}
.badge{display:inline-block;padding:2px 7px;border-radius:4px;font-size:11px;font-weight:700;white-space:nowrap}.badge-info{background:#9FD8F5;color:#1E242B}
.availabilityinfo{margin-top:6px;font-size:12px}ul.section{list-style:none;margin:10px 0 0;padding:0}ul.section li{padding:8px 10px;margin:4px 0;background:#fff;border:1px solid #DDE4EB;border-radius:6px}
li.section{list-style:none}.sectionname{display:none}.content>.sectionname{display:block}
.hdrsec{background:#fff;border:1px solid #DDE4EB;border-radius:8px;padding:10px 14px;margin-top:10px}
pre{background:#fff;border:1px solid #DDE4EB;border-radius:6px;padding:8px;font-size:12px;white-space:pre-wrap}`;

function pagina(iso, rotulo, elegivel) {
  const agora = motor.lerIso(iso, TZ);
  const tiles = ['NP1', 'NP2', 'FINAL'].map(k => tile(SEC[k], NOMES[k], restricao(k, agora, elegivel))).join('')
    + tile(8, 'Avaliação NP2 (Online) · 2ª Chamada', null).replace('tile-clickable', 'tile-clickable psi-fora') + tile(9, 'Pesquisa de Satisfação', null);
  const est = k => motor.estado(js[k], agora, elegivel ? 'elegivel' : 'nao_elegivel');
  const real = ['NP1', 'NP2', 'FINAL'].map(k => `${k}: ${est(k).real} / ${est(k).visual}`).join(' · ');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${rotulo}</title><style>${ESTILO}</style></head>
<body class="format-tiles course-101"><script>window.M={cfg:{wwwroot:'',sesskey:'S',userId:7,courseId:101}};
window.fetch=function(u){var r=/service\.php/.test(u)?{json:function(){return Promise.resolve([{error:false,data:{courses:[{id:101,startdate:${epoca(BASE.inicio)},enddate:${epoca(BASE.termino)}}]}}]);}}:{text:function(){return Promise.resolve('');}};return Promise.resolve(r);};</script>
<div class="topo"><b>Simulação</b> · ${rotulo} · curso de 04/01/2027 a 01/04/2027 00:00 · <span id="esperado">esperado (motor): ${real}</span></div>
<main>
<div class="hdrsec">${frag('00_calendario.html')}</div>
<h2>Página inicial · tiles como o servidor os entrega</h2>
<ul class="tiles">${tiles}</ul>
<h2>Seção NP2 aberta (Questionário e Tarefa)</h2><ul style="list-style:none;padding:0;margin:0">${secaoAberta('NP2', agora, elegivel)}</ul>
<h2>Seção Final aberta</h2><ul style="list-style:none;padding:0;margin:0">${secaoAberta('FINAL', agora, elegivel)}</ul>
</main></body></html>
`;
}

fs.mkdirSync(DEST, { recursive: true });
const links = CENARIOS.map(([iso, rot, elegivel], i) => {
  const nome = `cenario_${String(i + 1).padStart(2, '0')}.html`;
  fs.writeFileSync(path.join(DEST, nome), pagina(iso, rot, elegivel), 'utf8');
  const agora = motor.lerIso(iso, TZ), e = ['NP1', 'NP2', 'FINAL'].map(k => motor.estado(js[k], agora, elegivel ? 'elegivel' : 'nao_elegivel'));
  return `<tr><td><a href="${nome}?psiDebug=1&psiAgora=${iso}">${rot}</a></td>${e.map(x => `<td>${x.real}<br><small>${x.visual}</small></td>`).join('')}</tr>`;
}).join('\n');
fs.writeFileSync(path.join(DEST, 'index.html'), `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Simulação · calendário avaliativo</title><style>${ESTILO} table{border-collapse:collapse;background:#fff}td,th{border:1px solid #DDE4EB;padding:6px 10px;text-align:left}</style></head><body><main><h1>Simulação · calendário avaliativo</h1><p>Cada link abre a sala naquele instante (válido só em file:/localhost). Estado esperado pelo motor: real / visual.</p><table><tr><th>Cenário</th><th>NP1</th><th>NP2</th><th>FINAL</th></tr>${links}</table></main></body></html>`, 'utf8');
console.log(`${CENARIOS.length} cenários em ${path.relative(RAIZ, DEST)}/`);
