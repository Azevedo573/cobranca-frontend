import { getDb } from "./db";
import { reguasCobranca, reguaPosicoes, reguaDisparos, cobrancas, devedores, tentativasCobranca, condominios } from "../drizzle/schema";
import { eq, and, desc, inArray, isNotNull, isNull, gte } from "drizzle-orm";
import {
  boletoPermiteDisparo, chaveGrupoEnvio, condominiosDaRegua, exigeBoletoDaRegua, dentroDaFaixa, destinatariosDoDevedor, diasBloqueioContato, diasDeAtraso, estadoDisparos,
  faixaDiasDaRegua, montarEmailRegua, planejarCobranca, renderizarTexto, statusAlvoDaRegua, STATUS_CONCLUIDOS,
  type DadosMensagem, type PosicaoMotor,
} from "./regua-motor";
import { boletosDasCobrancas, type BoletoDaCobranca } from "./regua-boletos";

type TipoCobrancaRegua = "todos" | "condominio" | "salao_jogos" | "churrasqueira" | "cota_extra" | "multa" | "outros";
type TipoAcao = "whatsapp" | "email" | "sms" | "carta" | "ligacao" | "notificacao_interna";

// ===== RÉGUAS =====

export async function listReguasGlobal() {
  const db = await getDb();
  if (!db) return null as any;
  const reguas = await db
    .select()
    .from(reguasCobranca)
    .orderBy(desc(reguasCobranca.createdAt));

  const result = await Promise.all(
    reguas.map(async (regua) => {
      const posicoes = await db
        .select()
        .from(reguaPosicoes)
        .where(eq(reguaPosicoes.reguaId, regua.id))
        .orderBy(reguaPosicoes.diasInadimplencia);
      return { ...regua, posicoes };
    })
  );

  return result;
}

export async function listReguasByCondominio(condominioId: number) {
  const db = await getDb();
  if (!db) return null as any;
  const reguas = await db
    .select()
    .from(reguasCobranca)
    .where(eq(reguasCobranca.condominioId, condominioId))
    .orderBy(desc(reguasCobranca.createdAt));

  const result = await Promise.all(
    reguas.map(async (regua) => {
      const posicoes = await db
        .select()
        .from(reguaPosicoes)
        .where(eq(reguaPosicoes.reguaId, regua.id))
        .orderBy(reguaPosicoes.diasInadimplencia);
      return { ...regua, posicoes };
    })
  );

  return result;
}

export async function getReguaById(id: number) {
  const db = await getDb();
  if (!db) return null as any;
  const [regua] = await db
    .select()
    .from(reguasCobranca)
    .where(eq(reguasCobranca.id, id))
    .limit(1);

  if (!regua) return null;

  const posicoes = await db
    .select()
    .from(reguaPosicoes)
    .where(eq(reguaPosicoes.reguaId, id))
    .orderBy(reguaPosicoes.diasInadimplencia);

  return { ...regua, posicoes };
}

export async function createRegua(data: {
  condominioId?: number | null;
  nome: string;
  descricao?: string;
  tipoCobranca?: TipoCobrancaRegua;
  ativa?: number;
  abrangenciaCondominio?: "todos" | "selecionados";
  condominiosSelecionados?: string | null;
  abrangenciaCategoria?: "todos" | "padrao" | "ajuizada";
  finalidades?: string | null;
  criterios?: string | null;
  regrasBloqueio?: string | null;
  prioridade?: number;
  intervaloMinimoContatos?: number;
}) {
  const db = await getDb();
  if (!db) return null as any;
  const [result] = await db.insert(reguasCobranca).values({
    condominioId: data.condominioId ?? null,
    nome: data.nome,
    descricao: data.descricao,
    tipoCobranca: data.tipoCobranca ?? "todos",
    ativa: data.ativa ?? 1,
    abrangenciaCondominio: data.abrangenciaCondominio ?? "todos",
    condominiosSelecionados: data.condominiosSelecionados ?? null,
    abrangenciaCategoria: data.abrangenciaCategoria ?? "todos",
    finalidades: data.finalidades ?? null,
    criterios: data.criterios ?? null,
    regrasBloqueio: data.regrasBloqueio ?? null,
    prioridade: data.prioridade ?? 0,
    intervaloMinimoContatos: data.intervaloMinimoContatos ?? 0,
  });
  return result.insertId;
}

export async function updateRegua(id: number, data: {
  nome?: string;
  descricao?: string;
  tipoCobranca?: TipoCobrancaRegua;
  ativa?: number;
  abrangenciaCondominio?: "todos" | "selecionados";
  condominiosSelecionados?: string | null;
  abrangenciaCategoria?: "todos" | "padrao" | "ajuizada";
  finalidades?: string | null;
  criterios?: string | null;
  regrasBloqueio?: string | null;
  prioridade?: number;
  intervaloMinimoContatos?: number;
}) {
  const db = await getDb();
  if (!db) return null as any;
  await db.update(reguasCobranca).set(data).where(eq(reguasCobranca.id, id));
}

export async function deleteRegua(id: number) {
  const db = await getDb();
  if (!db) return null as any;
  const posicoes = await db
    .select({ id: reguaPosicoes.id })
    .from(reguaPosicoes)
    .where(eq(reguaPosicoes.reguaId, id));

  if (posicoes.length > 0) {
    const posicaoIds = posicoes.map((p) => p.id);
    await db.delete(reguaDisparos).where(inArray(reguaDisparos.posicaoId, posicaoIds));
    await db.delete(reguaPosicoes).where(eq(reguaPosicoes.reguaId, id));
  }
  await db.delete(reguasCobranca).where(eq(reguasCobranca.id, id));
}

// ===== POSIÇÕES =====

export async function createPosicao(data: {
  reguaId: number;
  diasInadimplencia: number;
  tipoAcao: TipoAcao;
  titulo: string;
  template?: string;
  ordem?: number;
  ativa?: number;
  loopAtivo?: number;
  loopAlvoPosicaoId?: number | null;
  loopIntervaloDias?: number;
  loopMaxRepeticoes?: number;
}) {
  const db = await getDb();
  if (!db) return null as any;
  const [result] = await db.insert(reguaPosicoes).values({
    reguaId: data.reguaId,
    diasInadimplencia: data.diasInadimplencia,
    tipoAcao: data.tipoAcao,
    titulo: data.titulo,
    template: data.template,
    ordem: data.ordem ?? 0,
    ativa: data.ativa ?? 1,
    loopAtivo: data.loopAtivo ?? 0,
    loopAlvoPosicaoId: data.loopAlvoPosicaoId ?? null,
    loopIntervaloDias: data.loopIntervaloDias ?? 7,
    loopMaxRepeticoes: data.loopMaxRepeticoes ?? 3,
  });
  return result.insertId;
}

export async function updatePosicao(id: number, data: {
  diasInadimplencia?: number;
  tipoAcao?: TipoAcao;
  titulo?: string;
  template?: string;
  ordem?: number;
  ativa?: number;
  loopAtivo?: number;
  loopAlvoPosicaoId?: number | null;
  loopIntervaloDias?: number;
  loopMaxRepeticoes?: number;
}) {
  const db = await getDb();
  if (!db) return null as any;
  await db.update(reguaPosicoes).set(data).where(eq(reguaPosicoes.id, id));
}

export async function deletePosicao(id: number) {
  const db = await getDb();
  if (!db) return null as any;
  await db.delete(reguaDisparos).where(eq(reguaDisparos.posicaoId, id));
  await db.delete(reguaPosicoes).where(eq(reguaPosicoes.id, id));
}

// ===== ENGINE DE EXECUÇÃO =====

export type OrcamentoEmails = { restante: number };
export type OpcoesExecucao = {
  /** Não envia nem grava nada: só calcula o que seria disparado. */
  simular?: boolean;
  /** Limite de e-mails compartilhado entre réguas na mesma execução. */
  orcamentoEmails?: OrcamentoEmails;
  /** Pausa entre e-mails (ms), para respeitar o limite de envio do Microsoft 365. */
  intervaloEmailMs?: number;
  /** Sobrescreve o condomínio da régua (execução manual filtrada). */
  condominioId?: number | null;
};
export type PreviaDisparo = {
  devedorId: number; devedorNome: string; condominio: string; etapa: string; diasEtapa: number; canal: string;
  destinatarios: string[]; quantidadeDebitos: number; valorTotal: number; situacao: "enviar" | "sem_email" | "bloqueado_contato" | "adiado";
  /** Situação do boleto de cada débito da mensagem (emitido, expirado, sem_boleto). */
  boletos?: string[];
};
export type ResultadoExecucaoRegua = {
  disparosRealizados: number; disparosIgnorados: number; erros: string[];
  emailsEnviados: number; emailsComErro: number; semEmail: number; bloqueadosContato: number; adiados: number;
  /** Cobranças que alcançaram uma etapa mas ficaram de fora porque a régua exige boleto emitido e não há boleto. */
  semBoletoEmitido: number;
  /** Cobranças retiradas porque o boleto foi pago ou cancelado (inclusive pago entre a leitura e o envio). */
  boletoPagoOuCancelado: number;
  previa?: PreviaDisparo[];
  /** true quando outra execução (outro processo) já estava rodando esta régua: nada foi feito. */
  emExecucao?: boolean;
};

const LIMITE_PREVIA = 500;
export const intervaloEmailPadrao = () => Math.max(0, Number(process.env.EMAIL_REGUA_INTERVALO_MS ?? 2500) || 0);
export const maxEmailsPorExecucao = () => Math.max(1, Number(process.env.EMAIL_REGUA_MAX_POR_EXECUCAO ?? 300) || 300);
const pausa = (ms: number) => new Promise(r => setTimeout(r, ms));

/**
 * Trava por régua no próprio MySQL (GET_LOCK), válida entre processos: o botão manual roda no
 * processo web (PM2) e a execução agendada roda no timer do systemd. Sem ela, as duas podem ler o
 * mesmo estado e enviar o mesmo e-mail. A trava pertence à conexão: se o processo cair, o MySQL a libera.
 * Retorna null, sem executar fn, quando outra execução já detém a trava.
 */
async function comTravaRegua<T>(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, reguaId: number, fn: () => Promise<T>): Promise<T | null> {
  return comTravaMysql(db, `regua-cobranca:${reguaId}`, fn);
}

async function comTravaMysql<T>(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, nome: string, fn: () => Promise<T>): Promise<T | null> {
  const cliente: any = (db as any).$client;
  const pool = typeof cliente?.promise === "function" ? cliente.promise() : cliente;
  const conn = await pool.getConnection();
  try {
    const [linhas] = await conn.query("SELECT GET_LOCK(?, 0) AS ok", [nome]);
    if (Number((linhas as Array<{ ok: unknown }>)[0]?.ok) !== 1) return null;
    try { return await fn(); }
    finally { await conn.query("SELECT RELEASE_LOCK(?)", [nome]).catch(() => {}); }
  } finally {
    conn.release();
  }
}

export async function executarRegua(reguaId: number, condominioIdOuOpcoes?: number | null | OpcoesExecucao, opcoesExtra: OpcoesExecucao = {}): Promise<ResultadoExecucaoRegua> {
  const opcoes: OpcoesExecucao = typeof condominioIdOuOpcoes === "object" && condominioIdOuOpcoes !== null
    ? condominioIdOuOpcoes : { ...opcoesExtra, condominioId: condominioIdOuOpcoes ?? opcoesExtra.condominioId };
  if (opcoes.simular) return executarReguaSemTrava(reguaId, opcoes);
  const db = await getDb();
  if (!db) return executarReguaSemTrava(reguaId, opcoes);
  const resultado = await comTravaRegua(db, reguaId, () => executarReguaSemTrava(reguaId, opcoes));
  return resultado ?? { disparosRealizados: 0, disparosIgnorados: 0, erros: [], emailsEnviados: 0, emailsComErro: 0, semEmail: 0,
    bloqueadosContato: 0, adiados: 0, semBoletoEmitido: 0, boletoPagoOuCancelado: 0, emExecucao: true };
}

async function executarReguaSemTrava(reguaId: number, opcoes: OpcoesExecucao): Promise<ResultadoExecucaoRegua> {
  const simular = !!opcoes.simular;
  const orcamento = opcoes.orcamentoEmails ?? { restante: maxEmailsPorExecucao() };
  const intervalo = opcoes.intervaloEmailMs ?? intervaloEmailPadrao();
  const r: ResultadoExecucaoRegua = { disparosRealizados: 0, disparosIgnorados: 0, erros: [], emailsEnviados: 0, emailsComErro: 0,
    semEmail: 0, bloqueadosContato: 0, adiados: 0, semBoletoEmitido: 0, boletoPagoOuCancelado: 0, ...(simular ? { previa: [] } : {}) };
  const db = await getDb();
  if (!db) return { ...r, erros: ["DB não disponível"] };
  const regua = await getReguaById(reguaId);
  // A prévia (simular) também vale para régua desativada: o escritório confere antes de ativar.
  if (!regua || (!regua.ativa && !simular)) return { ...r, erros: ["Régua não encontrada ou inativa"] };

  const posicoes: PosicaoMotor[] = regua.posicoes.filter((p: { ativa: number | null }) => p.ativa);
  if (posicoes.length === 0) return { ...r, erros: ["Nenhuma posição ativa na régua"] };

  const condominiosAlvo = opcoes.condominioId ? [opcoes.condominioId] : condominiosDaRegua(regua);
  if (condominiosAlvo && condominiosAlvo.length === 0) return { ...r, erros: ["Régua sem condomínios selecionados"] };
  const statusAlvo = statusAlvoDaRegua(regua.abrangenciaCategoria);
  const faixa = faixaDiasDaRegua(regua.criterios);
  const exigeBoleto = exigeBoletoDaRegua(regua.criterios);

  const filtros = [inArray(cobrancas.status, statusAlvo), isNotNull(cobrancas.dueDate)];
  if (condominiosAlvo) filtros.push(inArray(cobrancas.condominioId, condominiosAlvo));
  const candidatas = await db.select({
    id: cobrancas.id, devedorId: cobrancas.devedorId, condominioId: cobrancas.condominioId, amount: cobrancas.amount,
    dueDate: cobrancas.dueDate, tipoCobranca: cobrancas.tipoCobranca, monthReference: cobrancas.monthReference, description: cobrancas.description,
  }).from(cobrancas).where(and(...filtros));
  const cobrancasAlvo = regua.tipoCobranca === "todos" ? candidatas : candidatas.filter(c => c.tipoCobranca === regua.tipoCobranca);
  if (cobrancasAlvo.length === 0) {
    if (!simular) await db.update(reguasCobranca).set({ ultimaExecucao: new Date() }).where(eq(reguasCobranca.id, reguaId));
    return r;
  }

  // Status do boleto de cada cobrança: pago/cancelado param a régua; "exige boleto" pede boleto emitido.
  const boletos = await boletosDasCobrancas(db, cobrancasAlvo.map(c => c.id));
  const devedorIds = Array.from(new Set(cobrancasAlvo.map(c => c.devedorId)));
  const devedoresMap = new Map((await db.select({ id: devedores.id, name: devedores.name, cpfCnpj: devedores.cpfCnpj,
    unitNumber: devedores.unitNumber, bloco: devedores.bloco, email: devedores.email, email2: devedores.email2, phone: devedores.phone })
    .from(devedores).where(inArray(devedores.id, devedorIds))).map(d => [d.id, d]));
  const condIds = Array.from(new Set(cobrancasAlvo.map(c => c.condominioId)));
  const condNomes = new Map((await db.select({ id: condominios.id, name: condominios.name }).from(condominios)
    .where(inArray(condominios.id, condIds))).map(c => [c.id, c.name ?? `Condomínio #${c.id}`]));

  // Bloqueio por contato recente (qualquer canal, inclusive etapas anteriores desta régua)
  const diasBloqueio = diasBloqueioContato(regua);
  const bloqueados = new Set<number>();
  if (diasBloqueio > 0) {
    const desde = new Date(Date.now() - diasBloqueio * 86_400_000);
    const recentes = await db.select({ devedorId: tentativasCobranca.devedorId }).from(tentativasCobranca)
      .where(and(inArray(tentativasCobranca.devedorId, devedorIds), gte(tentativasCobranca.attemptDate, desde)));
    recentes.forEach(t => bloqueados.add(t.devedorId));
  }

  const estado = estadoDisparos(await db.select({ posicaoId: reguaDisparos.posicaoId, cobrancaId: reguaDisparos.cobrancaId, status: reguaDisparos.status })
    .from(reguaDisparos).where(eq(reguaDisparos.reguaId, reguaId)));

  // Cada item guarda a própria etapa: no e-mail, um devedor recebe UMA mensagem com a etapa mais avançada
  // entre seus débitos, e cada cobrança registra a etapa que ela própria alcançou.
  type Item = { cobranca: (typeof cobrancasAlvo)[number]; dias: number; posicao: PosicaoMotor };
  const grupos = new Map<string, { posicao: PosicaoMotor; devedorId: number; itens: Item[] }>();
  const superadas: Array<{ posicao: PosicaoMotor; item: Item }> = [];
  const devedoresAdiadosContato = new Set<number>();
  for (const cobranca of cobrancasAlvo) {
    const dias = diasDeAtraso(cobranca.dueDate!);
    if (!dentroDaFaixa(dias, faixa) || !devedoresMap.has(cobranca.devedorId)) continue;
    const plano = planejarCobranca(posicoes, dias, cobranca.id, estado);
    if (!plano.disparar) { r.disparosIgnorados++; continue; }
    const boleto = boletos.get(cobranca.id);
    const permitido = boletoPermiteDisparo(boleto?.situacao ?? "sem_boleto", exigeBoleto);
    if (!permitido.ok) { // nada é gravado: se o boleto for emitido depois, a etapa ainda pode sair
      if (permitido.motivo === "sem_boleto") r.semBoletoEmitido++; else r.boletoPagoOuCancelado++;
      continue;
    }
    if (bloqueados.has(cobranca.devedorId)) { devedoresAdiadosContato.add(cobranca.devedorId); continue; } // tenta de novo quando o intervalo passar
    const item: Item = { cobranca, dias, posicao: plano.disparar };
    plano.superadas.forEach(posicao => superadas.push({ posicao, item: { ...item, posicao } }));
    const k = chaveGrupoEnvio(cobranca.devedorId, plano.disparar, dias);
    const g = grupos.get(k) ?? { posicao: plano.disparar, devedorId: cobranca.devedorId, itens: [] };
    if (plano.disparar.diasInadimplencia > g.posicao.diasInadimplencia) g.posicao = plano.disparar;
    g.itens.push(item);
    grupos.set(k, g);
  }
  r.bloqueadosContato = devedoresAdiadosContato.size;

  const dadosMensagem = (devedorId: number, itens: Item[]): DadosMensagem => {
    const d = devedoresMap.get(devedorId)!;
    return {
      nome: d.name ?? `${d.bloco ? d.bloco + " - " : ""}Unidade ${d.unitNumber}`, cpfCnpj: d.cpfCnpj, unidade: d.unitNumber, bloco: d.bloco,
      condominio: condNomes.get(itens[0].cobranca.condominioId) ?? "Condomínio",
      debitos: itens.map(i => {
        const b = boletos.get(i.cobranca.id);
        return { valor: i.cobranca.amount, vencimento: i.cobranca.dueDate, referencia: i.cobranca.monthReference || i.cobranca.description, diasAtraso: i.dias,
          boletoUrl: b?.boletoUrl ?? null, linhaDigitavel: b?.linhaDigitavel ?? null, pixCopiaCola: b?.pixCopiaCola ?? null };
      }),
    };
  };
  const previa = (g: { posicao: PosicaoMotor; devedorId: number; itens: Item[] }, situacao: PreviaDisparo["situacao"], destinatarios: string[] = []) => {
    if (!r.previa || r.previa.length >= LIMITE_PREVIA) return;
    const dm = dadosMensagem(g.devedorId, g.itens);
    r.previa.push({ devedorId: g.devedorId, devedorNome: dm.nome, condominio: dm.condominio, etapa: renderizarTexto(g.posicao.titulo, dm), diasEtapa: g.posicao.diasInadimplencia,
      canal: g.posicao.tipoAcao, destinatarios, quantidadeDebitos: g.itens.length, valorTotal: dm.debitos.reduce((s, x) => s + x.valor, 0), situacao,
      boletos: g.itens.map(i => boletos.get(i.cobranca.id)?.situacao ?? "sem_boleto") });
  };

  const registrar = async (posicao: PosicaoMotor, item: Item, status: "pendente" | "enviado" | "erro" | "ignorado", mensagem: string | null, tentativaId: number | null = null) => {
    await db.insert(reguaDisparos).values({
      reguaId, posicaoId: posicao.id, cobrancaId: item.cobranca.id, devedorId: item.cobranca.devedorId, condominioId: item.cobranca.condominioId,
      diasInadimplencia: item.dias, tipoAcao: posicao.tipoAcao, mensagemGerada: mensagem, status, tentativaId, dataDisparo: new Date(),
    });
  };
  const tentativa = async (item: Item, contactType: "telefone" | "email" | "whatsapp", nota: string) => {
    const [res] = await db.insert(tentativasCobranca).values({
      cobrancaId: item.cobranca.id, devedorId: item.cobranca.devedorId, condominioId: item.cobranca.condominioId, userId: 1,
      contactType, notes: nota.slice(0, 60_000), result: "outro", attemptDate: new Date(),
    });
    return Number(res.insertId) || null;
  };

  // Etapas superadas: registradas como ignoradas para nunca dispararem atrasadas
  if (!simular) {
    for (const s of superadas) {
      try { await registrar(s.posicao, s.item, "ignorado", "Etapa superada: a cobrança já havia alcançado uma etapa posterior quando foi avaliada."); r.disparosIgnorados++; }
      catch (e) { r.erros.push(`Erro ao registrar etapa superada ${s.posicao.id}/${s.item.cobranca.id}: ${String(e)}`); }
    }
  }

  const gruposEmail = Array.from(grupos.values()).filter(g => g.posicao.tipoAcao === "email");
  const { getEmailConfig, enviarEmailMicrosoft365 } = await import("./email-service");
  const emailConfigAtivo = gruposEmail.length ? await getEmailConfig() : null;
  if (gruposEmail.length && !emailConfigAtivo) r.erros.push("Configuração de e-mail (Microsoft 365) não encontrada ou inativa: e-mails da régua não foram enviados.");

  const { whatsappInstancias } = await import("../drizzle/schema");
  const temWhatsapp = Array.from(grupos.values()).some(g => g.posicao.tipoAcao === "whatsapp");
  const [instanciaWhatsApp] = temWhatsapp ? await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.ativo, 1)).limit(1) : [];

  /**
   * Revalida o boleto imediatamente antes de enviar: um pagamento confirmado pelo banco (webhook) ou
   * uma baixa feita enquanto a régua roda tira a cobrança do envio. Atualiza o mapa de boletos.
   */
  const aindaCobraveis = async (itens: Item[]): Promise<Item[]> => {
    const atuais = await boletosDasCobrancas(db, itens.map(i => i.cobranca.id));
    return itens.filter(i => {
      const b: BoletoDaCobranca | undefined = atuais.get(i.cobranca.id);
      const ok = !!b && (statusAlvo as string[]).includes(b.statusCobranca) && boletoPermiteDisparo(b.situacao, exigeBoleto).ok;
      if (b) boletos.set(i.cobranca.id, b);
      if (!ok) { r.boletoPagoOuCancelado++; r.disparosIgnorados++; }
      return ok;
    });
  };

  let primeiroEmail = true;
  for (const g of Array.from(grupos.values())) {
    try {
      if (!simular) {
        g.itens = await aindaCobraveis(g.itens);
        if (!g.itens.length) continue;
        g.posicao = g.itens.reduce((p, i) => (i.posicao.diasInadimplencia > p.diasInadimplencia ? i.posicao : p), g.itens[0].posicao);
      }
      const dm = dadosMensagem(g.devedorId, g.itens);
      if (g.posicao.tipoAcao === "email") {
        const destinatarios = destinatariosDoDevedor(devedoresMap.get(g.devedorId)!);
        if (!destinatarios.length) { r.semEmail++; previa(g, "sem_email"); continue; }
        if (!simular && !emailConfigAtivo) continue;
        if (orcamento.restante <= 0) { r.adiados++; previa(g, "adiado", destinatarios); continue; }
        orcamento.restante--;
        if (simular) { previa(g, "enviar", destinatarios); r.emailsEnviados++; continue; }
        // Outra execução (manual x agendada) pode ter enviado no meio-tempo
        const ja = await db.select({ cobrancaId: reguaDisparos.cobrancaId, posicaoId: reguaDisparos.posicaoId }).from(reguaDisparos).where(and(
          eq(reguaDisparos.reguaId, reguaId), inArray(reguaDisparos.cobrancaId, g.itens.map(i => i.cobranca.id)),
          inArray(reguaDisparos.status, [...STATUS_CONCLUIDOS])));
        const jaSet = new Set(ja.map(j => `${j.posicaoId}-${j.cobrancaId}`));
        const itens = g.itens.filter(i => !jaSet.has(`${i.posicao.id}-${i.cobranca.id}`));
        if (!itens.length) { r.disparosIgnorados += g.itens.length; continue; }
        const email = montarEmailRegua(g.posicao, dadosMensagem(g.devedorId, itens));
        if (!primeiroEmail && intervalo > 0) await pausa(intervalo);
        primeiroEmail = false;
        const envio = await enviarEmailMicrosoft365({
          destinatario: destinatarios[0], destinatariosExtras: destinatarios.slice(1), nomeDestinatario: dm.nome,
          assunto: email.assunto, corpoHtml: email.html, devedorId: g.devedorId, condominioId: itens[0].cobranca.condominioId,
          origem: "regua", reguaId, posicaoId: g.posicao.id,
        });
        const status = envio.sucesso ? "enviado" : "erro";
        if (envio.sucesso) r.emailsEnviados++; else { r.emailsComErro++; r.erros.push(`E-mail para devedor ${g.devedorId} (${g.posicao.titulo}): ${envio.erro ?? "erro desconhecido"}`); }
        const nota = envio.sucesso
          ? `[AUTOMÁTICO - Régua: ${regua.nome}] E-mail "${email.assunto}" enviado para ${destinatarios.join(", ")}.`
          : `[AUTOMÁTICO - Régua: ${regua.nome}] ERRO ao enviar e-mail "${email.assunto}": ${envio.erro ?? "erro desconhecido"}`;
        for (const item of itens) {
          const tId = envio.sucesso ? await tentativa(item, "email", nota) : null;
          await registrar(item.posicao, item, status, envio.sucesso ? email.texto : `[ERRO] ${envio.erro ?? ""}\n\n${email.texto}`, tId);
          r.disparosRealizados++;
        }
        continue;
      }

      if (simular) { previa(g, "enviar"); r.disparosRealizados += g.itens.length; continue; }
      for (const item of g.itens) {
        const mensagem = g.posicao.template ? renderizarTexto(g.posicao.template, dadosMensagem(g.devedorId, [item])) : null;
        let status: "pendente" | "enviado" | "erro" = "pendente";
        let erroEnvio: string | null = null;
        if (g.posicao.tipoAcao === "whatsapp") {
          const telefone = devedoresMap.get(g.devedorId)!.phone;
          if (!telefone) { status = "erro"; erroEnvio = "Devedor sem telefone cadastrado"; }
          else if (!instanciaWhatsApp) { status = "erro"; erroEnvio = "Nenhuma instância WhatsApp ativa configurada"; }
          else {
            try {
              const { enfileirarMensagemWhatsApp } = await import("./job-whatsapp-fila");
              const { formatPhone } = await import("./evolution-service");
              await enfileirarMensagemWhatsApp({ instanciaId: instanciaWhatsApp.id, telefone: formatPhone(telefone), mensagem: mensagem ?? g.posicao.titulo,
                reguaId: regua.id, posicaoId: g.posicao.id, cobrancaId: item.cobranca.id, devedorId: g.devedorId });
              status = "enviado"; // enfileirado: o job da fila envia com cadência
            } catch (e: any) { status = "erro"; erroEnvio = e?.message ?? "Erro ao enfileirar mensagem WhatsApp"; }
          }
        }
        let tId: number | null = null;
        if (g.posicao.tipoAcao === "whatsapp" || g.posicao.tipoAcao === "ligacao") {
          const texto = mensagem ?? g.posicao.titulo;
          tId = await tentativa(item, g.posicao.tipoAcao === "ligacao" ? "telefone" : "whatsapp",
            erroEnvio ? `[AUTOMÁTICO - Régua: ${regua.nome}] ERRO: ${erroEnvio} | ${texto}` : `[AUTOMÁTICO - Régua: ${regua.nome}] ${texto}`);
        }
        await registrar(g.posicao, item, status, mensagem, tId);
        r.disparosRealizados++;
      }
    } catch (err) {
      r.erros.push(`Erro ao disparar etapa ${g.posicao.id} para devedor ${g.devedorId}: ${String(err)}`);
    }
  }

  if (!simular) await db.update(reguasCobranca).set({ ultimaExecucao: new Date() }).where(eq(reguasCobranca.id, reguaId));
  return r;
}

// ===== RÉGUAS PADRÃO (vencimento e atraso do boleto) =====

export type ResultadoReguasPadrao = { criadas: Array<{ id: number; nome: string }>; existentes: Array<{ id: number; nome: string }> };

/**
 * Cria as réguas padrão que ainda não existem (procura pelo nome entre as réguas globais).
 * Idempotente e protegida por trava no MySQL contra cliques/execuções simultâneas.
 * As réguas nascem DESATIVADAS, com e-mail em todas as etapas: nada é enviado até alguém ativar.
 */
export async function criarReguasPadrao(): Promise<ResultadoReguasPadrao> {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível");
  const { REGUAS_PADRAO } = await import("../shared/reguas-padrao");
  const resultado = await comTravaMysql(db, "regua-cobranca:padrao", async () => {
    const r: ResultadoReguasPadrao = { criadas: [], existentes: [] };
    for (const padrao of REGUAS_PADRAO) {
      const [existente] = await db.select({ id: reguasCobranca.id }).from(reguasCobranca)
        .where(and(eq(reguasCobranca.nome, padrao.nome), isNull(reguasCobranca.condominioId))).limit(1);
      if (existente) { r.existentes.push({ id: existente.id, nome: padrao.nome }); continue; }
      const id = await db.transaction(async (tx) => {
        const [res] = await tx.insert(reguasCobranca).values({
          condominioId: null, nome: padrao.nome, descricao: padrao.descricao, tipoCobranca: "todos", ativa: 0,
          abrangenciaCondominio: "todos", abrangenciaCategoria: "padrao", finalidades: JSON.stringify(["debitos_abertos"]),
          criterios: JSON.stringify(padrao.criterios), regrasBloqueio: JSON.stringify(padrao.regrasBloqueio),
          prioridade: padrao.prioridade, intervaloMinimoContatos: 0,
        });
        const reguaId = Number(res.insertId);
        if (!reguaId) throw new Error("Falha ao criar a régua padrão");
        await tx.insert(reguaPosicoes).values(padrao.posicoes.map((p, i) => ({
          reguaId, diasInadimplencia: p.diasInadimplencia, tipoAcao: "email" as const, titulo: p.titulo, template: p.template, ordem: i, ativa: 1,
        })));
        return reguaId;
      });
      r.criadas.push({ id, nome: padrao.nome });
    }
    return r;
  });
  if (!resultado) throw new Error("As réguas padrão já estão sendo criadas por outra solicitação. Aguarde e atualize a página.");
  return resultado;
}

/** Envia um e-mail de teste de uma etapa para um endereço informado, com dados de exemplo. */
export async function enviarTesteEmailEtapa(posicaoId: number, emailDestino: string, enviadoPorId?: number) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível");
  const [posicao] = await db.select().from(reguaPosicoes).where(eq(reguaPosicoes.id, posicaoId)).limit(1);
  if (!posicao) throw new Error("Etapa não encontrada");
  const hoje = new Date();
  const venc = (diasAtras: number) => new Date(hoje.getTime() - diasAtras * 86_400_000);
  const dias = Math.max(posicao.diasInadimplencia, 0);
  const email = montarEmailRegua(posicao, {
    nome: "Fulano de Tal (EXEMPLO)", cpfCnpj: "000.000.000-00", unidade: "101", bloco: "A", condominio: "Condomínio Exemplo",
    debitos: [
      { valor: 85_000, vencimento: venc(dias + 30), referencia: "Taxa condominial (exemplo)", diasAtraso: dias + 30 },
      { valor: 85_000, vencimento: venc(dias), referencia: "Taxa condominial (exemplo)", diasAtraso: dias },
    ],
  });
  const { enviarEmailMicrosoft365 } = await import("./email-service");
  return enviarEmailMicrosoft365({
    destinatario: emailDestino, assunto: `[TESTE] ${email.assunto}`, devedorId: 0, enviadoPorId, origem: "teste", reguaId: posicao.reguaId, posicaoId: posicao.id,
    corpoHtml: `<p style="font-family:Arial;color:#b45309"><strong>E-mail de teste da régua de cobrança — dados fictícios.</strong></p>${email.html}`,
  });
}

// ===== HISTÓRICO DE DISPAROS =====

export async function getDisparosByRegua(reguaId: number, limit = 100) {
  const db = await getDb();
  if (!db) return null as any;
  return db
    .select({
      id: reguaDisparos.id,
      posicaoId: reguaDisparos.posicaoId,
      cobrancaId: reguaDisparos.cobrancaId,
      devedorId: reguaDisparos.devedorId,
      diasInadimplencia: reguaDisparos.diasInadimplencia,
      tipoAcao: reguaDisparos.tipoAcao,
      mensagemGerada: reguaDisparos.mensagemGerada,
      status: reguaDisparos.status,
      dataDisparo: reguaDisparos.dataDisparo,
      devedorNome: devedores.name,
      devedorUnidade: devedores.unitNumber,
      devedorBloco: devedores.bloco,
    })
    .from(reguaDisparos)
    .leftJoin(devedores, eq(reguaDisparos.devedorId, devedores.id))
    .where(eq(reguaDisparos.reguaId, reguaId))
    .orderBy(desc(reguaDisparos.dataDisparo))
    .limit(limit);
}

export async function getDisparosByCondominio(condominioId: number, limit = 200) {
  const db = await getDb();
  if (!db) return null as any;
  return db
    .select({
      id: reguaDisparos.id,
      reguaId: reguaDisparos.reguaId,
      posicaoId: reguaDisparos.posicaoId,
      cobrancaId: reguaDisparos.cobrancaId,
      devedorId: reguaDisparos.devedorId,
      diasInadimplencia: reguaDisparos.diasInadimplencia,
      tipoAcao: reguaDisparos.tipoAcao,
      mensagemGerada: reguaDisparos.mensagemGerada,
      status: reguaDisparos.status,
      dataDisparo: reguaDisparos.dataDisparo,
      devedorNome: devedores.name,
      devedorUnidade: devedores.unitNumber,
      devedorBloco: devedores.bloco,
    })
    .from(reguaDisparos)
    .leftJoin(devedores, eq(reguaDisparos.devedorId, devedores.id))
    .where(eq(reguaDisparos.condominioId, condominioId))
    .orderBy(desc(reguaDisparos.dataDisparo))
    .limit(limit);
}
