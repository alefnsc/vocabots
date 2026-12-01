"use client";

import { useEffect, useRef, useState } from "react";
import type { RunController } from "@/lib/contracts";
import { vereditoFinancas } from "@/lib/veredito";
import { Botao, Card, Selo, reais } from "./ui";

const campo = "mt-1 block min-h-10 w-full rounded-lg border border-line bg-card px-3 text-sm text-ink";

export function ApprovalCard({ controller: c }: { controller: RunController }) {
  const pesquisa = c.resultados.pesquisa;
  const financas = c.resultados.financas;
  const titulo = useRef<HTMLHeadingElement>(null);
  const [min, setMin] = useState(String(financas?.faixaRecomendada.min ?? ""));
  const [max, setMax] = useState(String(financas?.faixaRecomendada.max ?? ""));

  useEffect(() => {
    titulo.current?.focus();
  }, []);

  if (!pesquisa || !financas || !c.vaga) return null;

  const nMin = Math.round(Number(min));
  const nMax = Math.round(Number(max));
  const valida = Number.isFinite(nMin) && Number.isFinite(nMax) && nMin > 0 && nMax > 0 && nMin <= nMax;
  const custo = valida ? c.calcularCusto(nMax) : null;
  const acimaDoTeto = custo !== null && custo.total > c.vaga.tetoMensal;
  const mudou = nMin !== financas.faixaRecomendada.min || nMax !== financas.faixaRecomendada.max;

  return (
    <Card data-testid="approval-card" aria-labelledby="titulo-aprovacao" className="entrar border-2 border-espera/40 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="titulo-aprovacao" ref={titulo} tabIndex={-1} className="text-lg font-semibold tracking-tight">
          Sua aprovação: faixa salarial
        </h2>
        <Selo tom="espera">o fluxo está parado esperando você</Selo>
      </div>

      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        <div className="rounded-lg bg-soft p-3">
          <dt className="text-xs font-medium text-muted">Pesquisa propôs</dt>
          <dd className="mt-0.5 font-semibold">
            {reais(pesquisa.faixa.min)} a {reais(pesquisa.faixa.max)}
          </dd>
          <dd className="text-xs text-muted">mediana {reais(pesquisa.mediana)}</dd>
        </div>
        <div className="rounded-lg bg-soft p-3">
          <dt className="text-xs font-medium text-muted">
            Finanças: {vereditoFinancas(financas).rotulo.toLowerCase()} no teto, recomenda
          </dt>
          <dd className="mt-0.5 font-semibold">
            {reais(financas.faixaRecomendada.min)} a {reais(financas.faixaRecomendada.max)}
          </dd>
          <dd className="text-xs text-muted">teto de {reais(financas.tetoMensal)} por mês</dd>
        </div>
      </dl>
      <p className="mt-3 text-sm">{financas.justificativa}</p>
      {financas.alertas.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm text-espera">
          {financas.alertas.map((alerta) => (
            <li key={alerta}>Atenção: {alerta}</li>
          ))}
        </ul>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Mínimo (R$)
          <input data-testid="faixa-min" type="number" inputMode="numeric" min={50} step={50} value={min} onChange={(e) => setMin(e.target.value)} className={campo} />
        </label>
        <label className="block text-sm font-medium">
          Máximo (R$)
          <input data-testid="faixa-max" type="number" inputMode="numeric" min={50} step={50} value={max} onChange={(e) => setMax(e.target.value)} className={campo} />
        </label>
      </div>
      <p data-testid="custo-ao-vivo" role="status" className={`mt-2 text-sm ${!valida || acimaDoTeto ? "text-erro" : "text-muted"}`}>
        {!valida
          ? "Informe uma faixa válida: mínimo e máximo positivos, mínimo menor ou igual ao máximo."
          : acimaDoTeto
            ? `Acima do teto: com máximo de ${reais(nMax)} a vaga custa ${reais(custo.total)} por mês (teto ${reais(c.vaga.tetoMensal)}). Conta ilustrativa.`
            : `Dentro do teto: com máximo de ${reais(nMax)} a vaga custa ${reais(custo!.total)} por mês. Conta ilustrativa.`}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <Botao data-testid="btn-aprovar" variante="primario" onClick={() => c.aprovar({ decisao: "aprovar", faixa: financas.faixaRecomendada })}>
          Aprovar faixa recomendada
        </Botao>
        <Botao data-testid="btn-ajustar" disabled={!valida || !mudou} onClick={() => c.aprovar({ decisao: "ajustar", faixa: { min: nMin, max: nMax } })}>
          Ajustar e aprovar
        </Botao>
      </div>
    </Card>
  );
}
