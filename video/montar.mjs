// Queima as legendas (PNG) sobre a captura e gera public/demo.mp4 (H.264, 1280x720).
// Uso: node video/montar.mjs   (depois de rodar a captura)
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const aqui = import.meta.dirname;
const saida = join(aqui, ".saida");
const destino = join(aqui, "..", "public", "demo.mp4");
const DURACAO = 156; // segundos; o teto do roteiro é 2:45
const legendas = JSON.parse(readFileSync(join(saida, "legendas.json"), "utf8"));

const entradas = ["-i", join(saida, "captura.webm")];
for (const l of legendas) entradas.push("-i", join(saida, `legenda-${String(l.i).padStart(2, "0")}.png`));

let atual = "[0:v]";
const filtros = [];
legendas.forEach((l, k) => {
  const proximo = k === legendas.length - 1 ? "[v]" : `[v${k}]`;
  filtros.push(`${atual}[${k + 1}:v]overlay=0:0:enable='between(t,${l.ini},${l.fim})'${proximo}`);
  atual = proximo;
});

execFileSync(
  "ffmpeg",
  ["-y", "-hide_banner", "-loglevel", "error", ...entradas, "-filter_complex", filtros.join(";"), "-map", "[v]", "-t", String(DURACAO),
    "-r", "30", "-c:v", "libx264", "-preset", "medium", "-crf", "26", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", destino],
  { stdio: "inherit" },
);
console.log(`${destino}: ${(statSync(destino).size / 1e6).toFixed(1)} MB`);
