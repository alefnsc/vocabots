import type { RunState } from "./fold";

/** O que uma atividade recebe. Tudo vem do log, nunca de memória solta. */
export interface StepContext {
  runId: string;
  input: unknown;
  /** Chave de idempotência: a mesma em todas as tentativas deste passo. */
  key: string;
  attempt: number;
  /** Saídas dos passos já concluídos, por id. */
  results: Record<string, unknown>;
  /** Payloads dos sinais recebidos, por nome. */
  signals: Record<string, unknown>;
}

export interface ActivityStep {
  kind: "activity";
  id: string;
  run(ctx: StepContext): Promise<unknown>;
}

export interface SignalStep {
  kind: "signal";
  id: string;
  /** Nome do sinal que conclui o passo (ex.: aprovação humana). */
  signal: string;
}

export type Step = ActivityStep | SignalStep;

export interface Workflow {
  name: string;
  steps: Step[];
}

export type Action =
  | { kind: "schedule"; step: Step; attempt: number }
  | { kind: "start"; step: ActivityStep; attempt: number }
  | { kind: "recover"; step: ActivityStep; attempt: number }
  | { kind: "timer"; step: Step; attempt: number; fireAt: number }
  | { kind: "wait-signal"; step: SignalStep }
  | { kind: "complete" }
  | { kind: "done" };

export const stepKey = (runId: string, stepId: string) => `${runId}/${stepId}`;

/**
 * Decisão pura: dado o estado (fold do log), qual é a próxima ação?
 * Como só depende do log, um worker novo decide igual ao que morreu.
 */
export function decide(state: RunState, workflow: Workflow): Action {
  if (state.status === "empty" || state.status === "completed" || state.status === "failed") return { kind: "done" };

  for (const step of workflow.steps) {
    const current = state.steps[step.id];
    if (!current) return { kind: "schedule", step, attempt: 1 };
    switch (current.status) {
      case "completed":
        continue;
      case "waiting-signal":
        return { kind: "wait-signal", step: step as SignalStep };
      case "scheduled":
        return { kind: "start", step: step as ActivityStep, attempt: current.attempt };
      case "running":
        // O log diz "começou" e ninguém terminou: o worker anterior morreu.
        return { kind: "recover", step: step as ActivityStep, attempt: current.attempt };
      case "backoff":
        return { kind: "timer", step, attempt: current.attempt, fireAt: current.retryAt ?? 0 };
      case "timer-fired":
        return { kind: "schedule", step, attempt: current.attempt + 1 };
      case "failed":
        return { kind: "done" };
    }
  }
  return { kind: "complete" };
}
