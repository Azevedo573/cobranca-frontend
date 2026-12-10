import { describe, expect, it } from "vitest";
import { emailsCandidatos, escolherTipoLogin } from "./auth-unificado";

describe("login único — escolha do perfil", () => {
  it("admin entra como admin, mesmo com condomínio", () => {
    expect(escolherTipoLogin({ role: "admin", condominioId: null })).toBe("admin");
    expect(escolherTipoLogin({ role: "admin", condominioId: 3 })).toBe("admin");
  });

  it("login do condomínio (admin principal) entra preso ao próprio condomínio", () => {
    expect(escolherTipoLogin({ role: "sindico", condominioId: 7, isPrimaryAdmin: 1 })).toBe("condominio");
  });

  it("síndico profissional entra com a carteira de condomínios dele", () => {
    expect(escolherTipoLogin({ role: "sindico", condominioId: 7, isPrimaryAdmin: 0 })).toBe("colaborador");
    expect(escolherTipoLogin({ role: "sindico", condominioId: 7 })).toBe("colaborador");
    expect(escolherTipoLogin({ role: "sindico", condominioId: null, isPrimaryAdmin: 1 })).toBe("colaborador");
  });

  it("demais perfis entram como colaborador", () => {
    for (const role of ["cobrador", "colaborador", "advogado"]) {
      expect(escolherTipoLogin({ role, condominioId: null })).toBe("colaborador");
      expect(escolherTipoLogin({ role, condominioId: 4 })).toBe("colaborador");
    }
  });
});

describe("login único — identificador", () => {
  it("e-mail é usado como está, em minúsculas", () => {
    expect(emailsCandidatos("  Fulano@Exemplo.com ")).toEqual(["fulano@exemplo.com"]);
  });

  it("usuário legado também tenta o e-mail @condominio.local", () => {
    expect(emailsCandidatos("Edificio01")).toEqual(["edificio01", "edificio01@condominio.local"]);
  });

  it("identificador vazio não gera busca", () => {
    expect(emailsCandidatos("   ")).toEqual([]);
  });
});
