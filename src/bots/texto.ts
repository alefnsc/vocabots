/** Minúsculas, sem acentos, espaços simples: base de toda comparação de texto. */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const moeda = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** R$ 4.500 (sem centavos, com espaço comum). */
export function brl(valor: number): string {
  return `R$ ${moeda.format(valor)}`;
}

/** Corta em limite de caracteres, em fronteira de palavra, com reticências. */
export function limitar(texto: string, limite: number): string {
  if (texto.length <= limite) return texto;
  const corte = texto.slice(0, limite - 1);
  const ultimoEspaco = corte.lastIndexOf(" ");
  return `${(ultimoEspaco > limite * 0.6 ? corte.slice(0, ultimoEspaco) : corte).trimEnd()}…`;
}

export const SENIORIDADE_ROTULO = { junior: "Júnior", pleno: "Pleno", senior: "Sênior" } as const;
export const MODELO_ROTULO = { presencial: "Presencial", hibrido: "Híbrido", remoto: "Remoto" } as const;
