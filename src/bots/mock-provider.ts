import type { BotId, BotInputs, BotOutputs, BotProvider } from "@/lib/contracts";
import { financasMock } from "./mock/financas";
import { growthMock } from "./mock/growth";
import { pesquisaMock } from "./mock/pesquisa";
import { rhMock } from "./mock/rh";
import { validarSaida } from "./schemas";

const BOTS: { [K in BotId]: (input: BotInputs[K]) => BotOutputs[K] } = {
  pesquisa: pesquisaMock,
  financas: financasMock,
  rh: rhMock,
  growth: growthMock,
};

/** Executa um bot no modo demonstração, já validando a saída contra o schema. */
export function executarMock<K extends BotId>(bot: K, input: BotInputs[K]): BotOutputs[K] {
  return validarSaida(bot, BOTS[bot](input));
}

/** Provedor "mock": determinístico, sem chave, sem rede. */
export function createMockProvider(): BotProvider {
  return {
    mode: "mock",
    run: async (bot, input) => executarMock(bot, input),
  };
}
