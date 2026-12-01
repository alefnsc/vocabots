import { z } from "zod";
import type { BotId, BotOutputs } from "@/lib/contracts";

const reais = z.number().int().positive();

export const faixaSchema = z
  .object({ min: reais, max: reais })
  .refine((f) => f.min <= f.max, { message: "o mínimo da faixa não pode passar do máximo" });

export const vagaSchema = z.object({
  cargo: z.string().trim().min(2).max(80),
  senioridade: z.enum(["junior", "pleno", "senior"]),
  cidade: z.string().trim().min(2).max(60),
  uf: z.string().regex(/^[A-Z]{2}$/),
  modelo: z.enum(["presencial", "hibrido", "remoto"]),
  tetoMensal: z.number().int().min(1500).max(200000),
});

export const aprovacaoSchema = z.object({ decisao: z.enum(["aprovar", "ajustar"]), faixa: faixaSchema });

export const pesquisaSchema = z.object({
  cargoReferencia: z.string().min(1),
  correspondencia: z.enum(["exata", "aproximada", "generica"]),
  faixa: faixaSchema,
  mediana: reais,
  amostra: z.number().int().positive(),
  demanda: z.enum(["baixa", "media", "alta"]),
  notas: z.array(z.string().min(1)).min(1),
  fonte: z.string().min(1),
});

const custoSchema = z
  .object({ salario: reais, encargos: z.number().int().min(0), beneficios: z.number().int().min(0), total: reais })
  .refine((c) => c.total === c.salario + c.encargos + c.beneficios, { message: "o total do custo não fecha" });

export const financasSchema = z.object({
  decisao: z.enum(["aprovada", "ajustada"]),
  faixaProposta: faixaSchema,
  faixaRecomendada: faixaSchema,
  custoNoTopo: custoSchema,
  custoNaBase: custoSchema,
  tetoMensal: reais,
  saldoPessoal: z.number().int(),
  percentualEncargos: z.number().min(0).max(2),
  alertas: z.array(z.string().min(1)),
  justificativa: z.string().min(1),
  ilustrativo: z.literal(true),
});

export const rhSchema = z.object({
  titulo: z.string().min(1),
  resumo: z.string().min(1),
  responsabilidades: z.array(z.string().min(1)).min(3).max(8),
  requisitos: z.array(z.string().min(1)).min(3).max(8),
  beneficios: z.array(z.string().min(1)).min(1),
  faixaDivulgada: faixaSchema,
  perguntas: z.array(z.string().min(1)).length(5),
  linguagem: z.object({
    aprovado: z.boolean(),
    alertas: z.array(z.object({ termo: z.string().min(1), sugestao: z.string().min(1) })),
  }),
  descricaoMarkdown: z.string().min(1),
});

const canalSchema = z
  .object({
    id: z.enum(["linkedin", "whatsapp", "post-curto"]),
    canal: z.string().min(1),
    limite: z.number().int().positive(),
    texto: z.string().min(1),
    caracteres: z.number().int().positive(),
  })
  .refine((c) => c.caracteres === c.texto.length, { message: "a contagem de caracteres não confere" })
  .refine((c) => c.caracteres <= c.limite, { message: "o texto passou do limite do canal" });

export const growthSchema = z.object({
  canais: z
    .array(canalSchema)
    .length(3)
    .refine((canais) => new Set(canais.map((c) => c.id)).size === 3, { message: "os três canais precisam ser diferentes" }),
});

export const SCHEMAS_SAIDA = {
  pesquisa: pesquisaSchema,
  financas: financasSchema,
  rh: rhSchema,
  growth: growthSchema,
} satisfies Record<BotId, z.ZodType>;

/** Saída de bot fora do contrato. Tentar de novo não resolve: o retry não repete este erro. */
export class SaidaInvalidaError extends Error {
  override name = "SaidaInvalidaError";
}

/** Valida a saída de um bot. Lança um erro legível se ela não cumprir o contrato. */
export function validarSaida<K extends BotId>(bot: K, valor: unknown): BotOutputs[K] {
  const resultado = SCHEMAS_SAIDA[bot].safeParse(valor);
  if (!resultado.success) {
    const problema = resultado.error.issues[0];
    const onde = problema.path.length ? ` em "${problema.path.join(".")}"` : "";
    throw new SaidaInvalidaError(`Saída inválida do bot ${bot}${onde}: ${problema.message}`);
  }
  return resultado.data as BotOutputs[K];
}
