/**
 * Serviços do bot ligados ao banco: identificar o devedor, listar débitos,
 * montar a 2ª via a partir do boleto e criar tarefas para a equipe.
 */

import { and, eq, inArray, or, sql } from "drizzle-orm";
import { atendimentos, cobrancas, devedores, tarefasCobranca, whatsappConversas } from "../../drizzle/schema";
import type { getDb } from "../db";
import { formatPhone, variantesTelefone } from "../evolution-service";
import { boletosDasCobrancas } from "../regua-boletos";
import { SITUACAO_BOLETO_LABEL, urlSegura } from "../regua-motor";
import type { BoletoBot, DebitoBot, SegundaViaBot, ServicosBot } from "./motor";
import { formatarData, formatarMoeda, somenteDigitos } from "./motor";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const STATUS_EM_ABERTO = ["pendente", "em_cobranca"] as const;

const ROTULO_TIPO: Record<string, string> = {
  condominio: "Taxa condominial",
  salao_jogos: "Salão de jogos",
  churrasqueira: "Churrasqueira",
  cota_extra: "Cota extra",
  multa: "Multa",
  outros: "Outros",
};

export function rotuloUnidade(d: { unitNumber?: string | null; bloco?: string | null }): string {
  const un = (d.unitNumber ?? "").trim();
  const bl = (d.bloco ?? "").trim();
  if (!un && !bl) return "";
  return [un ? `Unid. ${un}` : "", bl ? `Bloco ${bl}` : ""].filter(Boolean).join(" ");
}

export function descricaoCobranca(c: { description?: string | null; monthReference?: string | null; tipoCobranca?: string | null }): string {
  const tipo = ROTULO_TIPO[c.tipoCobranca ?? ""] ?? "Cobrança";
  const ref = c.monthReference?.trim();
  // "12/2026" vira "Taxa condominial 12/2026"; uma referência já descritiva ("Taxa 12/2026") fica como está
  if (ref) return /^[\d\s/.-]+$/.test(ref) ? `${tipo} ${ref}` : ref.slice(0, 60);
  if (c.description?.trim()) return c.description.trim().slice(0, 60);
  return tipo;
}

/** Telefones cadastrados (com qualquer máscara) que batem com o da conversa. */
export function telefoneConfere(cadastrado: string | null | undefined, variantes: string[]): boolean {
  const d = somenteDigitos(cadastrado ?? "");
  if (d.length < 10) return false;
  return variantes.includes(formatPhone(d));
}

/** Primeiro número da unidade informada, sem zeros à esquerda ("Apto 0101" → "101"). */
export function numeroUnidade(texto: string | null | undefined): string {
  const m = String(texto ?? "").match(/\d+/);
  return m ? String(Number(m[0])) : "";
}

function normalizarBloco(t: string | null | undefined): string {
  return String(t ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/bloco|bl\.?|torre/g, "")
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Confere a unidade informada pelo cliente com a do cadastro. O número precisa
 * bater; o bloco só é comparado quando o cliente informou algo além do número.
 */
export function unidadeConfere(informado: string, cadastro: { unitNumber?: string | null; bloco?: string | null }): boolean {
  const num = numeroUnidade(informado);
  if (!num || num !== numeroUnidade(cadastro.unitNumber)) return false;
  const restoInformado = normalizarBloco(informado.replace(/\d+/, ""))
    .replace(/^(apto|apartamento|ap|sala|unidade|unid|casa|lote|loja)/, "");
  const bloco = normalizarBloco(cadastro.bloco);
  if (!restoInformado || !bloco) return true;
  return restoInformado === bloco || restoInformado.endsWith(bloco);
}

export interface ContextoServicos {
  db: Db;
  conversaId: number;
  telefone: string;
}

export function criarServicosCobranca(ctx: ContextoServicos): ServicosBot {
  const { db } = ctx;

  async function devedoresPorIds(ids: number[]) {
    if (ids.length === 0) return [];
    return db.select().from(devedores).where(inArray(devedores.id, ids));
  }

  async function listarDebitos(devedorIds: number[]): Promise<DebitoBot[]> {
    if (devedorIds.length === 0) return [];
    const devs = await devedoresPorIds(devedorIds);
    const unidadePorDevedor = new Map(devs.map((d) => [d.id, rotuloUnidade(d)]));
    const linhas = await db
      .select()
      .from(cobrancas)
      .where(and(inArray(cobrancas.devedorId, devedorIds), inArray(cobrancas.status, [...STATUS_EM_ABERTO])))
      .orderBy(cobrancas.dueDate)
      .limit(100);
    const boletos = await boletosDasCobrancas(db, linhas.map((c) => c.id));
    return linhas.map((c) => {
      const b = boletos.get(c.id);
      return {
        cobrancaId: c.id,
        devedorId: c.devedorId,
        descricao: descricaoCobranca(c),
        unidade: devedorIds.length > 1 ? unidadePorDevedor.get(c.devedorId) ?? "" : "",
        valorCentavos: Number(c.amount ?? 0),
        vencimento: c.dueDate ? new Date(c.dueDate) : null,
        situacaoBoleto: b ? SITUACAO_BOLETO_LABEL[b.situacao].replace(/^Boleto /, "").replace(/^Sem boleto emitido$/, "não emitido") : "",
      };
    });
  }

  return {
    async identificarPorTelefone() {
      const variantes = variantesTelefone(ctx.telefone);
      if (variantes.length === 0 || variantes[0].includes("@")) return [];
      // Os 8 últimos dígitos são iguais com ou sem o nono dígito; a conferência fina é feita abaixo.
      const final8 = variantes[0].slice(-8);
      const candidatos = await db
        .select({ id: devedores.id, nome: devedores.name, phone: devedores.phone, phone2: devedores.phone2 })
        .from(devedores)
        .where(
          or(
            sql`RIGHT(REGEXP_REPLACE(${devedores.phone}, '[^0-9]', ''), 8) = ${final8}`,
            sql`RIGHT(REGEXP_REPLACE(${devedores.phone2}, '[^0-9]', ''), 8) = ${final8}`,
          ),
        )
        .limit(200);
      return candidatos
        .filter((d) => telefoneConfere(d.phone, variantes) || telefoneConfere(d.phone2, variantes))
        .slice(0, 10)
        .map((d) => ({ id: d.id, nome: d.nome }));
    },

    async identificarPorCpf(cpf: string) {
      const digits = somenteDigitos(cpf);
      if (digits.length !== 11 && digits.length !== 14) return [];
      const candidatos = await db
        .select({ id: devedores.id, nome: devedores.name, cpfCnpj: devedores.cpfCnpj })
        .from(devedores)
        .where(sql`REGEXP_REPLACE(${devedores.cpfCnpj}, '[^0-9]', '') = ${digits}`)
        .limit(50);
      // Todas as unidades do mesmo titular
      return candidatos
        .filter((d) => somenteDigitos(d.cpfCnpj ?? "") === digits)
        .slice(0, 10)
        .map((d) => ({ id: d.id, nome: d.nome }));
    },

    async identificarPorCpfUnidade(cpf: string, unidade: string) {
      const digits = somenteDigitos(cpf);
      if (digits.length !== 11 && digits.length !== 14) return [];
      const candidatos = await db
        .select({ id: devedores.id, nome: devedores.name, cpfCnpj: devedores.cpfCnpj, unitNumber: devedores.unitNumber, bloco: devedores.bloco })
        .from(devedores)
        .where(sql`REGEXP_REPLACE(${devedores.cpfCnpj}, '[^0-9]', '') = ${digits}`)
        .limit(50);
      const mesmoCpf = candidatos.filter((d) => somenteDigitos(d.cpfCnpj ?? "") === digits);
      // Basta acertar uma unidade: o titular passa a ver todas as unidades do mesmo CPF.
      if (!mesmoCpf.some((d) => unidadeConfere(unidade, d))) return [];
      return mesmoCpf.slice(0, 10).map((d) => ({ id: d.id, nome: d.nome }));
    },

    listarDebitos,

    async segundaVia(devedorIds: number[]): Promise<SegundaViaBot> {
      const debitos = await listarDebitos(devedorIds);
      if (debitos.length === 0) return { mensagens: [], semBoleto: [] };
      const boletos = await boletosDasCobrancas(db, debitos.map((d) => d.cobrancaId));
      const mensagens: string[] = [];
      const porCobranca: Array<{ cobrancaId: number; mensagem: string }> = [];
      const semBoleto: DebitoBot[] = [];
      const boletosBot: BoletoBot[] = [];
      for (const d of debitos) {
        const b = boletos.get(d.cobrancaId);
        const url = urlSegura(b?.boletoUrl);
        const podePagar = b && b.situacao === "emitido" && (url || b.linhaDigitavel || b.pixCopiaCola);
        if (!podePagar) {
          semBoleto.push(d);
          continue;
        }
        const titulo = `*${d.descricao}*${d.unidade ? ` (${d.unidade})` : ""}`;
        const partes = [`${titulo} — ${formatarMoeda(d.valorCentavos)} — venc. ${formatarData(d.vencimento)}`];
        if (url) partes.push(`Boleto: ${url}`);
        if (b!.linhaDigitavel) partes.push(`Linha digitável:\n${b!.linhaDigitavel}`);
        if (b!.pixCopiaCola) partes.push(`Pix copia e cola:\n${b!.pixCopiaCola}`);
        mensagens.push(partes.join("\n"));
        porCobranca.push({ cobrancaId: d.cobrancaId, mensagem: partes.join("\n") });
        boletosBot.push({
          cobrancaId: d.cobrancaId,
          resumo: `${titulo}\nValor: ${formatarMoeda(d.valorCentavos)}\nVencimento: ${formatarData(d.vencimento)}`,
          url,
          linhaDigitavel: b!.linhaDigitavel,
          pixCopiaCola: b!.pixCopiaCola,
          textoCompleto: partes.join("\n"),
        });
        if (mensagens.length >= 10) break;
      }
      return { mensagens, porCobranca, boletos: boletosBot, semBoleto };
    },

    async criarTarefa({ devedorIds, titulo, descricao, urgente }) {
      const devs = await devedoresPorIds(devedorIds);
      const principal = devs[0];
      if (!principal) return { id: null };
      const unidades = devs.map((d) => rotuloUnidade(d)).filter(Boolean).join(", ");
      const prazo = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
      const [r] = await db.insert(tarefasCobranca).values({
        condominioId: principal.condominioId,
        devedorId: principal.id,
        titulo: titulo.slice(0, 255),
        descricao: [descricao, `Contato pelo WhatsApp: ${ctx.telefone}${unidades ? ` — ${unidades}` : ""}`].join("\n\n"),
        status: "pendente",
        prioridade: urgente ? "urgente" : "normal",
        origem: "manual",
        prazo,
      });
      return { id: Number((r as any).insertId) || null };
    },

    async vincularDevedor(devedorIds: number[]) {
      const principal = devedorIds[0];
      if (!principal) return;
      await db
        .update(whatsappConversas)
        .set({ devedorId: principal })
        .where(and(eq(whatsappConversas.id, ctx.conversaId), sql`${whatsappConversas.devedorId} IS NULL`));
      await db
        .update(atendimentos)
        .set({ devedorId: principal })
        .where(
          and(
            eq(atendimentos.conversaId, ctx.conversaId),
            inArray(atendimentos.status, ["automatico", "aguardando", "transferido", "em_atendimento"]),
            sql`${atendimentos.devedorId} IS NULL`,
          ),
        );
    },
  };
}
