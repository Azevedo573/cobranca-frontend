import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";

// Carteira do usuário vinda do banco: o síndico de teste só tem vínculo com o condomínio 18.
const mocks = vi.hoisted(() => ({
  carteira: vi.fn(),
  assertDevedor: vi.fn(),
  buscarPrioridade: vi.fn(),
  enviarEmail: vi.fn(),
}));

vi.mock("./tenant-guard", async (original) => ({
  ...(await original<typeof import("./tenant-guard")>()),
  getCarteiraCondominialAtual: mocks.carteira,
  assertDevedorAcessivel: mocks.assertDevedor,
}));
vi.mock("./db-scoring", async (original) => ({
  ...(await original<typeof import("./db-scoring")>()),
  buscarDevedoresPorPrioridade: mocks.buscarPrioridade,
}));
vi.mock("./email-service", async (original) => ({
  ...(await original<typeof import("./email-service")>()),
  enviarEmailMicrosoft365: mocks.enviarEmail,
}));

import { appRouter } from "./routers";
import { prepararFiltroRelatorio } from "./db-relatorios-extra";

function contexto(role: "sindico" | "cobrador" | "advogado", condominioId: number | null = 18): TrpcContext {
  return {
    user: {
      id: 40, openId: `${role}-teste`, email: `${role}@example.com`, name: `${role} teste`,
      loginMethod: "custom", role, condominioId,
      createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date(),
    } as TrpcContext["user"],
    req: { headers: {}, protocol: "https" } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

const naoEncontrado = Object.assign(new Error("Devedor não encontrado"), { code: "NOT_FOUND" });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.carteira.mockImplementation(async (actor: { id: number; role: string; condominioId: number | null }) => ({
    actor: { ...actor, escopoCondominios: null }, escopo: null, ids: [18],
  }));
  mocks.buscarPrioridade.mockResolvedValue([]);
});

describe("Painel executivo e configuração de e-mail: só administrador", () => {
  it.each(["sindico", "cobrador", "advogado"] as const)("recusa %s", async (role) => {
    const caller = appRouter.createCaller(contexto(role));
    await expect(caller.executivo.kpisEstrategicos({})).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.executivo.funilCobranca({})).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.executivo.produtividadeEquipe({})).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.executivo.painelPerdas({})).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.executivo.performanceCarteira({})).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.executivo.carteiraEmAberto()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.emailConfig.get()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.emailConfig.save({
      tenantId: "t", clientId: "c", clientSecret: "s", emailRemetente: "x@example.com", nomeRemetente: "X",
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.emailConfig.testar()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("Relatórios: síndico só vê condomínios com vínculo", () => {
  it("restringe ao vínculo quando nenhum condomínio é informado", async () => {
    await expect(prepararFiltroRelatorio(contexto("sindico").user!, {})).resolves.toEqual({ condominioIds: [18] });
  });

  it("aceita o condomínio do próprio vínculo", async () => {
    await expect(prepararFiltroRelatorio(contexto("sindico").user!, { condominioId: 18 })).resolves.toEqual({ condominioIds: [18] });
  });

  it("recusa condomínio de outro cliente", async () => {
    await expect(prepararFiltroRelatorio(contexto("sindico").user!, { condominioId: 16 })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("recusa síndico sem vínculo ativo", async () => {
    mocks.carteira.mockResolvedValueOnce({ actor: {}, escopo: null, ids: [] });
    await expect(prepararFiltroRelatorio(contexto("sindico").user!, {})).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("mantém o contrato legado da equipe do escritório (escopo NULL)", async () => {
    await expect(prepararFiltroRelatorio(contexto("advogado").user!, { condominioId: 16 })).resolves.toBeUndefined();
  });

  it("a rota de extrato recusa condomínio alheio antes de consultar o banco", async () => {
    const caller = appRouter.createCaller(contexto("sindico"));
    await expect(caller.relatorios.extrato({ condominioId: 16 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.relatorios.listarUnidades({ condominioId: 16 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.relatorios.recuperacao({ condominioId: 16 })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("Casos prioritários (scoring)", () => {
  it("recusa condomínio alheio para síndico", async () => {
    const caller = appRouter.createCaller(contexto("sindico"));
    await expect(caller.scoring.listarPorPrioridade({ condominioId: 16 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.buscarPrioridade).not.toHaveBeenCalled();
  });

  it("sem condomínio informado, filtra pelos vínculos do síndico", async () => {
    const caller = appRouter.createCaller(contexto("sindico"));
    await caller.scoring.listarPorPrioridade({});
    expect(mocks.buscarPrioridade).toHaveBeenCalledWith(undefined, [18]);
  });

  it("equipe com escopo legado continua sem filtro", async () => {
    const caller = appRouter.createCaller(contexto("advogado", null));
    await caller.scoring.listarPorPrioridade({ condominioId: 16 });
    expect(mocks.buscarPrioridade).toHaveBeenCalledWith(16, undefined);
  });

  it("síndico não recalcula score de devedor alheio", async () => {
    mocks.assertDevedor.mockRejectedValueOnce(naoEncontrado);
    const caller = appRouter.createCaller(contexto("sindico"));
    await expect(caller.scoring.atualizarScore({ devedorId: 1 })).rejects.toThrow("Devedor não encontrado");
  });
});

describe("Envio de e-mail exige acesso ao devedor", () => {
  it("não envia para devedor fora do alcance do usuário", async () => {
    mocks.assertDevedor.mockRejectedValueOnce(naoEncontrado);
    const caller = appRouter.createCaller(contexto("sindico"));
    await expect(caller.email.enviar({
      devedorId: 1, destinatario: "devedor@example.com", assunto: "Teste", corpoHtml: "<p>Teste</p>",
    })).rejects.toThrow("Devedor não encontrado");
    expect(mocks.enviarEmail).not.toHaveBeenCalled();
  });
});
