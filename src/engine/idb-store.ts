import type { RunEvent } from "./events";
import { type LogStore, SeqConflictError, assertContiguous } from "./store";

const EVENTS = "events";
const META = "meta";

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const finished = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

/**
 * Histórico de eventos no IndexedDB do navegador.
 * A chave [runId, seq] é única: duas abas não conseguem gravar o mesmo seq,
 * e é isso que impede um passo de ser concluído duas vezes.
 */
export class IndexedDbStore implements LogStore {
  private opening: Promise<IDBDatabase> | null = null;

  constructor(private readonly name = "vocabots") {}

  private open(): Promise<IDBDatabase> {
    this.opening ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(this.name, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(EVENTS, { keyPath: ["runId", "seq"] });
        request.result.createObjectStore(META);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return this.opening;
  }

  private range(runId: string) {
    return IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER]);
  }

  async load(runId: string): Promise<RunEvent[]> {
    const db = await this.open();
    return done(db.transaction(EVENTS).objectStore(EVENTS).getAll(this.range(runId)) as IDBRequest<RunEvent[]>);
  }

  async append(runId: string, events: RunEvent[]): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(EVENTS, "readwrite");
    const store = tx.objectStore(EVENTS);
    const ended = finished(tx);
    try {
      const length = await done(store.count(this.range(runId)));
      assertContiguous(runId, length, events);
      for (const event of events) store.add(event);
      await ended;
    } catch (error) {
      ended.catch(() => {});
      try {
        tx.abort();
      } catch {
        // a transação já terminou
      }
      if (error instanceof SeqConflictError) throw error;
      if ((error as DOMException | null)?.name === "ConstraintError") {
        throw new SeqConflictError(runId, -1, events[0]?.seq ?? -1);
      }
      throw error;
    }
  }

  async remove(runId: string): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(EVENTS, "readwrite");
    tx.objectStore(EVENTS).delete(this.range(runId));
    await finished(tx);
  }

  async getCurrent(): Promise<string | null> {
    const db = await this.open();
    return (await done(db.transaction(META).objectStore(META).get("current"))) ?? null;
  }

  async setCurrent(runId: string | null): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(META, "readwrite");
    if (runId === null) tx.objectStore(META).delete("current");
    else tx.objectStore(META).put(runId, "current");
    await finished(tx);
  }
}
