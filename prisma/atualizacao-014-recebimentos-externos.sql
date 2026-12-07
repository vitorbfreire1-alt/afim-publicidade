-- Atualização 014: recebimentos externos (dinheiro que entra fora das parcelas de contrato).

CREATE TYPE "CategoriaRecebimento" AS ENUM ('PRODUCAO', 'RENOVACAO', 'OUTROS');

CREATE TABLE "RecebimentoExterno" (
    "id" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "valor" DECIMAL(12,2) NOT NULL,
    "forma" "FormaPagamento" NOT NULL DEFAULT 'PIX',
    "categoria" "CategoriaRecebimento" NOT NULL DEFAULT 'OUTROS',
    "descricao" TEXT,
    "clienteId" TEXT,
    "clienteNome" TEXT,
    "contratoId" TEXT,
    "criadoPor" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RecebimentoExterno_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RecebimentoExterno_data_idx" ON "RecebimentoExterno"("data");
ALTER TABLE "RecebimentoExterno" ADD CONSTRAINT "RecebimentoExterno_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;
