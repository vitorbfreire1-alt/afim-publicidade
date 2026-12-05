import { hoje } from "./format";

export interface MesEscolhido {
  /** AAAA-MM */
  chave: string;
  inicio: Date;
  fim: Date;
}

const chaveDe = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

/** "2027-01" → primeiro e último dia do mês; qualquer outra coisa → null (sem filtro de mês). */
export function mesDe(valor: string | undefined | null): MesEscolhido | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(valor ?? "");
  if (!m) return null;
  const ano = Number(m[1]);
  const mes = Number(m[2]) - 1;
  return { chave: `${m[1]}-${m[2]}`, inicio: new Date(Date.UTC(ano, mes, 1)), fim: new Date(Date.UTC(ano, mes + 1, 0)) };
}

/** Meses para o seletor: de `antes` meses atrás até `depois` à frente, incluindo o mês atual. */
export function mesesDoSeletor(antes = 6, depois = 12) {
  const h = hoje();
  return Array.from({ length: antes + depois + 1 }, (_, i) => {
    const d = new Date(Date.UTC(h.getUTCFullYear(), h.getUTCMonth() - antes + i, 1));
    return {
      chave: chaveDe(d),
      rotulo: new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" }).format(d).replace(".", "").replace(" de ", "/"),
      atual: i === antes,
    };
  });
}

export const nomeDoMes = (m: MesEscolhido) => new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(m.inicio);
