import { describe, expect, it } from "vitest";
import { executarMock } from "@/bots";
import type { VagaInput } from "./contracts";
import { vereditoFinancas } from "./veredito";

const vaga: VagaInput = { cargo: "Pessoa Desenvolvedora Back-end", senioridade: "pleno", cidade: "Campinas", uf: "SP", modelo: "hibrido", tetoMensal: 14000 };
const financas = (tetoMensal: number) => {
  const v = { ...vaga, tetoMensal };
  return executarMock("financas", { vaga: v, pesquisa: executarMock("pesquisa", { vaga: v }) });
};

describe("veredito de Finanças", () => {
  it("Cabe, Cabe com faixa ajustada, Não cabe", () => {
    expect(vereditoFinancas(financas(25000))).toEqual({ rotulo: "Cabe", tom: "ok" });
    expect(vereditoFinancas(financas(14000))).toEqual({ rotulo: "Cabe com faixa ajustada", tom: "espera" });
    expect(vereditoFinancas(financas(8000))).toEqual({ rotulo: "Não cabe", tom: "erro" });
  });
});
