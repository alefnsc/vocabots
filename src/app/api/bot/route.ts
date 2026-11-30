import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { executarMock } from "@/bots/mock-provider";
import { faixaSchema, pesquisaSchema, rhSchema, vagaSchema } from "@/bots/schemas";
import type { BotId, BotInputs } from "@/lib/contracts";
import { executarComClaude } from "@/server/claude-bots";
import { criarLimites } from "@/server/limites";

const limites = criarLimites();

/** A chave fica só no servidor (variável de ambiente). Nunca vai para o navegador. */
const temChave = () => Boolean(process.env.ANTHROPIC_API_KEY);

const pedidoSchema = z.discriminatedUnion("bot", [
  z.object({ bot: z.literal("pesquisa"), input: z.object({ vaga: vagaSchema }) }),
  z.object({ bot: z.literal("financas"), input: z.object({ vaga: vagaSchema, pesquisa: pesquisaSchema }) }),
  z.object({ bot: z.literal("rh"), input: z.object({ vaga: vagaSchema, faixaAprovada: faixaSchema, pesquisa: pesquisaSchema }) }),
  z.object({ bot: z.literal("growth"), input: z.object({ vaga: vagaSchema, rh: rhSchema }) }),
]);

export async function GET() {
  return Response.json({ modo: temChave() ? "anthropic" : "mock" });
}

export async function POST(request: Request) {
  const corpo = pedidoSchema.safeParse(await request.json().catch(() => null));
  if (!corpo.success) return Response.json({ erro: "Pedido inválido." }, { status: 400 });
  const { bot, input } = corpo.data as { bot: BotId; input: BotInputs[BotId] };

  const mock = (aviso?: string) => Response.json({ modo: "mock", saida: executarMock(bot, input as never), ...(aviso ? { aviso } : {}) });
  if (!temChave()) return mock();

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "desconhecido";
  const limite = limites.consumir(ip);
  if (!limite.ok) return mock(`${limite.motivo}; usei o modo demonstração.`);

  try {
    const saida = await executarComClaude(new Anthropic(), bot, input as never);
    return Response.json({ modo: "anthropic", saida });
  } catch (erro) {
    // Qualquer falha do modelo, da rede ou do schema cai para o mock, sem expor detalhes.
    console.error(`[vocabots] bot ${bot} caiu para o mock:`, erro instanceof Error ? erro.message : erro);
    return mock("O Claude não respondeu a tempo; usei o modo demonstração neste passo.");
  }
}
