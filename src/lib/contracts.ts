/**
 * Contratos compartilhados entre o motor, os bots e a tela.
 * Todos os valores monetários são em BRL, inteiros, por mês.
 */

export const BOT_IDS = ["pesquisa", "financas", "rh", "growth"] as const;
export type BotId = (typeof BOT_IDS)[number];

export const BOT_NOMES: Record<BotId, string> = {
  pesquisa: "Pesquisa",
  financas: "Finanças",
  rh: "RH",
  growth: "Growth",
};

export type Senioridade = "junior" | "pleno" | "senior";
export type ModeloTrabalho = "presencial" | "hibrido" | "remoto";
export type ModoProvedor = "mock" | "anthropic";

/** Entrada do formulário "Abrir uma vaga". */
export interface VagaInput {
  cargo: string;
  senioridade: Senioridade;
  cidade: string;
  /** Sigla da UF, ex.: "SP". */
  uf: string;
  modelo: ModeloTrabalho;
  /** Teto de orçamento: custo mensal total máximo da vaga (salário + encargos + benefícios). */
  tetoMensal: number;
}

/** Faixa de salário bruto mensal. */
export interface Faixa {
  min: number;
  max: number;
}

export interface PesquisaOutput {
  /** Cargo do dataset usado como referência. */
  cargoReferencia: string;
  correspondencia: "exata" | "aproximada" | "generica";
  faixa: Faixa;
  mediana: number;
  /** Tamanho da amostra sintética. */
  amostra: number;
  demanda: "baixa" | "media" | "alta";
  notas: string[];
  /** Sempre descreve o dataset sintético. */
  fonte: string;
}

export interface CustoMensal {
  salario: number;
  encargos: number;
  beneficios: number;
  total: number;
}

export interface FinancasOutput {
  decisao: "aprovada" | "ajustada";
  faixaProposta: Faixa;
  /** Igual à proposta quando aprovada; reduzida para caber no teto quando ajustada. */
  faixaRecomendada: Faixa;
  /** Custo mensal total no topo da faixa recomendada. */
  custoNoTopo: CustoMensal;
  /** Custo mensal total na base da faixa recomendada. */
  custoNaBase: CustoMensal;
  tetoMensal: number;
  /** Saldo mensal do centro de custo de pessoal no razão sintético, antes da vaga. */
  saldoPessoal: number;
  percentualEncargos: number;
  alertas: string[];
  justificativa: string;
  /** A conta é ilustrativa, não é cálculo trabalhista. */
  ilustrativo: true;
}

/** Payload do sinal humano de aprovação. */
export interface Aprovacao {
  decisao: "aprovar" | "ajustar";
  faixa: Faixa;
}

export interface AlertaLinguagem {
  termo: string;
  sugestao: string;
}

export interface RhOutput {
  titulo: string;
  resumo: string;
  responsabilidades: string[];
  requisitos: string[];
  beneficios: string[];
  faixaDivulgada: Faixa;
  /** Exatamente cinco perguntas de triagem. */
  perguntas: string[];
  linguagem: {
    aprovado: boolean;
    alertas: AlertaLinguagem[];
  };
  /** Descrição completa em Markdown. */
  descricaoMarkdown: string;
}

export type CanalId = "linkedin" | "whatsapp" | "post-curto";

export interface AnuncioCanal {
  id: CanalId;
  canal: string;
  limite: number;
  texto: string;
  /** Sempre igual a texto.length e menor ou igual ao limite. */
  caracteres: number;
}

export interface GrowthOutput {
  /** Exatamente três canais. */
  canais: AnuncioCanal[];
}

export interface BotInputs {
  pesquisa: { vaga: VagaInput };
  financas: { vaga: VagaInput; pesquisa: PesquisaOutput };
  rh: { vaga: VagaInput; faixaAprovada: Faixa; pesquisa: PesquisaOutput };
  growth: { vaga: VagaInput; rh: RhOutput };
}

export interface BotOutputs {
  pesquisa: PesquisaOutput;
  financas: FinancasOutput;
  rh: RhOutput;
  growth: GrowthOutput;
}

/** Como os bots "pensam": mock determinístico ou Claude via rota do servidor. */
export interface BotProvider {
  readonly mode: ModoProvedor;
  run<K extends BotId>(bot: K, input: BotInputs[K]): Promise<BotOutputs[K]>;
}

/** Pacote final para download. */
export interface PacoteFinal {
  vaga: VagaInput;
  aprovacao: Aprovacao;
  resultados: BotOutputs;
  geradoPor: string;
  dadosSinteticos: true;
}

// ---------------------------------------------------------------------------
// Modelo de visão da tela
// ---------------------------------------------------------------------------

export type BotStatus =
  | "ocioso"
  | "agendado"
  | "executando"
  | "aguardando-retry"
  | "interrompido"
  | "falhou"
  | "concluido";

export type RunStatus =
  | "vazio"
  | "executando"
  | "aguardando-aprovacao"
  | "interrompido"
  | "concluido"
  | "falhou";

export interface TimelineItem {
  seq: number;
  /** Epoch em ms. */
  ts: number;
  /** Nome do evento do log, ex.: "StepCompleted". */
  tipo: string;
  /** Bot dono do passo, quando houver. */
  bot?: BotId;
  titulo: string;
  detalhe?: string;
  tom: "neutro" | "ok" | "erro" | "espera";
}

export interface BotView {
  status: BotStatus;
  /** Tentativa atual (1 na primeira execução). 0 se nunca agendado. */
  tentativa: number;
}

/** Tudo que a tela precisa. Implementado por useRun(). */
export interface RunController {
  /** false até o log ser lido do IndexedDB. */
  pronto: boolean;
  status: RunStatus;
  modo: ModoProvedor;
  vaga: VagaInput | null;
  bots: Record<BotId, BotView>;
  resultados: Partial<BotOutputs>;
  aprovacao: Aprovacao | null;
  timeline: TimelineItem[];
  /** "Simular falha" armado: o próximo passo em execução vai cair. */
  falhaArmada: boolean;
  /** Mensagem curta para aria-live. */
  anuncio: string;
  erro: string | null;

  iniciar(vaga: VagaInput): void;
  aprovar(aprovacao: Aprovacao): void;
  simularFalha(): void;
  retomar(): void;
  /** Baixa o log de eventos como JSON. */
  exportar(): void;
  /** Importa um log exportado; rejeita com mensagem em `erro` se estiver corrompido. */
  importar(arquivo: File): Promise<void>;
  /** Apaga a execução atual e volta ao formulário. */
  novaVaga(): void;
  baixarPacote(formato: "md" | "json"): void;
  /** Conta ilustrativa de custo mensal para um salário (usada no cartão de aprovação). */
  calcularCusto(salario: number): CustoMensal;
}
