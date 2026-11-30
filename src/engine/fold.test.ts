import { describe, expect, it } from "vitest";
import type { RunEvent, RunEventBody } from "./events";
import { LogCorruptError, apply, fold, initialState } from "./fold";
import { RUN, log } from "./test-helpers";


const key = (stepId: string) => `${RUN}/${stepId}`;

const happy: RunEventBody[] = [
  { type: "RunStarted", workflow: "wf", workflowId: "vaga-1", taskQueue: "fila", input: { n: 1 } },
  { type: "StepScheduled", stepId: "a", key: key("a"), attempt: 1 },
  { type: "StepStarted", stepId: "a", key: key("a"), attempt: 1 },
  { type: "StepCompleted", stepId: "a", key: key("a"), attempt: 1, output: { v: 2 } },
  { type: "StepScheduled", stepId: "ok", key: key("ok"), attempt: 1, signal: "approve" },
  { type: "SignalReceived", stepId: "ok", name: "approve", payload: { yes: true } },
  { type: "StepScheduled", stepId: "b", key: key("b"), attempt: 1 },
  { type: "StepStarted", stepId: "b", key: key("b"), attempt: 1 },
  { type: "StepFailed", stepId: "b", key: key("b"), attempt: 1, error: "boom", reason: "error", willRetry: true, retryInMs: 100 },
  { type: "TimerFired", stepId: "b", key: key("b"), attempt: 1 },
  { type: "StepScheduled", stepId: "b", key: key("b"), attempt: 2 },
  { type: "StepStarted", stepId: "b", key: key("b"), attempt: 2 },
  { type: "StepCompleted", stepId: "b", key: key("b"), attempt: 2, output: "done" },
  { type: "RunCompleted" },
];

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

describe("fold", () => {
  it("an empty log folds to the empty state", () => {
    expect(fold([])).toEqual(initialState());
    expect(fold([]).status).toBe("empty");
  });

  it("derives the whole run state from the events", () => {
    const state = fold(log(happy));
    expect(state.status).toBe("completed");
    expect(state.runId).toBe(RUN);
    expect(state.workflow).toBe("wf");
    expect(state.input).toEqual({ n: 1 });
    expect(state.lastSeq).toBe(happy.length - 1);
    expect(state.steps.a).toMatchObject({ status: "completed", attempt: 1, output: { v: 2 } });
    expect(state.steps.ok).toMatchObject({ status: "completed", output: { yes: true } });
    expect(state.steps.b).toMatchObject({ status: "completed", attempt: 2, output: "done" });
    expect(state.signals).toEqual({ approve: { yes: true } });
  });

  it("is deterministic: same events, same state, even after a JSON round trip", () => {
    const events = log(happy);
    const again = JSON.parse(JSON.stringify(events)) as RunEvent[];
    expect(fold(events)).toEqual(fold(events));
    expect(fold(again)).toEqual(fold(events));
  });

  it("never mutates the events or a previous state", () => {
    const events = deepFreeze(log(happy));
    let state = deepFreeze(initialState());
    for (const event of events) state = deepFreeze(apply(state, event));
    expect(state).toEqual(fold(events));
  });

  it("folding incrementally equals folding each prefix at once", () => {
    const events = log(happy);
    let state = initialState();
    events.forEach((event, i) => {
      state = apply(state, event);
      expect(state).toEqual(fold(events.slice(0, i + 1)));
    });
  });

  it("tracks the intermediate statuses", () => {
    const events = log(happy);
    expect(fold(events.slice(0, 2)).steps.a.status).toBe("scheduled");
    expect(fold(events.slice(0, 3)).steps.a.status).toBe("running");
    expect(fold(events.slice(0, 3)).status).toBe("running");
    const waiting = fold(events.slice(0, 5));
    expect(waiting.status).toBe("waiting-signal");
    expect(waiting.steps.ok).toMatchObject({ status: "waiting-signal", signal: "approve" });
    const backoff = fold(events.slice(0, 9));
    expect(backoff.steps.b).toMatchObject({ status: "backoff", attempt: 1, error: "boom" });
    expect(backoff.steps.b.retryAt).toBe(events[8].ts + 100);
    expect(fold(events.slice(0, 10)).steps.b.status).toBe("timer-fired");
  });

  it("a step that fails without retry fails the run", () => {
    const state = fold(
      log([
        happy[0],
        happy[1],
        happy[2],
        { type: "StepFailed", stepId: "a", key: key("a"), attempt: 1, error: "fatal", reason: "error", willRetry: false },
        { type: "RunFailed", error: "fatal" },
      ]),
    );
    expect(state.status).toBe("failed");
    expect(state.steps.a.status).toBe("failed");
    expect(state.error).toBe("fatal");
  });
});

describe("fold refuses a corrupt log", () => {
  const corrupt = (events: RunEvent[]) => expect(() => fold(events)).toThrow(LogCorruptError);

  it("a gap in seq", () => {
    const events = log(happy);
    events.splice(3, 1);
    corrupt(events);
  });

  it("events out of order", () => {
    const events = log(happy);
    [events[2], events[3]] = [events[3], events[2]];
    corrupt(events);
  });

  it("a log that does not begin with RunStarted", () => {
    corrupt(log(happy.slice(1)));
  });

  it("a second RunStarted", () => {
    corrupt(log([happy[0], happy[0]]));
  });

  it("an event from another run", () => {
    const events = log(happy);
    events[4] = { ...events[4], runId: "other" };
    corrupt(events);
  });

  it("a completion with no start", () => {
    corrupt(log([happy[0], happy[1], happy[3]]));
  });

  it("a start with the wrong attempt", () => {
    corrupt(log([happy[0], happy[1], { type: "StepStarted", stepId: "a", key: key("a"), attempt: 2 }]));
  });

  it("the same step key completed twice", () => {
    corrupt(log([...happy.slice(0, 4), happy[3]]));
  });

  it("a step key that changes between attempts", () => {
    corrupt(log([happy[0], happy[1], { type: "StepStarted", stepId: "a", key: "other/a", attempt: 1 }]));
  });

  it("a signal nobody is waiting for", () => {
    corrupt(log([happy[0], happy[5]]));
  });

  it("anything after the run ended", () => {
    corrupt(log([...happy, happy[1]]));
  });

  it("an unknown event type", () => {
    corrupt(log([happy[0], { type: "Bogus" } as unknown as RunEventBody]));
  });
});
