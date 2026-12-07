"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { CategoriaRecebimento, FormaPagamento } from "@prisma/client";
import { msg } from "@/components/Flash";
import { registrar } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { data, texto } from "@/lib/form";
import { money, parseMoney } from "@/lib/format";
import { CATEGORIAS_RECEBIMENTO, FORMAS } from "@/lib/labels";
import { prisma } from "@/lib/prisma";

/** Registra dinheiro que entrou fora das parcelas de contrato (impressão avulsa, renovação paga por fora...). */
export async function criarRecebimentoExterno(fd: FormData) {
  const user = await requireUser("baixar");
  const volta = (t: string) => redirect(msg("/recebimentos", "erro", t));
  const dia = data(fd, "data");
  const valor = parseMoney(fd.get("valor"));
  const forma = String(fd.get("forma") ?? "") as FormaPagamento;
  const categoria = String(fd.get("categoria") ?? "") as CategoriaRecebimento;
  const clienteId = texto(fd, "clienteId");
  const contratoId = texto(fd, "contratoId");
  if (!dia) volta("Informe a data em que o dinheiro entrou.");
  if (!(valor > 0)) volta("Informe um valor maior que zero.");
  if (!FORMAS.includes(forma)) volta("Escolha a forma de recebimento.");
  if (!CATEGORIAS_RECEBIMENTO.includes(categoria)) volta("Escolha o tipo do recebimento.");
  if (clienteId && !(await prisma.cliente.findUnique({ where: { id: clienteId } }))) volta("Cliente inválido.");

  const r = await prisma.recebimentoExterno.create({
    data: {
      data: dia!,
      valor,
      forma,
      categoria,
      descricao: texto(fd, "descricao"),
      clienteId,
      clienteNome: clienteId ? null : texto(fd, "clienteNome"),
      contratoId,
      criadoPor: user.nome,
    },
  });
  await registrar(user, "registrou recebimento externo", "RecebimentoExterno", r.id, money(valor));
  revalidatePath("/", "layout");
  const mes = dia!.toISOString().slice(0, 7);
  redirect(msg(`/recebimentos?mes=${mes}`, "ok", `Recebimento externo de ${money(valor)} registrado.`));
}

export async function excluirRecebimentoExterno(id: string, volta: string) {
  const user = await requireUser("baixar");
  const r = await prisma.recebimentoExterno.findUnique({ where: { id } });
  if (!r) redirect(msg(volta, "erro", "Recebimento não encontrado."));
  await prisma.recebimentoExterno.delete({ where: { id } });
  await registrar(user, "excluiu recebimento externo", "RecebimentoExterno", id, money(r!.valor));
  revalidatePath("/", "layout");
  redirect(msg(volta, "ok", "Recebimento externo excluído."));
}
