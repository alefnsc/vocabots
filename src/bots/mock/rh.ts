import type { BotInputs, Faixa, RhOutput, Senioridade } from "@/lib/contracts";
import empresa from "../../../data/empresa.json";
import { verificarLinguagem } from "../linguagem";
import { MODELO_ROTULO, SENIORIDADE_ROTULO, brl } from "../texto";
import { encontrarCargo } from "./pesquisa";

interface Modelo {
  missao: string;
  responsabilidades: string[];
  requisitos: string[];
  /** Pergunta técnica de triagem, por senioridade. */
  pergunta: Record<Senioridade, string>;
  /** Pergunta prática da área. */
  perguntaPratica: string;
}

const MODELOS: Record<string, Modelo> = {
  tecnologia: {
    missao: "manter e evoluir os sistemas que fazem os pedidos chegarem à casa de quem compra",
    responsabilidades: [
      "Construir e manter funcionalidades do aplicativo de pedidos e dos sistemas internos.",
      "Escrever testes automatizados e revisar o código de colegas.",
      "Investigar falhas em produção e registrar a causa raiz.",
      "Conversar com operações e atendimento para entender o problema antes de programar.",
      "Documentar decisões técnicas em linguagem simples.",
    ],
    requisitos: [
      "Experiência prática com desenvolvimento de software em equipe.",
      "Familiaridade com controle de versão, testes e revisão de código.",
      "Noções de banco de dados e de APIs.",
      "Comunicação clara por escrito.",
    ],
    pergunta: {
      junior: "Conte sobre um projeto (de estudo ou de trabalho) em que você escreveu código do início ao fim. Qual foi a parte mais difícil?",
      pleno: "Descreva uma falha em produção que você ajudou a resolver. Como achou a causa e o que mudou depois?",
      senior: "Descreva uma decisão de arquitetura que você conduziu. Quais alternativas descartou e por quê?",
    },
    perguntaPratica: "Quais linguagens e ferramentas você usa hoje no dia a dia, e há quanto tempo?",
  },
  criativo: {
    missao: "fazer mais gente do bairro conhecer, entender e escolher a nossa loja",
    responsabilidades: [
      "Planejar e produzir peças e campanhas para os canais da loja.",
      "Acompanhar os números de cada ação e ajustar o que não funciona.",
      "Manter a identidade visual e o tom de voz consistentes.",
      "Trabalhar junto de atendimento e operações para comunicar promoções e mudanças.",
      "Organizar o calendário de publicações do mês.",
    ],
    requisitos: [
      "Portfólio ou exemplos de trabalhos anteriores.",
      "Domínio das ferramentas de criação e de análise usadas na área.",
      "Boa escrita em português.",
      "Organização para lidar com várias entregas na semana.",
    ],
    pergunta: {
      junior: "Mostre um trabalho seu de que você se orgulha e explique o que faria diferente hoje.",
      pleno: "Conte sobre uma campanha ou projeto que você conduziu. Como mediu o resultado?",
      senior: "Como você decide onde investir o orçamento do mês? Dê um exemplo real de escolha difícil.",
    },
    perguntaPratica: "Você pode compartilhar um link de portfólio ou dois exemplos de trabalhos recentes?",
  },
  administrativo: {
    missao: "manter as contas, os contratos e a rotina do escritório em ordem para a loja funcionar sem sustos",
    responsabilidades: [
      "Cuidar das rotinas da área com prazos e conferência dos lançamentos.",
      "Manter planilhas e controles atualizados e fáceis de consultar.",
      "Preparar relatórios mensais para a gestão.",
      "Atender fornecedores e colegas com clareza e registro do combinado.",
      "Apontar riscos e propor melhorias nos processos.",
    ],
    requisitos: [
      "Experiência com rotinas administrativas ou financeiras.",
      "Planilhas eletrônicas em nível intermediário.",
      "Atenção a detalhes e respeito a prazos.",
      "Discrição no trato de informações internas.",
    ],
    pergunta: {
      junior: "Conte sobre uma rotina que você organizou (no trabalho, nos estudos ou em casa). Como garantiu que nada ficasse para trás?",
      pleno: "Descreva um erro de processo que você encontrou e corrigiu. Como percebeu o problema?",
      senior: "Conte sobre um processo que você redesenhou. O que mudou nos números depois?",
    },
    perguntaPratica: "Quais sistemas e planilhas você usa hoje, e para quê?",
  },
  comercial: {
    missao: "atender bem quem compra e trazer novos clientes para a loja",
    responsabilidades: [
      "Atender clientes pelos canais da loja com agilidade e cordialidade.",
      "Registrar cada atendimento ou negociação no sistema.",
      "Resolver problemas de pedidos junto de operações.",
      "Acompanhar metas semanais e combinar ajustes com a liderança.",
      "Levar para o time o que os clientes mais pedem e reclamam.",
    ],
    requisitos: [
      "Experiência com atendimento ao público ou vendas.",
      "Boa comunicação falada e escrita.",
      "Facilidade com sistemas de atendimento e mensagens.",
      "Paciência e clareza em situações de conflito.",
    ],
    pergunta: {
      junior: "Conte sobre uma vez em que você ajudou alguém a resolver um problema. O que fez primeiro?",
      pleno: "Descreva um atendimento ou uma venda difícil que terminou bem. O que virou o jogo?",
      senior: "Como você organiza a rotina de um time para bater a meta sem piorar o atendimento?",
    },
    perguntaPratica: "Você tem disponibilidade para escala aos sábados, com folga compensada na semana?",
  },
  operacoes: {
    missao: "fazer cada pedido sair certo, inteiro e no horário",
    responsabilidades: [
      "Separar, conferir e despachar pedidos seguindo o roteiro do dia.",
      "Manter o estoque organizado e avisar sobre faltas e avarias.",
      "Cuidar dos equipamentos e seguir as normas de segurança.",
      "Registrar entregas e ocorrências no aplicativo.",
      "Tratar clientes e colegas com respeito em todas as entregas.",
    ],
    requisitos: [
      "Experiência com estoque, expedição ou entregas.",
      "Pontualidade e cuidado com mercadorias.",
      "Uso básico de aplicativos no celular.",
      "Habilitação compatível, quando a função exigir condução de veículo.",
    ],
    pergunta: {
      junior: "Conte sobre um trabalho ou tarefa em que pontualidade era essencial. Como você se organizava?",
      pleno: "Descreva uma situação em que um pedido deu errado. O que você fez para resolver?",
      senior: "Como você organizaria as rotas e a equipe em um dia com o dobro de pedidos?",
    },
    perguntaPratica: "Qual é a sua disponibilidade de horário e como você chega até o local de trabalho?",
  },
};

const REQUISITO_NIVEL: Record<Senioridade, string> = {
  junior: "Vontade de aprender; não exigimos experiência longa na função.",
  pleno: "Autonomia para conduzir as próprias entregas do começo ao fim.",
  senior: "Experiência em orientar colegas e em decidir com informação incompleta.",
};

/** Bot RH (modo demonstração): descrição da vaga, triagem e checagem de linguagem. */
export function rhMock({ vaga, faixaAprovada }: BotInputs["rh"]): RhOutput {
  const { cargo } = encontrarCargo(vaga.cargo);
  const modelo = MODELOS[cargo.area] ?? MODELOS.administrativo;
  const nivel = SENIORIDADE_ROTULO[vaga.senioridade];
  const regime = MODELO_ROTULO[vaga.modelo];
  const local = `${vaga.cidade}/${vaga.uf}`;

  const titulo = `${vaga.cargo.trim()} ${nivel} · ${regime} · ${local}`;
  const resumo = `A ${empresa.nome} é uma ${empresa.descricao}, com ${empresa.pessoas} pessoas no time. Procuramos alguém para ${modelo.missao}.`;
  const responsabilidades = modelo.responsabilidades;
  const requisitos = [...modelo.requisitos, REQUISITO_NIVEL[vaga.senioridade]];
  const faixaTexto = `${brl(faixaAprovada.min)} a ${brl(faixaAprovada.max)}`;

  const perguntas = [
    modelo.pergunta[vaga.senioridade],
    modelo.perguntaPratica,
    vaga.modelo === "remoto"
      ? "A vaga é remota. Você tem um espaço e conexão adequados para trabalhar de casa?"
      : `A vaga é ${regime.toLowerCase()} em ${local}. Essa rotina funciona para você?`,
    `A faixa salarial é de ${faixaTexto} por mês. Ela está dentro do que você procura?`,
    "A partir de quando você poderia começar?",
  ];

  return fecharRh({ titulo, resumo, responsabilidades, requisitos, perguntas }, faixaAprovada);
}

/** Parte "escrita" da saída do RH; o resto é derivado por regra. */
export interface TextoRh {
  titulo: string;
  resumo: string;
  responsabilidades: string[];
  requisitos: string[];
  perguntas: string[];
}

/**
 * Fecha a saída do RH a partir do texto: benefícios e faixa vêm dos dados,
 * o Markdown é montado aqui e a checagem de linguagem é sempre por regras.
 */
export function fecharRh({ titulo, resumo, responsabilidades, requisitos, perguntas }: TextoRh, faixaAprovada: Faixa): RhOutput {
  const beneficios = empresa.beneficios.map((b) => `${b.nome} (${brl(b.valorMensal)} por mês)`);
  const faixaTexto = `${brl(faixaAprovada.min)} a ${brl(faixaAprovada.max)}`;
  const lista = (itens: string[]) => itens.map((item) => `- ${item}`).join("\n");
  const descricaoMarkdown = [
    `# ${titulo}`,
    resumo,
    `## O que você vai fazer\n${lista(responsabilidades)}`,
    `## O que esperamos\n${lista(requisitos)}`,
    `## O que oferecemos\n- Salário de ${faixaTexto} por mês\n${lista(beneficios)}`,
    `## Como é o processo\nCinco perguntas de triagem por escrito, uma conversa com a liderança e uma resposta para toda pessoa candidata.`,
  ].join("\n\n");

  return {
    titulo,
    resumo,
    responsabilidades,
    requisitos,
    beneficios,
    faixaDivulgada: faixaAprovada,
    perguntas,
    linguagem: verificarLinguagem([descricaoMarkdown, ...perguntas].join("\n")),
    descricaoMarkdown,
  };
}
