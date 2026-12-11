import { describe, expect, it } from "vitest";
import {
  assuntoValido, calcularPrazoResposta, ehDiaUtil, formatarProtocolo, lerConfigSla, situacaoPrazo,
} from "../shared/chamados";
import { ladoDoPapel, senhaProvisoria, validarAnexos } from "./chamados";
import { validarSenhaDeUsuario } from "./user-management-security";
import { urlBaseDoPedido, layoutEmail } from "./chamados-avisos";

// Horários em BRT (UTC-3)
const brt = (iso: string) => new Date(`${iso}-03:00`);

describe("prazo de primeira resposta", () => {
  it("normal: 1 dia útil, mesmo horário", () => {
    // quarta 10:00 → quinta 10:00
    expect(calcularPrazoResposta(brt("2026-03-11T10:00:00"), "normal").toISOString()).toBe(brt("2026-03-12T10:00:00").toISOString());
  });
  it("normal: sexta pula o fim de semana", () => {
    expect(calcularPrazoResposta(brt("2026-03-13T18:30:00"), "normal").toISOString()).toBe(brt("2026-03-16T18:30:00").toISOString());
  });
  it("normal: aberto no sábado conta a partir das 9h do próximo dia útil", () => {
    // sábado → começa segunda 09:00 → prazo terça 09:00
    expect(calcularPrazoResposta(brt("2026-03-14T11:00:00"), "normal").toISOString()).toBe(brt("2026-03-17T09:00:00").toISOString());
  });
  it("normal: pula feriado (Tiradentes 21/04/2026, terça)", () => {
    expect(ehDiaUtil(brt("2026-04-21T12:00:00").getTime())).toBe(false);
    expect(calcularPrazoResposta(brt("2026-04-20T15:00:00"), "normal").toISOString()).toBe(brt("2026-04-22T15:00:00").toISOString());
  });
  it("urgente: horas corridas", () => {
    expect(calcularPrazoResposta(brt("2026-03-14T22:00:00"), "urgente").toISOString()).toBe(brt("2026-03-15T02:00:00").toISOString());
  });
  it("configuração por variável de ambiente, com limites", () => {
    expect(lerConfigSla({ CHAMADOS_SLA_NORMAL_DIAS_UTEIS: "2", CHAMADOS_SLA_URGENTE_HORAS: "8" })).toEqual({ diasUteisNormal: 2, horasUrgente: 8 });
    expect(lerConfigSla({ CHAMADOS_SLA_NORMAL_DIAS_UTEIS: "abc", CHAMADOS_SLA_URGENTE_HORAS: "0" })).toEqual({ diasUteisNormal: 1, horasUrgente: 4 });
    expect(calcularPrazoResposta(brt("2026-03-11T10:00:00"), "normal", { diasUteisNormal: 2, horasUrgente: 4 }).toISOString())
      .toBe(brt("2026-03-13T10:00:00").toISOString());
  });
});

describe("situação do prazo", () => {
  const agora = brt("2026-03-11T12:00:00");
  it("classifica atrasado, vencendo e no prazo", () => {
    expect(situacaoPrazo({ status: "aberto", prazoResposta: brt("2026-03-11T11:00:00"), primeiraRespostaEm: null }, agora)).toBe("atrasado");
    expect(situacaoPrazo({ status: "aberto", prazoResposta: brt("2026-03-11T13:00:00"), primeiraRespostaEm: null }, agora)).toBe("vencendo");
    expect(situacaoPrazo({ status: "aberto", prazoResposta: brt("2026-03-12T12:00:00"), primeiraRespostaEm: null }, agora)).toBe("no_prazo");
  });
  it("respondido dentro ou fora do prazo", () => {
    const prazo = brt("2026-03-11T11:00:00");
    expect(situacaoPrazo({ status: "em_andamento", prazoResposta: prazo, primeiraRespostaEm: brt("2026-03-11T10:00:00") }, agora)).toBe("respondido_no_prazo");
    expect(situacaoPrazo({ status: "em_andamento", prazoResposta: prazo, primeiraRespostaEm: brt("2026-03-11T11:30:00") }, agora)).toBe("respondido_fora");
    expect(situacaoPrazo({ status: "cancelado", prazoResposta: prazo, primeiraRespostaEm: null }, agora)).toBe("encerrado");
  });
});

describe("catálogo e protocolo", () => {
  it("valida assunto dentro da área", () => {
    expect(assuntoValido("juridico", "notificacao")).toBe(true);
    expect(assuntoValido("cobranca", "notificacao")).toBe(false);
    expect(assuntoValido("xyz", "outro")).toBe(false);
    expect(assuntoValido("cobranca", "toString")).toBe(false);
  });
  it("formata o protocolo", () => {
    expect(formatarProtocolo(42, new Date("2026-12-11T12:00:00Z"))).toBe("CH-2026-00042");
  });
  it("lado do usuário", () => {
    expect(ladoDoPapel("sindico")).toBe("condominio");
    expect(ladoDoPapel("admin")).toBe("escritorio");
    expect(ladoDoPapel("cobrador")).toBe("escritorio");
  });
});

describe("anexos", () => {
  const b64 = (s: string) => Buffer.from(s).toString("base64");
  it("aceita tipos permitidos e define o tipo pela extensão", () => {
    const [a] = validarAnexos([{ nome: "ata.PDF", base64: b64("%PDF-1.4 teste") }]);
    expect(a.mimeType).toBe("application/pdf");
    expect(a.tamanho).toBe(14);
    expect(a.sha256).toHaveLength(64);
  });
  it("aceita data URL", () => {
    const [a] = validarAnexos([{ nome: "foto.jpg", base64: `data:image/jpeg;base64,${b64("abc")}` }]);
    expect(Buffer.from(a.base64, "base64").toString()).toBe("abc");
  });
  it("recusa tipos perigosos, vazios, grandes e excesso de arquivos", () => {
    expect(() => validarAnexos([{ nome: "pagina.html", base64: b64("<script>") }])).toThrow(/não permitido/);
    expect(() => validarAnexos([{ nome: "x.svg", base64: b64("<svg/>") }])).toThrow(/não permitido/);
    expect(() => validarAnexos([{ nome: "semextensao", base64: b64("a") }])).toThrow(/não permitido/);
    expect(() => validarAnexos([{ nome: "a.pdf", base64: "" }])).toThrow(/vazio/);
    expect(() => validarAnexos([{ nome: "a.pdf", base64: Buffer.alloc(5 * 1024 * 1024 + 1).toString("base64") }])).toThrow(/acima/);
    expect(() => validarAnexos(Array.from({ length: 6 }, () => ({ nome: "a.pdf", base64: b64("x") })))).toThrow(/máximo/);
  });
  it("limpa caminhos do nome do arquivo", () => {
    const [a] = validarAnexos([{ nome: "..\\..\\etc/passwd.txt", base64: b64("x") }]);
    expect(a.nome).not.toMatch(/[\\/]/);
  });
});

describe("convite e e-mails", () => {
  it("senha provisória atende à política de senha", () => {
    for (let i = 0; i < 20; i++) expect(validarSenhaDeUsuario(senhaProvisoria())).toBeNull();
  });
  it("URL base pelo pedido, respeitando proxy", () => {
    const antes = { p: process.env.PUBLIC_URL, v: process.env.VITE_APP_URL };
    delete process.env.PUBLIC_URL; delete process.env.VITE_APP_URL;
    try {
      expect(urlBaseDoPedido({ headers: { host: "luminus.exemplo.com.br", "x-forwarded-proto": "https" } })).toBe("https://luminus.exemplo.com.br");
      process.env.PUBLIC_URL = "https://site.exemplo/";
      expect(urlBaseDoPedido({ headers: { host: "outro" } })).toBe("https://site.exemplo");
    } finally {
      if (antes.p === undefined) delete process.env.PUBLIC_URL; else process.env.PUBLIC_URL = antes.p;
      if (antes.v !== undefined) process.env.VITE_APP_URL = antes.v;
    }
  });
  it("escapa conteúdo no layout do e-mail", () => {
    const html = layoutEmail("<b>x</b>", "<p>ok</p>", { texto: "Abrir", url: "https://a/b?c=1&d=2" });
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(html).toContain("c=1&amp;d=2");
  });
});
