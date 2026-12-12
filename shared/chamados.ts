/**
 * Central de Chamados: catálogo de áreas/assuntos, status e regras puras de prazo.
 * Compartilhado entre servidor e cliente (nada aqui acessa banco).
 */
import { feriadosDoAno } from "./dias-uteis";

export const AREAS_CHAMADO = {
  cobranca: {
    label: "Cobrança",
    descricao: "Inadimplência, boletos, acordos e pagamentos",
    assuntos: {
      segunda_via: "2ª via de boleto",
      informar_pagamento: "Informar pagamento",
      duvida_devedor: "Dúvida sobre unidade/devedor",
      acordo: "Acordo",
      novos_inadimplentes: "Enviar novos inadimplentes",
      outro: "Outro assunto de cobrança",
    },
  },
  juridico: {
    label: "Jurídico",
    descricao: "Notificações, assembleias, contratos e ações",
    assuntos: {
      notificacao: "Notificação",
      assembleia: "Assembleia",
      contrato: "Contrato",
      acao_judicial: "Ação judicial",
      consulta: "Consulta / parecer",
      outro: "Outro assunto jurídico",
    },
  },
  administrativo: {
    label: "Administrativo",
    descricao: "Documentos, relatórios, repasses e cadastro",
    assuntos: {
      documentos: "Documentos / relatórios",
      financeiro: "Financeiro / repasses",
      cadastro: "Atualização cadastral",
      outro: "Outro assunto",
    },
  },
} as const;

export type AreaChamado = keyof typeof AREAS_CHAMADO;
export const AREAS_IDS = Object.keys(AREAS_CHAMADO) as AreaChamado[];

export function assuntoValido(area: string, assunto: string): boolean {
  const a = (AREAS_CHAMADO as Record<string, { assuntos: Record<string, string> }>)[area];
  return !!a && Object.prototype.hasOwnProperty.call(a.assuntos, assunto);
}

export function rotuloAssunto(area: string, assunto: string): string {
  const a = (AREAS_CHAMADO as Record<string, { assuntos: Record<string, string> }>)[area];
  return a?.assuntos[assunto] ?? assunto;
}

export const STATUS_CHAMADO = {
  aberto: { label: "Aberto", labelCondominio: "Recebido" },
  em_andamento: { label: "Em andamento", labelCondominio: "Em andamento" },
  aguardando_condominio: { label: "Aguardando condomínio", labelCondominio: "Aguardando sua resposta" },
  resolvido: { label: "Resolvido", labelCondominio: "Resolvido" },
  cancelado: { label: "Cancelado", labelCondominio: "Cancelado" },
} as const;
export type StatusChamado = keyof typeof STATUS_CHAMADO;
export const STATUS_IDS = Object.keys(STATUS_CHAMADO) as StatusChamado[];
export const STATUS_ABERTOS: StatusChamado[] = ["aberto", "em_andamento", "aguardando_condominio"];

export const PRIORIDADES_CHAMADO = { normal: "Normal", urgente: "Urgente" } as const;
export type PrioridadeChamado = keyof typeof PRIORIDADES_CHAMADO;

export const CANAIS_CHAMADO = {
  portal: "Portal",
  whatsapp: "WhatsApp",
  email: "E-mail",
  telefone: "Telefone",
  presencial: "Presencial",
} as const;
export type CanalChamado = keyof typeof CANAIS_CHAMADO;

/** Limites de anexo (também validados no servidor). */
export const ANEXO_MAX_BYTES = 5 * 1024 * 1024;
export const ANEXOS_MAX_POR_ENVIO = 5;

export function formatarProtocolo(id: number, criadoEm: Date): string {
  return `CH-${criadoEm.getUTCFullYear()}-${String(id).padStart(5, "0")}`;
}

// ─── Prazo de primeira resposta ─────────────────────────────────────────────

/** Horário de Brasília (sem horário de verão desde 2019). */
const OFFSET_BRT_MS = 3 * 60 * 60 * 1000;
const HORA_MS = 60 * 60 * 1000;
const DIA_MS = 24 * HORA_MS;
const INICIO_EXPEDIENTE_H = 9;

function diaBrt(ms: number): string {
  return new Date(ms - OFFSET_BRT_MS).toISOString().slice(0, 10);
}

export function ehDiaUtil(ms: number): boolean {
  const local = new Date(ms - OFFSET_BRT_MS);
  const dow = local.getUTCDay();
  if (dow === 0 || dow === 6) return false;
  const dia = diaBrt(ms);
  return !feriadosDoAno(local.getUTCFullYear()).has(dia);
}

/** Próximo início de expediente (09h BRT) a partir de um dia não útil. */
function proximoInicioUtil(ms: number): number {
  const local = new Date(ms - OFFSET_BRT_MS);
  let inicio = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), INICIO_EXPEDIENTE_H) + OFFSET_BRT_MS;
  do inicio += DIA_MS; while (!ehDiaUtil(inicio));
  return inicio;
}

export type ConfigSla = { diasUteisNormal: number; horasUrgente: number };
export const SLA_PADRAO: ConfigSla = { diasUteisNormal: 1, horasUrgente: 4 };

export function lerConfigSla(env: Record<string, string | undefined>): ConfigSla {
  const dias = Number(env.CHAMADOS_SLA_NORMAL_DIAS_UTEIS);
  const horas = Number(env.CHAMADOS_SLA_URGENTE_HORAS);
  return {
    diasUteisNormal: Number.isInteger(dias) && dias >= 1 && dias <= 30 ? dias : SLA_PADRAO.diasUteisNormal,
    horasUrgente: Number.isFinite(horas) && horas >= 1 && horas <= 72 ? horas : SLA_PADRAO.horasUrgente,
  };
}

/**
 * Prazo para a primeira resposta do escritório.
 * - Urgente: N horas corridas.
 * - Normal: N dias úteis (sem sábados, domingos e feriados nacionais/RJ), mesmo horário;
 *   aberto em dia não útil, conta a partir das 09h do próximo dia útil.
 */
export function calcularPrazoResposta(abertura: Date, prioridade: PrioridadeChamado, cfg: ConfigSla = SLA_PADRAO): Date {
  if (prioridade === "urgente") return new Date(abertura.getTime() + cfg.horasUrgente * HORA_MS);
  let ms = abertura.getTime();
  if (!ehDiaUtil(ms)) ms = proximoInicioUtil(ms);
  for (let i = 0; i < cfg.diasUteisNormal; i++) {
    do ms += DIA_MS; while (!ehDiaUtil(ms));
  }
  return new Date(ms);
}

export type SituacaoPrazo = "respondido_no_prazo" | "respondido_fora" | "no_prazo" | "vencendo" | "atrasado" | "encerrado";

export function situacaoPrazo(c: {
  status: string;
  prazoResposta: Date | string | null;
  primeiraRespostaEm: Date | string | null;
}, agora: Date = new Date()): SituacaoPrazo {
  const prazo = c.prazoResposta ? new Date(c.prazoResposta).getTime() : null;
  if (c.primeiraRespostaEm) {
    const resp = new Date(c.primeiraRespostaEm).getTime();
    return prazo == null || resp <= prazo ? "respondido_no_prazo" : "respondido_fora";
  }
  if (c.status === "resolvido" || c.status === "cancelado") return "encerrado";
  if (prazo == null) return "no_prazo";
  const restante = prazo - agora.getTime();
  if (restante < 0) return "atrasado";
  if (restante <= 2 * HORA_MS) return "vencendo";
  return "no_prazo";
}

// ─── Integração com cobrança e jurídico ──────────────────────────────────────

/** Título da tarefa de cobrança criada automaticamente, por assunto do chamado. */
export const TAREFA_COBRANCA_POR_ASSUNTO: Record<string, string> = {
  segunda_via: "Emitir e enviar a 2ª via do boleto",
  informar_pagamento: "Conferir o pagamento informado e dar baixa",
  duvida_devedor: "Responder a dúvida sobre unidade/devedor",
  acordo: "Analisar o pedido de acordo",
  novos_inadimplentes: "Incluir os novos inadimplentes na cobrança",
  outro: "Atender o pedido de cobrança",
};

/** Tipo da demanda jurídica criada a partir do assunto do chamado. */
export const TIPO_DEMANDA_POR_ASSUNTO: Record<string, string> = {
  notificacao: "notificacao",
  assembleia: "assembleia",
  contrato: "contratos",
  acao_judicial: "processo",
  consulta: "parecer",
  outro: "outro",
};

export const TITULO_TAREFA_JURIDICA_INICIAL = "Analisar o pedido do condomínio";

export const STATUS_TAREFA_COBRANCA = {
  pendente: "Pendente",
  em_andamento: "Em andamento",
  concluida: "Concluída",
  cancelada: "Cancelada",
} as const;
export type StatusTarefaCobranca = keyof typeof STATUS_TAREFA_COBRANCA;
export const STATUS_TAREFA_COBRANCA_ABERTOS: StatusTarefaCobranca[] = ["pendente", "em_andamento"];

/** Área que recebe trabalho automático ao abrir um chamado (administrativo fica só na fila). */
export function areaGeraTrabalho(area: string): "cobranca" | "juridico" | null {
  return area === "cobranca" || area === "juridico" ? area : null;
}

export function tituloTarefaCobranca(assunto: string, protocolo: string | null): string {
  const base = TAREFA_COBRANCA_POR_ASSUNTO[assunto] ?? TAREFA_COBRANCA_POR_ASSUNTO.outro;
  return protocolo ? `${base} (${protocolo})` : base;
}
