import { describe, expect, it } from "vitest";
import { dentroDaJanelaDeEnvio, executarTodasReguas, horaEmBrasilia, janelaDeEnvio, normalizarErroRegua } from "./job-regua";

describe("normalizarErroRegua", () => {
  it("mantém uma mensagem de erro legível em uma única linha", () => {
    expect(normalizarErroRegua(new Error("  Falha\n  na régua  "))).toBe("Falha na régua");
  });

  it("limita mensagens longas no histórico operacional", () => {
    expect(normalizarErroRegua("x".repeat(1_500))).toHaveLength(1_000);
  });
});

describe("janela de envio da execução agendada", () => {
  const utc = (h: number) => new Date(Date.UTC(2026, 11, 14, h, 30));
  it("usa o horário de Brasília (UTC-3)", () => {
    expect(horaEmBrasilia(utc(3))).toBe(0);
    expect(horaEmBrasilia(utc(14))).toBe(11);
  });
  it("padrão: das 8h às 20h", () => {
    delete process.env.REGUA_HORA_INICIO; delete process.env.REGUA_HORA_FIM;
    expect(janelaDeEnvio()).toEqual({ inicio: 8, fim: 20 });
    expect(dentroDaJanelaDeEnvio(utc(3))).toBe(false);   // 0h30
    expect(dentroDaJanelaDeEnvio(utc(10))).toBe(false);  // 7h30
    expect(dentroDaJanelaDeEnvio(utc(11))).toBe(true);   // 8h30
    expect(dentroDaJanelaDeEnvio(utc(22))).toBe(true);   // 19h30
    expect(dentroDaJanelaDeEnvio(utc(23))).toBe(false);  // 20h30
  });
  it("ajustável por variável; valores inválidos voltam ao padrão", () => {
    process.env.REGUA_HORA_INICIO = "0"; process.env.REGUA_HORA_FIM = "24";
    expect(dentroDaJanelaDeEnvio(utc(3))).toBe(true);
    process.env.REGUA_HORA_INICIO = "21"; process.env.REGUA_HORA_FIM = "7";
    expect(janelaDeEnvio()).toEqual({ inicio: 8, fim: 20 });
    process.env.REGUA_HORA_INICIO = "abc";
    delete process.env.REGUA_HORA_FIM;
    expect(janelaDeEnvio()).toEqual({ inicio: 8, fim: 20 });
    delete process.env.REGUA_HORA_INICIO;
  });
  it("fora do horário a execução agendada não toca no banco", async () => {
    const r = await executarTodasReguas({ agora: utc(3) });
    expect(r).toEqual({ totalReguas: 0, totalDisparos: 0, totalIgnorados: 0, erros: [], foraDoHorario: true });
  });
});
