/**
 * Job de execução automática da Régua de Cobrança
 *
 * Este módulo agenda a execução periódica das réguas de cobrança ativas.
 * O job roda a cada hora e processa todas as réguas ativas de todos os condomínios.
 *
 * Para iniciar: chame startReguaJob() no bootstrap do servidor.
 * Para parar: chame stopReguaJob().
 */

import { getDb } from "./db";
import { reguasCobranca } from "../drizzle/schema";
import { asc, desc, eq } from "drizzle-orm";
import { executarRegua, maxEmailsPorExecucao } from "./db-reguas";
import { finalizarExecucaoOperacional, iniciarExecucaoOperacional } from "./operacional";

let jobInterval: ReturnType<typeof setInterval> | null = null;
let isRunning = false;
const emExecucao = new Set<number>();

/**
 * Execução manual (botão "Enviar agora"): roda em segundo plano para não prender a requisição HTTP
 * enquanto os e-mails são enviados com cadência. Retorna false se a régua já estiver rodando neste processo.
 */
export function executarReguaEmSegundoPlano(reguaId: number, condominioId: number | null): boolean {
  if (emExecucao.has(reguaId)) return false;
  emExecucao.add(reguaId);
  void (async () => {
    const execucao = await iniciarExecucaoOperacional({ chave: `regua-cobranca.manual.${reguaId}`, nome: `Execução manual da régua ${reguaId}`, origem: "manual" })
      .catch(() => null);
    try {
      const resultado = await executarRegua(reguaId, { condominioId });
      if (resultado.emExecucao) {
        const msg = `Régua ${reguaId} já estava em execução em outro processo (ex.: execução agendada); nada foi enviado por esta execução manual.`;
        console.log(`[ReguaJob] ${msg}`);
        if (execucao) await finalizarExecucaoOperacional({ ...execucao, status: "alerta", erros: 0, resultado, mensagemErro: msg });
        return;
      }
      console.log(`[ReguaJob] Execução manual da régua ${reguaId}: ${JSON.stringify({ ...resultado, previa: undefined })}`);
      if (execucao) await finalizarExecucaoOperacional({ ...execucao, status: resultado.erros.length ? "alerta" : "sucesso",
        registrosCriados: resultado.disparosRealizados, registrosIgnorados: resultado.disparosIgnorados, erros: resultado.erros.length,
        resultado, mensagemErro: resultado.erros.length ? resultado.erros.map(normalizarErroRegua).join(" | ").slice(0, 4000) : undefined });
    } catch (err) {
      console.error(`[ReguaJob] Falha na execução manual da régua ${reguaId}:`, err);
      if (execucao) await finalizarExecucaoOperacional({ ...execucao, status: "falha", erros: 1, mensagemErro: normalizarErroRegua(err) }).catch(() => {});
    } finally {
      emExecucao.delete(reguaId);
    }
  })();
  return true;
}

/**
 * Janela de envio da execução AGENDADA (horário de Brasília): fora dela nada é enviado e a próxima
 * execução dentro do horário faz o trabalho. Evita e-mail de madrugada (ex.: "seu boleto vence hoje" à 0h).
 * Ajustável por REGUA_HORA_INICIO / REGUA_HORA_FIM (0–24). A execução manual não é afetada.
 */
export function janelaDeEnvio(): { inicio: number; fim: number } {
  const hora = (v: string | undefined, padrao: number) => {
    const n = Number(v);
    return v !== undefined && v !== "" && Number.isInteger(n) && n >= 0 && n <= 24 ? n : padrao;
  };
  const inicio = hora(process.env.REGUA_HORA_INICIO, 8);
  const fim = hora(process.env.REGUA_HORA_FIM, 20);
  return inicio < fim ? { inicio, fim } : { inicio: 8, fim: 20 };
}

export function horaEmBrasilia(agora = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: "America/Sao_Paulo" }).format(agora));
}

export function dentroDaJanelaDeEnvio(agora = new Date()): boolean {
  const { inicio, fim } = janelaDeEnvio();
  const h = horaEmBrasilia(agora);
  return h >= inicio && h < fim;
}

export function normalizarErroRegua(erro: unknown): string {
  const texto = erro instanceof Error ? erro.message : String(erro);
  return texto.replace(/\s+/g, " ").trim().slice(0, 1_000);
}

/**
 * Executa todas as réguas ativas de todos os condomínios.
 * Chamado periodicamente pelo job agendado.
 */
export async function executarTodasReguas(opcoes: { agora?: Date; ignorarJanela?: boolean } = {}): Promise<{
  totalReguas: number;
  totalDisparos: number;
  totalIgnorados: number;
  erros: string[];
  foraDoHorario?: boolean;
}> {
  if (!opcoes.ignorarJanela && !dentroDaJanelaDeEnvio(opcoes.agora)) {
    const { inicio, fim } = janelaDeEnvio();
    console.log(`[ReguaJob] Fora do horário de envio (${inicio}h às ${fim}h, Brasília): nada enviado nesta execução.`);
    return { totalReguas: 0, totalDisparos: 0, totalIgnorados: 0, erros: [], foraDoHorario: true };
  }
  if (isRunning) {
    console.log("[ReguaJob] Execução anterior ainda em andamento, pulando...");
    return { totalReguas: 0, totalDisparos: 0, totalIgnorados: 0, erros: [] };
  }

  isRunning = true;
  const erros: string[] = [];
  const detalhesReguas: Array<{ reguaId: number; nome: string; disparos: number; ignorados: number; emailsEnviados?: number; emailsComErro?: number;
    semEmail?: number; adiados?: number; erros: string[] }> = [];
  // Limite de e-mails por execução, compartilhado entre réguas (o restante sai na próxima hora)
  const orcamentoEmails = { restante: maxEmailsPorExecucao() };
  let totalDisparos = 0;
  let totalIgnorados = 0;
  let totalReguas = 0;
  const execucao = await iniciarExecucaoOperacional({
    chave: "regua-cobranca.executar-todas",
    nome: "Execução da Régua de Cobrança",
    origem: "agendada",
  });

  try {
    const db = await getDb();
    if (!db) {
      console.warn("[ReguaJob] Banco de dados não disponível.");
      erros.push("Banco de dados não disponível");
      return { totalReguas: 0, totalDisparos: 0, totalIgnorados: 0, erros };
    }

    // Buscar todas as réguas ativas
    const reguas = await db
      .select()
      .from(reguasCobranca)
      .where(eq(reguasCobranca.ativa, 1))
      .orderBy(desc(reguasCobranca.prioridade), asc(reguasCobranca.id));

    totalReguas = reguas.length;
    console.log(`[ReguaJob] Iniciando execução de ${totalReguas} régua(s) ativa(s)...`);

    for (const regua of reguas) {
      try {
        if (emExecucao.has(regua.id)) { console.log(`[ReguaJob] Régua ${regua.id} já em execução manual, pulando.`); continue; }
        emExecucao.add(regua.id);
        const resultado = await executarRegua(regua.id, { orcamentoEmails }).finally(() => emExecucao.delete(regua.id));
        if (resultado.emExecucao) { console.log(`[ReguaJob] Régua ${regua.id} já em execução em outro processo, pulando.`); continue; }
        totalDisparos += resultado.disparosRealizados;
        totalIgnorados += resultado.disparosIgnorados;
        const errosRegua = resultado.erros.map(normalizarErroRegua);
        detalhesReguas.push({
          reguaId: regua.id,
          nome: regua.nome,
          disparos: resultado.disparosRealizados,
          ignorados: resultado.disparosIgnorados,
          emailsEnviados: resultado.emailsEnviados,
          emailsComErro: resultado.emailsComErro,
          semEmail: resultado.semEmail,
          adiados: resultado.adiados,
          erros: errosRegua,
        });
        if (resultado.erros.length > 0) {
          erros.push(...errosRegua.map(e => `[Régua ${regua.id}] ${e}`));
        }
        if (resultado.disparosRealizados > 0) {
          console.log(`[ReguaJob] Régua "${regua.nome}" (id=${regua.id}): ${resultado.disparosRealizados} disparo(s).`);
        }
      } catch (err) {
        const erroNormalizado = normalizarErroRegua(err);
        const msg = `Erro ao executar régua ${regua.id} (${regua.nome}): ${erroNormalizado}`;
        erros.push(msg);
        detalhesReguas.push({ reguaId: regua.id, nome: regua.nome, disparos: 0, ignorados: 0, erros: [erroNormalizado] });
        console.error(`[ReguaJob] ${msg}`);
      }
    }

    console.log(`[ReguaJob] Concluído: ${totalDisparos} disparo(s), ${totalIgnorados} ignorado(s), ${erros.length} erro(s).`);
  } catch (err) {
    const msg = `Erro geral no job de régua: ${normalizarErroRegua(err)}`;
    erros.push(msg);
    console.error(`[ReguaJob] ${msg}`);
  } finally {
    await finalizarExecucaoOperacional({
      ...execucao,
      status: erros.length > 0 ? "alerta" : "sucesso",
      registrosProcessados: totalReguas,
      registrosCriados: totalDisparos,
      registrosIgnorados: totalIgnorados,
      erros: erros.length,
      resultado: { totalReguas, totalDisparos, totalIgnorados, detalhesReguas },
      mensagemErro: erros.length > 0 ? erros.join(" | ") : undefined,
    });
    isRunning = false;
  }

  return { totalReguas, totalDisparos, totalIgnorados, erros };
}

/**
 * Inicia o job agendado de execução da régua de cobrança.
 * Por padrão, executa a cada 1 hora.
 *
 * @param intervalMs Intervalo em milissegundos (padrão: 3600000 = 1 hora)
 */
export function startReguaJob(intervalMs = 60 * 60 * 1000): void {
  if (jobInterval) {
    console.log("[ReguaJob] Job já está em execução.");
    return;
  }

  console.log(`[ReguaJob] Iniciando job com intervalo de ${intervalMs / 1000}s...`);

  // Executar imediatamente na inicialização (com delay de 30s para o servidor estar pronto)
  setTimeout(() => {
    executarTodasReguas().catch(err => console.error("[ReguaJob] Erro na execução inicial:", err));
  }, 30_000);

  // Agendar execuções periódicas
  jobInterval = setInterval(() => {
    executarTodasReguas().catch(err => console.error("[ReguaJob] Erro na execução periódica:", err));
  }, intervalMs);

  console.log("[ReguaJob] Job iniciado com sucesso.");
}

/**
 * Para o job agendado.
 */
export function stopReguaJob(): void {
  if (jobInterval) {
    clearInterval(jobInterval);
    jobInterval = null;
    console.log("[ReguaJob] Job parado.");
  }
}
