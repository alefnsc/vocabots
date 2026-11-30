import { describe, expect, it } from "vitest";
import { MemoryStore, SeqConflictError } from "./store";
import { RUN, log } from "./test-helpers";

const events = log([
  { type: "RunStarted", workflow: "wf", workflowId: "vaga-1", taskQueue: "fila", input: null },
  { type: "StepScheduled", stepId: "a", key: `${RUN}/a`, attempt: 1 },
  { type: "StepStarted", stepId: "a", key: `${RUN}/a`, attempt: 1 },
]);

describe("MemoryStore", () => {
  it("appends in order and loads a copy", async () => {
    const store = new MemoryStore();
    expect(await store.load(RUN)).toEqual([]);
    await store.append(RUN, events.slice(0, 2));
    await store.append(RUN, events.slice(2));
    const loaded = await store.load(RUN);
    expect(loaded).toEqual(events);
    loaded.pop();
    expect(await store.load(RUN)).toHaveLength(3);
  });

  it("rejects a write whose seq is not the next one (optimistic concurrency)", async () => {
    const store = new MemoryStore();
    await store.append(RUN, events.slice(0, 2));
    await expect(store.append(RUN, [events[1]])).rejects.toThrow(SeqConflictError);
    await expect(store.append(RUN, [{ ...events[2], seq: 5 }])).rejects.toThrow(SeqConflictError);
    expect(await store.load(RUN)).toHaveLength(2);
  });

  it("a rejected batch writes nothing", async () => {
    const store = new MemoryStore();
    await store.append(RUN, events.slice(0, 1));
    await expect(store.append(RUN, [events[1], { ...events[2], seq: 9 }])).rejects.toThrow(SeqConflictError);
    expect(await store.load(RUN)).toHaveLength(1);
  });

  it("keeps runs apart, remembers the current run and deletes", async () => {
    const store = new MemoryStore();
    await store.append(RUN, events);
    await store.append("other", log([{ type: "RunStarted", workflow: "wf", workflowId: "vaga-1", taskQueue: "fila", input: null }], "other"));
    expect(await store.getCurrent()).toBeNull();
    await store.setCurrent(RUN);
    expect(await store.getCurrent()).toBe(RUN);
    await store.remove(RUN);
    expect(await store.load(RUN)).toEqual([]);
    expect(await store.load("other")).toHaveLength(1);
    await store.setCurrent(null);
    expect(await store.getCurrent()).toBeNull();
  });
});
