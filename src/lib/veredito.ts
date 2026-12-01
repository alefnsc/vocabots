import type { FinancasOutput } from "./contracts";

export type Veredito = { rotulo: "Cabe" | "Cabe com faixa ajustada" | "Não cabe"; tom: "ok" | "espera" | "erro" };

/**
 * Veredito de Finanças em uma palavra. "Não cabe" quando nem o mínimo pesquisado
 * cabe no teto: a faixa recomendada fica abaixo do mercado.
 */
export function vereditoFinancas(financas: Pick<FinancasOutput, "decisao" | "faixaProposta" | "faixaRecomendada">): Veredito {
  if (financas.decisao === "aprovada") return { rotulo: "Cabe", tom: "ok" };
  if (financas.faixaRecomendada.max >= financas.faixaProposta.min) return { rotulo: "Cabe com faixa ajustada", tom: "espera" };
  return { rotulo: "Não cabe", tom: "erro" };
}
