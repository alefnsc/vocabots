import type { ButtonHTMLAttributes, ReactNode } from "react";
import { BOT_NOMES, type BotId } from "@/lib/contracts";
import { BOT_SIGLAS } from "./bot-colors";

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
export const reais = (valor: number) => moeda.format(valor);

export const corDoBot = (bot: BotId) => `var(--bot-${bot})`;

export function Card({ children, className = "", ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLElement>) {
  return (
    <section className={`rounded-xl border border-line bg-card shadow-[0_1px_2px_rgba(30,26,43,0.04)] ${className}`} {...rest}>
      {children}
    </section>
  );
}

type Variante = "primario" | "secundario" | "alerta";

const VARIANTES: Record<Variante, string> = {
  primario: "bg-primario text-white hover:bg-[#3f3b52] border-transparent",
  secundario: "bg-card text-ink border-line hover:bg-soft",
  alerta: "bg-erro text-white border-transparent hover:bg-[#8f2a35]",
};

export function Botao({ variante = "secundario", className = "", ...rest }: { variante?: Variante } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${VARIANTES[variante]} ${className}`}
      {...rest}
    />
  );
}

export function Avatar({ bot, tamanho = "md" }: { bot: BotId; tamanho?: "sm" | "md" }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-lg font-semibold text-white ${tamanho === "md" ? "size-10 text-sm" : "size-6 text-[10px]"}`}
      style={{ background: corDoBot(bot) }}
      title={BOT_NOMES[bot]}
    >
      {BOT_SIGLAS[bot]}
    </span>
  );
}

export function Selo({ children, tom = "neutro", ...rest }: { children: ReactNode; tom?: "neutro" | "ok" | "erro" | "espera" } & React.HTMLAttributes<HTMLSpanElement>) {
  const tons = {
    neutro: "bg-soft text-muted",
    ok: "bg-ok-bg text-ok",
    erro: "bg-erro-bg text-erro",
    espera: "bg-espera-bg text-espera",
  };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${tons[tom]}`} {...rest}>
      {children}
    </span>
  );
}
