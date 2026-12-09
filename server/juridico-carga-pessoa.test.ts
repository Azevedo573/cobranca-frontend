import { describe, expect, it } from "vitest";
import { montarCargaPorPessoa } from "./juridico-tarefas-consultas";

const base = { pendentes: 0, emAndamento: 0, emRevisao: 0, bloqueadas: 0, abertas: 0, atrasadas: 0,
  vencemHoje: 0, vencem7dias: 0, concluidas7dias: 0, concluidas30dias: 0, ultimaAtividade: null };

describe("montarCargaPorPessoa", () => {
  it("converte números vindos do MySQL como string e nomeia linhas sem responsável", () => {
    const [sem, ana] = montarCargaPorPessoa([
      { ...base, responsavelId: 7, responsavelNome: "Ana", abertas: "3", atrasadas: "1", ultimaAtividade: "2026-12-01T10:00:00Z" },
      { ...base, responsavelId: null, responsavelNome: null, abertas: "2" },
    ]);
    expect(sem).toMatchObject({ responsavelId: null, responsavelNome: "Sem responsável", abertas: 2 });
    expect(ana).toMatchObject({ responsavelId: 7, responsavelNome: "Ana", abertas: 3, atrasadas: 1 });
    expect(ana.ultimaAtividade).toBeInstanceOf(Date);
  });

  it("ordena sem responsável primeiro, depois mais atrasadas, depois mais abertas", () => {
    const r = montarCargaPorPessoa([
      { ...base, responsavelId: 1, responsavelNome: "Bia", abertas: 9, atrasadas: 0 },
      { ...base, responsavelId: 2, responsavelNome: "Caio", abertas: 1, atrasadas: 2 },
      { ...base, responsavelId: 3, responsavelNome: "", abertas: 5, atrasadas: 0 },
      { ...base, responsavelId: null, responsavelNome: null, abertas: 1 },
    ]);
    expect(r.map(l => l.responsavelNome)).toEqual(["Sem responsável", "Caio", "Bia", "Usuário #3"]);
  });
});
