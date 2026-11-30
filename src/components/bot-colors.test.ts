import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BOT_IDS } from "@/lib/contracts";
import { BOT_CORES, contraste } from "./bot-colors";

describe("cores dos Vocabots", () => {
  it("cada bot tem exatamente um tom, diferente dos outros", () => {
    expect(Object.keys(BOT_CORES)).toEqual([...BOT_IDS]);
    expect(new Set(Object.values(BOT_CORES)).size).toBe(4);
  });

  it("texto branco sobre cada tom passa em AA (4,5:1)", () => {
    for (const cor of Object.values(BOT_CORES)) expect(contraste(cor, "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
  });

  it("cada tom também passa em AA como texto sobre o cartão branco e o fundo da página", () => {
    for (const cor of Object.values(BOT_CORES)) expect(contraste(cor, "#F5F4F8")).toBeGreaterThanOrEqual(4.5);
  });

  it("são os mesmos valores declarados em globals.css", () => {
    const css = readFileSync(join(__dirname, "..", "app", "globals.css"), "utf8").toLowerCase();
    for (const [bot, cor] of Object.entries(BOT_CORES)) expect(css).toContain(`--bot-${bot}: ${cor.toLowerCase()};`);
  });

  it("texto secundário e tons de status passam em AA sobre branco", () => {
    for (const cor of ["#5A5568", "#1F6B4F", "#A8323E", "#8A5A00"]) expect(contraste(cor, "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
  });
});
