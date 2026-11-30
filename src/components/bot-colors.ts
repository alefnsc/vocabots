import type { BotId } from "@/lib/contracts";

/** Um único tom roxo-acinzentado por Vocabot (os mesmos valores de globals.css). */
export const BOT_CORES: Record<BotId, string> = {
  pesquisa: "#5B5370",
  financas: "#6B5B7B",
  rh: "#4E4A63",
  growth: "#736585",
};

export const BOT_SIGLAS: Record<BotId, string> = { pesquisa: "P", financas: "F", rh: "RH", growth: "G" };

export const BOT_PAPEIS: Record<BotId, string> = {
  pesquisa: "Propõe a faixa salarial e a demanda",
  financas: "Confere a faixa com o orçamento",
  rh: "Escreve a vaga e a triagem",
  growth: "Prepara o anúncio para três canais",
};

/** Razão de contraste WCAG entre duas cores #RRGGBB. */
export function contraste(a: string, b: string): number {
  const luminancia = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [claro, escuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (escuro + 0.05);
}
