import type { Aprovacao, BotOutputs, PacoteFinal, VagaInput } from "@/lib/contracts";
import { calcularCustoMensal } from "./custo";
import { MODELO_ROTULO, SENIORIDADE_ROTULO, brl } from "./texto";

/** Junta tudo que o fluxo produziu em um pacote para download. */
export function montarPacote(vaga: VagaInput, aprovacao: Aprovacao, resultados: BotOutputs, modo = "mock"): PacoteFinal {
  return {
    vaga,
    aprovacao,
    resultados,
    geradoPor: `Vocabots (${modo === "mock" ? "modo demonstração" : "Claude"})`,
    dadosSinteticos: true,
  };
}

export function pacoteParaMarkdown(pacote: PacoteFinal): string {
  const { vaga, aprovacao, resultados } = pacote;
  const { pesquisa, financas, rh, growth } = resultados;
  const custo = calcularCustoMensal(aprovacao.faixa.max);
  const lista = (itens: string[]) => itens.map((item) => `- ${item}`).join("\n");

  return [
    `# Pacote da vaga: ${rh.titulo}`,
    `> Gerado por ${pacote.geradoPor}. Dados sintéticos: empresa e números fictícios.`,
    `## Pedido\n${lista([
      `Cargo: ${vaga.cargo}`,
      `Senioridade: ${SENIORIDADE_ROTULO[vaga.senioridade]}`,
      `Local: ${vaga.cidade}/${vaga.uf} (${MODELO_ROTULO[vaga.modelo]})`,
      `Teto de orçamento: ${brl(vaga.tetoMensal)} por mês`,
    ])}`,
    `## Pesquisa\n${lista([
      `Faixa pesquisada: ${brl(pesquisa.faixa.min)} a ${brl(pesquisa.faixa.max)} (mediana ${brl(pesquisa.mediana)})`,
      `Referência: ${pesquisa.cargoReferencia} (correspondência ${pesquisa.correspondencia})`,
      ...pesquisa.notas,
    ])}`,
    `## Finanças (conta ilustrativa)\n${lista([
      `Decisão: faixa ${financas.decisao}`,
      financas.justificativa,
      ...financas.alertas.map((a) => `Alerta: ${a}`),
    ])}`,
    `## Aprovação humana\n${lista([
      `Decisão: ${aprovacao.decisao === "aprovar" ? "faixa aprovada como recomendada" : "faixa ajustada na aprovação"}`,
      `Faixa aprovada: ${brl(aprovacao.faixa.min)} a ${brl(aprovacao.faixa.max)}`,
      `Custo mensal ilustrativo no topo da faixa: ${brl(custo.total)} (salário ${brl(custo.salario)} + encargos ${brl(custo.encargos)} + benefícios ${brl(custo.beneficios)})`,
    ])}`,
    `## Descrição da vaga\n\n${rh.descricaoMarkdown.replace(/^# /m, "### ").replace(/^## /gm, "#### ")}`,
    `## Perguntas de triagem\n${rh.perguntas.map((p, i) => `${i + 1}. ${p}`).join("\n")}`,
    `## Linguagem inclusiva\n${
      rh.linguagem.aprovado
        ? "Nenhum termo sinalizado pela checagem por regras."
        : lista(rh.linguagem.alertas.map((a) => `"${a.termo}": ${a.sugestao}`))
    }`,
    `## Anúncios\n\n${growth.canais.map((c) => `### ${c.canal} (${c.caracteres}/${c.limite} caracteres)\n\n${c.texto}`).join("\n\n")}`,
    `---\nDados sintéticos. Nenhuma informação deste pacote descreve pessoa ou empresa real.`,
  ].join("\n\n");
}
