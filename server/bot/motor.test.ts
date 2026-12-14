import { describe, expect, it } from "vitest";
import { escolherOpcao, normalizarResposta, remapearReferencias, saidasDoNo, ligarSaida, textoDaSaida, validarFluxo, type NoFluxo, type SaidaBot } from "@shared/bot-fluxo";
import { MODELO_AUTOATENDIMENTO_COBRANCA, MODELO_BOLETO_CPF } from "@shared/bot-modelos";
import { cpfOuCnpjValido, processarEntradaBot, type EstadoBot, type ServicosBot } from "./motor";
import { CPF_NAO_ENCONTRADO, criarServicosSimulacao } from "./servicos-simulacao";

const nos = MODELO_AUTOATENDIMENTO_COBRANCA.nos;

function servicos(reconhecer = false, efeitos: string[] = []): ServicosBot {
  return criarServicosSimulacao({ reconhecerPeloTelefone: reconhecer }, efeitos);
}

/** Conversa completa: devolve as saídas de cada mensagem e o estado final. */
async function conversa(mensagens: string[], opts: { reconhecer?: boolean; fluxo?: NoFluxo[] } = {}) {
  let estado: EstadoBot | null = null;
  const efeitos: string[] = [];
  const respostas: string[][] = [];
  const saidas: SaidaBot[][] = [];
  let ultimo: any = null;
  for (const texto of mensagens) {
    const r = await processarEntradaBot({ nos: opts.fluxo ?? nos, estado, texto, servicos: servicos(opts.reconhecer, efeitos), nomeContato: "Ana Souza" });
    respostas.push(r.saidas.map(textoDaSaida));
    saidas.push(r.saidas);
    estado = r.estado;
    ultimo = r;
  }
  return { respostas, saidas, estado, efeitos, ultimo };
}

describe("escolherOpcao", () => {
  const opcoes = [
    { id: "boleto", titulo: "2ª via do boleto" },
    { id: "acordo", titulo: "Propor um acordo" },
    { id: "atendente", titulo: "Falar com um atendente" },
  ];
  it("aceita número em vários formatos", () => {
    expect(escolherOpcao("2", opcoes)).toBe(1);
    expect(escolherOpcao(" 2. ", opcoes)).toBe(1);
    expect(escolherOpcao("2️⃣", opcoes)).toBe(1);
    expect(escolherOpcao("opção 3", opcoes)).toBe(2);
    expect(escolherOpcao("*1*", opcoes)).toBe(0);
  });
  it("aceita id e título exato, sem acento e maiúsculas", () => {
    expect(escolherOpcao("acordo", opcoes)).toBe(1);
    expect(escolherOpcao("PROPOR UM ACORDO", opcoes)).toBe(1);
    expect(escolherOpcao("falar com um atendente!", opcoes)).toBe(2);
  });
  it("não aceita correspondência parcial nem número fora da lista", () => {
    expect(escolherOpcao("não quero acordo", opcoes)).toBe(-1);
    expect(escolherOpcao("boleto atrasado", opcoes)).toBe(-1);
    expect(escolherOpcao("4", opcoes)).toBe(-1);
    expect(escolherOpcao("0", opcoes)).toBe(-1);
    expect(escolherOpcao("", opcoes)).toBe(-1);
  });
  it("normaliza", () => {
    expect(normalizarResposta("  Opção  Três!! ")).toBe("opcao tres");
  });
});

describe("cpfOuCnpjValido", () => {
  it("valida dígitos verificadores", () => {
    expect(cpfOuCnpjValido("52998224725")).toBe(true);
    expect(cpfOuCnpjValido("52998224724")).toBe(false);
    expect(cpfOuCnpjValido("11111111111")).toBe(false);
    expect(cpfOuCnpjValido("11222333000181")).toBe(true);
    expect(cpfOuCnpjValido("123")).toBe(false);
  });
});

describe("motor do bot — modelo de autoatendimento", () => {
  it("primeira mensagem: boas-vindas com o nome e menu numerado", async () => {
    const { respostas, estado } = await conversa(["oi"]);
    expect(respostas[0][0]).toContain("Olá, Ana!");
    expect(respostas[0][1]).toContain("*1* - Ver meus débitos");
    expect(respostas[0][1]).toContain("*4* - Falar com um atendente");
    expect(estado?.aguardando).toBe("resposta");
  });

  it("sem nome, não deixa vírgula sobrando", async () => {
    const r = await processarEntradaBot({ nos, estado: null, texto: "oi", servicos: servicos(), nomeContato: null });
    expect(r.saidas[0].texto).toMatch(/^Olá! 👋/);
  });

  it("resposta inválida avisa, repete o menu e na 3ª transfere", async () => {
    const { respostas, ultimo } = await conversa(["oi", "quero pagar", "xyz", "abc"]);
    expect(respostas[1][0]).toContain("Não entendi");
    expect(respostas[1][1]).toContain("*1* - Ver meus débitos");
    expect(respostas[2][0]).toContain("Não entendi");
    expect(ultimo.resultado.tipo).toBe("transferir");
    expect(respostas[3][0]).toContain("atendentes");
  });

  it("débitos com telefone reconhecido não pede CPF", async () => {
    const { respostas, estado, efeitos } = await conversa(["oi", "1"], { reconhecer: true });
    const texto = respostas[1].join("\n").replace(/\u00a0/g, " ");
    expect(texto).toContain("Localizei seu cadastro");
    expect(texto).toContain("2* débito(s)");
    expect(texto).toContain("R$ 1.700,00");
    expect(texto).toContain("Posso ajudar em mais alguma coisa?");
    expect(estado?.devedorIds).toEqual([-1]);
    expect(efeitos.some((e) => e.includes("ligada ao devedor"))).toBe(true);
  });

  it("sem telefone: pede CPF, recusa CPF inválido e segue só com o CPF", async () => {
    const { respostas, estado } = await conversa(["oi", "1", "123", "529.982.247-25"]);
    expect(respostas[1].join()).toContain("CPF");
    expect(respostas[2].join()).toContain("não parece um CPF");
    expect(respostas[3].join("\n")).not.toContain("unidade*");
    expect(respostas[3].join("\n")).toContain("débito(s) em aberto");
    expect(estado?.devedorIds).toEqual([-1]);
  });

  it("CPF não encontrado duas vezes transfere para atendente", async () => {
    const { respostas, ultimo } = await conversa(["oi", "2", "111.444.777-35", CPF_NAO_ENCONTRADO]);
    expect(respostas[2].join()).toContain("Não localizei um cadastro com esse CPF");
    expect(ultimo.resultado.tipo).toBe("transferir");
    expect(respostas[3].join()).toContain("Não consegui localizar");
  });

  it("2ª via manda link e cria tarefa para o débito sem boleto", async () => {
    const { respostas, efeitos } = await conversa(["oi", "2"], { reconhecer: true });
    const texto = respostas[1].join("\n");
    expect(texto).toContain("Linha digitável");
    expect(texto).toContain("ainda não têm boleto");
    expect(efeitos).toContain('Tarefa que seria criada: "Emitir 2ª via solicitada pelo WhatsApp"');
  });

  it("pedido de acordo guarda a proposta e cria tarefa", async () => {
    const { respostas, estado, efeitos } = await conversa(["oi", "3", "Entrada de 500 e 10x de 200"], { reconhecer: true });
    expect(respostas[1].join()).toContain("proposta");
    expect(respostas[2].join()).toContain("Recebemos sua proposta");
    expect(efeitos).toContain('Tarefa que seria criada: "Pedido de acordo pelo WhatsApp"');
    expect(estado?.coletado.proposta).toBe("Entrada de 500 e 10x de 200");
  });

  it("'0' volta ao menu e 'atendente' transfere de qualquer ponto", async () => {
    const a = await conversa(["oi", "1", "0"], { reconhecer: true });
    expect(a.respostas[2][0]).toContain("Como podemos ajudar?");
    const b = await conversa(["oi", "atendente"]);
    expect(b.ultimo.resultado).toMatchObject({ tipo: "transferir", motivo: "Cliente pediu atendente" });
  });

  it("durante o CPF, '0' não volta ao menu (pode ser engano), mas 'menu' volta", async () => {
    const a = await conversa(["oi", "1", "0"]);
    expect(a.respostas[2].join()).toContain("não parece um CPF");
    const b = await conversa(["oi", "1", "menu"]);
    expect(b.respostas[2][0]).toContain("Como podemos ajudar?");
  });

  it("encerrar termina a sessão", async () => {
    const { ultimo } = await conversa(["oi", "1", "3"], { reconhecer: true });
    expect(ultimo.resultado.tipo).toBe("encerrado");
    expect(ultimo.estado).toBeNull();
    expect(ultimo.saidas[0].texto).toContain("Obrigado pelo contato");
  });
});

describe("motor do bot — fluxos antigos e proteções", () => {
  const legado: NoFluxo[] = [
    { id: 1, tipo: "inicio", titulo: "Início", ordem: 0, conteudo: { tipo: "inicio", texto: "Bem-vindo" } },
    { id: 2, tipo: "mensagem", titulo: "Aviso", ordem: 1, conteudo: { tipo: "mensagem", texto: "Horário: 8h às 18h" } },
    {
      id: 3,
      tipo: "lista_opcoes",
      titulo: "Menu",
      ordem: 2,
      conteudo: {
        tipo: "lista_opcoes",
        mensagem: "Escolha",
        titulo: "Menu",
        labelBotao: "Ver",
        opcoes: [
          { id: "op1", titulo: "Financeiro", tipoAcao: "DIRECIONAR_FILA", filaDestinoId: 7 },
          { id: "op2", titulo: "Sair", tipoAcao: "ENCERRAR_ATENDIMENTO", mensagemEncerramento: "Tchau" },
        ],
      },
    },
  ];

  it("segue a ordem quando não há ligação explícita", async () => {
    const { respostas } = await conversa(["oi"], { fluxo: legado });
    expect(respostas[0]).toEqual(["Bem-vindo", "Horário: 8h às 18h", expect.stringContaining("*1* - Financeiro")]);
  });

  it("aceita o id da lista interativa e transfere para a fila", async () => {
    const { ultimo } = await conversa(["oi", "op1"], { fluxo: legado });
    expect(ultimo.resultado).toMatchObject({ tipo: "transferir", departamentoId: 7 });
  });

  it("retoma sessão salva pelo motor antigo (só noAtualId)", async () => {
    const r = await processarEntradaBot({
      nos: legado,
      estado: { noAtualId: 3, aguardando: "resposta", tentativasInvalidas: 0, devedorIds: [], coletado: {} },
      texto: "2",
      servicos: servicos(),
    });
    expect(r.resultado.tipo).toBe("encerrado");
    expect(r.saidas[0].texto).toBe("Tchau");
  });

  it("laço entre mensagens não trava: transfere após o limite de passos", async () => {
    const laco: NoFluxo[] = [
      { id: 1, tipo: "inicio", titulo: "Início", ordem: 0, conteudo: { tipo: "inicio", proximoNoId: 2 } },
      { id: 2, tipo: "mensagem", titulo: "A", ordem: 1, conteudo: { tipo: "mensagem", texto: "a", proximoNoId: 3 } },
      { id: 3, tipo: "mensagem", titulo: "B", ordem: 2, conteudo: { tipo: "mensagem", texto: "b", proximoNoId: 2 } },
    ];
    const r = await processarEntradaBot({ nos: laco, estado: null, texto: "oi", servicos: servicos() });
    expect(r.resultado.tipo).toBe("transferir");
    expect(r.saidas.length).toBeLessThanOrEqual(31);
  });

  it("CRIAR_TAREFA identifica o devedor antes e depois cria a tarefa", async () => {
    const fluxo: NoFluxo[] = [
      { id: 1, tipo: "inicio", titulo: "Início", ordem: 0, conteudo: { tipo: "inicio", proximoNoId: 2 } },
      {
        id: 2,
        tipo: "lista_opcoes",
        titulo: "Menu",
        ordem: 1,
        conteudo: { tipo: "lista_opcoes", mensagem: "Escolha", opcoes: [{ id: "x", titulo: "Mudança de titular", tipoAcao: "CRIAR_TAREFA" }] },
      },
    ];
    const { respostas, efeitos, ultimo } = await conversa(["oi", "1"], { fluxo, reconhecer: true });
    expect(efeitos).toContain('Tarefa que seria criada: "Solicitação pelo WhatsApp: Mudança de titular"');
    expect(respostas[1].join()).toContain("Registramos sua solicitação");
    expect(respostas[1].join()).not.toContain("*1* - Mudança"); // não repete o menu
    expect(ultimo.resultado.tipo).toBe("encerrado");
  });
});

describe("ligações do editor", () => {
  it("lista, liga e remapeia saídas", () => {
    const menu = nos.find((n) => n.id === -2)!.conteudo;
    expect(saidasDoNo(menu).map((l) => l.destinoId)).toEqual([-3, -4, -5, -6]);
    const religado = ligarSaida(menu, "opcao:0", -8);
    expect(saidasDoNo(religado)[0].destinoId).toBe(-8);
    const remap = remapearReferencias(religado, new Map([[-8, 80], [-4, null]]));
    expect(saidasDoNo(remap).map((l) => l.destinoId)).toEqual([80, null, -5, -6]);
  });

  it("modelo pronto não tem avisos", () => {
    expect(validarFluxo(nos)).toEqual([]);
  });

  it("aponta ligação quebrada e falta de início", () => {
    const avisos = validarFluxo([{ id: 5, tipo: "mensagem", titulo: "Solta", ordem: 0, conteudo: { tipo: "mensagem", texto: "x", proximoNoId: 99 } }]);
    expect(avisos.join(" ")).toContain("Início");
    expect(avisos.join(" ")).toContain("não existe mais");
  });
});

describe("modelo Boleto com CPF (botões)", () => {
  const fluxo = MODELO_BOLETO_CPF.nos;
  const CPF = "529.982.247-25";

  it("não tem avisos no editor e todos os menus cabem em botões", () => {
    expect(validarFluxo(fluxo)).toEqual([]);
    // Menu de 4 opções com botões ligados: o editor avisa que vai numerado
    const comBotoes = MODELO_AUTOATENDIMENTO_COBRANCA.nos.map((n) =>
      n.conteudo.tipo === "inicio" ? { ...n, conteudo: { ...n.conteudo, estiloMenu: "botoes" as const } } : n,
    );
    expect(validarFluxo(comBotoes).some((a) => a.includes("Menu principal") && a.includes("lista numerada"))).toBe(true);
  });

  it("pede só o CPF (mesmo com o telefone no cadastro) e manda o boleto com botões", async () => {
    const { saidas, efeitos, ultimo } = await conversa(["oi", CPF, "1", "3"], { fluxo, reconhecer: true });
    // oi → boas-vindas + pedido de CPF (não usa o telefone)
    expect(saidas[0].map((s) => s.tipo)).toEqual(["texto", "texto"]);
    expect((saidas[0][1] as any).texto).toContain("*CPF*");
    // CPF → identificado + menu com 3 botões (sem pedir a unidade)
    expect((saidas[1][0] as any).texto).toContain("Pronto, Maria!");
    const menu = saidas[1][1];
    expect(menu.tipo).toBe("botoes");
    expect(menu.tipo === "botoes" && menu.botoes).toEqual([
      { id: "1", titulo: "2ª via do boleto" },
      { id: "2", titulo: "Ver meus débitos" },
      { id: "3", titulo: "Mais opções" },
    ]);
    // toque em "2ª via" (chega o id "1") → boleto com Abrir / Copiar código / Copiar Pix
    const boleto = saidas[2][0];
    expect(boleto.tipo).toBe("acoes");
    if (boleto.tipo === "acoes") {
      expect(boleto.acoes.map((a) => a.titulo)).toEqual(["Abrir boleto", "Copiar código", "Copiar Pix"]);
      expect(boleto.acoes[1].valor).not.toMatch(/\s/); // código sem espaços, pronto para colar no banco
      expect(boleto.textoAlternativo).toContain("Linha digitável");
    }
    // débito sem boleto → tarefa para a equipe + aviso; depois "Mais alguma coisa?" em botões
    expect(efeitos.some((e) => e.includes("Emitir 2ª via"))).toBe(true);
    expect(saidas[2].at(-1)!.tipo).toBe("botoes");
    // "Encerrar"
    expect(ultimo.resultado.tipo).toBe("encerrado");
  });

  it("toque no botão pelo texto também funciona, e 'Já paguei' passa para a equipe", async () => {
    const { ultimo, respostas } = await conversa(["oi", CPF, "Mais opções", "Já paguei"], { fluxo });
    expect(respostas[3].join("\n")).toContain("comprovante");
    expect(ultimo.resultado.tipo).toBe("transferir");
  });

  it("'menu' no meio do CPF não pula a identificação por CPF", async () => {
    const { respostas, estado } = await conversa(["oi", "menu", "1"], { fluxo, reconhecer: true });
    expect(respostas[2].join("\n")).toContain("*CPF*");
    expect(estado?.aguardando).toBe("cpf");
  });

  it("cadastro não encontrado: oferece tentar de novo em botões", async () => {
    const { saidas, respostas } = await conversa(["oi", CPF_NAO_ENCONTRADO, CPF_NAO_ENCONTRADO], { fluxo });
    expect(respostas[1].join()).toContain("Não localizei um cadastro com esse CPF");
    const fim = saidas[2].at(-1)!;
    expect(fim.tipo).toBe("botoes");
    expect(fim.tipo === "botoes" && fim.botoes.map((b) => b.titulo)).toEqual(["Tentar de novo", "Falar com atendente", "Encerrar"]);
  });

  it("com 'lista numerada' no Início, os menus vão em texto", async () => {
    const numerado = fluxo.map((n) => (n.conteudo.tipo === "inicio" ? { ...n, conteudo: { ...n.conteudo, estiloMenu: "numeros" as const } } : n));
    const { saidas, respostas } = await conversa(["oi", CPF, "1"], { fluxo: numerado });
    expect(saidas.flat().every((s) => s.tipo === "texto")).toBe(true);
    expect(respostas[1].join("\n")).toContain("*1* - 2ª via do boleto");
    expect(respostas[2].join("\n")).toContain("Linha digitável");
  });

  describe("com 'Pedir também a unidade' ligado", () => {
    const comUnidade = fluxo.map((n) => (n.conteudo.tipo === "identificar_devedor" ? { ...n, conteudo: { ...n.conteudo, pedirUnidade: true } } : n));

    it("depois do CPF pede a unidade e só então mostra o menu", async () => {
      const { saidas, estado } = await conversa(["oi", CPF, "apto 101"], { fluxo: comUnidade });
      expect(textoDaSaida(saidas[1][0])).toContain("número da unidade");
      expect(textoDaSaida(saidas[2][0])).toContain("Pronto, Maria!");
      expect(saidas[2][1].tipo).toBe("botoes");
      expect(estado?.devedorIds).toEqual([-1]);
    });

    it("unidade errada duas vezes vai para 'Cadastro não encontrado'", async () => {
      const { saidas, respostas } = await conversa(["oi", CPF, "999", CPF, "998"], { fluxo: comUnidade });
      expect(respostas[2].join()).toContain("Não localizei");
      const fim = saidas[4].at(-1)!;
      expect(fim.tipo === "botoes" && fim.botoes.map((b) => b.titulo)).toEqual(["Tentar de novo", "Falar com atendente", "Encerrar"]);
    });
  });

  it("identificação pedida por um passo de cobrança usa a mensagem do passo de identificação", async () => {
    // Fluxo sem passar pelo passo de identificação: Início → 2ª via direto
    const direto = fluxo.map((n) => (n.conteudo.tipo === "inicio" ? { ...n, conteudo: { ...n.conteudo, proximoNoId: -4 } } : n));
    const { respostas } = await conversa(["oi", CPF], { fluxo: direto });
    expect(respostas[1][0]).toContain("Pronto, Maria!");
    expect(respostas[1].join("\n")).toContain("Linha digitável");
  });

  it("texto da saída com botões (histórico e plano B)", () => {
    expect(textoDaSaida({ tipo: "botoes", texto: "Escolha:", botoes: [{ id: "1", titulo: "A" }, { id: "2", titulo: "B" }] })).toBe("Escolha:\n\n*1* - A\n*2* - B");
  });
});
