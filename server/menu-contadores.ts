/**
 * Contadores do menu lateral: quantas pendências cada tela tem agora.
 *
 * Só leitura. O que é do condomínio respeita a carteira do usuário (admin vê
 * tudo); o que é pessoal (tarefas, Meu dia) conta só o que é do próprio usuário.
 * Cada contador falha sozinho: um erro vira "sem número", nunca derruba o menu.
 */
import { and, count, eq, gte, inArray, lt, lte, ne, or, type SQL } from "drizzle-orm";
import {
  acordos,
  alertasInadimplenciaAcordo,
  atendimentos,
  chamados,
  cobrancas,
  parcelasAcordo,
  prazosJuridicos,
  publicacoes,
  tarefasCobranca,
  tarefasDemanda,
} from "../drizzle/schema";
import { getDb } from "./db";
import { getCarteiraCondominialAtual, type TenantActor } from "./tenant-guard";

/** vencido = já passou do prazo; hoje = vence hoje ou é para agir hoje; neutro = só quantidade. */
export type TomContador = "vencido" | "hoje" | "neutro";
export type Contador = { n: number; tom: TomContador; dica: string };
export type ContadoresMenu = Record<string, Contador>;

const ORDEM_TOM: Record<TomContador, number> = { vencido: 3, hoje: 2, neutro: 1 };

/** O tom mais urgente de uma lista (para o número do grupo fechado e o ponto do menu recolhido). */
export function tomMaisUrgente(tons: TomContador[]): TomContador | null {
  let melhor: TomContador | null = null;
  for (const t of tons) if (!melhor || ORDEM_TOM[t] > ORDEM_TOM[melhor]) melhor = t;
  return melhor;
}

/** Monta o contador, ou nada se não há pendência. */
export function contador(n: number, tom: TomContador, um: string, varios: string): Contador | null {
  if (!n || n <= 0) return null;
  return { n, tom, dica: `${n} ${n === 1 ? um : varios}` };
}

function inicioDoDia(agora: Date) {
  const d = new Date(agora);
  d.setHours(0, 0, 0, 0);
  return d;
}

export async function getContadoresMenu(actor: TenantActor, agora = new Date()): Promise<ContadoresMenu> {
  const db = await getDb();
  if (!db) return {};

  const carteira = await getCarteiraCondominialAtual(actor);
  const admin = carteira.actor.role === "admin";
  const ids = carteira.ids;
  /** Filtro por condomínio; null quando o usuário não tem nenhum (contador fica vazio). */
  const naCarteira = (coluna: Parameters<typeof inArray>[0]): SQL | undefined | null =>
    admin ? undefined : ids.length ? inArray(coluna, ids) : null;

  const hoje0 = inicioDoDia(agora);
  const amanha0 = new Date(hoje0.getTime() + 86_400_000);
  const depoisDeAmanha0 = new Date(hoje0.getTime() + 2 * 86_400_000);
  const em7dias = new Date(agora.getTime() + 7 * 86_400_000);

  const resultado: ContadoresMenu = {};
  const tentar = async (href: string, fn: () => Promise<Contador | null>) => {
    try {
      const c = await fn();
      if (c) resultado[href] = c;
    } catch (e) {
      console.warn(`[menu-contadores] ${href}:`, (e as Error).message);
    }
  };
  const total = (linhas: Array<{ n: number | string | null }>) => Number(linhas[0]?.n ?? 0);

  await Promise.all([
    // Tarefas da cobrança do próprio usuário, para hoje ou atrasadas
    tentar("/cobranca/tarefas", async () => {
      const abertas = and(eq(tarefasCobranca.responsavelId, actor.id), inArray(tarefasCobranca.status, ["pendente", "em_andamento"]));
      const [atrasadas, ateHoje] = await Promise.all([
        db.select({ n: count() }).from(tarefasCobranca).where(and(abertas, lt(tarefasCobranca.prazo, hoje0))),
        db.select({ n: count() }).from(tarefasCobranca).where(and(abertas, lt(tarefasCobranca.prazo, amanha0))),
      ]);
      return contador(total(ateHoje), total(atrasadas) > 0 ? "vencido" : "hoje", "tarefa para hoje ou atrasada", "tarefas para hoje ou atrasadas");
    }),

    // Parcelas vencidas de acordos ativos
    tentar("/acordos", async () => {
      const filtro = naCarteira(acordos.condominioId);
      if (filtro === null) return null;
      const r = await db.select({ n: count() }).from(parcelasAcordo)
        .innerJoin(acordos, eq(acordos.id, parcelasAcordo.acordoId))
        .where(and(eq(acordos.status, "ativo"), inArray(parcelasAcordo.status, ["pendente", "atrasado"]), lt(parcelasAcordo.dueDate, hoje0), filtro));
      return contador(total(r), "vencido", "parcela de acordo vencida", "parcelas de acordo vencidas");
    }),

    // Alertas de inadimplência ainda não tratados
    tentar("/alertas-inadimplencia", async () => {
      const filtro = naCarteira(alertasInadimplenciaAcordo.condominioId);
      if (filtro === null) return null;
      const r = await db.select({ n: count() }).from(alertasInadimplenciaAcordo)
        .where(and(eq(alertasInadimplenciaAcordo.status, "pendente"), filtro));
      return contador(total(r), "vencido", "alerta novo", "alertas novos");
    }),

    // Cobranças que vencem nos próximos 7 dias
    tentar("/vencimentos", async () => {
      const filtro = naCarteira(cobrancas.condominioId);
      if (filtro === null) return null;
      const r = await db.select({ n: count() }).from(cobrancas)
        .where(and(inArray(cobrancas.status, ["pendente", "em_cobranca"]), gte(cobrancas.dueDate, agora), lte(cobrancas.dueDate, em7dias), filtro));
      return contador(total(r), "neutro", "cobrança vence em 7 dias", "cobranças vencem em 7 dias");
    }),

    // Chamados esperando o escritório
    tentar("/chamados", async () => {
      const filtro = naCarteira(chamados.condominioId);
      if (filtro === null) return null;
      const r = await db.select({ n: count() }).from(chamados)
        .where(and(
          or(eq(chamados.status, "aberto"), and(eq(chamados.status, "em_andamento"), ne(chamados.ultimaInteracaoLado, "escritorio"))),
          filtro,
        ));
      return contador(total(r), "neutro", "chamado esperando o escritório", "chamados esperando o escritório");
    }),

    // Conversas do WhatsApp na fila, sem operador (atendimentos não têm condomínio: só admin)
    tentar("/atendimento", async () => {
      if (!admin) return null;
      const r = await db.select({ n: count() }).from(atendimentos).where(eq(atendimentos.status, "aguardando"));
      return contador(total(r), "hoje", "conversa esperando resposta", "conversas esperando resposta");
    }),

    // Jurídico: tarefas do próprio usuário
    tentar("/juridico/hoje", async () => {
      const abertas = and(eq(tarefasDemanda.responsavelId, actor.id), inArray(tarefasDemanda.status, ["pendente", "em_andamento"]));
      const [atrasadas, ateHoje] = await Promise.all([
        db.select({ n: count() }).from(tarefasDemanda).where(and(abertas, lt(tarefasDemanda.prazo, hoje0))),
        db.select({ n: count() }).from(tarefasDemanda).where(and(abertas, lt(tarefasDemanda.prazo, amanha0))),
      ]);
      return contador(total(ateHoje), total(atrasadas) > 0 ? "vencido" : "hoje", "tarefa para hoje ou atrasada", "tarefas para hoje ou atrasadas");
    }),
    tentar("/minhas-tarefas", async () => {
      const r = await db.select({ n: count() }).from(tarefasDemanda)
        .where(and(eq(tarefasDemanda.responsavelId, actor.id), inArray(tarefasDemanda.status, ["pendente", "em_andamento", "em_revisao"])));
      return contador(total(r), "neutro", "tarefa aberta", "tarefas abertas");
    }),

    // Prazos que vencem até amanhã (ou já venceram). Fora do admin, só os do próprio usuário.
    tentar("/admin/juridico/prazos", async () => {
      const r = await db.select({ n: count() }).from(prazosJuridicos)
        .where(and(
          inArray(prazosJuridicos.status, ["pendente", "atrasado"]),
          lt(prazosJuridicos.dataLimite, depoisDeAmanha0),
          admin ? undefined : eq(prazosJuridicos.responsavelId, actor.id),
        ));
      return contador(total(r), "vencido", "prazo vence até amanhã", "prazos vencem até amanhã");
    }),

    // Publicações ainda não lidas
    tentar("/admin/juridico/publicacoes", async () => {
      const r = await db.select({ n: count() }).from(publicacoes).where(and(eq(publicacoes.lida, 0), eq(publicacoes.status, "nova")));
      return contador(total(r), "neutro", "publicação não lida", "publicações não lidas");
    }),
  ]);

  return resultado;
}
