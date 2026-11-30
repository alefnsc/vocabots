import { brl } from "@/bots/texto";
import type { RunEvent, RunState } from "@/engine";
import { PASSO_APROVACAO } from "@/workflows/abrir-vaga";
import {
  BOT_IDS,
  BOT_NOMES,
  type Aprovacao,
  type BotId,
  type BotOutputs,
  type BotStatus,
  type BotView,
  type RunStatus,
  type TimelineItem,
  type VagaInput,
} from "./contracts";

const ehBot = (id: string): id is BotId => (BOT_IDS as readonly string[]).includes(id);

/** Status da tela: o log diz o que falta; `vivo` diz se há um worker conduzindo. */
export function statusDaExecucao(state: RunState, vivo: boolean): RunStatus {
  switch (state.status) {
    case "empty":
      return "vazio";
    case "completed":
      return "concluido";
    case "failed":
      return "falhou";
    case "waiting-signal":
      return "aguardando-aprovacao";
    case "running":
      return vivo ? "executando" : "interrompido";
  }
}

export function visaoDosBots(state: RunState, vivo: boolean): Record<BotId, BotView> {
  const visao = {} as Record<BotId, BotView>;
  for (const id of BOT_IDS) {
    const passo = state.steps[id];
    let status: BotStatus = "ocioso";
    if (passo) {
      status = (
        {
          scheduled: vivo ? "agendado" : "interrompido",
          running: vivo ? "executando" : "interrompido",
          backoff: "aguardando-retry",
          "timer-fired": "aguardando-retry",
          "waiting-signal": "ocioso",
          completed: "concluido",
          failed: "falhou",
        } as const
      )[passo.status];
    }
    visao[id] = { status, tentativa: passo?.attempt ?? 0 };
  }
  return visao;
}

export function resultadosDe(state: RunState): Partial<BotOutputs> {
  const resultados: Record<string, unknown> = {};
  for (const id of BOT_IDS) {
    if (state.steps[id]?.status === "completed") resultados[id] = state.steps[id].output;
  }
  return resultados as Partial<BotOutputs>;
}

export const vagaDe = (state: RunState) => (state.status === "empty" ? null : (state.input as VagaInput));

export const aprovacaoDe = (state: RunState) =>
  state.steps[PASSO_APROVACAO]?.status === "completed" ? (state.steps[PASSO_APROVACAO].output as Aprovacao) : null;

function resumoDaSaida(bot: BotId, output: unknown): string {
  const saida = output as BotOutputs[BotId];
  switch (bot) {
    case "pesquisa": {
      const s = saida as BotOutputs["pesquisa"];
      return `Faixa ${brl(s.faixa.min)} a ${brl(s.faixa.max)}, demanda ${s.demanda === "media" ? "média" : s.demanda}`;
    }
    case "financas": {
      const s = saida as BotOutputs["financas"];
      return `Faixa ${s.decisao}: ${brl(s.faixaRecomendada.min)} a ${brl(s.faixaRecomendada.max)}, custo de ${brl(s.custoNoTopo.total)} por mês no topo`;
    }
    case "rh": {
      const s = saida as BotOutputs["rh"];
      return `Descrição e ${s.perguntas.length} perguntas prontas; linguagem ${s.linguagem.aprovado ? "sem alertas" : `com ${s.linguagem.alertas.length} alerta(s)`}`;
    }
    case "growth": {
      const s = saida as BotOutputs["growth"];
      return `Anúncio pronto para ${s.canais.map((c) => c.canal).join(", ")}`;
    }
  }
}

/** Traduz cada evento do histórico em uma linha legível da linha do tempo. */
export function linhaDoTempo(events: readonly RunEvent[]): TimelineItem[] {
  return events.map((event): TimelineItem => {
    const base = { seq: event.seq, ts: event.ts, tipo: event.type };
    const bot = "stepId" in event && ehBot(event.stepId) ? event.stepId : undefined;
    const nome = bot ? BOT_NOMES[bot] : "Aprovação";
    const tentativa = "attempt" in event && event.attempt > 1 ? `Tentativa ${event.attempt}` : undefined;

    switch (event.type) {
      case "RunStarted": {
        const vaga = event.input as VagaInput;
        return { ...base, titulo: "Fluxo iniciado", detalhe: `${vaga.cargo} · ${vaga.cidade}/${vaga.uf} · teto ${brl(vaga.tetoMensal)}`, tom: "neutro" };
      }
      case "StepScheduled":
        return event.signal
          ? { ...base, titulo: "Aguardando aprovação humana", detalhe: "O fluxo fica parado aqui até alguém decidir.", tom: "espera" }
          : { ...base, bot, titulo: `${nome} entrou na fila`, detalhe: tentativa, tom: "neutro" };
      case "StepStarted":
        return { ...base, bot, titulo: `${nome} começou a trabalhar`, detalhe: tentativa, tom: "neutro" };
      case "StepCompleted":
        return { ...base, bot, titulo: `${nome} concluiu`, detalhe: bot ? resumoDaSaida(bot, event.output) : undefined, tom: "ok" };
      case "StepFailed":
        return {
          ...base,
          bot,
          titulo: event.reason === "interrupted" ? `${nome}: o worker caiu no meio do passo` : `${nome} falhou: ${event.error}`,
          detalhe: event.willRetry ? `Nova tentativa em ${((event.retryInMs ?? 0) / 1000).toLocaleString("pt-BR")} s (backoff)` : "Sem novas tentativas",
          tom: "erro",
        };
      case "TimerFired":
        return { ...base, bot, titulo: "Backoff encerrado", detalhe: `${nome} vai tentar de novo`, tom: "espera" };
      case "SignalReceived": {
        const aprovacao = event.payload as Aprovacao;
        return {
          ...base,
          titulo: aprovacao.decisao === "ajustar" ? "Faixa ajustada e aprovada por você" : "Faixa aprovada por você",
          detalhe: `${brl(aprovacao.faixa.min)} a ${brl(aprovacao.faixa.max)}`,
          tom: "ok",
        };
      }
      case "RunCompleted":
        return { ...base, titulo: "Fluxo concluído", detalhe: "Pacote da vaga pronto para download.", tom: "ok" };
      case "RunFailed":
        return { ...base, titulo: "Fluxo falhou", detalhe: event.error, tom: "erro" };
    }
  });
}
