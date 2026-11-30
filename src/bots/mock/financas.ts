import type { BotInputs, Faixa, FinancasOutput } from "@/lib/contracts";
import { PERCENTUAL_ENCARGOS, SALDO_PESSOAL, calcularCustoMensal, salarioMaximoParaTeto } from "../custo";
import { brl } from "../texto";

/** Bot Finanças (modo demonstração): confere a faixa com o teto e o razão sintético. */
export function financasMock({ vaga, pesquisa }: BotInputs["financas"]): FinancasOutput {
  const proposta = pesquisa.faixa;
  const teto = vaga.tetoMensal;
  const custoProposto = calcularCustoMensal(proposta.max);
  const alertas: string[] = [];

  let decisao: FinancasOutput["decisao"] = "aprovada";
  let recomendada: Faixa = proposta;
  let justificativa: string;

  if (custoProposto.total <= teto) {
    justificativa = `No topo da faixa (${brl(proposta.max)}) a vaga custa ${brl(custoProposto.total)} por mês, dentro do teto de ${brl(teto)}. Faixa aprovada sem ajuste.`;
  } else {
    decisao = "ajustada";
    // Sempre sobra pelo menos R$ 50 de salário para a conta fechar no schema.
    const maximo = Math.max(50, salarioMaximoParaTeto(teto));
    recomendada = { min: Math.min(proposta.min, maximo), max: maximo };
    justificativa = `No topo da faixa pesquisada (${brl(proposta.max)}) a vaga custaria ${brl(custoProposto.total)} por mês, acima do teto de ${brl(teto)}. O maior salário que cabe no teto é ${brl(maximo)}; recomendo a faixa de ${brl(recomendada.min)} a ${brl(recomendada.max)}.`;
    if (maximo < proposta.min) {
      alertas.push(`O teto só comporta ${brl(maximo)}, abaixo do mínimo de mercado pesquisado (${brl(proposta.min)}). A vaga pode demorar a fechar.`);
    } else if (maximo < pesquisa.mediana) {
      alertas.push(`O topo recomendado (${brl(maximo)}) fica abaixo da mediana pesquisada (${brl(pesquisa.mediana)}).`);
    }
  }

  const custoNoTopo = calcularCustoMensal(recomendada.max);
  if (custoNoTopo.total > SALDO_PESSOAL) {
    alertas.push(`O custo de ${brl(custoNoTopo.total)} passa do saldo mensal do centro de custo de pessoal (${brl(SALDO_PESSOAL)}).`);
  }

  return {
    decisao,
    faixaProposta: proposta,
    faixaRecomendada: recomendada,
    custoNoTopo,
    custoNaBase: calcularCustoMensal(recomendada.min),
    tetoMensal: teto,
    saldoPessoal: SALDO_PESSOAL,
    percentualEncargos: PERCENTUAL_ENCARGOS,
    alertas,
    justificativa,
    ilustrativo: true,
  };
}
