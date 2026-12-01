import { describe, expect, it } from "vitest";
import { getCondominiosAvailability, selectActiveCondominios } from "../client/src/lib/user-form-escopo";

// Projection shaped like the real condominios.list DTO: condominium has statusCadastro,
// not the user/link isActive flag. All records are synthetic and never reach a backend.
const condominios = [
  { id: 1, name: "Ativo sintético", statusCadastro: "ativo" as const },
  { id: 2, name: "Inativo sintético", statusCadastro: "inativo" as const },
  { id: 3, name: "Arquivado sintético", statusCadastro: "arquivado" as const },
  { id: 4, name: "Outro ativo sintético", statusCadastro: "ativo" as const },
];

describe("user form: active condominium DTO selection", () => {
  it("retains active records without an isActive field and excludes inactive/archived", () => {
    expect(condominios.every(condominio => !("isActive" in condominio))).toBe(true);
    const ativos = selectActiveCondominios(condominios);
    expect(ativos.map(condominio => condominio.id)).toEqual([1, 4]);
    expect(ativos[0]).toBe(condominios[0]);
    expect(ativos[1].name).toBe("Outro ativo sintético");
  });
  it("does not mutate the original API result", () => {
    const original = condominios.map(condominio => ({ ...condominio }));
    const ativos = selectActiveCondominios(condominios);
    expect(ativos).not.toBe(condominios);
    expect(condominios).toEqual(original);
  });
  it("trusts statusCadastro exclusively even if an obsolete isActive is present", () => {
    expect(selectActiveCondominios([
      { id: 1, statusCadastro: "ativo", isActive: 0 },
      { id: 2, statusCadastro: "inativo", isActive: 1 },
      { id: 3, statusCadastro: "arquivado", isActive: 1 },
      { id: 4, statusCadastro: null, isActive: 1 },
    ]).map(condominio => condominio.id)).toEqual([1]);
  });
  it("does not interpret missing or unknown status as active", () => {
    expect(selectActiveCondominios([
      { id: 1, statusCadastro: undefined },
      { id: 2, statusCadastro: "ATIVO" },
      { id: 3, statusCadastro: "desconhecido" },
    ])).toEqual([]);
  });
  it("returns no records for an unavailable or truly empty result, without granting scope", () => {
    expect(selectActiveCondominios(undefined)).toEqual([]);
    expect(selectActiveCondominios([])).toEqual([]);
  });
});

describe("user form: condominium query states", () => {
  const ready = { loading: false, error: false, activeCount: 0 };
  it("does not report empty while the query is loading", () => {
    expect(getCondominiosAvailability({ ...ready, loading: true })).toBe("loading");
  });
  it("does not report empty while the query failed", () => {
    expect(getCondominiosAvailability({ ...ready, error: true })).toBe("error");
  });
  it("prioritizes an error during a retry rather than showing absence", () => {
    expect(getCondominiosAvailability({ ...ready, loading: true, error: true })).toBe("error");
  });
  it("does not treat stale records during refetch as ready", () => {
    expect(getCondominiosAvailability({ ...ready, loading: true, activeCount: 2 })).toBe("loading");
  });
  it("reports empty only when a completed successful query has no active records", () => {
    expect(getCondominiosAvailability(ready)).toBe("empty");
  });
  it("reports ready for completed successful active records", () => {
    expect(getCondominiosAvailability({ ...ready, activeCount: selectActiveCondominios(condominios).length })).toBe("ready");
  });
});
