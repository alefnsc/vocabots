import { z } from "zod";
import { type RunEvent, runEventSchema } from "./events";
import { type RunState, fold } from "./fold";

export const LOG_FORMAT = "vocabots.historico";
export const LOG_VERSION = 1;

const fileSchema = z.object({
  formato: z.literal(LOG_FORMAT),
  versao: z.number(),
  runId: z.string().min(1),
  workflow: z.string().min(1),
  exportadoEm: z.number().optional(),
  eventos: z.array(z.unknown()).min(1),
});

export interface LogFile {
  formato: typeof LOG_FORMAT;
  versao: number;
  runId: string;
  workflow: string;
  exportadoEm: number;
  eventos: RunEvent[];
}

export type ParsedLog =
  | { ok: true; runId: string; events: RunEvent[]; state: RunState }
  | { ok: false; error: string };

/** Empacota o histórico de uma execução para download. */
export function exportLog(events: readonly RunEvent[], exportadoEm: number): LogFile {
  const state = fold(events);
  if (!state.runId || !state.workflow) throw new Error("Não há execução para exportar.");
  return { formato: LOG_FORMAT, versao: LOG_VERSION, runId: state.runId, workflow: state.workflow, exportadoEm, eventos: [...events] };
}

/**
 * Lê um histórico exportado. Nunca lança: um arquivo quebrado, adulterado ou
 * de outro workflow volta como { ok: false, error } com o motivo em pt-BR.
 */
export function parseLog(input: unknown, expected: { workflow: string; stepIds: string[] }): ParsedLog {
  const refuse = (error: string): ParsedLog => ({ ok: false, error });
  let data = input;
  if (typeof input === "string") {
    try {
      data = JSON.parse(input);
    } catch {
      return refuse("O arquivo não é um JSON válido.");
    }
  }

  const file = fileSchema.safeParse(data);
  if (!file.success) return refuse("O arquivo não é um histórico de execução do Vocabots.");
  if (file.data.versao !== LOG_VERSION) return refuse(`Versão ${file.data.versao} do histórico não é suportada (esperada: ${LOG_VERSION}).`);

  const events: RunEvent[] = [];
  for (const [i, raw] of file.data.eventos.entries()) {
    const event = runEventSchema.safeParse(raw);
    if (!event.success) return refuse(`Log corrompido: o evento ${i} tem formato inválido.`);
    events.push(event.data as RunEvent);
  }

  let state: RunState;
  try {
    state = fold(events);
  } catch (error) {
    return refuse(error instanceof Error ? error.message : "Log corrompido.");
  }

  if (state.runId !== file.data.runId || state.workflow !== file.data.workflow) {
    return refuse("Log corrompido: o cabeçalho não confere com os eventos.");
  }
  if (state.workflow !== expected.workflow) return refuse(`Este histórico é de outro workflow ("${state.workflow}").`);
  const unknown = Object.keys(state.steps).find((id) => !expected.stepIds.includes(id));
  if (unknown) return refuse(`Log corrompido: o passo "${unknown}" não existe neste workflow.`);

  return { ok: true, runId: file.data.runId, events, state };
}
