import { describe, expect, it } from "vitest";
import { escolherOpcao, normalizarResposta, remapearReferencias, saidasDoNo, ligarSaida, validarFluxo, type NoFluxo } from "@shared/bot-fluxo";
import { MODELO_AUTOATENDIMENTO_COBRANCA } from "@shared/bot-modelos";
import { cpfOuCnpjValido, processarEntradaBot, type EstadoBot, type ServicosBot } from "./motor";
import { criarServicosSimulacao } from "./servicos-simulacao";

const nos = MODELO_AUTOATENDIMENTO_COBRANCA.nos;

function servicos(reconhecer = false, efeitos: string[] = []): ServicosBot {
  return criarServicosSimulacao({ reconhecerPeloTelefone: reconhecer }, efeitos);
}

/** Conversa completa: devolve as saídas de cada mensagem e o estado final. */
async function conversa(mensagens: string[], opts: { reconhecer?: boolean; fluxo?: NoFluxo[] } = {}) {
  let estado: EstadoBot | null = null;
  const efeitos: string[] = [];
  const respostas: string[][] = [];
  let ultimo: any = null;
  for (const texto of mensagens) {
    const r = await processarEntradaBot({ nos: opts.fluxo ?? nos, estado, texto, servicos: servicos(opts.reconhecer, efeitos), nomeContato: "Ana Souza" });
    respostas.push(r.saidas.map((s) => s.texto));
    estado = r.estado;
    ultimo = r;
  }
  return { respostas, estado, efeitos, ultimo };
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

  it("sem telefone: pede CPF, recusa CPF inválido, pede unidade e segue", async () => {
    const { respostas, estado } = await conversa(["oi", "1", "123", "529.982.247-25", "apto 101"]);
    expect(respostas[1].join()).toContain("CPF");
    expect(respostas[2].join()).toContain("não parece um CPF");
    expect(respostas[3].join()).toContain("número da unidade");
    expect(respostas[4].join("\n")).toContain("débito(s) em aberto");
    expect(estado?.devedorIds).toEqual([-1]);
  });

  it("unidade errada duas vezes transfere para atendente", async () => {
    const { respostas, ultimo } = await conversa(["oi", "2", "52998224725", "999", "52998224725", "888"]);
    expect(respostas[3].join()).toContain("Não localizei");
    expect(ultimo.resultado.tipo).toBe("transferir");
    expect(respostas[5].join()).toContain("Não consegui localizar");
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
