# Calendário avaliativo (modo `calendario_avaliativo`, especificação v1.3)

Prazos iguais para todos os alunos da sala, a partir de `course.startdate` e `course.enddate`. O modo da matrícula (`psi-sala.js`) não muda e continua sendo o padrão para configurações sem `"modo"`.

## Regras

| Avaliação | Abre | Encerra (exclusivo) | Interface antes de abrir |
|---|---|---|---|
| NP1 | início do curso | término do curso | travada, sem condição de abertura no plugin |
| NP2 | 1 mês civil após o início | término do curso | oculta |
| Final | término do curso, se elegível | término + duração aprovada | oculta até cumprir prazo e elegibilidade |

- O término é um instante exclusivo. Para 31/03 valer inteiro, o curso termina em 01/04 às 00h00. O script não soma um dia sozinho.
- Mês civil limita ao último dia do mês de destino (31/01 vira 28 ou 29/02). **Interpretação provisória:** a alternativa de 30 dias corridos daria 03/02 na oferta de referência.
- A Final só conta como disponível se o Moodle a entrega sem restrição ao aluno. O script não lê notas. Seção ausente do DOM não é prova de nada e não é recriada.
- Segunda chamada, NP2 excepcional e lançamento de notas ficam fora. Nada é excluído do curso.

## De onde vêm as datas

Na ordem:

1. Serviço AJAX `core_course_get_enrolled_courses_by_timeline_classification` (o mesmo do painel "Meus cursos"), que devolve `startdate` e `enddate` do próprio aluno. **A validar no AVA.** Não funciona para quem não está matriculado.
2. Restrições nativas da página e da página do curso: término pelo "Até" de NP1/NP2, início pelo "De" da NP2. Cobre poucos momentos, porque a NP1 não tem condição de abertura e o Moodle só mostra o texto de condições não cumpridas.
3. Cache de 6 h, por curso e versão da configuração, só com as duas datas.
4. `calendario.inicioExplicito` e `terminoExplicito`, só se informados.

Sem fonte, com término ausente ou anterior ao início: "Não foi possível confirmar os prazos", nada é travado nem ocultado, vale a disponibilidade nativa. `PsiAvaliacoes.diagnostico().curso.origem` mostra a fonte usada.

## Estados

`verificando`, `aguardando`, `disponivel`, `encerrado`, `indeterminado`, `nao_elegivel`, `nota_pendente`. O Moodle não informa ao script por que restringiu, então no AVA aparece `nao_elegivel`; `nota_pendente` existe no motor e na prévia.

## Comandos

```
node banners/gerar.js --dados=banners/dados.avaliativo.exemplo.json --saida=exemplo-avaliativo/saida --preview=exemplo-avaliativo/preview.html
node banners/gerar.js --dados=banners/dados.avaliativo.json
node testes/simulacao.js
cd testes && npm test
```

## Limites

Controle na interface, no navegador. Não impede acesso direto a `/mod/quiz` ou `/mod/assign`, nem funciona sem JavaScript. O relógio é o do computador do aluno. Professor fora do modo de edição é tratado como aluno.

## Homologação no AVA (pendências)

1. O serviço de cursos responde ao perfil de aluno e traz `enddate`, inclusive após o término.
2. "Após a data de conclusão do curso" lê `course.enddate`, e não a conclusão individual.
3. Unidades do seletor, se aceita 0 e como trata a igualdade no limite.
4. Matrícula e acesso continuam ativos durante a recuperação.
5. Restrição de Nota na seção e nas atividades; média consolidada contra parcial.
6. Acesso direto, tentativa e envio no limite, com aluno de teste.
7. Editor preserva os fragmentos; cópia, backup e restauração.

## Decisões acadêmicas pendentes

Faixa de média da Final, escala e arredondamento, item de nota oficial, momento de consolidação, duração da Final e mês civil contra 30 dias. Os textos dos banners atuais citam 7,0, 4,0 a 6,9 e 5,0: confirmar.

## Aviso de média (NP1)

`conteudo.NP1.avisoMedia` gera o aviso âmbar logo depois da faixa de estado: `texto` é obrigatório; `rotulo`, `numero`, `legenda` e `faixas` (cada uma com `faixa` e `resultado`) são opcionais. A primeira faixa sai em verde, as seguintes com borda âmbar. Todo número vem dos dados. Em `grupos`, `atual: true` contorna o grupo da própria página.

## Blocos de conteúdo da sala

`node banners/gerar-blocos.js` grava em `banners/saida/padrao/` os blocos de materiais, questionários (I e II, III e IV), videoaulas e pesquisa (`--saida=` e `--originais=` mudam as pastas). A lista de aulas e os IDs do YouTube são copiados de `<originais>/videoaulas.html`; sem esse arquivo, saem quatro aulas sem vídeo. Os IDs também podem ser editados no script do bloco já colado. Não há modo escuro. Testes em `testes/blocos.test.js`.

Conferir na sala, depois de salvar no editor do Moodle e reabrir: ícones, `role`, botões e script continuam presentes.
