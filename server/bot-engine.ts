/**
 * Liga o motor do bot (server/bot/motor.ts) ao banco e ao WhatsApp.
 *
 * - Escolhe o fluxo ativo da instância (ou o global) e guarda a sessão em botSessoes.
 * - Sessão parada há mais de BOT_SESSAO_EXPIRA_MIN minutos (padrão 30) recomeça do início.
 *   A hora da última mensagem fica em dados.em (milissegundos), e não só na coluna updatedAt:
 *   a coluna depende do fuso do banco (com o MariaDB em -03:00 a sessão parecia ter 3 h e
 *   o bot recomeçava a cada mensagem).
 * - As mensagens do bot são enviadas pelo "canal" (que também as grava no histórico).
 *
 * Retorna:
 *  "automatico"  — bot respondeu e aguarda a próxima mensagem do cliente
 *  { tipo: "transferir" } — vai para a fila humana
 *  { tipo: "encerrado" }  — o fluxo terminou
 *  "sem_fluxo"   — nenhum fluxo ativo (o webhook coloca a conversa na fila)
 */

import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { botFluxos, botNos, botSessoes } from "../drizzle/schema";
import { getDb } from "./db";
import { normalizarResposta, textoDaSaida, type NoFluxo, type SaidaBot } from "@shared/bot-fluxo";
import { type EstadoBot, processarEntradaBot, estadoInicial } from "./bot/motor";
import { criarServicosCobranca } from "./bot/servicos-cobranca";

export type BotResultado =
  | "automatico"
  | "sem_fluxo"
  | { tipo: "transferir"; departamentoId: number | null; atendenteId: number | null; motivo: string; dados: EstadoBot }
  | { tipo: "encerrado"; motivo: string; dados: EstadoBot };

export interface CanalBot {
  enviarTexto(texto: string): Promise<void>;
  /** Envia botões quando o canal sabe; sem isso, vai o texto equivalente */
  enviarSaida?(saida: SaidaBot): Promise<void>;
}

export function minutosExpiracaoSessao(): number {
  const n = Number(process.env.BOT_SESSAO_EXPIRA_MIN);
  return Number.isFinite(n) && n >= 5 ? n : 30;
}

export function lerJsonColuna<T>(valor: unknown, padrao: T): T {
  if (valor == null) return padrao;
  if (typeof valor === "string") {
    try {
      return (JSON.parse(valor) as T) ?? padrao;
    } catch {
      return padrao;
    }
  }
  return valor as T;
}

export function nosDoBanco(linhas: Array<{ id: number; tipo: string; titulo: string; conteudo: unknown; ordem: number }>): NoFluxo[] {
  return linhas.map((n) => {
    const conteudo = lerJsonColuna<any>(n.conteudo, {});
    return { id: n.id, tipo: n.tipo, titulo: n.titulo, ordem: n.ordem, conteudo: { ...conteudo, tipo: conteudo?.tipo ?? n.tipo } };
  });
}

/** Lê o estado salvo; sessões criadas pelo motor antigo viram estado novo. */
export function estadoDaSessao(sessao: { noAtualId: number | null; dados: unknown }): EstadoBot {
  const dados = lerJsonColuna<any>(sessao.dados, {});
  if (dados && dados.v === 2 && dados.estado) return { ...estadoInicial(), ...dados.estado };
  return { ...estadoInicial(), noAtualId: sessao.noAtualId, aguardando: sessao.noAtualId ? "resposta" : null };
}

/** Momento (ms) da última mensagem tratada pela sessão. */
export function ultimaAtividadeDaSessao(sessao: { dados: unknown; updatedAt: Date | string }): number {
  const dados = lerJsonColuna<any>(sessao.dados, {});
  const em = Number(dados?.em);
  if (Number.isFinite(em) && em > 0) return em;
  return new Date(sessao.updatedAt).getTime();
}

const ativo = (v: unknown) => v === true || v === 1 || v === "1";

export async function processarMensagemBot(params: {
  conversaId: number;
  instanciaId: number;
  telefone: string;
  texto: string;
  nomeContato?: string | null;
  canal: CanalBot;
  agora?: Date;
}): Promise<BotResultado> {
  const db = await getDb();
  if (!db) return "sem_fluxo";
  const agora = params.agora ?? new Date();

  // 1. Sessão ativa (encerra duplicadas e expiradas)
  const sessoes = await db
    .select()
    .from(botSessoes)
    .where(and(eq(botSessoes.conversaId, params.conversaId), eq(botSessoes.status, "ativa")))
    .orderBy(botSessoes.id);
  let sessao = sessoes.length ? sessoes[sessoes.length - 1] : undefined;
  const encerrar = sessoes.filter((s) => s !== sessao).map((s) => s.id);
  if (sessao) {
    const parada = agora.getTime() - ultimaAtividadeDaSessao(sessao);
    if (parada > minutosExpiracaoSessao() * 60_000) {
      encerrar.push(sessao.id);
      sessao = undefined;
    }
  }
  if (encerrar.length) {
    await db.update(botSessoes).set({ status: "encerrada", noAtualId: null }).where(inArray(botSessoes.id, encerrar));
  }

  // 2. Fluxo
  let fluxoId: number | null = sessao?.fluxoId ?? null;
  if (fluxoId != null) {
    const [f] = await db.select().from(botFluxos).where(eq(botFluxos.id, fluxoId));
    if (!f || !ativo(f.ativo)) {
      await db.update(botSessoes).set({ status: "encerrada", noAtualId: null }).where(eq(botSessoes.id, sessao!.id));
      sessao = undefined;
      fluxoId = null;
    }
  }
  if (fluxoId == null) {
    const candidatos = (
      await db
        .select()
        .from(botFluxos)
        .where(or(isNull(botFluxos.instanciaId), eq(botFluxos.instanciaId, params.instanciaId)))
        .orderBy(desc(botFluxos.id))
    ).filter((f) => ativo(f.ativo));
    const ordenados = [
      ...candidatos.filter((f) => f.instanciaId === params.instanciaId),
      ...candidatos.filter((f) => f.instanciaId == null),
    ];
    const texto = normalizarResposta(params.texto);
    const fluxo = ordenados.find((f) => {
      if (f.gatilho !== "palavra_chave") return true;
      const chave = normalizarResposta(f.palavraChave ?? "");
      return chave ? texto.includes(chave) : true;
    });
    if (!fluxo) return "sem_fluxo";
    fluxoId = fluxo.id;
  }

  const linhas = await db.select().from(botNos).where(eq(botNos.fluxoId, fluxoId)).orderBy(botNos.ordem);
  const nos = nosDoBanco(linhas);
  if (nos.length === 0) return "sem_fluxo";

  // 3. Motor
  const servicos = criarServicosCobranca({ db, conversaId: params.conversaId, telefone: params.telefone });
  const r = await processarEntradaBot({
    nos,
    estado: sessao ? estadoDaSessao(sessao) : null,
    texto: params.texto,
    servicos,
    nomeContato: params.nomeContato ?? null,
  });

  // 4. Grava a sessão antes de enviar (se o envio falhar, o estado já avançou e não repete ações)
  const status = r.resultado.tipo === "aguardando" ? "ativa" : r.resultado.tipo === "transferir" ? "transferida" : "encerrada";
  const dados = { v: 2, em: agora.getTime(), estado: r.estadoFinal };
  if (sessao) {
    await db
      .update(botSessoes)
      .set({ noAtualId: r.estado?.noAtualId ?? null, status, dados, updatedAt: agora })
      .where(eq(botSessoes.id, sessao.id));
  } else {
    await db.insert(botSessoes).values({
      conversaId: params.conversaId,
      fluxoId,
      noAtualId: r.estado?.noAtualId ?? null,
      status,
      dados,
      createdAt: agora,
      updatedAt: agora,
    });
  }

  // 5. Envia as respostas na ordem
  for (const saida of r.saidas) {
    try {
      if (params.canal.enviarSaida) await params.canal.enviarSaida(saida);
      else await params.canal.enviarTexto(textoDaSaida(saida));
    } catch (e) {
      console.error(`[Bot] Erro ao enviar mensagem na conversa ${params.conversaId}:`, (e as Error)?.message ?? e);
      break;
    }
  }

  if (r.resultado.tipo === "aguardando") return "automatico";
  if (r.resultado.tipo === "transferir") {
    return { tipo: "transferir", departamentoId: r.resultado.departamentoId, atendenteId: r.resultado.atendenteId, motivo: r.resultado.motivo, dados: r.estadoFinal };
  }
  return { tipo: "encerrado", motivo: r.resultado.motivo, dados: r.estadoFinal };
}

/** Dados que o bot coletou na última sessão da conversa (para o painel do atendente). */
export async function ultimaSessaoBot(conversaId: number) {
  const db = await getDb();
  if (!db) return null;
  const [s] = await db.select().from(botSessoes).where(eq(botSessoes.conversaId, conversaId)).orderBy(desc(botSessoes.id)).limit(1);
  if (!s) return null;
  const estado = estadoDaSessao(s);
  return { status: s.status, atualizadoEm: s.updatedAt, devedorIds: estado.devedorIds, coletado: estado.coletado };
}
