import { describe, expect, it } from "vitest";
import { CalendarioForense, calcularPrazo, dataInternaUtil, feriadosDoAno, pascoa } from "../shared/dias-uteis";

describe("feriados", () => {
  it("calcula a Páscoa e os feriados móveis", () => {
    expect(pascoa(2026)).toBe("2026-04-05");
    expect(pascoa(2027)).toBe("2027-03-28");
    const f = feriadosDoAno(2026);
    expect(f.get("2026-02-16")).toMatch(/Carnaval/);
    expect(f.get("2026-02-17")).toMatch(/Carnaval/);
    expect(f.get("2026-04-03")).toBe("Sexta-feira Santa");
    expect(f.get("2026-06-04")).toBe("Corpus Christi");
    expect(f.get("2026-04-23")).toMatch(/São Jorge/);
  });
  it("trata recesso e suspensões cadastradas como dias não úteis", () => {
    const cal = new CalendarioForense([{ inicio: "2026-05-11", fim: "2026-05-12", descricao: "Sistema fora do ar" }]);
    expect(cal.motivoNaoUtil("2026-12-22")).toMatch(/Recesso/);
    expect(cal.motivoNaoUtil("2027-01-20")).toMatch(/Recesso/);
    expect(cal.ehUtil("2027-01-21")).toBe(true);
    expect(cal.motivoNaoUtil("2026-05-12")).toBe("Sistema fora do ar");
    expect(cal.ehUtil("2026-05-13")).toBe(true);
  });
});

describe("calcularPrazo", () => {
  it("exclui o dia da publicação e conta só dias úteis", () => {
    const r = calcularPrazo({ data: "2026-03-06", dias: 15, contagem: "uteis" });
    expect(r.inicioContagem).toBe("2026-03-09");
    expect(r.vencimento).toBe("2026-03-27");
  });
  it("pula Tiradentes e São Jorge", () => {
    expect(calcularPrazo({ data: "2026-04-17", dias: 5, contagem: "uteis" }).vencimento).toBe("2026-04-28");
  });
  it("respeita o recesso de 20/12 a 20/01", () => {
    expect(calcularPrazo({ data: "2026-12-18", dias: 5, contagem: "uteis" }).vencimento).toBe("2027-01-27");
  });
  it("considera publicada no dia útil seguinte à disponibilização no DJe", () => {
    const r = calcularPrazo({ data: "2026-03-05", dias: 15, contagem: "uteis", disponibilizacao: true });
    expect(r.publicacao).toBe("2026-03-06");
    expect(r.vencimento).toBe("2026-03-27");
  });
  it("prorroga prazo em dias corridos que vence em fim de semana", () => {
    // 2026-03-06 sexta → começa 09/03; 6 dias corridos terminam em 14/03 (sábado) → segunda 16/03.
    expect(calcularPrazo({ data: "2026-03-06", dias: 6, contagem: "corridos" }).vencimento).toBe("2026-03-16");
  });
  it("aplica suspensões no meio da contagem", () => {
    const r = calcularPrazo({ data: "2026-03-06", dias: 5, contagem: "uteis",
      suspensoes: [{ inicio: "2026-03-10", fim: "2026-03-10", descricao: "Suspensão" }] });
    expect(r.vencimento).toBe("2026-03-16");
    expect(r.diasNaoUteis.map(d => d.dia)).toContain("2026-03-10");
  });
});

describe("dataInternaUtil", () => {
  it("volta dias úteis pulando o fim de semana", () => {
    expect(dataInternaUtil("2027-03-15", 2)).toBe("2027-03-11");
    expect(dataInternaUtil("2027-03-15", 0)).toBe("2027-03-15");
  });
});

import { somarUteis } from "../shared/dias-uteis";
describe("somarUteis (datas dos fluxos)", () => {
  it("mantém o início quando é útil e avança só dias úteis", () => {
    expect(somarUteis("2026-03-06", 0)).toBe("2026-03-06");
    expect(somarUteis("2026-03-06", 1)).toBe("2026-03-09");
    expect(somarUteis("2026-03-07", 0)).toBe("2026-03-09");
    expect(somarUteis("2026-04-20", 2)).toBe("2026-04-24");
  });
});
