import type { AlertaLinguagem } from "@/lib/contracts";
import { normalizar } from "./texto";

interface Regra {
  /** Aplicada sobre o texto normalizado (minúsculo, sem acento). */
  padrao: RegExp;
  sugestao: string;
}

// Checagem por regras, sem modelo: termos marcados por gênero, idade ou aparência
// que costumam afastar candidaturas, cada um com uma alternativa neutra.
const REGRAS: Regra[] = [
  { padrao: /\bdesenvolvedor(es)?\b/, sugestao: "pessoa desenvolvedora" },
  { padrao: /\bprogramador(es)?\b/, sugestao: "pessoa programadora" },
  { padrao: /\bengenheiros?\b/, sugestao: "pessoa engenheira" },
  { padrao: /\bvendedor(es)?\b/, sugestao: "pessoa de vendas" },
  { padrao: /\bcomprador(es)?\b/, sugestao: "analista de compras" },
  { padrao: /\bcoordenador(es)?\b/, sugestao: "pessoa coordenadora" },
  { padrao: /\boperador(es)?\b/, sugestao: "pessoa operadora" },
  { padrao: /\bentregador(es)?\b/, sugestao: "pessoa entregadora" },
  { padrao: /\bmotoboys?\b/, sugestao: "pessoa entregadora" },
  { padrao: /\b(o|os|um|do|dos|ao|aos) candidatos?\b/, sugestao: "a pessoa candidata" },
  { padrao: /\bjovem\b|\bjovens\b/, sugestao: "retire a referência a idade" },
  { padrao: /\bate \d{2} anos\b|\bidade maxima\b/, sugestao: "retire o limite de idade" },
  { padrao: /\bboa aparencia\b/, sugestao: "retire: aparência não é requisito de trabalho" },
  { padrao: /\bsexo (masculino|feminino)\b/, sugestao: "retire a exigência de gênero" },
  { padrao: /\brecem[- ]formados?\b/, sugestao: "pessoa em início de carreira" },
  { padrao: /\bnativos? digita(l|is)\b/, sugestao: "familiaridade com ferramentas digitais" },
  { padrao: /\b(ninja|rockstar|guru)s?\b/, sugestao: "descreva a habilidade esperada" },
  { padrao: /\bsem filhos\b|\bsolteir[oa]s?\b/, sugestao: "retire: vida pessoal não é critério" },
];

/** Verifica linguagem inclusiva por regras. Determinístico e explicável. */
export function verificarLinguagem(texto: string): { aprovado: boolean; alertas: AlertaLinguagem[] } {
  const normalizado = normalizar(texto);
  const alertas: AlertaLinguagem[] = [];
  for (const regra of REGRAS) {
    const achado = regra.padrao.exec(normalizado);
    if (achado && !alertas.some((a) => a.termo === achado[0])) {
      alertas.push({ termo: achado[0], sugestao: regra.sugestao });
    }
  }
  return { aprovado: alertas.length === 0, alertas };
}
