import type { CustoMensal } from "@/lib/contracts";
import empresa from "../../data/empresa.json";

/** Percentual ilustrativo de encargos sobre o salário (dataset sintético). */
export const PERCENTUAL_ENCARGOS: number = empresa.percentualEncargos;

/** Soma dos benefícios mensais por pessoa (dataset sintético). */
export const BENEFICIOS_MENSAIS: number = empresa.beneficios.reduce((soma, b) => soma + b.valorMensal, 0);

const centroPessoal = empresa.centrosDeCusto.find((c) => c.id === "pessoal")!;

/** Quanto sobra por mês no centro de custo de pessoal do razão sintético. */
export const SALDO_PESSOAL: number = centroPessoal.orcamentoMensal - centroPessoal.realizadoMensal;

/** Conta ilustrativa: salário + encargos + benefícios. Não é cálculo trabalhista. */
export function calcularCustoMensal(salario: number): CustoMensal {
  const encargos = Math.round(salario * PERCENTUAL_ENCARGOS);
  return { salario, encargos, beneficios: BENEFICIOS_MENSAIS, total: salario + encargos + BENEFICIOS_MENSAIS };
}

/** Maior salário, em múltiplos de R$ 50, cujo custo total cabe no teto. 0 se nenhum cabe. */
export function salarioMaximoParaTeto(teto: number): number {
  let salario = Math.floor((teto - BENEFICIOS_MENSAIS) / (1 + PERCENTUAL_ENCARGOS) / 50) * 50;
  while (salario > 0 && calcularCustoMensal(salario).total > teto) salario -= 50;
  return Math.max(0, salario);
}
