import { BOT_NOMES, type BotId, type BotStatus, type RunController } from "@/lib/contracts";
import { BOT_PAPEIS } from "./bot-colors";
import { Avatar, Card, Selo, corDoBot } from "./ui";

const STATUS: Record<BotStatus, { rotulo: string; tom: "neutro" | "ok" | "erro" | "espera" }> = {
  ocioso: { rotulo: "Aguardando", tom: "neutro" },
  agendado: { rotulo: "Na fila", tom: "neutro" },
  executando: { rotulo: "Trabalhando…", tom: "espera" },
  "aguardando-retry": { rotulo: "Nova tentativa em instantes", tom: "espera" },
  interrompido: { rotulo: "Interrompido", tom: "erro" },
  falhou: { rotulo: "Falhou", tom: "erro" },
  concluido: { rotulo: "Concluído", tom: "ok" },
};

function BotCard({ bot, controller: c }: { bot: BotId; controller: RunController }) {
  const { status, tentativa } = c.bots[bot];
  const ativo = status === "executando";
  return (
    <Card
      data-testid={`bot-card-${bot}`}
      data-status={status}
      className={`relative overflow-hidden p-3.5 pl-5 transition-shadow ${ativo ? "shadow-[0_4px_16px_rgba(30,26,43,0.10)]" : ""}`}
    >
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5" style={{ background: corDoBot(bot) }} />
      <div className="flex items-start gap-3">
        <Avatar bot={bot} />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm leading-tight font-semibold">{BOT_NOMES[bot]}</h3>
          <p className="mt-0.5 text-xs text-muted">{BOT_PAPEIS[bot]}</p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Selo tom={STATUS[status].tom}>
              {ativo && <span aria-hidden="true" className="pulso size-1.5 rounded-full bg-current" />}
              {STATUS[status].rotulo}
            </Selo>
            {tentativa > 1 && <span className="text-xs text-muted">tentativa {tentativa}</span>}
          </div>
        </div>
      </div>
    </Card>
  );
}

function MarcoAprovacao({ controller: c }: { controller: RunController }) {
  const estado = c.aprovacao ? "aprovada" : c.status === "aguardando-aprovacao" ? "aguardando você" : "pendente";
  const tom = c.aprovacao ? "text-ok" : c.status === "aguardando-aprovacao" ? "text-espera" : "text-muted";
  return (
    <li className="flex items-center gap-2 px-1 text-xs" data-testid="marco-aprovacao">
      <span aria-hidden="true" className="h-px flex-1 bg-line" />
      <span className={`font-medium ${tom}`}>Aprovação humana: {estado}</span>
      <span aria-hidden="true" className="h-px flex-1 bg-line" />
    </li>
  );
}

export function BotCards({ controller }: { controller: RunController }) {
  return (
    <section aria-labelledby="titulo-bots">
      <h2 id="titulo-bots" className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">
        Os quatro Vocabots
      </h2>
      <ol className="flex flex-col gap-2.5">
        <li><BotCard bot="pesquisa" controller={controller} /></li>
        <li><BotCard bot="financas" controller={controller} /></li>
        <MarcoAprovacao controller={controller} />
        <li><BotCard bot="rh" controller={controller} /></li>
        <li><BotCard bot="growth" controller={controller} /></li>
      </ol>
      <p data-testid="aviso-armazenamento" className="mt-3 rounded-lg bg-soft px-3 py-2 text-xs leading-relaxed text-muted">
        Nesta demo o log de eventos fica no seu navegador (IndexedDB). Recarregue a página no meio do fluxo: nada se perde, e Retomar continua de onde parou.
      </p>
    </section>
  );
}
