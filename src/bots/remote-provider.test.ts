import { describe, expect, it } from "vitest";
import type { VagaInput } from "@/lib/contracts";
import { executarMock } from "./mock-provider";
import { createRemoteProvider, descobrirModo } from "./remote-provider";

const vaga: VagaInput = { cargo: "Analista de Dados", senioridade: "pleno", cidade: "Curitiba", uf: "PR", modelo: "remoto", tetoMensal: 15000 };
const resposta = (corpo: unknown, status = 200) => (async () => new Response(JSON.stringify(corpo), { status })) as typeof fetch;

describe("provedor remoto (modo anthropic no navegador)", () => {
  it("usa a saída do servidor quando ela cumpre o schema", async () => {
    const saida = { ...executarMock("pesquisa", { vaga }), notas: ["Nota escrita pelo modelo.", "Outra nota."] };
    const provedor = createRemoteProvider(resposta({ modo: "anthropic", saida }));
    expect(await provedor.run("pesquisa", { vaga })).toEqual(saida);
    expect(provedor.ultimoModo()).toBe("anthropic");
  });

  it("cai para o mock local se a rota falhar ou devolver algo fora do schema", async () => {
    const esperado = executarMock("pesquisa", { vaga });
    for (const fetcher of [resposta({}, 500), resposta({ modo: "anthropic", saida: { faixa: "x" } }), (async () => { throw new Error("rede"); }) as typeof fetch]) {
      const provedor = createRemoteProvider(fetcher);
      expect(await provedor.run("pesquisa", { vaga })).toEqual(esperado);
      expect(provedor.ultimoModo()).toBe("mock");
    }
  });

  it("descobre o modo pelo servidor e assume demonstração sem resposta", async () => {
    expect(await descobrirModo(resposta({ modo: "anthropic" }))).toBe("anthropic");
    expect(await descobrirModo(resposta({ modo: "mock" }))).toBe("mock");
    expect(await descobrirModo((async () => { throw new Error("x"); }) as typeof fetch)).toBe("mock");
  });
});
