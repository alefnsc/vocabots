import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/** ?atraso encurta a pausa de cada bot no modo demonstração (padrão: 1400 ms). */
const RAPIDO = "/?atraso=350";

const status = (page: Page) => page.getByTestId("run-status");
const bot = (page: Page, id: string) => page.getByTestId(`bot-card-${id}`);
const eventos = (page: Page, tipo?: string) =>
  tipo ? page.locator(`[data-testid="timeline-item"][data-tipo="${tipo}"]`) : page.getByTestId("timeline-item");

async function abrir(page: Page, url = RAPIDO) {
  await page.goto(url);
  await expect(page.getByTestId("form-vaga")).toBeVisible();
}

async function iniciar(page: Page, url = RAPIDO) {
  await abrir(page, url);
  await page.getByTestId("btn-iniciar").click();
}

async function ateAprovacao(page: Page, url = RAPIDO) {
  await iniciar(page, url);
  await expect(page.getByTestId("approval-card")).toBeVisible();
  await expect(status(page)).toHaveAttribute("data-status", "aguardando-aprovacao");
}

const concluido = (page: Page) => expect(status(page)).toHaveAttribute("data-status", "concluido");

test("fluxo completo: formulário, quatro bots, aprovação humana e pacote final", async ({ page }) => {
  await abrir(page);
  await expect(page.getByTestId("badge-modo")).toHaveText("modo demonstração");
  await expect(page.getByTestId("badge-sinteticos")).toHaveText("dados sintéticos");
  await expect(page.getByTestId("aviso-armazenamento")).toContainText("IndexedDB");
  for (const id of ["pesquisa", "financas", "rh", "growth"]) await expect(bot(page, id)).toHaveAttribute("data-status", "ocioso");

  await page.locator('[name="cargo"]').fill("Analista Financeiro");
  await page.locator('[name="senioridade"]').selectOption("senior");
  await page.locator('[name="cidade"]').fill("Recife");
  await page.locator('[name="uf"]').selectOption("PE");
  await page.locator('[name="modelo"]').selectOption("presencial");
  await page.locator('[name="tetoMensal"]').fill("16000");
  await page.getByTestId("btn-iniciar").click();

  await expect(bot(page, "pesquisa")).toHaveAttribute("data-status", "executando");
  await expect(status(page)).toHaveAttribute("data-status", "executando");

  // O fluxo para sozinho na aprovação humana: RH e Growth ainda não rodaram.
  await expect(page.getByTestId("approval-card")).toBeVisible();
  await expect(page.getByTestId("approval-card").getByRole("heading")).toBeFocused();
  await expect(bot(page, "pesquisa")).toHaveAttribute("data-status", "concluido");
  await expect(bot(page, "financas")).toHaveAttribute("data-status", "concluido");
  await expect(bot(page, "rh")).toHaveAttribute("data-status", "ocioso");
  await expect(page.getByTestId("output-pesquisa")).toContainText("Analista Financeiro");
  await expect(page.getByTestId("output-financas")).toContainText("conta ilustrativa");
  await expect(page.getByTestId("veredito-financas")).toHaveText("Cabe");
  await expect(page.getByTestId("marco-aprovacao")).toContainText("aguardando você");

  await page.getByTestId("btn-aprovar").click();
  await concluido(page);
  await expect(page.getByTestId("pacote-final")).toBeVisible();
  await expect(page.getByTestId("marco-aprovacao")).toContainText("aprovada");
  await expect(page.getByTestId("output-rh")).toContainText("Analista Financeiro Sênior · Presencial · Recife/PE");
  await expect(page.getByTestId("output-rh").getByRole("listitem").filter({ hasText: "?" })).toHaveCount(5);
  await expect(page.getByTestId("output-growth")).toContainText("LinkedIn");
  await expect(page.getByTestId("output-growth")).toContainText("WhatsApp");
  await expect(page.getByTestId("output-growth")).toContainText("Post curto");
  await expect(page.getByTestId("aviso-rascunho")).toContainText("Nada é publicado sozinho");

  // 16 eventos: início, 4 bots x 3, espera + sinal, fim.
  await expect(eventos(page)).toHaveCount(16);
  await expect(eventos(page, "StepCompleted")).toHaveCount(4);
  await expect(eventos(page, "SignalReceived")).toHaveCount(1);
  await expect(eventos(page).last()).toContainText("Fluxo concluído");
  await expect(page.getByTestId("live-region")).toHaveAttribute("aria-live", "polite");
  await expect(page.getByTestId("live-region")).toContainText("Fluxo concluído");
});

test("aprovação: ajustar a faixa muda o que RH e Growth publicam", async ({ page }) => {
  await ateAprovacao(page);
  await expect(page.getByTestId("faixa-max")).toHaveValue("9000");
  await expect(page.getByTestId("veredito-financas")).toHaveText("Cabe com faixa ajustada");
  await expect(page.getByTestId("btn-ajustar")).toBeDisabled();

  await page.getByTestId("faixa-max").fill("12000");
  await expect(page.getByTestId("custo-ao-vivo")).toContainText("Acima do teto");
  await page.getByTestId("faixa-min").fill("8000");
  await page.getByTestId("faixa-max").fill("8800");
  await expect(page.getByTestId("custo-ao-vivo")).toContainText("Dentro do teto");
  await page.getByTestId("btn-ajustar").click();

  await concluido(page);
  await expect(eventos(page, "SignalReceived")).toContainText("Faixa ajustada e aprovada por você");
  await expect(page.getByTestId("output-rh")).toContainText(/R\$\s8\.000 a R\$\s8\.800/);
  await expect(page.getByTestId("output-growth")).toContainText("R$ 8.000 a R$ 8.800");
});

test("falha simulada no meio de um passo e retomada sem refazer o que já estava pronto", async ({ page }) => {
  await ateAprovacao(page);

  await page.getByTestId("btn-simular-falha").click();
  await expect(page.getByTestId("btn-simular-falha")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("btn-simular-falha")).toHaveText("Falha armada");
  await page.getByTestId("btn-aprovar").click();

  // O worker cai enquanto o RH trabalha.
  await expect(status(page)).toHaveAttribute("data-status", "interrompido");
  await expect(page.getByTestId("banner-interrompido")).toBeVisible();
  await expect(bot(page, "rh")).toHaveAttribute("data-status", "interrompido");
  await expect(eventos(page).last()).toHaveAttribute("data-tipo", "StepStarted");
  await expect(page.getByTestId("btn-simular-falha")).toBeDisabled();
  const antes = await eventos(page).count();
  await page.waitForTimeout(1200); // nada mais é gravado: o resultado do passo morto é descartado
  await expect(eventos(page)).toHaveCount(antes);

  await page.getByTestId("btn-retomar-banner").click();
  await concluido(page);
  await expect(page.getByTestId("banner-interrompido")).toBeHidden();

  await expect(eventos(page, "StepFailed")).toHaveCount(1);
  await expect(eventos(page, "StepFailed")).toContainText("RH: o worker caiu no meio do passo");
  await expect(eventos(page, "TimerFired")).toHaveCount(1);
  await expect(bot(page, "rh")).toContainText("tentativa 2");
  // Pesquisa e Finanças rodaram uma única vez.
  await expect(eventos(page, "StepStarted").filter({ hasText: "Pesquisa" })).toHaveCount(1);
  await expect(eventos(page, "StepStarted").filter({ hasText: "Finanças" })).toHaveCount(1);
  await expect(eventos(page, "StepStarted").filter({ hasText: "RH" })).toHaveCount(2);
  await expect(page.getByTestId("pacote-final")).toBeVisible();
});

test("falha simulada com um passo já em andamento derruba o worker na hora", async ({ page }) => {
  await iniciar(page, "/?atraso=2500");
  await expect(bot(page, "pesquisa")).toHaveAttribute("data-status", "executando");
  await page.getByTestId("btn-simular-falha").click();
  await expect(status(page)).toHaveAttribute("data-status", "interrompido");
  await expect(bot(page, "pesquisa")).toHaveAttribute("data-status", "interrompido");

  await page.getByTestId("btn-retomar").click();
  await expect(page.getByTestId("approval-card")).toBeVisible({ timeout: 30_000 });
  await expect(bot(page, "pesquisa")).toContainText("tentativa 2");
});

test("recarregar a página no meio do fluxo: o histórico volta do IndexedDB e a execução continua", async ({ page }) => {
  await iniciar(page, "/?atraso=2500");
  await expect(bot(page, "financas")).toHaveAttribute("data-status", "executando");

  await page.reload();
  await expect(status(page)).toHaveAttribute("data-status", "interrompido");
  await expect(bot(page, "pesquisa")).toHaveAttribute("data-status", "concluido");
  await expect(page.getByTestId("output-pesquisa")).toHaveAttribute("data-pronto", "true");
  await expect(eventos(page, "StepCompleted")).toHaveCount(1);

  await page.getByTestId("btn-retomar").click();
  await expect(page.getByTestId("approval-card")).toBeVisible({ timeout: 30_000 });
  await expect(eventos(page, "StepStarted").filter({ hasText: "Pesquisa" })).toHaveCount(1);
  await expect(bot(page, "financas")).toContainText("tentativa 2");

  // Recarregar enquanto espera a aprovação também não perde nada.
  await page.goto(RAPIDO);
  await expect(page.getByTestId("approval-card")).toBeVisible();
  await page.getByTestId("btn-aprovar").click();
  await concluido(page);

  // E depois de concluído, o pacote continua lá.
  await page.reload();
  await concluido(page);
  await expect(page.getByTestId("pacote-final")).toBeVisible();
});

test("exportar o histórico, apagar tudo, importar e continuar; log adulterado é recusado", async ({ page }, testInfo) => {
  await ateAprovacao(page);

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("btn-exportar").click()]);
  expect(download.suggestedFilename()).toMatch(/^vocabots-historico-vaga-.*\.json$/);
  const caminho = testInfo.outputPath("historico.json");
  await download.saveAs(caminho);
  const arquivo = JSON.parse(readFileSync(caminho, "utf8"));
  expect(arquivo).toMatchObject({ formato: "vocabots.historico", versao: 1, workflow: "abrir-vaga" });
  expect(arquivo.eventos).toHaveLength(8);
  expect(arquivo.eventos[0]).toMatchObject({ type: "RunStarted", taskQueue: "vagas", seq: 0 });

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByTestId("btn-nova-vaga").click();
  await expect(page.getByTestId("form-vaga")).toBeVisible();
  await expect(status(page)).toHaveAttribute("data-status", "vazio");

  // Log adulterado (um evento removido): recusado, nada muda.
  const adulterado = testInfo.outputPath("adulterado.json");
  writeFileSync(adulterado, JSON.stringify({ ...arquivo, eventos: arquivo.eventos.filter((e: { seq: number }) => e.seq !== 3) }));
  await page.getByTestId("input-importar").setInputFiles(adulterado);
  await expect(page.getByTestId("erro")).toContainText("Importação recusada");
  await expect(page.getByTestId("erro")).toContainText(/corrompido/i);
  await expect(page.getByTestId("form-vaga")).toBeVisible();

  const lixo = testInfo.outputPath("lixo.json");
  writeFileSync(lixo, "{ isto não é json");
  await page.getByTestId("input-importar").setInputFiles(lixo);
  await expect(page.getByTestId("erro")).toContainText("não é um JSON válido");

  // O log íntegro volta inteiro e o fluxo segue do ponto em que estava.
  await page.getByTestId("input-importar").setInputFiles(caminho);
  await expect(page.getByTestId("erro")).toBeHidden();
  await expect(page.getByTestId("approval-card")).toBeVisible();
  await expect(eventos(page)).toHaveCount(8);
  await page.getByTestId("btn-aprovar").click();
  await concluido(page);
  await expect(eventos(page, "StepStarted").filter({ hasText: "Pesquisa" })).toHaveCount(1);
});

test("pacote final: download em Markdown e em JSON", async ({ page }) => {
  await ateAprovacao(page);
  await page.getByTestId("btn-aprovar").click();
  await concluido(page);

  const [md] = await Promise.all([page.waitForEvent("download"), page.getByTestId("btn-baixar-md").click()]);
  expect(md.suggestedFilename()).toBe("vocabots-pacote-da-vaga.md");
  const markdown = readFileSync(await md.path(), "utf8");
  expect(markdown).toContain("# Pacote da vaga");
  expect(markdown).toContain("## Perguntas de triagem");
  expect(markdown).toContain("Dados sintéticos");

  const [json] = await Promise.all([page.waitForEvent("download"), page.getByTestId("btn-baixar-json").click()]);
  const pacote = JSON.parse(readFileSync(await json.path(), "utf8"));
  expect(pacote).toMatchObject({ dadosSinteticos: true, aprovacao: { decisao: "aprovar" } });
  expect(pacote.resultados.rh.perguntas).toHaveLength(5);
  expect(pacote.resultados.growth.canais).toHaveLength(3);
});

test("teclado: o fluxo inteiro sem mouse", async ({ page }) => {
  await abrir(page);
  await page.locator('[name="cargo"]').focus();
  await page.keyboard.press("Enter"); // envia o formulário
  await expect(page.getByTestId("approval-card")).toBeVisible();
  await expect(page.getByTestId("approval-card").getByRole("heading")).toBeFocused();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Tab"); // mínimo, máximo, Aprovar
  await expect(page.getByTestId("btn-aprovar")).toBeFocused();
  await page.keyboard.press("Enter");
  await concluido(page);
});

test.describe("celular (375 px)", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("o fluxo completo cabe na tela, sem rolagem horizontal", async ({ page }) => {
    const semRolagemHorizontal = async () =>
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    await abrir(page);
    await semRolagemHorizontal();
    for (const id of ["btn-nova-vaga", "btn-simular-falha", "btn-retomar", "btn-exportar", "btn-importar"]) {
      await expect(page.getByTestId(id)).toBeVisible();
    }
    await page.getByTestId("btn-iniciar").click();
    await expect(page.getByTestId("approval-card")).toBeVisible();
    await semRolagemHorizontal();
    await page.getByTestId("btn-aprovar").click();
    await concluido(page);
    await expect(page.getByTestId("pacote-final")).toBeVisible();
    await semRolagemHorizontal();
  });
});
