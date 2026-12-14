import {
  type ConteudoNo,
  type NoFluxo,
  type Posicao,
  type TipoNo,
  saidasDoNo,
} from "@shared/bot-fluxo";

/** Medidas fixas das caixas — usadas para desenhar as setas sem medir o DOM. */
export const LARGURA_NO = 250;
export const ALTURA_CABECALHO = 40;
export const ALTURA_PREVIA = 48;
export const ALTURA_SAIDA = 28;
export const PADDING_BASE = 8;

export function alturaNo(conteudo: ConteudoNo): number {
  const saidas = Math.max(saidasDoNo(conteudo).length, 1);
  return ALTURA_CABECALHO + ALTURA_PREVIA + saidas * ALTURA_SAIDA + PADDING_BASE;
}

export function pontoSaida(pos: Posicao, indice: number): Posicao {
  return { x: pos.x + LARGURA_NO, y: pos.y + ALTURA_CABECALHO + ALTURA_PREVIA + indice * ALTURA_SAIDA + ALTURA_SAIDA / 2 };
}

export function pontoEntrada(pos: Posicao): Posicao {
  return { x: pos.x, y: pos.y + ALTURA_CABECALHO / 2 };
}

/** Curva da seta entre dois pontos (sai para a direita, entra pela esquerda). */
export function caminhoSeta(a: Posicao, b: Posicao): string {
  const dx = Math.max(60, Math.abs(b.x - a.x) / 2);
  return `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`;
}

/**
 * Posições para fluxos antigos (sem posição salva): colunas por distância a
 * partir do Início.
 */
export function posicionarAutomatico(nos: NoFluxo[]): Map<number, Posicao> {
  const pos = new Map<number, Posicao>();
  const porId = new Map(nos.map((n) => [n.id, n]));
  const ordenados = [...nos].sort((a, b) => a.ordem - b.ordem || a.id - b.id);
  const inicio = ordenados.find((n) => n.conteudo.tipo === "inicio") ?? ordenados[0];
  const nivel = new Map<number, number>();
  if (inicio) {
    nivel.set(inicio.id, 0);
    const fila = [inicio.id];
    while (fila.length) {
      const id = fila.shift()!;
      const no = porId.get(id)!;
      let destinos = saidasDoNo(no.conteudo).map((l) => l.destinoId).filter((d): d is number => d != null && porId.has(d));
      if (destinos.length === 0 && (no.conteudo.tipo === "inicio" || no.conteudo.tipo === "mensagem")) {
        const seguinte = ordenados.find((n) => n.conteudo.tipo !== "inicio" && n.ordem > no.ordem);
        if (seguinte) destinos = [seguinte.id];
      }
      for (const d of destinos) {
        if (!nivel.has(d)) {
          nivel.set(d, nivel.get(id)! + 1);
          fila.push(d);
        }
      }
    }
  }
  const maxNivel = Math.max(0, ...Array.from(nivel.values()));
  for (const n of ordenados) if (!nivel.has(n.id)) nivel.set(n.id, maxNivel + 1);
  const linhas = new Map<number, number>();
  for (const n of ordenados) {
    const col = nivel.get(n.id)!;
    const lin = linhas.get(col) ?? 0;
    linhas.set(col, lin + 1);
    pos.set(n.id, { x: 40 + col * 330, y: 40 + lin * 200 });
  }
  return pos;
}

export const ESTILO_TIPO: Record<TipoNo, { cor: string; borda: string; texto: string }> = {
  inicio: { cor: "bg-emerald-500", borda: "border-emerald-300", texto: "text-emerald-700" },
  mensagem: { cor: "bg-sky-500", borda: "border-sky-300", texto: "text-sky-700" },
  lista_opcoes: { cor: "bg-violet-500", borda: "border-violet-300", texto: "text-violet-700" },
  botoes: { cor: "bg-indigo-500", borda: "border-indigo-300", texto: "text-indigo-700" },
  transferir: { cor: "bg-orange-500", borda: "border-orange-300", texto: "text-orange-700" },
  encerrar: { cor: "bg-slate-500", borda: "border-slate-300", texto: "text-slate-700" },
  identificar_devedor: { cor: "bg-teal-600", borda: "border-teal-300", texto: "text-teal-700" },
  consultar_debitos: { cor: "bg-blue-600", borda: "border-blue-300", texto: "text-blue-700" },
  segunda_via: { cor: "bg-green-600", borda: "border-green-300", texto: "text-green-700" },
  pedido_acordo: { cor: "bg-amber-500", borda: "border-amber-300", texto: "text-amber-700" },
};

export function previaDoNo(c: ConteudoNo): string {
  switch (c.tipo) {
    case "inicio":
      return c.texto?.trim() || "Começo da conversa (sem mensagem de boas-vindas)";
    case "mensagem":
      return c.texto || "(mensagem vazia)";
    case "lista_opcoes":
      return c.mensagem || "(sem pergunta)";
    case "botoes":
      return c.texto || "(sem pergunta)";
    case "transferir":
      return c.mensagem?.trim() || "Coloca a conversa na fila de atendimento";
    case "encerrar":
      return c.mensagem?.trim() || "Encerra sem mensagem";
    case "identificar_devedor":
      const doc = c.pedirUnidade ? "CPF e unidade" : "CPF";
      return c.usarTelefone === false ? `Pede ${doc}` : `Telefone do cadastro; senão, ${doc}`;
    case "consultar_debitos":
      return "Lista os débitos em aberto com valor, vencimento e boleto";
    case "segunda_via":
      return "Envia link, linha digitável e Pix; sem boleto, cria tarefa";
    case "pedido_acordo":
      return c.mensagemPergunta?.trim() || "Pergunta a proposta e cria tarefa para a equipe";
  }
}

export function conteudoNovo(tipo: TipoNo, posicao: Posicao): ConteudoNo {
  switch (tipo) {
    case "inicio":
      return { tipo, texto: "", posicao };
    case "mensagem":
      return { tipo, texto: "Nova mensagem", posicao };
    case "lista_opcoes":
      return {
        tipo,
        mensagem: "Escolha uma opção:",
        opcoes: [
          { id: `op_${Date.now().toString(36)}`, titulo: "Opção 1", tipoAcao: "CONTINUAR_NO", proximoNoId: null },
        ],
        posicao,
      };
    case "botoes":
      return { tipo, texto: "Escolha:", botoes: [{ label: "Sim", proximoNoId: null }], posicao };
    case "transferir":
      return { tipo, mensagem: "Vou te encaminhar para um atendente. Aguarde, por favor.", departamentoId: null, posicao };
    case "encerrar":
      return { tipo, mensagem: "Obrigado pelo contato!", posicao };
    case "identificar_devedor":
      return { tipo, usarTelefone: true, posicao };
    case "consultar_debitos":
      return { tipo, posicao };
    case "segunda_via":
      return { tipo, posicao };
    case "pedido_acordo":
      return { tipo, posicao };
  }
}
