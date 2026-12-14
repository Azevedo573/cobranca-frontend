/**
 * Tipos e regras dos fluxos do bot de atendimento, usados pelo servidor (motor)
 * e pela tela (editor visual e simulador).
 *
 * O conteúdo de cada nó fica em botNos.conteudo (JSON). A posição do nó no
 * editor visual fica em conteudo.posicao — não precisa de coluna nova.
 */

export type TipoNo =
  | "inicio"
  | "mensagem"
  | "botoes"
  | "lista_opcoes"
  | "transferir"
  | "encerrar"
  | "identificar_devedor"
  | "consultar_debitos"
  | "segunda_via"
  | "pedido_acordo";

export interface Posicao {
  x: number;
  y: number;
}

export type TipoAcaoOpcao =
  | "CONTINUAR_NO"
  | "DIRECIONAR_FILA"
  | "DIRECIONAR_ATENDENTE"
  | "ENCERRAR_ATENDIMENTO"
  | "VOLTAR_MENU"
  | "ENVIAR_MENSAGEM"
  | "CRIAR_TAREFA";

export interface OpcaoLista {
  id: string;
  titulo: string;
  descricao?: string;
  tipoAcao?: TipoAcaoOpcao | null;
  proximoNoId?: number | null;
  filaDestinoId?: number | null;
  atendenteDestinoId?: number | null;
  mensagemEncerramento?: string;
  mensagemPersonalizada?: string;
  /** Título da tarefa criada pela ação CRIAR_TAREFA */
  tituloTarefa?: string;
}

interface Base {
  posicao?: Posicao;
}

export interface ConteudoInicio extends Base {
  tipo: "inicio";
  texto?: string;
  proximoNoId?: number | null;
  /** Como os menus aparecem no WhatsApp: botões de toque (padrão) ou lista numerada */
  estiloMenu?: EstiloMenu;
}
export type EstiloMenu = "botoes" | "numeros";
export interface ConteudoMensagem extends Base {
  tipo: "mensagem";
  texto: string;
  proximoNoId?: number | null;
}
export interface ConteudoBotoes extends Base {
  tipo: "botoes";
  texto: string;
  botoes: Array<{ label: string; proximoNoId: number | null }>;
}
export interface ConteudoListaOpcoes extends Base {
  tipo: "lista_opcoes";
  mensagem: string;
  titulo?: string;
  labelBotao?: string;
  opcoes: OpcaoLista[];
}
export interface ConteudoTransferir extends Base {
  tipo: "transferir";
  mensagem?: string;
  departamentoId?: number | null;
  filaId?: number | null;
}
export interface ConteudoEncerrar extends Base {
  tipo: "encerrar";
  mensagem?: string;
}
export interface ConteudoIdentificar extends Base {
  tipo: "identificar_devedor";
  /** Tenta reconhecer pelo telefone cadastrado antes de pedir CPF (padrão: sim) */
  usarTelefone?: boolean;
  /** Depois do CPF, pede também a unidade para confirmar (padrão: não, basta o CPF) */
  pedirUnidade?: boolean;
  mensagemCpf?: string;
  mensagemUnidade?: string;
  mensagemIdentificado?: string;
  proximoNoId?: number | null;
  /** Para onde ir se não identificar (vazio = transferir para atendente) */
  proximoNoIdFalha?: number | null;
}
export interface ConteudoConsultarDebitos extends Base {
  tipo: "consultar_debitos";
  mensagemSemDebitos?: string;
  proximoNoId?: number | null;
}
export interface ConteudoSegundaVia extends Base {
  tipo: "segunda_via";
  mensagemSemBoleto?: string;
  proximoNoId?: number | null;
}
export interface ConteudoPedidoAcordo extends Base {
  tipo: "pedido_acordo";
  mensagemPergunta?: string;
  mensagemConfirmacao?: string;
  proximoNoId?: number | null;
}

export type ConteudoNo =
  | ConteudoInicio
  | ConteudoMensagem
  | ConteudoBotoes
  | ConteudoListaOpcoes
  | ConteudoTransferir
  | ConteudoEncerrar
  | ConteudoIdentificar
  | ConteudoConsultarDebitos
  | ConteudoSegundaVia
  | ConteudoPedidoAcordo;

export interface NoFluxo {
  id: number;
  tipo: TipoNo | string;
  titulo: string;
  conteudo: ConteudoNo;
  ordem: number;
}

export const TIPOS_NO: TipoNo[] = [
  "inicio",
  "mensagem",
  "lista_opcoes",
  "botoes",
  "identificar_devedor",
  "consultar_debitos",
  "segunda_via",
  "pedido_acordo",
  "transferir",
  "encerrar",
];

export const LABEL_TIPO_NO: Record<TipoNo, string> = {
  inicio: "Início",
  mensagem: "Mensagem",
  botoes: "Botões (legado)",
  lista_opcoes: "Menu de opções",
  transferir: "Transferir para atendente",
  encerrar: "Encerrar",
  identificar_devedor: "Identificar devedor",
  consultar_debitos: "Consultar débitos",
  segunda_via: "Enviar 2ª via",
  pedido_acordo: "Pedido de acordo",
};

export const DESCRICAO_TIPO_NO: Record<TipoNo, string> = {
  inicio: "Ponto de partida. Mensagem de boas-vindas opcional.",
  mensagem: "Envia um texto e segue para o próximo passo.",
  botoes: "Pergunta com até 3 opções (formato antigo).",
  lista_opcoes: "Menu numerado. O cliente responde com o número.",
  transferir: "Coloca a conversa na fila de um departamento.",
  encerrar: "Envia uma despedida e encerra o atendimento automático.",
  identificar_devedor: "Reconhece o devedor pelo telefone ou pelo CPF.",
  consultar_debitos: "Lista os débitos em aberto do devedor.",
  segunda_via: "Envia link do boleto, linha digitável e Pix. Sem boleto, cria tarefa.",
  pedido_acordo: "Pergunta a proposta do devedor e cria tarefa para a equipe.",
};

/** Nós que exigem o devedor identificado (o motor identifica antes, se preciso). */
export const NOS_DE_COBRANCA: TipoNo[] = ["consultar_debitos", "segunda_via", "pedido_acordo"];

export const TEXTOS_PADRAO = {
  naoEntendi: "Não entendi sua resposta. 🤔 Por favor, responda com o *número* de uma das opções abaixo.",
  transferindoPorTentativas: "Vou te encaminhar para um de nossos atendentes. Aguarde um instante, por favor.",
  transferindoAPedido: "Certo! Vou te encaminhar para um de nossos atendentes. Aguarde um instante, por favor.",
  pedirCpf: "Para sua segurança, informe o *CPF* (ou CNPJ) do titular da unidade, só os números.",
  cpfInvalido: "Esse número não parece um CPF ou CNPJ válido. Envie apenas os números, por favor.",
  pedirUnidade: "Agora informe o *número da unidade* (apartamento/sala). Se houver bloco, envie junto, ex.: 101 bloco B.",
  identificado: "Obrigado, {{nome}}! Localizei seu cadastro.",
  naoLocalizado: "Não localizei um cadastro com esse CPF. Confira os números e envie de novo.",
  falhaIdentificacao: "Não consegui localizar seu cadastro. Vou te encaminhar para um atendente.",
  semDebitos: "Não encontrei débitos em aberto no seu cadastro. 🎉",
  semBoleto:
    "Alguns débitos ainda não têm boleto emitido. Já registramos o pedido e nossa equipe enviará a 2ª via por aqui em breve.",
  perguntaAcordo:
    "Vamos registrar seu pedido de acordo. Conte sua proposta: valor de entrada e em quantas parcelas gostaria de pagar.",
  confirmacaoAcordo: "Recebemos sua proposta! ✅ Nossa equipe vai analisar e responder por aqui.",
  tarefaCriada: "Registramos sua solicitação. ✅ Nossa equipe vai retornar por aqui.",
  voltarMenu: "_Digite *0* para voltar ao menu ou *atendente* para falar com uma pessoa._",
};

// ─── Normalização e escolha de opções ────────────────────────────────────────

const KEYCAP = /([0-9])️?⃣/g;

export function normalizarResposta(texto: string): string {
  return String(texto ?? "")
    .replace(KEYCAP, "$1")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[\s\-–•.]+/, "")
    .replace(/[\s.!?)\-:;,]+$/, "")
    .trim();
}

function semSimbolos(t: string): string {
  return t.replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
}

/**
 * Descobre qual opção o cliente escolheu. Aceita o número ("2", "2.", "2️⃣",
 * "opção 2"), o id da opção (resposta de lista interativa) ou o título exato.
 * Não aceita correspondência parcial: "não quero boleto" não escolhe "Boleto".
 * Devolve o índice da opção ou -1.
 */
export function escolherOpcao(texto: string, opcoes: Array<{ id?: string | null; titulo: string }>): number {
  const bruto = String(texto ?? "").trim();
  if (!bruto) return -1;
  const porId = opcoes.findIndex((o) => o.id && o.id.toLowerCase() === bruto.toLowerCase());
  if (porId >= 0) return porId;

  const n = normalizarResposta(bruto);
  const numero = n.match(/^(?:opcao|opc|op|numero|n|#)?\s*(\d{1,2})$/);
  if (numero) {
    const idx = Number(numero[1]) - 1;
    return idx >= 0 && idx < opcoes.length ? idx : -1;
  }
  const alvo = semSimbolos(n);
  if (!alvo) return -1;
  return opcoes.findIndex((o) => semSimbolos(normalizarResposta(o.titulo)) === alvo);
}

export const COMANDOS_MENU = ["0", "menu", "inicio", "voltar", "voltar ao menu", "menu principal"];
export const COMANDOS_ATENDENTE = ["atendente", "falar com atendente", "humano", "pessoa", "falar com uma pessoa", "atendimento humano"];

export function ehComandoMenu(texto: string): boolean {
  return COMANDOS_MENU.includes(normalizarResposta(texto));
}
export function ehComandoAtendente(texto: string): boolean {
  return COMANDOS_ATENDENTE.includes(normalizarResposta(texto));
}

// ─── Ligações entre nós (editor e validação) ─────────────────────────────────

export interface Ligacao {
  /** Identifica a saída dentro do nó: "proximo", "falha", "opcao:<idx>", "botao:<idx>" */
  saida: string;
  rotulo: string;
  destinoId: number | null;
}

/** Saídas de um nó que podem apontar para outro nó. */
export function saidasDoNo(conteudo: ConteudoNo): Ligacao[] {
  switch (conteudo.tipo) {
    case "inicio":
    case "mensagem":
    case "consultar_debitos":
    case "segunda_via":
    case "pedido_acordo":
      return [{ saida: "proximo", rotulo: "Depois", destinoId: conteudo.proximoNoId ?? null }];
    case "identificar_devedor":
      return [
        { saida: "proximo", rotulo: "Identificado", destinoId: conteudo.proximoNoId ?? null },
        { saida: "falha", rotulo: "Não identificado", destinoId: conteudo.proximoNoIdFalha ?? null },
      ];
    case "botoes":
      return (conteudo.botoes ?? []).map((b, i) => ({ saida: `botao:${i}`, rotulo: `${i + 1}. ${b.label}`, destinoId: b.proximoNoId ?? null }));
    case "lista_opcoes":
      return (conteudo.opcoes ?? []).map((o, i) => ({
        saida: `opcao:${i}`,
        rotulo: `${i + 1}. ${o.titulo}`,
        destinoId: !o.tipoAcao || o.tipoAcao === "CONTINUAR_NO" || o.tipoAcao === "ENVIAR_MENSAGEM" ? o.proximoNoId ?? null : null,
      }));
    default:
      return [];
  }
}

/** Liga (ou desliga, com destino null) uma saída de um nó. Devolve conteúdo novo. */
export function ligarSaida(conteudo: ConteudoNo, saida: string, destinoId: number | null): ConteudoNo {
  const c: any = JSON.parse(JSON.stringify(conteudo));
  if (saida === "proximo") c.proximoNoId = destinoId;
  else if (saida === "falha") c.proximoNoIdFalha = destinoId;
  else if (saida.startsWith("botao:")) {
    const i = Number(saida.slice(6));
    if (c.botoes?.[i]) c.botoes[i].proximoNoId = destinoId;
  } else if (saida.startsWith("opcao:")) {
    const i = Number(saida.slice(6));
    if (c.opcoes?.[i]) {
      c.opcoes[i].proximoNoId = destinoId;
      if (destinoId != null && c.opcoes[i].tipoAcao !== "ENVIAR_MENSAGEM") c.opcoes[i].tipoAcao = "CONTINUAR_NO";
    }
  }
  return c as ConteudoNo;
}

/** Troca ids de nós em todas as referências do conteúdo (ex.: ids provisórios → reais). */
export function remapearReferencias(conteudo: ConteudoNo, mapa: Map<number, number | null>): ConteudoNo {
  const troca = (v: unknown) => (typeof v === "number" && mapa.has(v) ? mapa.get(v)! : v);
  const c: any = JSON.parse(JSON.stringify(conteudo));
  if ("proximoNoId" in c) c.proximoNoId = troca(c.proximoNoId);
  if ("proximoNoIdFalha" in c) c.proximoNoIdFalha = troca(c.proximoNoIdFalha);
  for (const b of c.botoes ?? []) b.proximoNoId = troca(b.proximoNoId);
  for (const o of c.opcoes ?? []) o.proximoNoId = troca(o.proximoNoId);
  return c as ConteudoNo;
}

/** Problemas do fluxo que impedem ou atrapalham o funcionamento (para o editor). */
export function validarFluxo(nos: NoFluxo[]): string[] {
  const avisos: string[] = [];
  const ids = new Set(nos.map((n) => n.id));
  const inicios = nos.filter((n) => n.conteudo?.tipo === "inicio");
  if (inicios.length === 0) avisos.push("O fluxo não tem nó de Início.");
  if (inicios.length > 1) avisos.push("O fluxo tem mais de um nó de Início.");
  const comBotoes = estiloMenuDoFluxo(nos) === "botoes";
  for (const no of nos) {
    if (comBotoes) {
      const titulos = titulosDoMenu(no.conteudo);
      if (titulos && !menuCabeEmBotoes(titulos)) {
        avisos.push(
          `"${no.titulo}": vai como lista numerada — botões aceitam até ${LIMITE_BOTOES} opções com até ${LIMITE_TEXTO_BOTAO} letras cada.`,
        );
      }
    }
    for (const l of saidasDoNo(no.conteudo)) {
      if (l.destinoId != null && !ids.has(l.destinoId)) avisos.push(`"${no.titulo}": a saída "${l.rotulo}" aponta para um passo que não existe mais.`);
    }
    const c = no.conteudo;
    if (c.tipo === "lista_opcoes" && (!c.opcoes || c.opcoes.length === 0)) avisos.push(`"${no.titulo}": o menu não tem opções.`);
    if (c.tipo === "lista_opcoes") {
      c.opcoes?.forEach((o, i) => {
        if ((!o.tipoAcao || o.tipoAcao === "CONTINUAR_NO") && o.proximoNoId == null)
          avisos.push(`"${no.titulo}": a opção ${i + 1} (${o.titulo}) não leva a nenhum passo.`);
      });
    }
  }
  return avisos;
}

// ─── Botões do WhatsApp ──────────────────────────────────────────────────────

/** O WhatsApp mostra no máximo 3 botões de resposta por mensagem. */
export const LIMITE_BOTOES = 3;
/** Texto de cada botão: até 20 caracteres (acima disso o WhatsApp corta). */
export const LIMITE_TEXTO_BOTAO = 20;

export function estiloMenuDoFluxo(nos: Array<{ conteudo: ConteudoNo }>): EstiloMenu {
  const inicio = nos.find((n) => n.conteudo?.tipo === "inicio")?.conteudo as ConteudoInicio | undefined;
  return inicio?.estiloMenu === "numeros" ? "numeros" : "botoes";
}

/** Títulos das opções de um passo de menu (null se o passo não é menu). */
export function titulosDoMenu(c: ConteudoNo): string[] | null {
  if (c?.tipo === "lista_opcoes") return (c.opcoes ?? []).map((o) => o.titulo ?? "");
  if (c?.tipo === "botoes") return (c.botoes ?? []).map((b) => b.label ?? "");
  return null;
}

export function menuCabeEmBotoes(titulos: string[]): boolean {
  return (
    titulos.length > 0 &&
    titulos.length <= LIMITE_BOTOES &&
    titulos.every((t) => t.trim().length > 0 && Array.from(t.trim()).length <= LIMITE_TEXTO_BOTAO)
  );
}

// ─── O que o bot manda ───────────────────────────────────────────────────────

export interface BotaoSaida {
  /** O que volta para o bot quando o cliente toca (o número da opção) */
  id: string;
  titulo: string;
}
export interface AcaoSaida {
  tipo: "copiar" | "link";
  titulo: string;
  /** Código a copiar ou endereço a abrir */
  valor: string;
}
export type SaidaBot =
  | { tipo: "texto"; texto: string }
  /** Menu com botões de toque; no histórico e na falta de botões vira lista numerada */
  | { tipo: "botoes"; texto: string; botoes: BotaoSaida[] }
  /** Boleto com botões de copiar código / abrir link */
  | { tipo: "acoes"; texto: string; acoes: AcaoSaida[]; textoAlternativo: string };

/** A mesma mensagem só em texto: vai para o histórico e é o plano B se os botões falharem. */
export function textoDaSaida(s: SaidaBot): string {
  if (s.tipo === "botoes") return [s.texto, "", ...s.botoes.map((b, i) => `*${i + 1}* - ${b.titulo}`)].join("\n");
  if (s.tipo === "acoes") return s.textoAlternativo;
  return s.texto;
}
