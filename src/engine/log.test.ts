import { describe, expect, it } from "vitest";
import type { RunEvent, RunEventBody } from "./events";
import { fold } from "./fold";
import { LOG_FORMAT, LOG_VERSION, exportLog, parseLog } from "./log";
import { RUN, log } from "./test-helpers";

const key = (stepId: string) => `${RUN}/${stepId}`;
const bodies: RunEventBody[] = [
  { type: "RunStarted", workflow: "wf", workflowId: "vaga-1", taskQueue: "fila", input: { n: 1 } },
  { type: "StepScheduled", stepId: "a", key: key("a"), attempt: 1 },
  { type: "StepStarted", stepId: "a", key: key("a"), attempt: 1 },
  { type: "StepCompleted", stepId: "a", key: key("a"), attempt: 1, output: { v: 2 } },
  { type: "StepScheduled", stepId: "ok", key: key("ok"), attempt: 1, signal: "approve" },
];
const events = log(bodies);
const known = { workflow: "wf", stepIds: ["a", "ok", "b"] };

describe("exportLog / parseLog", () => {
  it("round-trips a log through JSON text", () => {
    const file = exportLog(events, 123);
    expect(file).toMatchObject({ formato: LOG_FORMAT, versao: LOG_VERSION, runId: RUN, workflow: "wf", exportadoEm: 123 });
    const parsed = parseLog(JSON.stringify(file), known);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.events).toEqual(events);
    expect(parsed.state).toEqual(fold(events));
    expect(parsed.runId).toBe(RUN);
  });

  it("accepts an already-parsed object too", () => {
    expect(parseLog(exportLog(events, 1), known).ok).toBe(true);
  });

  it("refuses to export an empty log", () => {
    expect(() => exportLog([], 1)).toThrow();
  });
});

describe("parseLog refuses a corrupt log cleanly (no throw, a readable reason)", () => {
  const file = () => JSON.parse(JSON.stringify(exportLog(events, 1))) as ReturnType<typeof exportLog>;
  const refused = (input: unknown, pattern?: RegExp) => {
    const result = parseLog(input, known);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.length).toBeGreaterThan(5);
    if (pattern) expect(result.error).toMatch(pattern);
  };

  it("text that is not JSON", () => refused("{ not json", /JSON/));
  it("truncated JSON", () => refused(JSON.stringify(file()).slice(0, 80), /JSON/));
  it("JSON that is not a run log", () => refused({ hello: "world" }));
  it("null, a number, an array", () => {
    refused(null);
    refused(42);
    refused([]);
  });
  it("another format", () => refused({ ...file(), formato: "other" }));
  it("a newer version", () => refused({ ...file(), versao: 99 }, /vers/i));
  it("no events", () => refused({ ...file(), eventos: [] }));
  it("an event missing a field", () => {
    const f = file();
    delete (f.eventos[2] as Partial<RunEvent>).ts;
    refused(f);
  });
  it("an event of an unknown type", () => {
    const f = file();
    (f.eventos[1] as { type: string }).type = "Bogus";
    refused(f);
  });
  it("a removed event (gap in seq)", () => {
    const f = file();
    f.eventos.splice(2, 1);
    refused(f, /corrompido/i);
  });
  it("events that cannot have happened in that order", () => {
    const f = file();
    f.eventos = log([bodies[0], bodies[1], bodies[3]]);
    refused(f, /corrompido/i);
  });
  it("a header that disagrees with the events", () => {
    refused({ ...file(), runId: "other" });
    refused({ ...file(), workflow: "other" });
  });
  it("a log of another workflow", () => {
    expect(parseLog(file(), { workflow: "x", stepIds: ["a", "ok"] }).ok).toBe(false);
  });
  it("a step the workflow does not have", () => {
    expect(parseLog(file(), { workflow: "wf", stepIds: ["ok"] }).ok).toBe(false);
  });
});
