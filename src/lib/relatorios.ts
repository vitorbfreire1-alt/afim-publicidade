import { calcularEncargos, regrasDe } from "./encargos";
import { getConfig } from "./config";
import { hoje } from "./format";
import { lucroPorPonto } from "./lucro";
import { prisma } from "./prisma";

export interface Periodo {
  inicio: Date;
  fim: Date;
}

/** Período a partir de ?de=&ate= (AAAA-MM-DD); padrão: do início do ano até hoje. */
export function periodoDe(de?: string, ate?: string): Periodo {
  const h = hoje();
  const ok = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime()) ? new Date(`${v}T00:00:00Z`) : null);
  const inicio = ok(de) ?? new Date(Date.UTC(h.getUTCFullYear(), 0, 1));
  const fim = ok(ate) ?? h;
  return inicio <= fim ? { inicio, fim } : { inicio: fim, fim: inicio };
}

const chaveMes = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

export async function relatorioFinanceiro({ inicio, fim }: Periodo) {
  const h = hoje();
  const config = await getConfig();
  const regras = regrasDe(config);

  const [recebidas, externos, despesas, abertas, lucro, pontos] = await Promise.all([
    prisma.parcela.findMany({
      where: { pagoEm: { gte: inicio, lte: fim } },
      select: { valorPago: true, pagoEm: true, contrato: { select: { cliente: { select: { id: true, nome: true } } } } },
    }),
    prisma.recebimentoExterno.findMany({ where: { data: { gte: inicio, lte: fim } }, select: { data: true, valor: true, clienteNome: true, cliente: { select: { id: true, nome: true } } } }),
    prisma.despesa.findMany({ where: { pagoEm: { gte: inicio, lte: fim } }, select: { categoria: true, valorPago: true } }),
    prisma.parcela.findMany({
      where: { pagoEm: null, renegociadaEm: null, vencimento: { lt: h }, contrato: { status: "ATIVO" } },
      select: { valor: true, vencimento: true, contrato: { select: { cliente: { select: { id: true, nome: true } } } } },
    }),
    lucroPorPonto(inicio, fim),
    prisma.ponto.findMany({ select: { id: true, tipo: true } }),
  ]);

  const porMes = new Map<string, number>();
  const porCliente = new Map<string, { nome: string; total: number }>();
  for (const p of recebidas) {
    const v = Number(p.valorPago ?? 0);
    porMes.set(chaveMes(p.pagoEm!), (porMes.get(chaveMes(p.pagoEm!)) ?? 0) + v);
    const c = p.contrato.cliente;
    porCliente.set(c.id, { nome: c.nome, total: (porCliente.get(c.id)?.total ?? 0) + v });
  }

  // Recebimentos externos (fora de contrato) entram no caixa, por mês e por cliente.
  let totalExternos = 0;
  for (const e of externos) {
    const v = Number(e.valor);
    totalExternos += v;
    porMes.set(chaveMes(e.data), (porMes.get(chaveMes(e.data)) ?? 0) + v);
    const id = e.cliente?.id ?? `externo:${e.clienteNome ?? ""}`;
    const nome = e.cliente?.nome ?? e.clienteNome ?? "Recebimento externo (sem cliente)";
    porCliente.set(id, { nome, total: (porCliente.get(id)?.total ?? 0) + v });
  }

  const tipoDoPonto = new Map(pontos.map((p) => [p.id, p.tipo]));
  const porTipo = new Map<string, number>();
  for (const l of lucro.pontos) porTipo.set(tipoDoPonto.get(l.pontoId) ?? "OUTRO", (porTipo.get(tipoDoPonto.get(l.pontoId) ?? "OUTRO") ?? 0) + l.receita);
  if (totalExternos > 0) porTipo.set("Recebimentos externos (fora de contrato)", totalExternos);

  const porCategoria = new Map<string, number>();
  for (const d of despesas) porCategoria.set(d.categoria, (porCategoria.get(d.categoria) ?? 0) + Number(d.valorPago ?? 0));

  // Inadimplência por cliente, com faixas de atraso e valor atualizado.
  const faixas = ["1–30 dias", "31–60 dias", "61–90 dias", "Mais de 90"] as const;
  const inad = new Map<string, { nome: string; faixas: number[]; nominal: number; atualizado: number }>();
  for (const p of abertas) {
    const c = p.contrato.cliente;
    const e = calcularEncargos(Number(p.valor), p.vencimento, regras, h);
    const i = e.dias <= 30 ? 0 : e.dias <= 60 ? 1 : e.dias <= 90 ? 2 : 3;
    const linha = inad.get(c.id) ?? { nome: c.nome, faixas: [0, 0, 0, 0], nominal: 0, atualizado: 0 };
    linha.faixas[i] += Number(p.valor);
    linha.nominal += Number(p.valor);
    linha.atualizado += e.total;
    inad.set(c.id, linha);
  }

  const totalRecebido = [...porMes.values()].reduce((s, v) => s + v, 0);
  const totalDespesas = [...porCategoria.values()].reduce((s, v) => s + v, 0) + 0;
  return {
    totalRecebido,
    totalDespesas,
    porMes: [...porMes.entries()].sort(([a], [b]) => a.localeCompare(b)),
    porTipo: [...porTipo.entries()].sort(([, a], [, b]) => b - a),
    porCliente: [...porCliente.values()].sort((a, b) => b.total - a.total),
    porCategoria: [...porCategoria.entries()].sort(([, a], [, b]) => b - a),
    faixas,
    inadimplencia: [...inad.values()].sort((a, b) => b.atualizado - a.atualizado),
  };
}

export interface ContratoFinalizado {
  id: string;
  numero: number;
  cliente: string;
  pontos: string[];
  inicio: Date;
  fim: Date;
  status: string;
  formaPagamento: string;
  total: number;
  recebido: number;
  emAberto: number;
}

/** Contratos que já terminaram (fim anterior a hoje) com o fim dentro do período, do mais recente para o mais antigo. */
export async function contratosFinalizados({ inicio, fim }: Periodo): Promise<ContratoFinalizado[]> {
  const h = hoje();
  const lista = await prisma.contrato.findMany({
    where: { status: { not: "CANCELADO" }, fim: { gte: inicio, lte: fim < h ? fim : new Date(h.getTime() - 86_400_000) } },
    orderBy: { fim: "desc" },
    include: { cliente: true, pontos: { include: { ponto: true } }, parcelas: true },
  });
  return lista.map((c) => {
    const normais = c.parcelas.filter((p) => !p.renegociadaEm);
    return {
      id: c.id,
      numero: c.numero,
      cliente: c.cliente.nome,
      pontos: c.pontos.map((cp) => cp.ponto.nome),
      inicio: c.inicio,
      fim: c.fim,
      status: c.status,
      formaPagamento: c.formaPagamento,
      total: normais.reduce((s, p) => s + Number(p.valor), 0),
      recebido: normais.reduce((s, p) => s + Number(p.valorPago ?? 0), 0),
      emAberto: normais.filter((p) => !p.pagoEm).reduce((s, p) => s + Number(p.valor), 0),
    };
  });
}

export interface MesResumo {
  chave: string;
  rotulo: string;
  /** Parcelas que vencem no mês (contratos não cancelados, fora das renegociadas). */
  previsto: number;
  /** Dinheiro que entrou no mês (por data de recebimento). */
  recebido: number;
  /** Do que vence no mês, o que ainda não foi pago. */
  emAberto: number;
  despesasPagas: number;
  resultado: number;
}

/** Resumo mês a mês do período: previsto, recebido, em aberto, despesas pagas e resultado. */
export async function resumoMensal({ inicio, fim }: Periodo): Promise<MesResumo[]> {
  const ini = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth(), 1));
  const ultimo = new Date(Date.UTC(fim.getUTCFullYear(), fim.getUTCMonth() + 1, 0));
  const [parcelas, despesas, externos] = await Promise.all([
    prisma.parcela.findMany({
      where: { contrato: { status: { not: "CANCELADO" } }, OR: [{ vencimento: { gte: ini, lte: ultimo } }, { pagoEm: { gte: ini, lte: ultimo } }] },
      select: { vencimento: true, valor: true, pagoEm: true, valorPago: true, renegociadaEm: true },
    }),
    prisma.despesa.findMany({ where: { pagoEm: { gte: ini, lte: ultimo } }, select: { pagoEm: true, valorPago: true } }),
    prisma.recebimentoExterno.findMany({ where: { data: { gte: ini, lte: ultimo } }, select: { data: true, valor: true } }),
  ]);

  const meses = new Map<string, MesResumo>();
  for (let d = ini, n = 0; d <= ultimo && n < 60; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)), n++) {
    const chave = chaveMes(d);
    meses.set(chave, {
      chave,
      rotulo: new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" }).format(d).replace(".", "").replace(" de ", "/"),
      previsto: 0, recebido: 0, emAberto: 0, despesasPagas: 0, resultado: 0,
    });
  }
  for (const p of parcelas) {
    const v = meses.get(chaveMes(p.vencimento));
    if (v && !p.renegociadaEm) {
      v.previsto += Number(p.valor);
      if (!p.pagoEm) v.emAberto += Number(p.valor);
    }
    if (p.pagoEm) {
      const r = meses.get(chaveMes(p.pagoEm));
      if (r) r.recebido += Number(p.valorPago ?? 0);
    }
  }
  for (const e of externos) {
    const m = meses.get(chaveMes(e.data));
    if (m) m.recebido += Number(e.valor);
  }
  for (const d of despesas) {
    const m = d.pagoEm ? meses.get(chaveMes(d.pagoEm)) : undefined;
    if (m) m.despesasPagas += Number(d.valorPago ?? 0);
  }
  return [...meses.values()].map((m) => ({ ...m, resultado: m.recebido - m.despesasPagas }));
}
