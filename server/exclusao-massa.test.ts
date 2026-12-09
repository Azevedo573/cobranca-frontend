import { describe, expect, it } from "vitest";
import { motivoBloqueioDevedor } from "./exclusao-massa";

const livre = { acordosAtivos: 0, custas: 0, demandas: 0, cobrancasBloqueadas: [] };

describe("travas de exclusão de devedor", () => {
  it("permite excluir devedor sem acordo, custas, demanda nem cobrança travada", () => {
    expect(motivoBloqueioDevedor(livre)).toBeNull();
  });

  it("bloqueia devedor com acordo não cancelado", () => {
    expect(motivoBloqueioDevedor({ ...livre, acordosAtivos: 1 })).toMatch(/acordo/);
  });

  it("bloqueia devedor com cobrança travada e informa quantas", () => {
    const m = motivoBloqueioDevedor({ ...livre, cobrancasBloqueadas: [{ id: 1, motivo: "débito já pago" }, { id: 2, motivo: "débito já pago" }] });
    expect(m).toMatch(/^2 cobrança\(s\) com trava \(débito já pago\)$/);
  });

  it("bloqueia devedor com custas judiciais ou demanda jurídica", () => {
    expect(motivoBloqueioDevedor({ ...livre, custas: 1 })).toMatch(/custas/);
    expect(motivoBloqueioDevedor({ ...livre, demandas: 2 })).toMatch(/demanda/);
  });
});
