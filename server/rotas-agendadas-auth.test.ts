import { describe, expect, it, vi } from "vitest";
import { chaveConfere, chaveConfigurada, chaveRecebida, criarProtecaoRotasAgendadas } from "./rotas-agendadas-auth";

const CHAVE = "k".repeat(40);

function chamar(env: NodeJS.ProcessEnv, headers: Record<string, string> = {}) {
  const req = { headers, method: "POST", originalUrl: "/api/scheduled/cancelamento-auto?x=1", ip: "203.0.113.9" } as any;
  const res: any = { statusCode: 200, body: undefined };
  res.status = vi.fn((c: number) => { res.statusCode = c; return res; });
  res.json = vi.fn((b: unknown) => { res.body = b; return res; });
  const next = vi.fn();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  criarProtecaoRotasAgendadas(env)(req, res, next);
  return { res, next };
}

describe("proteção das rotas /api/scheduled", () => {
  it("sem chave configurada, desliga as rotas (503) e não executa o job", () => {
    const { res, next } = chamar({}, { authorization: `Bearer ${CHAVE}` });
    expect(res.statusCode).toBe(503);
    expect(next).not.toHaveBeenCalled();
  });

  it("chave curta demais conta como não configurada", () => {
    expect(chaveConfigurada({ SCHEDULED_JOBS_SECRET: "curta" })).toBeNull();
    const { res, next } = chamar({ SCHEDULED_JOBS_SECRET: "curta" }, { authorization: "Bearer curta" });
    expect(res.statusCode).toBe(503);
    expect(next).not.toHaveBeenCalled();
  });

  it("sem cabeçalho ou com chave errada responde 401", () => {
    const env = { SCHEDULED_JOBS_SECRET: CHAVE };
    for (const headers of [{}, { authorization: "Bearer errada" }, { authorization: CHAVE }, { "x-chave-agendamento": "x" }]) {
      const { res, next } = chamar(env, headers);
      expect(res.statusCode).toBe(401);
      expect(JSON.stringify(res.body)).not.toContain(CHAVE);
      expect(next).not.toHaveBeenCalled();
    }
  });

  it("aceita a chave em Authorization Bearer ou X-Chave-Agendamento", () => {
    const env = { SCHEDULED_JOBS_SECRET: CHAVE };
    expect(chamar(env, { authorization: `Bearer ${CHAVE}` }).next).toHaveBeenCalledOnce();
    expect(chamar(env, { authorization: `bearer  ${CHAVE} ` }).next).toHaveBeenCalledOnce();
    expect(chamar(env, { "x-chave-agendamento": CHAVE }).next).toHaveBeenCalledOnce();
  });

  it("helpers", () => {
    expect(chaveRecebida({ headers: {} } as any)).toBeNull();
    expect(chaveConfere(null, CHAVE)).toBe(false);
    expect(chaveConfere(CHAVE + "x", CHAVE)).toBe(false);
    expect(chaveConfere(CHAVE, CHAVE)).toBe(true);
  });
});
