/**
 * Agenda jurídica em formato iCalendar (.ics), para assinar no Outlook / Microsoft 365
 * ("Adicionar calendário > Assinar da Web") ou no Google Agenda.
 *
 * O link é pessoal e secreto: o token só existe no link mostrado ao usuário; no banco fica o hash.
 * O conteúdo respeita as mesmas regras de acesso da agenda do sistema, com o escopo atual do usuário
 * a cada atualização (um usuário desativado deixa de receber dados).
 */
import { createHash, randomBytes } from "node:crypto";
import type { Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { agendaAssinaturas, users, type User } from "../drizzle/schema";
import { getDb } from "./db";
import { paraDia, somarDias } from "../shared/dias-uteis";

export type EventoAgenda = {
  uid: string;
  dia: string; // YYYY-MM-DD
  hora?: string | null; // HH:MM, horário de Brasília
  titulo: string;
  descricao?: string | null;
  categoria: "Tarefa" | "Prazo fatal" | "Audiência/assembleia";
};

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

function escapar(texto: string) {
  return texto.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

/** Quebra linhas em 75 octetos, como pede a RFC 5545. */
function dobrar(linha: string) {
  const partes: string[] = [];
  let atual = "";
  for (const ch of linha) {
    if (Buffer.byteLength(atual + ch) > 73) { partes.push(atual); atual = " " + ch; } else atual += ch;
  }
  partes.push(atual);
  return partes.join("\r\n");
}

export function gerarIcs(eventos: EventoAgenda[], agora = new Date()): string {
  const stamp = agora.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const linhas = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//cobranca-frontend//Agenda Juridica//PT-BR", "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH", "X-WR-CALNAME:Agenda jurídica", "X-WR-TIMEZONE:America/Sao_Paulo", "X-PUBLISHED-TTL:PT1H",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
  ];
  for (const e of eventos) {
    const dia = e.dia.replace(/-/g, "");
    linhas.push("BEGIN:VEVENT", `UID:${e.uid}`, `DTSTAMP:${stamp}`);
    if (e.hora && /^\d{2}:\d{2}$/.test(e.hora)) {
      const [h, m] = e.hora.split(":").map(Number);
      const fim = `${String(Math.min(23, h + 1)).padStart(2, "0")}${String(m).padStart(2, "0")}00`;
      linhas.push(`DTSTART;TZID=America/Sao_Paulo:${dia}T${e.hora.replace(":", "")}00`, `DTEND;TZID=America/Sao_Paulo:${dia}T${fim}`);
    } else {
      linhas.push(`DTSTART;VALUE=DATE:${dia}`, `DTEND;VALUE=DATE:${somarDias(e.dia, 1).replace(/-/g, "")}`, "TRANSP:TRANSPARENT");
    }
    linhas.push(dobrar(`SUMMARY:${escapar(`[${e.categoria}] ${e.titulo}`)}`), `CATEGORIES:${escapar(e.categoria)}`);
    if (e.descricao) linhas.push(dobrar(`DESCRIPTION:${escapar(e.descricao)}`));
    if (e.categoria === "Prazo fatal") {
      linhas.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escapar(`Prazo fatal: ${e.titulo}`)}`, "TRIGGER:-P1D", "END:VALARM");
    }
    linhas.push("END:VEVENT");
  }
  linhas.push("END:VCALENDAR");
  return linhas.join("\r\n") + "\r\n";
}

/** Itens da agenda do usuário com as mesmas regras de acesso das telas. */
export async function eventosDoUsuario(user: User, host: string): Promise<EventoAgenda[]> {
  const eventos: EventoAgenda[] = [];
  const limite = somarDias(paraDia(new Date()), -60); // só o que é recente ou futuro

  const { consultarCentral } = await import("./juridico-tarefas-consultas");
  try {
    const tarefas = await consultarCentral(user, { status: "todas", prioridade: "todas" }, false);
    for (const t of tarefas) {
      if (!t.prazo || t.status === "concluida" || t.status === "cancelada") continue;
      const dia = paraDia(t.prazo);
      if (dia < limite) continue;
      eventos.push({ uid: `tarefa-${t.id}@${host}`, dia, titulo: t.titulo, categoria: "Tarefa",
        descricao: [t.demandaAssunto, t.demandaCondominioNome, t.prazoFatalEm ? `Prazo fatal: ${paraDia(t.prazoFatalEm).split("-").reverse().join("/")}` : null]
          .filter(Boolean).join("\n") });
    }
  } catch { /* sem perfil jurídico: segue sem tarefas */ }

  const { getCarteiraExplicita } = await import("./escopo-explicito");
  const { resolveCondominioEfetivo } = await import("./tenant-guard");
  const carteira = await getCarteiraExplicita(user);
  const { getPrazos } = await import("./db-prazos");
  const prazos = carteira ? await getPrazos({ condominioIds: carteira.ids })
    : await getPrazos({ condominioId: await resolveCondominioEfetivo(user, undefined) });
  for (const p of prazos) {
    if (p.status !== "pendente" && p.status !== "atrasado") continue;
    const dia = paraDia(p.dataLimite);
    if (dia < limite) continue;
    eventos.push({ uid: `prazo-${p.id}@${host}`, dia, titulo: p.titulo, categoria: "Prazo fatal",
      descricao: [p.condominioNome, p.responsavelNome ? `Responsável: ${p.responsavelNome}` : null, p.observacoes].filter(Boolean).join("\n") });
  }

  const { getAssembleias } = await import("./db-demandas");
  const assembleias = carteira ? (await Promise.all(carteira.ids.map(condominioId => getAssembleias({ condominioId })))).flat()
    : await getAssembleias(undefined);
  for (const a of assembleias as any[]) {
    if (a.status !== "agendada") continue;
    const dia = paraDia(a.data);
    if (dia < limite) continue;
    eventos.push({ uid: `assembleia-${a.id}@${host}`, dia, hora: a.hora, categoria: "Audiência/assembleia",
      titulo: String(a.pauta ?? "").split("\n")[0]?.slice(0, 120) || `Assembleia ${a.condominioNome ?? ""}`.trim(),
      descricao: [a.condominioNome, a.endereco].filter(Boolean).join("\n") });
  }
  return eventos;
}

export async function gerarLinkAgenda(userId: number): Promise<string> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const token = randomBytes(24).toString("base64url");
  const tokenHash = hashToken(token);
  await db.delete(agendaAssinaturas).where(eq(agendaAssinaturas.userId, userId));
  await db.insert(agendaAssinaturas).values({ userId, tokenHash });
  return token;
}

export async function revogarLinkAgenda(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.delete(agendaAssinaturas).where(eq(agendaAssinaturas.userId, userId));
  return { ok: true as const };
}

export async function statusLinkAgenda(userId: number) {
  const db = await getDb();
  if (!db) return { ativo: false, ultimoAcessoEm: null as Date | null, criadoEm: null as Date | null };
  const [row] = await db.select().from(agendaAssinaturas).where(eq(agendaAssinaturas.userId, userId)).limit(1);
  return { ativo: !!row, ultimoAcessoEm: row?.ultimoAcessoEm ?? null, criadoEm: row?.createdAt ?? null };
}

/** GET /api/agenda/:token.ics */
export async function agendaIcsHandler(req: Request, res: Response) {
  const token = String(req.params.token ?? "").replace(/\.ics$/, "");
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return res.status(404).send("Not found");
  const db = await getDb();
  if (!db) return res.status(503).send("Indisponível");
  const [row] = await db.select({ assinatura: agendaAssinaturas, user: users }).from(agendaAssinaturas)
    .innerJoin(users, eq(users.id, agendaAssinaturas.userId))
    .where(and(eq(agendaAssinaturas.tokenHash, hashToken(token)), eq(users.isActive, 1), eq(users.isDeleted, 0))).limit(1);
  if (!row || !["admin", "advogado", "colaborador"].includes(row.user.role)) return res.status(404).send("Not found");
  try {
    const eventos = await eventosDoUsuario(row.user, req.hostname || "agenda");
    await db.update(agendaAssinaturas).set({ ultimoAcessoEm: new Date() }).where(eq(agendaAssinaturas.id, row.assinatura.id));
    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    res.setHeader("Cache-Control", "private, max-age=900");
    res.setHeader("Content-Disposition", 'inline; filename="agenda-juridica.ics"');
    return res.send(gerarIcs(eventos));
  } catch (error) {
    console.error("[agenda-ics]", (error as Error).message);
    return res.status(500).send("Erro ao gerar agenda");
  }
}
