import { describe, expect, it } from "vitest";
import { criarSnapshotBaseAcordo, valoresBaseDosTitulos, type TituloCalculadoAcordo } from "../shared/snapshot-acordo";

describe("criarSnapshotBaseAcordo", () => {
  it("preserva integralmente a base histórica para a entrada e as parcelas do mesmo acordo", () => {
    const snapshot = criarSnapshotBaseAcordo({
      principal: 10000,
      juros: 73,
      multa: 200,
      correcao: 0,
      honorarios: 1027,
      valorAtualizado: 11301,
      descricao: "Cota condominial 10/2026",
    });

    expect(snapshot).toEqual({
      snapshotPrincipal: 10000,
      snapshotJuros: 73,
      snapshotMulta: 200,
      snapshotCorrecao: 0,
      snapshotHonorarios: 1027,
      snapshotValorAtualizado: 11301,
      snapshotDescricao: "Cota condominial 10/2026",
    });
  });
});

describe("valoresBaseDosTitulos", () => {
  const titulo = (v: Partial<TituloCalculadoAcordo>): TituloCalculadoAcordo => {
    const base = { valorOriginal: 0, juros: 0, multa: 0, corMonetaria: 0, honorario: 0, custasJudiciais: 0, ...v };
    return { ...base, total: base.valorOriginal + base.juros + base.multa + base.corMonetaria + base.honorario + base.custasJudiciais };
  };
  const somaPartes = (s: ReturnType<typeof valoresBaseDosTitulos>) => s.principal + s.juros + s.multa + s.correcao + s.honorarios;

  it("fecha o total quando o arredondamento individual passaria do total (padrão do acordo #21)", () => {
    // Arredondando cada parte: 200999 + 2345 + 4020 + 724 + 20809 = 228897, mas o total exato (2288,9504) arredonda para 228895.
    const t = titulo({ valorOriginal: 2009.99, juros: 23.4451, multa: 40.1951, corMonetaria: 7.2351, honorario: 208.0851 });
    const antes = [t.valorOriginal, t.juros, t.multa, t.corMonetaria, t.honorario].reduce((s, v) => s + Math.round(v * 100), 0);
    expect(antes).toBe(228897);
    const s = valoresBaseDosTitulos([t]);
    expect(s.valorAtualizado).toBe(228895);
    expect(somaPartes(s)).toBe(228895);
    expect(s.principal).toBe(200999);
  });

  it("principal sempre igual à soma exata dos títulos, mesmo com ruído de ponto flutuante", () => {
    const s = valoresBaseDosTitulos([titulo({ valorOriginal: 2009.99 }), titulo({ valorOriginal: 0.1 }), titulo({ valorOriginal: 0.2 })]);
    expect(s.principal).toBe(201029);
    expect(s.valorAtualizado).toBe(201029);
  });

  it("custas entram no total, mas não em nenhuma parte", () => {
    const s = valoresBaseDosTitulos([titulo({ valorOriginal: 100, juros: 1.005, custasJudiciais: 50.004 })]);
    expect(s.valorAtualizado).toBe(15101);
    expect(somaPartes(s)).toBeLessThanOrEqual(s.valorAtualizado);
    expect(s.valorAtualizado - somaPartes(s)).toBe(5000);
  });

  it("em 2.000 combinações aleatórias, as partes fecham o total e ficam a 1 centavo do arredondamento", () => {
    let semente = 7;
    const aleatorio = () => ((semente = (semente * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let n = 0; n < 2000; n++) {
      const titulos = Array.from({ length: 1 + Math.floor(aleatorio() * 6) }, () => titulo({
        valorOriginal: Math.round(aleatorio() * 500000) / 100,
        juros: aleatorio() * 300, multa: aleatorio() * 100, corMonetaria: aleatorio() * 80,
        honorario: aleatorio() * 400, custasJudiciais: aleatorio() < 0.2 ? aleatorio() * 200 : 0,
      }));
      const s = valoresBaseDosTitulos(titulos);
      const exato = (f: keyof TituloCalculadoAcordo) => titulos.reduce((a, t) => a + t[f], 0) * 100;
      const custas = exato("custasJudiciais");
      expect(somaPartes(s)).toBeLessThanOrEqual(s.valorAtualizado);
      expect(Math.abs(s.valorAtualizado - somaPartes(s) - custas)).toBeLessThanOrEqual(1);
      expect(s.principal).toBe(Math.round(exato("valorOriginal")));
      for (const [parte, campo] of [[s.juros, "juros"], [s.multa, "multa"], [s.correcao, "corMonetaria"], [s.honorarios, "honorario"]] as const) {
        expect(Math.abs(parte - Math.round(exato(campo)))).toBeLessThanOrEqual(1);
      }
    }
  });
});
