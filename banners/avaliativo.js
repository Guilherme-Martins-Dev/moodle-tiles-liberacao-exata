// moodle-tiles-liberacao-exata · Copyright (c) 2026 Guilherme Martins. Todos os direitos reservados.
// Uso, cópia e modificação dependem de autorização por escrito (ver LICENSE).
// https://github.com/Guilherme-Martins-Dev/moodle-tiles-liberacao-exata
//
// Modo "calendario_avaliativo" do gerador (chamado por banners/gerar.js quando o JSON de dados traz
// "modo": "calendario_avaliativo"; sem esse campo o gerador legado roda exatamente como antes).
//
// Gera os banners (identidade visual única), o guia de configuração, a matriz de homologação, o
// runtime e um simulador de datas.
//
// Uso:
//   node banners/gerar.js --dados=banners/dados.avaliativo.exemplo.json \
//        --saida=exemplo-avaliativo/saida --preview=exemplo-avaliativo/preview.html
//
// Saída: um fragmento HTML por seção (calendário + uma por avaliação), guia_configuracao.md,
// matriz_homologacao.md, _runtime_moodle.html (plano B) e a prévia funcional.

const fs = require('fs');
const path = require('path');
const motor = require('./src/psi-calendario-motor.js');

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const SANS = "'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";

// Mesma limpeza do gerador legado: marca substituída pelo JSON, comentários e linhas de // removidos.
const fonte = (arquivo, marca, cfg) => {
  let t = fs.readFileSync(arquivo, 'utf8');
  if (marca) t = t.replace(marca, JSON.stringify(cfg));
  return t.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('//')).join('\n');
};

// ---------------------------------------------------------------------------------------------
// Texto do guia a partir do motor (mesma função do runtime: os números nunca divergem)
// ---------------------------------------------------------------------------------------------
const NOME_UNIDADE = { minutos: ['minuto', 'minutos'], horas: ['hora', 'horas'], dias: ['dia', 'dias'], semanas: ['semana', 'semanas'], meses: ['mês', 'meses'] };
const unidade = (n, u) => `${n} ${NOME_UNIDADE[u][n === 1 ? 0 : 1]}`;
const nome = (a, k) => a.rotulo === k ? k : `${a.rotulo} (${k})`;

// Datas de conferência da oferta (só para guia, matriz e prévia: no AVA valem as do próprio curso).
function baseReferencia(cfg, dados) {
  const o = dados.oferta || {};
  if (!o.inicioReferencia || !o.terminoReferencia) return null;
  const b = { inicio: motor.lerIso(o.inicioReferencia, cfg.timezone), termino: motor.lerIso(o.terminoReferencia, cfg.timezone) };
  return motor.validarBase(b) ? null : b;
}
function duracao(ms) {
  if (!ms) return 'nenhuma';
  if (ms >= motor.DIA_MS) return unidade(Math.round(ms / motor.DIA_MS), 'dias');
  return ms >= 3600000 ? unidade(Math.round(ms / 3600000), 'horas') : unidade(Math.round(ms / 60000), 'minutos');
}
function condicaoAbertura(a, j) {
  if (a.final) {
    const x = j.plugin.abertura;
    const rel = x.ref === 'apos_termino' ? `deve: ${unidade(x.n, x.u)} após a data de conclusão do curso` : `deve: ${unidade(x.n, x.u)} antes da data de término do curso`;
    return `${rel} **E** Data exata a partir do término do curso **E** Nota`;
  }
  if (a.semAberturaPlugin) return '**sem restrição relativa de abertura**';
  return `deve: ${unidade(j.plugin.abertura.n, j.plugin.abertura.u)} depois da data de início do curso`;
}
function condicaoEncerramento(j) {
  const x = j.plugin.encerramento;
  if (!x) return '**pendente** (duração não definida)';
  if (x.ref === 'sem_fim') return 'sem condição de encerramento';
  if (x.ref === 'data_exata') return 'Data exata: até o término do curso (atualizar a cada oferta)';
  return `não deve: ${unidade(x.n, x.u)} após a data de conclusão do curso`;
}

function guia(cfg, dados) {
  const tz = cfg.timezone, base = baseReferencia(cfg, dados);
  // Sem datas de conferência, um curso hipotético serve só para derivar as unidades do plugin.
  const js = motor.calcular(cfg, base || { inicio: motor.lerIso('2001-01-01', tz), termino: motor.lerIso('2001-03-29', tz) });
  const fmt = ms => ms == null ? '—' : motor.formatar(ms, tz, true);
  const L = [], P = t => L.push(t);
  P('# Guia de configuração no Moodle · calendário avaliativo');
  P('');
  P(`Gerado por \`node banners/gerar.js\` a partir de \`${dados.__arquivo}\`. **Isto é uma instrução de configuração**: o gerador não altera o Moodle, e nada aqui prova que o plugin foi configurado. Confira cada item no AVA.`);
  P('');
  P(`- Referências: **início** (\`course.startdate\`) e **término** (\`course.enddate\`), independentes, no fuso \`${tz}\`.`);
  P('- O término é um instante **exclusivo**: para o último dia valer inteiro, o curso deve terminar às 00h00 do dia seguinte. Se a sala terminar às 00h00 do próprio último dia, esse dia fica de fora. Confira a convenção da instituição.');
  if (base) P(`- Datas de conferência: **${fmt(base.inicio)}** a **${fmt(base.termino)}** (\`oferta.inicioReferencia\` e \`terminoReferencia\`). No AVA valem as datas do próprio curso; o número de dias abaixo muda se elas mudarem.`);
  else P('- Sem `oferta.inicioReferencia` e `oferta.terminoReferencia`: as janelas em datas não são mostradas.');
  const pend = cfg.ordem.filter(k => !cfg.avaliacoes[k].pronta);
  if (pend.length) {
    P('');
    P('## Pendências: não configurar em produção');
    pend.forEach(k => { P(''); P(`**${nome(cfg.avaliacoes[k], k)}** não está habilitada. Falta definir:`); cfg.avaliacoes[k].pendencias.forEach(x => P(`- ${x}`)); });
  }
  P('');
  P('## 1. Restrições nas seções avaliativas');
  P('');
  P('Em cada seção: **Adicionar restrição**, num único conjunto com **E**, preservando condições já existentes. Confirme na versão instalada que "após a data de conclusão do curso" lê `course.enddate` (e não a conclusão individual do aluno).');
  P('');
  P('| Avaliação | Abertura | Encerramento | Folga de abertura | Folga de encerramento |');
  P('|---|---|---|---:|---:|');
  cfg.ordem.forEach(k => {
    const a = cfg.avaliacoes[k], j = js[k];
    if (!a.pronta) { P(`| ${nome(a, k)} | pendente | pendente | — | — |`); return; }
    P(`| ${nome(a, k)} | ${condicaoAbertura(a, j)} | ${condicaoEncerramento(j)} | ${a.semAberturaPlugin ? 'sem limite inferior' : duracao(j.folgaInicioMs)} | ${duracao(j.folgaFimMs)} |`);
  });
  P('');
  if (base) {
    P('| Avaliação | Abre (real) | Encerra (real, exclusivo) | Abertura pelo plugin | Encerramento pelo plugin |');
    P('|---|---|---|---|---|');
    cfg.ordem.forEach(k => {
      const a = cfg.avaliacoes[k], j = js[k];
      if (j.invalida) { P(`| ${nome(a, k)} | **período inválido**: a abertura (${fmt(j.realInicio)}) não é anterior ao encerramento | | | |`); return; }
      P(`| ${nome(a, k)} | ${fmt(j.realInicio)} | ${j.realFim != null ? fmt(j.realFim) : a.semEncerramento ? 'sem encerramento' : 'pendente'} | ${j.nativoInicio == null ? 'sem restrição' : fmt(j.nativoInicio)} | ${fmt(j.nativoFim)} |`);
    });
    P('');
  }
  P('- **NP1:** não crie nenhuma condição de abertura (nem "1 minuto antes", nem "0 após o início"). O plugin não impede o acesso antes do início: se a sala estiver acessível antes, o bloqueio de verdade é a data nativa de cada atividade (seção 3).');
  P('- **NP2:** olho fechado na condição de abertura. Alternativas: 1 mês (só se a unidade e a semântica forem confirmadas, `"aberturaNativa": "meses"`), o número exato de dias desta oferta (`"exata"`) ou 28 dias com folga inicial declarada (`"conservadora"`).');
  P('- **Final:** olho fechado na data e na Nota. Na restrição **Nota**, use o item da média regular (sem a própria Final), mínimo inclusivo e máximo exclusivo em percentual. Não habilite enquanto houver pendência.');
  P('- Se o plugin aceitar 0 após o término, teste no segundo exato e informe `"zeroSuportado": true`. Se só houver "antes da data de término" sem 0, use a condição de Data exata (`"aposTermino": false`). Nunca negue "1 dia antes do término": fecharia um dia cedo.');
  P('');
  P('## 2. Atividades Questionário (quiz) e Tarefa (assign)');
  P('');
  P(`Repita as mesmas condições **em cada atividade** dos tipos ${cfg.restricoes.tiposAtividades.join(' e ')} das seções avaliativas (NP1 também sem abertura relativa). É redundância para auditoria e cópia: não elimina a folga.`);
  if (cfg.restricoes.excluir.length) P(`\nExcluídas do controle (por nome): ${cfg.restricoes.excluir.map(x => `"${x}"`).join(', ')}.`);
  if (cfg.restricoes.excecoes.length) P(`\nExceções de período (nunca ampliam a janela da seção): ${cfg.restricoes.excecoes.map(x => `"${x.atividade}" (${x.secao}, D+${x.janela.inicio} a D+${x.janela.encerramento})`).join('; ')}.`);
  P('');
  P('## 3. Bloqueio efetivo da realização (datas nativas exatas)');
  P('');
  P('**O script da sala é controle na interface.** Ele não roda em `/mod/quiz/` nem em `/mod/assign/`; quem abre o link direto ou desliga o JavaScript não é barrado por ele. Só as datas nativas de cada atividade valem no servidor:');
  P('');
  P('| Avaliação | Questionário: abrir | Questionário: fechar | Tarefa: permitir envios a partir de | Tarefa: data de entrega | Tarefa: data limite (cut-off) |');
  P('|---|---|---|---|---|---|');
  cfg.ordem.forEach(k => {
    const a = cfg.avaliacoes[k], j = js[k];
    const ab = base && !j.invalida ? fmt(j.realInicio) : a.final ? 'término do curso' : `início + ${unidade(a.inicio.valor, a.inicio.tipo === 'dias' ? 'dias' : 'meses')}`;
    const fe = !a.pronta ? 'pendente' : a.semEncerramento ? 'não definir' : base && j.realFim != null ? fmt(j.realFim) : a.final ? `término + ${unidade(a.duracaoDias, 'dias')}` : 'término do curso';
    P(`| ${nome(a, k)} | ${ab} | ${fe} | ${ab} | ${fe} | ${fe} |`);
  });
  P('');
  P('- **Questionário:** defina o que acontece com tentativas em andamento no fechamento ("Quando o tempo acabar") e teste com um aluno de teste.');
  P('- **Tarefa:** a *data de entrega* sozinha não impede envio atrasado; é a *data limite* (cut-off) que bloqueia.');
  P('- Exceções por usuário/grupo, notas, tentativas e envios existentes não são tocados.');
  P('- **Backup/restauração e duplicação:** datas nativas são **absolutas** e o item da restrição de Nota pode mudar de id; confira tudo em cada cópia.');
  P('- Confirme que a matrícula e o acesso à sala continuam ativos durante a recuperação, depois do término do curso.');
  P('');
  P('## 4. Banners e instalação');
  P('');
  P('1. Cole `00_calendario.html` na descrição da seção **Geral** (modo código; confira se o `<script>` final continua lá depois de salvar).');
  P(`2. Em cada seção avaliativa, cole o \`avaliacao_<chave>.html\` e **nomeie a seção** com um dos aliases: ${cfg.ordem.map(k => `${k} → ${cfg.avaliacoes[k].aliases.map(x => `"${x}"`).join(' ou ')}`).join('; ')}.`);
  P('3. Segunda chamada, NP2 excepcional e lançamento de notas não são do calendário (nada é excluído do curso).');
  P('4. Se o editor remover o `<script>`, use `_runtime_moodle.html` uma vez em Administração do site › Aparência › HTML adicional (depende de autorização).');
  P('5. Valide com um aluno de teste e `?psiDebug=1` ou `window.PsiAvaliacoes.diagnostico()`: confira de onde vieram as datas do curso.');
  P('');
  P('## 5. O que este guia não garante');
  P('');
  P('- Que o plugin tenha sido configurado.');
  P('- Que o serviço do Moodle que informa início e término esteja liberado para o aluno: valide no AVA. Sem fonte confiável, o runtime mostra "Não foi possível confirmar os prazos" e mantém só o controle nativo.');
  P('- Que o bloqueio de realização seja do servidor: só as datas nativas da seção 3 são. Não considere homologado para produção sem testar acesso direto, tentativa e envio no limite.');
  return L.join('\n') + '\n';
}

// ---------------------------------------------------------------------------------------------
// Matriz de homologação da oferta de referência (mesma usada nos testes):
// [instante, cenário, estado real esperado, estado visual esperado, elegibilidade da Final]
// ---------------------------------------------------------------------------------------------
const MATRIZ = [
  ['2027-01-03T12:00', 'antes de iniciar', { NP1: 'aguardando', NP2: 'aguardando', FINAL: 'aguardando' }, { NP2: 'oculto', FINAL: 'oculto' }, 'elegivel'],
  ['2027-01-04T00:00', '04/01 00h00', { NP1: 'disponivel', NP2: 'aguardando', FINAL: 'aguardando' }, { NP2: 'oculto', FINAL: 'oculto' }, 'elegivel'],
  ['2027-02-03T23:59:59', '03/02 23h59min59s', { NP1: 'disponivel', NP2: 'aguardando' }, { NP2: 'oculto' }, 'elegivel'],
  ['2027-02-04T00:00', '04/02 00h00', { NP1: 'disponivel', NP2: 'disponivel', FINAL: 'aguardando' }, { FINAL: 'oculto' }, 'elegivel'],
  ['2027-03-31T23:59:59', '31/03 23h59min59s', { NP1: 'disponivel', NP2: 'disponivel', FINAL: 'aguardando' }, { FINAL: 'oculto' }, 'elegivel'],
  ['2027-04-01T00:00', '01/04 00h00 (folga de encerramento)', { NP1: 'encerrado', NP2: 'encerrado', FINAL: 'disponivel' }, { NP1: 'encerrado-script', NP2: 'encerrado-script' }, 'elegivel'],
  ['2027-04-01T00:00', '01/04 00h00, sem evidência de média', { FINAL: 'indeterminado' }, { FINAL: 'oculto' }, undefined],
  ['2027-04-01T00:00', '01/04 00h00, média fora da faixa', { FINAL: 'nao_elegivel' }, { FINAL: 'oculto' }, 'nao_elegivel'],
  ['2027-04-02T00:00', '02/04 00h00 (limite do plugin)', { NP1: 'encerrado', NP2: 'encerrado' }, { NP1: 'bloqueio-nativo', NP2: 'bloqueio-nativo' }, 'elegivel'],
];

function matriz(cfg, dados) {
  const tz = cfg.timezone, base = baseReferencia(cfg, dados);
  if (!base) return '# Matriz de homologação\n\nDefina `oferta.inicioReferencia` e `oferta.terminoReferencia` para gerar a matriz de referência.\n';
  const js = motor.calcular(cfg, base);
  const L = ['# Matriz mínima de homologação (calculada pelo motor)', '',
    `Curso de ${motor.formatar(base.inicio, tz, true)} a ${motor.formatar(base.termino, tz, true)} (${tz}). Estado **real** do calendário e **visual** (o que a interface faz).`, '',
    '| Instante | Cenário | ' + cfg.ordem.map(k => `${k} real`).join(' | ') + ' | ' + cfg.ordem.map(k => `${k} visual`).join(' | ') + ' |',
    '|---|---|' + cfg.ordem.map(() => '---').join('|') + '|' + cfg.ordem.map(() => '---').join('|') + '|'];
  MATRIZ.forEach(([iso, rotulo, , , eleg]) => {
    const t = motor.lerIso(iso, tz), es = cfg.ordem.map(k => motor.estado(js[k], t, eleg));
    L.push(`| ${iso.replace('T', ' ')} | ${rotulo} | ${es.map(e => e.real).join(' | ')} | ${es.map(e => e.visual).join(' | ')} |`);
  });
  return L.join('\n') + '\n';
}

// ---------------------------------------------------------------------------------------------
// Sistema visual único dos quatro banners, em três faixas:
//   1. capa (verde, imagem de fundo): o logo é uma aba que nasce da borda superior, sem vão,
//      seguida do título (nas boas-vindas, o texto vem de dados.boasVindas);
//   2. folha clara: situação e conteúdo, alinhados à esquerda;
//   3. crédito do autor (ctx.credito), sobre o verde, como último filho.
// Tudo em estilo inline e sem recursos remotos (imagens opcionais em base64, dados.imagens). Nenhum
// elemento vazio: o editor do Moodle os remove.
// ---------------------------------------------------------------------------------------------
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml' };
function imagemBase64(dados, chave, RAIZ) {
  const rel = dados.imagens && dados.imagens[chave];
  if (!rel) return null;
  const arq = path.resolve(RAIZ, rel), tipo = MIME[path.extname(arq).toLowerCase()];
  if (!tipo) throw new Error('imagens.' + chave + ': formato não suportado (' + rel + ')');
  if (!fs.existsSync(arq)) throw new Error('imagens.' + chave + ': arquivo não encontrado (' + rel + ')');
  const buf = fs.readFileSync(arq);
  if (buf.length > 200 * 1024) console.warn('Aviso: imagens.' + chave + ' tem ' + Math.round(buf.length / 1024) + ' KB; o base64 pesa ~33% mais no HTML do Moodle. Prefira até 200 KB.');
  return 'data:' + tipo + ';base64,' + buf.toString('base64');
}
// Cores
const MATA = '#07382a';   // capa e botões
const FOLHA = '#dbe7e1';  // fundo do conteúdo
const TINTA = '#12261f';  // texto
const SUAVE = '#47594f';  // texto de apoio
const SOL = '#ffcf1f';    // acento sobre o verde
const ANIL = '#14498c';   // acento sobre a folha
const LINHA = '#d3e0da';  // divisórias
// Tipos: serifa nos títulos (material de estudo), sem serifa no restante; só fontes do aparelho.
const TITULO = "Cambria,Georgia,'Noto Serif',serif";
const MARGEM = 'clamp(16px,4vw,32px)';

const PAINEL = 'box-sizing:border-box;min-width:0;background:#fff;border:1px solid ' + LINHA + ';border-radius:12px;';
const BTN_BASE = 'display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:44px;cursor:pointer;border:2px solid ' + MATA + ';border-radius:8px;padding:10px 20px;font-family:inherit;font-weight:700;font-size:15px;line-height:1.25;text-align:center;max-width:100%;';
const BTN_PRIMARIO = BTN_BASE + 'background:' + MATA + ';color:#fff;';
const BTN_SECUNDARIO = BTN_BASE + 'background:#fff;color:' + MATA + ';';
const CHIP = 'display:inline-block;border-radius:6px;background:#616161;color:#fff;font-weight:700;line-height:1.3;';
// **destaque** vira negrito na cor de acento; todo o resto é escapado.
const rico = (t, cor) => esc(t).replace(/\*\*(.+?)\*\*/g, '<strong style="color:' + (cor || ANIL) + ';font-weight:700;">$1</strong>');
const h3 = (t, extra) => '<h3 style="margin:0 0 12px;padding:0;color:' + TINTA + ';font-family:' + TITULO + ';font-weight:700;font-size:clamp(20px,4vw,24px);line-height:1.25;overflow-wrap:break-word;' + (extra || '') + '">' + esc(t) + '</h3>';
const paragrafo = (html, extra) => '<p style="margin:0;color:' + SUAVE + ';font-size:clamp(15px,3.3vw,16px);line-height:1.55;overflow-wrap:break-word;' + (extra || '') + '">' + html + '</p>';

// Estados em que um bloco pode aparecer (conteudo[K].blocos[n].visivelEm); sem a lista, aparece sempre.
const ESTADOS_VIS = ['aguardando', 'disponivel', 'encerrado'];
const anim = i => ' data-psi-av-anim="' + Math.min(i || 0, 8) + '"';
const visivelAttr = l => Array.isArray(l) && l.length && ESTADOS_VIS.some(e => l.indexOf(e) < 0) ? ' data-psi-av-visivel="' + l.join(' ') + '"' : '';
const blocoBase = (tipo, interno, b, i) => '<div data-psi-av-bloco="' + tipo + '"' + anim(i) + visivelAttr(b && b.visivelEm) + ' style="box-sizing:border-box;width:100%;margin:24px 0 0;min-width:0;">' + interno + '</div>';

// Item de lista: marcador (o rótulo dos dados, ex.: a nota; sem ele, um sinal de conferido), título e texto.
function item(i, extra) {
  const rot = i.rotulo != null ? String(i.rotulo) : '';
  const marca = rot
    ? '<div style="flex:0 0 auto;min-width:52px;color:' + ANIL + ';font-family:' + TITULO + ';font-weight:700;font-size:' + (rot.length > 2 ? 20 : 36) + 'px;line-height:1;text-align:left;">' + esc(rot) + '</div>'
    : '<div aria-hidden="true" style="flex:0 0 auto;width:28px;height:28px;border-radius:50%;background:' + MATA + ';color:' + SOL + ';font-size:15px;font-weight:700;line-height:28px;text-align:center;">✓</div>';
  return '<div style="box-sizing:border-box;display:flex;align-items:flex-start;gap:14px;min-width:0;padding:16px;' + (extra || '') + '">' + marca
    + '<div style="flex:1 1 0;min-width:0;"><div style="color:' + TINTA + ';font-size:16px;font-weight:700;line-height:1.3;margin-bottom:4px;">' + esc(i.titulo) + '</div>'
    + (i.texto ? paragrafo(rico(i.texto), 'font-size:15px;') : '') + '</div></div>';
}
// Leitura da fórmula por extenso (aria-label): a linha visual é só decoração para leitores de tela.
const OP_EXT = { '+': 'mais', '-': 'menos', '−': 'menos', '×': 'vezes', 'x': 'vezes', '*': 'vezes', '÷': 'dividido por', '/': 'dividido por' };
const CMP_EXT = { '=': 'é igual a', '≥': 'é maior ou igual a', '>=': 'é maior ou igual a', '≤': 'é menor ou igual a', '<=': 'é menor ou igual a', '>': 'é maior que', '<': 'é menor que' };
function formulaExtenso(f) {
  const op = f.operador || '+', cmp = f.comparador || '=';
  return f.termos.join(' ' + (OP_EXT[op] || op) + ' ') + (f.divisor ? ', tudo dividido por ' + f.divisor : '') + ', ' + (CMP_EXT[cmp] || cmp) + ' ' + f.resultado + (f.selo ? ', ' + f.selo : '');
}
const BLOCOS = {
  // Orientações soltas (não são uma sequência): uma única ficha, em até duas colunas.
  cartoes: (b, i) => blocoBase('cartoes', (b.titulo ? h3(b.titulo) : '')
    + '<div style="' + PAINEL + 'display:flex;flex-wrap:wrap;overflow:hidden;">'
    + b.itens.map(it => item(it, 'flex:1 1 300px;border-top:1px solid ' + LINHA + ';margin-top:-1px;')).join('') + '</div>', b, i),
  grupos: (b, i) => blocoBase('grupos', (b.titulo ? h3(b.titulo) : '')
    + '<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:stretch;">' + b.grupos.map(g =>
      '<div style="' + PAINEL + 'flex:1 1 260px;overflow:hidden;' + (g.atual ? 'border:2px solid ' + MATA + ';' : '') + '">'
      + '<div style="padding:12px 16px 0;color:' + ANIL + ';font-weight:700;font-size:15px;line-height:1.3;">' + esc(g.titulo)
      + (g.valor ? ' <span style="display:inline-block;margin-left:6px;padding:2px 10px;border-radius:999px;background:' + ANIL + ';color:#fff;font-size:13px;">' + esc(g.valor) + '</span>' : '') + '</div>'
      + g.itens.map((it, n) => item(it, n ? 'border-top:1px solid ' + LINHA + ';' : '')).join('') + '</div>').join('') + '</div>', b, i),
  media: (b, i) => {
    const f = b.formula, op = f.operador || '+', cmp = f.comparador || '=';
    const termo = 'display:inline-block;box-sizing:border-box;max-width:100%;color:' + TINTA + ';background:' + FOLHA + ';border:1px solid ' + LINHA + ';border-radius:8px;padding:8px 14px;font-weight:700;font-size:16px;line-height:1.3;text-align:center;';
    const res = 'box-sizing:border-box;max-width:100%;color:#fff;background:' + MATA + ';border-radius:8px;padding:10px 18px;font-family:' + TITULO + ';font-weight:700;font-size:20px;line-height:1.25;text-align:center;';
    const selo = 'color:' + TINTA + ';background:' + SOL + ';border-radius:8px;padding:10px 18px;font-weight:700;font-size:16px;line-height:1.3;';
    const sim = (t, tam) => '<span style="color:' + ANIL + ';font-family:' + TITULO + ';font-weight:700;font-size:' + (tam || 24) + 'px;line-height:1;">' + esc(t) + '</span>';
    // Linha (telas largas): fração de verdade, com os termos sobre o traço e o divisor embaixo.
    const linha = '<span aria-hidden="true" style="display:inline-flex;flex-direction:column;align-items:stretch;gap:8px;max-width:100%;">'
      + '<span style="display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:10px;">' + f.termos.map(t => '<span style="' + termo + '">' + esc(t) + '</span>').join(sim(op)) + '</span>'
      + (f.divisor ? '<span style="display:block;border-top:3px solid ' + TINTA + ';padding-top:8px;text-align:center;">' + sim(f.divisor) + '</span>' : '') + '</span>'
      + '<span aria-hidden="true" style="display:inline-flex;align-items:center;gap:12px;max-width:100%;">' + sim(cmp, 30) + '<span style="' + res + '">' + esc(f.resultado) + '</span></span>'
      + (f.selo ? '<span aria-hidden="true" style="' + selo + '">' + esc(f.selo) + '</span>' : '');
    // Versão em pilha (telas estreitas): cada termo em uma linha, traço de fração com o divisor, "=" e o resultado.
    // O runtime alterna as duas versões por CSS (container query; sem ele, a linha continua valendo).
    const larg = 'display:block;width:100%;max-width:320px;box-sizing:border-box;';
    const pilha = '<div class="psi-av-fm-pilha" aria-hidden="true" style="display:none;flex-direction:column;align-items:center;gap:8px;">'
      + f.termos.map((t, k) => (k ? sim(op) : '') + '<span style="' + termo + larg + '">' + esc(t) + '</span>').join('')
      + (f.divisor ? '<span style="' + larg + 'border-top:3px solid ' + TINTA + ';margin-top:4px;padding-top:8px;text-align:center;">' + sim('÷ ' + f.divisor) + '</span>' : '')
      + sim(cmp, 28) + '<span style="' + res + larg + '">' + esc(f.resultado) + '</span>'
      + (f.selo ? '<span style="' + selo + larg + 'text-align:center;">' + esc(f.selo) + '</span>' : '') + '</div>';
    return blocoBase('media', (b.titulo ? h3(b.titulo) : '') + '<div style="' + PAINEL + 'padding:clamp(16px,3vw,24px);overflow:hidden;">'
      + '<div role="img" aria-label="' + esc(formulaExtenso(f)) + '" data-psi-av-formula' + (b.aviso ? ' style="margin-bottom:18px;"' : '') + '>'
      + '<div class="psi-av-fm-linha" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:12px 16px;">' + linha + '</div>' + pilha + '</div>'
      + (b.aviso ? '<div style="max-width:860px;margin:0 auto;padding:14px 0 0;border-top:1px solid ' + LINHA + ';box-sizing:border-box;">'
        + paragrafo((b.aviso.rotulo ? '<strong style="color:' + TINTA + ';">' + esc(b.aviso.rotulo) + '</strong> ' : '') + rico(b.aviso.texto)) + '</div>' : '') + '</div>', b, i);
  },
  destaque: (b, i) => blocoBase('destaque', '<div style="box-sizing:border-box;padding:16px 20px;background:#fff3c4;border-radius:12px;">'
    + h3(b.titulo, 'margin-bottom:6px;font-size:20px;')
    + (b.texto ? paragrafo(rico(b.texto), 'color:' + TINTA + ';') : '') + '</div>', b, i),
  acao: (b, i) => blocoBase('acao', '<div style="' + PAINEL + 'padding:18px 20px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;">'
    + '<div style="flex:1 1 260px;min-width:0;">' + h3(b.titulo, 'margin-bottom:4px;font-size:20px;')
    + (b.texto ? paragrafo(rico(b.texto)) : '') + '</div>'
    + '<div style="flex:0 1 auto;"><a data-psi-av-notas data-psi-av-btn href="#" style="' + BTN_SECUNDARIO + 'text-decoration:none;">' + esc(b.botao) + '</a></div></div>', b, i),
};

// Valida dados.boasVindas (mensagem do banner principal; opcional, mas completa quando presente).
function validarBoasVindas(dados) {
  const b = dados.boasVindas;
  if (b === undefined) return [];
  if (!b || typeof b !== 'object' || Array.isArray(b)) return ['boasVindas deve ser um objeto { titulo, texto }'];
  return ['titulo', 'texto'].filter(c => typeof b[c] !== 'string' || !b[c].trim()).map(c => 'boasVindas.' + c + ' deve ser texto não vazio');
}

// Valida dados.conteudo (textos dos banners das seções); devolve a lista de erros.
function validarConteudo(dados, cfg) {
  const erros = [], c = dados.conteudo;
  if (c == null) return erros;
  if (typeof c !== 'object' || Array.isArray(c)) return ['conteudo deve ser um objeto { NP1: {...}, ... }'];
  const str = (v, rot) => { if (typeof v !== 'string' || !v.trim()) erros.push(rot + ' deve ser texto não vazio'); };
  const itens = (l, rot) => { if (!Array.isArray(l) || !l.length) { erros.push(rot + ' deve ser uma lista não vazia'); return; } l.forEach((i, n) => { str(i && i.titulo, rot + '[' + n + '].titulo'); }); };
  Object.keys(c).forEach(k => {
    if (!cfg.avaliacoes[k]) { erros.push('conteudo.' + k + ': avaliação inexistente (' + cfg.ordem.join(', ') + ')'); return; }
    const bl = c[k].blocos || [];
    if (!Array.isArray(bl)) { erros.push('conteudo.' + k + '.blocos deve ser uma lista'); return; }
    const vis = (l, rot) => { if (l === undefined) return; if (!Array.isArray(l) || !l.length || l.some(e => ESTADOS_VIS.indexOf(e) < 0)) erros.push(rot + ' deve ser uma lista não vazia com valores de: ' + ESTADOS_VIS.join(', ')); };
    const enc = c[k].encerrado;
    if (enc !== undefined) { if (!enc || typeof enc !== 'object' || Array.isArray(enc)) erros.push('conteudo.' + k + '.encerrado deve ser { titulo, texto }'); else { str(enc.titulo, 'conteudo.' + k + '.encerrado.titulo'); if (enc.texto !== undefined) str(enc.texto, 'conteudo.' + k + '.encerrado.texto'); } }
    vis(c[k].introducaoVisivelEm, 'conteudo.' + k + '.introducaoVisivelEm');
    vis(c[k].subtituloVisivelEm, 'conteudo.' + k + '.subtituloVisivelEm');
    const am = c[k].avisoMedia;
    if (am !== undefined) {
      const r = 'conteudo.' + k + '.avisoMedia';
      if (!am || typeof am !== 'object' || Array.isArray(am)) erros.push(r + ' deve ser { texto, rotulo?, numero?, legenda?, faixas? }');
      else {
        str(am.texto, r + '.texto');
        ['rotulo', 'numero', 'legenda'].forEach(p => { if (am[p] !== undefined) str(am[p], r + '.' + p); });
        if (am.faixas !== undefined && !Array.isArray(am.faixas)) erros.push(r + '.faixas deve ser uma lista');
        else (am.faixas || []).forEach((f, m) => { str(f && f.faixa, r + '.faixas[' + m + '].faixa'); str(f && f.resultado, r + '.faixas[' + m + '].resultado'); });
      }
    }
    bl.forEach((b, n) => {
      const r = 'conteudo.' + k + '.blocos[' + n + ']';
      if (!b || !BLOCOS[b.tipo]) { erros.push(r + '.tipo deve ser um de: ' + Object.keys(BLOCOS).join(', ')); return; }
      vis(b.visivelEm, r + '.visivelEm');
      if (b.tipo === 'cartoes') itens(b.itens, r + '.itens');
      if (b.tipo === 'grupos') { if (!Array.isArray(b.grupos) || !b.grupos.length) erros.push(r + '.grupos deve ser uma lista não vazia'); else b.grupos.forEach((g, m) => { str(g && g.titulo, r + '.grupos[' + m + '].titulo'); itens(g && g.itens, r + '.grupos[' + m + '].itens'); }); }
      if (b.tipo === 'media') { if (!b.formula || !Array.isArray(b.formula.termos) || !b.formula.termos.length) erros.push(r + '.formula.termos deve ser uma lista não vazia'); else str(b.formula.resultado, r + '.formula.resultado'); }
      if (b.tipo === 'destaque') str(b.titulo, r + '.titulo');
      if (b.tipo === 'acao') { str(b.titulo, r + '.titulo'); str(b.botao, r + '.botao'); }
    });
  });
  return erros;
}

// Moldura comum: capa (aba do logo presa ao topo + título), folha com o conteúdo e o crédito do autor.
function moldura(ctx, dados, { classes, atributos, capa, corpo, rodape, marca }) {
  const fundo = imagemBase64(dados, 'fundo', ctx.RAIZ), logo = imagemBase64(dados, 'logo', ctx.RAIZ);
  const nome = dados.marca && dados.marca.nome ? esc(dados.marca.nome) : 'Instituição';
  const raiz = 'box-sizing:border-box;width:100%;max-width:1080px;margin:0 auto 12px;border-radius:14px;overflow:hidden;border:2px solid ' + MATA + ';font-family:' + SANS + ';color:' + TINTA + ';line-height:1.4;text-align:left;position:relative;background:' + MATA + ';';
  const verde = fundo
    ? "linear-gradient(90deg,rgba(3,34,24,.78),rgba(3,34,24,.35))," + MATA + " url('" + fundo + "') center/cover no-repeat"
    : 'linear-gradient(115deg,' + MATA + ' 45%,#0b5b41)';
  // Faixa verde-escura no topo, com o logo numa aba branca de contorno amarelo presa a ela. A faixa escura
  // separa o branco da aba do branco da página do Moodle. Com imagens.logoModo = 'branco' o miolo é escuro.
  const branco = dados.imagens && dados.imagens.logoModo === 'branco';
  const miolo = branco ? '#021c14' : '#fff';
  const conteudoLogo = logo
    ? '<img src="' + logo + '" alt="' + nome + '" style="width:190px;max-width:100%;height:auto;display:block;' + (branco ? 'filter:brightness(0) invert(1);' : '') + '">'
    : '<span style="display:block;font-family:' + TITULO + ';font-size:19px;font-weight:700;line-height:1.3;color:' + (branco ? '#fff' : MATA) + ';">' + nome + '</span>';
  // A marca de autoria fica fora da aba: antes dela, criaria uma linha em branco entre a borda e o logo.
  const autoria = '<div style="font-size:0;line-height:0;">' + marca + '</div>';
  const topo = '<div data-psi-av-logo style="display:flex;justify-content:flex-start;border-top:2px solid ' + MATA + ';padding:0 2px 0 clamp(2px,calc(4vw - 14px),18px);">'
    + '<div data-psi-av-aba style="display:inline-block;box-sizing:border-box;max-width:100%;padding:0 14px;">'
    + '<div style="background:' + miolo + ';padding:3px 16px 9px;border:2px solid ' + SOL + ';border-top:0;border-radius:0 0 14px 14px;">' + conteudoLogo + '</div></div></div>';
  return '<div lang="pt-BR" class="psi-banner psi-av-banner nolink ' + classes + '" ' + atributos + ' style="' + raiz + '">'
    + '<div style="background:' + verde + ';">' + topo + '<div style="padding:clamp(20px,4vw,32px) ' + MARGEM + ' clamp(22px,4.5vw,36px);">' + capa + '</div>' + autoria + '</div>'
    + '<div style="background:' + FOLHA + ';padding:' + MARGEM + ';">' + corpo + '</div>' + ctx.credito + '</div>' + (rodape || '');
}
// Título da capa (o mesmo nos quatro banners); texto de apoio em linha curta.
const tituloCapa = (titulo, sub, visivel) => '<div data-psi-av-anim="0">'
  + '<h2 style="margin:0;padding:0;max-width:20em;color:#fff;font-family:' + TITULO + ';font-size:clamp(27px,5.4vw,42px);line-height:1.15;font-weight:700;overflow-wrap:break-word;">' + esc(titulo) + '</h2>'
  + (sub ? '<div style="max-width:620px;padding-top:12px;"><p' + visivelAttr(visivel) + ' style="margin:0;color:rgba(255,255,255,.92);font-size:clamp(15px,3.3vw,17px);line-height:1.6;">' + rico(sub, SOL) + '</p></div>' : '') + '</div>';

// Banner principal da seção Geral: boas-vindas na capa; na folha, o percurso das avaliações e
// a vista "prazos" (cartões). Sem data fixa.
function calendario(cfg, dados, ctx, marca, rodape) {
  // Avaliação com pendência não entra no calendário; a Final nasce oculta e só o runtime a mostra.
  const ordem = cfg.ordem.filter(k => cfg.avaliacoes[k].pronta);
  const oculta = (k, display) => cfg.avaliacoes[k].final ? ' data-psi-av-so-elegivel="' + k + '"' + (display ? ' data-psi-av-display="' + display + '"' : '') : '';
  const grupo = esc((dados.oferta && dados.oferta.grupoAvaliacoes) || 'Avaliações Online');
  const bv = dados.boasVindas;
  const sub = 'Acompanhe as datas de abertura e encerramento de cada avaliação.';
  const capa = bv ? tituloCapa(bv.titulo, bv.texto) : tituloCapa('Calendário Avaliativo', sub);
  // As avaliações acontecem em ordem: número e trilho mostram a sequência.
  const passos = ordem.map((k, i) => {
    const ultimo = i === ordem.length - 1;
    return '<li' + oculta(k, 'flex') + ' style="list-style:none;display:' + (cfg.avaliacoes[k].final ? 'none' : 'flex') + ';gap:14px;margin:0;padding:0 0 ' + (ultimo ? '0' : '14px') + ';'
      + (ultimo ? '' : 'background:linear-gradient(' + LINHA + ',' + LINHA + ') 15px 0/2px 100% no-repeat;') + '">'
      + '<span aria-hidden="true" style="flex:0 0 32px;height:32px;border-radius:50%;background:' + MATA + ';color:#fff;font-weight:700;font-size:15px;line-height:32px;text-align:center;">' + (i + 1) + '</span>'
      + '<div style="' + PAINEL + 'flex:1 1 0;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 16px;padding:14px 16px;">'
      + '<div style="flex:1 1 170px;min-width:0;"><div style="font-family:' + TITULO + ';font-weight:700;font-size:18px;line-height:1.3;margin-bottom:6px;overflow-wrap:break-word;">' + esc(cfg.avaliacoes[k].aliases[0]) + '</div>'
      + '<span data-psi-av-situacao="' + k + '" style="' + CHIP + 'padding:3px 9px;font-size:12px;">Verificando…</span></div>'
      + '<div style="flex:0 1 auto;min-width:0;color:' + TINTA + ';font-weight:700;font-size:15px;"><span data-psi-av-datas="' + k + '">Datas calculadas a partir das datas do curso</span></div></div></li>';
  }).join('');
  const data = (rotulo, attr) => '<div style="flex:1 1 100px;min-width:0;"><div style="font-size:13px;color:#33443c;">' + rotulo + '</div><strong ' + attr + ' style="font-size:16px;">…</strong></div>';
  const cartoes = ordem.map((k, i) => '<div' + oculta(k) + ' data-psi-av-card="' + k + '" data-psi-av-anim="' + Math.min(i + 1, 8) + '" data-psi-av-hover style="' + (cfg.avaliacoes[k].final ? 'display:none;' : '') + 'background:#f3f4f6;color:' + TINTA + ';border-radius:12px;padding:16px;box-sizing:border-box;border:1px solid #b9ccc3;min-width:0;">'
    + '<span data-psi-av-card-status style="' + CHIP + 'padding:5px 10px;font-size:12px;">Verificando…</span>'
    + '<div style="font-family:' + TITULO + ';font-size:19px;font-weight:700;line-height:1.3;margin:12px 0 2px;overflow-wrap:break-word;">' + esc(cfg.avaliacoes[k].aliases[0]) + '</div>'
    + '<div style="font-size:13px;color:#33443c;margin-bottom:12px;">' + grupo + '</div>'
    + '<div style="display:flex;flex-wrap:wrap;gap:10px;border-top:1px solid rgba(18,38,31,.16);padding-top:12px;">' + data('Início', 'data-psi-av-card-inicio') + data('Encerramento', 'data-psi-av-card-fim') + '</div>'
    + '<div data-psi-av-card-timer aria-live="off" style="margin-top:12px;font-family:' + TITULO + ';font-size:22px;font-weight:700;line-height:1.3;">&nbsp;</div></div>').join('');
  const btnVer = '<div style="padding:18px 0 0 46px;"><button type="button" data-psi-av-ver="prazos" data-psi-av-btn aria-expanded="false" style="' + BTN_PRIMARIO + '">Ver prazos com contagem regressiva</button></div>';
  const btnVoltar = '<button type="button" data-psi-av-ver="banner" data-psi-av-btn style="' + BTN_SECUNDARIO + '">Voltar ao banner</button>';
  const corpo = '<div data-psi-av-vista="banner">'
    + (bv ? h3('Calendário Avaliativo', 'margin-bottom:4px;') + paragrafo(sub, 'margin-bottom:18px;') : '')
    + '<div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start;">'
    + '<div data-psi-av-anim="1" style="flex:1 1 300px;min-width:0;"><ol style="list-style:none;margin:0;padding:0;">' + passos + '</ol>' + btnVer + '</div>'
    + '</div></div>'
    + '<div data-psi-av-vista="prazos" style="display:none;">'
    + '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:18px;"><div style="flex:1 1 240px;min-width:0;">'
    + h3('Prazos das avaliações', 'margin-bottom:4px;') + paragrafo('Situação e contagem regressiva de cada avaliação.') + '</div><div>' + btnVoltar + '</div></div>'
    + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;">' + cartoes + '</div></div>';
  return moldura(ctx, dados, { classes: 'psi-av-calendario', atributos: 'data-psi-av-cal', capa, corpo, rodape, marca });
}

// Banner de cada avaliação.
// Aviso da média mínima: o único elemento âmbar da página. Todo número e texto vem dos dados.
function avisoMedia(a) {
  if (!a) return '';
  const COR = '#2b1d00', BARRA = '#8a5300';
  const numero = a.numero || a.legenda ? '<div style="flex:0 0 auto;">'
    + (a.numero ? '<div aria-hidden="true" style="font-family:' + TITULO + ';font-size:clamp(52px,12vw,68px);font-weight:700;line-height:1;">' + esc(a.numero) + '</div>' : '')
    + (a.legenda ? '<div aria-hidden="true" style="font-size:14px;font-weight:700;">' + esc(a.legenda) + '</div>' : '') + '</div>' : '';
  const faixas = (a.faixas || []).map((f, n) => '<li style="flex:1 1 220px;box-sizing:border-box;margin:0;padding:10px 14px;border:2px solid ' + (n ? BARRA : MATA) + ';border-radius:8px;background:' + (n ? '#ffffff' : MATA) + ';color:' + (n ? COR : '#ffffff') + ';font-size:16px;line-height:1.35;"><strong>' + esc(f.faixa) + ':</strong> ' + esc(f.resultado) + '</li>').join('');
  return '<div data-psi-av-bloco="aviso-media" data-psi-av-anim="2" role="note" style="box-sizing:border-box;width:100%;margin:12px 0 0;padding:18px clamp(14px,3vw,24px);background:#fff4d6;border-left:8px solid ' + BARRA + ';border-radius:12px;color:' + COR + ';">'
    + '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:14px 24px;">' + numero
    + '<p style="flex:1 1 260px;min-width:0;margin:0;font-size:clamp(16px,3.6vw,17px);line-height:1.55;color:' + COR + ';">' + (a.rotulo ? '<strong>' + esc(a.rotulo) + '</strong> ' : '') + rico(a.texto, COR) + '</p></div>'
    + (faixas ? '<ul style="list-style:none;display:flex;flex-wrap:wrap;gap:8px;margin:14px 0 0;padding:0;">' + faixas + '</ul>' : '') + '</div>';
}

// Ordem única: capa (título) > faixa de estado > (aviso de encerrado) > introdução > blocos (aviso de média após o cálculo) > crédito.
function bannerAvaliacao(k, cfg, dados, ctx, marca, rodape) {
  const a = cfg.avaliacoes[k], c = (dados.conteudo && dados.conteudo[k]) || {};
  const faixa = '<div data-psi-av-card="' + k + '" data-psi-av-card-sem-fundo data-psi-av-vivo data-psi-av-anim="1" style="' + PAINEL + 'background:#fff;border-left:6px solid ' + MATA + ';padding:14px 16px;display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;">'
    + '<span data-psi-av-card-status style="' + CHIP + 'flex:0 0 auto;padding:6px 12px;font-size:13px;">Verificando…</span>'
    + '<div style="flex:1 1 220px;min-width:0;"><p data-psi-av-estado aria-live="polite" style="margin:0;color:' + TINTA + ';font-weight:700;font-size:16px;line-height:1.35;">' + esc(c.semData || 'Os prazos são calculados a partir das datas do curso.') + '</p>'
    + '<p data-psi-av-periodo style="display:none;margin:3px 0 0;color:' + SUAVE + ';font-size:14px;line-height:1.35;">Período: <span data-psi-av-datas="' + k + '">calculado a partir das datas do curso</span></p></div>'
    + '<div data-psi-av-card-timer aria-live="off" style="flex:0 0 auto;color:' + ANIL + ';font-family:' + TITULO + ';font-weight:700;font-size:19px;">&nbsp;</div>'
    + '<button type="button" data-psi-av-ir data-psi-av-btn style="' + BTN_PRIMARIO + 'min-height:44px;display:none;">' + esc(c.botaoIr || 'Ir para a atividade') + '</button></div>';
  const enc = c.encerrado || {};
  // Sem texto próprio nos dados, a faixa de estado já diz "Prazo encerrado": não repete em cartão.
  const aviso = !c.encerrado ? '' : '<div data-psi-av-bloco="encerrado" data-psi-av-aviso-encerrado data-psi-av-anim="2" style="display:none;' + PAINEL + 'width:100%;margin:12px 0 0;padding:16px 20px;border-left:6px solid #b71c1c;">'
    + h3(enc.titulo, 'margin-bottom:6px;font-size:20px;')
    + paragrafo(rico(enc.texto || '')) + '</div>';
  const intro = c.introducao ? '<div style="max-width:700px;"><p data-psi-av-anim="2"' + visivelAttr(c.introducaoVisivelEm) + ' style="margin:24px 0 0;color:' + TINTA + ';font-size:clamp(16px,3.6vw,18px);line-height:1.6;">' + rico(c.introducao) + '</p></div>' : '';
  const capa = tituloCapa(c.titulo || a.aliases[0], c.subtitulo, c.subtituloVisivelEm);
  // A explicação da nota vem logo depois do cálculo da média; sem esse bloco, fica depois do estado.
  const blocos = (c.blocos || []).map((b, n) => BLOCOS[b.tipo](b, n + 3));
  const calculo = (c.blocos || []).findIndex(b => b.tipo === 'media');
  if (calculo >= 0) blocos[calculo] += avisoMedia(c.avisoMedia);
  const corpo = faixa + aviso + (calculo < 0 ? avisoMedia(c.avisoMedia) : '') + intro + blocos.join('');
  return moldura(ctx, dados, { classes: '', atributos: 'data-psi-av="' + k + '"', capa, corpo, rodape: c.semScript ? '' : rodape, marca });
}

function fragmentos(cfg, dados, ctx, SCRIPT) {
  const marca = `<span aria-hidden="true" style="font-size:0;line-height:0;">${ctx.MARCA_ZW}</span>`;
  const rodape = SCRIPT ? '\n' + SCRIPT : '';
  const out = [{ arq: '00_calendario', rot: 'Calendário avaliativo · Seção geral', html: calendario(cfg, dados, ctx, marca, rodape) }];
  cfg.ordem.filter(k => cfg.avaliacoes[k].pronta).forEach(k => {
    const a = cfg.avaliacoes[k];
    out.push({ arq: 'avaliacao_' + k.toLowerCase(), rot: `Avaliação ${a.rotulo} · seção "${a.aliases[0]}"`, html: bannerAvaliacao(k, cfg, dados, ctx, marca, rodape) });
  });
  return out;
}

// ---------------------------------------------------------------------------------------------
// Prévia funcional: estado nativo simulado × estado real × estado visual
// ---------------------------------------------------------------------------------------------
function previa(cfg, dados, motorFonte) {
  const rt = JSON.stringify(motor.paraRuntime(cfg)), o = dados.oferta || {};
  const ref = o.inicioReferencia || '', fim = o.terminoReferencia || '';
  const matrizJs = JSON.stringify(MATRIZ.map(([iso, nome, , , eleg]) => [iso, nome, eleg || '']));
  const ficticia = cfg.ordem.some(k => cfg.avaliacoes[k].final && cfg.avaliacoes[k].pronta);
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Prévia funcional · calendário avaliativo</title>
<style>
body{margin:0;padding:24px 16px 64px;background:#EEF2F6;color:#1E242B;font:15px/1.5 ${SANS}}
main{max-width:1100px;margin:0 auto}h1{font-size:24px;margin:0 0 4px}h2{font-size:18px;margin:32px 0 8px}
.aviso{padding:10px 14px;border-left:4px solid #8A6100;background:#FFF8E6;margin:12px 0}
label{display:inline-block;margin:0 16px 8px 0}input,select{font:inherit;padding:4px 6px}
.rola{overflow-x:auto}table{border-collapse:collapse;width:100%;background:#fff;font-size:14px}th,td{padding:7px 10px;border:1px solid #DDE4EB;text-align:left}th{background:#DDE4EB}
.disponivel{background:#E6F4EA}.travado-script,.encerrado-script{background:#FFF1D6}.bloqueio-nativo,.oculto{background:#EDEDED}.indeterminado{background:#FDE2E2}
code{background:#E2E8F0;padding:0 4px;border-radius:3px}
</style></head><body><main>
<h1>Prévia funcional · calendário avaliativo</h1>
<p>Simulador de datas (não mostra os banners). Usa o <strong>mesmo motor</strong> do runtime e do gerador (<code>psi-calendario-motor.js</code>).</p>
<div class="aviso">Isto simula datas no navegador. Não prova a configuração do plugin nem o bloqueio de realização no servidor (ver <code>guia_configuracao.md</code>).${ficticia ? ' Os critérios da Avaliação Final usados aqui são <strong>os do arquivo de dados</strong>; no exemplo, são fictícios.' : ''}</div>
<p>
<label>Início do curso <input type="date" id="ini" value="${esc(ref.slice(0, 10))}"></label>
<label>Término (exclusivo, 00h00) <input type="date" id="ter" value="${esc(fim.slice(0, 10))}"></label>
<label>Agora (${esc(cfg.timezone)}) <input type="datetime-local" id="ag" step="1"></label>
<label>Elegibilidade da Final <select id="el"><option value="">sem evidência</option><option value="elegivel">elegível</option><option value="nao_elegivel">não elegível</option><option value="nota_pendente">nota pendente</option></select></label>
</p>
<h2>Estado por avaliação</h2>
<div class="rola"><table id="tab"><thead><tr><th>Avaliação</th><th>Janela real</th><th>Janela nativa (plugin)</th><th>Estado nativo simulado</th><th>Estado real do calendário</th><th>Estado visual produzido</th></tr></thead><tbody></tbody></table></div>
<h2>Matriz de homologação</h2>
<div class="rola"><table id="mat"><thead><tr><th>Instante</th><th>Cenário</th>${cfg.ordem.map(k => `<th>${k}</th>`).join('')}</tr></thead><tbody></tbody></table></div>
</main>
<script>${motorFonte}</script>
<script>
(function () {
  var M = window.PsiCalendario, norma = M.normalizar(${rt}), C = norma.cfg, TZ = C.timezone, MATRIZ = ${matrizJs};
  var VISUAL = { 'disponivel': 'Aberta', 'travado-script': 'Travada pelo script', 'encerrado-script': 'Encerrada pelo script', 'bloqueio-nativo': 'Bloqueada também pelo plugin', 'oculto': 'Oculta', 'indeterminado': 'Sem confirmação' };
  function $(s) { return document.querySelector(s); }
  function agoraPadrao() { var p = M.partes(Date.now(), TZ), z = function (n) { return (n < 10 ? '0' : '') + n; }; return p.a + '-' + z(p.m) + '-' + z(p.d) + 'T' + z(p.h) + ':' + z(p.mi) + ':' + z(p.s); }
  $('#ag').value = '${ref ? ref.slice(0, 10) + 'T12:00:00' : ''}' || agoraPadrao();
  function f(ms) { return ms == null ? '—' : M.formatar(ms, TZ, true); }
  function desenhar() {
    var base = { inicio: M.lerIso($('#ini').value, TZ), termino: M.lerIso($('#ter').value, TZ) }, ag = M.lerIso($('#ag').value, TZ), el = $('#el').value || undefined;
    var tb = $('#tab tbody'), h = '', m = '', problema = M.validarBase(base) || (ag == null ? 'informe o instante' : null);
    if (problema) { tb.innerHTML = '<tr><td colspan="6">Calendário não confirmado: ' + problema + '.</td></tr>'; $('#mat tbody').innerHTML = ''; return; }
    var js = M.calcular(C, base);
    C.ordem.forEach(function (k) {
      var j = js[k], e = M.estado(j, ag, el);
      h += '<tr><td>' + k + (j.pronta ? '' : ' (pendente)') + '</td><td>' + f(j.realInicio) + ' → ' + f(j.realFim) + '</td><td>' + (j.nativoInicio == null ? 'sem restrição de abertura' : f(j.nativoInicio)) + ' → ' + f(j.nativoFim) + '</td>'
        + '<td>' + (e.nativoAberto ? 'Aberto pelo tempo' : 'Restrito pelo tempo') + '</td><td>' + e.real + '</td><td class="' + e.visual + '">' + VISUAL[e.visual] + '</td></tr>';
    });
    tb.innerHTML = h;
    MATRIZ.forEach(function (x) {
      var t = M.lerIso(x[0], TZ);
      m += '<tr><td>' + x[0].replace('T', ' ') + '</td><td>' + x[1] + '</td>' + C.ordem.map(function (k) { var e = M.estado(js[k], t, x[2] || undefined); return '<td class="' + e.visual + '">' + e.real + '<br><small>' + VISUAL[e.visual] + '</small></td>'; }).join('') + '</tr>';
    });
    $('#mat tbody').innerHTML = m;
  }
  ['#ini', '#ter', '#ag', '#el'].forEach(function (s) { $(s).addEventListener('input', desenhar); });
  desenhar();
})();
</script></body></html>
`;
}

// ---------------------------------------------------------------------------------------------
function executar(ctx) {
  const { dados, arg, RAIZ, ARQ_DADOS, SEM_JS, ASSINATURA, LICENCA_CFG, LICENCAS } = ctx;
  const r = motor.normalizar(dados);
  if (r.erros.length) {
    console.error(`Configuração do calendário avaliativo inválida (${path.relative(RAIZ, ARQ_DADOS)}):`);
    r.erros.forEach(e => console.error('  ERRO  ' + e));
    process.exit(1);
  }
  const cfg = r.cfg;
  const errosConteudo = validarBoasVindas(dados).concat(validarConteudo(dados, cfg));
  if (errosConteudo.length) {
    console.error(`Conteúdo dos banners inválido (${path.relative(RAIZ, ARQ_DADOS)}):`);
    errosConteudo.forEach(e => console.error('  ERRO  ' + e));
    process.exit(1);
  }
  r.avisos.forEach(a => console.warn('  AVISO ' + a));
  if (dados.boasVindas === undefined) console.warn('  AVISO sem "boasVindas" nos dados: o banner principal sai sem a mensagem de boas-vindas');
  dados.__arquivo = path.relative(RAIZ, ARQ_DADOS).replace(/\\/g, '/');

  const motorFonte = fonte(path.join(__dirname, 'src', 'psi-calendario-motor.js'));
  const RUNTIME = fonte(path.join(__dirname, 'src', 'psi-licenca.js'), '__PSI_LICENCA__', LICENCA_CFG)
    + '\n' + motorFonte
    + '\n' + fonte(path.join(__dirname, 'src', 'psi-avaliacoes.js'), '__PSI_AVAL__', motor.paraRuntime(cfg));
  const SCRIPT = SEM_JS ? '' : `<script>new Function(decodeURIComponent(escape(atob("${Buffer.from(RUNTIME, 'utf8').toString('base64')}"))))();</script>`;

  const saida = arg('saida') ? path.resolve(arg('saida')) : path.join(__dirname, 'saida', 'avaliativo');
  const arqPreview = arg('preview') ? path.resolve(arg('preview')) : path.join(__dirname, 'preview-avaliativo.html');
  fs.mkdirSync(saida, { recursive: true });
  // Fragmento de avaliação pendente gerado antes não pode sobrar na saída para ser colado.
  cfg.ordem.filter(k => !cfg.avaliacoes[k].pronta).forEach(k => fs.rmSync(path.join(saida, 'avaliacao_' + k.toLowerCase() + '.html'), { force: true }));

  const itens = fragmentos(cfg, dados, ctx, SCRIPT);
  itens.forEach(it => fs.writeFileSync(path.join(saida, it.arq + '.html'),
    `<!-- ${it.rot.replace(/--+/g, '–')} · Colar no editor HTML (modo código) da descrição da seção · ${ASSINATURA} -->\n${it.html}\n`, 'utf8'));
  fs.writeFileSync(path.join(saida, 'guia_configuracao.md'), guia(cfg, dados), 'utf8');
  fs.writeFileSync(path.join(saida, 'matriz_homologacao.md'), matriz(cfg, dados), 'utf8');
  fs.writeFileSync(path.join(saida, '_runtime_moodle.html'),
    `<!-- PsiAvaliacoes · runtime único para o HTML adicional do site (Antes de fechar BODY). Só age onde houver [data-psi-av]. · ${ASSINATURA} -->\n${SCRIPT}\n`, 'utf8');
  fs.mkdirSync(path.dirname(arqPreview), { recursive: true });
  fs.writeFileSync(arqPreview, previa(cfg, dados, motorFonte), 'utf8');

  console.log(`Calendário avaliativo: ${itens.length} fragmentos, guia e matriz gerados em ${saida}${SEM_JS ? ' (sem JS)' : ''}`);
  if (LICENCAS.invalidos.length) console.warn(`ATENÇÃO: licença inválida para ${LICENCAS.invalidos.join(', ')} (emita de novo com banners/licenca.js)`);
  if (Object.keys(LICENCAS.validos).length) console.log(`Licença conferida para: ${Object.keys(LICENCAS.validos).join(', ')}`);
  if (Object.keys(LICENCAS.demo).length) console.log(`Licença de demonstração para: ${Object.keys(LICENCAS.demo).join(', ')} (banners com a faixa "Demonstração")`);
  if (!Object.keys(LICENCAS.validos).length && !Object.keys(LICENCAS.demo).length && !SEM_JS) console.warn('ATENÇÃO: nenhuma licença válida em dados.licenca. Fora de file: e localhost estes banners mostram "Uso não autorizado" e o script fica desativado (ver doc/LICENCIAMENTO.md).');
}

module.exports = { executar, MATRIZ, guia, matriz };
