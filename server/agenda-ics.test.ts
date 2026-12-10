import { describe, expect, it, vi } from "vitest";
vi.mock("./db", () => ({ getDb: async () => null }));
import { gerarIcs } from "./agenda-ics";

describe("gerarIcs", () => {
  const ics = gerarIcs([
    { uid: "prazo-1@x", dia: "2027-03-15", titulo: "Contestação; processo 123, João", categoria: "Prazo fatal", descricao: "linha 1\nlinha 2" },
    { uid: "assembleia-2@x", dia: "2027-03-16", hora: "14:30", titulo: "AGO", categoria: "Audiência/assembleia" },
  ], new Date("2027-03-01T10:00:00Z"));

  it("gera calendário válido com CRLF", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.trim().endsWith("END:VCALENDAR")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  });
  it("prazo fatal é dia inteiro, com lembrete na véspera e texto escapado", () => {
    expect(ics).toContain("DTSTART;VALUE=DATE:20270315");
    expect(ics).toContain("DTEND;VALUE=DATE:20270316");
    expect(ics).toContain("TRIGGER:-P1D");
    expect(ics).toContain("Contestação\\; processo 123\\, João");
    expect(ics).toContain("linha 1\\nlinha 2");
  });
  it("audiência com hora usa o fuso de Brasília e dura 1 hora", () => {
    expect(ics).toContain("DTSTART;TZID=America/Sao_Paulo:20270316T143000");
    expect(ics).toContain("DTEND;TZID=America/Sao_Paulo:20270316T153000");
  });
  it("nenhuma linha passa de 75 octetos", () => {
    const longo = gerarIcs([{ uid: "t@x", dia: "2027-03-15", titulo: "á".repeat(200), categoria: "Tarefa" }]);
    for (const linha of longo.split("\r\n")) expect(Buffer.byteLength(linha)).toBeLessThanOrEqual(75);
  });
});
