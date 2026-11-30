# Vocabots

**Quatro agentes, um fluxo durável.** Uma pequena empresa abre uma vaga em minutos, do orçamento ao anúncio.

- Demo: https://vocabots.vercel.app (sem login)
- Vídeo (2:36, legendado): https://vocabots.vercel.app/demo.mp4
- Licença: Apache-2.0

Em uma empresa pequena, abrir uma vaga passa por pesquisa de salário, finanças, RH e divulgação, quase sempre à
mão, e o trabalho trava entre uma pessoa e outra. O Vocabots põe quatro agentes num único fluxo que não se perde:
se o processo cai no meio, ele continua do ponto exato, sem refazer nada.

> **Dados sintéticos.** A empresa ("Mercearia Jatobá", fictícia), os salários e o orçamento são inventados e
> gerados por um script com semente fixa (`scripts/generate-data.mjs`). Nenhuma pessoa ou empresa real aparece no
> código, na demo ou no vídeo.

## O que acontece na tela

1. Você preenche o pedido: cargo, senioridade, cidade/UF, modelo de trabalho e teto de orçamento mensal.
2. **Pesquisa** propõe a faixa salarial e notas de demanda, a partir do dataset sintético por cargo, senioridade e UF.
3. **Finanças** confere a faixa com o teto e com o razão da empresa fictícia, mostra o custo mensal (conta
   ilustrativa: salário + encargos + benefícios) e aprova ou ajusta a faixa.
4. **Aprovação humana**: o fluxo para e espera você aprovar a faixa recomendada ou ajustá-la.
5. **RH** escreve a descrição da vaga e cinco perguntas de triagem, e passa o texto por uma checagem de linguagem
   inclusiva baseada em regras.
6. **Growth** escreve o anúncio para LinkedIn, WhatsApp e post curto, cada um dentro do seu limite de caracteres.
7. O **pacote final** baixa em Markdown e em JSON.

Os botões do cabeçalho mostram a parte durável: **Simular falha** derruba o worker no meio de um passo,
**Retomar** sobe um worker novo que continua do log, **Exportar/Importar** levam o histórico de eventos em JSON
(um log adulterado é recusado). Recarregar a página ou fechar a aba no meio do fluxo também não perde nada.

## Arquitetura

```
 navegador                                                        servidor (opcional)
┌──────────────────────────────────────────────────────────────┐   ┌──────────────────────────┐
│  Tela (React)  ◄── estado = fold(histórico) ──┐              │   │ /api/bot                 │
│      │ iniciar / aprovar / simular falha /    │              │   │  sem chave → modo demo    │
│      │ retomar / exportar / importar          │              │   │  com chave → Claude       │
│      ▼                                         │              │   │  (ferramentas sobre os    │
│  Worker durável ── decide(estado) ─► atividade ─┼─► bot ───────┼──►│   mesmos dados sintéticos)│
│      │   (Pesquisa → Finanças → sinal → RH → Growth)          │   └──────────────────────────┘
│      ▼                                         │              │
│  Histórico de eventos (IndexedDB, só acréscimo, chave [runId, seq])                          │
└──────────────────────────────────────────────────────────────┘
```

- **Histórico de eventos** (`src/engine/events.ts`): `RunStarted`, `StepScheduled`, `StepStarted`, `StepCompleted`,
  `StepFailed`, `TimerFired`, `SignalReceived`, `RunCompleted`, `RunFailed`. Cada transição é gravada antes de valer.
- **Fold** (`src/engine/fold.ts`): o estado é uma função pura do log. Um log impossível (seq com buraco, passo
  concluído duas vezes, sinal sem espera, evento depois do fim) é recusado com `LogCorruptError`.
- **Decisão** (`src/engine/workflow.ts`): função pura `decide(estado, workflow)` que diz a próxima ação. Um worker
  novo decide exatamente o que o anterior decidiria.
- **Worker** (`src/engine/worker.ts`): política de retry com backoff exponencial, chave idempotente por passo
  (`runId/stepId`, a mesma em todas as tentativas), sinal de aprovação, retomada a partir de qualquer prefixo do log
  e controle de concorrência otimista (dois workers no mesmo log: o atrasado perde a escrita e não repete trabalho).
  Um passo que estava "começado" quando o worker caiu vira `StepFailed` com motivo `interrupted` e é tentado de novo.
- **Armazenamento**: nesta demo o log fica **no seu navegador (IndexedDB)**. Não há banco nem fila no servidor.
- **Bots** (`src/bots/`): funções determinísticas sobre o dataset sintético, com saída validada por schema (zod).

Inspirado em execução durável. O projeto não usa Temporal; a próxima seção mostra como portá-lo.

## O que é simulado e o que é real

| Parte | Nesta demo |
|---|---|
| Motor durável (log, fold, retry, idempotência, sinal, retomada) | Real, testado, rodando no navegador |
| Armazenamento | IndexedDB do navegador (não é um servidor) |
| Queda do worker | Simulada pelo botão; o efeito no log é o mesmo de uma queda real |
| Bots, modo demonstração (padrão) | Determinísticos, a partir de templates e dos dados sintéticos |
| Bots, modo `anthropic` | Real se `ANTHROPIC_API_KEY` estiver no servidor; senão, desligado |
| Salários, empresa, orçamento | Sintéticos |
| Custo mensal | Conta ilustrativa (encargos de 36% fixos), não é cálculo trabalhista |
| Checagem de linguagem inclusiva | Regras simples (lista de termos), não um modelo |

### Modo `anthropic` (opcional)

Com `ANTHROPIC_API_KEY` definida no servidor (por exemplo, nas variáveis de ambiente da Vercel), a tela mostra
"Claude ao vivo" e cada bot chama `/api/bot`, que usa o Claude (`claude-opus-5-5`, tool runner do SDK oficial) com
ferramentas sobre os mesmos dados sintéticos (`consultar_salarios`, `custo_mensal`, `salario_maximo_para_teto`,
`consultar_orcamento`). Os números continuam vindo das regras; o Claude escreve os textos. Toda saída passa pelo
mesmo schema do modo demonstração. Há limite por IP (40 por hora) e por dia (400), em memória de cada instância do
servidor (é um freio de custo de melhor esforço). Qualquer erro, recusa ou limite cai para o modo demonstração.
A chave nunca vai para o navegador nem para o repositório.

## Como rodar

Requisitos: Node 20+ e pnpm.

```bash
pnpm install
pnpm dev            # http://localhost:3000
```

```bash
pnpm test           # testes unitários (vitest): motor, bots, dados, rota, cores
pnpm test:e2e       # ponta a ponta (Playwright) contra um servidor local
BASE_URL=https://vocabots.vercel.app pnpm test:e2e   # os mesmos testes contra produção
pnpm data           # regenera data/*.json (sempre idêntico: semente fixa)
pnpm video          # grava o vídeo da demo e queima as legendas (Playwright + ffmpeg)
```

Se o Playwright não tiver o Chromium baixado, use o Chrome instalado: `PW_CHANNEL=chrome pnpm test:e2e`.
`/?atraso=500` encurta a pausa de cada bot no modo demonstração (padrão: 1,4 s).

## Testes

- **Motor** (`src/engine/*.test.ts`): fold e determinismo do replay, retry com backoff e teto, chaves idempotentes,
  dois workers no mesmo log, sinal de aprovação (cedo, duplicado, nome errado), queda no meio do passo, retomada a
  partir de cada prefixo do log, log corrompido recusado, exportação e importação.
- **Bots** (`src/bots/*.test.ts`): toda saída valida no schema numa matriz de cargos, senioridades, UFs e tetos;
  conta de custo com valores exatos; regras de linguagem; limites dos canais; pacote final.
- **Ponta a ponta** (`e2e/vocabots.spec.ts`): fluxo completo, aprovação com ajuste, falha simulada e retomada,
  recarregar no meio e retomar, exportar/importar (e log adulterado recusado), download do pacote, teclado e
  375 px sem rolagem horizontal.

## Portar para Temporal no GKE

A API do motor usa os conceitos do Temporal de propósito, para a migração ser mecânica:

| Vocabots (aqui) | Temporal | Como portar |
|---|---|---|
| `Workflow` (`name`, `steps`) em `src/workflows/abrir-vaga.ts` | Workflow definition | Uma função de workflow que chama as atividades na mesma ordem |
| `ActivityStep.run(ctx)` (bots) | Activity | Cada bot vira uma activity; o corpo é o mesmo |
| `SignalStep` + `worker.signal("aprovacao", payload)` | Signal + `condition()` | `defineSignal("aprovacao")`; o workflow espera com `await condition(...)` |
| `RetryPolicy` (`maximumAttempts`, `initialIntervalMs`, `backoffCoefficient`, `maximumIntervalMs`) | `RetryPolicy` da activity | Mesmos campos, em `proxyActivities({ retry })` |
| `taskQueue` (`"vagas"`) | Task queue | Nome da fila do worker |
| `workflowId` / `runId` | Workflow ID / Run ID | Mesmo significado |
| Histórico (`RunEvent[]`) e `fold` | Event history e replay | O Temporal guarda e reexecuta o histórico; o `fold` deixa de existir no código |
| `StepContext.key` (`runId/stepId`) | Activity ID / chave de idempotência | Repassar como chave de idempotência para efeitos externos |
| `LogStore` (IndexedDB) | Persistência do Temporal Server | Sai do navegador; o servidor do Temporal persiste |
| `Worker.crash()` + `retomar` | Queda de worker + outro worker na fila | O Temporal faz a retomada sozinho |

No GKE, o desenho natural é: o Temporal Server (ou Temporal Cloud), um Deployment de workers Node.js com as
activities dos bots, e a tela chamando uma API fina que inicia workflows e envia o sinal de aprovação. Nada disso
existe neste repositório: aqui tudo roda no navegador.

## Origem do código

- Gerado do zero para este projeto em 30/11/2026. O primeiro commit contém o esqueleto do `create-next-app`
  (Next.js, https://github.com/vercel/next.js/tree/canary/packages/create-next-app) e a licença Apache-2.0; o resto
  foi escrito à mão neste repositório.
- Dependências públicas: Next.js, React, Tailwind CSS, zod, `@anthropic-ai/sdk`, vitest, Playwright.
- Código escrito com ajuda do Claude Code.
