import { describe, expect, it } from "vitest";
import { emailReal, nuncaEntrou, situacaoAcesso } from "./portal-sindico";

const criado = new Date("2026-12-01T10:00:00Z");
const agora = new Date("2026-12-02T10:00:00Z");

describe("portal do síndico — regras puras", () => {
  it("nunca entrou quando lastSignedIn é igual (ou quase) à criação", () => {
    expect(nuncaEntrou({ lastSignedIn: criado, createdAt: criado })).toBe(true);
    expect(nuncaEntrou({ lastSignedIn: new Date(+criado + 30_000), createdAt: criado })).toBe(true);
    expect(nuncaEntrou({ lastSignedIn: null, createdAt: criado })).toBe(true);
    expect(nuncaEntrou({ lastSignedIn: new Date(+criado + 3600_000), createdAt: criado })).toBe(false);
  });

  it("situação do acesso", () => {
    const novo = { isActive: 1, lastSignedIn: criado, createdAt: criado };
    expect(situacaoAcesso({ ...novo, isActive: 0 }, null, agora)).toBe("desativado");
    expect(situacaoAcesso({ ...novo, lastSignedIn: agora }, null, agora)).toBe("ativo");
    expect(situacaoAcesso(novo, null, agora)).toBe("sem_convite");
    expect(situacaoAcesso(novo, { enviadoEm: criado, validoAte: new Date(+agora + 1000) }, agora)).toBe("convite_pendente");
    expect(situacaoAcesso(novo, { enviadoEm: criado, validoAte: new Date(+agora - 1000) }, agora)).toBe("convite_expirado");
    // convite usado mas o login não foi registrado: trata como expirado (reenviar resolve)
    expect(situacaoAcesso(novo, { enviadoEm: criado, validoAte: null }, agora)).toBe("convite_expirado");
  });

  it("e-mail real exclui os logins técnicos @condominio.local", () => {
    expect(emailReal("sindico@ex.com")).toBe(true);
    expect(emailReal("sol@condominio.local")).toBe(false);
    expect(emailReal("")).toBe(false);
    expect(emailReal(null)).toBe(false);
  });
});
