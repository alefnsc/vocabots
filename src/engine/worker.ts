import type { RunEvent, RunEventBody } from "./events";
import { type RunState, apply, fold, initialState } from "./fold";
import { type LogStore, SeqConflictError } from "./store";
import { type ActivityStep, type StepContext, type Workflow, decide, stepKey } from "./workflow";

export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

/** Mesmos campos da política de retry do Temporal (intervalos em ms). */
export interface RetryPolicy {
  maximumAttempts: number;
  initialIntervalMs: number;
  backoffCoefficient: number;
  maximumIntervalMs: number;
  /** Nomes de erro (`error.name`) que nunca são tentados de novo, como no Temporal. */
  nonRetryableErrorTypes?: string[];
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maximumAttempts: 3,
  initialIntervalMs: 500,
  backoffCoefficient: 2,
  maximumIntervalMs: 8000,
};

export const systemClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export interface WorkerOptions {
  workflow: Workflow;
  /** Onde o histórico de eventos é gravado. */
  store: LogStore;
  taskQueue?: string;
  clock?: Clock;
  retryPolicy?: RetryPolicy;
}

type Listener = (event: RunEvent, state: RunState) => void;

const toJson = <T>(value: T): T => (value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T));
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Worker de execução durável para uma execução de workflow.
 *
 * Nada do progresso mora aqui: cada transição vira um evento no histórico
 * (store) antes de valer, e o estado é o fold desse histórico. Por isso um
 * Worker novo, criado depois de um refresh ou de uma queda, continua do ponto
 * exato em que o anterior parou.
 */
export class Worker {
  readonly workflow: Workflow;
  readonly taskQueue: string;
  private readonly store: LogStore;
  private readonly clock: Clock;
  private readonly retryPolicy: RetryPolicy;
  private listeners = new Set<Listener>();
  private runId: string | null = null;
  private _history: RunEvent[] = [];
  private _state: RunState = initialState();
  /** Token do laço em execução; trocar o token "mata" o laço atual. */
  private token: object | null = null;
  private driving: Promise<void> | null = null;

  constructor(options: WorkerOptions) {
    this.workflow = options.workflow;
    this.store = options.store;
    this.taskQueue = options.taskQueue ?? "vocabots";
    this.clock = options.clock ?? systemClock;
    this.retryPolicy = options.retryPolicy ?? DEFAULT_RETRY_POLICY;
  }

  /** Histórico de eventos desta execução (cópia do que está no store). */
  get history(): readonly RunEvent[] {
    return this._history;
  }

  get state(): RunState {
    return this._state;
  }

  /** true enquanto há um laço deste worker conduzindo a execução. */
  get alive(): boolean {
    return this.token !== null;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Intervalo antes da tentativa seguinte à de número `attempt`. */
  backoffMs(attempt: number): number {
    const { initialIntervalMs, backoffCoefficient, maximumIntervalMs } = this.retryPolicy;
    return Math.min(maximumIntervalMs, initialIntervalMs * backoffCoefficient ** (attempt - 1));
  }

  /** Começa uma execução nova. Falha se já existir histórico para o runId. */
  async start(runId: string, input: unknown, workflowId: string = runId): Promise<void> {
    if (this._history.length > 0) throw new Error("Este worker já tem uma execução carregada.");
    this.runId = runId;
    try {
      await this.append([{ type: "RunStarted", workflow: this.workflow.name, workflowId, taskQueue: this.taskQueue, input: toJson(input) }]);
    } catch (error) {
      this.runId = null;
      throw error;
    }
  }

  /** Carrega o histórico do store e reconstrói o estado. Recusa histórico corrompido. */
  async load(runId: string): Promise<void> {
    const history = await this.store.load(runId);
    const state = fold(history); // lança LogCorruptError
    if (state.workflow !== null && state.workflow !== this.workflow.name) {
      throw new Error(`O histórico é do workflow "${state.workflow}", não de "${this.workflow.name}".`);
    }
    this.runId = runId;
    this._history = history;
    this._state = state;
  }

  /**
   * Conduz a execução até ela terminar, esperar um sinal ou o worker cair.
   * Chamadas simultâneas compartilham o mesmo laço.
   */
  run(): Promise<void> {
    if (this.driving) return this.driving;
    const token = {};
    this.token = token;
    this.driving = this.drive(token).finally(() => {
      if (this.token === token) this.token = null;
      this.driving = null;
    });
    return this.driving;
  }

  /**
   * Entrega um sinal (ex.: aprovação humana). Só é aceito se a execução está
   * esperando exatamente esse sinal; repetido ou fora de hora, é ignorado.
   */
  async signal(name: string, payload: unknown): Promise<boolean> {
    const waiting = Object.values(this._state.steps).find((s) => s.status === "waiting-signal" && s.signal === name);
    if (!waiting) return false;
    try {
      await this.append([{ type: "SignalReceived", stepId: waiting.stepId, name, payload: toJson(payload) }]);
    } catch (error) {
      if (!(error instanceof SeqConflictError)) throw error;
      await this.reload();
      return false;
    }
    await this.run();
    return true;
  }

  /**
   * Simula a morte do worker: o laço para onde está e o resultado de qualquer
   * atividade em andamento é descartado. O histórico fica como estava.
   */
  crash(): void {
    this.token = null;
  }

  /** Resolve no próximo StepStarted do passo dado (útil para testes e demo). */
  whenStepStarted(stepId: string): Promise<void> {
    return new Promise((resolve) => {
      const unsubscribe = this.subscribe((event) => {
        if (event.type === "StepStarted" && event.stepId === stepId) {
          unsubscribe();
          resolve();
        }
      });
    });
  }

  private async drive(token: object): Promise<void> {
    const live = () => this.token === token;
    try {
      while (live()) {
        const action = decide(this._state, this.workflow);
        switch (action.kind) {
          case "done":
          case "wait-signal":
            return;
          case "complete":
            await this.append([{ type: "RunCompleted" }]);
            break;
          case "schedule":
            await this.append([
              {
                type: "StepScheduled",
                ...this.ref(action.step.id, action.attempt),
                ...(action.step.kind === "signal" ? { signal: action.step.signal } : {}),
              },
            ]);
            break;
          case "recover":
            await this.append([
              {
                type: "StepFailed",
                ...this.ref(action.step.id, action.attempt),
                error: "O worker caiu no meio do passo; o resultado se perdeu.",
                reason: "interrupted",
                willRetry: true,
                retryInMs: this.backoffMs(action.attempt),
              },
            ]);
            break;
          case "timer": {
            const wait = action.fireAt - this.clock.now();
            if (wait > 0) await this.clock.sleep(wait);
            if (!live()) return;
            await this.append([
              { type: "TimerFired", ...this.ref(action.step.id, action.attempt) },
              { type: "StepScheduled", ...this.ref(action.step.id, action.attempt + 1) },
            ]);
            break;
          }
          case "start":
            await this.execute(action.step, action.attempt, live);
            break;
        }
      }
    } catch (error) {
      if (!(error instanceof SeqConflictError)) throw error;
      // Outro worker escreveu primeiro: ele é o dono. Só atualiza a visão local.
      await this.reload();
    }
  }

  private async execute(step: ActivityStep, attempt: number, live: () => boolean): Promise<void> {
    const ref = this.ref(step.id, attempt);
    await this.append([{ type: "StepStarted", ...ref }]);
    if (!live()) return;

    const ctx: StepContext = {
      runId: this.runId!,
      input: this._state.input,
      key: ref.key,
      attempt,
      results: Object.fromEntries(
        Object.values(this._state.steps)
          .filter((s) => s.status === "completed")
          .map((s) => [s.stepId, s.output]),
      ),
      signals: this._state.signals,
    };

    let outcome: { ok: true; output: unknown } | { ok: false; error: string; errorType: string };
    try {
      outcome = { ok: true, output: toJson(await step.run(ctx)) };
    } catch (error) {
      outcome = { ok: false, error: message(error), errorType: error instanceof Error ? error.name : "Error" };
    }
    if (!live()) return; // o worker "morreu" durante a atividade: nada é gravado

    if (outcome.ok) {
      await this.append([{ type: "StepCompleted", ...ref, output: outcome.output }]);
      return;
    }
    const naoRepetir = this.retryPolicy.nonRetryableErrorTypes?.includes(outcome.errorType) ?? false;
    const willRetry = !naoRepetir && attempt < this.retryPolicy.maximumAttempts;
    const failed: RunEventBody = {
      type: "StepFailed",
      ...ref,
      error: outcome.error,
      errorType: outcome.errorType,
      reason: "error",
      willRetry,
      ...(willRetry ? { retryInMs: this.backoffMs(attempt) } : {}),
    };
    await this.append(
      willRetry
        ? [failed]
        : [
            failed,
            {
              type: "RunFailed",
              error: naoRepetir
                ? `Passo "${step.id}" falhou com um erro que não se resolve tentando de novo: ${outcome.error}`
                : `Passo "${step.id}" falhou após ${attempt} tentativas: ${outcome.error}`,
            },
          ],
    );
  }

  private ref(stepId: string, attempt: number) {
    return { stepId, key: stepKey(this.runId!, stepId), attempt };
  }

  /** Grava no store primeiro; só depois o estado em memória avança. */
  private async append(bodies: RunEventBody[]): Promise<void> {
    if (!this.runId) throw new Error("Nenhuma execução carregada.");
    const ts = this.clock.now();
    const events = bodies.map((body, i) => ({ ...body, seq: this._history.length + i, ts, runId: this.runId! }) as RunEvent);
    let state = this._state;
    for (const event of events) state = apply(state, event);
    await this.store.append(this.runId, events);
    for (const event of events) {
      this._history = [...this._history, event];
      this._state = apply(this._state, event);
      for (const listener of this.listeners) listener(event, this._state);
    }
  }

  private async reload(): Promise<void> {
    if (!this.runId) return;
    this._history = await this.store.load(this.runId);
    this._state = fold(this._history);
  }
}
