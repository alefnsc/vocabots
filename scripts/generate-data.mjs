// Gerador dos dados sintéticos do Vocabots.
// Tudo aqui é inventado: empresa fictícia, números fictícios. Nenhum dado real.
// Uso: node scripts/generate-data.mjs  (reescreve data/*.json, sempre idêntico)

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const SEMENTE = 20261130;

/** PRNG pequeno e determinístico (mulberry32). */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const arredondar50 = (valor) => Math.round(valor / 50) * 50;

const UFS = [
  ["AC", "Acre", 0.86], ["AL", "Alagoas", 0.86], ["AP", "Amapá", 0.87], ["AM", "Amazonas", 0.94],
  ["BA", "Bahia", 0.92], ["CE", "Ceará", 0.92], ["DF", "Distrito Federal", 1.12], ["ES", "Espírito Santo", 0.98],
  ["GO", "Goiás", 0.95], ["MA", "Maranhão", 0.86], ["MT", "Mato Grosso", 0.95], ["MS", "Mato Grosso do Sul", 0.94],
  ["MG", "Minas Gerais", 1.0], ["PA", "Pará", 0.9], ["PB", "Paraíba", 0.87], ["PR", "Paraná", 1.02],
  ["PE", "Pernambuco", 0.93], ["PI", "Piauí", 0.85], ["RJ", "Rio de Janeiro", 1.1], ["RN", "Rio Grande do Norte", 0.88],
  ["RS", "Rio Grande do Sul", 1.02], ["RO", "Rondônia", 0.89], ["RR", "Roraima", 0.87], ["SC", "Santa Catarina", 1.05],
  ["SP", "São Paulo", 1.15], ["SE", "Sergipe", 0.87], ["TO", "Tocantins", 0.88],
];

// [id, nome neutro, apelidos, área, mediana de referência (pleno), demanda, nota]
const CARGOS = [
  ["dev-backend", "Pessoa Desenvolvedora Back-end", ["desenvolvedor back-end", "desenvolvedora back-end", "desenvolvedor backend", "programador back-end", "dev back-end", "backend"], "tecnologia", 9000, "alta", "Disputa forte por perfis de back-end; processos longos perdem gente."],
  ["dev-frontend", "Pessoa Desenvolvedora Front-end", ["desenvolvedor front-end", "desenvolvedora front-end", "desenvolvedor frontend", "programador front-end", "dev front-end", "frontend"], "tecnologia", 8200, "alta", "Perfis de front-end respondem bem a vagas com faixa salarial visível."],
  ["analista-dados", "Analista de Dados", ["analista de bi", "analista de business intelligence", "cientista de dados"], "tecnologia", 7200, "alta", "Procura crescente; quem domina SQL e visualização recebe várias propostas."],
  ["suporte-tecnico", "Analista de Suporte Técnico", ["suporte técnico", "técnico de suporte", "help desk", "analista de suporte"], "tecnologia", 3800, "media", "Oferta equilibrada; turno e modelo de trabalho pesam na decisão."],
  ["designer", "Designer de Produto", ["designer", "designer ux", "designer ui", "ux designer", "designer gráfico"], "criativo", 6500, "media", "Portfólio conta mais que tempo de casa; peça exemplos na triagem."],
  ["analista-marketing", "Analista de Marketing", ["marketing", "analista de marketing digital", "social media", "analista de growth"], "criativo", 4800, "media", "Muita oferta em nível júnior; pleno e sênior são mais raros."],
  ["analista-financeiro", "Analista Financeiro", ["financeiro", "analista de contas", "analista de contas a pagar", "analista contábil"], "administrativo", 5200, "media", "Mercado estável; fechamento mensal e conciliação são as habilidades mais pedidas."],
  ["assistente-administrativo", "Assistente Administrativo", ["auxiliar administrativo", "administrativo", "assistente de escritório"], "administrativo", 2600, "media", "Muitas candidaturas por vaga; a triagem precisa de perguntas objetivas."],
  ["analista-rh", "Analista de Recursos Humanos", ["analista de rh", "recursos humanos", "analista de pessoas", "analista de gente e gestão"], "administrativo", 4600, "media", "Perfis generalistas são comuns; recrutamento técnico é o diferencial."],
  ["analista-compras", "Analista de Compras", ["comprador", "compradora", "compras", "analista de suprimentos"], "administrativo", 4400, "baixa", "Poucas vagas abertas na região; candidaturas chegam devagar."],
  ["vendas", "Representante de Vendas", ["vendedor", "vendedora", "executivo de vendas", "executiva de vendas", "consultor de vendas", "vendas"], "comercial", 3900, "alta", "Rotatividade alta; deixe claro como funciona a comissão."],
  ["atendimento", "Atendente de Suporte ao Cliente", ["atendente", "atendimento ao cliente", "analista de atendimento", "sac"], "comercial", 2300, "alta", "Volume alto de candidaturas; escala e horário decidem a aceitação."],
  ["logistica", "Auxiliar de Logística", ["logística", "auxiliar de estoque", "estoquista", "auxiliar de expedição"], "operacoes", 2200, "media", "Proximidade do local de trabalho pesa muito na permanência."],
  ["entregas", "Motorista de Entregas", ["motorista", "motorista entregador", "entregador", "entregadora", "motoboy"], "operacoes", 2700, "alta", "Disputa com aplicativos de entrega; benefícios fixos ajudam a reter."],
];

const SENIORIDADES = { junior: 0.62, pleno: 1, senior: 1.5 };

function faixas(prng, medianaPleno) {
  const base = {};
  for (const [nivel, fator] of Object.entries(SENIORIDADES)) {
    const ruido = 0.97 + prng() * 0.06; // ±3%
    const mediana = arredondar50(medianaPleno * fator * ruido);
    base[nivel] = {
      min: arredondar50(mediana * 0.82),
      mediana,
      max: arredondar50(mediana * 1.22),
      amostra: 40 + Math.floor(prng() * 360),
    };
  }
  return base;
}

/** Devolve os dois datasets sem tocar no disco. Determinístico. */
export function gerar() {
  const prng = mulberry32(SEMENTE);

  const salarios = {
    meta: {
      sintetico: true,
      semente: SEMENTE,
      geradoEm: "2026-11-30 (data fixa; o gerador não lê o relógio)",
      aviso: "Dados sintéticos gerados por scripts/generate-data.mjs. Não representam salários reais de mercado.",
    },
    ufs: UFS.map(([sigla, nome, fator]) => ({ sigla, nome, fator })),
    cargos: CARGOS.map(([id, nome, aliases, area, mediana, demanda, nota]) => ({
      id,
      nome,
      aliases,
      area,
      base: faixas(prng, mediana),
      demanda,
      notas: [nota],
    })),
    generico: {
      id: "generico",
      nome: "Perfil genérico",
      aliases: [],
      area: "administrativo",
      base: faixas(prng, 3500),
      demanda: "media",
      notas: ["Cargo fora do dataset: a faixa usa um perfil genérico e merece revisão humana."],
    },
  };

  const pessoalOrcamento = 190000;
  const pessoalRealizado = arredondar50(pessoalOrcamento * (0.84 + prng() * 0.03));
  const empresa = {
    meta: {
      sintetico: true,
      semente: SEMENTE,
      aviso: "Empresa fictícia. Razão simplificado e inventado, só para a demonstração.",
    },
    nome: "Mercearia Jatobá",
    razaoSocial: "Mercearia Jatobá Comércio Digital Ltda. (empresa fictícia)",
    descricao: "mercearia de bairro com entregas pelo aplicativo próprio",
    cidade: "Campinas",
    uf: "SP",
    pessoas: 34,
    receitaMensal: 480000,
    centrosDeCusto: [
      { id: "pessoal", nome: "Pessoal", orcamentoMensal: pessoalOrcamento, realizadoMensal: pessoalRealizado },
      { id: "operacoes", nome: "Operações e entregas", orcamentoMensal: 150000, realizadoMensal: arredondar50(150000 * (0.9 + prng() * 0.08)) },
      { id: "marketing", nome: "Marketing", orcamentoMensal: 36000, realizadoMensal: arredondar50(36000 * (0.8 + prng() * 0.15)) },
      { id: "tecnologia", nome: "Tecnologia", orcamentoMensal: 42000, realizadoMensal: arredondar50(42000 * (0.85 + prng() * 0.1)) },
    ],
    percentualEncargos: 0.36,
    notaEncargos: "Percentual ilustrativo para a demonstração. Não é cálculo trabalhista.",
    beneficios: [
      { id: "vale-refeicao", nome: "Vale-refeição", valorMensal: 880 },
      { id: "vale-transporte", nome: "Vale-transporte ou auxílio home office", valorMensal: 300 },
      { id: "plano-saude", nome: "Plano de saúde", valorMensal: 520 },
    ],
    paginaDeVagas: "https://jatoba.example/vagas",
  };

  return { salarios, empresa };
}

const direto = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (direto) {
  const destino = join(dirname(fileURLToPath(import.meta.url)), "..", "data");
  const { salarios, empresa } = gerar();
  writeFileSync(join(destino, "salarios.json"), JSON.stringify(salarios, null, 2) + "\n");
  writeFileSync(join(destino, "empresa.json"), JSON.stringify(empresa, null, 2) + "\n");
  console.log(`dados sintéticos gravados em ${destino}`);
}
