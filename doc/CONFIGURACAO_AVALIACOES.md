# Configuração do calendário avaliativo

A instrução exata de cada oferta é gerada em `guia_configuracao.md`. Aqui estão os campos do JSON.

## `calendario`

| Campo | Valor | Efeito |
|---|---|---|
| `timezone` | `America/Fortaleza` | fuso da instituição |
| `limiteDiasPlugin` | `59` | acima disso o plugin usa semanas |
| `plugin.zeroSuportado` | `true`, `false` ou `null` | com `true`, sem folga no término |
| `plugin.menorUnidade` | `"minutos"`, `"horas"`, `"dias"` ou `null` | sem confirmação usa 1 dia, que nunca fecha cedo |
| `plugin.aposTermino` | `true` | `false`: encerrar por Data exata |
| `inicioExplicito`, `terminoExplicito` | data ou ausente | último recurso, por sala |

## `avaliacoes`

- NP1: `inicio {tipo: "dias", valor: 0}`, `aberturaRelativaPlugin: false`, `encerramento: "course.enddate"`.
- NP2: `inicio {tipo: "meses_civis", valor: 1}`, `aberturaNativa`: `"exata"` (dias da oferta, padrão), `"meses"` (se a unidade for confirmada) ou `"conservadora"` (28 dias), e `ocultarAntesDaAbertura: true`.
- Final: `inicio: "course.enddate"`, `duracaoDias` (ou `semEncerramento: true`, sem data de fim), `elegibilidade` com `fonte: "restricao_nativa_nota"`, `itemNota`, `minimoPercentualInclusivo`, `maximoPercentualExclusivo`, `criterioConsolidacao`, `criterioConfirmado`.

Enquanto qualquer campo da Final for `null` ou `criterioConfirmado` for `false`, a Final não é gerada nem aparece no calendário, e o guia lista o que falta.

## `oferta`

`inicioReferencia` e `terminoReferencia` servem ao guia, à matriz e à prévia. No AVA valem as datas do curso.

## Datas nativas das atividades

O script não roda em `/mod/quiz/` nem em `/mod/assign/`. Só abrir/fechar do Questionário e início/data limite da Tarefa bloqueiam no servidor. São datas absolutas: refaça em cada cópia da sala.
