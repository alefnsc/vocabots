import type { RunEvent } from "./events";

/** Outro worker já escreveu nessa posição do log. */
export class SeqConflictError extends Error {
  constructor(runId: string, expected: number, got: number) {
    super(`Conflito de escrita em ${runId}: próximo seq é ${expected}, veio ${got}`);
    this.name = "SeqConflictError";
  }
}

/** Armazenamento só-de-acréscimo do log de eventos. */
export interface LogStore {
  load(runId: string): Promise<RunEvent[]>;
  /**
   * Acrescenta eventos com seq contíguo a partir do fim do log.
   * Tudo ou nada; lança SeqConflictError se o seq não for o próximo.
   */
  append(runId: string, events: RunEvent[]): Promise<void>;
  remove(runId: string): Promise<void>;
  getCurrent(): Promise<string | null>;
  setCurrent(runId: string | null): Promise<void>;
}

/** Lança se `events` não continua um log de tamanho `length`. */
export function assertContiguous(runId: string, length: number, events: RunEvent[]): void {
  events.forEach((event, i) => {
    if (event.seq !== length + i) throw new SeqConflictError(runId, length + i, event.seq);
  });
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Em memória: usado nos testes e como reserva quando não há IndexedDB. */
export class MemoryStore implements LogStore {
  private runs = new Map<string, RunEvent[]>();
  private current: string | null = null;

  async load(runId: string): Promise<RunEvent[]> {
    return clone(this.runs.get(runId) ?? []);
  }

  async append(runId: string, events: RunEvent[]): Promise<void> {
    const log = this.runs.get(runId) ?? [];
    assertContiguous(runId, log.length, events);
    this.runs.set(runId, [...log, ...clone(events)]);
  }

  async remove(runId: string): Promise<void> {
    this.runs.delete(runId);
  }

  async getCurrent(): Promise<string | null> {
    return this.current;
  }

  async setCurrent(runId: string | null): Promise<void> {
    this.current = runId;
  }
}
