import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";

vi.hoisted(() => { process.env.JWT_SECRET ||= "segredo-de-teste-anexos-1234567890"; });

const mocks = vi.hoisted(() => ({ assertDevedor: vi.fn(), enviarEmail: vi.fn(), fetch: vi.fn() }));
vi.mock("./tenant-guard", async (original) => ({
  ...(await original<typeof import("./tenant-guard")>()),
  assertDevedorAcessivel: mocks.assertDevedor,
}));
vi.mock("./email-service", async (original) => ({
  ...(await original<typeof import("./email-service")>()),
  enviarEmailMicrosoft365: mocks.enviarEmail,
}));

import { anexoAssinadoValido, assinarAnexo, baixarAnexo } from "./anexo-assinado";
import { appRouter } from "./routers";

const URL_PDF = "https://storage.exemplo.invalid/documentos/termo-123.pdf";
const agora = 1_800_000_000_000;

function contexto(id = 7): TrpcContext {
  return {
    user: { id, openId: "u", email: "u@example.com", name: "u", loginMethod: "custom", role: "cobrador", condominioId: null,
      createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() } as TrpcContext["user"],
    req: { headers: {}, protocol: "https" } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

describe("assinatura de anexo", () => {
  it("vale para o mesmo usuário e a mesma URL dentro do prazo", () => {
    const token = assinarAnexo(7, URL_PDF, agora)!;
    expect(anexoAssinadoValido(7, URL_PDF, token, agora + 60_000)).toBe(true);
  });
  it("recusa outra URL, outro usuário, sem token, expirado ou adulterado", () => {
    const token = assinarAnexo(7, URL_PDF, agora)!;
    expect(anexoAssinadoValido(7, "http://127.0.0.1:8080/instance/fetchInstances", token, agora)).toBe(false);
    expect(anexoAssinadoValido(8, URL_PDF, token, agora)).toBe(false);
    expect(anexoAssinadoValido(7, URL_PDF, undefined, agora)).toBe(false);
    expect(anexoAssinadoValido(7, URL_PDF, token, agora + 25 * 3600_000)).toBe(false);
    const [exp, sig] = token.split(".");
    expect(anexoAssinadoValido(7, URL_PDF, `${Number(exp) + 1000}.${sig}`, agora)).toBe(false);
    expect(anexoAssinadoValido(7, URL_PDF, `${exp}.${sig.slice(0, -2)}AA`, agora)).toBe(false);
    expect(anexoAssinadoValido(7, URL_PDF, "lixo", agora)).toBe(false);
  });
});

describe("download do anexo", () => {
  it("recusa protocolo que não seja http(s) e arquivo acima de 20 MB", async () => {
    await expect(baixarAnexo("file:///etc/passwd", mocks.fetch)).rejects.toThrow("inválido");
    mocks.fetch.mockResolvedValueOnce(new Response("x", { headers: { "content-length": String(21 * 1024 * 1024) } }));
    await expect(baixarAnexo(URL_PDF, mocks.fetch)).rejects.toThrow("20 MB");
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });
  it("converte o PDF em base64 com o nome do arquivo", async () => {
    mocks.fetch.mockResolvedValueOnce(new Response("%PDF-1.4", { headers: { "content-type": "application/pdf" } }));
    await expect(baixarAnexo(URL_PDF, mocks.fetch)).resolves.toEqual({
      base64: Buffer.from("%PDF-1.4").toString("base64"), mimeType: "application/pdf", nome: "termo-123.pdf",
    });
  });
});

describe("email.enviar só baixa anexo assinado", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.assertDevedor.mockResolvedValue(undefined);
    mocks.enviarEmail.mockResolvedValue({ sucesso: true });
    vi.stubGlobal("fetch", mocks.fetch);
  });
  const base = { devedorId: 1, destinatario: "devedor@example.com", assunto: "Termo", corpoHtml: "<p>Segue</p>" };

  it("recusa URL sem assinatura sem fazer nenhuma requisição", async () => {
    const caller = appRouter.createCaller(contexto());
    await expect(caller.email.enviar({ ...base, anexos: [{ nome: "x.pdf", url: "http://127.0.0.1:8080/segredo", mimeType: "application/pdf" }] }))
      .rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.enviarEmail).not.toHaveBeenCalled();
  });

  it("recusa assinatura de outro usuário", async () => {
    const caller = appRouter.createCaller(contexto(7));
    const anexoToken = assinarAnexo(99, URL_PDF)!;
    await expect(caller.email.enviar({ ...base, anexos: [{ nome: "t.pdf", url: URL_PDF, anexoToken, mimeType: "application/pdf" }] }))
      .rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("envia o anexo gerado pelo servidor para este usuário", async () => {
    mocks.fetch.mockResolvedValueOnce(new Response("%PDF-1.4", { headers: { "content-type": "application/pdf" } }));
    const caller = appRouter.createCaller(contexto(7));
    await caller.email.enviar({ ...base, anexos: [{ nome: "termo.pdf", url: URL_PDF, anexoToken: assinarAnexo(7, URL_PDF)!, mimeType: "application/pdf" }] });
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.enviarEmail).toHaveBeenCalledWith(expect.objectContaining({
      anexos: [{ nome: "termo.pdf", conteudoBase64: Buffer.from("%PDF-1.4").toString("base64"), mimeType: "application/pdf" }],
    }));
  });
});
