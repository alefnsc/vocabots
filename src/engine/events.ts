import { z } from "zod";

/**
 * Os eventos do log de execução. O log é a única fonte de verdade:
 * o estado de uma execução é sempre um fold sobre estes eventos.
 */

const step = {
  stepId: z.string().min(1),
  /** Chave de idempotência do passo: igual em todas as tentativas. */
  key: z.string().min(1),
  attempt: z.number().int().min(1),
};

export const runEventBodySchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("RunStarted"),
    /** Tipo do workflow (nome da definição). */
    workflow: z.string().min(1),
    /** Id de negócio do workflow; o runId identifica esta execução dele. */
    workflowId: z.string().min(1),
    taskQueue: z.string().min(1),
    input: z.unknown(),
  }),
  z.object({
    type: z.literal("StepScheduled"),
    ...step,
    /** Presente quando o passo espera um sinal externo em vez de executar uma atividade. */
    signal: z.string().min(1).optional(),
  }),
  z.object({ type: z.literal("StepStarted"), ...step }),
  z.object({ type: z.literal("StepCompleted"), ...step, output: z.unknown() }),
  z.object({
    type: z.literal("StepFailed"),
    ...step,
    error: z.string(),
    /** Nome do erro (`error.name`), para a política de retry decidir. */
    errorType: z.string().optional(),
    /** "interrupted": o worker morreu no meio do passo e o resultado se perdeu. */
    reason: z.enum(["error", "interrupted"]),
    willRetry: z.boolean(),
    retryInMs: z.number().min(0).optional(),
  }),
  z.object({ type: z.literal("TimerFired"), ...step }),
  z.object({ type: z.literal("SignalReceived"), stepId: z.string().min(1), name: z.string().min(1), payload: z.unknown() }),
  z.object({ type: z.literal("RunCompleted") }),
  z.object({ type: z.literal("RunFailed"), error: z.string() }),
]);

const envelope = z.object({
  seq: z.number().int().min(0),
  /** Epoch em ms, do relógio injetado no motor. */
  ts: z.number(),
  runId: z.string().min(1),
});

export const runEventSchema = z.intersection(envelope, runEventBodySchema);

export type RunEventBody = z.infer<typeof runEventBodySchema>;
export type RunEvent = RunEventBody & z.infer<typeof envelope>;
export type RunEventType = RunEvent["type"];
