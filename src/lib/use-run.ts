"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { calcularCustoMensal, createMockProvider, montarPacote, pacoteParaMarkdown, vagaSchema } from "@/bots";
import { createRemoteProvider, descobrirModo } from "@/bots/remote-provider";
import {
  DEFAULT_RETRY_POLICY,
  IndexedDbStore,
  type LogStore,
  MemoryStore,
  type RunEvent,
  Worker,
  exportLog,
  fold,
  parseLog,
} from "@/engine";
import {
  ERROS_NAO_REPETIVEIS,
  PASSOS,
  SINAL_APROVACAO,
  TASK_QUEUE,
  WORKFLOW_ABRIR_VAGA,
  criarWorkflowAbrirVaga,
} from "@/workflows/abrir-vaga";
import type { Aprovacao, BotOutputs, BotProvider, ModoProvedor, RunController, VagaInput } from "./contracts";
import { aprovacaoDe, linhaDoTempo, resultadosDe, statusDaExecucao, vagaDe, visaoDosBots } from "./visao";

/** Pausa de cada bot no modo demonstração, para dar tempo de ver o fluxo. */
const PENSAR_MS = 1400;
/** Tempo máximo entre o passo começar e a "queda" simulada do worker. */
const QUEDA_MS = 500;

const esperar = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function baixar(nome: string, conteudo: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const novoRunId = () => `vaga-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/**
 * Liga a tela ao worker durável. O estado mostrado é sempre derivado do
 * histórico de eventos; este hook só guarda o histórico e se há worker vivo.
 */
export function useRun(provedor?: BotProvider): RunController {
  const [pronto, setPronto] = useState(false);
  const [eventos, setEventos] = useState<readonly RunEvent[]>([]);
  const [vivo, setVivo] = useState(false);
  const [falhaArmada, setFalhaArmada] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [modo, setModo] = useState<ModoProvedor>("mock");

  const store = useRef<LogStore | null>(null);
  const worker = useRef<Worker | null>(null);
  const armada = useRef(false);
  const pensarMs = useRef(PENSAR_MS);
  const provider = useRef<BotProvider>(provedor ?? createMockProvider());

  /** Um worker novo, como um processo que acabou de subir: sem memória, só o store. */
  const criarWorker = useCallback(() => {
    worker.current?.crash();
    const novo = new Worker({
      workflow: criarWorkflowAbrirVaga(provider.current, () => esperar(pensarMs.current)),
      store: store.current!,
      taskQueue: TASK_QUEUE,
      retryPolicy: { ...DEFAULT_RETRY_POLICY, nonRetryableErrorTypes: ERROS_NAO_REPETIVEIS },
    });
    novo.subscribe((evento) => {
      if (worker.current !== novo) return;
      setEventos(novo.history);
      if (evento.type === "StepStarted" && armada.current) {
        armada.current = false;
        // Cai na metade do passo que acabou de começar, nunca depois dele.
        const passo = evento.stepId;
        setTimeout(() => {
          setFalhaArmada(false);
          if (worker.current !== novo || novo.state.steps[passo]?.status !== "running") return;
          novo.crash();
          setVivo(false);
        }, Math.min(QUEDA_MS, pensarMs.current / 2));
      }
    });
    worker.current = novo;
    return novo;
  }, []);

  const conduzir = useCallback((w: Worker, acao: () => Promise<unknown>) => {
    setVivo(true);
    setErro(null);
    acao()
      .catch((e: unknown) => setErro(e instanceof Error ? e.message : String(e)))
      .finally(() => {
        if (worker.current === w) {
          setEventos(w.history);
          setVivo(false);
        }
      });
  }, []);

  // Ao abrir a página: lê o histórico salvo. Nada é reexecutado aqui.
  useEffect(() => {
    let cancelado = false;
    (async () => {
      const atraso = Number(new URLSearchParams(window.location.search).get("atraso"));
      if (Number.isFinite(atraso) && atraso > 0) pensarMs.current = Math.min(atraso, 10_000);
      const armazenamento = typeof indexedDB === "undefined" ? new MemoryStore() : new IndexedDbStore();
      store.current = armazenamento;
      if (provedor) setModo(provedor.mode);
      else if ((await descobrirModo()) === "anthropic" && !cancelado) {
        // Há chave no servidor: os bots chamam o Claude por /api/bot, com o mock como reserva.
        provider.current = createRemoteProvider();
        setModo("anthropic");
      }
      try {
        const atual = await armazenamento.getCurrent();
        if (atual) {
          const w = criarWorker();
          await w.load(atual);
          if (!cancelado) setEventos(w.history);
        }
      } catch (e) {
        if (!cancelado) setErro(`Não foi possível ler a execução salva: ${e instanceof Error ? e.message : String(e)}`);
      }
      if (!cancelado) setPronto(true);
    })();
    return () => {
      cancelado = true;
      worker.current?.crash();
    };
  }, [criarWorker, provedor]);

  const estado = useMemo(() => fold(eventos), [eventos]);
  const status = statusDaExecucao(estado, vivo);
  const timeline = useMemo(() => linhaDoTempo(eventos), [eventos]);
  const resultados = useMemo(() => resultadosDe(estado), [estado]);
  const bots = useMemo(() => visaoDosBots(estado, vivo), [estado, vivo]);
  const vaga = vagaDe(estado);
  const aprovacao = aprovacaoDe(estado);

  const iniciar = useCallback(
    (entrada: VagaInput) => {
      const validada = vagaSchema.safeParse(entrada);
      if (!validada.success) {
        setErro("Confira os campos do formulário: há um valor inválido.");
        return;
      }
      const w = criarWorker();
      const runId = novoRunId();
      conduzir(w, async () => {
        await w.start(runId, validada.data, `${WORKFLOW_ABRIR_VAGA}/${runId}`);
        await store.current!.setCurrent(runId);
        await w.run();
      });
    },
    [conduzir, criarWorker],
  );

  const aprovar = useCallback(
    (decisao: Aprovacao) => {
      const w = worker.current;
      if (w) conduzir(w, () => w.signal(SINAL_APROVACAO, decisao));
    },
    [conduzir],
  );

  const simularFalha = useCallback(() => {
    const w = worker.current;
    if (!w) return;
    const emAndamento = Object.values(w.state.steps).some((s) => s.status === "running");
    if (w.alive && emAndamento) {
      w.crash();
      setVivo(false);
      setFalhaArmada(false);
      armada.current = false;
    } else {
      armada.current = !armada.current;
      setFalhaArmada(armada.current);
    }
  }, []);

  const retomar = useCallback(() => {
    const runId = estado.runId;
    if (!runId) return;
    const w = criarWorker();
    conduzir(w, async () => {
      await w.load(runId);
      setEventos(w.history);
      await w.run();
    });
  }, [conduzir, criarWorker, estado.runId]);

  const exportar = useCallback(() => {
    if (eventos.length === 0) return;
    const arquivo = exportLog(eventos, Date.now());
    baixar(`vocabots-historico-${arquivo.runId}.json`, JSON.stringify(arquivo, null, 2), "application/json");
  }, [eventos]);

  const importar = useCallback(
    async (arquivo: File) => {
      setErro(null);
      const lido = parseLog(await arquivo.text(), { workflow: WORKFLOW_ABRIR_VAGA, stepIds: [...PASSOS] });
      if (!lido.ok) {
        setErro(`Importação recusada. ${lido.error}`);
        return;
      }
      try {
        worker.current?.crash();
        armada.current = false;
        setFalhaArmada(false);
        await store.current!.remove(lido.runId);
        await store.current!.append(lido.runId, lido.events);
        await store.current!.setCurrent(lido.runId);
        const w = criarWorker();
        await w.load(lido.runId);
        setEventos(w.history);
        setVivo(false);
      } catch (e) {
        setErro(`Não foi possível importar: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
    [criarWorker],
  );

  const novaVaga = useCallback(() => {
    const runId = worker.current?.state.runId;
    worker.current?.crash();
    worker.current = null;
    armada.current = false;
    setFalhaArmada(false);
    setEventos([]);
    setVivo(false);
    setErro(null);
    void (async () => {
      if (runId) await store.current?.remove(runId);
      await store.current?.setCurrent(null);
    })();
  }, []);

  const baixarPacote = useCallback(
    (formato: "md" | "json") => {
      if (!vaga || !aprovacao || estado.status !== "completed") return;
      const pacote = montarPacote(vaga, aprovacao, resultados as BotOutputs, modo);
      if (formato === "json") baixar("vocabots-pacote-da-vaga.json", JSON.stringify(pacote, null, 2), "application/json");
      else baixar("vocabots-pacote-da-vaga.md", pacoteParaMarkdown(pacote), "text/markdown");
    },
    [aprovacao, estado.status, modo, resultados, vaga],
  );

  const ultimo = timeline.at(-1);
  const anuncio =
    status === "interrompido"
      ? "Execução interrompida. O histórico está salvo; use Retomar."
      : ultimo
        ? `${ultimo.titulo}${ultimo.detalhe ? `. ${ultimo.detalhe}` : ""}`
        : "";

  return {
    pronto,
    status,
    modo,
    vaga,
    bots,
    resultados,
    aprovacao,
    timeline,
    falhaArmada,
    anuncio,
    erro,
    iniciar,
    aprovar,
    simularFalha,
    retomar,
    exportar,
    importar,
    novaVaga,
    baixarPacote,
    calcularCusto: calcularCustoMensal,
  };
}
