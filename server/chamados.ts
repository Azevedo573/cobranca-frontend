/**
 * Central de Chamados — regras de negócio e acesso ao banco.
 *
 * Dois lados:
 * - condomínio: usuários com papel "sindico" (síndico profissional ou login do condomínio);
 *   enxergam só os chamados dos condomínios vinculados e nunca as notas internas;
 * - escritório: admin vê tudo; os demais perfis veem os condomínios da própria carteira.
 */
import { TRPCError } from "@trpc/server";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, like, ne, or, sql, type SQL } from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import {
  chamadoAnexos, chamadoMensagens, chamados, condominios, passwordResetTokens, userCondominios, users,
} from "../drizzle/schema";
import {
  ANEXO_MAX_BYTES, ANEXOS_MAX_POR_ENVIO, AREAS_CHAMADO, CANAIS_CHAMADO, PRIORIDADES_CHAMADO, STATUS_ABERTOS,
  STATUS_CHAMADO, assuntoValido, calcularPrazoResposta, formatarProtocolo, lerConfigSla, rotuloAssunto, situacaoPrazo,
  type AreaChamado, type CanalChamado, type PrioridadeChamado, type StatusChamado,
} from "../shared/chamados";
import { getDb } from "./db";
import { getCarteiraCondominialAtual, resolveCondominioEfetivo, type TenantActor } from "./tenant-guard";

export type Lado = "condominio" | "escritorio";
export type Ator = TenantActor & { name?: string | null; email?: string | null };

export function ladoDoPapel(role: string): Lado {
  return role === "sindico" ? "condominio" : "escritorio";
}

async function banco() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });
  return db;
}

/** Condomínios que o ator alcança ("todos" só para admin). */
export async function alcanceDoAtor(ator: Ator): Promise<number[] | "todos"> {
  if (ator.role === "admin") return "todos";
  return (await getCarteiraCondominialAtual(ator)).ids;
}

function naoEncontrado(): never {
  throw new TRPCError({ code: "NOT_FOUND", message: "Chamado não encontrado." });
}

export function exigirEscritorio(ator: Ator) {
  if (ladoDoPapel(ator.role) !== "escritorio") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Ação disponível apenas para a equipe do escritório." });
  }
}

async function carregarAutorizado(ator: Ator, id: number) {
  const db = await banco();
  const [c] = await db.select().from(chamados).where(eq(chamados.id, id)).limit(1);
  if (!c) naoEncontrado();
  const alcance = await alcanceDoAtor(ator);
  if (alcance !== "todos" && !alcance.includes(Number(c.condominioId))) naoEncontrado();
  return c;
}

// ─── Anexos ─────────────────────────────────────────────────────────────────

const TIPOS_PERMITIDOS: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  txt: "text/plain",
  csv: "text/csv",
  eml: "message/rfc822",
};
export const EXTENSOES_ANEXO = Object.keys(TIPOS_PERMITIDOS);

export type AnexoEntrada = { nome: string; base64: string };
export type AnexoValidado = { nome: string; mimeType: string; tamanho: number; sha256: string; base64: string };

/** Valida tipo (pela extensão; o tipo informado pelo navegador é ignorado), tamanho e quantidade. */
export function validarAnexos(anexos: AnexoEntrada[] | undefined): AnexoValidado[] {
  if (!anexos?.length) return [];
  if (anexos.length > ANEXOS_MAX_POR_ENVIO) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `Envie no máximo ${ANEXOS_MAX_POR_ENVIO} arquivos por vez.` });
  }
  return anexos.map((a) => {
    const nome = a.nome.replace(/[\\/\u0000-\u001f]/g, "_").trim().slice(-200) || "arquivo";
    const ext = nome.includes(".") ? nome.split(".").pop()!.toLowerCase() : "";
    const mimeType = TIPOS_PERMITIDOS[ext];
    if (!mimeType) {
      throw new TRPCError({ code: "BAD_REQUEST", message: `Tipo de arquivo não permitido: ${nome}. Use PDF, imagem, Word, Excel ou texto.` });
    }
    const limpo = a.base64.includes(",") && a.base64.startsWith("data:") ? a.base64.slice(a.base64.indexOf(",") + 1) : a.base64;
    const buffer = Buffer.from(limpo, "base64");
    if (!buffer.length) throw new TRPCError({ code: "BAD_REQUEST", message: `Arquivo vazio: ${nome}` });
    if (buffer.length > ANEXO_MAX_BYTES) {
      throw new TRPCError({ code: "BAD_REQUEST", message: `Arquivo acima de ${ANEXO_MAX_BYTES / 1024 / 1024} MB: ${nome}` });
    }
    return {
      nome, mimeType, tamanho: buffer.length,
      sha256: createHash("sha256").update(buffer).digest("hex"),
      base64: buffer.toString("base64"),
    };
  });
}

// ─── Listagem ───────────────────────────────────────────────────────────────

export type FiltrosChamados = {
  condominioId?: number;
  status?: StatusChamado | "abertos" | "todos";
  area?: AreaChamado;
  responsavelId?: number | "sem" | "eu";
  busca?: string;
  limit?: number;
  offset?: number;
};

async function condicoesDeAlcance(ator: Ator, condominioId?: number): Promise<SQL[] | null> {
  const alcance = await alcanceDoAtor(ator);
  const conds: SQL[] = [];
  if (alcance !== "todos") {
    if (!alcance.length) return null;
    if (condominioId != null && !alcance.includes(condominioId)) return null;
    conds.push(inArray(chamados.condominioId, condominioId != null ? [condominioId] : alcance));
  } else if (condominioId != null) {
    conds.push(eq(chamados.condominioId, condominioId));
  }
  return conds;
}

export async function listarChamados(ator: Ator, f: FiltrosChamados) {
  const db = await banco();
  const conds = await condicoesDeAlcance(ator, f.condominioId);
  if (!conds) return { itens: [], total: 0 };
  const status = f.status ?? "abertos";
  if (status === "abertos") conds.push(inArray(chamados.status, STATUS_ABERTOS));
  else if (status !== "todos") conds.push(eq(chamados.status, status));
  if (f.area) conds.push(eq(chamados.area, f.area));
  if (ladoDoPapel(ator.role) === "escritorio") {
    if (f.responsavelId === "sem") conds.push(isNull(chamados.responsavelId));
    else if (f.responsavelId === "eu") conds.push(eq(chamados.responsavelId, ator.id));
    else if (typeof f.responsavelId === "number") conds.push(eq(chamados.responsavelId, f.responsavelId));
  }
  const busca = f.busca?.trim();
  if (busca) {
    const termo = `%${busca.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    conds.push(or(like(chamados.protocolo, termo), like(chamados.titulo, termo), like(chamados.unidade, termo), like(condominios.name, termo))!);
  }
  const where = and(...conds);
  const responsavel = sql<string | null>`(SELECT name FROM users r WHERE r.id = ${chamados.responsavelId})`;
  const abertoPor = sql<string | null>`(SELECT name FROM users a WHERE a.id = ${chamados.abertoPorId})`;
  const [linhas, [{ total }]] = await Promise.all([
    db.select({
      id: chamados.id, protocolo: chamados.protocolo, condominioId: chamados.condominioId, condominioNome: condominios.name,
      area: chamados.area, assunto: chamados.assunto, titulo: chamados.titulo, unidade: chamados.unidade,
      prioridade: chamados.prioridade, status: chamados.status, canal: chamados.canal,
      responsavelId: chamados.responsavelId, responsavelNome: responsavel, abertoPorNome: abertoPor,
      prazoResposta: chamados.prazoResposta, primeiraRespostaEm: chamados.primeiraRespostaEm,
      ultimaInteracaoEm: chamados.ultimaInteracaoEm, ultimaInteracaoLado: chamados.ultimaInteracaoLado,
      resolvidoEm: chamados.resolvidoEm, createdAt: chamados.createdAt,
    }).from(chamados)
      .leftJoin(condominios, eq(condominios.id, chamados.condominioId))
      .where(where)
      .orderBy(desc(chamados.prioridade), desc(chamados.ultimaInteracaoEm))
      .limit(Math.min(Math.max(f.limit ?? 50, 1), 200))
      .offset(Math.max(f.offset ?? 0, 0)),
    db.select({ total: count() }).from(chamados).leftJoin(condominios, eq(condominios.id, chamados.condominioId)).where(where),
  ]);
  const agora = new Date();
  return {
    total: Number(total),
    itens: linhas.map((l) => ({
      ...l,
      id: Number(l.id),
      assuntoLabel: rotuloAssunto(l.area, l.assunto),
      situacaoPrazo: situacaoPrazo(l, agora),
      aguardandoEscritorio: STATUS_ABERTOS.includes(l.status) && l.status !== "aguardando_condominio" && l.ultimaInteracaoLado === "condominio",
    })),
  };
}

/** Indicadores da fila do escritório. */
export async function resumoFila(ator: Ator) {
  exigirEscritorio(ator);
  const db = await banco();
  const conds = await condicoesDeAlcance(ator);
  if (!conds) return { abertos: 0, semResponsavel: 0, atrasados: 0, aguardandoEscritorio: 0, aguardandoCondominio: 0, resolvidos30d: 0, mediaPrimeiraRespostaHoras: null as number | null, noPrazoPct: null as number | null };
  const base = conds.length ? and(...conds) : undefined;
  const abertos = inArray(chamados.status, STATUS_ABERTOS);
  const desde = new Date(Date.now() - 30 * 86_400_000);
  const um = async (extra: SQL) => Number((await db.select({ n: count() }).from(chamados).where(base ? and(base, extra) : extra))[0]?.n ?? 0);
  const [nAbertos, semResp, atrasados, aguardEsc, aguardCond, resolvidos, sla] = await Promise.all([
    um(abertos),
    um(and(abertos, isNull(chamados.responsavelId))!),
    um(and(abertos, isNull(chamados.primeiraRespostaEm), sql`${chamados.prazoResposta} < NOW()`)!),
    um(and(abertos, ne(chamados.status, "aguardando_condominio"), eq(chamados.ultimaInteracaoLado, "condominio"))!),
    um(eq(chamados.status, "aguardando_condominio")),
    um(and(eq(chamados.status, "resolvido"), gte(chamados.resolvidoEm, desde))!),
    db.select({
      media: sql<number | null>`AVG(TIMESTAMPDIFF(MINUTE, ${chamados.createdAt}, ${chamados.primeiraRespostaEm}))`,
      total: count(),
      noPrazo: sql<number>`SUM(CASE WHEN ${chamados.primeiraRespostaEm} <= ${chamados.prazoResposta} THEN 1 ELSE 0 END)`,
    }).from(chamados).where(and(...(base ? [base] : []), isNotNull(chamados.primeiraRespostaEm), gte(chamados.createdAt, desde))),
  ]);
  const s = sla[0];
  const totalSla = Number(s?.total ?? 0);
  return {
    abertos: nAbertos, semResponsavel: semResp, atrasados, aguardandoEscritorio: aguardEsc, aguardandoCondominio: aguardCond,
    resolvidos30d: resolvidos,
    mediaPrimeiraRespostaHoras: s?.media != null ? Math.round((Number(s.media) / 60) * 10) / 10 : null,
    noPrazoPct: totalSla ? Math.round((Number(s.noPrazo ?? 0) / totalSla) * 100) : null,
  };
}

// ─── Detalhe ────────────────────────────────────────────────────────────────

export async function detalheChamado(ator: Ator, id: number) {
  const c = await carregarAutorizado(ator, id);
  const db = await banco();
  const condominio = ladoDoPapel(ator.role) === "condominio";
  const [cond] = await db.select({ name: condominios.name }).from(condominios).where(eq(condominios.id, c.condominioId)).limit(1);
  const nomes = new Map<number, string>();
  const idsUsuarios = new Set<number>([c.abertoPorId, ...(c.responsavelId ? [c.responsavelId] : [])]);
  const msgs = await db.select().from(chamadoMensagens)
    .where(and(eq(chamadoMensagens.chamadoId, id), ...(condominio ? [eq(chamadoMensagens.interna, 0)] : [])))
    .orderBy(asc(chamadoMensagens.createdAt), asc(chamadoMensagens.id));
  msgs.forEach((m) => m.autorId && idsUsuarios.add(m.autorId));
  const anexos = await db.select({
    id: chamadoAnexos.id, mensagemId: chamadoAnexos.mensagemId, nome: chamadoAnexos.nome, mimeType: chamadoAnexos.mimeType,
    tamanho: chamadoAnexos.tamanho, interno: chamadoAnexos.interno, createdAt: chamadoAnexos.createdAt,
  }).from(chamadoAnexos)
    .where(and(eq(chamadoAnexos.chamadoId, id), ...(condominio ? [eq(chamadoAnexos.interno, 0)] : [])))
    .orderBy(asc(chamadoAnexos.id));
  if (idsUsuarios.size) {
    const us = await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, Array.from(idsUsuarios)));
    us.forEach((u) => nomes.set(u.id, u.name ?? "Usuário"));
  }
  return {
    ...c,
    id: Number(c.id),
    condominioNome: cond?.name ?? "",
    assuntoLabel: rotuloAssunto(c.area, c.assunto),
    abertoPorNome: nomes.get(c.abertoPorId) ?? "—",
    responsavelNome: c.responsavelId ? nomes.get(c.responsavelId) ?? "—" : null,
    situacaoPrazo: situacaoPrazo(c),
    anexosAbertura: anexos.filter((a) => a.mensagemId == null),
    mensagens: msgs.map((m) => ({
      id: m.id, lado: m.lado, interna: m.interna === 1, conteudo: m.conteudo, createdAt: m.createdAt,
      autorNome: m.autorId ? nomes.get(m.autorId) ?? "Usuário" : "Sistema",
      anexos: anexos.filter((a) => a.mensagemId === m.id),
    })),
  };
}

export async function baixarAnexo(ator: Ator, anexoId: number) {
  const db = await banco();
  const [a] = await db.select().from(chamadoAnexos).where(eq(chamadoAnexos.id, anexoId)).limit(1);
  if (!a) throw new TRPCError({ code: "NOT_FOUND", message: "Anexo não encontrado." });
  await carregarAutorizado(ator, a.chamadoId);
  if (a.interno === 1 && ladoDoPapel(ator.role) === "condominio") throw new TRPCError({ code: "NOT_FOUND", message: "Anexo não encontrado." });
  return { nome: a.nome, mimeType: a.mimeType, base64: a.conteudoBase64 };
}

// ─── Escrita ────────────────────────────────────────────────────────────────

async function gravarAnexos(chamadoId: number, mensagemId: number | null, anexos: AnexoValidado[], autorId: number, interno: boolean) {
  if (!anexos.length) return;
  const db = await banco();
  await db.insert(chamadoAnexos).values(anexos.map((a) => ({
    chamadoId, mensagemId, nome: a.nome, mimeType: a.mimeType, tamanho: a.tamanho, sha256: a.sha256,
    conteudoBase64: a.base64, interno: interno ? 1 : 0, enviadoPorId: autorId,
  })));
}

async function mensagemSistema(chamadoId: number, conteudo: string, interna = false, autorId: number | null = null) {
  const db = await banco();
  await db.insert(chamadoMensagens).values({ chamadoId, autorId, lado: "sistema", interna: interna ? 1 : 0, conteudo });
}

export type AbrirInput = {
  condominioId?: number;
  area: AreaChamado;
  assunto: string;
  titulo: string;
  descricao: string;
  unidade?: string | null;
  prioridade: PrioridadeChamado;
  canal?: CanalChamado;
  anexos?: AnexoEntrada[];
};

export async function abrirChamado(ator: Ator, input: AbrirInput) {
  if (!assuntoValido(input.area, input.assunto)) throw new TRPCError({ code: "BAD_REQUEST", message: "Assunto inválido para a área escolhida." });
  const lado = ladoDoPapel(ator.role);
  let condominioId: number;
  if (ator.role === "admin") {
    if (!input.condominioId) throw new TRPCError({ code: "BAD_REQUEST", message: "Escolha o condomínio." });
    condominioId = input.condominioId;
  } else {
    const efetivo = await resolveCondominioEfetivo(ator, input.condominioId ?? null);
    if (!efetivo) throw new TRPCError({ code: "BAD_REQUEST", message: "Escolha o condomínio." });
    condominioId = efetivo;
  }
  const db = await banco();
  const [cond] = await db.select({ id: condominios.id, name: condominios.name }).from(condominios).where(eq(condominios.id, condominioId)).limit(1);
  if (!cond) throw new TRPCError({ code: "BAD_REQUEST", message: "Condomínio não encontrado." });
  const anexos = validarAnexos(input.anexos);
  const agora = new Date();
  const canal: CanalChamado = lado === "condominio" ? "portal" : (input.canal ?? "telefone");
  const [res] = await db.insert(chamados).values({
    condominioId, area: input.area, assunto: input.assunto, titulo: input.titulo.trim(), descricao: input.descricao.trim(),
    unidade: input.unidade?.trim() || null, prioridade: input.prioridade, status: "aberto", canal,
    abertoPorId: ator.id, prazoResposta: calcularPrazoResposta(agora, input.prioridade, lerConfigSla(process.env)),
    ultimaInteracaoEm: agora, ultimaInteracaoLado: lado === "condominio" ? "condominio" : "escritorio",
  });
  const id = Number((res as any).insertId);
  const protocolo = formatarProtocolo(id, agora);
  await db.update(chamados).set({ protocolo }).where(eq(chamados.id, id));
  await gravarAnexos(id, null, anexos, ator.id, false);
  if (lado === "escritorio") {
    await mensagemSistema(id, `Chamado registrado pelo escritório (canal: ${CANAIS_CHAMADO[canal]}).`, false, ator.id);
  }
  return { id, protocolo, condominioId, condominioNome: cond.name, lado };
}

export async function responderChamado(ator: Ator, input: { id: number; conteudo: string; interna?: boolean; anexos?: AnexoEntrada[] }) {
  const c = await carregarAutorizado(ator, input.id);
  const lado = ladoDoPapel(ator.role);
  const interna = lado === "escritorio" && !!input.interna;
  if (c.status === "cancelado" && !interna) throw new TRPCError({ code: "BAD_REQUEST", message: "Chamado cancelado. Abra um novo chamado." });
  const conteudo = input.conteudo.trim();
  if (!conteudo) throw new TRPCError({ code: "BAD_REQUEST", message: "Escreva a mensagem." });
  const anexos = validarAnexos(input.anexos);
  const db = await banco();
  const agora = new Date();
  const [res] = await db.insert(chamadoMensagens).values({ chamadoId: c.id, autorId: ator.id, lado, interna: interna ? 1 : 0, conteudo });
  const mensagemId = Number((res as any).insertId);
  await gravarAnexos(c.id, mensagemId, anexos, ator.id, interna);

  let reaberto = false;
  if (!interna) {
    const set: Partial<typeof chamados.$inferInsert> = { ultimaInteracaoEm: agora, ultimaInteracaoLado: lado };
    if (lado === "escritorio") {
      if (!c.primeiraRespostaEm) set.primeiraRespostaEm = agora;
      if (c.status === "aberto") set.status = "em_andamento";
    } else if (c.status === "aguardando_condominio") {
      set.status = "em_andamento";
    } else if (c.status === "resolvido") {
      set.status = "em_andamento";
      set.resolvidoEm = null;
      reaberto = true;
    }
    await db.update(chamados).set(set).where(eq(chamados.id, c.id));
    if (reaberto) await mensagemSistema(c.id, "Chamado reaberto pelo condomínio.");
  }
  return { mensagemId, chamado: c, lado, interna, reaberto };
}

export type AtualizarInput = {
  id: number;
  status?: StatusChamado;
  responsavelId?: number | null;
  prioridade?: PrioridadeChamado;
  area?: AreaChamado;
  assunto?: string;
};

export async function atualizarChamado(ator: Ator, input: AtualizarInput) {
  exigirEscritorio(ator);
  const c = await carregarAutorizado(ator, input.id);
  const db = await banco();
  const agora = new Date();
  const set: Partial<typeof chamados.$inferInsert> = {};
  const avisos: string[] = [];
  const mudancas: Record<string, unknown> = {};

  if (input.area !== undefined || input.assunto !== undefined) {
    const area = input.area ?? c.area;
    const assunto = input.assunto ?? (input.area && input.area !== c.area ? "outro" : c.assunto);
    if (!assuntoValido(area, assunto)) throw new TRPCError({ code: "BAD_REQUEST", message: "Assunto inválido para a área escolhida." });
    if (area !== c.area || assunto !== c.assunto) {
      set.area = area; set.assunto = assunto;
      avisos.push(`classificação: ${AREAS_CHAMADO[area].label} › ${rotuloAssunto(area, assunto)}`);
      mudancas.area = area; mudancas.assunto = assunto;
    }
  }

  let novoResponsavel: { id: number; name: string | null; email: string | null } | null = null;
  if (input.responsavelId !== undefined && input.responsavelId !== c.responsavelId) {
    if (input.responsavelId !== null) {
      const [u] = await db.select({ id: users.id, name: users.name, email: users.email, role: users.role, isActive: users.isActive, isDeleted: users.isDeleted })
        .from(users).where(eq(users.id, input.responsavelId)).limit(1);
      if (!u || u.isActive !== 1 || u.isDeleted !== 0 || u.role === "sindico") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Responsável inválido." });
      }
      novoResponsavel = u;
      avisos.push(`responsável: ${u.name ?? "usuário"}`);
    } else {
      avisos.push("voltou para a triagem (sem responsável)");
    }
    set.responsavelId = input.responsavelId;
    mudancas.responsavelId = input.responsavelId;
  }

  if (input.prioridade !== undefined && input.prioridade !== c.prioridade) {
    set.prioridade = input.prioridade;
    if (!c.primeiraRespostaEm) set.prazoResposta = calcularPrazoResposta(new Date(c.createdAt), input.prioridade, lerConfigSla(process.env));
    avisos.push(`prioridade: ${PRIORIDADES_CHAMADO[input.prioridade]}`);
    mudancas.prioridade = input.prioridade;
  }

  let statusNovo: StatusChamado | null = null;
  if (input.status !== undefined && input.status !== c.status) {
    statusNovo = input.status;
    set.status = input.status;
    if (input.status === "resolvido" || input.status === "cancelado") {
      set.resolvidoEm = input.status === "resolvido" ? agora : null;
      set.encerradoPorId = ator.id;
    } else {
      set.resolvidoEm = null;
      set.encerradoPorId = null;
    }
    if (!c.primeiraRespostaEm && input.status !== "aberto") set.primeiraRespostaEm = agora;
    set.ultimaInteracaoEm = agora;
    set.ultimaInteracaoLado = "escritorio";
    avisos.push(`status: ${STATUS_CHAMADO[input.status].label}`);
    mudancas.status = input.status;
  }

  if (!Object.keys(set).length) return { alterado: false as const, chamado: c, statusNovo: null, novoResponsavel: null, mudancas };
  await db.update(chamados).set(set).where(eq(chamados.id, c.id));
  await mensagemSistema(c.id, `${ator.name ?? "Escritório"} atualizou o chamado — ${avisos.join(" · ")}.`, false, ator.id);
  return { alterado: true as const, chamado: c, statusNovo, novoResponsavel, mudancas };
}

export async function cancelarPeloCondominio(ator: Ator, id: number, motivo?: string) {
  if (ladoDoPapel(ator.role) !== "condominio") throw new TRPCError({ code: "FORBIDDEN", message: "Use a atualização de status." });
  const c = await carregarAutorizado(ator, id);
  if (!STATUS_ABERTOS.includes(c.status)) throw new TRPCError({ code: "BAD_REQUEST", message: "Este chamado já está encerrado." });
  const db = await banco();
  await db.update(chamados).set({
    status: "cancelado", encerradoPorId: ator.id, ultimaInteracaoEm: new Date(), ultimaInteracaoLado: "condominio",
  }).where(eq(chamados.id, id));
  await mensagemSistema(id, `Chamado cancelado pelo condomínio${motivo?.trim() ? `: ${motivo.trim()}` : "."}`, false, ator.id);
  return { chamado: c };
}

export async function responsaveisDisponiveis() {
  const db = await banco();
  return db.select({ id: users.id, name: users.name, role: users.role }).from(users)
    .where(and(eq(users.isActive, 1), eq(users.isDeleted, 0), ne(users.role, "sindico")))
    .orderBy(asc(users.name));
}

// ─── Destinatários de avisos ────────────────────────────────────────────────

const emailReal = (e: string | null | undefined): e is string => !!e && /@/.test(e) && !/@condominio\.local$/i.test(e);

/** Síndicos/logins ativos vinculados ao condomínio, com e-mail real. */
export async function emailsDoCondominio(condominioId: number): Promise<string[]> {
  const db = await banco();
  const rows = await db.selectDistinct({ email: users.email }).from(users)
    .leftJoin(userCondominios, and(eq(userCondominios.userId, users.id), eq(userCondominios.isActive, 1)))
    .where(and(
      eq(users.role, "sindico"), eq(users.isActive, 1), eq(users.isDeleted, 0),
      or(eq(userCondominios.condominioId, condominioId), eq(users.condominioId, condominioId)),
    ));
  return rows.map((r) => r.email).filter(emailReal);
}

export async function emailDoUsuario(userId: number | null | undefined): Promise<string | null> {
  if (!userId) return null;
  const db = await banco();
  const [u] = await db.select({ email: users.email, isActive: users.isActive }).from(users).where(eq(users.id, userId)).limit(1);
  return u && u.isActive === 1 && emailReal(u.email) ? u.email : null;
}

export async function registrarEnvioAviso(chamadoId: number, descricao: string, para: string[], resultado: { sucesso: boolean; erro?: string }) {
  const texto = resultado.sucesso
    ? `Aviso por e-mail (${descricao}) enviado para ${para.join(", ")}.`
    : `Falha no aviso por e-mail (${descricao}) para ${para.join(", ") || "—"}: ${resultado.erro ?? "erro"}`;
  await mensagemSistema(chamadoId, texto, true);
}

// ─── Acessos dos síndicos (convite) ─────────────────────────────────────────

export async function listarAcessosSindicos() {
  const db = await banco();
  const us = await db.select({
    id: users.id, name: users.name, email: users.email, isActive: users.isActive, isPrimaryAdmin: users.isPrimaryAdmin,
    condominioId: users.condominioId, lastSignedIn: users.lastSignedIn, createdAt: users.createdAt,
  }).from(users).where(and(eq(users.role, "sindico"), eq(users.isDeleted, 0))).orderBy(asc(users.name));
  if (!us.length) return [];
  const vinc = await db.select({ userId: userCondominios.userId, condominioId: userCondominios.condominioId, nome: condominios.name })
    .from(userCondominios).innerJoin(condominios, eq(condominios.id, userCondominios.condominioId))
    .where(and(inArray(userCondominios.userId, us.map((u) => u.id)), eq(userCondominios.isActive, 1)));
  const convites = await db.select({ userId: passwordResetTokens.userId, ultimo: sql<Date>`MAX(${passwordResetTokens.createdAt})` })
    .from(passwordResetTokens)
    .where(and(inArray(passwordResetTokens.userId, us.map((u) => u.id)), eq(passwordResetTokens.ipAddress, "convite")))
    .groupBy(passwordResetTokens.userId);
  return us.map((u) => ({
    ...u,
    emailValido: emailReal(u.email),
    condominios: vinc.filter((v) => v.userId === u.id).map((v) => ({ id: v.condominioId, nome: v.nome })),
    ultimoConvite: convites.find((c) => c.userId === u.id)?.ultimo ?? null,
  }));
}

/** Senha aleatória forte (o síndico define a própria pelo link do convite). */
export function senhaProvisoria(): string {
  return `${randomBytes(18).toString("base64url")}Aa1!`;
}

export const VALIDADE_CONVITE_HORAS = 72;

/** Gera o link de definição de senha (válido por 72h) e invalida links anteriores não usados. */
export async function gerarLinkConvite(userId: number, baseUrl: string): Promise<string> {
  const db = await banco();
  const raw = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(raw).digest("hex");
  await db.delete(passwordResetTokens).where(and(eq(passwordResetTokens.userId, userId), isNull(passwordResetTokens.usedAt)));
  await db.insert(passwordResetTokens).values({
    userId, tokenHash, expiresAt: new Date(Date.now() + VALIDADE_CONVITE_HORAS * 3_600_000), ipAddress: "convite",
  });
  return `${baseUrl.replace(/\/+$/, "")}/reset-password?token=${raw}`;
}

export async function usuarioSindicoParaConvite(userId: number) {
  const db = await banco();
  const [u] = await db.select({ id: users.id, name: users.name, email: users.email, role: users.role, isActive: users.isActive, isDeleted: users.isDeleted })
    .from(users).where(eq(users.id, userId)).limit(1);
  if (!u || u.isDeleted !== 0 || u.role !== "sindico") throw new TRPCError({ code: "NOT_FOUND", message: "Síndico não encontrado." });
  if (u.isActive !== 1) throw new TRPCError({ code: "BAD_REQUEST", message: "Usuário inativo. Reative antes de enviar o convite." });
  if (!emailReal(u.email)) throw new TRPCError({ code: "BAD_REQUEST", message: "Este acesso não tem e-mail real cadastrado." });
  return u as typeof u & { email: string };
}

export async function nomesCondominiosDoUsuario(userId: number): Promise<string[]> {
  const db = await banco();
  const rows = await db.select({ nome: condominios.name }).from(userCondominios)
    .innerJoin(condominios, eq(condominios.id, userCondominios.condominioId))
    .where(and(eq(userCondominios.userId, userId), eq(userCondominios.isActive, 1)));
  return rows.map((r) => r.nome);
}
