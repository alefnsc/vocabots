import { describe, expect, it } from "vitest";
import { createMockProvider } from "@/bots";
import { DEFAULT_RETRY_POLICY, MemoryStore, Worker } from "@/engine";
import { ERROS_NAO_REPETIVEIS, PASSOS, SINAL_APROVACAO, criarWorkflowAbrirVaga } from "@/workflows/abrir-vaga";
import type { VagaInput } from "./contracts";
import { aprovacaoDe, linhaDoTempo, resultadosDe, statusDaExecucao, vagaDe, visaoDosBots } from "./visao";

const vaga: VagaInput = { cargo: "Pessoa Desenvolvedora Back-end", senioridade: "pleno", cidade: "Campinas", uf: "SP", modelo: "hibrido", tetoMensal: 14000 };
const clock = { now: () => 1000, sleep: async () => {} };

async function iniciar() {
  const worker = new Worker({ workflow: criarWorkflowAbrirVaga(createMockProvider()), store: new MemoryStore(), clock });
  await worker.start("run-1", vaga, "abrir-vaga/teste");
  await worker.run();
  return worker;
}

describe('workflow "Abrir uma vaga" com os bots em modo demonstração', () => {
  it("vai até a aprovação humana e, depois do sinal, até o pacote completo", async () => {
    const worker = await iniciar();
    expect(statusDaExecucao(worker.state, false)).toBe("aguardando-aprovacao");
    expect(Object.keys(resultadosDe(worker.state))).toEqual(["pesquisa", "financas"]);
    expect(aprovacaoDe(worker.state)).toBeNull();
    expect(vagaDe(worker.state)).toEqual(vaga);

    await worker.signal(SINAL_APROVACAO, { decisao: "ajustar", faixa: { min: 8000, max: 8800 } });
    expect(statusDaExecucao(worker.state, false)).toBe("concluido");
    expect(Object.keys(worker.state.steps)).toEqual([...PASSOS]);
    const resultados = resultadosDe(worker.state);
    expect(resultados.rh?.faixaDivulgada).toEqual({ min: 8000, max: 8800 });
    expect(resultados.growth?.canais).toHaveLength(3);
    expect(aprovacaoDe(worker.state)).toEqual({ decisao: "ajustar", faixa: { min: 8000, max: 8800 } });
  });

  it("recusa um sinal de aprovação malformado: o RH falha de vez, sem novas tentativas", async () => {
    const worker = new Worker({
      workflow: criarWorkflowAbrirVaga(createMockProvider()),
      store: new MemoryStore(),
      clock,
      retryPolicy: { ...DEFAULT_RETRY_POLICY, nonRetryableErrorTypes: ERROS_NAO_REPETIVEIS },
    });
    await worker.start("run-1", vaga);
    await worker.run();
    await worker.signal(SINAL_APROVACAO, { decisao: "aprovar", faixa: { min: 9000, max: 100 } });
    expect(worker.state.status).toBe("failed");
    expect(worker.state.steps.rh).toMatchObject({ status: "failed", attempt: 1 });
    expect(worker.history.find((e) => e.type === "StepFailed")).toMatchObject({ errorType: "ZodError", willRetry: false });
  });

  it("traduz o histórico inteiro em uma linha do tempo em português", async () => {
    const worker = await iniciar();
    await worker.signal(SINAL_APROVACAO, { decisao: "aprovar", faixa: { min: 8500, max: 9000 } });
    const itens = linhaDoTempo(worker.history);
    expect(itens).toHaveLength(worker.history.length);
    expect(itens.map((i) => i.titulo)).toEqual([
      "Fluxo iniciado",
      "Pesquisa entrou na fila", "Pesquisa começou a trabalhar", "Pesquisa concluiu",
      "Finanças entrou na fila", "Finanças começou a trabalhar", "Finanças concluiu",
      "Aguardando aprovação humana", "Faixa aprovada por você",
      "RH entrou na fila", "RH começou a trabalhar", "RH concluiu",
      "Growth entrou na fila", "Growth começou a trabalhar", "Growth concluiu",
      "Fluxo concluído",
    ]);
    expect(itens[3]).toMatchObject({ bot: "pesquisa", tom: "ok", tipo: "StepCompleted" });
    expect(itens[3].detalhe).toContain("R$ 8.500 a R$ 12.650");
  });
});

describe("visão dos bots", () => {
  it("separa executando de interrompido conforme existe worker vivo", async () => {
    const worker = await iniciar();
    const parcial = worker.history.slice(0, 6); // Finanças começou e ninguém terminou
    const store = new MemoryStore();
    await store.append("run-1", [...parcial]);
    const outro = new Worker({ workflow: criarWorkflowAbrirVaga(createMockProvider()), store, clock });
    await outro.load("run-1");

    expect(statusDaExecucao(outro.state, true)).toBe("executando");
    expect(statusDaExecucao(outro.state, false)).toBe("interrompido");
    expect(visaoDosBots(outro.state, true)).toMatchObject({
      pesquisa: { status: "concluido", tentativa: 1 },
      financas: { status: "executando", tentativa: 1 },
      rh: { status: "ocioso", tentativa: 0 },
    });
    expect(visaoDosBots(outro.state, false).financas.status).toBe("interrompido");

    await outro.run();
    expect(visaoDosBots(outro.state, false).financas).toEqual({ status: "concluido", tentativa: 2 });
    const titulos = linhaDoTempo(outro.history).map((i) => i.titulo);
    expect(titulos).toContain("Finanças: o worker caiu no meio do passo");
    expect(titulos).toContain("Backoff encerrado");
  });
});
