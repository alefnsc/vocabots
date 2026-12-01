# Narração do vídeo de demonstração (pt-BR)

Voz gerada com ElevenLabs (voz "Luca – Soft & Authoritative", modelo eleven_multilingual_v2) e mixada sobre `public/demo.mp4`. Cada fala começa no tempo da legenda correspondente em `video/legendas.srt`. Dados sintéticos; o modo com IA está desligado na gravação; nada é publicado.

| Início (s) | Fala |
|---|---|
| 0.5 | Numa pequena empresa, abrir uma vaga passa por quatro áreas, à mão. |
| 5.5 | E o trabalho trava entre uma pessoa e outra. |
| 10.2 | Vocabots: quatro agentes e um fluxo durável, para abrir essa vaga em minutos. |
| 15.2 | Você informa cargo, senioridade, cidade, modelo de trabalho e teto de orçamento. |
| 21.2 | A empresa e os números são fictícios: todos os dados são sintéticos. |
| 28.0 | O bot Pesquisa propõe a faixa salarial e notas de demanda para o cargo. |
| 34.8 | Finanças compara a faixa com o orçamento e devolve um custo mensal ilustrativo. |
| 41.6 | Cada passo grava eventos num log, visível na linha do tempo. |
| 47.6 | Nesta gravação, o modo com IA está desligado: saída determinística, sem chave de API. |
| 53.6 | O fluxo para e espera uma pessoa: aprovar ou ajustar a faixa salarial. |
| 59.6 | A decisão entra no log como um sinal, e o fluxo continua de onde parou. |
| 66.8 | O bot Growth começa o anúncio. Agora vamos derrubar esse passo. |
| 72.5 | Simular falha derruba o passo no meio. O log registra o evento de falha. |
| 78.7 | Na retomada, o motor relê o log e refaz só o passo que falhou. |
| 84.9 | Passos já concluídos não rodam de novo: cada um tem uma chave idempotente. |
| 91.1 | Fechar a aba ou recarregar a página também não perde a execução. |
| 96.8 | RH entrega a descrição, cinco perguntas, e checa linguagem inclusiva por regras. |
| 103.0 | Growth adapta o anúncio a três canais, cada um com seu limite de caracteres. |
| 109.2 | Pacote final: faixa, custo, descrição, perguntas e anúncios, num só lugar. |
| 115.4 | Dá para baixar tudo em Markdown e JSON. Nada é publicado. |
| 121.0 | O log da execução também pode ser exportado e importado em JSON. |
| 127.0 | Por baixo, um motor orientado a eventos. O estado é recalculado a partir do log. |
| 133.2 | Replay determinístico, retry com backoff, chaves idempotentes e sinal de aprovação. |
| 139.7 | Nesta demo, tudo fica guardado no navegador, não num servidor. |
| 146.2 | Uma pequena empresa abre uma vaga em minutos, do orçamento ao anúncio. |
