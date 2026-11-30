import type { BotInputs, PesquisaOutput } from "@/lib/contracts";
import salarios from "../../../data/salarios.json";
import { SENIORIDADE_ROTULO, normalizar } from "../texto";

type Cargo = (typeof salarios.cargos)[number];

const IGNORADAS = new Set(["de", "da", "do", "das", "dos", "e", "a", "o", "em", "para", "pessoa", "jr", "pl", "sr", "junior", "pleno", "senior"]);
/** Títulos que aparecem em muitos cargos valem menos na comparação. */
const GENERICAS = new Set(["analista", "assistente", "auxiliar", "tecnico", "representante"]);

const tokens = (texto: string) => normalizar(texto).split(/[^a-z0-9]+/).filter((t) => t && !IGNORADAS.has(t));

function pontuar(cargoDigitado: string, cargo: Cargo): number {
  const digitados = new Set(tokens(cargoDigitado));
  let melhor = 0;
  for (const nome of [cargo.nome, ...cargo.aliases]) {
    let pontos = 0;
    for (const token of new Set(tokens(nome))) {
      if (digitados.has(token)) pontos += GENERICAS.has(token) ? 0.5 : 1;
    }
    melhor = Math.max(melhor, pontos);
  }
  return melhor;
}

/** Acha o cargo do dataset que corresponde ao texto digitado. */
export function encontrarCargo(cargoDigitado: string): { cargo: Cargo | typeof salarios.generico; correspondencia: PesquisaOutput["correspondencia"] } {
  const alvo = normalizar(cargoDigitado);
  const exato = salarios.cargos.find((c) => [c.nome, ...c.aliases].some((nome) => normalizar(nome) === alvo));
  if (exato) return { cargo: exato, correspondencia: "exata" };

  let melhor: Cargo | null = null;
  let pontos = 0;
  for (const cargo of salarios.cargos) {
    const p = pontuar(cargoDigitado, cargo);
    if (p > pontos) [melhor, pontos] = [cargo, p];
  }
  if (melhor && pontos >= 1) return { cargo: melhor, correspondencia: "aproximada" };
  return { cargo: salarios.generico, correspondencia: "generica" };
}

const arredondar50 = (valor: number) => Math.round(valor / 50) * 50;

const DEMANDA_TEXTO = { baixa: "baixa", media: "média", alta: "alta" } as const;

/** Bot Pesquisa (modo demonstração): faixa e demanda a partir do dataset sintético. */
export function pesquisaMock({ vaga }: BotInputs["pesquisa"]): PesquisaOutput {
  const { cargo, correspondencia } = encontrarCargo(vaga.cargo);
  const base = cargo.base[vaga.senioridade];
  const uf = salarios.ufs.find((u) => u.sigla === vaga.uf);
  // Vaga remota disputa gente do país inteiro: usa a referência nacional.
  const fator = vaga.modelo === "remoto" ? 1 : (uf?.fator ?? 1);

  const mediana = arredondar50(base.mediana * fator);
  const faixa = { min: arredondar50(base.min * fator), max: arredondar50(base.max * fator) };
  const demanda = cargo.demanda as PesquisaOutput["demanda"];
  const nivel = SENIORIDADE_ROTULO[vaga.senioridade].toLowerCase();

  const notas = [
    vaga.modelo === "remoto"
      ? `Faixa para ${cargo.nome}, nível ${nivel}, com referência nacional (vaga remota).`
      : `Faixa para ${cargo.nome}, nível ${nivel}, ajustada para ${uf?.nome ?? vaga.uf} (fator regional ${fator.toFixed(2).replace(".", ",")}).`,
    `Demanda ${DEMANDA_TEXTO[demanda]} na base sintética. ${cargo.notas[0]}`,
  ];
  if (correspondencia === "aproximada") notas.push(`"${vaga.cargo}" não está no dataset; usei o cargo mais próximo: ${cargo.nome}.`);
  if (correspondencia === "generica") notas.push(`"${vaga.cargo}" não está no dataset; a faixa vem de um perfil genérico e pede revisão humana.`);

  return {
    cargoReferencia: cargo.nome,
    correspondencia,
    faixa,
    mediana,
    amostra: base.amostra,
    demanda,
    notas,
    fonte: `Dataset sintético de salários (semente ${salarios.meta.semente}), gerado por scripts/generate-data.mjs.`,
  };
}
