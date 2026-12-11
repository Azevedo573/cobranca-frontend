/**
 * Integração da gestão de e-mails/comprovante com banco real (opcional).
 * REGUA_TEST_DATABASE_URL=mysql://... pnpm exec vitest run --no-file-parallelism server/emails-gestao-integracao.test.ts server/regua-integracao.test.ts
 * (os dois arquivos limpam as mesmas tabelas: rode em sequência)
 * O Microsoft 365 é simulado (fetch e MSAL falsos); nada sai para a internet.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.REGUA_TEST_DATABASE_URL;
vi.mock("@azure/msal-node", () => ({ ConfidentialClientApplication: class { acquireTokenByClientCredential = async () => ({ accessToken: "tok", expiresOn: new Date(Date.now() + 3600_000) }); } }));

describe.skipIf(!url)("gestão de e-mails enviados (integração com banco)", () => {
  let db: any; let schema: any; let devId: number; let condId: number;
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const { getDb } = await import("./db");
    schema = await import("../drizzle/schema");
    db = await getDb();
    for (const t of ["emailsEnviados", "emailConfig", "devedores", "condominios"]) await db.execute(`DELETE FROM \`${t}\``);
    await db.insert(schema.emailConfig).values({ tenantId: "t", clientId: "c", clientSecret: "s", emailRemetente: "cobranca@ex.com", nomeRemetente: "Cobrança", ativo: 1 });
    condId = Number((await db.insert(schema.condominios).values({ name: "Residencial Sol" }))[0].insertId);
    devId = Number((await db.insert(schema.devedores).values({ name: "Ana Souza", email: "ana@ex.com", condominioId: condId, unitNumber: "101" }))[0].insertId);
    let n = 0;
    vi.stubGlobal("fetch", async (u: string) => {
      if (u.endsWith("/messages")) return new Response(JSON.stringify({ id: `M${++n}`, internetMessageId: `<m${n}@ex.com>` }), { status: 201 });
      if (u.includes("falha")) return new Response("{}", { status: 500 });
      return new Response(null, { status: 202 });
    });
  });

  it("envio grava comprovante completo; lista, resumo, detalhe e PDF", async () => {
    const { enviarEmailMicrosoft365 } = await import("./email-service");
    const ok = await enviarEmailMicrosoft365({ destinatario: "ana@ex.com", destinatariosExtras: ["ana2@ex.com"], assunto: "Aviso de débito",
      corpoHtml: "<p>Olá Ana</p>", devedorId: devId, condominioId: condId, origem: "regua", reguaId: 1, posicaoId: 2 });
    expect(ok.sucesso).toBe(true);
    const { listarEmails, resumoEmails, detalheEmail, gerarComprovanteEmailPdf } = await import("./emails-gestao");
    const lista = await listarEmails({ busca: "Ana" });
    expect(lista.total).toBe(1);
    expect(lista.rows[0]).toMatchObject({ status: "enviado", origem: "regua", devedorNome: "Ana Souza", condominioNome: "Residencial Sol", internetMessageId: "<m1@ex.com>" });
    expect(await resumoEmails({})).toMatchObject({ enviado: 1, total: 1 });
    const d = await detalheEmail(ok.emailEnviadoId!);
    expect(d.destinatarios).toEqual(["ana@ex.com", "ana2@ex.com"]);
    expect(d.integridade).toBe("integro");
    const { pdf } = await gerarComprovanteEmailPdf(ok.emailEnviadoId!, "Admin");
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.length).toBeGreaterThan(1500);
    // adulterar o corpo no banco é detectado
    await db.execute(`UPDATE emailsEnviados SET corpo='<p>Olá Ana, valor alterado</p>' WHERE id=${ok.emailEnviadoId}`);
    expect((await detalheEmail(ok.emailEnviadoId!)).integridade).toBe("divergente");
  });

  it("filtros de status/origem/período e reenvio de manual com erro", async () => {
    const { enviarEmailMicrosoft365 } = await import("./email-service");
    vi.stubGlobal("fetch", async (u: string) => u.endsWith("/messages")
      ? new Response(JSON.stringify({ id: "MX", internetMessageId: "<mx@ex.com>" }), { status: 201 })
      : new Response("{}", { status: 500 }));
    const erro = await enviarEmailMicrosoft365({ destinatario: "ana@ex.com", assunto: "Manual", corpoHtml: "<p>x</p>", devedorId: devId, condominioId: condId });
    expect(erro.sucesso).toBe(false);
    const { listarEmails, reenviarEmail } = await import("./emails-gestao");
    expect((await listarEmails({ status: "erro" })).rows.map(r => r.origem)).toEqual(["manual"]);
    expect((await listarEmails({ origem: "manual" })).total).toBe(1);
    expect((await listarEmails({ de: "2000-01-01", ate: "2000-01-02" })).total).toBe(0);
    vi.stubGlobal("fetch", async (u: string) => u.endsWith("/messages")
      ? new Response(JSON.stringify({ id: "MY", internetMessageId: "<my@ex.com>" }), { status: 201 }) : new Response(null, { status: 202 }));
    const r = await reenviarEmail(erro.emailEnviadoId!, 1);
    expect(r.sucesso).toBe(true);
    expect((await listarEmails({ origem: "reenvio" })).rows[0]).toMatchObject({ status: "enviado", internetMessageId: "<my@ex.com>" });
  });
});
