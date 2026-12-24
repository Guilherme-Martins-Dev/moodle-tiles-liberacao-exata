// Blocos de conteúdo da sala (banners/gerar-blocos.js), gerados numa pasta temporária.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const { JSDOM } = require('jsdom');

const GERADOR = path.join(__dirname, '..', 'banners', 'gerar-blocos.js');
let falhas = 0, total = 0;
const ok = (c, m) => { total++; if (!c) falhas++; console.log((c ? '  ok   ' : '  FALHA ') + m); };

function gerar(config) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'psi-bl-'));
  if (config) {
    fs.mkdirSync(path.join(dir, 'originais'));
    fs.writeFileSync(path.join(dir, 'originais', 'videoaulas.html'), '<script>\n' + config + '\nvar titulo;\n</script>');
  }
  const r = spawnSync(process.execPath, [GERADOR, '--saida=' + dir], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  return n => fs.readFileSync(path.join(dir, n + '.html'), 'utf8');
}

console.log('\nBlocos da sala');
const ler = gerar("var aulas = []\n.concat(criarAulasLocal('Unidade I', ['abc', '']))\n.concat(criarAulasLocal('Unidade II', ['']))\n.concat(criarAulasLocal('Unidade III', []));");
const nomes = ['material_de_estudo', 'questionario_unidades_1_e_2', 'questionario_unidades_3_e_4', 'videoaulas', 'pesquisa_de_satisfacao'];
ok(nomes.every(n => /max-width:1080px/.test(ler(n)) && /role="heading" aria-level="3"/.test(ler(n)) && /data:image\/[a-z+]+;base64,/.test(ler(n)) && !/<h[1-6]|<svg|gradient/.test(ler(n))), 'cinco blocos com a mesma largura, imagem embutida e sem h*, svg ou gradiente');

const dom = new JSDOM(ler('videoaulas'), { runScripts: 'dangerously' });
const d = dom.window.document;
const q = s => d.querySelector(s), qa = s => [...d.querySelectorAll(s)];
const titulo = () => q('iframe').getAttribute('title');
const semVideo = () => q('[data-vd="sem-video"]').style.display !== 'none';
const visiveis = () => qa('[data-vd-aula]').filter(b => b.style.display !== 'none').length;
ok(q('[data-videoaulas-iniciado="sim"]') && qa('[data-vd-aula]').length === 3 && visiveis() === 2, 'aulas pré-renderizadas e script iniciado');
ok(!semVideo() && /embed\/abc\?/.test(q('iframe').getAttribute('src')), 'ID configurado é preservado e carregado');
const botoes = qa('[data-vd-aula]');
botoes[1].click();
ok(semVideo() && q('iframe').getAttribute('src') === 'about:blank' && botoes[1].getAttribute('aria-pressed') === 'true' && botoes[0].getAttribute('aria-pressed') === 'false', 'aula sem ID mostra o aviso e marca a seleção');
const f2 = q('[data-vd-filtro="Unidade II"]');
f2.focus(); f2.click();
ok(visiveis() === 1 && titulo() === 'AULA 01 - Unidade II' && d.activeElement === f2 && f2.getAttribute('aria-pressed') === 'true' && qa('[data-vd-aula]')[0] === botoes[0], 'filtro esconde as demais, mantém o foco e não recria botões');
ok(q('[data-vd="area-aulas"]').style.display === 'none' && !/Todas|Lista de aulas/.test(ler('videoaulas')), 'unidade com uma aula esconde a lista; sem rótulos repetidos');
ok(!/https?:\/\/|www\./.test(ler('videoaulas').match(/<script[\s\S]*<\/script>/)[0]), 'script sem endereço por extenso (o Moodle o transformaria em link)');
ok(!/innerHTML|resize/.test(ler('videoaulas')), 'sem recriação de HTML, responsividade em JavaScript');

const bt = q('[data-vd="btn-tema"]'), palco = q('[data-vd="palco"]');
const antes = palco.style.background;
bt.click();
ok(bt.style.display === 'inline-block' && palco.style.background !== antes && /Modo (Claro|Escuro)/.test(bt.textContent), 'botão alterna modo claro e escuro');

const semOriginal = gerar();
ok((semOriginal('videoaulas').match(/data-vd-aula="/g) || []).length === 4 && /src="about:blank"/.test(semOriginal('videoaulas')), 'sem o original: quatro aulas sem vídeo, estado inicial é o aviso');

console.log(`\n${total - falhas}/${total} verificações ok${falhas ? ` · ${falhas} FALHA(S)` : ''}`);
process.exit(falhas ? 1 : 0);
