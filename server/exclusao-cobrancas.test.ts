import { describe, expect, it } from "vitest";
import { motivoBloqueioExclusao } from "./exclusao-cobrancas";

describe("travas de exclusão de débitos", () => {
  const base = { id: 1, status: "pendente", btgCollectionId: null, btgStatus: null, statusRemessa: "nao_enviado" };

  it("permite excluir débito em aberto sem acordo nem boleto registrado", () => {
    expect(motivoBloqueioExclusao(base, false)).toBeNull();
    expect(motivoBloqueioExclusao({ ...base, status: "cancelado" }, false)).toBeNull();
  });

  it("bloqueia débito pago ou em acordo", () => {
    for (const status of ["pago", "acordo", "em_acordo", "acordo_atrasado"]) {
      expect(motivoBloqueioExclusao({ ...base, status }, false)).not.toBeNull();
    }
  });

  it("bloqueia débito vinculado a acordo não cancelado", () => {
    expect(motivoBloqueioExclusao(base, true)).toMatch(/acordo/);
  });

  it("bloqueia boleto BTG ativo, mas não cancelado/expirado", () => {
    expect(motivoBloqueioExclusao({ ...base, btgCollectionId: "x", btgStatus: "CREATED" }, false)).toMatch(/BTG/);
    expect(motivoBloqueioExclusao({ ...base, btgCollectionId: "x", btgStatus: null }, false)).toMatch(/BTG/);
    expect(motivoBloqueioExclusao({ ...base, btgCollectionId: "x", btgStatus: "CANCELED" }, false)).toBeNull();
    expect(motivoBloqueioExclusao({ ...base, btgCollectionId: "x", btgStatus: "expired" }, false)).toBeNull();
  });

  it("bloqueia boleto em remessa CNAB gerada, enviada ou com retorno", () => {
    expect(motivoBloqueioExclusao({ ...base, statusRemessa: "remessa_gerada" }, false)).toMatch(/CNAB/);
    expect(motivoBloqueioExclusao({ ...base, statusRemessa: "enviado" }, false)).toMatch(/CNAB/);
    expect(motivoBloqueioExclusao({ ...base, statusRemessa: "retorno_recebido" }, false)).toMatch(/CNAB/);
    expect(motivoBloqueioExclusao({ ...base, statusRemessa: null }, false)).toBeNull();
  });
});
