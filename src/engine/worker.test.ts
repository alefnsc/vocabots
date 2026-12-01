import { describe, expect, it } from "vitest";
import { Worker } from "./worker";
import type { RunEvent } from "./events";
import { fold } from "./fold";
import { MemoryStore } from "./store";
import { RUN, deferred, fakeClock } from "./test-helpers";
import type { StepContext, Workflow } from "./workflow";

type Calls = Record<string, StepContext[]>;

/** a → b → (sinal "approve") → c. Cada atividade registra as chamadas recebidas. */
function makeWorkflow(overrides: Partial<Record<"a" | "b" | "c", (ctx: StepContext) => Promise<unknown>>> = {}) {
  const calls: Calls = { a: [], b: [], c: [] };
  const defaults = {
    a: async (ctx: StepContext) => ({ doubled: (ctx.input as { n: number }).n * 2 }),
    b: async (ctx: StepContext) => ({ plusOne: (ctx.results.a as { doubled: number }).doubled + 1 }),
    c: async (ctx: StepContext) => ({
      total: (ctx.results.b as { plusOne: number }).plusOne + (ctx.signals.approve as { bonus: number }).bonus,
    }),
  };
  const activity = (id: "a" | "b" | "c") => ({
    kind: "activity" as const,
    id,
    run: async (ctx: StepContext) => {
      calls[id].push(ctx);
      return (overrides[id] ?? defaults[id])(ctx);
    },
  });
  const workflow: Workflow = {
    name: "wf",
    steps: [activity("a"), activity("b"), { kind: "signal", id: "ok", signal: "approve" }, activity("c")],
  };
  return { workflow, calls };
}

function makeEngine(workflow: Workflow, store = new MemoryStore(), clock = fakeClock()) {
  const engine = new Worker({ workflow, store, clock, retryPolicy: { maximumAttempts: 3, initialIntervalMs: 100, backoffCoefficient: 2, maximumIntervalMs: 1000 } });
  return { engine, store, clock };
}

const types = (events: readonly RunEvent[]) => events.map((e) => e.type);

async function fullRun() {
  const { workflow, calls } = makeWorkflow();
  const { engine, store, clock } = makeEngine(workflow);
  await engine.start(RUN, { n: 5 });
  await engine.run();
  await engine.signal("approve", { bonus: 10 });
  return { engine, store, clock, calls, workflow };
}

describe("Worker: happy path", () => {
  it("runs until the human signal, then to the end, logging every transition", async () => {
    const { workflow } = makeWorkflow();
    const { engine, store } = makeEngine(workflow);
    await engine.start(RUN, { n: 5 });
    await engine.run();

    expect(engine.state.status).toBe("waiting-signal");
    expect(types(engine.history)).toEqual([
      "RunStarted",
      "StepScheduled", "StepStarted", "StepCompleted",
      "StepScheduled", "StepStarted", "StepCompleted",
      "StepScheduled",
    ]);

    expect(await engine.signal("approve", { bonus: 10 })).toBe(true);
    expect(engine.state.status).toBe("completed");
    expect(types(engine.history).slice(8)).toEqual([
      "SignalReceived",
      "StepScheduled", "StepStarted", "StepCompleted",
      "RunCompleted",
    ]);
    expect(engine.state.steps.c.output).toEqual({ total: 21 });

    // O que está no armazenamento é exatamente o que o motor tem em memória.
    expect(await store.load(RUN)).toEqual(engine.history);
    expect(fold(await store.load(RUN))).toEqual(engine.state);
  });

  it("stamps events with contiguous seq, the run id and the clock", async () => {
    const { engine } = await fullRun();
    engine.history.forEach((event, i) => {
      expect(event.seq).toBe(i);
      expect(event.runId).toBe(RUN);
      expect(typeof event.ts).toBe("number");
    });
  });

  it("notifies subscribers of every appended event", async () => {
    const { workflow } = makeWorkflow();
    const { engine } = makeEngine(workflow);
    const seen: string[] = [];
    const unsubscribe = engine.subscribe((event, state) => {
      seen.push(event.type);
      expect(state.lastSeq).toBe(event.seq);
    });
    await engine.start(RUN, { n: 1 });
    await engine.run();
    expect(seen).toEqual(types(engine.history));
    unsubscribe();
    await engine.signal("approve", { bonus: 0 });
    expect(seen).toHaveLength(8);
  });

  it("refuses to start a run that already has a log", async () => {
    const { engine, store, workflow } = await fullRun();
    await expect(engine.start(RUN, { n: 9 })).rejects.toThrow();
    const { engine: other } = makeEngine(workflow, store);
    await expect(other.start(RUN, { n: 9 })).rejects.toThrow();
  });

  it("stores outputs as plain JSON, so the live state equals the replayed state", async () => {
    const { workflow } = makeWorkflow({ a: async () => ({ when: new Date(0), skip: undefined, n: 1 }) });
    const { engine, store } = makeEngine(workflow);
    await engine.start(RUN, { n: 1 });
    await engine.run();
    expect(engine.state.steps.a.output).toEqual({ when: "1970-01-01T00:00:00.000Z", n: 1 });
    expect(fold(JSON.parse(JSON.stringify(await store.load(RUN))))).toEqual(engine.state);
  });
});

describe("Worker: retry with backoff", () => {
  it("never retries an error whose name is in nonRetryableErrorTypes", async () => {
    class SaidaInvalida extends Error {
      name = "SaidaInvalida";
    }
    const { workflow, calls } = makeWorkflow({
      a: async () => {
        throw new SaidaInvalida("schema não confere");
      },
    });
    const clock = fakeClock();
    const engine = new Worker({
      workflow,
      store: new MemoryStore(),
      clock,
      retryPolicy: { maximumAttempts: 5, initialIntervalMs: 100, backoffCoefficient: 2, maximumIntervalMs: 1000, nonRetryableErrorTypes: ["SaidaInvalida"] },
    });
    await engine.start(RUN, { n: 1 });
    await engine.run();

    expect(calls.a).toHaveLength(1);
    expect(clock.sleeps).toEqual([]);
    expect(engine.state.status).toBe("failed");
    expect(engine.history.at(-2)).toMatchObject({ type: "StepFailed", attempt: 1, willRetry: false, errorType: "SaidaInvalida" });
  });

  it("records the error type on retryable failures too", async () => {
    let failures = 1;
    const { workflow } = makeWorkflow({
      a: async () => {
        if (failures-- > 0) throw new TypeError("rede instável");
        return { doubled: 2 };
      },
    });
    const { engine } = makeEngine(workflow);
    await engine.start(RUN, { n: 1 });
    await engine.run();
    expect(engine.history.find((e) => e.type === "StepFailed")).toMatchObject({ willRetry: true, errorType: "TypeError" });
  });

  it("retries a failed step with exponential backoff and records each attempt", async () => {
    let failures = 2;
    const { workflow, calls } = makeWorkflow({
      a: async () => {
        if (failures-- > 0) throw new Error("instável");
        return { doubled: 2 };
      },
    });
    const { engine, clock } = makeEngine(workflow);
    await engine.start(RUN, { n: 1 });
    await engine.run();

    expect(calls.a.map((ctx) => ctx.attempt)).toEqual([1, 2, 3]);
    expect(clock.sleeps).toEqual([100, 200]);
    expect(engine.state.steps.a).toMatchObject({ status: "completed", attempt: 3 });
    expect(types(engine.history).slice(1, 12)).toEqual([
      "StepScheduled", "StepStarted", "StepFailed", "TimerFired",
      "StepScheduled", "StepStarted", "StepFailed", "TimerFired",
      "StepScheduled", "StepStarted", "StepCompleted",
    ]);
    const failed = engine.history.filter((e) => e.type === "StepFailed");
    expect(failed).toMatchObject([
      { attempt: 1, error: "instável", reason: "error", willRetry: true, retryInMs: 100 },
      { attempt: 2, error: "instável", reason: "error", willRetry: true, retryInMs: 200 },
    ]);
  });

  it("caps the backoff at maxMs", async () => {
    const { workflow } = makeWorkflow();
    const clock = fakeClock();
    const engine = new Worker({ workflow, store: new MemoryStore(), clock, retryPolicy: { maximumAttempts: 9, initialIntervalMs: 100, backoffCoefficient: 10, maximumIntervalMs: 500 } });
    expect([1, 2, 3].map((attempt) => engine.backoffMs(attempt))).toEqual([100, 500, 500]);
  });

  it("fails the run after the last attempt and executes nothing else", async () => {
    const { workflow, calls } = makeWorkflow({
      b: async () => {
        throw new Error("sempre falha");
      },
    });
    const { engine } = makeEngine(workflow);
    await engine.start(RUN, { n: 1 });
    await engine.run();

    expect(calls.b).toHaveLength(3);
    expect(calls.c).toHaveLength(0);
    expect(engine.state.status).toBe("failed");
    expect(engine.state.error).toContain("sempre falha");
    expect(types(engine.history).slice(-2)).toEqual(["StepFailed", "RunFailed"]);
    expect(engine.history.at(-2)).toMatchObject({ attempt: 3, willRetry: false });

    await engine.run();
    expect(calls.b).toHaveLength(3);
    expect(await engine.signal("approve", {})).toBe(false);
  });

  it("honours the rest of a backoff timer when resuming, instead of starting it again", async () => {
    const store = new MemoryStore();
    const first = fakeClock(1000);
    let fail = true;
    const { workflow } = makeWorkflow({
      a: async () => {
        if (fail) throw new Error("x");
        return { doubled: 2 };
      },
    });
    // O primeiro worker morre durante o backoff de 100 ms.
    const dying: Worker = new Worker({
      workflow,
      store,
      clock: { now: first.now, sleep: async (): Promise<void> => dying.crash() },
      retryPolicy: { maximumAttempts: 3, initialIntervalMs: 100, backoffCoefficient: 2, maximumIntervalMs: 1000 },
    });
    await dying.start(RUN, { n: 1 });
    await dying.run();
    expect((await store.load(RUN)).at(-1)).toMatchObject({ type: "StepFailed", retryInMs: 100 });

    fail = false;
    const late = fakeClock(1040); // 40 ms depois da falha: faltam 60 ms
    const resumed = new Worker({ workflow, store, clock: late });
    await resumed.load(RUN);
    await resumed.run();
    expect(late.sleeps).toEqual([60]);
    expect(resumed.state.status).toBe("waiting-signal");

    // Se o tempo já passou, não espera nada.
    const store2 = new MemoryStore();
    await store2.append(RUN, (await store.load(RUN)).slice(0, 4));
    const veryLate = fakeClock(99_000);
    const resumed2 = new Worker({ workflow, store: store2, clock: veryLate });
    await resumed2.load(RUN);
    await resumed2.run();
    expect(veryLate.sleeps).toEqual([]);
    expect(resumed2.state.steps.a.status).toBe("completed");
  });
});

describe("Worker: idempotent step keys", () => {
  it("gives every attempt of a step the same key", async () => {
    let failures = 1;
    const { workflow, calls } = makeWorkflow({
      a: async () => {
        if (failures-- > 0) throw new Error("x");
        return { doubled: 2 };
      },
    });
    const { engine } = makeEngine(workflow);
    await engine.start(RUN, { n: 1 });
    await engine.run();
    expect(calls.a.map((ctx) => ctx.key)).toEqual([`${RUN}/a`, `${RUN}/a`]);
    expect(calls.b[0].key).toBe(`${RUN}/b`);
  });

  it("never executes a completed step again, however many times the run is driven or reloaded", async () => {
    const { engine, store, calls, workflow } = await fullRun();
    await engine.run();
    await engine.run();
    const { engine: reloaded } = makeEngine(workflow, store);
    await reloaded.load(RUN);
    await reloaded.run();
    expect(calls.a).toHaveLength(1);
    expect(calls.b).toHaveLength(1);
    expect(calls.c).toHaveLength(1);
    expect(reloaded.state).toEqual(engine.state);
  });

  it("concurrent run() calls share one worker", async () => {
    const { workflow, calls } = makeWorkflow();
    const { engine } = makeEngine(workflow);
    await engine.start(RUN, { n: 1 });
    await Promise.all([engine.run(), engine.run(), engine.run()]);
    expect(calls.a).toHaveLength(1);
    expect(calls.b).toHaveLength(1);
  });

  it("two workers on the same log: the stale one loses the write, reloads and does no work", async () => {
    const { workflow, calls } = makeWorkflow();
    const store = new MemoryStore();
    const { engine: a } = makeEngine(workflow, store);
    await a.start(RUN, { n: 1 });
    const { engine: b } = makeEngine(workflow, store);
    await b.load(RUN); // B vê só o RunStarted

    await a.run(); // A executa a e b
    await b.run(); // B tenta agendar "a" com seq velho

    expect(calls.a).toHaveLength(1);
    expect(calls.b).toHaveLength(1);
    expect(b.state).toEqual(a.state);
    const completed = (await store.load(RUN)).filter((e) => e.type === "StepCompleted").map((e) => e.key);
    expect(new Set(completed).size).toBe(completed.length);
  });
});

describe("Worker: human approval signal", () => {
  it("ignores a signal the run is not waiting for", async () => {
    const gate = deferred<{ doubled: number }>();
    const { workflow } = makeWorkflow({ a: () => gate.promise });
    const { engine } = makeEngine(workflow);
    await engine.start(RUN, { n: 1 });
    const running = engine.run();
    expect(await engine.signal("approve", { bonus: 1 })).toBe(false); // cedo demais
    gate.resolve({ doubled: 2 });
    await running;

    const before = engine.history.length;
    expect(await engine.signal("other", {})).toBe(false); // nome errado
    expect(engine.history).toHaveLength(before);

    expect(await engine.signal("approve", { bonus: 1 })).toBe(true);
    expect(await engine.signal("approve", { bonus: 999 })).toBe(false); // duplicado
    expect(engine.state.signals).toEqual({ approve: { bonus: 1 } });
    expect(engine.history.filter((e) => e.type === "SignalReceived")).toHaveLength(1);
  });

  it("hands the signal payload to the steps that follow", async () => {
    const { calls } = await fullRun();
    expect(calls.c[0].signals).toEqual({ approve: { bonus: 10 } });
    expect(calls.c[0].results).toMatchObject({ a: { doubled: 10 }, b: { plusOne: 11 }, ok: { bonus: 10 } });
  });

  it("survives a reload while waiting: a fresh engine accepts the signal", async () => {
    const { workflow, calls } = makeWorkflow();
    const { engine, store } = makeEngine(workflow);
    await engine.start(RUN, { n: 5 });
    await engine.run();

    const { engine: fresh } = makeEngine(workflow, store);
    await fresh.load(RUN);
    expect(fresh.state.status).toBe("waiting-signal");
    expect(await fresh.signal("approve", { bonus: 10 })).toBe(true);
    expect(fresh.state.status).toBe("completed");
    expect(calls.a).toHaveLength(1);
    expect(calls.b).toHaveLength(1);
  });
});

describe("Worker: crash and resume", () => {
  it("a worker that dies mid-step leaves the step started and discards its result", async () => {
    const gate = deferred<{ plusOne: number }>();
    const { workflow } = makeWorkflow({ b: () => gate.promise });
    const { engine, store } = makeEngine(workflow);
    await engine.start(RUN, { n: 5 });
    const running = engine.run();
    await engine.whenStepStarted("b");

    engine.crash();
    gate.resolve({ plusOne: 11 });
    await running;

    expect(engine.alive).toBe(false);
    expect((await store.load(RUN)).at(-1)).toMatchObject({ type: "StepStarted", stepId: "b", attempt: 1 });
    expect(engine.state.status).toBe("running");
    expect(engine.state.steps.b.status).toBe("running");
  });

  it("resuming marks the lost attempt as interrupted and retries it", async () => {
    const gate = deferred<{ plusOne: number }>();
    let hang = true;
    const entered = deferred<void>();
    const { workflow, calls } = makeWorkflow({
      b: async () => {
        entered.resolve();
        return hang ? gate.promise : { plusOne: 11 };
      },
    });
    const { engine, store } = makeEngine(workflow);
    await engine.start(RUN, { n: 5 });
    const running = engine.run();
    await entered.promise; // a atividade está de fato em andamento
    engine.crash();
    gate.resolve({ plusOne: -1 });
    await running;

    hang = false;
    const { engine: resumed, clock } = makeEngine(workflow, store);
    await resumed.load(RUN);
    await resumed.run();

    expect(types(resumed.history).slice(6)).toEqual([
      "StepFailed", "TimerFired", "StepScheduled", "StepStarted", "StepCompleted", "StepScheduled",
    ]);
    expect(resumed.history[6]).toMatchObject({ stepId: "b", attempt: 1, reason: "interrupted", willRetry: true, retryInMs: 100 });
    expect(clock.sleeps).toEqual([100]);
    expect(resumed.state.steps.b).toMatchObject({ status: "completed", attempt: 2, output: { plusOne: 11 } });
    expect(calls.a).toHaveLength(1);
    expect(calls.b.map((ctx) => ctx.attempt)).toEqual([1, 2]);
    expect(resumed.state.status).toBe("waiting-signal");
  });

  it("an interrupted attempt is always retried, even past maxAttempts", async () => {
    const { workflow } = makeWorkflow();
    const store = new MemoryStore();
    const { engine } = makeEngine(workflow, store);
    await engine.start(RUN, { n: 1 });
    for (let i = 0; i < 4; i++) {
      const gate = deferred<void>();
      const dying: Worker = new Worker({
        workflow: { ...workflow, steps: [{ kind: "activity", id: "a", run: () => gate.promise }, ...workflow.steps.slice(1)] },
        store,
        clock: fakeClock(),
        retryPolicy: { maximumAttempts: 2, initialIntervalMs: 1, backoffCoefficient: 1, maximumIntervalMs: 1 },
      });
      await dying.load(RUN);
      const running = dying.run();
      await dying.whenStepStarted("a");
      dying.crash();
      gate.resolve();
      await running;
    }
    const { engine: last } = makeEngine(workflow, store);
    await last.load(RUN);
    await last.run();
    expect(last.state.steps.a).toMatchObject({ status: "completed", attempt: 5 });
  });

  it("resumes from any prefix of the log to the same result, without redoing finished steps", async () => {
    const reference = await fullRun();
    const full = reference.engine.history;
    const expected = Object.fromEntries(
      Object.entries(reference.engine.state.steps).map(([id, step]) => [id, step.output]),
    );

    for (let cut = 1; cut < full.length; cut++) {
      const prefix = full.slice(0, cut);
      const store = new MemoryStore();
      await store.append(RUN, prefix);
      const { workflow, calls } = makeWorkflow();
      const { engine } = makeEngine(workflow, store);
      await engine.load(RUN);
      await engine.run();
      if (engine.state.status === "waiting-signal") await engine.signal("approve", { bonus: 10 });

      expect(engine.state.status, `cut ${cut}`).toBe("completed");
      const outputs = Object.fromEntries(Object.entries(engine.state.steps).map(([id, step]) => [id, step.output]));
      expect(outputs, `cut ${cut}`).toEqual(expected);

      const done = new Set(prefix.filter((e) => e.type === "StepCompleted").map((e) => e.stepId));
      for (const id of ["a", "b", "c"]) {
        expect(calls[id].length, `cut ${cut} step ${id}`).toBe(done.has(id) ? 0 : 1);
      }
      // O prefixo original continua intacto no começo do log.
      expect(engine.history.slice(0, cut)).toEqual(prefix);
    }
  });

  it("refuses to load a corrupt log and stays empty", async () => {
    const { engine: source } = await fullRun();
    const store = new MemoryStore();
    const broken = source.history.filter((e) => e.type !== "StepStarted").map((e, seq) => ({ ...e, seq }));
    await store.append(RUN, broken);
    const { workflow } = makeWorkflow();
    const { engine } = makeEngine(workflow, store);
    await expect(engine.load(RUN)).rejects.toThrow(/corrompido/i);
    expect(engine.state.status).toBe("empty");
    expect(engine.history).toEqual([]);
  });

  it("refuses a log that belongs to another workflow", async () => {
    const { store } = await fullRun();
    const { workflow } = makeWorkflow();
    const { engine } = makeEngine({ ...workflow, name: "outro" }, store);
    await expect(engine.load(RUN)).rejects.toThrow();
  });
});
