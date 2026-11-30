/**
 * Limites do modo `anthropic`, em memória do processo do servidor.
 * Em serverless cada instância tem o seu contador: é um freio de custo
 * de melhor esforço, não uma cota exata. Passou do limite, o bot cai para o mock.
 */
export const LIMITE_POR_IP_HORA = 40;
export const LIMITE_POR_DIA = 400;

export interface Limites {
  /** true se a chamada cabe; já conta a chamada quando cabe. */
  consumir(ip: string, agora?: number): { ok: true } | { ok: false; motivo: string };
}

export function criarLimites(porIpHora = LIMITE_POR_IP_HORA, porDia = LIMITE_POR_DIA): Limites {
  const porIp = new Map<string, number[]>();
  let dia = "";
  let usadosHoje = 0;

  return {
    consumir(ip, agora = Date.now()) {
      const hoje = new Date(agora).toISOString().slice(0, 10);
      if (hoje !== dia) {
        dia = hoje;
        usadosHoje = 0;
      }
      if (usadosHoje >= porDia) return { ok: false, motivo: "limite diário do modo Claude atingido" };

      const recentes = (porIp.get(ip) ?? []).filter((t) => agora - t < 3_600_000);
      if (recentes.length >= porIpHora) return { ok: false, motivo: "limite por IP do modo Claude atingido" };

      recentes.push(agora);
      porIp.set(ip, recentes);
      usadosHoje++;
      return { ok: true };
    },
  };
}
