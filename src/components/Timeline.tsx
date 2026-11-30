"use client";

import { useEffect, useRef } from "react";
import type { TimelineItem } from "@/lib/contracts";
import { Card, corDoBot } from "./ui";

const hora = (ts: number) => new Date(ts).toLocaleTimeString("pt-BR", { hour12: false });

const TOM: Record<TimelineItem["tom"], string> = {
  neutro: "text-ink",
  ok: "text-ok",
  erro: "text-erro",
  espera: "text-espera",
};

export function Timeline({ itens }: { itens: TimelineItem[] }) {
  const fim = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const lista = fim.current;
    if (lista) lista.scrollTop = lista.scrollHeight;
  }, [itens.length]);

  return (
    <Card aria-labelledby="titulo-timeline" className="flex min-h-0 flex-col">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-line px-4 py-3">
        <h2 id="titulo-timeline" className="text-sm font-semibold">
          Histórico de eventos
        </h2>
        <p className="text-xs text-muted">{itens.length} eventos · o estado da tela é um fold deste log</p>
      </div>
      <ol ref={fim} data-testid="timeline" className="max-h-[460px] overflow-y-auto px-4 py-2" tabIndex={0} aria-label="Eventos da execução, do mais antigo ao mais novo">
        {itens.map((item) => (
          <li key={item.seq} data-testid="timeline-item" data-tipo={item.tipo} className="entrar grid grid-cols-[4.2rem_1fr] gap-x-3 border-b border-line/60 py-2 last:border-0">
            <time className="pt-0.5 font-mono text-[11px] text-muted" dateTime={new Date(item.ts).toISOString()}>
              {hora(item.ts)}
            </time>
            <div className="min-w-0">
              <p className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-medium ${TOM[item.tom]}`}>
                {item.bot && <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: corDoBot(item.bot) }} />}
                <span>{item.titulo}</span>
                <code className="rounded bg-soft px-1.5 py-0.5 font-mono text-[10px] font-normal text-muted">
                  #{item.seq} {item.tipo}
                </code>
              </p>
              {item.detalhe && <p className="mt-0.5 text-xs break-words text-muted">{item.detalhe}</p>}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}
