/**
 * Portal do síndico com banco real (opcional).
 * PORTAL_TEST_DATABASE_URL=mysql://... pnpm exec vitest run server/portal-sindico-integracao.test.ts
 * Use um banco descartável: o teste apaga as tabelas que usa.
 * O Microsoft 365 é simulado (fetch e MSAL falsos); nada sai para a internet.
 */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.PORTAL_TEST_DATABASE_URL;
vi.mock("@azure/msal-node", () => ({ ConfidentialClientApplication: class { acquireTokenByClientCredential = async () => ({ accessToken: "tok", expiresOn: new Date(Date.now() + 3600_000) }); } }));

describe.skipIf(!url)("Portal do síndico (integração com banco)", () => {
  let db: any; let schema: any; let portal: typeof import("./portal-sindico");
  let condA: number; let condB: number; let condArq: number; let adminId: number;
  const enviados: { para: string[]; assunto: string; html: string }[] = [];
  const base = "https://portal.ex";

  beforeAll(async () => {
    // MariaDB local não aceita "FOR SHARE"; o MySQL 8 da produção aceita os dois.
    const req = createRequire(import.meta.url);
    const Conexao = req(join(dirname(req.resolve("mysql2")), "lib/base/connection.js"));
    for (const m of ["query", "execute"] as const) {
      const original = Conexao.prototype[m];
      Conexao.prototype[m] = function (sql: any, ...resto: any[]) {
        if (typeof sql === "string") sql = sql.replace(/ for share$/i, " lock in share mode");
        else if (sql && typeof sql.sql === "string") sql.sql = sql.sql.replace(/ for share$/i, " lock in share mode");
        return original.call(this, sql, ...resto);
      };
    }
    process.env.DATABASE_URL = url;
    const { getDb } = await import("./db");
    schema = await import("../drizzle/schema");
    portal = await import("./portal-sindico");
    db = await getDb();
    for (const t of ["passwordResetTokens", "userCondominios", "users", "emailConfig", "condominios", "auditLogs"]) {
      await db.execute(`DELETE FROM \`${t}\``);
    }
    await db.insert(schema.emailConfig).values({ tenantId: "t", clientId: "c", clientSecret: "s", emailRemetente: "escritorio@ex.com", nomeRemetente: "Escritório", ativo: 1 });
    condA = Number((await db.insert(schema.condominios).values({ name: "Residencial Sol" }))[0].insertId);
    condB = Number((await db.insert(schema.condominios).values({ name: "Edifício Lua" }))[0].insertId);
    condArq = Number((await db.insert(schema.condominios).values({ name: "Antigo", statusCadastro: "arquivado" }))[0].insertId);
    adminId = Number((await db.insert(schema.users).values({ openId: "adm", name: "Admin", email: "admin@ex.com", role: "admin", isActive: 1 }))[0].insertId);
    await db.insert(schema.users).values({ openId: "col", name: "Colab", email: "colab@ex.com", role: "colaborador", isActive: 1 });
    await db.insert(schema.users).values({ openId: "loginB", name: "Login Lua", email: "lua@ex.com", role: "sindico", isActive: 1, isPrimaryAdmin: 1, condominioId: condB });
    vi.stubGlobal("fetch", async (u: string, init: any) => {
      if (u.includes("/sendMail")) {
        const m = JSON.parse(init.body).message;
        enviados.push({ para: m.toRecipients.map((r: any) => r.emailAddress.address), assunto: m.subject, html: m.body.content });
        return new Response(null, { status: 202 });
      }
      return new Response("{}", { status: 404 });
    });
  });

  const usuario = async (email: string) => (await db.select().from(schema.users).where((await import("drizzle-orm")).eq(schema.users.email, email)))[0];

  let anaId: number;

  it("e-mail novo: cria o síndico, vincula e envia convite com link", async () => {
    const r = await portal.darAcesso(adminId, { condominioId: condA, nome: "Ana Souza", email: "Ana@Ex.com" }, base);
    expect(r.acao).toBe("criado");
    expect(r.email).toMatchObject({ sucesso: true, tipo: "convite" });
    anaId = r.userId;
    const u = await usuario("ana@ex.com");
    expect(u).toMatchObject({ role: "sindico", isActive: 1, condominioId: condA, isPrimaryAdmin: 0 });
    expect(enviados.at(-1)!.para).toEqual(["ana@ex.com"]);
    expect(enviados.at(-1)!.html).toContain(`${base}/reset-password?token=`);
    const lista = await portal.listarAcessosDoCondominio(condA);
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ id: anaId, situacao: "convite_pendente", ultimoAcesso: null });
  });

  it("mesmo e-mail de novo, sem nunca ter entrado: reenvia o convite", async () => {
    const antes = enviados.length;
    const r = await portal.darAcesso(adminId, { condominioId: condA, nome: "Ana", email: "ana@ex.com" }, base);
    expect(r).toMatchObject({ acao: "ja_tinha", email: { tipo: "convite" } });
    expect(enviados.length).toBe(antes + 1);
  });

  it("síndico que já entrou ganha outro condomínio no mesmo login e recebe aviso", async () => {
    await db.update(schema.users).set({ lastSignedIn: new Date(Date.now() + 3600_000) }).where((await import("drizzle-orm")).eq(schema.users.id, anaId));
    const r = await portal.darAcesso(adminId, { condominioId: condB, nome: "Ana", email: "ana@ex.com" }, base);
    expect(r).toMatchObject({ acao: "vinculado", email: { tipo: "aviso", sucesso: true } });
    expect(enviados.at(-1)!.assunto).toContain("Edifício Lua");
    const [a] = (await portal.listarAcessosDoCondominio(condA)).filter((x) => x.id === anaId);
    expect(a.situacao).toBe("ativo");
    expect(a.outrosCondominios).toEqual(["Edifício Lua"]);
    const r2 = await portal.darAcesso(adminId, { condominioId: condB, nome: "Ana", email: "ana@ex.com" }, base);
    expect(r2).toMatchObject({ acao: "ja_tinha", email: { tipo: "nenhum" } });
  });

  it("recusa e-mail da equipe, conta compartilhada de outro condomínio e condomínio arquivado", async () => {
    await expect(portal.darAcesso(adminId, { condominioId: condA, nome: "X", email: "colab@ex.com" }, base)).rejects.toThrow(/equipe/);
    await expect(portal.darAcesso(adminId, { condominioId: condA, nome: "X", email: "lua@ex.com" }, base)).rejects.toThrow(/compartilhada/);
    await expect(portal.darAcesso(adminId, { condominioId: condArq, nome: "X", email: "novo@ex.com" }, base)).rejects.toThrow(/ativos/);
  });

  it("remover com outro condomínio restante só tira o vínculo", async () => {
    const r = await portal.removerAcesso(adminId, { condominioId: condA, userId: anaId });
    expect(r.desativado).toBe(false);
    expect((await portal.listarAcessosDoCondominio(condA)).find((x) => x.id === anaId)).toBeUndefined();
    expect(await usuario("ana@ex.com")).toMatchObject({ isActive: 1, condominioId: condB });
  });

  it("remover o último condomínio desativa o acesso; dar acesso de novo reativa só com aquele condomínio", async () => {
    const r = await portal.removerAcesso(adminId, { condominioId: condB, userId: anaId });
    expect(r.desativado).toBe(true);
    expect((await usuario("ana@ex.com")).isActive).toBe(0);
    const lista = await portal.listarAcessosDoCondominio(condB);
    expect(lista.find((x) => x.id === anaId)?.situacao).toBe("desativado");
    const r2 = await portal.darAcesso(adminId, { condominioId: condA, nome: "Ana", email: "ana@ex.com" }, base);
    expect(r2.acao).toBe("reativado");
    expect(await usuario("ana@ex.com")).toMatchObject({ isActive: 1, condominioId: condA });
    expect((await portal.listarAcessosDoCondominio(condB)).find((x) => x.id === anaId)).toBeUndefined();
  });

  it("remover conta compartilhada antiga desativa e tira a marca de principal", async () => {
    const lua = await usuario("lua@ex.com");
    const r = await portal.removerAcesso(adminId, { condominioId: condB, userId: lua.id });
    expect(r.desativado).toBe(true);
    expect(await usuario("lua@ex.com")).toMatchObject({ isActive: 0, isPrimaryAdmin: 0 });
  });

  it("visão geral lista todos os síndicos com seus condomínios", async () => {
    const todos = await portal.listarTodosSindicos();
    const ana = todos.find((u) => u.id === anaId)!;
    expect(ana.condominios.map((c) => c.nome)).toEqual(["Residencial Sol"]);
    expect(todos.at(-1)!.situacao).toBe("desativado");
  });
});
