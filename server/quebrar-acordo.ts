import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray } from "drizzle-orm";
import {
  acordoCobrancas,
  acordos,
  btgCobrancasEmitidas,
  cobrancas,
  custasJudiciais,
  parcelasAcordo,
} from "../drizzle/schema";
import type { getDb } from "./db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Leitor = Pick<Db, "select">;

/** Emissões BTG que ainda podem ser pagas pelo devedor (registradas ou em dúvida). */
export const STATUS_BTG_COBRAVEL = ["reservada", "enviando", "emitida", "incerta"] as const;
const PARCELA_EM_ABERTO = ["pendente", "atrasado"] as const;

/** Um acordo só pode ser quebrado uma vez: depois disso o abatimento já foi aplicado. */
export function acordoPodeSerQuebrado(acordo: { status: string; dataQuebra: Date | null }): boolean {
  return acordo.status === "ativo" || (acordo.status === "inadimplente" && acordo.dataQuebra == null);
}

/** Boletos BTG ainda pagáveis das parcelas em aberto do acordo. */
export async function contarBoletosBtgAtivos(db: Leitor, parcelaIds: number[]): Promise<number> {
  if (!parcelaIds.length) return 0;
  const linhas = await db.select({ id: btgCobrancasEmitidas.id }).from(btgCobrancasEmitidas).where(and(
    eq(btgCobrancasEmitidas.origemTipo, "parcela_acordo"),
    inArray(btgCobrancasEmitidas.origemId, parcelaIds),
    inArray(btgCobrancasEmitidas.status, [...STATUS_BTG_COBRAVEL]),
  ));
  return linhas.length;
}

export interface PreviaQuebra {
  podeQuebrar: boolean;
  motivoBloqueio: string | null;
  parcelasPagas: number;
  parcelasACancelar: number;
  valorJaPago: number;
  boletosBtgAtivos: number;
}

export async function previaQuebraAcordo(db: Db, acordoId: number): Promise<PreviaQuebra> {
  const [acordo] = await db.select().from(acordos).where(eq(acordos.id, acordoId)).limit(1);
  if (!acordo) throw new TRPCError({ code: "NOT_FOUND", message: "Acordo não encontrado" });
  const parcelas = await db.select().from(parcelasAcordo).where(eq(parcelasAcordo.acordoId, acordoId));
  const pagas = parcelas.filter((p) => p.status === "pago");
  const abertas = parcelas.filter((p) => (PARCELA_EM_ABERTO as readonly string[]).includes(p.status));
  const pode = acordoPodeSerQuebrado(acordo);
  return {
    podeQuebrar: pode,
    motivoBloqueio: pode ? null : motivoNaoQuebravel(acordo.status),
    parcelasPagas: pagas.length,
    parcelasACancelar: abertas.length,
    valorJaPago: pagas.reduce((s, p) => s + p.amount, 0),
    boletosBtgAtivos: await contarBoletosBtgAtivos(db, abertas.map((p) => p.id)),
  };
}

function motivoNaoQuebravel(status: string): string {
  if (status === "pago") return "Não é possível quebrar um acordo já quitado.";
  if (status === "cancelado") return "Este acordo já está cancelado.";
  return "Este acordo já foi quebrado.";
}

export interface ResultadoQuebra {
  caso: 1 | 2;
  novoStatus: "cancelado" | "inadimplente";
  parcelasPagas: number;
  parcelasCanceladas: number;
  valorJaPago: number;
  cobrancasReativadas: number;
  boletosBtgAtivos: number;
}

/**
 * Quebra o acordo numa transação, travando na mesma ordem da baixa
 * (acordo → parcelas → vínculos → cobranças): uma baixa simultânea espera a
 * quebra terminar (e então é recusada) ou termina antes (e a quebra a enxerga).
 */
export async function quebrarAcordoTransacional(
  db: Db,
  input: { acordoId: number; motivo?: string; cienteBoletosBtgAtivos?: boolean },
): Promise<ResultadoQuebra> {
  return db.transaction(async (tx) => {
    const [acordo] = await tx.select().from(acordos).where(eq(acordos.id, input.acordoId)).limit(1).for("update");
    if (!acordo) throw new TRPCError({ code: "NOT_FOUND", message: "Acordo não encontrado" });
    if (!acordoPodeSerQuebrado(acordo)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: motivoNaoQuebravel(acordo.status) });
    }

    const parcelas = await tx.select().from(parcelasAcordo).where(eq(parcelasAcordo.acordoId, input.acordoId))
      .orderBy(asc(parcelasAcordo.id)).for("update");
    const pagas = parcelas.filter((p) => p.status === "pago");
    const abertas = parcelas.filter((p) => (PARCELA_EM_ABERTO as readonly string[]).includes(p.status));
    const valorJaPago = pagas.reduce((s, p) => s + p.amount, 0);

    // Depois da quebra o cancelamento seguro do BTG fica bloqueado (exige parcela em
    // aberto e acordo ativo). Boleto ainda registrado continuaria pagável e o pagamento
    // seria ignorado; por isso a quebra só segue com ciência explícita do operador.
    const boletosBtgAtivos = await contarBoletosBtgAtivos(tx, abertas.map((p) => p.id));
    if (boletosBtgAtivos > 0 && !input.cienteBoletosBtgAtivos) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: `${boletosBtgAtivos} parcela(s) em aberto ainda têm boleto BTG registrado. Cancele-os na parcela (botão Cancelar do boleto) antes de quebrar o acordo, ou confirme que fará o cancelamento direto no BTG.`,
      });
    }

    const vinculos = await tx.select().from(acordoCobrancas).where(eq(acordoCobrancas.acordoId, input.acordoId))
      .orderBy(asc(acordoCobrancas.id)).for("update");
    const cobrancaIds = Array.from(new Set(vinculos.map((v) => v.cobrancaId))).sort((a, b) => a - b);

    if (cobrancaIds.length > 0) {
      const originais = await tx.select().from(cobrancas).where(inArray(cobrancas.id, cobrancaIds))
        .orderBy(asc(cobrancas.id)).for("update");
      if (pagas.length === 0) {
        // Caso 1: nenhuma parcela paga → dívidas voltam para em_cobranca.
        await tx.update(cobrancas).set({ status: "em_cobranca" })
          .where(and(inArray(cobrancas.id, cobrancaIds), inArray(cobrancas.status, ["em_acordo", "acordo", "acordo_atrasado"])));
      } else {
        // Caso 2: abatimento proporcional do valor já pago (regra existente, inalterada).
        const totalOriginal = originais.reduce((s, c) => s + c.amount, 0);
        const fator = totalOriginal > 0 ? valorJaPago / totalOriginal : 0;
        for (const cob of originais) {
          const abatimento = Math.round(cob.amount * fator);
          await tx.update(cobrancas).set({
            status: "em_cobranca",
            amount: Math.max(0, cob.amount - abatimento),
            description: `${cob.description || ""} [Acordo #${input.acordoId} quebrado — abatimento R$ ${(abatimento / 100).toFixed(2)}]`.trim(),
          }).where(eq(cobrancas.id, cob.id));
        }
      }
    }

    // Só parcelas ainda em aberto são canceladas: a condição no WHERE impede
    // cancelar uma parcela que acabou de ser paga.
    if (abertas.length) {
      await tx.update(parcelasAcordo).set({ status: "cancelado" }).where(and(
        inArray(parcelasAcordo.id, abertas.map((p) => p.id)),
        inArray(parcelasAcordo.status, [...PARCELA_EM_ABERTO]),
      ));
    }

    const novoStatus = pagas.length === 0 ? "cancelado" : "inadimplente";
    await tx.update(acordos).set({
      status: novoStatus,
      motivoQuebra: input.motivo || (pagas.length === 0 ? "Nenhuma parcela paga" : "Parcialmente pago"),
      dataQuebra: new Date(),
      valorPagoAcordo: valorJaPago,
    }).where(eq(acordos.id, input.acordoId));

    // Custas voltam a ficar livres para um próximo acordo.
    await tx.update(custasJudiciais).set({ acordoId: null }).where(eq(custasJudiciais.acordoId, input.acordoId));

    return {
      caso: pagas.length === 0 ? 1 : 2,
      novoStatus,
      parcelasPagas: pagas.length,
      parcelasCanceladas: abertas.length,
      valorJaPago,
      cobrancasReativadas: cobrancaIds.length,
      boletosBtgAtivos,
    };
  });
}
