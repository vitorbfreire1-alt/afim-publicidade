import Link from "next/link";
import { Plus } from "lucide-react";
import Flash from "@/components/Flash";
import PagarDespesa from "@/components/PagarDespesa";
import StatusBadge from "@/components/StatusBadge";
import { requireUser } from "@/lib/auth";
import { filtroDespesaEmAtraso, statusParcela } from "@/lib/financeiro";
import { dateBR, hoje, money } from "@/lib/format";
import { CATEGORIA_LABEL } from "@/lib/labels";
import SeletorMes from "@/components/SeletorMes";
import { mesDe } from "@/lib/mes";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const metadata = { title: "Despesas" };

const FILTROS = { atraso: "Em atraso", pagar: "A pagar", pagas: "Pagas" } as const;
type Filtro = keyof typeof FILTROS;

export default async function Despesas({ searchParams }: { searchParams: Promise<{ f?: string; mes?: string; erro?: string; ok?: string }> }) {
  const [, sp] = await Promise.all([requireUser("despesas"), searchParams]);
  const f: Filtro = sp.f && sp.f in FILTROS ? (sp.f as Filtro) : "pagar";
  const h = hoje();

  const mes = mesDe(sp.mes);
  const where =
    f === "atraso" ? { ...filtroDespesaEmAtraso(), vencimento: { lt: h, ...(mes ? { gte: mes.inicio, lte: mes.fim } : {}) } }
    : f === "pagar" ? { pagoEm: null, vencimento: { gte: mes && mes.inicio > h ? mes.inicio : h, ...(mes ? { lte: mes.fim } : {}) } }
    : { pagoEm: mes ? { gte: mes.inicio, lte: mes.fim } : { not: null } };
  // Resumo do mês escolhido: o que vence, o que foi pago e o que ainda falta pagar.
  const resumo = mes
    ? await Promise.all([
        prisma.despesa.aggregate({ where: { vencimento: { gte: mes.inicio, lte: mes.fim } }, _sum: { valor: true }, _count: true }),
        prisma.despesa.aggregate({ where: { pagoEm: { gte: mes.inicio, lte: mes.fim } }, _sum: { valorPago: true }, _count: true }),
        prisma.despesa.aggregate({ where: { pagoEm: null, vencimento: { gte: mes.inicio, lte: mes.fim } }, _sum: { valor: true }, _count: true }),
      ])
    : null;
  const despesas = await prisma.despesa.findMany({
    where,
    orderBy: f === "pagas" ? { pagoEm: "desc" } : { vencimento: "asc" },
    take: 200,
    include: { ponto: true },
  });
  const total = despesas.reduce((s, d) => s + Number(f === "pagas" ? d.valorPago : d.valor), 0);
  const volta = `/despesas?f=${f}${mes ? `&mes=${mes.chave}` : ""}`;

  return (
    <main>
      <Flash erro={sp.erro} ok={sp.ok} />
      <div className="mb-5 flex items-center justify-between gap-3">
        <h1>Despesas</h1>
        <Link className="btn btn-gold" href="/despesas/nova"><Plus className="size-4" /> Nova despesa</Link>
      </div>
      <div className="mb-4 flex gap-2 overflow-x-auto">
        {(Object.keys(FILTROS) as Filtro[]).map((k) => (
          <Link key={k} href={`/despesas?f=${k}${mes ? `&mes=${mes.chave}` : ""}`} className={`btn btn-sm whitespace-nowrap ${k === f ? "btn-gold" : ""}`}>{FILTROS[k]}</Link>
        ))}
      </div>

      <SeletorMes base="/despesas" mes={mes} extra={{ f }} />
      {resumo && (
        <section className="mb-4 grid grid-cols-3 gap-3">
          <div className="card p-4"><p className="label">Vence no mês</p><p className="font-display text-lg font-bold">{money(resumo[0]._sum.valor)}</p><p className="mt-1 text-xs text-ink-soft">{resumo[0]._count} despesa(s)</p></div>
          <div className="card p-4"><p className="label">Pago no mês</p><p className="font-display text-lg font-bold text-danger">{money(resumo[1]._sum.valorPago)}</p><p className="mt-1 text-xs text-ink-soft">{resumo[1]._count} pagamento(s)</p></div>
          <div className="card p-4"><p className="label">Falta pagar do mês</p><p className="font-display text-lg font-bold text-warn">{money(resumo[2]._sum.valor)}</p><p className="mt-1 text-xs text-ink-soft">{resumo[2]._count} despesa(s)</p></div>
        </section>
      )}

      <div className="card table-wrap">
        <table className="table">
          <thead>
            <tr><th>Despesa</th><th>Categoria</th><th>Ponto</th><th>{f === "pagas" ? "Paga em" : "Vencimento"}</th><th>Valor</th><th>Situação</th><th></th></tr>
          </thead>
          <tbody>
            {despesas.length === 0 && <tr><td colSpan={7} className="text-ink-soft">Nada por aqui.</td></tr>}
            {despesas.map((d) => (
              <tr key={d.id}>
                <td>
                  <span className="font-medium">{d.descricao}</span>
                  {d.fornecedor && <span className="block text-xs text-ink-faint">{d.fornecedor}</span>}
                </td>
                <td>{CATEGORIA_LABEL[d.categoria]}</td>
                <td>{d.ponto?.nome ?? "—"}</td>
                <td className="whitespace-nowrap">{dateBR(f === "pagas" ? d.pagoEm : d.vencimento)}</td>
                <td className="whitespace-nowrap">{money(f === "pagas" ? d.valorPago : d.valor)}</td>
                <td><StatusBadge status={statusParcela(d, h)} rotulos={{ PAGA: "Paga", ATRASADA: "Em atraso", A_VENCER: "A vencer" }} /></td>
                <td><PagarDespesa id={d.id} valor={Number(d.valor)} volta={volta} pagoEm={d.pagoEm} emSerie={Boolean(d.grupo)} /></td>
              </tr>
            ))}
          </tbody>
          {despesas.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={4} className="font-semibold text-gold">Total ({despesas.length})</td>
                <td colSpan={3} className="font-semibold">{money(total)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {despesas.length === 200 && <p className="mt-2 text-xs text-ink-faint">Mostrando as 200 primeiras.</p>}
    </main>
  );
}
