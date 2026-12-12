/**
 * Chamados → trabalho da cobrança e do jurídico.
 *
 * - Chamado de cobrança: nasce uma tarefa de cobrança (fila da equipe, sem responsável até a triagem).
 * - Chamado jurídico: nasce uma demanda jurídica em "Demandas recebidas", com a tarefa inicial
 *   "Analisar o pedido do condomínio" (sem responsável; a gestão jurídica distribui).
 * - Quando as tarefas de cobrança do chamado (ou a demanda jurídica) terminam, o escritório é avisado
 *   por nota interna e e-mail; quem responde ao condomínio e resolve o chamado é o escritório.
 * O síndico nunca vê tarefas, demandas ou notas internas.
 */
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, inArray, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import {
  chamadoDemandas, chamadoMensagens, chamados, colunasDemanda, condominios, demandas, devedores, juridicoEquipes,
  tarefaEventos, tarefasCobranca, tarefasDemanda, timelineDemanda, users,
} from "../drizzle/schema";
import {
  STATUS_ABERTOS, STATUS_TAREFA_COBRANCA_ABERTOS, TIPO_DEMANDA_POR_ASSUNTO, TITULO_TAREFA_JURIDICA_INICIAL,
  areaGeraTrabalho, rotuloAssunto, tituloTarefaCobranca, type StatusTarefaCobranca,
} from "../shared/chamados";
import { getDb } from "./db";
import { alcanceDoAtor, exigirEscritorio, ladoDoPapel, type Ator } from "./chamados";

type ChamadoRow = typeof chamados.$inferSelect;

async function banco() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });
  return db;
}

async function notaInterna(chamadoId: number, conteudo: string, autorId: number | null = null) {
  const db = await banco();
  await db.insert(chamadoMensagens).values({ chamadoId, autorId, lado: "sistema", interna: 1, conteudo });
}

async function nomeUsuario(id: number | null | undefined): Promise<string | null> {
  if (!id) return null;
  const db = await banco();
  const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, id)).limit(1);
  return u?.name ?? null;
}

const dentroDoAlcance = (alcance: number[] | "todos", condominioId: number) => alcance === "todos" || alcance.includes(condominioId);

async function chamadoDoEscritorio(ator: Ator, chamadoId: number): Promise<ChamadoRow> {
  exigirEscritorio(ator);
  const db = await banco();
  const [c] = await db.select().from(chamados).where(eq(chamados.id, chamadoId)).limit(1);
  if (!c || !dentroDoAlcance(await alcanceDoAtor(ator), Number(c.condominioId))) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Chamado não encontrado." });
  }
  return c;
}

async function responsavelValido(id: number) {
  const db = await banco();
  const [u] = await db.select({ id: users.id, name: users.name, role: users.role, isActive: users.isActive, isDeleted: users.isDeleted })
    .from(users).where(eq(users.id, id)).limit(1);
  if (!u || u.isActive !== 1 || u.isDeleted !== 0 || u.role === "sindico") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Responsável inválido." });
  }
  return u;
}

async function devedorValido(devedorId: number, condominioId: number) {
  const db = await banco();
  const [d] = await db.select({ id: devedores.id, condominioId: devedores.condominioId }).from(devedores).where(eq(devedores.id, devedorId)).limit(1);
  if (!d || Number(d.condominioId) !== condominioId) throw new TRPCError({ code: "BAD_REQUEST", message: "Devedor não pertence a este condomínio." });
}

// ─── Geração automática ─────────────────────────────────────────────────────

/** Equipe jurídica padrão: CHAMADOS_EQUIPE_JURIDICA_ID, ou a única equipe ativa; senão fica sem equipe (o admin distribui). */
async function equipeJuridicaPadrao(): Promise<number | null> {
  const db = await banco();
  const env = Number(process.env.CHAMADOS_EQUIPE_JURIDICA_ID);
  const ativas = await db.select({ id: juridicoEquipes.id }).from(juridicoEquipes).where(eq(juridicoEquipes.isActive, 1));
  if (Number.isInteger(env) && env > 0 && ativas.some((e) => Number(e.id) === env)) return env;
  return ativas.length === 1 ? Number(ativas[0].id) : null;
}

async function colunaDeEntrada(): Promise<number> {
  const { getColunaEntrada, seedColunasPadrao } = await import("./db-demandas");
  let col = await getColunaEntrada();
  if (!col) {
    await seedColunasPadrao();
    col = await getColunaEntrada();
  }
  if (!col) throw new Error("Kanban jurídico sem coluna de entrada.");
  return Number(col.id);
}

function descricaoDoChamado(c: ChamadoRow, condominioNome: string, abertoPor: string | null): string {
  const linhas = [
    c.descricao,
    "",
    `Chamado ${c.protocolo ?? `#${c.id}`} — ${rotuloAssunto(c.area, c.assunto)}`,
    `Condomínio: ${condominioNome}${c.unidade ? ` · Unidade: ${c.unidade}` : ""}`,
    abertoPor ? `Aberto por: ${abertoPor}` : "",
  ];
  return linhas.filter((l, i) => l !== "" || i === 1).join("\n");
}

async function criarDemandaDoChamado(c: ChamadoRow, origem: "automatica" | "manual", atorId: number | null) {
  const db = await banco();
  const [cond] = await db.select({ name: condominios.name }).from(condominios).where(eq(condominios.id, c.condominioId)).limit(1);
  const [autor] = await db.select({ name: users.name, role: users.role }).from(users).where(eq(users.id, c.abertoPorId)).limit(1);
  const { createDemanda } = await import("./db-demandas");
  const equipeId = await equipeJuridicaPadrao();
  const criadoPorId = atorId ?? undefined; // síndico nunca é "criador" da demanda: não ganha acesso a ela
  const { insertId, numero } = await createDemanda({
    condominioId: c.condominioId,
    equipeId,
    colunaId: await colunaDeEntrada(),
    solicitante: autor?.name ?? undefined,
    solicitanteTipo: autor?.role === "sindico" ? "Síndico" : "Escritório",
    canal: c.canal,
    assunto: c.titulo.slice(0, 255),
    descricao: descricaoDoChamado(c, cond?.name ?? "", autor?.name ?? null),
    tipo: TIPO_DEMANDA_POR_ASSUNTO[c.assunto] ?? "outro",
    prioridade: c.prioridade === "urgente" ? "urgente" : "media",
    criadoPorId,
  });
  const demandaId = Number(insertId);
  if (!demandaId) throw new Error("Falha ao criar a demanda jurídica.");
  await db.insert(chamadoDemandas).values({ chamadoId: c.id, demandaId, origem, criadoPorId: atorId });
  await db.insert(timelineDemanda).values({
    demandaId, tipo: "outro", usuarioId: atorId, usuarioNome: atorId ? undefined : "Central de Chamados",
    descricao: `Gerada a partir do chamado ${c.protocolo ?? `#${c.id}`}. Responda ao condomínio pela Central de Chamados.`,
  });
  // Tarefa inicial, sem responsável: a gestão jurídica distribui.
  const tarefa = {
    demandaId, titulo: `${TITULO_TAREFA_JURIDICA_INICIAL} (${c.protocolo ?? `#${c.id}`})`.slice(0, 255),
    descricao: c.descricao, responsavelId: null, responsavelNome: null, prioridade: c.prioridade === "urgente" ? "alta" as const : "media" as const,
    prazo: c.prazoResposta ?? null, exigeRevisao: 0, status: "pendente" as const, versao: 1,
    criadoPorId: atorId, criadoPorNome: "Central de Chamados",
  };
  const [rt] = await db.insert(tarefasDemanda).values(tarefa);
  await db.insert(tarefaEventos).values({
    tarefaId: Number((rt as any).insertId), tipo: "criacao", descricao: "Tarefa criada pela Central de Chamados.",
    antesJson: null, depoisJson: JSON.stringify(tarefa), usuarioId: atorId ?? c.abertoPorId, usuarioNome: "Central de Chamados",
  });
  return { demandaId, numero, equipeId };
}

async function criarTarefaDoChamado(c: ChamadoRow, atorId: number | null) {
  const db = await banco();
  const [r] = await db.insert(tarefasCobranca).values({
    chamadoId: c.id, condominioId: c.condominioId, titulo: tituloTarefaCobranca(c.assunto, c.protocolo),
    descricao: `${c.titulo}\n\n${c.descricao}${c.unidade ? `\n\nUnidade: ${c.unidade}` : ""}`,
    responsavelId: c.responsavelId ?? null, prioridade: c.prioridade, prazo: c.prazoResposta ?? null,
    origem: "chamado", criadoPorId: atorId,
  });
  return Number((r as any).insertId);
}

/**
 * Garante o trabalho da área do chamado (idempotente: não duplica se já existir para a área).
 * Falhas viram nota interna; nunca impedem a abertura/atualização do chamado.
 */
export async function gerarTrabalhoDoChamado(chamadoId: number, atorEscritorioId: number | null = null) {
  try {
    const db = await banco();
    const [c] = await db.select().from(chamados).where(eq(chamados.id, chamadoId)).limit(1);
    if (!c || !STATUS_ABERTOS.includes(c.status)) return null;
    const area = areaGeraTrabalho(c.area);
    if (area === "cobranca") {
      const [ja] = await db.select({ id: tarefasCobranca.id }).from(tarefasCobranca).where(eq(tarefasCobranca.chamadoId, c.id)).limit(1);
      if (ja) return null;
      const id = await criarTarefaDoChamado(c, atorEscritorioId);
      await notaInterna(c.id, `Tarefa de cobrança criada: “${tituloTarefaCobranca(c.assunto, c.protocolo)}”${c.responsavelId ? "" : " (na fila, sem responsável)"}.`);
      return { tipo: "tarefa_cobranca" as const, id };
    }
    if (area === "juridico") {
      const [ja] = await db.select({ id: chamadoDemandas.id }).from(chamadoDemandas).where(eq(chamadoDemandas.chamadoId, c.id)).limit(1);
      if (ja) return null;
      const d = await criarDemandaDoChamado(c, "automatica", atorEscritorioId);
      await notaInterna(c.id, `Demanda jurídica ${d.numero} criada em “Demandas recebidas”, com a tarefa “${TITULO_TAREFA_JURIDICA_INICIAL}”${d.equipeId ? "" : " (sem equipe: distribua no Kanban jurídico)"}.`);
      return { tipo: "demanda" as const, id: d.demandaId };
    }
    return null;
  } catch (e: any) {
    console.error(`[Chamados] Falha ao gerar trabalho do chamado ${chamadoId}:`, e?.message ?? e);
    await notaInterna(chamadoId, "Não foi possível gerar a tarefa/demanda automaticamente. Gere manualmente pelo painel “Tarefas e demandas”.").catch(() => {});
    return null;
  }
}

/** Ao definir o responsável do chamado, as tarefas de cobrança ainda sem dono vão para ele. */
export async function aoAtribuirChamado(chamadoId: number, responsavelId: number | null) {
  if (!responsavelId) return;
  const db = await banco();
  await db.update(tarefasCobranca).set({ responsavelId })
    .where(and(eq(tarefasCobranca.chamadoId, chamadoId), isNull(tarefasCobranca.responsavelId), inArray(tarefasCobranca.status, STATUS_TAREFA_COBRANCA_ABERTOS)));
}

/** Chamado cancelado: tarefas de cobrança abertas são canceladas; a demanda jurídica recebe registro na linha do tempo. */
export async function aoCancelarChamado(chamadoId: number, atorId: number) {
  const db = await banco();
  await db.update(tarefasCobranca).set({ status: "cancelada", conclusao: "Chamado cancelado.", concluidaEm: new Date(), concluidaPorId: atorId })
    .where(and(eq(tarefasCobranca.chamadoId, chamadoId), inArray(tarefasCobranca.status, STATUS_TAREFA_COBRANCA_ABERTOS)));
  const links = await db.select({ demandaId: chamadoDemandas.demandaId }).from(chamadoDemandas).where(eq(chamadoDemandas.chamadoId, chamadoId));
  for (const l of links) {
    await db.insert(timelineDemanda).values({ demandaId: l.demandaId, tipo: "outro", usuarioId: atorId, descricao: "O chamado de origem foi cancelado. Avalie se a demanda ainda é necessária." });
  }
}

// ─── Aviso de conclusão ─────────────────────────────────────────────────────

async function avisarEscritorio(c: ChamadoRow, texto: string) {
  await notaInterna(c.id, `${texto} Responda ao condomínio e marque o chamado como resolvido.`);
  const avisos = await import("./chamados-avisos");
  const db = await banco();
  const [cond] = await db.select({ name: condominios.name }).from(condominios).where(eq(condominios.id, c.condominioId)).limit(1);
  const resumo = { ...c, id: Number(c.id), condominioNome: cond?.name };
  avisos.emSegundoPlano("trabalho concluído", () => avisos.avisarTrabalhoConcluido(resumo, texto, avisos.urlBasePadrao()));
}

/** Chamado pela troca de coluna no Kanban jurídico (após o commit). */
export async function aoConcluirDemandas(demandaIds: number[]) {
  if (!demandaIds.length) return;
  const db = await banco();
  const links = await db.select({ chamadoId: chamadoDemandas.chamadoId, demandaId: chamadoDemandas.demandaId, numero: demandas.numero })
    .from(chamadoDemandas).innerJoin(demandas, eq(demandas.id, chamadoDemandas.demandaId))
    .where(inArray(chamadoDemandas.demandaId, demandaIds));
  for (const l of links) {
    const [c] = await db.select().from(chamados).where(eq(chamados.id, l.chamadoId)).limit(1);
    if (!c || !STATUS_ABERTOS.includes(c.status)) continue;
    await avisarEscritorio(c, `Demanda jurídica ${l.numero} concluída.`);
  }
}

// ─── Tarefas de cobrança ────────────────────────────────────────────────────

export type FiltrosTarefas = {
  escopo?: "minhas" | "sem_responsavel" | "todas";
  status?: "abertas" | "encerradas" | "todas";
  condominioId?: number;
  chamadoId?: number;
  limit?: number;
};

export async function listarTarefasCobranca(ator: Ator, f: FiltrosTarefas) {
  exigirEscritorio(ator);
  const db = await banco();
  const alcance = await alcanceDoAtor(ator);
  const conds: SQL[] = [];
  if (alcance !== "todos") {
    if (!alcance.length) return { itens: [], contagem: { minhas: 0, semResponsavel: 0, atrasadas: 0 } };
    conds.push(inArray(tarefasCobranca.condominioId, alcance));
  }
  if (f.condominioId) conds.push(eq(tarefasCobranca.condominioId, f.condominioId));
  if (f.chamadoId) conds.push(eq(tarefasCobranca.chamadoId, f.chamadoId));
  const base = [...conds];
  if (f.escopo === "minhas") conds.push(eq(tarefasCobranca.responsavelId, ator.id));
  if (f.escopo === "sem_responsavel") conds.push(isNull(tarefasCobranca.responsavelId));
  const status = f.status ?? "abertas";
  if (status === "abertas") conds.push(inArray(tarefasCobranca.status, STATUS_TAREFA_COBRANCA_ABERTOS));
  if (status === "encerradas") conds.push(inArray(tarefasCobranca.status, ["concluida", "cancelada"]));

  const rows = await db.select({
    t: tarefasCobranca, condominioNome: condominios.name, responsavelNome: users.name,
    protocolo: chamados.protocolo, devedorNome: devedores.name, devedorUnidade: devedores.unitNumber, devedorBloco: devedores.bloco,
  }).from(tarefasCobranca)
    .leftJoin(condominios, eq(condominios.id, tarefasCobranca.condominioId))
    .leftJoin(users, eq(users.id, tarefasCobranca.responsavelId))
    .leftJoin(chamados, eq(chamados.id, tarefasCobranca.chamadoId))
    .leftJoin(devedores, eq(devedores.id, tarefasCobranca.devedorId))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(status === "abertas" ? sql`${tarefasCobranca.prazo} IS NULL` : desc(tarefasCobranca.updatedAt), asc(tarefasCobranca.prazo), desc(tarefasCobranca.id))
    .limit(Math.min(f.limit ?? 200, 500));

  const abertas = and(...base, inArray(tarefasCobranca.status, STATUS_TAREFA_COBRANCA_ABERTOS));
  const contar = async (extra: SQL) => {
    const [r] = await db.select({ n: sql<number>`count(*)` }).from(tarefasCobranca).where(and(abertas, extra));
    return Number(r?.n ?? 0);
  };
  const agora = new Date();
  return {
    itens: rows.map((r) => ({
      ...r.t,
      condominioNome: r.condominioNome ?? "",
      responsavelNome: r.responsavelNome ?? null,
      protocolo: r.protocolo ?? null,
      devedor: r.t.devedorId ? [r.devedorBloco, r.devedorUnidade].filter(Boolean).join(" ") + (r.devedorNome ? ` — ${r.devedorNome}` : "") : null,
      atrasada: STATUS_TAREFA_COBRANCA_ABERTOS.includes(r.t.status) && !!r.t.prazo && new Date(r.t.prazo) < agora,
    })),
    contagem: {
      minhas: await contar(eq(tarefasCobranca.responsavelId, ator.id)),
      semResponsavel: await contar(isNull(tarefasCobranca.responsavelId)),
      atrasadas: await contar(lte(tarefasCobranca.prazo, agora)),
    },
  };
}

export type NovaTarefaInput = {
  chamadoId?: number;
  condominioId?: number;
  titulo: string;
  descricao?: string | null;
  responsavelId?: number | null;
  devedorId?: number | null;
  prazo?: string | null;
  prioridade?: "normal" | "urgente";
};

export async function criarTarefaCobranca(ator: Ator, input: NovaTarefaInput) {
  exigirEscritorio(ator);
  let condominioId: number;
  if (input.chamadoId) {
    const c = await chamadoDoEscritorio(ator, input.chamadoId);
    condominioId = Number(c.condominioId);
  } else {
    if (!input.condominioId) throw new TRPCError({ code: "BAD_REQUEST", message: "Escolha o condomínio." });
    if (!dentroDoAlcance(await alcanceDoAtor(ator), input.condominioId)) throw new TRPCError({ code: "NOT_FOUND", message: "Condomínio não encontrado." });
    condominioId = input.condominioId;
  }
  if (input.responsavelId) await responsavelValido(input.responsavelId);
  if (input.devedorId) await devedorValido(input.devedorId, condominioId);
  const db = await banco();
  const [r] = await db.insert(tarefasCobranca).values({
    chamadoId: input.chamadoId ?? null, condominioId, devedorId: input.devedorId ?? null,
    titulo: input.titulo.trim(), descricao: input.descricao?.trim() || null, responsavelId: input.responsavelId ?? null,
    prioridade: input.prioridade ?? "normal", prazo: input.prazo ? new Date(input.prazo) : null,
    origem: input.chamadoId ? "chamado" : "manual", criadoPorId: ator.id,
  });
  const id = Number((r as any).insertId);
  if (input.chamadoId) {
    const resp = await nomeUsuario(input.responsavelId);
    await notaInterna(input.chamadoId, `${ator.name ?? "Escritório"} criou a tarefa de cobrança “${input.titulo.trim()}”${resp ? ` para ${resp}` : ""}.`, ator.id);
  }
  return { id, condominioId };
}

export type AtualizarTarefaInput = {
  id: number;
  status?: StatusTarefaCobranca;
  responsavelId?: number | null;
  prazo?: string | null;
  conclusao?: string | null;
};

export async function atualizarTarefaCobranca(ator: Ator, input: AtualizarTarefaInput) {
  exigirEscritorio(ator);
  const db = await banco();
  const [t] = await db.select().from(tarefasCobranca).where(eq(tarefasCobranca.id, input.id)).limit(1);
  if (!t || !dentroDoAlcance(await alcanceDoAtor(ator), Number(t.condominioId))) throw new TRPCError({ code: "NOT_FOUND", message: "Tarefa não encontrada." });
  const set: Partial<typeof tarefasCobranca.$inferInsert> = {};
  const partes: string[] = [];
  if (input.responsavelId !== undefined && input.responsavelId !== t.responsavelId) {
    if (input.responsavelId) {
      const u = await responsavelValido(input.responsavelId);
      partes.push(u.id === ator.id ? "assumiu" : `atribuiu a ${u.name ?? "usuário"}`);
    } else partes.push("devolveu para a fila");
    set.responsavelId = input.responsavelId;
  }
  if (input.prazo !== undefined) set.prazo = input.prazo ? new Date(input.prazo) : null;
  const encerrando = input.status === "concluida" || input.status === "cancelada";
  if (input.status !== undefined && input.status !== t.status) {
    if (encerrando) {
      set.concluidaEm = new Date();
      set.concluidaPorId = ator.id;
      set.conclusao = input.conclusao?.trim() || null;
      if (input.status === "concluida" && !t.responsavelId && set.responsavelId === undefined) set.responsavelId = ator.id;
    } else {
      set.concluidaEm = null; set.concluidaPorId = null;
    }
    set.status = input.status;
    partes.push(input.status === "concluida" ? "concluiu" : input.status === "cancelada" ? "cancelou" : input.status === "em_andamento" ? "iniciou" : "reabriu");
  }
  if (!Object.keys(set).length) return { alterado: false, tarefa: t };
  await db.update(tarefasCobranca).set(set).where(eq(tarefasCobranca.id, t.id));

  if (t.chamadoId && partes.length && (set.status !== undefined || set.responsavelId !== undefined)) {
    const detalhe = set.conclusao ? `: ${set.conclusao}` : ".";
    await notaInterna(t.chamadoId, `${ator.name ?? "Escritório"} ${partes.join(" e ")} a tarefa de cobrança “${t.titulo}”${detalhe}`, ator.id);
  }
  // Última tarefa aberta do chamado encerrada → avisa o escritório (se houve conclusão de fato).
  if (t.chamadoId && encerrando && STATUS_TAREFA_COBRANCA_ABERTOS.includes(t.status)) {
    const abertas = await db.select({ id: tarefasCobranca.id }).from(tarefasCobranca)
      .where(and(eq(tarefasCobranca.chamadoId, t.chamadoId), inArray(tarefasCobranca.status, STATUS_TAREFA_COBRANCA_ABERTOS))).limit(1);
    const concluidas = await db.select({ id: tarefasCobranca.id, conclusao: tarefasCobranca.conclusao }).from(tarefasCobranca)
      .where(and(eq(tarefasCobranca.chamadoId, t.chamadoId), eq(tarefasCobranca.status, "concluida")));
    if (!abertas.length && concluidas.length) {
      const [c] = await db.select().from(chamados).where(eq(chamados.id, t.chamadoId)).limit(1);
      if (c && STATUS_ABERTOS.includes(c.status)) {
        const notas = concluidas.map((x) => x.conclusao?.trim().replace(/[.;\s]+$/, "")).filter(Boolean);
        await avisarEscritorio(c, `Tarefas de cobrança concluídas${notas.length ? ` — ${notas.join(" / ")}` : ""}.`);
      }
    }
  }
  return { alterado: true, tarefa: t };
}

// ─── Painel do chamado ──────────────────────────────────────────────────────

export async function trabalhoDoChamado(ator: Ator, chamadoId: number) {
  if (ladoDoPapel(ator.role) !== "escritorio") return { tarefasCobranca: [], demandas: [] };
  await chamadoDoEscritorio(ator, chamadoId);
  const db = await banco();
  const tarefas = await db.select({ t: tarefasCobranca, responsavelNome: users.name }).from(tarefasCobranca)
    .leftJoin(users, eq(users.id, tarefasCobranca.responsavelId))
    .where(eq(tarefasCobranca.chamadoId, chamadoId)).orderBy(asc(tarefasCobranca.id));
  const ds = await db.select({
    id: demandas.id, numero: demandas.numero, status: demandas.status, responsavelNome: demandas.responsavelNome,
    colunaNome: colunasDemanda.nome, equipeId: demandas.equipeId,
  }).from(chamadoDemandas).innerJoin(demandas, eq(demandas.id, chamadoDemandas.demandaId))
    .leftJoin(colunasDemanda, eq(colunasDemanda.id, demandas.colunaId))
    .where(eq(chamadoDemandas.chamadoId, chamadoId)).orderBy(asc(chamadoDemandas.id));
  const tarefasJur = ds.length ? await db.select({ demandaId: tarefasDemanda.demandaId, status: tarefasDemanda.status })
    .from(tarefasDemanda).where(and(inArray(tarefasDemanda.demandaId, ds.map((d) => d.id)), ne(tarefasDemanda.status, "cancelada"))) : [];
  return {
    tarefasCobranca: tarefas.map((r) => ({
      id: r.t.id, titulo: r.t.titulo, status: r.t.status, prazo: r.t.prazo, responsavelId: r.t.responsavelId,
      responsavelNome: r.responsavelNome ?? null, conclusao: r.t.conclusao, concluidaEm: r.t.concluidaEm,
    })),
    demandas: ds.map((d) => {
      const doCaso = tarefasJur.filter((t) => t.demandaId === d.id);
      return {
        ...d,
        tarefasAbertas: doCaso.filter((t) => t.status !== "concluida").length,
        tarefasTotal: doCaso.length,
      };
    }),
  };
}

export async function gerarDemandaManual(ator: Ator, chamadoId: number) {
  const c = await chamadoDoEscritorio(ator, chamadoId);
  const db = await banco();
  const [ja] = await db.select({ id: chamadoDemandas.id }).from(chamadoDemandas).where(eq(chamadoDemandas.chamadoId, c.id)).limit(1);
  if (ja) throw new TRPCError({ code: "CONFLICT", message: "Este chamado já tem uma demanda jurídica." });
  const d = await criarDemandaDoChamado(c, "manual", ator.id);
  await notaInterna(c.id, `${ator.name ?? "Escritório"} gerou a demanda jurídica ${d.numero}, com a tarefa “${TITULO_TAREFA_JURIDICA_INICIAL}”.`, ator.id);
  return { demandaId: d.demandaId, numero: d.numero, condominioId: Number(c.condominioId) };
}

/** Busca simples de devedores do condomínio do chamado (para vincular à tarefa). */
export async function devedoresParaTarefa(ator: Ator, condominioId: number, busca: string) {
  exigirEscritorio(ator);
  if (!dentroDoAlcance(await alcanceDoAtor(ator), condominioId)) return [];
  const db = await banco();
  const termo = `%${busca.trim()}%`;
  return db.select({ id: devedores.id, name: devedores.name, unitNumber: devedores.unitNumber, bloco: devedores.bloco })
    .from(devedores)
    .where(and(eq(devedores.condominioId, condominioId), busca.trim()
      ? or(sql`${devedores.name} LIKE ${termo}`, sql`${devedores.unitNumber} LIKE ${termo}`)! : sql`1 = 1`))
    .orderBy(asc(devedores.bloco), asc(devedores.unitNumber)).limit(20);
}
