import { describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({ getDb: async () => null }));

import { contador, getContadoresMenu, tomMaisUrgente } from "./menu-contadores";

describe("contadores do menu", () => {
  it("não mostra número quando não há pendência", () => {
    expect(contador(0, "vencido", "alerta", "alertas")).toBeNull();
    expect(contador(1, "hoje", "tarefa para hoje", "tarefas para hoje")).toEqual({ n: 1, tom: "hoje", dica: "1 tarefa para hoje" });
    expect(contador(3, "neutro", "chamado", "chamados")?.dica).toBe("3 chamados");
  });

  it("escolhe o tom mais urgente", () => {
    expect(tomMaisUrgente(["neutro", "hoje"])).toBe("hoje");
    expect(tomMaisUrgente(["hoje", "vencido", "neutro"])).toBe("vencido");
    expect(tomMaisUrgente([])).toBeNull();
  });

  it("sem banco devolve vazio em vez de erro", async () => {
    await expect(getContadoresMenu({ id: 1, role: "admin", condominioId: null })).resolves.toEqual({});
  });
});
