import { test } from "@playwright/test";

// Capturas de tela de cada estado, para revisão visual. Só roda com CAPTURAS=<pasta>.
const pasta = process.env.CAPTURAS;

for (const [nome, width, height] of [["desktop", 1280, 720], ["celular", 375, 812]] as const) {
  test(`capturas ${nome}`, async ({ browser }) => {
    test.skip(!pasta, "defina CAPTURAS=<pasta> para gerar as imagens");
    const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
    const foto = (etapa: string, fullPage = false) => page.screenshot({ path: `${pasta}/${nome}-${etapa}.png`, fullPage });

    await page.goto("/?atraso=600");
    await page.getByTestId("form-vaga").waitFor();
    await foto("1-formulario");
    await page.getByTestId("btn-iniciar").click();
    await page.locator('[data-testid="bot-card-financas"][data-status="executando"]').waitFor();
    await foto("2-executando");
    await page.getByTestId("approval-card").waitFor();
    await foto("3-aprovacao");
    await page.getByTestId("btn-simular-falha").click();
    await page.getByTestId("btn-aprovar").click();
    await page.getByTestId("banner-interrompido").waitFor();
    await foto("4-interrompido");
    await page.getByTestId("btn-retomar-banner").click();
    await page.getByTestId("pacote-final").waitFor();
    await page.waitForTimeout(400);
    await foto("5-concluido", true);
  });
}
