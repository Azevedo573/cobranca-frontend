/**
 * Motor do bot de atendimento — só decisões, sem banco e sem WhatsApp.
 *
 * Recebe o fluxo (nós), o estado da sessão e a mensagem do cliente; devolve as
 * mensagens a enviar, o novo estado e o resultado (aguardando resposta,
 * transferir para atendente ou encerrado). Consultas de cobrança e criação de
 * tarefas passam pelos "serviços", o que permite rodar o mesmo motor no
 * simulador do editor com dados de exemplo.
 */

import {
  type ConteudoNo,
  type ConteudoIdentificar,
  type NoFluxo,
  type OpcaoLista,
  NOS_DE_COBRANCA,
  TEXTOS_PADRAO,
  ehComandoAtendente,
  ehComandoMenu,
  escolherOpcao,
  normalizarResposta,
  estiloMenuDoFluxo,
  menuCabeEmBotoes,
  titulosDoMenu,
  type AcaoSaida,
  type SaidaBot,
} from "@shared/bot-fluxo";

export type Aguardando = "resposta" | "cpf" | "unidade" | "proposta";

export interface EstadoBot {
  noAtualId: number | null;
  aguardando: Aguardando | null;
  tentativasInvalidas: number;
  /** CPF (ou CPF + unidade) não encontrados nesta identificação */
  tentativasIdentificacao?: number;
  /** Esta identificação pede a unidade depois do CPF */
  pedirUnidade?: boolean;
  devedorIds: number[];
  nome?: string | null;
  cpf?: string | null;
  /** Nó a executar depois que o devedor for identificado */
  retornoNoId?: number | null;
  /** Nó para onde ir se a identificação falhar (null = transferir) */
  falhaNoId?: number | null;
  /** Dados coletados (ex.: proposta de acordo) — aparecem para o atendente */
  coletado: Record<string, string>;
}

export type { SaidaBot };

export type ResultadoBot =
  | { tipo: "aguardando" }
  | { tipo: "transferir"; departamentoId: number | null; atendenteId: number | null; motivo: string }
  | { tipo: "encerrado"; motivo: string };

export interface DebitoBot {
  cobrancaId: number;
  devedorId: number;
  descricao: string;
  unidade: string;
  valorCentavos: number;
  vencimento: Date | null;
  situacaoBoleto: string;
}

export interface SegundaViaBot {
  /** Mensagens prontas com link/linha digitável/Pix, uma por boleto */
  mensagens: string[];
  /** As mesmas mensagens, com a cobrança de cada uma */
  porCobranca?: Array<{ cobrancaId: number; mensagem: string }>;
  /** Os mesmos boletos em partes, para mandar com botões de copiar/abrir */
  boletos?: BoletoBot[];
  /** Cobranças em aberto sem boleto disponível */
  semBoleto: DebitoBot[];
}

export interface BoletoBot {
  cobrancaId: number;
  /** Descrição, valor e vencimento */
  resumo: string;
  url?: string | null;
  linhaDigitavel?: string | null;
  pixCopiaCola?: string | null;
  /** Texto completo (com link e códigos), igual ao de mensagens[] */
  textoCompleto: string;
}

/** Mensagem de um boleto com botões: abrir o PDF, copiar o código e copiar o Pix. */
export function saidaDoBoleto(b: BoletoBot): SaidaBot {
  const acoes: AcaoSaida[] = [];
  if (b.url) acoes.push({ tipo: "link", titulo: "Abrir boleto", valor: b.url });
  if (b.linhaDigitavel) acoes.push({ tipo: "copiar", titulo: "Copiar código", valor: b.linhaDigitavel.replace(/\s+/g, "") });
  if (b.pixCopiaCola) acoes.push({ tipo: "copiar", titulo: "Copiar Pix", valor: b.pixCopiaCola });
  if (acoes.length === 0) return { tipo: "texto", texto: b.textoCompleto };
  const dica = b.pixCopiaCola ? "Toque em *Copiar Pix* e pague no app do seu banco, ou abra o boleto." : "Toque em um botão abaixo para pagar.";
  return { tipo: "acoes", texto: `${b.resumo}\n\n${dica}`, acoes, textoAlternativo: b.textoCompleto };
}

export interface ServicosBot {
  /** Devedores cujo telefone cadastrado é o desta conversa */
  identificarPorTelefone(): Promise<Array<{ id: number; nome: string | null }>>;
  /** Devedores com este CPF/CNPJ (todas as unidades do titular) */
  identificarPorCpf(cpf: string): Promise<Array<{ id: number; nome: string | null }>>;
  identificarPorCpfUnidade(cpf: string, unidade: string): Promise<Array<{ id: number; nome: string | null }>>;
  listarDebitos(devedorIds: number[]): Promise<DebitoBot[]>;
  segundaVia(devedorIds: number[]): Promise<SegundaViaBot>;
  criarTarefa(dados: { devedorIds: number[]; titulo: string; descricao: string; urgente?: boolean }): Promise<{ id: number | null }>;
  /** Liga o devedor identificado à conversa/atendimento */
  vincularDevedor(devedorIds: number[]): Promise<void>;
}

export interface EntradaMotor {
  nos: NoFluxo[];
  estado: EstadoBot | null;
  texto: string;
  servicos: ServicosBot;
  /** Nome do contato no WhatsApp, usado em {{nome}} enquanto não há devedor identificado */
  nomeContato?: string | null;
  maxTentativas?: number;
}

export interface SaidaMotor {
  saidas: SaidaBot[];
  /** null quando a sessão terminou (transferida ou encerrada) */
  estado: EstadoBot | null;
  /** Estado no fim do processamento, mesmo se a sessão terminou (dados coletados) */
  estadoFinal: EstadoBot;
  resultado: ResultadoBot;
}

const MAX_PASSOS = 30;
const MAX_TENTATIVAS_IDENTIFICACAO = 2;

export function estadoInicial(): EstadoBot {
  return { noAtualId: null, aguardando: null, tentativasInvalidas: 0, devedorIds: [], coletado: {} };
}

export function formatarMoeda(centavos: number): string {
  return (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function formatarData(d: Date | null): string {
  if (!d) return "sem vencimento";
  return d.toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

export function somenteDigitos(t: string): string {
  return String(t ?? "").replace(/\D/g, "");
}

export function cpfOuCnpjValido(digits: string): boolean {
  if (digits.length === 11) {
    if (/^(\d)\1{10}$/.test(digits)) return false;
    const calc = (len: number) => {
      let soma = 0;
      for (let i = 0; i < len; i++) soma += Number(digits[i]) * (len + 1 - i);
      const r = (soma * 10) % 11;
      return r === 10 ? 0 : r;
    };
    return calc(9) === Number(digits[9]) && calc(10) === Number(digits[10]);
  }
  if (digits.length === 14) {
    if (/^(\d)\1{13}$/.test(digits)) return false;
    const calc = (len: number) => {
      const pesos = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
      const soma = pesos.reduce((s, p, i) => s + Number(digits[i]) * p, 0);
      const r = soma % 11;
      return r < 2 ? 0 : 11 - r;
    };
    return calc(12) === Number(digits[12]) && calc(13) === Number(digits[13]);
  }
  return false;
}

class Execucao {
  saidas: SaidaBot[] = [];
  estado: EstadoBot;
  passos = 0;
  private porId: Map<number, NoFluxo>;
  private ordenados: NoFluxo[];

  constructor(private entrada: EntradaMotor, estado: EstadoBot) {
    this.estado = { ...estado, coletado: { ...(estado.coletado ?? {}) }, devedorIds: [...(estado.devedorIds ?? [])] };
    this.porId = new Map(entrada.nos.map((n) => [n.id, n]));
    this.ordenados = [...entrada.nos].sort((a, b) => a.ordem - b.ordem || a.id - b.id);
  }

  get servicos() {
    return this.entrada.servicos;
  }

  enviar(texto: string | undefined | null) {
    const final = this.formatar(texto);
    if (final) this.saidas.push({ tipo: "texto", texto: final });
  }

  get comBotoes(): boolean {
    return estiloMenuDoFluxo(this.entrada.nos) === "botoes";
  }

  /** Troca {{nome}}, {{nome_completo}} e {{tarefa}}; devolve "" para texto vazio. */
  formatar(texto: string | undefined | null): string {
    const t = (texto ?? "").trim();
    if (!t) return "";
    const nome = this.estado.nome || this.entrada.nomeContato || "";
    const primeiroNome = nome.trim().split(/\s+/)[0] ?? "";
    const comNome = (txt: string, chave: string, valor: string) =>
      valor
        ? txt.replace(new RegExp(`\\{\\{\\s*${chave}\\s*\\}\\}`, "gi"), valor)
        : txt.replace(new RegExp(`,?[ \\t]*\\{\\{\\s*${chave}\\s*\\}\\}`, "gi"), "");
    let final = comNome(t, "nome", primeiroNome);
    final = comNome(final, "nome_completo", nome.trim());
    final = final.replace(/\{\{\s*tarefa\s*\}\}/gi, this.estado.coletado.tarefa ?? "-");
    return final;
  }

  no(id: number | null | undefined): NoFluxo | null {
    return id == null ? null : this.porId.get(id) ?? null;
  }

  inicio(): NoFluxo | null {
    return this.ordenados.find((n) => n.conteudo?.tipo === "inicio") ?? this.ordenados[0] ?? null;
  }

  /** Próximo nó por ordem (fluxos antigos sem ligação explícita). */
  seguintePorOrdem(no: NoFluxo): NoFluxo | null {
    return this.ordenados.find((n) => n.conteudo?.tipo !== "inicio" && (n.ordem > no.ordem || (n.ordem === no.ordem && n.id > no.id))) ?? null;
  }

  proximo(no: NoFluxo): NoFluxo | null {
    const c: any = no.conteudo;
    if (c && "proximoNoId" in c && c.proximoNoId != null) return this.no(c.proximoNoId);
    if (c?.tipo === "inicio" || c?.tipo === "mensagem") return this.seguintePorOrdem(no);
    return null;
  }

  /** Primeiro menu do fluxo — destino do comando "0"/"menu". */
  /** Regras do passo de identificação: o próprio passo, ou o primeiro do fluxo (identificação pedida por um passo de cobrança). */
  regraIdentificacao(c: ConteudoNo): ConteudoIdentificar | null {
    if (c.tipo === "identificar_devedor") return c;
    const ident = this.ordenados.find((n) => n.conteudo?.tipo === "identificar_devedor")?.conteudo;
    return ident?.tipo === "identificar_devedor" ? ident : null;
  }

  mensagemIdentificado(c: ConteudoNo): string | undefined {
    return this.regraIdentificacao(c)?.mensagemIdentificado;
  }

  menuPrincipal(): NoFluxo | null {
    const ini = this.inicio();
    let atual = ini ? this.proximo(ini) : null;
    const vistos = new Set<number>();
    while (atual && !vistos.has(atual.id)) {
      vistos.add(atual.id);
      const t = atual.conteudo?.tipo;
      if (t === "lista_opcoes" || t === "botoes") return atual;
      if (t !== "mensagem") break;
      atual = this.proximo(atual);
    }
    return this.ordenados.find((n) => n.conteudo?.tipo === "lista_opcoes" || n.conteudo?.tipo === "botoes") ?? null;
  }

  aguardar(no: NoFluxo, aguardando: Aguardando): ResultadoBot {
    this.estado.noAtualId = no.id;
    this.estado.aguardando = aguardando;
    return { tipo: "aguardando" };
  }

  transferir(departamentoId: number | null, atendenteId: number | null, motivo: string): ResultadoBot {
    this.estado.noAtualId = null;
    this.estado.aguardando = null;
    return { tipo: "transferir", departamentoId, atendenteId, motivo };
  }

  encerrar(motivo: string): ResultadoBot {
    this.estado.noAtualId = null;
    this.estado.aguardando = null;
    return { tipo: "encerrado", motivo };
  }

  /** Segue para o nó (ou encerra se não houver próximo). */
  async seguir(no: NoFluxo | null): Promise<ResultadoBot> {
    if (!no) return this.encerrar("Fim do fluxo");
    return this.executar(no);
  }

  enviarMenu(c: ConteudoNo) {
    const titulos = titulosDoMenu(c);
    if (this.comBotoes && titulos && menuCabeEmBotoes(titulos)) {
      const texto = this.formatar(c.tipo === "lista_opcoes" ? c.mensagem : c.tipo === "botoes" ? c.texto : "") || "Escolha uma opção:";
      this.saidas.push({ tipo: "botoes", texto, botoes: titulos.map((t, i) => ({ id: String(i + 1), titulo: t.trim() })) });
      return;
    }
    if (c.tipo === "lista_opcoes") {
      const linhas = (c.opcoes ?? []).map((o, i) => `*${i + 1}* - ${o.titulo}${o.descricao?.trim() ? ` — ${o.descricao.trim()}` : ""}`);
      this.enviar([c.mensagem?.trim(), "", ...linhas].join("\n"));
    } else if (c.tipo === "botoes") {
      const linhas = (c.botoes ?? []).map((b, i) => `*${i + 1}* - ${b.label}`);
      this.enviar([c.texto?.trim(), "", ...linhas].join("\n"));
    }
  }

  /** Executa o nó e os seguintes até precisar de uma resposta do cliente. */
  async executar(no: NoFluxo): Promise<ResultadoBot> {
    if (++this.passos > MAX_PASSOS) {
      return this.transferir(null, null, "Fluxo em repetição (verifique as ligações no editor)");
    }
    this.estado.noAtualId = no.id;
    this.estado.aguardando = null;
    this.estado.tentativasInvalidas = 0;
    const c = no.conteudo;

    if ((NOS_DE_COBRANCA as string[]).includes(c.tipo) && this.estado.devedorIds.length === 0) {
      // Segue as regras do passo de identificação do fluxo (ex.: exigir CPF mesmo com telefone cadastrado)
      const ident = this.ordenados.find((n) => n.conteudo?.tipo === "identificar_devedor")?.conteudo;
      const regra = ident?.tipo === "identificar_devedor" ? ident : null;
      return this.iniciarIdentificacao({
        retornoNoId: no.id,
        falhaNoId: regra?.proximoNoIdFalha ?? null,
        usarTelefone: regra ? regra.usarTelefone !== false : true,
        pedirUnidade: regra?.pedirUnidade === true,
        mensagemCpf: regra?.mensagemCpf,
        mensagemIdentificado: regra?.mensagemIdentificado,
      });
    }

    switch (c.tipo) {
      case "inicio":
        this.enviar(c.texto);
        return this.seguir(this.proximo(no));

      case "mensagem":
        this.enviar(c.texto);
        return this.seguir(this.proximo(no));

      case "botoes":
      case "lista_opcoes":
        this.enviarMenu(c);
        return this.aguardar(no, "resposta");

      case "transferir":
        this.enviar(c.mensagem);
        return this.transferir(c.departamentoId ?? c.filaId ?? null, null, `Passo "${no.titulo}"`);

      case "encerrar":
        this.enviar(c.mensagem);
        return this.encerrar(`Passo "${no.titulo}"`);

      case "identificar_devedor":
        if (this.estado.devedorIds.length > 0) return this.seguir(this.no(c.proximoNoId));
        return this.iniciarIdentificacao({
          retornoNoId: c.proximoNoId ?? null,
          falhaNoId: c.proximoNoIdFalha ?? null,
          usarTelefone: c.usarTelefone !== false,
          pedirUnidade: c.pedirUnidade === true,
          mensagemCpf: c.mensagemCpf,
          mensagemIdentificado: c.mensagemIdentificado,
          noIdentificacao: no,
        });

      case "consultar_debitos": {
        const debitos = await this.servicos.listarDebitos(this.estado.devedorIds);
        if (debitos.length === 0) this.enviar(c.mensagemSemDebitos || TEXTOS_PADRAO.semDebitos);
        else this.enviar(textoDebitos(debitos));
        return this.seguir(this.no(c.proximoNoId));
      }

      case "segunda_via": {
        const r = await this.servicos.segundaVia(this.estado.devedorIds);
        if (this.comBotoes && r.boletos?.length) for (const b of r.boletos) this.saidas.push(saidaDoBoleto(b));
        else for (const m of r.mensagens) this.enviar(m);
        if (r.semBoleto.length > 0) {
          const tarefa = await this.servicos.criarTarefa({
            devedorIds: this.estado.devedorIds,
            titulo: "Emitir 2ª via solicitada pelo WhatsApp",
            descricao: ["O devedor pediu a 2ª via pelo bot do WhatsApp. Débitos sem boleto disponível:", textoDebitos(r.semBoleto, false)].join("\n\n"),
          });
          if (tarefa.id) this.estado.coletado.tarefa = String(tarefa.id);
          this.enviar(c.mensagemSemBoleto || TEXTOS_PADRAO.semBoleto);
        } else if (r.mensagens.length === 0) {
          this.enviar(TEXTOS_PADRAO.semDebitos);
        }
        return this.seguir(this.no(c.proximoNoId));
      }

      case "pedido_acordo":
        this.enviar(c.mensagemPergunta || TEXTOS_PADRAO.perguntaAcordo);
        return this.aguardar(no, "proposta");

      default:
        return this.encerrar(`Tipo de passo desconhecido: ${(c as any)?.tipo}`);
    }
  }

  async iniciarIdentificacao(op: {
    retornoNoId: number | null;
    falhaNoId: number | null;
    usarTelefone: boolean;
    pedirUnidade?: boolean;
    mensagemCpf?: string;
    mensagemIdentificado?: string;
    noIdentificacao?: NoFluxo;
  }): Promise<ResultadoBot> {
    this.estado.retornoNoId = op.retornoNoId;
    this.estado.falhaNoId = op.falhaNoId;
    this.estado.pedirUnidade = op.pedirUnidade === true;
    if (op.usarTelefone) {
      const encontrados = await this.servicos.identificarPorTelefone();
      if (encontrados.length > 0) {
        return this.identificado(encontrados, op.mensagemIdentificado);
      }
    }
    this.enviar(op.mensagemCpf || TEXTOS_PADRAO.pedirCpf);
    const noEspera = op.noIdentificacao ?? this.no(op.retornoNoId) ?? this.inicio();
    if (!noEspera) return this.transferir(null, null, "Fluxo vazio");
    this.estado.noAtualId = noEspera.id;
    this.estado.aguardando = "cpf";
    return { tipo: "aguardando" };
  }

  async identificado(devedores: Array<{ id: number; nome: string | null }>, mensagem?: string): Promise<ResultadoBot> {
    this.estado.devedorIds = devedores.map((d) => d.id);
    this.estado.nome = devedores.find((d) => d.nome)?.nome ?? this.estado.nome ?? null;
    this.estado.tentativasInvalidas = 0;
    this.estado.tentativasIdentificacao = 0;
    await this.servicos.vincularDevedor(this.estado.devedorIds);
    this.enviar(mensagem || TEXTOS_PADRAO.identificado);
    const retorno = this.no(this.estado.retornoNoId);
    this.estado.retornoNoId = null;
    this.estado.falhaNoId = null;
    return this.seguir(retorno);
  }

  async falhaIdentificacao(): Promise<ResultadoBot> {
    const falha = this.no(this.estado.falhaNoId);
    this.estado.retornoNoId = null;
    this.estado.falhaNoId = null;
    this.estado.cpf = null;
    this.estado.tentativasIdentificacao = 0;
    if (falha) return this.executar(falha);
    this.enviar(TEXTOS_PADRAO.falhaIdentificacao);
    return this.transferir(null, null, "Não foi possível identificar o devedor");
  }

  /** Resposta inválida: avisa e repete; depois de N tentativas, transfere. */
  invalida(no: NoFluxo, repetir: () => void, maxTentativas: number): ResultadoBot {
    this.estado.tentativasInvalidas += 1;
    if (this.estado.tentativasInvalidas >= maxTentativas) {
      this.enviar(TEXTOS_PADRAO.transferindoPorTentativas);
      return this.transferir(null, null, `Não entendeu as opções após ${maxTentativas} tentativas`);
    }
    repetir();
    this.estado.noAtualId = no.id;
    return { tipo: "aguardando" };
  }

  async responder(texto: string): Promise<ResultadoBot> {
    const maxTentativas = this.entrada.maxTentativas ?? 3;
    const no = this.no(this.estado.noAtualId);
    if (!no) return this.recomecar();
    const aguardando = this.estado.aguardando ?? "resposta";

    // Comandos que valem em qualquer ponto
    if (ehComandoAtendente(texto)) {
      this.enviar(TEXTOS_PADRAO.transferindoAPedido);
      return this.transferir(null, null, "Cliente pediu atendente");
    }
    const comandoMenu = aguardando === "resposta" || aguardando === "proposta" ? ehComandoMenu(texto) : ["menu", "voltar"].includes(normalizarResposta(texto));
    if (comandoMenu) {
      const menu = this.menuPrincipal();
      if (menu) return this.executar(menu);
    }

    const c = no.conteudo;

    if (aguardando === "cpf") {
      const digits = somenteDigitos(texto);
      if (!cpfOuCnpjValido(digits)) {
        return this.invalida(no, () => this.enviar(TEXTOS_PADRAO.cpfInvalido), maxTentativas);
      }
      this.estado.tentativasInvalidas = 0;
      if (this.estado.pedirUnidade) {
        this.estado.cpf = digits;
        this.estado.aguardando = "unidade";
        this.enviar(this.regraIdentificacao(c)?.mensagemUnidade || TEXTOS_PADRAO.pedirUnidade);
        return { tipo: "aguardando" };
      }
      // Só o CPF: identifica direto (todas as unidades do titular)
      const encontrados = await this.servicos.identificarPorCpf(digits);
      if (encontrados.length > 0) return this.identificado(encontrados, this.mensagemIdentificado(c));
      this.estado.tentativasIdentificacao = (this.estado.tentativasIdentificacao ?? 0) + 1;
      if (this.estado.tentativasIdentificacao >= MAX_TENTATIVAS_IDENTIFICACAO) return this.falhaIdentificacao();
      this.enviar(TEXTOS_PADRAO.naoLocalizado);
      return { tipo: "aguardando" };
    }

    if (aguardando === "unidade") {
      const unidade = String(texto ?? "").trim();
      const encontrados = unidade && this.estado.cpf ? await this.servicos.identificarPorCpfUnidade(this.estado.cpf, unidade) : [];
      if (encontrados.length > 0) {
        this.estado.cpf = null;
        return this.identificado(encontrados, this.mensagemIdentificado(c));
      }
      this.estado.tentativasIdentificacao = (this.estado.tentativasIdentificacao ?? 0) + 1;
      if (this.estado.tentativasIdentificacao >= MAX_TENTATIVAS_IDENTIFICACAO) return this.falhaIdentificacao();
      this.enviar("Não localizei um cadastro com esses dados. Vamos tentar de novo.");
      this.enviar(TEXTOS_PADRAO.pedirCpf);
      this.estado.cpf = null;
      this.estado.aguardando = "cpf";
      return { tipo: "aguardando" };
    }

    if (aguardando === "proposta" && c.tipo === "pedido_acordo") {
      const proposta = String(texto ?? "").trim();
      if (proposta.length < 2) return this.invalida(no, () => this.enviar(c.mensagemPergunta || TEXTOS_PADRAO.perguntaAcordo), maxTentativas);
      this.estado.coletado.proposta = proposta.slice(0, 1000);
      const debitos = await this.servicos.listarDebitos(this.estado.devedorIds);
      const total = debitos.reduce((s, d) => s + d.valorCentavos, 0);
      const tarefa = await this.servicos.criarTarefa({
        devedorIds: this.estado.devedorIds,
        titulo: "Pedido de acordo pelo WhatsApp",
        descricao: [
          `Proposta enviada pelo devedor no bot do WhatsApp:\n"${proposta.slice(0, 1000)}"`,
          debitos.length ? `Débitos em aberto (${formatarMoeda(total)}, valores originais):\n${textoDebitos(debitos, false)}` : "Sem débitos em aberto no cadastro.",
        ].join("\n\n"),
        urgente: false,
      });
      if (tarefa.id) this.estado.coletado.tarefa = String(tarefa.id);
      this.enviar(c.mensagemConfirmacao || TEXTOS_PADRAO.confirmacaoAcordo);
      return this.seguir(this.no(c.proximoNoId));
    }

    if (c.tipo === "botoes") {
      const idx = escolherOpcao(texto, (c.botoes ?? []).map((b) => ({ titulo: b.label })));
      if (idx < 0) return this.invalida(no, () => { this.enviar(TEXTOS_PADRAO.naoEntendi); this.enviarMenu(c); }, maxTentativas);
      const destino = c.botoes[idx].proximoNoId;
      return destino == null ? this.encerrar("Opção sem próximo passo") : this.seguir(this.no(destino));
    }

    if (c.tipo === "lista_opcoes") {
      const idx = escolherOpcao(texto, c.opcoes ?? []);
      if (idx < 0) return this.invalida(no, () => { this.enviar(TEXTOS_PADRAO.naoEntendi); this.enviarMenu(c); }, maxTentativas);
      return this.acaoDaOpcao(no, c.opcoes[idx]);
    }

    // Sessão parada num nó que não espera resposta: executa de novo
    return this.executar(no);
  }

  async acaoDaOpcao(no: NoFluxo, op: OpcaoLista): Promise<ResultadoBot> {
    switch (op.tipoAcao) {
      case "DIRECIONAR_FILA":
        this.enviar(op.mensagemPersonalizada);
        return this.transferir(op.filaDestinoId ?? null, null, `Opção "${op.titulo}"`);
      case "DIRECIONAR_ATENDENTE":
        this.enviar(op.mensagemPersonalizada);
        return this.transferir(null, op.atendenteDestinoId ?? null, `Opção "${op.titulo}"`);
      case "ENCERRAR_ATENDIMENTO":
        this.enviar(op.mensagemEncerramento);
        return this.encerrar(`Opção "${op.titulo}"`);
      case "VOLTAR_MENU": {
        const menu = this.menuPrincipal() ?? no;
        return this.executar(menu);
      }
      case "ENVIAR_MENSAGEM":
        this.enviar(op.mensagemPersonalizada);
        if (op.proximoNoId != null) return this.seguir(this.no(op.proximoNoId));
        return this.encerrar(`Opção "${op.titulo}"`);
      case "CRIAR_TAREFA": {
        if (this.estado.devedorIds.length === 0) {
          // A tarefa precisa do devedor (condomínio). Identifica e volta para esta opção.
          this.estado.coletado.opcaoPendente = op.id;
          return this.iniciarIdentificacao({ retornoNoId: no.id, falhaNoId: null, usarTelefone: true });
        }
        const tarefa = await this.servicos.criarTarefa({
          devedorIds: this.estado.devedorIds,
          titulo: op.tituloTarefa?.trim() || `Solicitação pelo WhatsApp: ${op.titulo}`,
          descricao: `O devedor escolheu a opção "${op.titulo}" no bot do WhatsApp.`,
        });
        if (tarefa.id) this.estado.coletado.tarefa = String(tarefa.id);
        this.enviar(op.mensagemPersonalizada || TEXTOS_PADRAO.tarefaCriada);
        if (op.proximoNoId != null) return this.seguir(this.no(op.proximoNoId));
        return this.encerrar(`Opção "${op.titulo}" (tarefa criada)`);
      }
      case "CONTINUAR_NO":
      default:
        if (op.proximoNoId == null) return this.encerrar(`Opção "${op.titulo}" sem próximo passo`);
        return this.seguir(this.no(op.proximoNoId));
    }
  }

  async recomecar(): Promise<ResultadoBot> {
    const ini = this.inicio();
    if (!ini) return this.encerrar("Fluxo sem passos");
    return this.executar(ini);
  }
}

export function textoDebitos(debitos: DebitoBot[], comCabecalho = true): string {
  const total = debitos.reduce((s, d) => s + d.valorCentavos, 0);
  const linhas = debitos.slice(0, 15).map((d) => {
    const un = d.unidade ? ` (${d.unidade})` : "";
    return `• ${d.descricao}${un} — ${formatarMoeda(d.valorCentavos)} — venc. ${formatarData(d.vencimento)}${d.situacaoBoleto ? ` — boleto: ${d.situacaoBoleto}` : ""}`;
  });
  if (debitos.length > 15) linhas.push(`• ... e mais ${debitos.length - 15} débito(s)`);
  if (!comCabecalho) return linhas.join("\n");
  return [
    `Encontrei *${debitos.length}* débito(s) em aberto:`,
    "",
    ...linhas,
    "",
    `*Total (valores originais): ${formatarMoeda(total)}*`,
    "_Multa, juros e correção são calculados na data do pagamento._",
  ].join("\n");
}

/**
 * Processa uma mensagem do cliente. Com estado null, começa o fluxo do início.
 */
export async function processarEntradaBot(entrada: EntradaMotor): Promise<SaidaMotor> {
  const exec = new Execucao(entrada, entrada.estado ?? estadoInicial());
  let resultado: ResultadoBot;
  if (!entrada.estado || entrada.estado.noAtualId == null) {
    resultado = await exec.recomecar();
  } else {
    resultado = await exec.responder(entrada.texto);
  }
  // Opção CRIAR_TAREFA que esperava identificação: executa agora que o devedor foi achado
  const pendente = exec.estado.coletado.opcaoPendente;
  if (pendente && resultado.tipo === "aguardando" && exec.estado.devedorIds.length > 0 && exec.estado.aguardando === "resposta") {
    const no = exec.no(exec.estado.noAtualId);
    const op = no?.conteudo.tipo === "lista_opcoes" ? no.conteudo.opcoes.find((o) => o.id === pendente) : undefined;
    delete exec.estado.coletado.opcaoPendente;
    if (no && op) {
      exec.saidas.pop(); // não repete o menu: a opção já foi escolhida
      resultado = await exec.acaoDaOpcao(no, op);
    }
  }
  const terminou = resultado.tipo !== "aguardando";
  return { saidas: exec.saidas, estado: terminou ? null : exec.estado, estadoFinal: exec.estado, resultado };
}
