import { Plus } from "lucide-react";
import ConfirmButton from "@/components/ConfirmButton";
import Flash from "@/components/Flash";
import MaskedInput from "@/components/MaskedInput";
import SeletorMes from "@/components/SeletorMes";
import { criarRecebimentoExterno, excluirRecebimentoExterno } from "@/app/actions/recebimentos";
import { requireUser } from "@/lib/auth";
import { dateBR, hoje, isoDate, money } from "@/lib/format";
import { CATEGORIAS_RECEBIMENTO, CATEGORIA_RECEBIMENTO_LABEL, FORMAS, FORMA_LABEL } from "@/lib/labels";
import { mesDe } from "@/lib/mes";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const metadata = { title: "Recebimentos externos" };

export default async function Recebimentos({ searchParams }: { searchParams: Promise<{ mes?: string; erro?: string; ok?: string }> }) {
  const [, sp] = await Promise.all([requireUser("baixar"), searchParams]);
  const h = hoje();
  const mes = mesDe(sp.mes) ?? mesDe(`${h.getUTCFullYear()}-${String(h.getUTCMonth() + 1).padStart(2, "0")}`)!;
  const dentro = { gte: mes.inicio, lte: mes.fim };

  const [lista, clientes, contratos, parcelasDoMes] = await Promise.all([
    prisma.recebimentoExterno.findMany({ where: { data: dentro }, orderBy: [{ data: "desc" }, { criadoEm: "desc" }], include: { cliente: true } }),
    prisma.cliente.findMany({ where: { ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }),
    prisma.contrato.findMany({ where: { status: { not: "CANCELADO" } }, orderBy: { numero: "desc" }, take: 300, select: { id: true, numero: true, cliente: { select: { nome: true } } } }),
    prisma.parcela.aggregate({ where: { pagoEm: dentro }, _sum: { valorPago: true }, _count: true }),
  ]);
  const totalExterno = lista.reduce((s, r) => s + Number(r.valor), 0);
  const totalParcelas = Number(parcelasDoMes._sum.valorPago ?? 0);
  const volta = `/recebimentos?mes=${mes.chave}`;

  return (
    <main className="max-w-5xl space-y-5">
      <Flash erro={sp.erro} ok={sp.ok} />
      <div>
        <h1>Recebimentos externos</h1>
        <p className="mt-1 text-sm text-ink-soft">Dinheiro que entrou e <strong>não é parcela de contrato</strong>: impressão paga à parte, renovação paga por fora, etc. Entra no caixa e nos relatórios, mas <strong>não vira contrato, não conta como nova veiculação e não ocupa ponto</strong>.</p>
      </div>

      <details id="novo" className="card p-4" open>
        <summary className="flex cursor-pointer items-center gap-2 font-semibold text-gold"><Plus className="size-4" /> Registrar recebimento externo</summary>
        <form action={criarRecebimentoExterno} className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="data">Data em que entrou</label>
            <input className="input" id="data" name="data" type="date" defaultValue={isoDate(h)} required />
          </div>
          <div>
            <label className="label" htmlFor="valor">Valor (R$)</label>
            <MaskedInput className="input" id="valor" name="valor" mask="dinheiro" placeholder="350,00" required />
          </div>
          <div>
            <label className="label" htmlFor="categoria">Tipo</label>
            <select className="input" id="categoria" name="categoria" defaultValue="PRODUCAO">
              {CATEGORIAS_RECEBIMENTO.map((c) => <option key={c} value={c}>{CATEGORIA_RECEBIMENTO_LABEL[c]}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="forma">Forma de recebimento</label>
            <select className="input" id="forma" name="forma" defaultValue="PIX">
              {FORMAS.map((f) => <option key={f} value={f}>{FORMA_LABEL[f]}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="clienteId">Cliente (se já cadastrado)</label>
            <select className="input" id="clienteId" name="clienteId" defaultValue="">
              <option value="">— não cadastrado / avulso —</option>
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="clienteNome">Ou o nome de quem pagou</label>
            <input className="input" id="clienteNome" name="clienteNome" placeholder="Usado só se o cliente acima não for escolhido" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="contratoId">Contrato relacionado (opcional, p.ex. renovação)</label>
            <select className="input" id="contratoId" name="contratoId" defaultValue="">
              <option value="">— nenhum —</option>
              {contratos.map((c) => <option key={c.id} value={c.id}>#{c.numero} · {c.cliente.nome}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="descricao">Descrição</label>
            <input className="input" id="descricao" name="descricao" placeholder="Ex.: impressão de lona 9x3 para o cliente X" />
          </div>
          <div className="sm:col-span-2"><button className="btn btn-gold" type="submit">Registrar recebimento</button></div>
        </form>
      </details>

      <SeletorMes base="/recebimentos" mes={mes} />

      <section className="grid grid-cols-3 gap-3">
        <div className="card p-4"><p className="label">Parcelas recebidas</p><p className="font-display text-lg font-bold">{money(totalParcelas)}</p><p className="mt-1 text-xs text-ink-soft">{parcelasDoMes._count} recebimento(s)</p></div>
        <div className="card p-4"><p className="label">Recebimentos externos</p><p className="font-display text-lg font-bold text-grad">{money(totalExterno)}</p><p className="mt-1 text-xs text-ink-soft">{lista.length} lançamento(s)</p></div>
        <div className="card p-4"><p className="label">Total no sistema</p><p className="font-display text-lg font-bold text-good">{money(totalParcelas + totalExterno)}</p><p className="mt-1 text-xs text-ink-soft">para conferir com o banco</p></div>
      </section>

      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>Data</th><th>Quem pagou</th><th>Tipo</th><th>Descrição</th><th>Forma</th><th>Valor</th><th></th></tr></thead>
          <tbody>
            {lista.length === 0 && <tr><td colSpan={7} className="text-ink-soft">Nenhum recebimento externo neste mês.</td></tr>}
            {lista.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap">{dateBR(r.data)}</td>
                <td className="font-medium">{r.cliente?.nome ?? r.clienteNome ?? <span className="text-ink-faint">avulso</span>}</td>
                <td className="text-xs">{CATEGORIA_RECEBIMENTO_LABEL[r.categoria]}</td>
                <td className="text-xs">{r.descricao ?? "—"}{r.criadoPor && <span className="block text-ink-faint">por {r.criadoPor}</span>}</td>
                <td>{FORMA_LABEL[r.forma]}</td>
                <td className="whitespace-nowrap font-semibold tabular-nums text-good">{money(r.valor)}</td>
                <td>
                  <form action={excluirRecebimentoExterno.bind(null, r.id, volta)}>
                    <ConfirmButton className="btn btn-sm btn-danger" mensagem={`Excluir o recebimento de ${money(r.valor)} do dia ${dateBR(r.data)}?`}>Excluir</ConfirmButton>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
          {lista.length > 0 && (
            <tfoot><tr><td colSpan={5} className="font-semibold text-gold">Total</td><td className="font-semibold tabular-nums text-good">{money(totalExterno)}</td><td></td></tr></tfoot>
          )}
        </table>
      </div>
    </main>
  );
}
