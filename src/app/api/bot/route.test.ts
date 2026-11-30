import { afterEach, describe, expect, it, vi } from "vitest";
import { executarMock } from "@/bots/mock-provider";
import type { VagaInput } from "@/lib/contracts";
import { GET, POST } from "./route";

const vaga: VagaInput = { cargo: "Analista de Dados", senioridade: "pleno", cidade: "Curitiba", uf: "PR", modelo: "remoto", tetoMensal: 15000 };
const post = (corpo: unknown) => POST(new Request("http://x/api/bot", { method: "POST", body: JSON.stringify(corpo) }));

afterEach(() => vi.unstubAllEnvs());

describe("/api/bot sem chave configurada", () => {
  it("anuncia o modo demonstração", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await (await GET()).json()).toEqual({ modo: "mock" });
  });

  it("responde com a saída do mock, igual à do navegador", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const resposta = await post({ bot: "pesquisa", input: { vaga } });
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ modo: "mock", saida: executarMock("pesquisa", { vaga }) });
  });

  it("recusa um pedido malformado com 400", async () => {
    expect((await post({ bot: "rh", input: { vaga } })).status).toBe(400);
    expect((await post({ bot: "outro", input: {} })).status).toBe(400);
    expect((await POST(new Request("http://x/api/bot", { method: "POST", body: "{" }))).status).toBe(400);
  });
});
