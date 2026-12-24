# moodle-tiles-liberacao-exata

Banners animados e um script de sala para **Moodle 3.11 com o formato Tiles**. O script libera cada seção do curso **no dia exato** (matrícula + N dias), mesmo quando o plugin de restrição não aceita esse número de dias.

Tudo funciona a partir da **descrição das seções**: sem plugin novo, sem acesso de administrador e sem ids fixos. Por isso a mesma sala pode ser copiada para quantas turmas forem necessárias.

![Prévia dos banners de exemplo](exemplo/preview.png)

![Banner de disciplina](exemplo/disciplina.png)

> Os banners das imagens são gerados a partir de [`banners/dados.exemplo.json`](banners/dados.exemplo.json), com instituição, curso e textos fictícios. A licença desse arquivo é de demonstração.

---

## Por que existe

O plugin **Data relativa** (`availability_relativedate`) libera uma seção "N dias após a matrícula", mas o campo do número tem um limite. Acima dele, só dá para usar semanas, e o resultado nunca cai no dia certo.

| Liberação desejada | No plugin | O servidor libera |
|---|---|---|
| 20 dias | 20 dias | no dia 20 ✔ |
| 80 dias | 11 semanas | no dia 77 (3 dias antes) |
| 160 dias | 22 semanas | no dia 154 (6 dias antes) |

O projeto configura o plugin com semanas **arredondadas para baixo**, para que o servidor nunca libere depois do dia certo. Depois, um script embutido nos próprios banners **segura a seção até o dia exato**, com a mesma aparência da restrição nativa.

## Funcionalidades

**Banners**
- Fragmentos HTML com estilos inline e animações (canvas e SVG), prontos para colar na descrição das seções.
- O runtime vai empacotado em base64, para que os filtros de texto do Moodle (URLs, emoticons, glossário) e o editor não alterem o código.
- Sem JavaScript, o banner continua completo, só estático.

**Script da sala** (`psi-sala.js`)
- **Data de matrícula por aluno:** lida do tooltip do tile restrito (o Moodle calcula a data por usuário) e guardada em cache por curso + usuário.
- **Tile na folga:** fica travado com a mesma marcação do tile restrito do Tiles (pílula "Libera dd/mm/aaaa", cadeado e tooltip "Restrito · Disponível se: De …" com dia e hora).
- **Seção aberta por link:** a própria seção se trava. As atividades ficam ocultas até a data ser conferida; sem cache, o script consulta a página inicial do curso.
- **Navegação:** setas, links e o menu "Ir para" que apontam para uma seção travada levam à seção **Pesquisa de Satisfação** (ou à última disciplina liberada).
- **Menu lateral:** a disciplina travada não aparece até o dia exato.
- **Salas replicáveis:** nada de cmid ou id fixo; o script reconhece as seções pelo nome.
- **Diagnóstico:** `?psiDebug=1` mostra os cálculos no console. Na prévia local, `&psiAgora=AAAA-MM-DD` simula a data.

**Autoria e licença** (`psi-licenca.js`)
- Os banners só funcionam em domínios com licença assinada pelo autor. Sem ela, mostram "Uso não autorizado" e o script se desativa.
- Cada banner traz o crédito do autor.

Detalhes: [doc/SALA_SCRIPT.md](doc/SALA_SCRIPT.md) e [doc/LICENCIAMENTO.md](doc/LICENCIAMENTO.md).

## Novo modo: calendário avaliativo

Além da liberação por matrícula, o repositório tem um segundo modo que abre e encerra **avaliações (NP1, NP2, Final) em datas exatas, iguais para todos os alunos da sala**, a partir das **datas de início e de término do curso** (NP1 do início ao término, NP2 um mês depois, Final após o término para elegíveis), e controla as atividades Questionário e Tarefa dessas seções. Usa o plugin Data relativa para as janelas nativas e o script para compensar as folgas. O modo da matrícula acima continua como padrão e não muda.

```
node banners/gerar.js --dados=banners/dados.avaliativo.exemplo.json --saida=exemplo-avaliativo/saida --preview=exemplo-avaliativo/preview.html
```

Gera os banners, um **guia de configuração** do plugin (condições positivas e negativas, datas reais e nativas, folgas), a matriz de homologação e uma prévia funcional. Falta a homologação no AVA. Atenção: o script é controle na interface; o bloqueio efetivo da realização exige as datas nativas exatas de cada Questionário e Tarefa. Detalhes: [doc/CALENDARIO_AVALIATIVO.md](doc/CALENDARIO_AVALIATIVO.md) e [doc/CONFIGURACAO_AVALIACOES.md](doc/CONFIGURACAO_AVALIACOES.md).

## Estrutura

```
banners/
  gerar.js              gerador dos banners
  licenca.js            emissão e conferência das licenças por domínio
  dados.exemplo.json    dados fictícios (o dados.json real fica fora do git)
  src/psi-banners.js    runtime de animação
  src/psi-sala.js       script da sala (liberação no dia exato)
  src/psi-licenca.js    autoria e conferência da licença do domínio
  src/licenca.pub.json  chave pública das licenças
  avaliativo.js         gerador do modo calendário avaliativo
  dados.avaliativo.exemplo.json  dados fictícios do modo calendário avaliativo
  src/psi-calendario-motor.js    motor de datas, folgas e estados (usado pelo gerador e pelo runtime)
  src/psi-avaliacoes.js          script da sala do calendário avaliativo
  tratar-imagens.ps1    padroniza retratos (arco e medalhão)
exemplo/                banners e prévia gerados a partir dos dados de exemplo
exemplo-avaliativo/     saída e prévia do modo calendário avaliativo (dados fictícios)
testes/                 testes automatizados (jsdom)
doc/
  SALA_SCRIPT.md        funcionamento, instalação e diagnóstico
  LICENCIAMENTO.md      autoria, licença por domínio e uso não autorizado
  CALENDARIO_AVALIATIVO.md   modo calendário avaliativo: arquitetura, estados, limites, homologação
  CONFIGURACAO_AVALIACOES.md configuração das avaliações no Moodle, passo a passo
  HISTORICO.md          versões, falhas encontradas e como foram resolvidas
img/                    pastas para logo, retratos e temas (as imagens não são versionadas)
```

## Como usar

**Pré-requisito:** Node.js 18 ou superior.

1. Copie `banners/dados.exemplo.json` para `banners/dados.json` e preencha com o seu curso:
   - marca (nome e logo);
   - `licenca` (a licença do domínio do seu Moodle, emitida pelo autor; veja [doc/LICENCIAMENTO.md](doc/LICENCIAMENTO.md));
   - disciplinas, com os dias de liberação;
   - seções especiais (apresentação, encontro ao vivo, prática e pesquisa; na pesquisa, `avaliados` lista o que o aluno avalia e `fecho` é a mensagem final);
   - agenda do encontro ao vivo;
   - `divisores` (cabeçalhos dos blocos de cada disciplina) e `atividades` (sigla do curso e modelo do nome dos questionários).
2. (Opcional) Coloque as fotos em `img/psicanalistas/` e `img/temas/` e rode `banners/tratar-imagens.ps1`. Sem foto, o banner usa um monograma.
3. Gere os banners:

   ```
   node banners/gerar.js
   ```

   A saída fica em `banners/saida/` (um arquivo por seção) e a prévia em `banners/preview.html`. Os divisores ficam em `banners/saida/divisores/` e os nomes dos questionários em `banners/saida/nomes_questionarios.md`.

Para gerar o exemplo:

```
node banners/gerar.js --dados=banners/dados.exemplo.json --saida=exemplo/saida --preview=exemplo/preview.html
```

## Instalação no Moodle

1. **Banners:** em cada seção, abra **Editar seção** e, na descrição, use o editor HTML em modo código para colar o arquivo correspondente de `banners/saida/`. O banner principal vai na seção Geral. Depois de salvar, confira se o `<script>` final continua lá.
2. **Restrição:** em cada seção, use **Data relativa** após a data de inscrição do usuário. Use dias até o limite do campo (`MAX_DIAS` em `gerar.js`) e, acima dele, semanas arredondadas para baixo. A tabela completa está em [doc/SALA_SCRIPT.md](doc/SALA_SCRIPT.md).
3. **Pesquisa de Satisfação:** crie uma seção com esse nome e cole o banner `E_pesquisa`.
4. **Divisores:** em cada disciplina, crie dois **Rótulos** e cole `<disciplina>_material.html` acima das unidades e `<disciplina>_questionario.html` acima do questionário.
5. **Questionários:** use o nome e o número de identificação de `nomes_questionarios.md` (`Questionário 07 · <título>` e `SIGLA-D07-QST`).
6. **Validação:** entre com um aluno de teste e use `?psiDebug=1`.

## Testes

```
cd testes
npm install
npm test
```

O `npm test` gera os exemplos e roda as duas suítes: a do modo da matrícula, com 49 verificações (50 na máquina do autor, que tem a chave para testar a licença plena), e a do calendário avaliativo, com 224 (motor, gerador e runtime em jsdom). Na primeira:
- trava dos tiles e data exata;
- seção aberta por link, com e sem cache;
- navegação desviada para a Pesquisa e menu lateral;
- quadro de animação com tempo negativo, que reproduz uma falha corrigida na v6 do runtime;
- autoria e licença: licença de demonstração, domínio sem licença e assinatura adulterada;
- data simulada pela URL ignorada fora do ambiente local.

## Limitações conhecidas

- O link direto de uma **atividade** (`mod/…/view.php`) não carrega o banner da seção. Por isso, nos dias de folga (no máximo 6), a atividade abre. Fechar esse caso exige o script no HTML adicional do site ou outra condição na restrição.
- A trava do dia exato roda no navegador do aluno. Com o JavaScript desligado ou o armazenamento local alterado, vale só a restrição do servidor (até 6 dias antes).
- Feito e testado no Moodle 3.11 com o formato Tiles. Outras versões podem usar outra marcação; os seletores ficam no topo de `psi-sala.js`.

## Histórico

As versões, as falhas encontradas e as decisões tomadas estão em [doc/HISTORICO.md](doc/HISTORICO.md).

## Autor

Desenvolvido por **Guilherme Martins** ([@Guilherme-Martins-Dev](https://github.com/Guilherme-Martins-Dev)).

## Licença

Copyright (c) 2026 Guilherme Martins. Todos os direitos reservados. O código pode ser visualizado, mas não pode ser usado, copiado, modificado ou distribuído sem autorização por escrito. Veja [LICENSE](LICENSE).

O uso é autorizado por domínio, com uma licença assinada pelo autor. Em um domínio sem licença, os banners mostram "Uso não autorizado" com o nome do autor e o script deixa de funcionar. Também é proibido remover os avisos de autoria, o crédito e a verificação de licença. Para pedir autorização, abra uma issue. Detalhes em [doc/LICENCIAMENTO.md](doc/LICENCIAMENTO.md).

---

### English summary

Animated section banners and a room script for **Moodle 3.11 with the Tiles course format**. The script releases each section on the **exact day** (enrolment + N days), working around the field limit of the *Relative date* availability plugin.

The server is configured in whole weeks, rounded down, and the script holds the section until the exact date. It reproduces the native restricted-tile look, locks sections opened by direct link, redirects navigation and hides locked sections from the side menu.

No plugins, no admin access and no hard-coded ids are needed, so the course can be duplicated freely. Example data is fictitious.

Copyright (c) 2026 Guilherme Martins. All rights reserved: the code is published for viewing only (see [LICENSE](LICENSE)). The banners only work on domains holding a licence signed by the author; elsewhere they show an "unauthorised use" notice and the script switches itself off.
