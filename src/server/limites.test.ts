import { describe, expect, it } from "vitest";
import { criarLimites } from "./limites";

describe("limites do modo anthropic", () => {
  it("corta por IP dentro da janela de uma hora e libera depois", () => {
    const limites = criarLimites(2, 100);
    const t = Date.UTC(2026, 10, 30, 12);
    expect(limites.consumir("1.1.1.1", t).ok).toBe(true);
    expect(limites.consumir("1.1.1.1", t + 1).ok).toBe(true);
    expect(limites.consumir("1.1.1.1", t + 2)).toMatchObject({ ok: false, motivo: expect.stringContaining("IP") });
    expect(limites.consumir("2.2.2.2", t + 3).ok).toBe(true);
    expect(limites.consumir("1.1.1.1", t + 3_600_001).ok).toBe(true);
  });

  it("corta no total do dia e zera no dia seguinte", () => {
    const limites = criarLimites(100, 2);
    const t = Date.UTC(2026, 10, 30, 12);
    limites.consumir("a", t);
    limites.consumir("b", t);
    expect(limites.consumir("c", t)).toMatchObject({ ok: false, motivo: expect.stringContaining("diário") });
    expect(limites.consumir("c", Date.UTC(2026, 11, 1, 1)).ok).toBe(true);
  });
});
