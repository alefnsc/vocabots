import type { AnuncioCanal, BotInputs, CanalId, GrowthOutput } from "@/lib/contracts";
import empresa from "../../../data/empresa.json";
import { MODELO_ROTULO, brl, limitar, normalizar } from "../texto";

export const CANAIS: Record<CanalId, { canal: string; limite: number }> = {
  linkedin: { canal: "LinkedIn", limite: 1300 },
  whatsapp: { canal: "WhatsApp", limite: 500 },
  "post-curto": { canal: "Post curto", limite: 280 },
};

const slug = (texto: string) => normalizar(texto).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function anuncio(id: CanalId, texto: string): AnuncioCanal {
  const { canal, limite } = CANAIS[id];
  const final = limitar(texto, limite);
  return { id, canal, limite, texto: final, caracteres: final.length };
}

/** Bot Growth (modo demonstração): o anúncio em três canais, cada um no seu limite. */
export function growthMock({ vaga, rh }: BotInputs["growth"]): GrowthOutput {
  const cargo = vaga.cargo.trim();
  const faixa = `${brl(rh.faixaDivulgada.min)} a ${brl(rh.faixaDivulgada.max)}`;
  const regime = MODELO_ROTULO[vaga.modelo].toLowerCase();
  const local = `${vaga.cidade}/${vaga.uf}`;
  const link = `${empresa.paginaDeVagas}/${slug(`${cargo} ${vaga.senioridade}`)}`;
  const destaques = rh.responsabilidades.slice(0, 3).map((r) => `• ${r}`).join("\n");

  const linkedin = [
    `A ${empresa.nome} está contratando: ${rh.titulo}`,
    rh.resumo,
    `No dia a dia você vai:\n${destaques}`,
    `Salário: ${faixa} por mês, divulgado desde o primeiro contato.\nBenefícios: ${rh.beneficios.join("; ")}.`,
    `Processo curto: cinco perguntas por escrito e uma conversa. Toda candidatura recebe resposta.`,
    `Candidate-se: ${link}`,
    `#vagas #${slug(vaga.cidade).replace(/-/g, "")} #contratando`,
  ].join("\n\n");

  const whatsapp = [
    `*Vaga aberta na ${empresa.nome}*`,
    `${rh.titulo}`,
    `Salário: ${faixa} por mês + benefícios.`,
    `Trabalho ${regime} em ${local}.`,
    `Conhece alguém? Encaminhe esta mensagem.`,
    `Candidaturas: ${link}`,
  ].join("\n");

  const postCurto = `Vaga aberta na ${empresa.nome}: ${cargo}, ${regime}, ${local}. Salário de ${faixa}. Candidate-se: ${link} #vagas`;

  return { canais: [anuncio("linkedin", linkedin), anuncio("whatsapp", whatsapp), anuncio("post-curto", postCurto)] };
}
