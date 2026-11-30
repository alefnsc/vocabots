"use client";

import { useState, type FormEvent } from "react";
import { UFS } from "@/bots/opcoes";
import type { ModeloTrabalho, RunController, Senioridade } from "@/lib/contracts";
import { Botao, Card } from "./ui";

const campo = "mt-1 block min-h-10 w-full rounded-lg border border-line bg-card px-3 text-sm text-ink";
const rotulo = "block text-sm font-medium";

export function VagaForm({ controller, cargos }: { controller: RunController; cargos: string[] }) {
  const [cargo, setCargo] = useState("Pessoa Desenvolvedora Back-end");
  const [senioridade, setSenioridade] = useState<Senioridade>("pleno");
  const [cidade, setCidade] = useState("Campinas");
  const [uf, setUf] = useState("SP");
  const [modelo, setModelo] = useState<ModeloTrabalho>("hibrido");
  const [teto, setTeto] = useState("14000");

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    controller.iniciar({ cargo: cargo.trim(), senioridade, cidade: cidade.trim(), uf, modelo, tetoMensal: Math.round(Number(teto)) });
  };

  return (
    <Card className="p-5 sm:p-6">
      <h2 className="text-xl font-semibold tracking-tight">Abrir uma vaga</h2>
      <p className="mt-1 text-sm text-muted">
        Preencha o pedido. Pesquisa, Finanças, RH e Growth cuidam do resto, e você aprova a faixa salarial no meio do caminho.
      </p>
      <form data-testid="form-vaga" onSubmit={enviar} className="mt-5 grid gap-4 sm:grid-cols-6">
        <label className={`${rotulo} sm:col-span-4`}>
          Cargo
          <input name="cargo" list="cargos-sugeridos" required minLength={2} maxLength={80} value={cargo} onChange={(e) => setCargo(e.target.value)} className={campo} />
          <datalist id="cargos-sugeridos">
            {cargos.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label className={`${rotulo} sm:col-span-2`}>
          Senioridade
          <select name="senioridade" value={senioridade} onChange={(e) => setSenioridade(e.target.value as Senioridade)} className={campo}>
            <option value="junior">Júnior</option>
            <option value="pleno">Pleno</option>
            <option value="senior">Sênior</option>
          </select>
        </label>
        <label className={`${rotulo} sm:col-span-3`}>
          Cidade
          <input name="cidade" required minLength={2} maxLength={60} value={cidade} onChange={(e) => setCidade(e.target.value)} className={campo} />
        </label>
        <label className={`${rotulo} sm:col-span-1`}>
          UF
          <select name="uf" value={uf} onChange={(e) => setUf(e.target.value)} className={campo}>
            {UFS.map((u) => (
              <option key={u.sigla} value={u.sigla} title={u.nome}>
                {u.sigla}
              </option>
            ))}
          </select>
        </label>
        <label className={`${rotulo} sm:col-span-2`}>
          Modelo de trabalho
          <select name="modelo" value={modelo} onChange={(e) => setModelo(e.target.value as ModeloTrabalho)} className={campo}>
            <option value="presencial">Presencial</option>
            <option value="hibrido">Híbrido</option>
            <option value="remoto">Remoto</option>
          </select>
        </label>
        <label className={`${rotulo} sm:col-span-3`}>
          Teto de orçamento mensal (R$)
          <input name="tetoMensal" type="number" inputMode="numeric" required min={1500} max={200000} step={50} value={teto} onChange={(e) => setTeto(e.target.value)} className={campo} aria-describedby="ajuda-teto" />
          <span id="ajuda-teto" className="mt-1 block text-xs font-normal text-muted">
            Custo total por mês: salário, encargos e benefícios.
          </span>
        </label>
        <div className="flex items-end sm:col-span-3">
          <Botao type="submit" variante="primario" data-testid="btn-iniciar" className="w-full">
            Iniciar fluxo
          </Botao>
        </div>
      </form>
    </Card>
  );
}
