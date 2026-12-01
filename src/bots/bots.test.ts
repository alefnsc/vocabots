import { describe, expect, it } from "vitest";
import type { BotOutputs, VagaInput } from "@/lib/contracts";
import {
  BENEFICIOS_MENSAIS,
  CANAIS,
  CARGOS_SUGERIDOS,
  PERCENTUAL_ENCARGOS,
  SALDO_PESSOAL,
  UFS,
  calcularCustoMensal,
  createMockProvider,
  encontrarCargo,
  executarMock,
  montarPacote,
  pacoteParaMarkdown,
  SaidaInvalidaError,
  salarioMaximoParaTeto,
  validarSaida,
  vagaSchema,
  verificarLinguagem,
} from "./index";

const vagaBase: VagaInput = {
  cargo: "Pessoa Desenvolvedora Back-end",
  senioridade: "pleno",
  cidade: "Campinas",
  uf: "SP",
  modelo: "hibrido",
  tetoMensal: 14000,
};

/** Roda os quatro bots em sequência, como o workflow faz. */
function fluxo(vaga: VagaInput, ajuste?: { min: number; max: number }) {
  const pesquisa = executarMock("pesquisa", { vaga });
  const financas = executarMock("financas", { vaga, pesquisa });
  const faixaAprovada = ajuste ?? financas.faixaRecomendada;
  const rh = executarMock("rh", { vaga, faixaAprovada, pesquisa });
  const growth = executarMock("growth", { vaga, rh });
  return { pesquisa, financas, rh, growth } satisfies BotOutputs;
}

describe("custo mensal (conta ilustrativa)", () => {
  it("usa os parâmetros do razão sintético", () => {
    expect(PERCENTUAL_ENCARGOS).toBe(0.36);
    expect(BENEFICIOS_MENSAIS).toBe(1700);
    expect(SALDO_PESSOAL).toBe(25000);
  });

  it("soma salário, encargos e benefícios", () => {
    expect(calcularCustoMensal(9000)).toEqual({ salario: 9000, encargos: 3240, beneficios: 1700, total: 13940 });
    expect(calcularCustoMensal(2250)).toEqual({ salario: 2250, encargos: 810, beneficios: 1700, total: 4760 });
  });

  it("acha o maior salário que cabe no teto, em múltiplos de R$ 50", () => {
    expect(salarioMaximoParaTeto(14000)).toBe(9000);
    expect(calcularCustoMensal(9000).total).toBeLessThanOrEqual(14000);
    expect(calcularCustoMensal(9050).total).toBeGreaterThan(14000);
    expect(salarioMaximoParaTeto(13940)).toBe(9000); // exatamente no limite
    expect(salarioMaximoParaTeto(13939)).toBe(8950);
    expect(salarioMaximoParaTeto(1000)).toBe(0); // nem os benefícios cabem
  });

  it("para qualquer teto, o resultado cabe e o próximo degrau não cabe", () => {
    for (let teto = 1500; teto <= 40000; teto += 137) {
      const salario = salarioMaximoParaTeto(teto);
      if (salario > 0) expect(calcularCustoMensal(salario).total).toBeLessThanOrEqual(teto);
      expect(calcularCustoMensal(salario + 50).total).toBeGreaterThan(teto);
    }
  });
});

describe("bot Pesquisa", () => {
  it("acha o cargo por nome exato, apelido, aproximação ou cai no perfil genérico", () => {
    expect(encontrarCargo("Pessoa Desenvolvedora Back-end").correspondencia).toBe("exata");
    expect(encontrarCargo("desenvolvedor BACK-END")).toMatchObject({ correspondencia: "exata", cargo: { id: "dev-backend" } });
    expect(encontrarCargo("Analista Financeiro de Contas")).toMatchObject({ correspondencia: "aproximada", cargo: { id: "analista-financeiro" } });
    expect(encontrarCargo("Motorista")).toMatchObject({ cargo: { id: "entregas" } });
    expect(encontrarCargo("Analista de Sustentabilidade").correspondencia).toBe("generica");
    expect(encontrarCargo("Astronauta").correspondencia).toBe("generica");
  });

  it("aplica o fator da UF, e a referência nacional em vaga remota", () => {
    const sp = executarMock("pesquisa", { vaga: vagaBase });
    const pi = executarMock("pesquisa", { vaga: { ...vagaBase, uf: "PI", cidade: "Teresina" } });
    const remoto = executarMock("pesquisa", { vaga: { ...vagaBase, modelo: "remoto" } });
    expect(sp.mediana).toBeGreaterThan(remoto.mediana);
    expect(remoto.mediana).toBeGreaterThan(pi.mediana);
    expect(sp).toMatchObject({ mediana: 10350, faixa: { min: 8500, max: 12650 }, demanda: "alta" });
    expect(sp.fonte).toMatch(/sintético/);
  });

  it("avisa nas notas quando o cargo não está no dataset", () => {
    const saida = executarMock("pesquisa", { vaga: { ...vagaBase, cargo: "Astronauta" } });
    expect(saida.notas.join(" ")).toMatch(/perfil genérico/);
  });
});

describe("bot Finanças", () => {
  it("aprova quando o topo da faixa cabe no teto", () => {
    const { financas, pesquisa } = fluxo({ ...vagaBase, tetoMensal: 25000 });
    expect(financas.decisao).toBe("aprovada");
    expect(financas.faixaRecomendada).toEqual(pesquisa.faixa);
    expect(financas.custoNoTopo.total).toBeLessThanOrEqual(25000);
    expect(financas.alertas).toEqual([]);
    expect(financas.ilustrativo).toBe(true);
  });

  it("ajusta o topo da faixa para caber no teto", () => {
    const { financas } = fluxo(vagaBase);
    expect(financas.decisao).toBe("ajustada");
    expect(financas.faixaProposta).toEqual({ min: 8500, max: 12650 });
    expect(financas.faixaRecomendada).toEqual({ min: 8500, max: 9000 });
    expect(financas.custoNoTopo.total).toBe(13940);
    expect(financas.justificativa).toContain("R$ 9.000");
    expect(financas.alertas.join(" ")).toMatch(/abaixo da mediana/);
  });

  it("alerta quando o teto fica abaixo do mínimo de mercado", () => {
    const { financas } = fluxo({ ...vagaBase, tetoMensal: 8000 });
    expect(financas.decisao).toBe("ajustada");
    expect(financas.faixaRecomendada.max).toBe(salarioMaximoParaTeto(8000));
    expect(financas.faixaRecomendada.min).toBeLessThanOrEqual(financas.faixaRecomendada.max);
    expect(financas.alertas.join(" ")).toMatch(/abaixo do mínimo de mercado/);
  });

  it("alerta quando o custo passa do saldo do centro de custo de pessoal", () => {
    const { financas } = fluxo({ ...vagaBase, senioridade: "senior", tetoMensal: 60000 });
    expect(financas.custoNoTopo.total).toBeGreaterThan(SALDO_PESSOAL);
    expect(financas.alertas.join(" ")).toMatch(/saldo mensal/);
  });
});

describe("bot RH", () => {
  it("escreve a vaga com a faixa aprovada e cinco perguntas", () => {
    const { rh } = fluxo(vagaBase, { min: 8500, max: 8800 });
    expect(rh.faixaDivulgada).toEqual({ min: 8500, max: 8800 });
    expect(rh.perguntas).toHaveLength(5);
    expect(rh.titulo).toContain("Pessoa Desenvolvedora Back-end Pleno");
    expect(rh.descricaoMarkdown).toContain("R$ 8.500 a R$ 8.800");
    expect(rh.descricaoMarkdown).toContain("## O que você vai fazer");
    expect(rh.linguagem).toEqual({ aprovado: true, alertas: [] });
  });

  it("muda as perguntas com a área e a senioridade", () => {
    const tecnologia = fluxo(vagaBase).rh.perguntas[0];
    const senior = fluxo({ ...vagaBase, senioridade: "senior", tetoMensal: 40000 }).rh.perguntas[0];
    const vendas = fluxo({ ...vagaBase, cargo: "Representante de Vendas" }).rh.perguntas[0];
    expect(new Set([tecnologia, senior, vendas]).size).toBe(3);
  });

  it("sinaliza um cargo digitado com marca de gênero", () => {
    const { rh } = fluxo({ ...vagaBase, cargo: "Desenvolvedor Back-end" });
    expect(rh.linguagem.aprovado).toBe(false);
    expect(rh.linguagem.alertas).toEqual([{ termo: "desenvolvedor", sugestao: "pessoa desenvolvedora" }]);
  });
});

describe("checagem de linguagem inclusiva (por regras)", () => {
  it("aponta termos marcados e sugere alternativa", () => {
    const { aprovado, alertas } = verificarLinguagem("Procuramos vendedor jovem, de boa aparência, RECÉM-FORMADO. O candidato deve ser ninja.");
    expect(aprovado).toBe(false);
    expect(alertas.map((a) => a.termo)).toEqual(["vendedor", "o candidato", "jovem", "boa aparencia", "recem-formado", "ninja"]);
    expect(alertas.every((a) => a.sugestao.length > 3)).toBe(true);
  });

  it("não confunde formas neutras com as marcadas", () => {
    expect(verificarLinguagem("Pessoa desenvolvedora, pessoa candidata, pessoa de vendas, analista de compras.").aprovado).toBe(true);
    expect(verificarLinguagem("Vendedora e programadora").aprovado).toBe(true);
  });

  it("não repete o mesmo termo", () => {
    expect(verificarLinguagem("desenvolvedor e outro desenvolvedor").alertas).toHaveLength(1);
  });
});

describe("bot Growth", () => {
  it("entrega três canais, cada um dentro do seu limite", () => {
    const { growth } = fluxo(vagaBase);
    expect(growth.canais.map((c) => c.id)).toEqual(["linkedin", "whatsapp", "post-curto"]);
    for (const canal of growth.canais) {
      expect(canal.limite).toBe(CANAIS[canal.id].limite);
      expect(canal.caracteres).toBe(canal.texto.length);
      expect(canal.caracteres).toBeLessThanOrEqual(canal.limite);
      expect(canal.texto).toContain("R$ 8.500 a R$ 9.000");
    }
  });

  it("corta em fronteira de palavra quando o texto não cabe", () => {
    const vaga = { ...vagaBase, cargo: "Analista de Suporte Técnico de Sistemas Internos e Atendimento Avançado ao Cliente", cidade: "São José do Rio Preto das Flores" };
    const curto = fluxo(vaga).growth.canais[2];
    expect(curto.caracteres).toBeLessThanOrEqual(280);
    expect(curto.texto.endsWith("…")).toBe(true);
  });
});

describe("todas as saídas do modo demonstração cumprem o schema", () => {
  const cargos = [...CARGOS_SUGERIDOS, "Desenvolvedor Back-end", "Astronauta", "Gerente de Loja"];
  const ufs = ["SP", "PI", "DF"];

  it("para uma matriz de cargos, senioridades, UFs, modelos e tetos", () => {
    let combinacoes = 0;
    for (const cargo of cargos) {
      for (const senioridade of ["junior", "pleno", "senior"] as const) {
        for (const uf of ufs) {
          for (const tetoMensal of [1500, 6000, 14000, 90000]) {
            const modelo = (["presencial", "hibrido", "remoto"] as const)[combinacoes % 3];
            const vaga: VagaInput = { cargo, senioridade, cidade: "Cidade Exemplo", uf, modelo, tetoMensal };
            expect(vagaSchema.safeParse(vaga).success).toBe(true);
            const saidas = fluxo(vaga); // executarMock valida cada saída e lança se falhar
            expect(saidas.financas.custoNoTopo.total <= tetoMensal || saidas.financas.faixaRecomendada.max === 50).toBe(true);
            expect(saidas.rh.perguntas).toHaveLength(5);
            combinacoes++;
          }
        }
      }
    }
    expect(combinacoes).toBe(cargos.length * 3 * 3 * 4);
  });

  it("é determinístico: mesma entrada, mesma saída", () => {
    expect(fluxo(vagaBase)).toEqual(fluxo(vagaBase));
  });

  it("o provedor mock devolve o mesmo que as funções puras", async () => {
    const provedor = createMockProvider();
    expect(provedor.mode).toBe("mock");
    expect(await provedor.run("pesquisa", { vaga: vagaBase })).toEqual(fluxo(vagaBase).pesquisa);
  });

  it("oferece as opções do formulário a partir do dataset", () => {
    expect(CARGOS_SUGERIDOS).toContain("Pessoa Desenvolvedora Back-end");
    expect(CARGOS_SUGERIDOS).not.toContain("Perfil genérico");
    expect(UFS).toHaveLength(27);
  });
});

describe("validarSaida recusa o que não cumpre o contrato", () => {
  const boas = fluxo(vagaBase);

  it("RH com quatro perguntas", () => {
    expect(() => validarSaida("rh", { ...boas.rh, perguntas: boas.rh.perguntas.slice(0, 4) })).toThrow(/Saída inválida do bot rh/);
    expect(() => validarSaida("rh", { ...boas.rh, perguntas: [] })).toThrow(SaidaInvalidaError);
  });

  it("Growth com texto acima do limite ou contagem errada", () => {
    const [linkedin, whatsapp, curto] = boas.growth.canais;
    const longo = "x".repeat(281);
    expect(() => validarSaida("growth", { canais: [linkedin, whatsapp, { ...curto, texto: longo, caracteres: 281 }] })).toThrow(/limite/);
    expect(() => validarSaida("growth", { canais: [linkedin, whatsapp, { ...curto, caracteres: 1 }] })).toThrow(/contagem/);
    expect(() => validarSaida("growth", { canais: [linkedin, whatsapp] })).toThrow();
  });

  it("Finanças com custo que não fecha, Pesquisa com faixa invertida", () => {
    expect(() => validarSaida("financas", { ...boas.financas, custoNoTopo: { ...boas.financas.custoNoTopo, total: 1 } })).toThrow(/não fecha/);
    expect(() => validarSaida("pesquisa", { ...boas.pesquisa, faixa: { min: 9000, max: 100 } })).toThrow(/faixa/);
  });
});

describe("pacote final", () => {
  it("junta tudo em JSON e em Markdown", () => {
    const resultados = fluxo(vagaBase);
    const pacote = montarPacote(vagaBase, { decisao: "aprovar", faixa: resultados.financas.faixaRecomendada }, resultados);
    expect(pacote).toMatchObject({ dadosSinteticos: true, geradoPor: "Vocabots (modo demonstração)" });
    expect(JSON.parse(JSON.stringify(pacote))).toEqual(pacote);

    const md = pacoteParaMarkdown(pacote);
    for (const secao of ["## Pedido", "## Pesquisa", "## Finanças", "## Aprovação humana", "## Descrição da vaga", "## Perguntas de triagem", "## Anúncios", "### LinkedIn", "### WhatsApp", "### Post curto"]) {
      expect(md).toContain(secao);
    }
    expect(md).toContain("Faixa aprovada: R$ 8.500 a R$ 9.000");
    expect(md).toContain("R$ 13.940");
    expect(md).toMatch(/Dados sintéticos/);
  });
});
