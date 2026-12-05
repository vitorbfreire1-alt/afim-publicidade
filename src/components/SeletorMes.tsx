import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { mesesDoSeletor, type MesEscolhido, nomeDoMes } from "@/lib/mes";

/**
 * Faixa para separar a tela mês a mês: "Todos" + um botão por mês, com setas para o mês anterior e o seguinte.
 * Mantém os demais filtros da tela (`extra`) e guarda o mês na URL (?mes=AAAA-MM).
 */
export default function SeletorMes({ base, mes, extra = {} }: { base: string; mes: MesEscolhido | null; extra?: Record<string, string> }) {
  const meses = mesesDoSeletor();
  const href = (chave: string | null) => {
    const q = new URLSearchParams(extra);
    if (chave) q.set("mes", chave);
    const s = q.toString();
    return `${base}${s ? `?${s}` : ""}`;
  };
  const i = mes ? meses.findIndex((m) => m.chave === mes.chave) : -1;
  const anterior = i > 0 ? meses[i - 1].chave : null;
  const proximo = i >= 0 && i < meses.length - 1 ? meses[i + 1].chave : null;
  return (
    <div className="no-print mb-4">
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Mês">
        <Link href={href(null)} role="tab" aria-selected={!mes} className={`btn btn-sm shrink-0 ${!mes ? "btn-gold" : ""}`}>Todos</Link>
        {mes && anterior && <Link href={href(anterior)} className="btn btn-sm shrink-0" aria-label="Mês anterior"><ChevronLeft className="size-4" /></Link>}
        {meses.map((m) => (
          <Link
            key={m.chave}
            href={href(m.chave)}
            role="tab"
            aria-selected={mes?.chave === m.chave}
            className={`btn btn-sm shrink-0 whitespace-nowrap ${mes?.chave === m.chave ? "btn-gold" : ""} ${m.atual && mes?.chave !== m.chave ? "ring-1 ring-gold/50" : ""}`}
          >
            {m.rotulo}
          </Link>
        ))}
        {mes && proximo && <Link href={href(proximo)} className="btn btn-sm shrink-0" aria-label="Próximo mês"><ChevronRight className="size-4" /></Link>}
      </div>
      {mes && <p className="mt-1 text-sm font-semibold text-gold-soft first-letter:uppercase">{nomeDoMes(mes)}</p>}
    </div>
  );
}
