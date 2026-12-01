import { aprovacaoSchema, vagaSchema } from "@/bots/schemas";
import type { StepContext, Workflow } from "@/engine";
import type { Aprovacao, BotOutputs, BotProvider, VagaInput } from "@/lib/contracts";

export const WORKFLOW_ABRIR_VAGA = "abrir-vaga";
export const TASK_QUEUE = "vagas";
export const SINAL_APROVACAO = "aprovacao";
export const PASSO_APROVACAO = "aprovacao";

/** Ordem dos passos do workflow; os quatro bots são atividades, a aprovação é um sinal. */
export const PASSOS = ["pesquisa", "financas", PASSO_APROVACAO, "rh", "growth"] as const;

/**
 * Erros determinísticos: entrada ou saída fora do schema não melhora com nova tentativa.
 * Rede, servidor e queda do worker continuam com retry.
 */
export const ERROS_NAO_REPETIVEIS = ["SaidaInvalidaError", "ZodError"];

const vagaDe = (ctx: StepContext): VagaInput => vagaSchema.parse(ctx.input);
const saida = <K extends keyof BotOutputs>(ctx: StepContext, bot: K) => ctx.results[bot] as BotOutputs[K];

/**
 * Workflow "Abrir uma vaga": Pesquisa → Finanças → aprovação humana → RH → Growth.
 * Cada atividade só lê o que está no histórico (entrada, saídas anteriores, sinal).
 * `pensar` é a pausa de cada atividade, para a tela mostrar o bot trabalhando.
 */
export function criarWorkflowAbrirVaga(provider: BotProvider, pensar: () => Promise<void> = async () => {}): Workflow {
  const atividade = <T>(id: string, executar: (ctx: StepContext) => Promise<T>) => ({
    kind: "activity" as const,
    id,
    run: async (ctx: StepContext) => {
      await pensar();
      return executar(ctx);
    },
  });

  return {
    name: WORKFLOW_ABRIR_VAGA,
    steps: [
      atividade("pesquisa", (ctx) => provider.run("pesquisa", { vaga: vagaDe(ctx) })),
      atividade("financas", (ctx) => provider.run("financas", { vaga: vagaDe(ctx), pesquisa: saida(ctx, "pesquisa") })),
      { kind: "signal", id: PASSO_APROVACAO, signal: SINAL_APROVACAO },
      atividade("rh", (ctx) => {
        const aprovacao: Aprovacao = aprovacaoSchema.parse(ctx.signals[SINAL_APROVACAO]);
        return provider.run("rh", { vaga: vagaDe(ctx), faixaAprovada: aprovacao.faixa, pesquisa: saida(ctx, "pesquisa") });
      }),
      atividade("growth", (ctx) => provider.run("growth", { vaga: vagaDe(ctx), rh: saida(ctx, "rh") })),
    ],
  };
}
