/**
 * Histórico único do devedor: cobrança, acordos, pagamentos e jurídico numa
 * só linha do tempo. Só lê tabelas que já existem; não grava nada.
 */
import { and, desc, eq, inArray, isNotNull, or } from "drizzle-orm";
import {
  acordos,
  atendimentos,
  cobrancas,
  demandas,
  movimentacoesProcesso,
  parcelasAcordo,
  prazosJuridicos,
  processosJudiciais,
  tentativasCobranca,
  users,
  whatsappConversas,
} from "../drizzle/schema";
import { getDb } from "./db";

export type GrupoHistorico = "cobranca" | "acordo" | "pagamento" | "juridico";

export interface EventoHistorico {
  id: string;
  grupo: GrupoHistorico;
  data: Date;
  titulo: string;
  descricao: string | null;
  /** Quem fez, canal, número do processo etc. */
  contexto: string | null;
  /** Rota da tela que tem o detalhe, quando existe. */
  link: string | null;
}

const CANAL: Record<string, string> = { telefone: "Ligação", email: "E-mail", pessoal: "Contato presencial", whatsapp: "WhatsApp" };
const RESULTADO: Record<string, string> = {
  sem_resposta: "sem resposta",
  promessa_pagamento: "promessa de pagamento",
  deseja_acordo: "quer fazer acordo",
  recusa: "recusou",
  outro: "",
};
const MOVIMENTACAO: Record<string, string> = {
  distribuicao: "Distribuição",
  citacao: "Citação",
  contestacao: "Contestação",
  audiencia: "Audiência",
  sentenca: "Sentença",
  recurso: "Recurso",
  despacho: "Despacho",
  decisao: "Decisão",
  peticao: "Petição",
  transito_julgado: "Trânsito em julgado",
  execucao: "Execução",
  outro: "Movimentação",
};

const fmtData = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
const fmtMoeda = (centavos: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(centavos / 100);
const juntar = (...partes: Array<string | null | undefined>) => partes.filter(Boolean).join(", ") || null;

export interface FontesHistorico {
  tentativas: Array<{ id: number; attemptDate: Date; contactType: string; result: string | null; notes: string | null; usuario: string | null; cobrancaId: number | null }>;
  conversas: Array<{ id: number; ultimaMensagemEm: Date | null; ultimaMensagem: string | null; status: string }>;
  atendimentos: Array<{ id: number; iniciadoEm: Date; protocolo: string; status: string; motivoFechamento: string | null }>;
  acordos: Array<{ id: number; status: string; agreedAmount: number; installments: number; createdAt: Date; updatedAt: Date; dataQuebra: Date | null; motivoQuebra: string | null }>;
  parcelasPagas: Array<{ id: number; acordoId: number; installmentNumber: number; amount: number; paymentDate: Date }>;
  cobrancasPagas: Array<{ id: number; description: string | null; monthReference: string | null; paidAt: Date; paidAmount: number | null; amount: number }>;
  demandas: Array<{ id: number; numero: string; assunto: string; createdAt: Date }>;
  processos: Array<{ id: number; numeroCNJ: string; vara: string | null; dataAjuizamento: Date | null; createdAt: Date }>;
  movimentacoes: Array<{ id: number; processoId: number; data: Date; tipo: string; descricao: string }>;
  prazos: Array<{ id: number; processoId: number | null; titulo: string; dataLimite: Date; status: string; concluidoEm: Date | null; createdAt: Date; responsavelNome: string | null }>;
}

/** Monta a linha do tempo, do mais recente para o mais antigo. Função pura (testada). */
export function montarHistoricoDevedor(f: FontesHistorico, limite = 200): EventoHistorico[] {
  const numeroProcesso = new Map(f.processos.map((p) => [p.id, p.numeroCNJ]));
  const eventos: EventoHistorico[] = [];

  for (const t of f.tentativas) {
    const resultado = t.result ? RESULTADO[t.result] ?? t.result.replace(/_/g, " ") : "";
    eventos.push({
      id: `tentativa-${t.id}`,
      grupo: "cobranca",
      data: t.attemptDate,
      titulo: t.result === "promessa_pagamento" ? "Promessa de pagamento" : CANAL[t.contactType] ?? "Contato",
      descricao: t.notes,
      contexto: juntar(t.usuario, t.result === "promessa_pagamento" ? null : resultado),
      link: t.cobrancaId ? `/processos/${t.cobrancaId}` : null,
    });
  }
  for (const c of f.conversas) {
    if (!c.ultimaMensagemEm) continue;
    eventos.push({ id: `whatsapp-${c.id}`, grupo: "cobranca", data: c.ultimaMensagemEm, titulo: "Conversa no WhatsApp", descricao: c.ultimaMensagem, contexto: c.status, link: null });
  }
  for (const a of f.atendimentos) {
    eventos.push({ id: `atendimento-${a.id}`, grupo: "cobranca", data: a.iniciadoEm, titulo: `Atendimento ${a.protocolo}`, descricao: a.motivoFechamento, contexto: a.status, link: null });
  }

  for (const a of f.acordos) {
    const link = `/acordos/${a.id}`;
    eventos.push({
      id: `acordo-${a.id}`,
      grupo: "acordo",
      data: a.createdAt,
      titulo: `Acordo #${a.id} fechado`,
      descricao: `${a.installments} ${a.installments === 1 ? "parcela" : "parcelas"}, total de ${fmtMoeda(a.agreedAmount)}`,
      contexto: null,
      link,
    });
    if (a.dataQuebra) {
      eventos.push({ id: `acordo-quebra-${a.id}`, grupo: "acordo", data: a.dataQuebra, titulo: `Acordo #${a.id} quebrado`, descricao: a.motivoQuebra, contexto: null, link });
    } else if (a.status === "pago") {
      eventos.push({ id: `acordo-quitado-${a.id}`, grupo: "acordo", data: a.updatedAt, titulo: `Acordo #${a.id} quitado`, descricao: null, contexto: null, link });
    }
  }

  for (const p of f.parcelasPagas) {
    eventos.push({
      id: `parcela-${p.id}`,
      grupo: "pagamento",
      data: p.paymentDate,
      titulo: `Parcela ${p.installmentNumber} do acordo #${p.acordoId} paga`,
      descricao: fmtMoeda(p.amount),
      contexto: null,
      link: `/acordos/${p.acordoId}`,
    });
  }
  for (const c of f.cobrancasPagas) {
    eventos.push({
      id: `cobranca-paga-${c.id}`,
      grupo: "pagamento",
      data: c.paidAt,
      titulo: `Cobrança paga${c.monthReference ? `: ${c.monthReference}` : ""}`,
      descricao: juntar(c.description, fmtMoeda(c.paidAmount ?? c.amount)),
      contexto: null,
      link: `/processos/${c.id}`,
    });
  }

  for (const d of f.demandas) {
    eventos.push({ id: `demanda-${d.id}`, grupo: "juridico", data: d.createdAt, titulo: `Demanda ${d.numero} aberta`, descricao: d.assunto, contexto: null, link: `/admin/juridico/demanda/${d.id}` });
  }
  for (const p of f.processos) {
    eventos.push({
      id: `processo-${p.id}`,
      grupo: "juridico",
      data: p.dataAjuizamento ?? p.createdAt,
      titulo: p.dataAjuizamento ? "Processo ajuizado" : "Processo cadastrado",
      descricao: p.vara,
      contexto: p.numeroCNJ,
      link: `/admin/juridico/processos/${p.id}`,
    });
  }
  for (const m of f.movimentacoes) {
    eventos.push({
      id: `movimentacao-${m.id}`,
      grupo: "juridico",
      data: m.data,
      titulo: MOVIMENTACAO[m.tipo] ?? "Movimentação",
      descricao: m.descricao,
      contexto: numeroProcesso.get(m.processoId) ?? null,
      link: `/admin/juridico/processos/${m.processoId}`,
    });
  }
  for (const p of f.prazos) {
    const processo = p.processoId ? numeroProcesso.get(p.processoId) ?? null : null;
    const link = p.processoId ? `/admin/juridico/processos/${p.processoId}` : null;
    if (p.status === "concluido" && p.concluidoEm) {
      eventos.push({ id: `prazo-${p.id}`, grupo: "juridico", data: p.concluidoEm, titulo: `Prazo cumprido: ${p.titulo}`, descricao: null, contexto: juntar(p.responsavelNome, processo), link });
    } else if (p.status !== "cancelado") {
      eventos.push({
        id: `prazo-${p.id}`,
        grupo: "juridico",
        data: p.createdAt,
        titulo: `Prazo lançado: ${p.titulo}`,
        descricao: `Vence em ${fmtData(p.dataLimite)}`,
        contexto: juntar(p.responsavelNome, processo),
        link,
      });
    }
  }

  return eventos.sort((a, b) => b.data.getTime() - a.data.getTime()).slice(0, limite);
}

/** Lê as fontes do devedor e monta o histórico. O acesso ao devedor é checado no router. */
export async function getHistoricoDevedor(devedorId: number): Promise<EventoHistorico[]> {
  const db = await getDb();
  if (!db) return [];

  const [tentativas, conversas, atends, acordosDev, cobrancasPagas, demandasDev] = await Promise.all([
    db.select({
      id: tentativasCobranca.id,
      attemptDate: tentativasCobranca.attemptDate,
      contactType: tentativasCobranca.contactType,
      result: tentativasCobranca.result,
      notes: tentativasCobranca.notes,
      cobrancaId: tentativasCobranca.cobrancaId,
      usuario: users.name,
    })
      .from(tentativasCobranca)
      .leftJoin(users, eq(users.id, tentativasCobranca.userId))
      .where(eq(tentativasCobranca.devedorId, devedorId))
      .orderBy(desc(tentativasCobranca.attemptDate))
      .limit(150),
    db.select({ id: whatsappConversas.id, ultimaMensagemEm: whatsappConversas.ultimaMensagemEm, ultimaMensagem: whatsappConversas.ultimaMensagem, status: whatsappConversas.status })
      .from(whatsappConversas)
      .where(eq(whatsappConversas.devedorId, devedorId))
      .orderBy(desc(whatsappConversas.ultimaMensagemEm))
      .limit(30),
    db.select({ id: atendimentos.id, iniciadoEm: atendimentos.iniciadoEm, protocolo: atendimentos.protocolo, status: atendimentos.status, motivoFechamento: atendimentos.motivoFechamento })
      .from(atendimentos)
      .where(eq(atendimentos.devedorId, devedorId))
      .orderBy(desc(atendimentos.iniciadoEm))
      .limit(30),
    db.select({
      id: acordos.id,
      status: acordos.status,
      agreedAmount: acordos.agreedAmount,
      installments: acordos.installments,
      createdAt: acordos.createdAt,
      updatedAt: acordos.updatedAt,
      dataQuebra: acordos.dataQuebra,
      motivoQuebra: acordos.motivoQuebra,
    })
      .from(acordos)
      .where(eq(acordos.devedorId, devedorId)),
    db.select({ id: cobrancas.id, description: cobrancas.description, monthReference: cobrancas.monthReference, paidAt: cobrancas.paidAt, paidAmount: cobrancas.paidAmount, amount: cobrancas.amount })
      .from(cobrancas)
      .where(and(eq(cobrancas.devedorId, devedorId), eq(cobrancas.status, "pago"), isNotNull(cobrancas.paidAt)))
      .orderBy(desc(cobrancas.paidAt))
      .limit(60),
    db.select({ id: demandas.id, numero: demandas.numero, assunto: demandas.assunto, createdAt: demandas.createdAt })
      .from(demandas)
      .where(eq(demandas.devedorId, devedorId)),
  ]);

  const acordoIds = acordosDev.map((a) => a.id);
  const demandaIds = demandasDev.map((d) => d.id);

  const [parcelasPagas, processos] = await Promise.all([
    acordoIds.length
      ? db.select({ id: parcelasAcordo.id, acordoId: parcelasAcordo.acordoId, installmentNumber: parcelasAcordo.installmentNumber, amount: parcelasAcordo.amount, paymentDate: parcelasAcordo.paymentDate })
          .from(parcelasAcordo)
          .where(and(inArray(parcelasAcordo.acordoId, acordoIds), eq(parcelasAcordo.status, "pago"), isNotNull(parcelasAcordo.paymentDate)))
      : Promise.resolve([]),
    demandaIds.length
      ? db.select({ id: processosJudiciais.id, numeroCNJ: processosJudiciais.numeroCNJ, vara: processosJudiciais.vara, dataAjuizamento: processosJudiciais.dataAjuizamento, createdAt: processosJudiciais.createdAt })
          .from(processosJudiciais)
          .where(inArray(processosJudiciais.demandaId, demandaIds))
      : Promise.resolve([]),
  ]);

  const processoIds = processos.map((p) => p.id);
  const [movimentacoes, prazos] = await Promise.all([
    processoIds.length
      ? db.select({ id: movimentacoesProcesso.id, processoId: movimentacoesProcesso.processoId, data: movimentacoesProcesso.data, tipo: movimentacoesProcesso.tipo, descricao: movimentacoesProcesso.descricao })
          .from(movimentacoesProcesso)
          .where(inArray(movimentacoesProcesso.processoId, processoIds))
          .orderBy(desc(movimentacoesProcesso.data))
          .limit(100)
      : Promise.resolve([]),
    processoIds.length || demandaIds.length
      ? db.select({
          id: prazosJuridicos.id,
          processoId: prazosJuridicos.processoId,
          titulo: prazosJuridicos.titulo,
          dataLimite: prazosJuridicos.dataLimite,
          status: prazosJuridicos.status,
          concluidoEm: prazosJuridicos.concluidoEm,
          createdAt: prazosJuridicos.createdAt,
          responsavelNome: prazosJuridicos.responsavelNome,
        })
          .from(prazosJuridicos)
          .where(or(
            ...(processoIds.length ? [inArray(prazosJuridicos.processoId, processoIds)] : []),
            ...(demandaIds.length ? [inArray(prazosJuridicos.demandaId, demandaIds)] : []),
          ))
          .limit(100)
      : Promise.resolve([]),
  ]);

  return montarHistoricoDevedor({
    tentativas,
    conversas,
    atendimentos: atends,
    acordos: acordosDev,
    parcelasPagas: parcelasPagas as FontesHistorico["parcelasPagas"],
    cobrancasPagas: cobrancasPagas as FontesHistorico["cobrancasPagas"],
    demandas: demandasDev,
    processos,
    movimentacoes,
    prazos,
  });
}
