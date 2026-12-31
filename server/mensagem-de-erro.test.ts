import { describe, expect, it } from "vitest";
import { TRPCError } from "@trpc/server";
import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "@shared/const";
import {
  MENSAGEM_DADOS_INVALIDOS, MENSAGEM_ERRO_GENERICA, MENSAGEM_SEM_ACESSO, MENSAGEM_SEM_CONEXAO,
  ehSemPermissao, mensagemDeErro, traduzirErro,
} from "../client/src/lib/mensagemDeErro";
import { MENSAGEM_ERRO_INTERNO, mascararErroInterno, router, publicProcedure } from "./_core/trpc";

describe("mensagens de erro na tela", () => {
  it("mantém as mensagens de negócio do servidor", () => {
    const m = "O desconto (R$ 50,00) passa de juros, multa e correção (R$ 49,00).";
    expect(traduzirErro({ message: m, code: "BAD_REQUEST", httpStatus: 400 })).toBe(m);
    expect(traduzirErro({ message: "Sem permissão para editar em cobrancas. Contate o administrador.", code: "FORBIDDEN" })).toContain("Sem permissão");
  });
  it("esconde SQL e erros de programação", () => {
    expect(traduzirErro({ message: "Failed query: select `id` from `acordos` where `id` = ? params: 9", code: "INTERNAL_SERVER_ERROR" })).toBe(MENSAGEM_ERRO_GENERICA);
    expect(traduzirErro({ message: "Cannot read properties of undefined (reading 'id')", code: "INTERNAL_SERVER_ERROR" })).toBe(MENSAGEM_ERRO_GENERICA);
    expect(traduzirErro({ message: "connect ECONNREFUSED 127.0.0.1:3306", code: "FORBIDDEN" })).toBe(MENSAGEM_SEM_ACESSO);
  });
  it("traduz rede, administrador e validação", () => {
    expect(traduzirErro({ message: "Failed to fetch" })).toBe(MENSAGEM_SEM_CONEXAO);
    expect(traduzirErro({ message: NOT_ADMIN_ERR_MSG, code: "FORBIDDEN" })).toContain(MENSAGEM_SEM_ACESSO);
    const zodIngles = JSON.stringify([{ code: "invalid_type", expected: "date", message: "Expected date, received string", path: ["data"] }]);
    expect(traduzirErro({ message: zodIngles, code: "BAD_REQUEST", zodError: {} })).toBe(MENSAGEM_DADOS_INVALIDOS);
    const zodPt = JSON.stringify([{ code: "too_small", message: "Informe o CPF do devedor", path: ["cpf"] }]);
    expect(traduzirErro({ message: zodPt, code: "BAD_REQUEST", zodError: {} })).toBe("Informe o CPF do devedor");
    expect(traduzirErro({ message: "Unexpected token '<', \"<html>\" is not valid JSON", httpStatus: 502 })).toContain("não respondeu");
  });
  it("preserva textos que telas e o app comparam", () => {
    expect(traduzirErro({ message: UNAUTHED_ERR_MSG, code: "UNAUTHORIZED" })).toBe(UNAUTHED_ERR_MSG);
    expect(traduzirErro({ message: "TOKEN_EXPIRED", code: "BAD_REQUEST" })).toBe("TOKEN_EXPIRED");
  });
  it("lê erros do cliente tRPC, Error e texto", () => {
    const err = Object.assign(new Error("Failed query: select 1"), { data: { code: "INTERNAL_SERVER_ERROR", httpStatus: 500 }, shape: {} });
    expect(mensagemDeErro(err)).toBe(MENSAGEM_ERRO_GENERICA);
    expect(mensagemDeErro("Limite atingido")).toBe("Limite atingido");
    expect(ehSemPermissao(Object.assign(new Error("x"), { data: { code: "FORBIDDEN", httpStatus: 403 } }))).toBe(true);
    expect(ehSemPermissao(new Error("x"))).toBe(false);
  });
});

describe("servidor não devolve SQL ao navegador", () => {
  it("mascara só erros internos técnicos", () => {
    expect(mascararErroInterno({ message: "Failed query: select * from users" }, "INTERNAL_SERVER_ERROR").message).toBe(MENSAGEM_ERRO_INTERNO);
    expect(mascararErroInterno({ message: "Falha ao gerar o PDF do acordo." }, "INTERNAL_SERVER_ERROR").message).toBe("Falha ao gerar o PDF do acordo.");
    expect(mascararErroInterno({ message: "Failed query: x" }, "BAD_REQUEST").message).toBe("Failed query: x");
  });
  it("aplica no roteador de verdade", async () => {
    const r = router({
      sql: publicProcedure.query(() => { throw new Error("Failed query: select `cpf` from `devedores` params: 123"); }),
      negocio: publicProcedure.query(() => { throw new TRPCError({ code: "BAD_REQUEST", message: "Parcela já paga." }); }),
    });
    const caller = r.createCaller({} as never);
    // createCaller não passa pelo formatter; confere pelo formato que o adaptador HTTP usa.
    const formatado = (r._def as { _config: { errorFormatter: (o: unknown) => { message: string } } })._config.errorFormatter({
      shape: { message: "Failed query: select `cpf` from `devedores` params: 123", code: -32603, data: {} },
      error: new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Failed query: select `cpf` from `devedores` params: 123" }),
    });
    expect(formatado.message).toBe(MENSAGEM_ERRO_INTERNO);
    await expect(caller.negocio()).rejects.toThrow("Parcela já paga.");
  });
});
