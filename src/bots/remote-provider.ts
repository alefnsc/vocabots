import type { BotId, BotInputs, BotOutputs, BotProvider, ModoProvedor } from "@/lib/contracts";
import { executarMock } from "./mock-provider";
import { validarSaida } from "./schemas";

/**
 * Provedor do navegador para o modo `anthropic`: chama /api/bot.
 * Se a rota falhar ou devolver lixo, o bot roda no modo demonstração local.
 */
export function createRemoteProvider(fetcher: typeof fetch = fetch): BotProvider & { ultimoModo: () => ModoProvedor } {
  let ultimo: ModoProvedor = "anthropic";
  return {
    mode: "anthropic",
    ultimoModo: () => ultimo,
    async run<K extends BotId>(bot: K, input: BotInputs[K]): Promise<BotOutputs[K]> {
      try {
        const resposta = await fetcher("/api/bot", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ bot, input }),
        });
        if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
        const corpo = (await resposta.json()) as { modo: ModoProvedor; saida: unknown };
        ultimo = corpo.modo;
        return validarSaida(bot, corpo.saida);
      } catch {
        ultimo = "mock";
        return executarMock(bot, input);
      }
    },
  };
}

/** Pergunta ao servidor se há chave configurada. Sem resposta, fica no modo demonstração. */
export async function descobrirModo(fetcher: typeof fetch = fetch): Promise<ModoProvedor> {
  try {
    const resposta = await fetcher("/api/bot", { cache: "no-store" });
    const corpo = (await resposta.json()) as { modo?: string };
    return corpo.modo === "anthropic" ? "anthropic" : "mock";
  } catch {
    return "mock";
  }
}
