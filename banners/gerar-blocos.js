// Blocos de conteúdo da sala (materiais, questionários, videoaulas e pesquisa), na identidade dos banners.
// Uso: node banners/gerar-blocos.js [--saida=pasta] [--originais=pasta]
// Padrão: saída em banners/saida/padrao/ e originais em <saida>/originais/ (de onde vem a configuração das aulas).
'use strict';
const fs = require('fs'), path = require('path');
const arg = (n, d) => { const a = process.argv.find(x => x.startsWith('--' + n + '=')); return a ? path.resolve(a.slice(n.length + 3)) : d; };
const SAIDA = arg('saida', path.join(__dirname, 'saida', 'padrao'));
const ORIGINAIS = arg('originais', path.join(SAIDA, 'originais'));

const MATA = '#07382a', FOLHA = '#dbe7e1', TINTA = '#12261f', SUAVE = '#47594f', LINHA = '#d3e0da', CONTORNO = '#6f877b';
const NOITE = '#04241b', SOL = '#ffcf1f';
const SANS = "system-ui,-apple-system,'Segoe UI',Arial,sans-serif";
const TITULO = "Cambria,Georgia,'Noto Serif',serif";
const LADO = 'clamp(14px,4vw,32px)';
// Ícones em PNG 96x96 (o editor do Moodle pode remover SVG).
const ICONES = {
  material: 'data:image/png;base64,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',
  questionario: 'data:image/png;base64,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',
  videoaulas: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAFeElEQVR4nOydXWgcVRTH/3eym02NaaBU16aJLza1XT+gYGwKRkGrb348VNCqIBURxYpYwU+0jX3yowhK96FUC0ItKGKpPkiLohUSU7Gg7QYTn3SNjRF1Tctm8zHXe2dmw26a/d69Z3b3/GDJ7MwOzJ7/3HPPOXcnJ4AyabsxMmBb8hYhxA2QWK92dalXh3pZaGxs9ZpWrwkIjEkpv7ds8fXMSOwkykCU8uHQlsg6SPEoILert91gMokrcx6GkAdSQ7Ffij2pKAHaN18bnhf2q2rzcTDFEA1Ia8+F785MFvpgQQHatmx8RErxltrsBFMKCSHkrpmh0YP5PpRXgFB/ZD/4rq+UaGo49kSugzkFUP7+UzW53g2mcgSOqnnhnuUPLQMbvwbkEKFl6Q7P7TwIptpsCHRfFl6IT32euTNLAD3hKqleA1Mr+oI9q+Pz8b9Op3csuiAv1PwZHO3UmoQKUa9Oh6iLWasX57Pxa0+nZ2sHZwS4GS7GwZhDoFdnzO4IcMoLjFE8m3suyKntMEZxbS50VVNa+AaMcYSNmy1dUgZDgra95dTzGRK07QPeYgpDgbJ9AO5KFkNDlxagAwwVHVqARl/D9TMWG58YFoAYFoAYFoAYFoAYFoAYFoAYFoAYFoAYFoAYFoCYAAzTs0pi1x1zuKbLhp84O2HhzS+CiP9T0i/2K8a4ALvvnMUD/fPwGwO9C1gRlHjsgxBMYlyAiM/u/Eyu6zZ/bcYFkBnb51MCp3+lnYY2XWnj0pAEFcYFyPSwY5MCt+9rAyVDLySVCHQCcBREDAtADAtADOkkXAo6f3h665wzYb59IojRP6pz79B5fxfSSbgUMvMH/Xf/V0EMHgs6kRTF9VSLunFBmflDQF31U7fN4cyeJO7r819SVwrGBSh3yC933hWdEod2pHDimRlsXFNeEkXtgowLUO6Qz3feTaqMcOrlJF7fNltyUtV0LqgaI2B80sK7Xwazjqfd0tnBJLZvLt4tNd0IqAbTKeDZj1qxaXAFvh3PftI2vFLivYddt7Sqndq8hanrPECHoltVKWPHoRAm/8t2JtotHVRC+J2GSMRsdaNP/HuxN//7PLWHL4zxPKCa6Mjnnftnnbt9Kdo17T7WCr9TlwKsVAXUN+6dxc5b5y46pl3Rcx+34sip+vhqdZMJZ5637nJbGT877p9Xb8vJjqmdVN3UgvKdp93Nzg9by6oPcS2ogvPOJQSe/0S5m5HyvwaPgCI5tyTM1BXRvZ9VXoxruhFQLi+pO/36tTP4Qa0hv3K0tWrlaGrqxgXFlMGvevESVBsuRzc5LAAxLAAxpFHQ+rDEcVW1pKQ3TBsHkU7CevFkYJk6TjNh3AXpXyH7lZ/i5q/N+AgYVBXK5CywYY2/Fkt+VMbfdzwI04hQf8T/y0YNDEdBxLAAxLAAxLAAxLAAxLAAxLAAxLAAxLAAxLAAxLAAxGgB/PvoeuNjawGmwVAxrQWYAEOFWh0RGANDg7K9pfvhgiHB6UWsmxGDIUHb3m1j1R/5Ddyg2TTx1HCsx8sDxGEwhnFt7gog5AEwZvFs7gjg9UCPgjFFNN13frEUoXugqz8JMLUm4dnaYfEp57nf/7wQ7Fk9pcbGXWBqhhDyyeRw7GT6fdZj5rrPrW46rDb7wNSCaGp4dG/mDm5pboocLc1zPiDCIlSRHMbXtOQ6ZyE+dYTdUVVQbif2UK6DLfnO1A3odQ90JaFu+En7Dz7rj4SecJf6/KXkFUCjJ+a2teH3bSHbwaOhWKIq1NyWGe3koqSHBN3W57oTtNOMmGtH2cSd8oLKcNNJVjGU/ZSmbgSt++E67XDdjqy6KajuS9no68x6CVevIk7oer5TUlZVzZmRwnf7cvwPAAD//wJDONQAAAAGSURBVAMAlCSojtfaa2cAAAAASUVORK5CYII=',
  pesquisa: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAFRElEQVR4nOydW2gcZRTH/99ks7sSQ1Aq0Zgooql11QfR1kSplwd984I3xFZBREu1BbFPPnnro630JYtUESrE0idFfZDig+YhaRQLVrfaioW4DW1TlCUpySab+fzO7CRMkp3sJTNzppvzg2F3Z3bZ5fxnzm2+5CTQIOktma22pR9USt0DjY1mV5fZ2s1mobmxzTZptnEonNJa/2zZ6oeZ0dwQGkDV8+ZUf+YWaPUqoF8wL7sheMkbcw5C6YPF4dxftX6oJgHa7r2js6Tsd8zTnRBqIZvQ1nuXjv12vtobqwqQ7r/tFa3VPvO0A0I9FJTSe2aGT3662ptWFSDVlxmAnPVrJVscyb3ud9BXAOPvvzTB9QkIa0fhKxMXnqx8qAJi/BDwEaFl+Q7X7WyHEDSbEt3XdM7nJ7717lwiAAVcI9UHEMJic2vPhnwpf/H4wo5FF+Smmn9Csp2wKZgU9daFFHWxanXzfDF++HS4tnZwroByhYvTEKJDoZcq5vIV4LQXhEhxbe66IKe3I0RK2eaKuprawo8QIkfZeMCiljIEFsj2ltPPF1gg2yfcmykCB8b2CZTvZAk8dJEA7RC4aCcBmv0ebpyxxPjMiADMiADMiADMiADMiADMiADMiADMiADMJMBEz9Uaex6dw+1dNjj5fdzCh9+1Iv9fXeuUA4NNgHcfm8W2vhK42do7jytaNXZ8ngIHbAJkmM98L3d28/0WNgG05/lUUeH4WLTh6K4bbFyZ0uCGTQCvxz11XuGR/WlEyfDb00YEfgEkC2JGBGBGBGAmFkG4EkHVCX55Pr/3LxOLIFyJoOoEvzyfp+xaCZsA1YjLGRo2sXVB73+dxPQssOm6tUnxa97C/qOtqPf7oyK2LmjsX4XdX4TXHoiLC5IsiBkRgBkRgJmmqQPq7etLEK5yvN46oN6+vtQBVZA6IGSCrgP88v1Gvz8qpA5gRrIgZkQAZkQAZmIRhDd2aux7bhYfHfXP47fcZGPnQ3PoviqY8NnbGY8wHIsgTKsT3nh4znmslMe/fH8JB54vIhnbpLlx2FzQibMrv7rS+pyBbUVkt4dr/BN5Pk/Mdk7t/SaJqRmFl+4rVVyfc22HxpEdM47r8TIxqfDHueAMRuuRDnxfe/0QNGwCUJ7/1pEk+m+eX7E+h4xOxicRvIyesfDUQBoXp+KSxa8ddq/qNbHW/v7+k6EE3jycQik+KxoDIVZh7e4bbbMVV+x/7VAKh4abMAIjBgKs5kzOFZTjcn4Za95yJVYuyMuxvy08nW0uf1+JWF4BzervK8F+bZ++sPQnUCG2a3B9GJ9gvwJ2DybRltROAH724zR+OrO+2lMq1ZdZLzefYol0Q5kRAZgRAZgRAZgRAZgRAZgRAZgRAZgRAZghAdZJ1yWW2CTAJAQuJkmAcQhcjFs0khUCD8b2Fs3DhcCCM4uYhhFDYIFsXx5j1Zf5BzKgOWryxZFcj1sHqEEIEVO2eVkApQ9CiBbX5o4A7gz0LISoyC7MnV9sRdAMdPNQgBA2BdfWDovjbOfOXrjU2rNhwlwbj0MIDaX0rumR3NDC6yXzhGnOLQ0dNk83QwiDbHHk5F7vDhlpHhU+I819F16KCAHiY3yixe8z8/mJw+KOAsG4ndyLfgdbVvskDaCnGehGQhr4Ge2/tr38KVDAXe7zl7OqAAQF5vT1nZ/ZSrdBroZayZpU8xlvtuNHXYvvy6PPaRK0M4xYekdLyTvtBVPhLhRZtdDwXz/QIGiah+uMwy1PZKWhoDSXstnvM9MtXLqLOE79fKelbLqaM6PVz/ZK/A8AAP//FNAELwAAAAZJREFUAwDZObXjZjWqXQAAAABJRU5ErkJggg==',
};
const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Moldura e cabeçalho comuns. role="heading" em vez de <h3>: o tema do Moodle desenha uma barra nos h3.
const bloco = (icone, titulo, orientacao, corpo, atributos, acao) =>
  '<div lang="pt-BR" class="nolink"' + (atributos || '') + ' style="box-sizing:border-box;width:100%;max-width:1080px;margin:0 auto 12px;border:2px solid ' + MATA + ';border-radius:14px;overflow:hidden;background:#ffffff;font-family:' + SANS + ';color:' + TINTA + ';text-align:left;line-height:1.45;">\n'
  + '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:14px;box-sizing:border-box;padding:18px ' + LADO + ';background:' + MATA + ';border-bottom:4px solid ' + SOL + ';">\n'
  + '<img src="' + ICONES[icone] + '" alt="" width="48" height="48" style="flex:0 0 48px;width:48px;height:48px;display:block;box-sizing:border-box;border:2px solid ' + SOL + ';border-radius:12px;">\n'
  + '<div style="flex:1 1 ' + (acao ? '150px' : '0') + ';min-width:0;">\n'
  + '<div role="heading" aria-level="3" style="margin:0;font-family:' + TITULO + ';font-size:clamp(20px,4vw,26px);font-weight:700;line-height:1.25;color:#ffffff;overflow-wrap:break-word;">' + esc(titulo) + '</div>\n'
  + (orientacao ? '<p style="margin:2px 0 0;font-size:15px;line-height:1.45;color:#dbe7e1;">' + esc(orientacao) + '</p>\n' : '')
  + '</div>\n' + (acao || '') + '</div>\n' + (corpo || '') + '</div>';

// ---------- Videoaulas ----------
const CONFIG_PADRAO = `var aulas = []
      .concat(criarAulasLocal('Unidade I', ['']))
      .concat(criarAulasLocal('Unidade II', ['']))
      .concat(criarAulasLocal('Unidade III', ['']))
      .concat(criarAulasLocal('Unidade IV', ['']));
`;

// Trecho de configuração do original (comentário e IDs), copiado como está.
function configuracao() {
  const arq = path.join(ORIGINAIS, 'videoaulas.html');
  if (!fs.existsSync(arq)) { console.warn('AVISO sem ' + arq + ': lista de aulas padrão, sem vídeos'); return CONFIG_PADRAO; }
  const t = fs.readFileSync(arq, 'utf8').replace(/\r\n/g, '\n');
  const a = t.indexOf('var aulas'), z = t.indexOf('var titulo', a);
  if (a < 0 || z < 0) throw new Error('configuração das aulas não encontrada em ' + arq);
  const c = t.lastIndexOf('/*', a);
  return t.slice(c >= 0 && t.slice(c, a).includes('CONFIGURAÇÃO') ? c : a, z).trim() + '\n';
}

function lerAulas(config) {
  const aulas = [];
  const re = /criarAulasLocal\(\s*(['"])(.+?)\1\s*,\s*\[([\s\S]*?)\]/g;
  let m;
  while ((m = re.exec(config))) {
    const lista = m[3].replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').match(/(['"])[^'"]*\1/g) || [];
    lista.forEach((v, i) => aulas.push({ title: 'AULA ' + String(i + 1).padStart(2, '0') + ' - ' + m[2], videoId: v.slice(1, -1), tag: m[2] }));
  }
  return aulas;
}

const url = id => 'https://www.youtube-nocookie.com/embed/' + id + '?rel=0';
const filtro = (tag, on) => '<button type="button" data-vd-filtro="' + esc(tag) + '" aria-pressed="' + on + '" style="box-sizing:border-box;min-height:44px;min-width:44px;padding:8px 16px;border:2px solid ' + (on ? SOL : CONTORNO) + ';border-radius:999px;background:' + (on ? SOL : '#ffffff') + ';color:' + TINTA + ';font:700 14px/1.25 system-ui,Arial,sans-serif;cursor:pointer;">' + esc(tag) + '</button>';
// Dentro da unidade escolhida basta o número: "Aula 02".
const numero = titulo => titulo.split(' - ')[0].replace('AULA', 'Aula');
const botaoAula = (a, i, on) => '<button type="button" data-vd-aula="' + i + '" aria-pressed="' + on + '" style="display:block;box-sizing:border-box;width:100%;min-height:48px;text-align:center;padding:12px 14px;border:2px solid ' + (on ? MATA : LINHA) + ';border-radius:12px;background:' + (on ? '#fff3c4' : '#ffffff') + ';box-shadow:' + (on ? 'inset 0 -5px 0 ' + SOL : 'none') + ';color:' + TINTA + ';font:700 14px/1.35 system-ui,Arial,sans-serif;cursor:pointer;">' + esc(numero(a.title)) + '</button>';

// Roda no Moodle: só alterna estados dos elementos já gerados (recriar botões perde o foco do teclado).
const script = config => `<script type="text/javascript">// <![CDATA[
(function () {
    var widget = document.currentScript;
    if (!widget) {
      var todos = document.getElementsByTagName('script');
      widget = todos[todos.length - 1];
    }
    while (widget && widget.nodeType === 1 && widget.getAttribute('data-videoaulas-widget') !== 'uniateneu-v2') {
      widget = widget.parentElement;
    }
    if (!widget || widget.getAttribute('data-videoaulas-iniciado') === 'sim') return;
    widget.setAttribute('data-videoaulas-iniciado', 'sim');

    function criarAulasLocal(materia, videos) {
      return videos.map(function (videoId, i) {
        return { title: 'AULA ' + String(i + 1).padStart(2, '0') + ' - ' + materia, videoId: videoId, tag: materia };
      });
    }

    ${config.trim()}

    function buscar(nome) { return widget.querySelector('[data-vd="' + nome + '"]'); }
    function todosDe(sel) { return Array.prototype.slice.call(widget.querySelectorAll(sel)); }

    var area = buscar('area-aulas'), semVideo = buscar('sem-video'), wrap = buscar('frame-wrap');
    var frame = buscar('video-frame'), lista = buscar('lista-aulas');
    var palco = buscar('palco'), areaFiltros = buscar('area-filtros'), btnTema = buscar('btn-tema');
    var filtros = todosDe('[data-vd-filtro]'), botoes = todosDe('[data-vd-aula]');
    if (!palco || !areaFiltros || !btnTema || !area || !semVideo || !wrap || !frame || !lista || !filtros.length || !botoes.length) return;

    // Aulas ou unidades acrescentadas na configuração depois de gerado o bloco ganham botão aqui.
    aulas.forEach(function (aula, i) {
      if (!botoes[i]) {
        botoes[i] = lista.appendChild(botoes[0].cloneNode(true));
        botoes[i].setAttribute('data-vd-aula', i);
      }
      botoes[i].textContent = aula.title.split(' - ')[0].replace('AULA', 'Aula');
      if (!filtros.some(function (f) { return f.getAttribute('data-vd-filtro') === aula.tag; })) {
        var novo = filtros[0].parentNode.appendChild(filtros[0].cloneNode(true));
        novo.setAttribute('data-vd-filtro', aula.tag);
        novo.textContent = aula.tag;
        filtros.push(novo);
      }
    });

    var unidade = aulas[0] && aulas[0].tag, atual = 0;

    // Escuro das 18h às 5h, como no bloco original; o botão troca a qualquer momento.
    var hora = new Date().getHours(), escuro = hora >= 18 || hora < 5;

    function visivel(i) { return !!aulas[i] && aulas[i].tag === unidade; }

    function atualizar() {
      var fundo = escuro ? '${MATA}' : '#ffffff', letra = escuro ? '#ffffff' : '${TINTA}';
      widget.style.background = palco.style.background = area.style.background = escuro ? '${NOITE}' : '#ffffff';
      areaFiltros.style.background = escuro ? '#0c3b2d' : '${FOLHA}';
      semVideo.style.background = escuro ? '${MATA}' : '#eef4f1';
      semVideo.style.color = letra;
      btnTema.style.display = 'inline-block';
      btnTema.textContent = escuro ? '\\u2600\\uFE0F Modo Claro' : '\\uD83C\\uDF19 Modo Escuro';
      filtros.forEach(function (b) {
        var on = b.getAttribute('data-vd-filtro') === unidade;
        b.setAttribute('aria-pressed', String(on));
        b.style.borderColor = on ? '${SOL}' : '${CONTORNO}';
        b.style.background = on ? '${SOL}' : fundo;
        b.style.color = on ? '${TINTA}' : letra;
      });
      botoes.forEach(function (b, i) {
        var on = i === atual && visivel(i);
        b.style.display = visivel(i) ? 'block' : 'none';
        b.setAttribute('aria-pressed', String(on));
        b.style.borderColor = on ? '${SOL}' : escuro ? '${CONTORNO}' : '${LINHA}';
        b.style.background = on ? '#fff3c4' : fundo;
        b.style.color = on ? '${TINTA}' : letra;
        b.style.boxShadow = on ? 'inset 0 -5px 0 ${SOL}' : 'none';
      });
      var aula = visivel(atual) ? aulas[atual] : null;
      var id = aula && aula.videoId;
      // Endereço partido de propósito: escrito por extenso, o Moodle o troca por um link e o script quebra.
      var src = id ? ['https:', '', 'www' + '.youtube-nocookie.com', 'embed', id].join('/') + '?rel=0' : 'about:blank';
      frame.setAttribute('title', aula ? aula.title : 'Videoaula');
      area.style.display = botoes.filter(function (b, i) { return visivel(i); }).length > 1 ? 'block' : 'none';
      semVideo.style.display = id ? 'none' : 'block';
      wrap.style.display = id ? 'block' : 'none';
      if (frame.getAttribute('src') !== src) frame.setAttribute('src', src);
    }

    filtros.forEach(function (b) {
      b.onclick = function () {
        unidade = b.getAttribute('data-vd-filtro');
        atual = 0;
        while (atual < aulas.length && !visivel(atual)) atual++;
        atualizar();
      };
    });
    botoes.forEach(function (b, i) { b.onclick = function () { atual = i; atualizar(); }; });
    btnTema.onclick = function () { escuro = !escuro; atualizar(); };
    atualizar();
  })();
// ]]></script>
`;

function videoaulas() {
  const config = configuracao(), aulas = lerAulas(config);
  const unidades = aulas.map(a => a.tag).filter((t, i, l) => l.indexOf(t) === i);
  const primeira = aulas[0], id = primeira && primeira.videoId;
  const daUnidade = aulas.filter(a => primeira && a.tag === primeira.tag).length;
  const corpo = '<div data-vd="area-filtros" style="padding:14px ' + LADO + ';background:' + FOLHA + ';">\n'
    + '<div role="group" aria-label="Escolher a unidade" style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px;">\n'
    + unidades.map((t, i) => filtro(t, !i)).join('\n') + '\n</div>\n</div>\n'
    + '<div data-vd="palco" style="background:#ffffff;padding:18px ' + LADO + ';">\n<div style="max-width:820px;margin:0 auto;">\n'
    + '<div data-vd="sem-video" role="status" style="display:' + (id ? 'none' : 'block') + ';box-sizing:border-box;padding:28px 16px;border-radius:12px;background:#eef4f1;text-align:center;font-size:16px;color:' + TINTA + ';">O vídeo desta aula ainda não foi publicado.</div>\n'
    + '<div data-vd="frame-wrap" style="display:' + (id ? 'block' : 'none') + ';position:relative;padding-bottom:56.25%;height:0;border-radius:12px;overflow:hidden;background:' + TINTA + ';"><iframe data-vd="video-frame" src="' + (id ? esc(url(id)) : 'about:blank') + '" title="' + esc(primeira ? primeira.title : 'Videoaula') + '" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen style="position:absolute;top:0;left:0;width:100%;height:100%;border:0;">&nbsp;</iframe></div>\n'
    + '</div>\n</div>\n'
    // A lista de aulas só aparece quando a unidade tem mais de uma.
    + '<div data-vd="area-aulas" style="display:' + (daUnidade > 1 ? 'block' : 'none') + ';padding:14px ' + LADO + ' 18px;">\n'
    + '<div data-vd="lista-aulas" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px;">\n'
    + aulas.map((a, i) => botaoAula(a, i, !i).replace('display:block', a.tag === primeira.tag ? 'display:block' : 'display:none')).join('\n') + '\n</div>\n</div>\n' + script(config);
  // Nasce oculto: sem script o botão não faria nada.
  const tema = '<button type="button" data-vd="btn-tema" style="display:none;min-height:44px;padding:8px 16px;border:0;border-radius:999px;background:' + SOL + ';color:' + TINTA + ';font:700 14px/1.25 system-ui,Arial,sans-serif;white-space:nowrap;cursor:pointer;">&#127769; Modo Escuro</button>\n';
  return bloco('videoaulas', 'Videoaulas', '', corpo, ' data-videoaulas-widget="uniateneu-v2"', tema);
}

// ---------- Pesquisa ----------
const TEMAS = [['🧠', 'Aprendizagem', '#0d6abf'], ['🎯', 'Utilidade', '#18924e'], ['📖', 'Materiais<br />de estudo', '#6633c2'], ['📋', 'Atividades<br />e avaliações', '#d4820a'],
  ['🎧', 'Suporte à<br />aprendizagem', '#0a8e8e'], ['🖥️', 'Experiência<br />no AVA', '#2278c4'], ['❤️', 'Satisfação<br />geral', '#e73061']];

// Logo institucional do calendário já gerado; sem ele, o ícone da pesquisa.
function logo() {
  const arq = path.join(__dirname, 'saida', 'avaliativo', '00_calendario.html');
  const h = fs.existsSync(arq) ? fs.readFileSync(arq, 'utf8') : '';
  const m = h.slice(h.indexOf('data-psi-av-logo')).match(/<img[^>]*src="(data:image\/[^"]+)"/);
  return m ? '<img src="' + m[1] + '" alt="Logo UniAteneu" style="display:block;width:200px;max-width:100%;height:auto;">'
    : '<img src="' + ICONES.pesquisa + '" alt="" style="display:block;width:56px;height:56px;">';
}

// Pontos e arcos levam texto: o editor do Moodle apaga elementos vazios.
const pontos = canto => '<div aria-hidden="true" style="position:absolute;' + canto + ';width:52px;color:' + SOL + ';opacity:.45;font-size:14px;line-height:9px;letter-spacing:5px;pointer-events:none;">•••• •••• •••• ••••</div>\n';
const arco = (pos, d, b) => '<div aria-hidden="true" style="position:absolute;' + pos + ';box-sizing:border-box;width:' + d + 'px;height:' + d + 'px;border:' + b + 'px solid ' + SOL + ';border-radius:50%;opacity:.14;pointer-events:none;">&nbsp;</div>\n';

const pesquisa = () => '<div lang="pt-BR" class="nolink" style="position:relative;box-sizing:border-box;width:100%;max-width:1080px;margin:0 auto 12px;border-radius:22px;overflow:hidden;background:' + NOITE + ';font-family:' + SANS + ';text-align:center;line-height:1.4;">\n'
  + pontos('top:18px;left:18px') + pontos('bottom:18px;right:18px')
  + arco('top:-40px;right:-40px', 160, 18) + arco('top:-10px;right:-10px', 90, 10) + arco('bottom:-40px;left:-40px', 160, 18)
  + '<div style="position:relative;box-sizing:border-box;padding:32px ' + LADO + ';">\n'
  + '<div style="display:inline-block;max-width:100%;box-sizing:border-box;padding:14px 28px;margin-bottom:24px;border-radius:18px;background:#ffffff;box-shadow:0 0 36px 10px rgba(255,255,255,.28);">' + logo() + '</div>\n'
  + '<div role="heading" aria-level="3" style="margin:0 0 10px;font-size:clamp(22px,3.8vw,40px);font-weight:900;line-height:1.15;letter-spacing:-.5px;color:#ffffff;overflow-wrap:break-word;">✦ Pesquisa de <span style="color:' + SOL + ';font-style:italic;">Satisfação Acadêmica</span> ✦</div>\n'
  + '<p style="margin:0 0 24px;color:#dbe7e1;font-size:clamp(15px,2.5vw,20px);font-weight:600;">Sua opinião melhora. Sua participação transforma! 💛</p>\n'
  + '<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:12px;margin-bottom:26px;">\n'
  + TEMAS.map(([e, t, cor]) => '<div style="flex:1 1 110px;max-width:132px;min-width:100px;box-sizing:border-box;padding:18px 8px 14px;border:1px solid rgba(255,255,255,.14);border-radius:16px;background:' + MATA + ';"><div aria-hidden="true" style="width:68px;height:68px;line-height:68px;margin:0 auto 12px;border-radius:16px;background:' + cor + ';font-size:30px;">' + e + '</div><div style="color:#ffffff;font-size:14px;font-weight:700;line-height:1.3;">' + t + '</div></div>').join('\n')
  + '\n</div>\n<p style="margin:0;color:#ffffff;font-size:clamp(17px,3vw,24px);font-weight:900;line-height:1.35;">🚀 Leva <span style="color:' + SOL + ';">poucos minutos</span> e faz toda a diferença!</p>\n</div>\n</div>';

const NP1 = 'Vale para a NP1, formada por 4 questionários de 2,5 pontos.';
const BLOCOS = {
  material_de_estudo: () => bloco('material', 'Materiais de Estudo', 'Textos e arquivos de apoio das unidades.'),
  questionario_unidades_1_e_2: () => bloco('questionario', 'Questionário: Unidades I e II', NP1),
  questionario_unidades_3_e_4: () => bloco('questionario', 'Questionário: Unidades III e IV', NP1),
  videoaulas,
  pesquisa_de_satisfacao: pesquisa,
};

fs.mkdirSync(SAIDA, { recursive: true });
Object.keys(BLOCOS).forEach(n => fs.writeFileSync(path.join(SAIDA, n + '.html'), BLOCOS[n]() + '\n', 'utf8'));
console.log('Blocos da sala: ' + Object.keys(BLOCOS).length + ' fragmentos em ' + SAIDA);
