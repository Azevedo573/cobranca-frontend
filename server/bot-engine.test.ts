import { describe, expect, it } from "vitest";
import { ultimaAtividadeDaSessao } from "./bot-engine";

describe("ultimaAtividadeDaSessao", () => {
  it("usa a hora guardada nos dados, sem depender do fuso do banco", () => {
    const em = Date.UTC(2026, 11, 14, 11, 54);
    // Coluna lida 3 h atrás (MariaDB em -03:00 lido como UTC)
    const updatedAt = new Date(em - 3 * 60 * 60_000);
    expect(ultimaAtividadeDaSessao({ dados: { v: 2, em, estado: {} }, updatedAt })).toBe(em);
    expect(ultimaAtividadeDaSessao({ dados: JSON.stringify({ v: 2, em, estado: {} }), updatedAt })).toBe(em);
  });

  it("sessões antigas, sem a hora nos dados, usam updatedAt", () => {
    const updatedAt = new Date("2026-12-14T08:54:00Z");
    expect(ultimaAtividadeDaSessao({ dados: { v: 2, estado: {} }, updatedAt })).toBe(updatedAt.getTime());
    expect(ultimaAtividadeDaSessao({ dados: null, updatedAt })).toBe(updatedAt.getTime());
  });
});
