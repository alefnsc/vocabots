"use client";

import { useRef } from "react";
import type { RunController, RunStatus } from "@/lib/contracts";
import { Botao, Selo } from "./ui";

const STATUS: Record<RunStatus, { rotulo: string; tom: "neutro" | "ok" | "erro" | "espera" }> = {
  vazio: { rotulo: "Pronto para começar", tom: "neutro" },
  executando: { rotulo: "Executando", tom: "neutro" },
  "aguardando-aprovacao": { rotulo: "Aguardando sua aprovação", tom: "espera" },
  interrompido: { rotulo: "Interrompido", tom: "erro" },
  concluido: { rotulo: "Concluído", tom: "ok" },
  falhou: { rotulo: "Falhou", tom: "erro" },
};

export function Header({ controller: c }: { controller: RunController }) {
  const arquivo = useRef<HTMLInputElement>(null);
  const temExecucao = c.status !== "vazio";
  const podeFalhar = c.status === "executando" || c.status === "aguardando-aprovacao";

  return (
    <header className="border-b border-line bg-card">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="grid size-9 grid-cols-2 gap-0.5 overflow-hidden rounded-lg">
            <span style={{ background: "var(--bot-pesquisa)" }} />
            <span style={{ background: "var(--bot-financas)" }} />
            <span style={{ background: "var(--bot-rh)" }} />
            <span style={{ background: "var(--bot-growth)" }} />
          </span>
          <div>
            <h1 className="text-lg leading-tight font-semibold tracking-tight">Vocabots</h1>
            <p className="text-xs text-muted">Quatro agentes, um fluxo durável</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Selo tom={STATUS[c.status].tom} data-testid="run-status" data-status={c.status}>
            {c.status === "executando" && <span aria-hidden="true" className="pulso size-1.5 rounded-full bg-current" />}
            {STATUS[c.status].rotulo}
          </Selo>
          <Selo data-testid="badge-modo">{c.modo === "mock" ? "modo demonstração" : "Claude ao vivo · a IA pode errar"}</Selo>
          <Selo data-testid="badge-sinteticos">dados sintéticos</Selo>
        </div>

        <nav aria-label="Ações da execução" className="flex flex-wrap items-center gap-2 lg:ml-auto">
          <Botao
            data-testid="btn-nova-vaga"
            onClick={() => {
              if (!temExecucao || window.confirm("Apagar a execução atual e começar uma nova vaga?")) c.novaVaga();
            }}
          >
            Nova vaga
          </Botao>
          <Botao
            data-testid="btn-simular-falha"
            variante={c.falhaArmada ? "alerta" : "secundario"}
            aria-pressed={c.falhaArmada}
            disabled={!podeFalhar}
            onClick={c.simularFalha}
            title="Derruba o worker no meio do próximo passo"
          >
            {c.falhaArmada ? "Falha armada" : "Simular falha"}
          </Botao>
          <Botao data-testid="btn-retomar" variante={c.status === "interrompido" ? "primario" : "secundario"} disabled={c.status !== "interrompido"} onClick={c.retomar}>
            Retomar
          </Botao>
          <Botao data-testid="btn-exportar" disabled={!temExecucao} onClick={c.exportar}>
            Exportar
          </Botao>
          <Botao data-testid="btn-importar" onClick={() => arquivo.current?.click()}>
            Importar
          </Botao>
          <input
            ref={arquivo}
            data-testid="input-importar"
            type="file"
            accept="application/json,.json"
            className="sr-only"
            tabIndex={-1}
            aria-label="Arquivo de histórico para importar"
            onChange={(e) => {
              const escolhido = e.target.files?.[0];
              if (escolhido) void c.importar(escolhido);
              e.target.value = "";
            }}
          />
        </nav>
      </div>
    </header>
  );
}
