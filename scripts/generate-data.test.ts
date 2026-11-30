import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { gerar } from "./generate-data.mjs";

const lido = (nome: string) => JSON.parse(readFileSync(join(__dirname, "..", "data", nome), "utf8"));

describe("gerador de dados sintéticos", () => {
  it("é determinístico: duas execuções dão o mesmo resultado", () => {
    expect(JSON.stringify(gerar())).toBe(JSON.stringify(gerar()));
  });

  it("os arquivos em data/ são exatamente a saída do gerador", () => {
    const { salarios, empresa } = gerar();
    expect(lido("salarios.json")).toEqual(salarios);
    expect(lido("empresa.json")).toEqual(empresa);
  });

  it("marca tudo como sintético e cobre as 27 UFs", () => {
    const { salarios, empresa } = gerar();
    expect(salarios.meta.sintetico).toBe(true);
    expect(empresa.meta.sintetico).toBe(true);
    expect(empresa.razaoSocial).toContain("fictícia");
    expect(salarios.ufs).toHaveLength(27);
  });

  it("as faixas são coerentes: min < mediana < max e crescem com a senioridade", () => {
    const { salarios } = gerar();
    for (const cargo of [...salarios.cargos, salarios.generico]) {
      const { junior, pleno, senior } = cargo.base as Record<string, { min: number; mediana: number; max: number }>;
      for (const nivel of [junior, pleno, senior]) {
        expect(nivel.min).toBeLessThan(nivel.mediana);
        expect(nivel.mediana).toBeLessThan(nivel.max);
        expect(nivel.min % 50).toBe(0);
      }
      expect(junior.mediana).toBeLessThan(pleno.mediana);
      expect(pleno.mediana).toBeLessThan(senior.mediana);
    }
  });
});
