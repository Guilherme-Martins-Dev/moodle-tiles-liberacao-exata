# Guia de configuração no Moodle · calendário avaliativo

Gerado por `node banners/gerar.js` a partir de `banners/dados.avaliativo.exemplo.json`. **Isto é uma instrução de configuração**: o gerador não altera o Moodle, e nada aqui prova que o plugin foi configurado. Confira cada item no AVA.

- Referências: **início** (`course.startdate`) e **término** (`course.enddate`), independentes, no fuso `America/Fortaleza`.
- O término é um instante **exclusivo**: para o último dia valer inteiro, o curso deve terminar às 00h00 do dia seguinte. Se a sala terminar às 00h00 do próprio último dia, esse dia fica de fora. Confira a convenção da instituição.
- Datas de conferência: **04/01/2027 00:00** a **01/04/2027 00:00** (`oferta.inicioReferencia` e `terminoReferencia`). No AVA valem as datas do próprio curso; o número de dias abaixo muda se elas mudarem.

## 1. Restrições nas seções avaliativas

Em cada seção: **Adicionar restrição**, num único conjunto com **E**, preservando condições já existentes. Confirme na versão instalada que "após a data de conclusão do curso" lê `course.enddate` (e não a conclusão individual do aluno).

| Avaliação | Abertura | Encerramento | Folga de abertura | Folga de encerramento |
|---|---|---|---:|---:|
| NP1 | **sem restrição relativa de abertura** | não deve: 1 dia após a data de conclusão do curso | sem limite inferior | 1 dia |
| NP2 | deve: 31 dias depois da data de início do curso | não deve: 1 dia após a data de conclusão do curso | nenhuma | 1 dia |
| Final (Recuperação de Nota) (FINAL) | deve: 1 dia antes da data de término do curso **E** Data exata a partir do término do curso **E** Nota | não deve: 3 dias após a data de conclusão do curso | 1 dia | nenhuma |

| Avaliação | Abre (real) | Encerra (real, exclusivo) | Abertura pelo plugin | Encerramento pelo plugin |
|---|---|---|---|---|
| NP1 | 04/01/2027 00:00 | 01/04/2027 00:00 | sem restrição | 02/04/2027 00:00 |
| NP2 | 04/02/2027 00:00 | 01/04/2027 00:00 | 04/02/2027 00:00 | 02/04/2027 00:00 |
| Final (Recuperação de Nota) (FINAL) | 01/04/2027 00:00 | 04/04/2027 00:00 | 31/03/2027 00:00 | 04/04/2027 00:00 |

- **NP1:** não crie nenhuma condição de abertura (nem "1 minuto antes", nem "0 após o início"). O plugin não impede o acesso antes do início: se a sala estiver acessível antes, o bloqueio de verdade é a data nativa de cada atividade (seção 3).
- **NP2:** olho fechado na condição de abertura. Alternativas: 1 mês (só se a unidade e a semântica forem confirmadas, `"aberturaNativa": "meses"`), o número exato de dias desta oferta (`"exata"`) ou 28 dias com folga inicial declarada (`"conservadora"`).
- **Final:** olho fechado na data e na Nota. Na restrição **Nota**, use o item da média regular (sem a própria Final), mínimo inclusivo e máximo exclusivo em percentual. Não habilite enquanto houver pendência.
- Se o plugin aceitar 0 após o término, teste no segundo exato e informe `"zeroSuportado": true`. Se só houver "antes da data de término" sem 0, use a condição de Data exata (`"aposTermino": false`). Nunca negue "1 dia antes do término": fecharia um dia cedo.

## 2. Atividades Questionário (quiz) e Tarefa (assign)

Repita as mesmas condições **em cada atividade** dos tipos quiz e assign das seções avaliativas (NP1 também sem abertura relativa). É redundância para auditoria e cópia: não elimina a folga.

## 3. Bloqueio efetivo da realização (datas nativas exatas)

**O script da sala é controle na interface.** Ele não roda em `/mod/quiz/` nem em `/mod/assign/`; quem abre o link direto ou desliga o JavaScript não é barrado por ele. Só as datas nativas de cada atividade valem no servidor:

| Avaliação | Questionário: abrir | Questionário: fechar | Tarefa: permitir envios a partir de | Tarefa: data de entrega | Tarefa: data limite (cut-off) |
|---|---|---|---|---|---|
| NP1 | 04/01/2027 00:00 | 01/04/2027 00:00 | 04/01/2027 00:00 | 01/04/2027 00:00 | 01/04/2027 00:00 |
| NP2 | 04/02/2027 00:00 | 01/04/2027 00:00 | 04/02/2027 00:00 | 01/04/2027 00:00 | 01/04/2027 00:00 |
| Final (Recuperação de Nota) (FINAL) | 01/04/2027 00:00 | 04/04/2027 00:00 | 01/04/2027 00:00 | 04/04/2027 00:00 | 04/04/2027 00:00 |

- **Questionário:** defina o que acontece com tentativas em andamento no fechamento ("Quando o tempo acabar") e teste com um aluno de teste.
- **Tarefa:** a *data de entrega* sozinha não impede envio atrasado; é a *data limite* (cut-off) que bloqueia.
- Exceções por usuário/grupo, notas, tentativas e envios existentes não são tocados.
- **Backup/restauração e duplicação:** datas nativas são **absolutas** e o item da restrição de Nota pode mudar de id; confira tudo em cada cópia.
- Confirme que a matrícula e o acesso à sala continuam ativos durante a recuperação, depois do término do curso.

## 4. Banners e instalação

1. Cole `00_calendario.html` na descrição da seção **Geral** (modo código; confira se o `<script>` final continua lá depois de salvar).
2. Em cada seção avaliativa, cole o `avaliacao_<chave>.html` e **nomeie a seção** com um dos aliases: NP1 → "Avaliação NP1" ou "Avaliação NP1 (Questionários)"; NP2 → "Avaliação NP2"; FINAL → "Avaliação Final" ou "Avaliação Final (Recuperação de Nota)".
3. Segunda chamada, NP2 excepcional e lançamento de notas não são do calendário (nada é excluído do curso).
4. Se o editor remover o `<script>`, use `_runtime_moodle.html` uma vez em Administração do site › Aparência › HTML adicional (depende de autorização).
5. Valide com um aluno de teste e `?psiDebug=1` ou `window.PsiAvaliacoes.diagnostico()`: confira de onde vieram as datas do curso.

## 5. O que este guia não garante

- Que o plugin tenha sido configurado.
- Que o serviço do Moodle que informa início e término esteja liberado para o aluno: valide no AVA. Sem fonte confiável, o runtime mostra "Não foi possível confirmar os prazos" e mantém só o controle nativo.
- Que o bloqueio de realização seja do servidor: só as datas nativas da seção 3 são. Não considere homologado para produção sem testar acesso direto, tentativa e envio no limite.
