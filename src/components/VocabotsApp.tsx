"use client";

import type { RunController } from "@/lib/contracts";
import { ApprovalCard } from "./ApprovalCard";
import { BotCards } from "./BotCards";
import { Header } from "./Header";
import { Outputs } from "./Outputs";
import { Timeline } from "./Timeline";
import { VagaForm } from "./VagaForm";
import { Botao, Card } from "./ui";

export function VocabotsApp({ controller: c, cargos }: { controller: RunController; cargos: string[] }) {
  return (
    <div className="min-h-screen">
      <Header controller={c} />
      <p data-testid="live-region" aria-live="polite" className="sr-only">
        {c.anuncio}
      </p>

      <main className="mx-auto grid max-w-[1400px] gap-4 px-4 py-4 sm:px-6 lg:grid-cols-[250px_minmax(0,1fr)_minmax(0,400px)] lg:items-start">
        {/* No celular o centro (formulário, aprovação, retomada) vem primeiro. */}
        <div className="order-2 lg:order-none">
          <BotCards controller={c} />
        </div>

        <div className="order-1 flex min-w-0 flex-col gap-3 lg:order-none">
          {c.erro && (
            <p data-testid="erro" role="alert" className="rounded-xl border border-erro/30 bg-erro-bg px-4 py-3 text-sm text-erro">
              {c.erro}
            </p>
          )}

          {!c.pronto ? (
            <Card className="p-6" aria-busy="true">
              <p className="text-sm text-muted">Lendo o histórico salvo neste navegador…</p>
            </Card>
          ) : c.status === "vazio" ? (
            <VagaForm controller={c} cargos={cargos} />
          ) : (
            <>
              {c.status === "interrompido" && (
                <Card data-testid="banner-interrompido" role="status" className="entrar border-2 border-erro/40 p-4">
                  <h2 className="text-base font-semibold text-erro">Execução interrompida</h2>
                  <p className="mt-1 text-sm">
                    O worker parou no meio do fluxo. Nada se perdeu: o log de eventos está salvo e um worker novo continua do ponto exato, sem refazer os passos concluídos.
                  </p>
                  <Botao data-testid="btn-retomar-banner" variante="primario" className="mt-3" onClick={c.retomar}>
                    Retomar de onde parou
                  </Botao>
                </Card>
              )}
              {c.status === "falhou" && (
                <Card role="status" className="border-2 border-erro/40 p-4">
                  <h2 className="text-base font-semibold text-erro">O fluxo falhou</h2>
                  <p className="mt-1 text-sm">As tentativas do passo se esgotaram. Use “Nova vaga” para recomeçar.</p>
                </Card>
              )}
              {c.status === "aguardando-aprovacao" && <ApprovalCard controller={c} />}
              <Timeline itens={c.timeline} />
            </>
          )}
        </div>

        <div className="order-3 min-w-0 lg:order-none">
          <Outputs controller={c} />
        </div>
      </main>

      <footer className="mx-auto max-w-[1400px] px-4 pt-2 pb-8 text-xs text-muted sm:px-6">
        Empresa, salários e orçamento desta demo são dados sintéticos, gerados por um script com semente fixa. Nenhuma pessoa ou empresa real aparece aqui.
      </footer>
    </div>
  );
}
