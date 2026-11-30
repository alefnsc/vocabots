import { readFileSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

/**
 * Grava a demo em 1280x720 seguindo o roteiro de video/legendas.srt.
 * Cada ação acontece num instante fixo desde o começo da gravação, para as
 * legendas (queimadas depois pelo ffmpeg, em video/montar.mjs) baterem com a tela.
 */

const SAIDA = join(__dirname, ".saida");
const ATRASO_MS = 7000; // pausa de cada bot no modo demonstração

const cartao = (html: string) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>
  html{background:#1e1a2b}
  body{margin:0;height:100vh;display:grid;place-items:center;background:#1e1a2b;color:#fff;font-family:Geist,system-ui,-apple-system,sans-serif}
  .c{width:1040px} h1{font-size:64px;margin:0 0 12px;letter-spacing:-1px} p{margin:6px 0;color:#d9d4e6;font-size:26px}
  .q{display:flex;gap:6px;margin-bottom:28px}.q span{width:28px;height:28px;border-radius:6px}
  .fluxo{font-size:22px;color:#fff;margin:22px 0;line-height:1.6} .tag{display:inline-block;background:#3a3450;border-radius:8px;padding:4px 10px;margin:4px 6px 4px 0;font-size:19px;color:#ece8f5}
  small{color:#b9b2cc;font-size:19px}
</style></head><body><div class="c"><div class="q"><span style="background:#5b5370"></span><span style="background:#6b5b7b"></span><span style="background:#4e4a63;outline:1px solid #8a82a3"></span><span style="background:#736585"></span></div>${html}</div></body></html>`;

const TITULO = cartao(`<h1>Vocabots</h1><p>Quatro agentes, um fluxo durável.</p><p><small>Logística &amp; automação · dados sintéticos</small></p>`);
const ARQUITETURA = cartao(`<p style="font-size:30px;color:#fff;font-weight:600">Arquitetura</p>
  <div class="fluxo">Formulário → Pesquisa → Finanças → <b>Aprovação humana</b> → RH → Growth → Pacote final</div>
  <p style="color:#fff;font-size:24px;margin-top:18px">Motor durável, inspirado em execução durável</p>
  <div><span class="tag">histórico de eventos</span><span class="tag">estado = fold do log</span><span class="tag">replay determinístico</span><span class="tag">retry com backoff</span><span class="tag">chaves idempotentes</span><span class="tag">sinal de aprovação</span></div>
  <p style="margin-top:22px">Armazenamento nesta demo: IndexedDB, no navegador</p>
  <p><small>Next.js · TypeScript · Tailwind · zod · vitest · Playwright · modo opcional com Claude</small></p>`);
const FIM = cartao(`<h1>Vocabots</h1><p>github.com/alefnsc/vocabots</p><p>vocabots.vercel.app</p><p><small>Apache-2.0 · dados sintéticos</small></p>`);

/** Legendas do .srt: início, fim (s) e texto. */
function lerLegendas() {
  const srt = readFileSync(join(__dirname, "legendas.srt"), "utf8");
  const tempo = (t: string) => {
    const [h, m, s] = t.replace(",", ".").split(":").map(Number);
    return h * 3600 + m * 60 + s;
  };
  return srt
    .trim()
    .split(/\n\s*\n/)
    .map((bloco) => {
      const [, faixa, ...linhas] = bloco.split("\n");
      const [ini, fim] = faixa.split(" --> ").map(tempo);
      return { ini, fim, linhas };
    });
}

test("captura do vídeo da demo", async ({ browser, baseURL }) => {
  rmSync(SAIDA, { recursive: true, force: true });
  mkdirSync(SAIDA, { recursive: true });

  // 1. Legendas em PNG transparente (o ffmpeg desta máquina não tem libass/freetype).
  const legendas = lerLegendas();
  const pintor = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  for (const [i, l] of legendas.entries()) {
    await pintor.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      html,body{margin:0;background:transparent}
      .w{position:fixed;left:0;right:0;bottom:34px;display:flex;justify-content:center}
      .b{background:rgba(20,17,30,.86);color:#fff;font:600 27px/1.32 Geist,system-ui,-apple-system,sans-serif;padding:10px 22px;border-radius:10px;text-align:center;letter-spacing:.1px}
    </style></head><body><div class="w"><div class="b">${l.linhas.map((x) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;")).join("<br>")}</div></div></body></html>`);
    await pintor.screenshot({ path: join(SAIDA, `legenda-${String(i + 1).padStart(2, "0")}.png`), omitBackground: true });
  }
  await pintor.close();
  writeFileSync(join(SAIDA, "legendas.json"), JSON.stringify(legendas.map(({ ini, fim }, i) => ({ i: i + 1, ini, fim }))));

  // 2. A gravação.
  const contexto = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: SAIDA, size: { width: 1280, height: 720 } }, acceptDownloads: true });
  const page: Page = await contexto.newPage();
  const t0 = Date.now();
  const marcas: Record<string, number> = {};
  const ate = async (segundos: number, marca?: string) => {
    const falta = t0 + segundos * 1000 - Date.now();
    if (falta > 0) await page.waitForTimeout(falta);
    if (marca) marcas[marca] = (Date.now() - t0) / 1000;
  };
  const rolar = (testId: string) => page.getByTestId(testId).evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "start" }));

  // Sai do about:blank antes do cartão: ali o gravador deixava uma faixa cinza embaixo.
  await page.goto(`${baseURL}/api/bot`); // documento de texto: o setContent termina (sobre a imagem do favicon, travava)
  await page.setContent(TITULO);
  await ate(10, "app");
  await page.goto(`${baseURL}/?atraso=${ATRASO_MS}`);
  await expect(page.getByTestId("form-vaga")).toBeVisible();
  // Começa limpo, mesmo se o navegador já tiver uma execução salva.
  await page.evaluate(() => new Promise((r) => { const req = indexedDB.deleteDatabase("vocabots"); req.onsuccess = req.onerror = req.onblocked = () => r(null); }));
  await page.reload();
  await expect(page.getByTestId("form-vaga")).toBeVisible();

  await ate(15.4);
  const cargo = page.locator('[name="cargo"]');
  await cargo.fill("");
  await cargo.pressSequentially("Pessoa Desenvolvedora Back-end", { delay: 55 });
  await ate(19);
  await page.locator('[name="senioridade"]').selectOption("pleno");
  await page.locator('[name="cidade"]').fill("Campinas");
  await page.locator('[name="uf"]').selectOption("SP");
  await page.locator('[name="modelo"]').selectOption("hibrido");
  const teto = page.locator('[name="tetoMensal"]');
  await teto.fill("");
  await teto.pressSequentially("14000", { delay: 120 });
  await ate(27.6, "iniciar");
  await page.getByTestId("btn-iniciar").click();

  await expect(page.getByTestId("approval-card")).toBeVisible({ timeout: 30_000 });
  marcas.aprovacaoVisivel = (Date.now() - t0) / 1000;
  await ate(56);
  await page.getByTestId("faixa-max").hover();
  await ate(59.6, "aprovar");
  await page.getByTestId("btn-aprovar").click();

  // RH roda; depois o Growth começa e o derrubamos no meio.
  await expect(page.getByTestId("bot-card-growth")).toHaveAttribute("data-status", "executando", { timeout: 30_000 });
  marcas.growthComecou = (Date.now() - t0) / 1000;
  await ate(70.5, "falha");
  await page.getByTestId("btn-simular-falha").click();
  await expect(page.getByTestId("banner-interrompido")).toBeVisible();
  await ate(78.7, "retomar");
  await page.getByTestId("btn-retomar-banner").click();
  await expect(page.getByTestId("run-status")).toHaveAttribute("data-status", "concluido", { timeout: 30_000 });
  marcas.concluido = (Date.now() - t0) / 1000;
  await page.getByTestId("timeline").evaluate((el) => el.scrollTo({ top: el.scrollHeight, behavior: "smooth" }));

  await ate(91.6, "recarregar");
  await page.reload();
  await expect(page.getByTestId("pacote-final")).toBeVisible();
  await ate(96.8);
  await rolar("output-rh");
  await ate(103);
  await rolar("output-growth");
  await ate(109.2);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  await ate(117, "baixar");
  await Promise.all([page.waitForEvent("download"), page.getByTestId("btn-baixar-md").click()]);
  await ate(122.5, "exportar");
  await Promise.all([page.waitForEvent("download"), page.getByTestId("btn-exportar").click()]);

  await ate(127, "arquitetura");
  await page.setContent(ARQUITETURA);
  await ate(146.2, "fim");
  await page.setContent(FIM);
  await ate(156.5);

  const video = page.video()!;
  await contexto.close();
  renameSync(await video.path(), join(SAIDA, "captura.webm"));
  writeFileSync(join(SAIDA, "marcas.json"), JSON.stringify(marcas, null, 2));
  console.log(JSON.stringify(marcas));
});
