/**
 * Liga a régua de cobrança ao status do boleto.
 *
 * Para cada cobrança, reúne o que o sistema sabe sobre o boleto (emissão BTG v2, campos BTG
 * legados, remessa CNAB e PDF anexado) e devolve a situação do boleto e os dados de pagamento
 * que podem ir no e-mail (link, linha digitável, Pix) quando o boleto ainda pode ser pago.
 * Só leitura: nada aqui altera cobrança, boleto ou emissão.
 */
import { and, eq, inArray } from "drizzle-orm";
import { boletosUpload, btgCobrancasEmitidas, cobrancas } from "../drizzle/schema";
import type { getDb } from "./db";
import { situacaoDoBoleto, type SituacaoBoleto } from "./regua-motor";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type BoletoDaCobranca = {
  situacao: SituacaoBoleto;
  statusCobranca: string;
  boletoUrl: string | null;
  linhaDigitavel: string | null;
  pixCopiaCola: string | null;
};

type Emissao = { origemId: number; revisao: number; status: string; bankSlipUrl: string | null; linhaDigitavel: string | null; pixCopiaECola: string | null };

/** Emissão que representa o boleto: paga vence tudo; depois a emitida mais recente; senão a última revisão. */
export function emissaoRepresentativa<T extends { revisao: number; status: string }>(emissoes: readonly T[]): T | null {
  if (!emissoes.length) return null;
  const porRevisao = emissoes.slice().sort((a, b) => b.revisao - a.revisao);
  return porRevisao.find(e => e.status === "paga") ?? porRevisao.find(e => e.status === "emitida") ?? porRevisao[0];
}

const LOTE = 500;
function lotes<T>(lista: readonly T[]): T[][] {
  const r: T[][] = [];
  for (let i = 0; i < lista.length; i += LOTE) r.push(lista.slice(i, i + LOTE));
  return r;
}

export async function boletosDasCobrancas(db: Db, cobrancaIds: readonly number[]): Promise<Map<number, BoletoDaCobranca>> {
  const ids = Array.from(new Set(cobrancaIds));
  const mapa = new Map<number, BoletoDaCobranca>();
  for (const lote of lotes(ids)) {
    const [linhas, emissoes, anexos] = await Promise.all([
      db.select({
        id: cobrancas.id, status: cobrancas.status, btgStatus: cobrancas.btgStatus, btgCollectionId: cobrancas.btgCollectionId,
        btgBankSlipUrl: cobrancas.btgBankSlipUrl, btgPixCopiaECola: cobrancas.btgPixCopiaECola,
        statusRemessa: cobrancas.statusRemessa, nossoNumero: cobrancas.nossoNumero, pixCopiaCola: cobrancas.pixCopiaCola,
      }).from(cobrancas).where(inArray(cobrancas.id, lote)),
      db.select({
        origemId: btgCobrancasEmitidas.origemId, revisao: btgCobrancasEmitidas.revisao, status: btgCobrancasEmitidas.status,
        bankSlipUrl: btgCobrancasEmitidas.bankSlipUrl, linhaDigitavel: btgCobrancasEmitidas.linhaDigitavel, pixCopiaECola: btgCobrancasEmitidas.pixCopiaECola,
      }).from(btgCobrancasEmitidas).where(and(eq(btgCobrancasEmitidas.origemTipo, "cobranca"), inArray(btgCobrancasEmitidas.origemId, lote))),
      db.select({ cobrancaId: boletosUpload.cobrancaId }).from(boletosUpload).where(inArray(boletosUpload.cobrancaId, lote)),
    ]);
    const emissoesPorCobranca = new Map<number, Emissao[]>();
    for (const e of emissoes as Emissao[]) emissoesPorCobranca.set(e.origemId, [...(emissoesPorCobranca.get(e.origemId) ?? []), e]);
    const comPdf = new Set(anexos.map(a => a.cobrancaId));

    for (const c of linhas) {
      const emissao = emissaoRepresentativa(emissoesPorCobranca.get(c.id) ?? []);
      const situacao = situacaoDoBoleto({
        statusCobranca: c.status, emissao, btgStatus: c.btgStatus, btgCollectionId: c.btgCollectionId,
        statusRemessa: c.statusRemessa, nossoNumero: c.nossoNumero, temPdfAnexado: comPdf.has(c.id),
      });
      // Dados de pagamento só para boleto que ainda pode ser pago; a emissão v2 vale mais que o legado.
      const pagavel = situacao === "emitido";
      const v2 = emissao?.status === "emitida" ? emissao : null;
      mapa.set(c.id, {
        situacao, statusCobranca: c.status,
        boletoUrl: pagavel ? (v2?.bankSlipUrl || c.btgBankSlipUrl || null) : null,
        linhaDigitavel: pagavel ? (v2?.linhaDigitavel || null) : null,
        pixCopiaCola: pagavel ? (v2?.pixCopiaECola || c.btgPixCopiaECola || c.pixCopiaCola || null) : null,
      });
    }
  }
  return mapa;
}
