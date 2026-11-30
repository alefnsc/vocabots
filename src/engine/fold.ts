import type { RunEvent } from "./events";

export type StepStatus =
  | "scheduled"
  | "running"
  | "completed"
  | "backoff"
  | "timer-fired"
  | "waiting-signal"
  | "failed";

export interface StepState {
  stepId: string;
  key: string;
  status: StepStatus;
  attempt: number;
  output?: unknown;
  error?: string;
  /** Quando a próxima tentativa pode começar (ts da falha + backoff). */
  retryAt?: number;
  /** Nome do sinal esperado, para passos de aprovação. */
  signal?: string;
}

export type RunStatus = "empty" | "running" | "waiting-signal" | "completed" | "failed";

export interface RunState {
  status: RunStatus;
  runId: string | null;
  workflowId: string | null;
  workflow: string | null;
  taskQueue: string | null;
  input: unknown;
  steps: Record<string, StepState>;
  signals: Record<string, unknown>;
  error: string | null;
  lastSeq: number;
}

/** O log não descreve uma execução possível: recusar em vez de adivinhar. */
export class LogCorruptError extends Error {
  constructor(detail: string, readonly seq?: number) {
    super(`Log corrompido${seq === undefined ? "" : ` no evento ${seq}`}: ${detail}`);
    this.name = "LogCorruptError";
  }
}

export function initialState(): RunState {
  return { status: "empty", runId: null, workflowId: null, workflow: null, taskQueue: null, input: null, steps: {}, signals: {}, error: null, lastSeq: -1 };
}

/** Transição pura: (estado, evento) → novo estado. Lança LogCorruptError se o evento não cabe. */
export function apply(state: RunState, event: RunEvent): RunState {
  const bad = (detail: string): never => {
    throw new LogCorruptError(detail, event.seq);
  };
  if (event.seq !== state.lastSeq + 1) bad(`seq esperado ${state.lastSeq + 1}, veio ${event.seq}`);

  if (event.type === "RunStarted") {
    if (state.status !== "empty") bad("RunStarted repetido");
    return {
      ...initialState(),
      status: "running",
      runId: event.runId,
      workflowId: event.workflowId,
      workflow: event.workflow,
      taskQueue: event.taskQueue,
      input: event.input,
      lastSeq: event.seq,
    };
  }
  if (state.status === "empty") bad("o log precisa começar com RunStarted");
  if (event.runId !== state.runId) bad(`evento de outra execução (${event.runId})`);
  if (state.status === "completed" || state.status === "failed") bad("evento depois do fim da execução");

  const withStep = (step: StepState, extra: Partial<RunState> = {}): RunState => {
    const steps = { ...state.steps, [step.stepId]: step };
    const waiting = Object.values(steps).some((s) => s.status === "waiting-signal");
    return { ...state, steps, status: waiting ? "waiting-signal" : "running", lastSeq: event.seq, ...extra };
  };

  /** O passo do evento, conferindo status, chave e tentativa. */
  const current = (stepId: string, key: string, attempt: number, expected: StepStatus): StepState => {
    const step = state.steps[stepId];
    if (!step) return bad(`passo "${stepId}" nunca foi agendado`);
    if (step.key !== key) bad(`chave do passo "${stepId}" mudou`);
    if (step.status !== expected) bad(`${event.type} em passo "${stepId}" com status ${step.status}`);
    if (step.attempt !== attempt) bad(`tentativa ${attempt} não confere com ${step.attempt} em "${stepId}"`);
    return step;
  };

  switch (event.type) {
    case "StepScheduled": {
      const previous = state.steps[event.stepId];
      if (!previous) {
        if (event.attempt !== 1) bad(`primeiro agendamento de "${event.stepId}" com tentativa ${event.attempt}`);
      } else {
        if (previous.status !== "timer-fired") bad(`passo "${event.stepId}" reagendado com status ${previous.status}`);
        if (previous.key !== event.key) bad(`chave do passo "${event.stepId}" mudou`);
        if (event.attempt !== previous.attempt + 1) bad(`tentativa fora de ordem em "${event.stepId}"`);
      }
      return withStep({
        stepId: event.stepId,
        key: event.key,
        attempt: event.attempt,
        status: event.signal ? "waiting-signal" : "scheduled",
        ...(event.signal ? { signal: event.signal } : {}),
      });
    }
    case "StepStarted":
      return withStep({ ...current(event.stepId, event.key, event.attempt, "scheduled"), status: "running" });
    case "StepCompleted":
      return withStep({ ...current(event.stepId, event.key, event.attempt, "running"), status: "completed", output: event.output });
    case "StepFailed": {
      const step = current(event.stepId, event.key, event.attempt, "running");
      return event.willRetry
        ? withStep({ ...step, status: "backoff", error: event.error, retryAt: event.ts + (event.retryInMs ?? 0) })
        : withStep({ ...step, status: "failed", error: event.error });
    }
    case "TimerFired":
      return withStep({ ...current(event.stepId, event.key, event.attempt, "backoff"), status: "timer-fired" });
    case "SignalReceived": {
      const step = state.steps[event.stepId];
      if (!step || step.status !== "waiting-signal" || step.signal !== event.name) {
        return bad(`sinal "${event.name}" sem passo à espera`);
      }
      return withStep({ ...step, status: "completed", output: event.payload }, { signals: { ...state.signals, [event.name]: event.payload } });
    }
    case "RunCompleted": {
      const open = Object.values(state.steps).find((s) => s.status !== "completed");
      if (open) bad(`RunCompleted com o passo "${open.stepId}" em ${open.status}`);
      return { ...state, status: "completed", lastSeq: event.seq };
    }
    case "RunFailed":
      return { ...state, status: "failed", error: event.error, lastSeq: event.seq };
    default:
      return bad(`tipo de evento desconhecido: ${String((event as { type?: unknown }).type)}`);
  }
}

/** Estado de uma execução = fold sobre o log. Determinístico e sem efeitos. */
export function fold(events: readonly RunEvent[]): RunState {
  return events.reduce(apply, initialState());
}
