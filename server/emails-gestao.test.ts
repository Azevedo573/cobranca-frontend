import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashConteudoEmail } from "./email-service";
import { destinatariosDoRegistro, htmlParaTexto, verificarIntegridade } from "./emails-gestao";

describe("integridade do comprovante", () => {
  const base = { remetente: "cobranca@ex.com", destinatario: "ana@ex.com", destinatariosExtras: JSON.stringify(["ana2@ex.com"]),
    assunto: "Aviso", corpo: "<p>Olá</p>", envioId: "abc" };
  const hash = hashConteudoEmail({ remetente: base.remetente, destinatarios: ["ana@ex.com", "ana2@ex.com"], assunto: "Aviso", corpoHtml: "<p>Olá</p>", envioId: "abc" });
  it("confere quando nada mudou e acusa qualquer alteração", () => {
    expect(verificarIntegridade({ ...base, conteudoHash: hash })).toBe("integro");
    expect(verificarIntegridade({ ...base, corpo: "<p>Olá!</p>", conteudoHash: hash })).toBe("divergente");
    expect(verificarIntegridade({ ...base, destinatario: "outro@ex.com", conteudoHash: hash })).toBe("divergente");
    expect(verificarIntegridade({ ...base, conteudoHash: null })).toBe("sem_hash");
  });
  it("destinatários do registro e texto do HTML", () => {
    expect(destinatariosDoRegistro({ destinatario: "a@x.com", destinatariosExtras: "lixo" })).toEqual(["a@x.com"]);
    expect(htmlParaTexto("<div>Olá&nbsp;<b>Ana</b><br>Total: R$ 1,00<table><tr><td>01/2026</td><td>R$ 1,00</td></tr></table></div>"))
      .toBe("Olá Ana\nTotal: R$ 1,00\n01/2026    R$ 1,00");
  });
});

describe("envio pelo Microsoft 365 com registro de comprovante", () => {
  const atualizacoes: any[] = [];
  beforeEach(() => { atualizacoes.length = 0; vi.resetModules(); });
  function preparar(respostas: Array<{ status: number; body?: any }>) {
    vi.doMock("@azure/msal-node", () => ({ ConfidentialClientApplication: class { acquireTokenByClientCredential = async () => ({ accessToken: "tok", expiresOn: new Date(Date.now() + 3600_000) }); } }));
    vi.doMock("./db", () => ({ getDb: async () => ({
      insert: () => ({ values: async () => [{ insertId: 7 }] }),
      update: () => ({ set: (v: any) => ({ where: async () => { atualizacoes.push(v); } }) }),
      select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ tenantId: "t", clientId: "c", clientSecret: "segredo", emailRemetente: "cobranca@ex.com", nomeRemetente: "Cobrança", ativo: 1 }] }) }) }),
    }) }));
    const chamadas: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      chamadas.push(url.replace("https://graph.microsoft.com/v1.0/users/cobranca%40ex.com", ""));
      const r = respostas.shift() ?? { status: 202 };
      return new Response(r.body ? JSON.stringify(r.body) : null, { status: r.status });
    });
    return chamadas;
  }
  const params = { destinatario: "ana@ex.com", assunto: "A", corpoHtml: "<p>x</p>", devedorId: 1, origem: "regua" as const };

  it("cria a mensagem, guarda o Message-ID e envia", async () => {
    const chamadas = preparar([{ status: 201, body: { id: "MSG1", internetMessageId: "<abc@ex.com>" } }, { status: 202 }]);
    const { enviarEmailMicrosoft365 } = await import("./email-service");
    const r = await enviarEmailMicrosoft365(params);
    expect(r.sucesso).toBe(true);
    expect(chamadas).toEqual(["/messages", "/messages/MSG1/send"]);
    expect(atualizacoes.find(a => a.internetMessageId)).toMatchObject({ graphMessageId: "MSG1", internetMessageId: "<abc@ex.com>" });
    expect(atualizacoes.find(a => a.conteudoHash)?.conteudoHash).toMatch(/^[0-9a-f]{64}$/);
    expect(atualizacoes.at(-1)).toMatchObject({ status: "enviado" });
  });

  it("sem permissão Mail.ReadWrite (403) usa sendMail e continua enviando", async () => {
    const chamadas = preparar([{ status: 403, body: { error: "denied" } }, { status: 202 }]);
    const { enviarEmailMicrosoft365 } = await import("./email-service");
    expect((await enviarEmailMicrosoft365(params)).sucesso).toBe(true);
    expect(chamadas).toEqual(["/messages", "/sendMail"]);
    expect((await enviarEmailMicrosoft365(params)).sucesso).toBe(true);
    expect(chamadas.slice(2)).toEqual(["/sendMail"]); // não tenta criar rascunho de novo
  });

  it("falha no envio fica registrada como erro", async () => {
    preparar([{ status: 201, body: { id: "M2", internetMessageId: "<m2@ex.com>" } }, { status: 500, body: { error: "x" } }]);
    const { enviarEmailMicrosoft365 } = await import("./email-service");
    const r = await enviarEmailMicrosoft365(params);
    expect(r.sucesso).toBe(false);
    expect(atualizacoes.at(-1)).toMatchObject({ status: "erro" });
  });
});

describe("título da etapa", () => {
  it("remove variáveis do modelo", async () => {
    const { tituloEtapaLimpo } = await import("./emails-gestao");
    expect(tituloEtapaLimpo("Aviso de débito em aberto - {{condominio}}")).toBe("Aviso de débito em aberto");
    expect(tituloEtapaLimpo("{{nome}}")).toBe("{{nome}}");
    expect(tituloEtapaLimpo(null)).toBeNull();
  });
});
