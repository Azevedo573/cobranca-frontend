import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import {
  acordoCobrancas,
  acordos,
  cobrancas,
  configuracaoBoleto,
  custasJudiciais,
  parcelasAcordo,
} from "../drizzle/schema";
import type { getDb } from "./db";
import { condicaoAcordoVivo } from "./acordo-vivo-sql";
import { carregarCreditoAnterior } from "./credito-acordo";
import type { CreditoAnterior } from "../shared/credito-acordo";
import { STATUS_COBRANCA_ACORDAVEL, problemaDoDesconto } from "../shared/desconto-acordo";

export { STATUS_COBRANCA_ACORDAVEL };

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export interface ParcelaNovoAcordo {
  installmentNumber: number;
  amount: number;
  dueDate: Date;
  snapshotPrincipal?: number;
  snapshotJuros?: number;
  snapshotMulta?: number;
  snapshotCorrecao?: number;
  snapshotHonorarios?: number;
  snapshotValorAtualizado?: number;
  snapshotDescricao?: string;
}

export interface ComposicaoNovoAcordo {
  descontoValor: number;
  descontoPercentual?: number | null;
  custasAvulsasValor: number;
  outrasDespesasValor: number;
  taxaCobrancaValor: number;
  /** Valor já pago em acordo quebrado das mesmas dívidas, como a tela calculou. */
  creditoAnteriorValor?: number;
  /** Desconto sobre o valor original aprovado em assembleia (ata já armazenada). */
  descontoAssembleia?: { data: Date; ataUrl: string };
}

export interface NovoAcordoInput {
  cobrancaIds: number[];
  devedorId: number;
  condominioId: number;
  acordoOrigemId?: number;
  totalAmount: number;
  agreedAmount: number;
  installments: number;
  firstPaymentDate: Date;
  paymentFrequency: "mensal" | "semanal" | "quinzenal";
  notes?: string;
  parcelas: ParcelaNovoAcordo[];
  composicao?: ComposicaoNovoAcordo;
}


const inteiroPositivo = (v: unknown) => Number.isSafeInteger(v) && (v as number) > 0;
const recusar = (message: string) => new TRPCError({ code: "BAD_REQUEST", message });

/**
 * Regras que todo acordo precisa cumprir antes de tocar no banco. Sem elas o acordo
 * fica impossível de baixar (a baixa exige soma das parcelas = total acordado).
 */
export function validarNovoAcordo(input: NovoAcordoInput): void {
  if (!input.cobrancaIds.length) throw recusar("Selecione ao menos uma cobrança.");
  if (input.cobrancaIds.some((id) => !inteiroPositivo(id)) || new Set(input.cobrancaIds).size !== input.cobrancaIds.length) {
    throw recusar("Lista de cobranças inválida.");
  }
  if (!inteiroPositivo(input.agreedAmount)) throw recusar("O total do acordo precisa ser maior que zero.");
  if (!Number.isSafeInteger(input.totalAmount) || input.totalAmount < 0) throw recusar("Valor original inválido.");
  if (!input.parcelas.length) throw recusar("O acordo precisa ter ao menos uma parcela.");
  const numeros = input.parcelas.map((p) => p.installmentNumber);
  if (numeros.some((n) => !Number.isSafeInteger(n) || n < 0) || new Set(numeros).size !== numeros.length) {
    throw recusar("Numeração das parcelas inválida.");
  }
  const regulares = input.parcelas.filter((p) => p.installmentNumber > 0);
  if (!regulares.length) throw recusar("O acordo precisa ter ao menos uma parcela além da entrada.");
  if (input.installments !== regulares.length) throw recusar("O número de parcelas não confere com o plano.");
  if (input.parcelas.some((p) => !inteiroPositivo(p.amount))) throw recusar("Cada parcela precisa ter valor maior que zero.");
  if (input.parcelas.some((p) => !(p.dueDate instanceof Date) || Number.isNaN(p.dueDate.getTime()))) {
    throw recusar("Vencimento de parcela inválido.");
  }
  const soma = input.parcelas.reduce((total, p) => total + p.amount, 0);
  if (soma !== input.agreedAmount) {
    throw recusar(`A soma das parcelas (${(soma / 100).toFixed(2)}) não confere com o total do acordo (${(input.agreedAmount / 100).toFixed(2)}).`);
  }
  if (input.composicao) {
    const snap = input.parcelas.find((p) => p.snapshotValorAtualizado != null);
    const base = snap?.snapshotValorAtualizado;
    if (base != null && input.composicao.descontoValor > base) {
      throw recusar("O desconto não pode ser maior que a base dos títulos.");
    }
    const assembleia = input.composicao.descontoAssembleia;
    if (assembleia) {
      if (!(assembleia.data instanceof Date) || Number.isNaN(assembleia.data.getTime())) throw recusar("Informe a data da assembleia que aprovou o desconto.");
      if (assembleia.data.getTime() > Date.now() + 24 * 3600_000) throw recusar("A data da assembleia não pode ser futura.");
      if (!assembleia.ataUrl) throw recusar("Anexe a ata da assembleia que aprovou o desconto.");
    }
    if (input.composicao.descontoValor > 0) {
      // Honorários nunca têm desconto; o valor original só com aprovação da assembleia.
      if (!snap || snap.snapshotJuros == null || snap.snapshotMulta == null || snap.snapshotCorrecao == null || snap.snapshotPrincipal == null) {
        throw recusar("Desconto sem a composição dos títulos (juros, multa e correção). Feche e abra o acordo de novo.");
      }
      const problema = problemaDoDesconto(input.composicao.descontoValor, {
        principal: snap.snapshotPrincipal, juros: snap.snapshotJuros, multa: snap.snapshotMulta, correcao: snap.snapshotCorrecao,
      }, !!assembleia);
      if (problema) throw recusar(problema);
    }
  }
}

/** Valor original do acordo: total atualizado dos títulos, sem desconto (snapshot da formalização). */
export function valorOriginalDoAcordo(input: NovoAcordoInput): number {
  const base = input.parcelas.find((p) => p.snapshotValorAtualizado != null)?.snapshotValorAtualizado;
  return base != null && Number.isSafeInteger(base) && base >= 0 ? base : input.totalAmount;
}

/**
 * Cria o acordo inteiro numa transação: ou tudo é gravado (acordo, parcelas,
 * vínculos, status das cobranças, custas, cancelamento do acordo consolidado e
 * reserva de nosso número), ou nada é.
 */
export async function criarAcordoTransacional(db: Db, input: NovoAcordoInput): Promise<{ acordoId: number; custasVinculadas: number; creditoAnterior: CreditoAnterior }> {
  validarNovoAcordo(input);
  return db.transaction(async (tx) => {
    // 1. Acordos ativos do devedor travados primeiro: a baixa (recebimento-acordo.ts)
    //    trava acordo → parcelas → vínculos → cobranças; seguir a mesma ordem evita deadlock.
    const ativos = await tx.select({ id: acordos.id }).from(acordos)
      .where(and(eq(acordos.devedorId, input.devedorId), eq(acordos.status, "ativo"))).orderBy(asc(acordos.id)).for("update");
    // 2. Cobranças travadas (por id, depois dos acordos — mesma ordem da baixa): pertencem ao devedor/condomínio e ainda podem entrar em acordo.
    const cobs = await tx.select().from(cobrancas).where(inArray(cobrancas.id, input.cobrancaIds)).orderBy(asc(cobrancas.id)).for("update");
    if (cobs.length !== input.cobrancaIds.length) throw new TRPCError({ code: "NOT_FOUND", message: "Cobrança não encontrada." });
    const permitidos: readonly string[] = input.acordoOrigemId
      ? [...STATUS_COBRANCA_ACORDAVEL, "em_acordo"]
      : STATUS_COBRANCA_ACORDAVEL;
    for (const c of cobs) {
      if (c.devedorId !== input.devedorId || c.condominioId !== input.condominioId) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Cobrança fora do devedor do acordo." });
      }
      if (!permitidos.includes(c.status)) {
        throw new TRPCError({ code: "CONFLICT", message: `A cobrança #${c.id} não está mais disponível para acordo (situação: ${c.status}). Atualize a tela.` });
      }
    }

    // Consolidação: cancela os acordos ativos do devedor nesta mesma transação.
    if (input.acordoOrigemId) {
      if (!ativos.some((a) => a.id === input.acordoOrigemId)) {
        throw new TRPCError({ code: "CONFLICT", message: "O acordo a consolidar não está mais ativo." });
      }
      await tx.update(acordos).set({ status: "cancelado" })
        .where(and(eq(acordos.devedorId, input.devedorId), eq(acordos.status, "ativo")));
    }

    // 3. Nenhuma cobrança pode continuar em outro acordo vivo. É a mesma regra da baixa
    //    (recebimento-acordo.ts): um acordo criado assim nunca conseguiria receber pagamento.
    const emUso = await tx.select({ cobrancaId: acordoCobrancas.cobrancaId, acordoId: acordos.id, status: acordos.status })
      .from(acordoCobrancas)
      .innerJoin(acordos, eq(acordos.id, acordoCobrancas.acordoId))
      .where(and(inArray(acordoCobrancas.cobrancaId, input.cobrancaIds), condicaoAcordoVivo()));
    if (emUso.length) {
      const u = emUso[0];
      throw new TRPCError({
        code: "CONFLICT",
        message: u.status === "inadimplente"
          ? `A cobrança #${u.cobrancaId} ainda está vinculada ao acordo #${u.acordoId}, quebrado com pagamento parcial. Um novo acordo com ela não conseguiria receber baixa; fale com o suporte antes de renegociar.`
          : `A cobrança #${u.cobrancaId} já está no acordo #${u.acordoId}, que continua ativo.`,
      });
    }

    // 4. Custas avulsas: só são vinculadas quando entraram no valor do acordo.
    const livres = await tx.select({ id: custasJudiciais.id, valor: custasJudiciais.valor }).from(custasJudiciais)
      .where(and(eq(custasJudiciais.devedorId, input.devedorId), isNull(custasJudiciais.acordoId))).for("update");
    const somaLivres = livres.reduce((s, c) => s + c.valor, 0);
    let custasVinculadas = 0;
    if (input.composicao) {
      if (input.composicao.custasAvulsasValor !== somaLivres) {
        throw new TRPCError({ code: "CONFLICT", message: "As custas avulsas do devedor mudaram desde que a tela foi aberta. Feche e abra o acordo de novo." });
      }
      custasVinculadas = livres.length;
    }

    // 4b. Crédito do valor já pago em acordo quebrado dessas dívidas: recalculado aqui,
    //     com as dívidas travadas. Tela desatualizada (ou sem o crédito) é recusada.
    const credito = await carregarCreditoAnterior(tx, input.devedorId, input.cobrancaIds);
    const creditoTela = input.composicao?.creditoAnteriorValor ?? 0;
    if (credito.valor !== creditoTela) {
      throw new TRPCError({
        code: "CONFLICT",
        message: credito.valor > 0
          ? `Estas dívidas têm R$ ${(credito.valor / 100).toFixed(2).replace(".", ",")} já pagos em acordo anterior, que precisam entrar como crédito. Feche e abra o acordo de novo.`
          : "O crédito de acordo anterior mudou desde que a tela foi aberta. Feche e abra o acordo de novo.",
      });
    }

    // 5. Acordo.
    const [res] = await tx.insert(acordos).values({
      devedorId: input.devedorId,
      condominioId: input.condominioId,
      acordoOrigemId: input.acordoOrigemId,
      totalAmount: valorOriginalDoAcordo(input),
      agreedAmount: input.agreedAmount,
      installments: input.installments,
      firstPaymentDate: input.firstPaymentDate,
      paymentFrequency: input.paymentFrequency,
      notes: input.notes,
      ...(input.composicao ? {
        descontoValor: input.composicao.descontoValor,
        descontoPercentual: input.composicao.descontoPercentual != null && input.composicao.descontoPercentual > 0
          ? input.composicao.descontoPercentual.toFixed(4) : null,
        custasAvulsasValor: input.composicao.custasAvulsasValor,
        outrasDespesasValor: input.composicao.outrasDespesasValor,
        taxaCobrancaValor: input.composicao.taxaCobrancaValor,
        creditoAnteriorValor: credito.valor,
        creditoAnteriorHonorarios: credito.honorarios,
        descontoAssembleiaData: input.composicao.descontoAssembleia?.data ?? null,
        descontoAssembleiaAtaUrl: input.composicao.descontoAssembleia?.ataUrl ?? null,
      } : {}),
    });
    const acordoId = Number((res as { insertId?: number }).insertId ?? 0);
    if (!acordoId) throw new Error("Falha ao obter ID do acordo criado");

    // 6. Nosso número: reserva travada na mesma transação (dois acordos simultâneos
    //    nunca recebem a mesma faixa; se algo falhar, a reserva também é desfeita).
    const [config] = await tx.select({ id: configuracaoBoleto.id, nossoNumeroAtual: configuracaoBoleto.nossoNumeroAtual,
      numeroSequencialArquivo: configuracaoBoleto.numeroSequencialArquivo })
      .from(configuracaoBoleto).where(eq(configuracaoBoleto.condominioId, input.condominioId)).for("update");
    const nossoNumeroBase = config ? config.nossoNumeroAtual : null;
    if (config) {
      await tx.update(configuracaoBoleto).set({
        numeroSequencialArquivo: config.numeroSequencialArquivo + 1,
        nossoNumeroAtual: config.nossoNumeroAtual + input.parcelas.length,
      }).where(eq(configuracaoBoleto.id, config.id));
    }

    // 7. Parcelas com snapshot da formalização.
    await tx.insert(parcelasAcordo).values(input.parcelas.map((p, idx) => ({
      acordoId,
      installmentNumber: p.installmentNumber,
      amount: p.amount,
      dueDate: p.dueDate,
      status: "pendente" as const,
      nossoNumero: nossoNumeroBase !== null ? String(nossoNumeroBase + idx).padStart(10, "0") : undefined,
      nossoNumeroOrigem: nossoNumeroBase !== null ? ("reserva_local" as const) : null,
      canalBancario: null,
      statusRemessa: "nao_enviado" as const,
      snapshotPrincipal: p.snapshotPrincipal ?? null,
      snapshotJuros: p.snapshotJuros ?? null,
      snapshotMulta: p.snapshotMulta ?? null,
      snapshotCorrecao: p.snapshotCorrecao ?? null,
      snapshotHonorarios: p.snapshotHonorarios ?? null,
      snapshotValorAtualizado: p.snapshotValorAtualizado ?? null,
      snapshotDescricao: p.snapshotDescricao ?? null,
    })));

    // 8. Vínculos com o valor original travado e cobranças em acordo.
    await tx.insert(acordoCobrancas).values(cobs.map((c) => ({ acordoId, cobrancaId: c.id, valorOriginal: c.amount })));
    // A etiqueta "Judicial" acompanha a dívida: a quebra a devolve a "judicial".
    const judiciais = cobs.filter((c) => c.status === "judicial").map((c) => c.id);
    if (judiciais.length) await tx.update(cobrancas).set({ ajuizada: true }).where(inArray(cobrancas.id, judiciais));
    await tx.update(cobrancas).set({ status: "em_acordo" }).where(inArray(cobrancas.id, input.cobrancaIds));

    // 9. Custas que entraram no valor ficam presas a este acordo.
    if (custasVinculadas) {
      await tx.update(custasJudiciais).set({ acordoId })
        .where(and(inArray(custasJudiciais.id, livres.map((c) => c.id)), isNull(custasJudiciais.acordoId)));
    }
    return { acordoId, custasVinculadas, creditoAnterior: credito };
  });
}
