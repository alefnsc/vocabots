import type { ReactNode } from "react";
import { BOT_NOMES, type BotId, type RunController } from "@/lib/contracts";
import { vereditoFinancas } from "@/lib/veredito";
import { BOT_PAPEIS } from "./bot-colors";
import { Avatar, Botao, Card, Selo, reais } from "./ui";

const DEMANDA = { baixa: "baixa", media: "média", alta: "alta" } as const;

function Painel({ bot, pronto, children }: { bot: BotId; pronto: boolean; children: ReactNode }) {
  return (
    <Card data-testid={`output-${bot}`} data-pronto={pronto} aria-labelledby={`saida-${bot}`} className="p-4">
      <div className="flex items-center gap-2">
        <Avatar bot={bot} tamanho="sm" />
        <h3 id={`saida-${bot}`} className="text-sm font-semibold">
          {BOT_NOMES[bot]}
        </h3>
      </div>
      {pronto ? <div className="entrar mt-3 space-y-2 text-sm">{children}</div> : <p className="mt-2 text-xs text-muted">{BOT_PAPEIS[bot]}. A saída aparece aqui.</p>}
    </Card>
  );
}

const Lista = ({ itens }: { itens: string[] }) => (
  <ul className="list-disc space-y-1 pl-4 text-[13px] text-muted">
    {itens.map((item) => (
      <li key={item}>{item}</li>
    ))}
  </ul>
);

const Sub = ({ children }: { children: ReactNode }) => <h4 className="pt-1 text-xs font-semibold tracking-wide text-muted uppercase">{children}</h4>;

export function Outputs({ controller: c }: { controller: RunController }) {
  const { pesquisa, financas, rh, growth } = c.resultados;
  return (
    <section aria-labelledby="titulo-saidas" className="flex flex-col gap-2.5">
      <h2 id="titulo-saidas" className="text-xs font-semibold tracking-wide text-muted uppercase">
        O que cada bot entregou
      </h2>

      {c.status === "concluido" && (
        <Card data-testid="pacote-final" className="entrar border-2 border-ok/40 p-4">
          <h3 className="text-sm font-semibold text-ok">Pacote da vaga pronto</h3>
          <p className="mt-1 text-sm text-muted">Faixa aprovada, descrição, cinco perguntas de triagem e o anúncio para três canais, em um arquivo só.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Botao data-testid="btn-baixar-md" variante="primario" onClick={() => c.baixarPacote("md")}>
              Baixar Markdown
            </Botao>
            <Botao data-testid="btn-baixar-json" onClick={() => c.baixarPacote("json")}>
              Baixar JSON
            </Botao>
          </div>
        </Card>
      )}

      <Painel bot="pesquisa" pronto={!!pesquisa}>
        {pesquisa && (
          <>
            <p className="text-base font-semibold">
              {reais(pesquisa.faixa.min)} a {reais(pesquisa.faixa.max)}
            </p>
            <p className="text-[13px] text-muted">
              Mediana {reais(pesquisa.mediana)} · demanda {DEMANDA[pesquisa.demanda]} · amostra de {pesquisa.amostra} registros
            </p>
            <Lista itens={pesquisa.notas} />
            <p className="text-xs text-muted">Fonte: {pesquisa.fonte}</p>
          </>
        )}
      </Painel>

      <Painel bot="financas" pronto={!!financas}>
        {financas && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Selo tom={vereditoFinancas(financas).tom} data-testid="veredito-financas">
                {vereditoFinancas(financas).rotulo}
              </Selo>
              <Selo>conta ilustrativa</Selo>
            </div>
            <table className="w-full text-[13px]">
              <caption className="pb-1 text-left text-xs text-muted">Custo mensal no topo da faixa recomendada</caption>
              <tbody>
                {[
                  ["Salário", financas.custoNoTopo.salario],
                  [`Encargos (${Math.round(financas.percentualEncargos * 100)}%)`, financas.custoNoTopo.encargos],
                  ["Benefícios", financas.custoNoTopo.beneficios],
                ].map(([rotulo, valor]) => (
                  <tr key={rotulo} className="border-t border-line/70">
                    <th scope="row" className="py-1 text-left font-normal text-muted">{rotulo}</th>
                    <td className="py-1 text-right tabular-nums">{reais(valor as number)}</td>
                  </tr>
                ))}
                <tr className="border-t border-line font-semibold">
                  <th scope="row" className="py-1 text-left">Total</th>
                  <td className="py-1 text-right tabular-nums">{reais(financas.custoNoTopo.total)}</td>
                </tr>
                <tr className="border-t border-line/70 text-muted">
                  <th scope="row" className="py-1 text-left font-normal">Teto informado</th>
                  <td className="py-1 text-right tabular-nums">{reais(financas.tetoMensal)}</td>
                </tr>
              </tbody>
            </table>
            <p className="text-[13px] text-muted">{financas.justificativa}</p>
            {financas.alertas.map((alerta) => (
              <p key={alerta} className="text-[13px] text-espera">Atenção: {alerta}</p>
            ))}
          </>
        )}
      </Painel>

      <Painel bot="rh" pronto={!!rh}>
        {rh && (
          <>
            <p className="font-semibold">{rh.titulo}</p>
            <p className="text-[13px] text-muted">{rh.resumo}</p>
            <p className="text-[13px]">
              Faixa divulgada: <strong>{reais(rh.faixaDivulgada.min)} a {reais(rh.faixaDivulgada.max)}</strong>
            </p>
            <Sub>Responsabilidades</Sub>
            <Lista itens={rh.responsabilidades} />
            <Sub>Requisitos</Sub>
            <Lista itens={rh.requisitos} />
            <Sub>Benefícios</Sub>
            <Lista itens={rh.beneficios} />
            <Sub>Cinco perguntas de triagem</Sub>
            <ol className="list-decimal space-y-1 pl-4 text-[13px] text-muted">
              {rh.perguntas.map((pergunta) => (
                <li key={pergunta}>{pergunta}</li>
              ))}
            </ol>
            <Sub>Linguagem inclusiva (checagem por regras)</Sub>
            {rh.linguagem.aprovado ? (
              <p className="text-[13px] text-ok">Nenhum termo sinalizado.</p>
            ) : (
              <ul className="space-y-1 text-[13px] text-espera">
                {rh.linguagem.alertas.map((alerta) => (
                  <li key={alerta.termo}>
                    “{alerta.termo}”: prefira {alerta.sugestao}.
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Painel>

      <Painel bot="growth" pronto={!!growth}>
        {growth && (
          <p data-testid="aviso-rascunho" className="text-[13px] text-muted">
            Rascunhos. Nada é publicado sozinho: publicar em cada canal é uma decisão sua.
          </p>
        )}
        {growth?.canais.map((canal) => (
          <div key={canal.id}>
            <div className="flex items-baseline justify-between gap-2">
              <Sub>{canal.canal}</Sub>
              <span className="text-xs text-muted tabular-nums">
                {canal.caracteres}/{canal.limite} caracteres
              </span>
            </div>
            <p className="mt-1 max-h-40 overflow-y-auto rounded-lg bg-soft p-2.5 text-[13px] leading-relaxed break-words whitespace-pre-wrap" tabIndex={0}>
              {canal.texto}
            </p>
          </div>
        ))}
      </Painel>
    </section>
  );
}
