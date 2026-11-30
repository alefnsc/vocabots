import Anthropic from "@anthropic-ai/sdk";
import type { BetaToolRunnerParams } from "@anthropic-ai/sdk/lib/tools/BetaToolRunner";
import { betaZodOutputFormat, betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { calcularCustoMensal, salarioMaximoParaTeto, SALDO_PESSOAL } from "@/bots/custo";
import { executarMock } from "@/bots/mock-provider";
import { CANAIS } from "@/bots/mock/growth";
import { fecharRh } from "@/bots/mock/rh";
import { pesquisaMock } from "@/bots/mock/pesquisa";
import { validarSaida } from "@/bots/schemas";
import { limitar } from "@/bots/texto";
import type { BotId, BotInputs, BotOutputs, CanalId } from "@/lib/contracts";
import empresa from "../../data/empresa.json";

export const MODELO_CLAUDE = "claude-opus-5-5";

/**
 * Modo `anthropic`: cada bot chama o Claude com ferramentas sobre os mesmos
 * dados sintéticos. Os números (faixa, custo, teto) continuam vindo das regras
 * e do dataset; o Claude escreve o texto e consulta os dados pelas ferramentas.
 * Toda saída passa pelo mesmo schema do modo demonstração.
 */

const SISTEMA = `Você é um dos Vocabots, agentes que ajudam uma pequena empresa brasileira a abrir uma vaga.
A empresa e todos os números são fictícios (dados sintéticos); nunca invente dados reais de pessoas ou empresas.
Escreva em português do Brasil, claro e direto, com linguagem inclusiva e neutra em gênero (por exemplo "pessoa desenvolvedora", "pessoa candidata").
Consulte as ferramentas antes de afirmar qualquer número e use só os números que elas devolvem.`;

const ferramentaSalarios = (entrada: BotInputs["pesquisa"]) =>
  betaZodTool({
    name: "consultar_salarios",
    description: "Consulta o dataset sintético de salários para o cargo, a senioridade, a UF e o modelo de trabalho do pedido. Devolve faixa, mediana, amostra, demanda e notas.",
    inputSchema: z.object({}),
    run: async () => JSON.stringify(pesquisaMock(entrada)),
  });

const ferramentaCusto = betaZodTool({
  name: "custo_mensal",
  description: "Calcula o custo mensal ilustrativo (salário + encargos + benefícios) de um salário bruto em reais.",
  inputSchema: z.object({ salario: z.number().int().positive() }),
  run: async ({ salario }) => JSON.stringify(calcularCustoMensal(salario)),
});

const ferramentaOrcamento = betaZodTool({
  name: "consultar_orcamento",
  description: "Lê o razão sintético da empresa fictícia: centros de custo, saldo mensal de pessoal e benefícios.",
  inputSchema: z.object({}),
  run: async () => JSON.stringify({ centrosDeCusto: empresa.centrosDeCusto, saldoPessoal: SALDO_PESSOAL, beneficios: empresa.beneficios }),
});

const ferramentaTeto = betaZodTool({
  name: "salario_maximo_para_teto",
  description: "Devolve o maior salário, em múltiplos de R$ 50, cujo custo mensal total cabe no teto informado.",
  inputSchema: z.object({ teto: z.number().int().positive() }),
  run: async ({ teto }) => JSON.stringify({ salario: salarioMaximoParaTeto(teto) }),
});

async function perguntar<T extends z.ZodType>(
  client: Anthropic,
  formato: T,
  prompt: string,
  tools: BetaToolRunnerParams["tools"],
): Promise<z.infer<T>> {
  const final = await client.beta.messages.toolRunner({
    model: MODELO_CLAUDE,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SISTEMA,
    output_config: { effort: "low", format: betaZodOutputFormat(formato) },
    tools,
    max_iterations: 6,
    messages: [{ role: "user", content: prompt }],
  });
  if (final.stop_reason === "refusal") throw new Error("o modelo recusou o pedido");
  if (final.stop_reason === "max_tokens") throw new Error("resposta cortada por max_tokens");
  const texto = final.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  return formato.parse(JSON.parse(texto));
}

const json = (valor: unknown) => JSON.stringify(valor, null, 2);

type Executor<K extends BotId> = (client: Anthropic, input: BotInputs[K]) => Promise<BotOutputs[K]>;

const EXECUTORES: { [K in BotId]: Executor<K> } = {
  async pesquisa(client, input) {
    const base = executarMock("pesquisa", input);
    const { notas } = await perguntar(
      client,
      z.object({ notas: z.array(z.string().min(1)).min(2).max(4) }),
      `Pedido de vaga:\n${json(input.vaga)}\n\nUse consultar_salarios e escreva de 2 a 4 notas curtas (uma frase cada) para quem vai aprovar a faixa: a faixa encontrada, a demanda pelo cargo, se o cargo bateu exato com o dataset, e um cuidado prático. Não mude nenhum número.`,
      [ferramentaSalarios(input)],
    );
    return { ...base, notas, fonte: `${base.fonte} Notas escritas pelo Claude.` };
  },

  async financas(client, input) {
    const base = executarMock("financas", input);
    const { justificativa } = await perguntar(
      client,
      z.object({ justificativa: z.string().min(20).max(600) }),
      `Pedido de vaga:\n${json(input.vaga)}\n\nFaixa proposta pela Pesquisa: ${json(input.pesquisa.faixa)}.\nDecisão das regras de Finanças: ${json({ decisao: base.decisao, faixaRecomendada: base.faixaRecomendada, alertas: base.alertas })}.\n\nConfira com custo_mensal, salario_maximo_para_teto e consultar_orcamento e escreva uma justificativa de 1 a 3 frases, com os números, explicando por que a faixa foi ${base.decisao}. Diga que a conta é ilustrativa.`,
      [ferramentaCusto, ferramentaTeto, ferramentaOrcamento],
    );
    return { ...base, justificativa };
  },

  async rh(client, input) {
    const texto = await perguntar(
      client,
      z.object({
        titulo: z.string().min(5).max(120),
        resumo: z.string().min(20).max(400),
        responsabilidades: z.array(z.string().min(5)).min(4).max(6),
        requisitos: z.array(z.string().min(5)).min(4).max(6),
        perguntas: z.array(z.string().min(5)).length(5),
      }),
      `Pedido de vaga:\n${json(input.vaga)}\nFaixa aprovada por uma pessoa: ${json(input.faixaAprovada)} (salário bruto mensal).\nEmpresa fictícia: ${empresa.nome}, ${empresa.descricao}, ${empresa.pessoas} pessoas.\n\nEscreva a vaga: título (cargo, senioridade, modelo e cidade/UF), resumo de 1 a 2 frases, 4 a 6 responsabilidades, 4 a 6 requisitos (sem exigir idade, aparência, gênero ou formação desnecessária) e exatamente 5 perguntas de triagem objetivas, uma delas sobre a faixa salarial.`,
      [ferramentaOrcamento],
    );
    return fecharRh(texto, input.faixaAprovada);
  },

  async growth(client, input) {
    const textos = await perguntar(
      client,
      z.object({ linkedin: z.string().min(20), whatsapp: z.string().min(20), postCurto: z.string().min(20) }),
      `Vaga escrita pelo RH:\n${input.rh.descricaoMarkdown}\n\nEscreva o anúncio para três canais, cada um dentro do limite de caracteres: LinkedIn (até ${CANAIS.linkedin.limite}), WhatsApp (até ${CANAIS.whatsapp.limite}) e post curto (até ${CANAIS["post-curto"].limite}). Todos mostram a faixa salarial e terminam com o link ${empresa.paginaDeVagas}.`,
      [],
    );
    const canal = (id: CanalId, texto: string) => {
      const final = limitar(texto.trim(), CANAIS[id].limite);
      return { id, ...CANAIS[id], texto: final, caracteres: final.length };
    };
    return { canais: [canal("linkedin", textos.linkedin), canal("whatsapp", textos.whatsapp), canal("post-curto", textos.postCurto)] };
  },
};

/** Executa um bot com o Claude e valida a saída contra o schema do bot. */
export async function executarComClaude<K extends BotId>(client: Anthropic, bot: K, input: BotInputs[K]): Promise<BotOutputs[K]> {
  const executor = EXECUTORES[bot] as Executor<K>;
  return validarSaida(bot, await executor(client, input));
}
