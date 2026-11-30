import type { Clock } from "./worker";
import type { RunEvent, RunEventBody } from "./events";

export const RUN = "run-1";

/** Monta um log com seq e ts contíguos a partir dos corpos dos eventos. */
export function log(bodies: RunEventBody[], runId = RUN): RunEvent[] {
  return bodies.map((body, seq) => ({ ...body, seq, ts: 1000 + seq * 10, runId }));
}

/** Relógio de teste: sleep avança o tempo na hora e registra a duração pedida. */
export function fakeClock(start = 1000): Clock & { time: number; sleeps: number[] } {
  const clock = {
    time: start,
    sleeps: [] as number[],
    now: () => clock.time,
    sleep: async (ms: number) => {
      clock.sleeps.push(ms);
      clock.time += ms;
    },
  };
  return clock;
}

/** Promessa controlada à mão, para segurar um passo "no meio". */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
