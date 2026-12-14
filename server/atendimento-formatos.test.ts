import { describe, expect, it } from "vitest";
import { duracaoCurta, quandoCurto, rotuloDia, telefoneLegivel, textoSemFormatacao, trechosWhatsApp } from "@shared/atendimento-formatos";

describe("trechosWhatsApp", () => {
  it("negrito, itálico e riscado", () => {
    expect(trechosWhatsApp("digite o *CPF* agora")).toEqual([
      { t: "texto", v: "digite o " },
      { t: "negrito", filhos: [{ t: "texto", v: "CPF" }] },
      { t: "texto", v: " agora" },
    ]);
    expect(trechosWhatsApp("_Escolha uma opção abaixo._")).toEqual([{ t: "italico", filhos: [{ t: "texto", v: "Escolha uma opção abaixo." }] }]);
    expect(trechosWhatsApp("~antigo~")).toEqual([{ t: "riscado", filhos: [{ t: "texto", v: "antigo" }] }]);
  });

  it("marcadores aninhados e números de menu", () => {
    expect(trechosWhatsApp("*_oi_*")).toEqual([{ t: "negrito", filhos: [{ t: "italico", filhos: [{ t: "texto", v: "oi" }] }] }]);
    expect(trechosWhatsApp("*1* - Voltar")).toEqual([{ t: "negrito", filhos: [{ t: "texto", v: "1" }] }, { t: "texto", v: " - Voltar" }]);
  });

  it("não formata no meio de palavra, com espaço nas pontas ou entre linhas", () => {
    expect(textoSemFormatacao("arquivo_final_2026.pdf")).toBe("arquivo_final_2026.pdf");
    expect(trechosWhatsApp("2 * 3 * 4")).toEqual([{ t: "texto", v: "2 * 3 * 4" }]);
    expect(trechosWhatsApp("*início\nfim*")).toEqual([{ t: "texto", v: "*início\nfim*" }]);
  });

  it("links (sem a pontuação final) e sem formatar o link", () => {
    expect(trechosWhatsApp("Boleto: https://exemplo.com/a_b_c.pdf.")).toEqual([
      { t: "texto", v: "Boleto: " },
      { t: "link", v: "https://exemplo.com/a_b_c.pdf" },
      { t: "texto", v: "." },
    ]);
  });

  it("bloco ``` vira monoespaçado", () => {
    expect(trechosWhatsApp("código: ```1234 *5*```")).toEqual([{ t: "texto", v: "código: " }, { t: "mono", v: "1234 *5*" }]);
  });

  it("texto vazio", () => {
    expect(trechosWhatsApp(null)).toEqual([]);
    expect(textoSemFormatacao("Valor: *R$ 10,00*")).toBe("Valor: R$ 10,00");
  });
});

describe("datas", () => {
  // 14/12/2026 10:00 em Brasília
  const agora = new Date("2026-12-14T13:00:00Z");
  it("rótulo do dia no horário de Brasília", () => {
    expect(rotuloDia("2026-12-14T03:30:00Z", agora)).toBe("Hoje"); // 00:30 em Brasília
    expect(rotuloDia("2026-12-14T02:30:00Z", agora)).toBe("Ontem"); // 23:30 do dia 13
    expect(rotuloDia("2026-12-10T15:00:00Z", agora)).toBe("Quinta-feira");
    expect(rotuloDia("2026-11-30T15:00:00Z", agora)).toBe("30 de novembro");
    expect(rotuloDia("2025-11-30T15:00:00Z", agora)).toBe("30 de novembro de 2025");
  });
  it("quando curto na lista", () => {
    expect(quandoCurto("2026-12-14T12:05:00Z", agora)).toBe("09:05");
    expect(quandoCurto("2026-12-13T12:05:00Z", agora)).toBe("Ontem");
    expect(quandoCurto("2026-11-01T12:05:00Z", agora)).toBe("01/11");
    expect(quandoCurto(null, agora)).toBe("");
  });
  it("duração curta", () => {
    const t = agora.getTime();
    expect(duracaoCurta(t - 20_000, t)).toBe("agora");
    expect(duracaoCurta(t - 6 * 60_000, t)).toBe("6 min");
    expect(duracaoCurta(t - 130 * 60_000, t)).toBe("2 h 10 min");
    expect(duracaoCurta(t - 120 * 60_000, t)).toBe("2 h");
    expect(duracaoCurta(t - 50 * 3_600_000, t)).toBe("2 dias");
  });
});

describe("telefoneLegivel", () => {
  it("formata celular e fixo do Brasil", () => {
    expect(telefoneLegivel("5511987654321")).toBe("+55 (11) 98765-4321");
    expect(telefoneLegivel("551133334444")).toBe("+55 (11) 3333-4444");
    expect(telefoneLegivel("5511987654321@s.whatsapp.net")).toBe("+55 (11) 98765-4321");
    expect(telefoneLegivel("447911123456")).toBe("447911123456");
  });
});
