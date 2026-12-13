import { afterEach, describe, expect, it, vi } from "vitest";
import { formatPhone, montarMenuNumerado, variantesTelefone, sendText, getGroups, getQRCode, EvolutionError, baixarMidiaRecebida, configurarWebhookInstancia, corpoDosBotoes, sendReplyButtons, sendActionButtons } from "./evolution-service";
import { lerMensagemEvolution, lerStatusEvolution, nomeEvento } from "./whatsapp-entrada";
import { dentroDoHorario, emSequencia, jaProcessada, segredoConfere } from "./webhook-whatsapp";
import { arquivoLocalDaUrl, extensaoPara, nomeArquivoSeguro, urlMidiaValida } from "./whatsapp-midia";
import { numeroUnidade, telefoneConfere, unidadeConfere } from "./bot/servicos-cobranca";
import { instanciaMigrada, segredoValido, urlPublicaSistema, urlWebhookExibicao } from "./whatsapp-instancias";

describe("telefones", () => {
  it("formatPhone", () => {
    expect(formatPhone("(21) 99999-8888")).toBe("5521999998888");
    expect(formatPhone("5521999998888@s.whatsapp.net")).toBe("5521999998888");
    expect(formatPhone("5521999998888:12@s.whatsapp.net")).toBe("5521999998888");
    expect(formatPhone("120363408829748974@g.us")).toBe("120363408829748974@g.us");
    expect(formatPhone("120363408829748974-group")).toBe("120363408829748974@g.us");
    expect(formatPhone("")).toBe("");
  });
  it("variantes com e sem nono dígito", () => {
    expect(variantesTelefone("5521999998888").sort()).toEqual(["552199998888", "5521999998888"].sort());
    expect(variantesTelefone("552188887777").sort()).toEqual(["552188887777", "5521988887777"].sort());
    expect(variantesTelefone("552133334444")).toEqual(["552133334444"]); // fixo
    expect(variantesTelefone("1203@g.us")).toEqual(["1203@g.us"]);
  });
  it("confere telefone do cadastro com máscara", () => {
    const v = variantesTelefone("552199998888");
    expect(telefoneConfere("(21) 9 9999-8888", v)).toBe(true);
    expect(telefoneConfere("21 99998888", v)).toBe(true);
    expect(telefoneConfere("(21) 99999-7777", v)).toBe(false);
    expect(telefoneConfere(null, v)).toBe(false);
  });
});

describe("unidade", () => {
  it("compara número e bloco", () => {
    expect(numeroUnidade("Apto 0101")).toBe("101");
    expect(unidadeConfere("101", { unitNumber: "101", bloco: "B" })).toBe(true);
    expect(unidadeConfere("apto 101 bloco b", { unitNumber: "101", bloco: "B" })).toBe(true);
    expect(unidadeConfere("101 bloco A", { unitNumber: "101", bloco: "B" })).toBe(false);
    expect(unidadeConfere("102", { unitNumber: "101", bloco: null })).toBe(false);
    expect(unidadeConfere("casa", { unitNumber: "101", bloco: null })).toBe(false);
  });
});

describe("eventos da Evolution", () => {
  it("texto simples", () => {
    const m = lerMensagemEvolution({
      key: { remoteJid: "5521999998888@s.whatsapp.net", fromMe: false, id: "ABC" },
      pushName: "Ana",
      message: { conversation: "oi" },
      messageTimestamp: 1760000000,
    });
    expect(m).toMatchObject({ messageId: "ABC", telefone: "5521999998888", isGroup: false, tipo: "text", conteudo: "oi", textoBot: "oi", nomeRemetente: "Ana" });
  });
  it("usa remoteJidAlt quando o contato vem como @lid", () => {
    const m = lerMensagemEvolution({ key: { remoteJid: "123456@lid", remoteJidAlt: "5521988887777@s.whatsapp.net", id: "X" }, message: { extendedTextMessage: { text: "olá" } } });
    expect(m?.telefone).toBe("5521988887777");
  });
  it("resposta de lista envia o id ao bot e o título à conversa", () => {
    const m = lerMensagemEvolution({
      key: { remoteJid: "5521999998888@s.whatsapp.net", id: "L" },
      message: { listResponseMessage: { title: "2ª via", singleSelectReply: { selectedRowId: "segunda_via" } } },
    });
    expect(m).toMatchObject({ conteudo: "2ª via", textoBot: "segunda_via" });
  });
  it("documento com base64, grupo e mensagens ignoradas", () => {
    const d = lerMensagemEvolution({
      key: { remoteJid: "1203@g.us", participant: "5521977776666@s.whatsapp.net", id: "D" },
      pushName: "Síndico",
      message: { documentMessage: { fileName: "ata.pdf", mimetype: "application/pdf" }, base64: "JVBERi0=" },
    });
    expect(d).toMatchObject({ tipo: "document", isGroup: true, telefone: "1203@g.us", nomeArquivo: "ata.pdf", mediaBase64: "JVBERi0=" });
    expect(lerMensagemEvolution({ key: { remoteJid: "status@broadcast", id: "S" }, message: { conversation: "x" } })).toBeNull();
    expect(lerMensagemEvolution({ key: { remoteJid: "5521999998888@s.whatsapp.net", id: "R" }, message: { reactionMessage: {} } })).toBeNull();
    expect(lerMensagemEvolution({})).toBeNull();
  });
  it("mensagem efêmera é desembrulhada", () => {
    const m = lerMensagemEvolution({ key: { remoteJid: "5521999998888@s.whatsapp.net", id: "E" }, message: { ephemeralMessage: { message: { conversation: "sumirá" } } } });
    expect(m?.conteudo).toBe("sumirá");
  });
  it("status de entrega e leitura", () => {
    expect(lerStatusEvolution({ keyId: "A", status: "DELIVERY_ACK" })).toEqual({ messageId: "A", status: "entregue" });
    expect(lerStatusEvolution({ keyId: "A", status: "READ" })).toEqual({ messageId: "A", status: "lida" });
    expect(lerStatusEvolution({ keyId: "A", status: "SERVER_ACK" })).toBeNull();
    expect(nomeEvento("MESSAGES_UPSERT")).toBe("messages.upsert");
  });
});

describe("webhook", () => {
  it("segredo confere em tempo constante e exige tamanho mínimo", () => {
    const s = "a".repeat(48);
    expect(segredoConfere(s, s)).toBe(true);
    expect(segredoConfere(s, "b".repeat(48))).toBe(false);
    expect(segredoConfere("curto", "curto")).toBe(false);
    expect(segredoConfere(s, "")).toBe(false);
    expect(segredoValido("f".repeat(48))).toBe(true);
    expect(segredoValido("token-da-zapi")).toBe(false);
  });
  it("horário de atendimento em Brasília", () => {
    const inst = { horarioAtendimentoInicio: "08:00", horarioAtendimentoFim: "18:00", diasAtendimento: "1,2,3,4,5" };
    expect(dentroDoHorario(inst, new Date("2026-12-14T13:00:00Z"))).toBe(true); // seg 10h BRT
    expect(dentroDoHorario(inst, new Date("2026-12-14T22:00:00Z"))).toBe(false); // seg 19h BRT
    expect(dentroDoHorario(inst, new Date("2026-12-13T13:00:00Z"))).toBe(false); // domingo
  });
  it("não processa a mesma mensagem duas vezes", () => {
    expect(jaProcessada("1:XYZ")).toBe(false);
    expect(jaProcessada("1:XYZ")).toBe(true);
  });
  it("processa uma mensagem por vez por conversa", async () => {
    const ordem: string[] = [];
    const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
    await Promise.all([
      emSequencia("c1", async () => { ordem.push("a1"); await espera(20); ordem.push("a2"); }),
      emSequencia("c1", async () => { ordem.push("b1"); }),
      emSequencia("c1", async () => { throw new Error("falha"); }).catch(() => ordem.push("erro")),
      emSequencia("c1", async () => { ordem.push("c1"); }),
    ]);
    expect(ordem).toEqual(["a1", "a2", "b1", "erro", "c1"]);
  });
});

describe("mídias e instâncias", () => {
  it("só aceita arquivos gerados pelo sistema", () => {
    expect(nomeArquivoSeguro("1700-abc.pdf")).toBe(true);
    expect(nomeArquivoSeguro("../.env")).toBe(false);
    expect(nomeArquivoSeguro("a/b.pdf")).toBe(false);
    expect(arquivoLocalDaUrl("/api/whatsapp/midia/1700-abc.pdf")).toBe("1700-abc.pdf");
    expect(arquivoLocalDaUrl("https://site/api/whatsapp/midia/1700-abc.pdf")).toBe("1700-abc.pdf");
    expect(arquivoLocalDaUrl("/api/whatsapp/midia/..%2F.env")).toBeNull();
    expect(urlMidiaValida("http://inseguro/x.pdf")).toBe(false);
    expect(extensaoPara("audio/ogg; codecs=opus")).toBe("ogg");
    expect(extensaoPara(null, "Planilha.XLSX")).toBe("xlsx");
  });
  it("instância migrada e URL pública", () => {
    expect(instanciaMigrada({ id: 3, instanceId: "luminus-3" })).toBe(true);
    expect(instanciaMigrada({ id: 3, instanceId: "3A1B2C" })).toBe(false);
    expect(urlPublicaSistema({ headers: { host: "luminus.exemplo.com.br", "x-forwarded-proto": "https" } })).toBe("https://luminus.exemplo.com.br");
    expect(urlPublicaSistema({ headers: { host: "localhost:3000" } })).toBe("http://localhost:3000");
    expect(urlWebhookExibicao("https://x", 3)).not.toMatch(/[a-f0-9]{48}/);
  });
});

describe("chamadas à Evolution", () => {
  const original = { ...process.env };
  afterEach(() => {
    process.env = { ...original };
    vi.unstubAllGlobals();
  });

  function stubFetch(resposta: unknown, status = 200) {
    const fn = vi.fn(async () => new Response(JSON.stringify(resposta), { status }));
    vi.stubGlobal("fetch", fn);
    return fn;
  }

  it("envia texto com a chave global e devolve o id", async () => {
    process.env.EVOLUTION_API_URL = "http://127.0.0.1:8080/";
    process.env.EVOLUTION_API_KEY = "chave";
    const fn = stubFetch({ key: { id: "MSG1" } });
    const r = await sendText({ instanceId: "luminus-1", token: "t" }, "(21) 99999-8888", "Olá");
    expect(r).toEqual({ zaapId: "MSG1", messageId: "MSG1" });
    const [url, init] = fn.mock.calls[0] as any;
    expect(String(url)).toBe("http://127.0.0.1:8080/message/sendText/luminus-1");
    expect(init.headers.apikey).toBe("chave");
    expect(JSON.parse(init.body)).toMatchObject({ number: "5521999998888", text: "Olá" });
  });

  it("erro da Evolution vira mensagem legível", async () => {
    process.env.EVOLUTION_API_KEY = "chave";
    stubFetch({ status: 400, error: "Bad Request", response: { message: ["number não existe no WhatsApp"] } }, 400);
    await expect(sendText({ instanceId: "luminus-1", token: "t" }, "552100000000", "x")).rejects.toThrow(/não existe no WhatsApp/);
  });

  it("número desconectado vira orientação para conectar", async () => {
    process.env.EVOLUTION_API_KEY = "chave";
    stubFetch({ status: 500, error: "Internal Server Error", response: { message: "Connection Closed" } }, 500);
    await expect(sendText({ instanceId: "luminus-1", token: "" }, "5521999998888", "x")).rejects.toThrow(/WhatsApp desconectado/);
  });

  it("sem chave configurada usa o token da instância; sem nada, erro claro", async () => {
    delete process.env.EVOLUTION_API_KEY;
    const fn = stubFetch({ key: { id: "1" } });
    await sendText({ instanceId: "luminus-1", token: "tok" }, "5521999998888", "x");
    expect((fn.mock.calls[0] as any)[1].headers.apikey).toBe("tok");
    await expect(sendText({ instanceId: "luminus-1", token: "" }, "5521999998888", "x")).rejects.toBeInstanceOf(EvolutionError);
  });

  it("grupos no formato usado pela tela", async () => {
    process.env.EVOLUTION_API_KEY = "chave";
    stubFetch([
      { id: "2@g.us", subject: "Zeta", size: 3 },
      { id: "1@g.us", subject: "Alfa", size: 5 },
    ]);
    const g = await getGroups({ instanceId: "luminus-1", token: "" });
    expect(g.map((x) => [x.phone, x.name])).toEqual([["1@g.us", "Alfa"], ["2@g.us", "Zeta"]]);
  });

  it("QR Code e instância já conectada", async () => {
    process.env.EVOLUTION_API_KEY = "chave";
    stubFetch({ base64: "data:image/png;base64,AAA", code: "x", pairingCode: null, count: 1 });
    expect(await getQRCode({ instanceId: "luminus-1", token: "" })).toEqual({ qrcode: "data:image/png;base64,AAA", pairingCode: null, conectado: false });
    stubFetch({ instance: { instanceName: "luminus-1", state: "open" } });
    expect((await getQRCode({ instanceId: "luminus-1", token: "" })).conectado).toBe(true);
  });

  it("mídia recebida é baixada da Evolution local, não vem no webhook", async () => {
    process.env.EVOLUTION_API_KEY = "chave";
    const entrada = lerMensagemEvolution({
      key: { remoteJid: "5521999998888@s.whatsapp.net", fromMe: false, id: "IMG1" },
      message: { imageMessage: { caption: "comprovante", mimetype: "image/jpeg", fileLength: "52000" } },
    })!;
    expect(entrada.mediaBase64).toBeNull();
    expect(entrada.tamanhoMidia).toBe(52000);
    expect((entrada.midiaOriginal as any).key.id).toBe("IMG1");

    const fn = stubFetch({ mediaType: "imageMessage", fileName: "IMG1.jpeg", mimetype: "image/jpeg", base64: "AAAA" }, 201);
    expect(await baixarMidiaRecebida({ instanceId: "luminus-1", token: "" }, entrada.midiaOriginal!)).toEqual({
      base64: "AAAA",
      mimetype: "image/jpeg",
      nomeArquivo: "IMG1.jpeg",
    });
    const [url, init] = fn.mock.calls[0] as any;
    expect(String(url)).toMatch(/\/chat\/getBase64FromMediaMessage\/luminus-1$/);
    expect(JSON.parse(init.body)).toMatchObject({ message: { key: { id: "IMG1" } }, convertToMp4: false });

    stubFetch({});
    await expect(baixarMidiaRecebida({ instanceId: "luminus-1", token: "" }, entrada.midiaOriginal!)).rejects.toBeInstanceOf(EvolutionError);
  });

  it("webhook configurado com segredo no cabeçalho e sem mídia no corpo", async () => {
    process.env.EVOLUTION_API_KEY = "chave";
    const fn = stubFetch({});
    await configurarWebhookInstancia({ instanceId: "luminus-1", token: "" }, { url: "https://x/api/webhook/whatsapp/1/s", segredo: "s" });
    const corpo = JSON.parse((fn.mock.calls[0] as any)[1].body);
    expect(corpo.webhook).toMatchObject({ enabled: true, base64: false, headers: { "x-luminus-webhook": "s" } });
    expect(corpo.webhook.events).toContain("MESSAGES_UPSERT");
  });

  it("botões de resposta: título, descrição e ids", async () => {
    process.env.EVOLUTION_API_KEY = "chave";
    expect(corpoDosBotoes("O que você precisa?")).toEqual({ title: "O que você precisa?" });
    expect(corpoDosBotoes("*Taxa 12/2026*\nValor: R$ 10,00")).toEqual({ title: "Taxa 12/2026", description: "Valor: R$ 10,00" });
    const fn = stubFetch({ key: { id: "B1" } }, 201);
    const r = await sendReplyButtons({ instanceId: "luminus-1", token: "" }, "5521999998888", "O que você precisa?", [
      { id: "1", titulo: "2ª via do boleto" },
      { id: "2", titulo: "Ver meus débitos" },
    ]);
    expect(r.messageId).toBe("B1");
    const [url, init] = fn.mock.calls[0] as any;
    expect(String(url)).toMatch(/\/message\/sendButtons\/luminus-1$/);
    expect(JSON.parse(init.body)).toEqual({
      number: "5521999998888",
      title: "O que você precisa?",
      buttons: [
        { type: "reply", displayText: "2ª via do boleto", id: "1" },
        { type: "reply", displayText: "Ver meus débitos", id: "2" },
      ],
    });
    await expect(sendReplyButtons({ instanceId: "luminus-1", token: "" }, "5521999998888", "x", [1, 2, 3, 4].map((i) => ({ id: String(i), titulo: "o" })))).rejects.toBeInstanceOf(EvolutionError);
  });

  it("boleto com botões de copiar e abrir", async () => {
    process.env.EVOLUTION_API_KEY = "chave";
    const fn = stubFetch({ key: { id: "B2" } }, 201);
    await sendActionButtons({ instanceId: "luminus-1", token: "" }, "5521999998888", "*Taxa*\nValor: R$ 10,00", [
      { tipo: "link", titulo: "Abrir boleto", valor: "https://b/x.pdf" },
      { tipo: "copiar", titulo: "Copiar código", valor: "123" },
    ]);
    expect(JSON.parse((fn.mock.calls[0] as any)[1].body).buttons).toEqual([
      { type: "url", displayText: "Abrir boleto", url: "https://b/x.pdf" },
      { type: "copy", displayText: "Copiar código", copyCode: "123" },
    ]);
  });

  it("toque num botão: o id vai ao bot e o texto do botão fica na conversa", () => {
    const m = lerMensagemEvolution({
      key: { remoteJid: "5521999998888@s.whatsapp.net", fromMe: false, id: "R1" },
      message: { interactiveResponseMessage: { body: { text: "2ª via do boleto" }, nativeFlowResponseMessage: { name: "quick_reply", paramsJson: '{"id":"1"}' } } },
    })!;
    expect(m.conteudo).toBe("2ª via do boleto");
    expect(m.textoBot).toBe("1");
  });

  it("menu numerado", () => {
    expect(montarMenuNumerado("Escolha:", [{ titulo: "A" }, { titulo: "B", descricao: "desc" }])).toContain("*2* - B — desc");
  });
});
