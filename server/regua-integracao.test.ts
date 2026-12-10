/**
 * Teste de integração do motor da régua contra um MySQL/MariaDB real (opcional).
 * Rode com: REGUA_TEST_DATABASE_URL=mysql://usuario:senha@localhost:3306/banco_vazio pnpm exec vitest run server/regua-integracao.test.ts
 * O banco precisa ter o schema aplicado (drizzle-kit push). O envio de e-mail é simulado.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.REGUA_TEST_DATABASE_URL;
const enviados: Array<{ destinatario: string; extras?: string[]; assunto: string; html: string }> = [];
let falharEnvio = false;
let atrasoEnvioMs = 0;
vi.mock("./email-service", () => ({
  getEmailConfig: async () => ({ id: 1, ativo: 1 }),
  enviarEmailMicrosoft365: async (p: any) => {
    if (atrasoEnvioMs) await new Promise(r => setTimeout(r, atrasoEnvioMs));
    enviados.push({ destinatario: p.destinatario, extras: p.destinatariosExtras, assunto: p.assunto, html: p.corpoHtml });
    return falharEnvio ? { sucesso: false, erro: "Graph API retornou 500" } : { sucesso: true, emailEnviadoId: enviados.length };
  },
}));

describe.skipIf(!url)("executarRegua (integração com banco)", () => {
  let db: any; let schema: any; let executarRegua: any;
  let reguaId: number; let p5: number; let p30: number; let devAna: number; let devSemEmail: number;
  const dia = (n: number) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d; };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    ({ executarRegua } = await import("./db-reguas"));
    const { getDb } = await import("./db");
    schema = await import("../drizzle/schema");
    db = await getDb();
    for (const t of ["reguaDisparos", "reguaPosicoes", "reguasCobranca", "tentativasCobranca", "cobrancas", "devedores", "condominios"]) {
      await db.execute(`DELETE FROM \`${t}\``);
    }
    const [c1] = await db.insert(schema.condominios).values({ name: "Residencial Sol" });
    const [c2] = await db.insert(schema.condominios).values({ name: "Edifício Lua" });
    const cond1 = Number(c1.insertId), cond2 = Number(c2.insertId);
    const dev = async (name: string, email: string | null, email2: string | null, condominioId: number) =>
      Number((await db.insert(schema.devedores).values({ name, email, email2, condominioId, unitNumber: "101" }))[0].insertId);
    devAna = await dev("Ana", "ana@ex.com", "ana2@ex.com", cond1);
    devSemEmail = await dev("Sem Email", null, null, cond1);
    const devLua = await dev("Bruno", "bruno@ex.com", null, cond2);
    const cob = (devedorId: number, condominioId: number, dias: number, status = "pendente") =>
      db.insert(schema.cobrancas).values({ devedorId, condominioId, amount: 10000, dueDate: dia(dias), status, monthReference: `ref-${dias}` });
    await cob(devAna, cond1, 200);  // muito antiga: só a etapa +30
    await cob(devAna, cond1, 7);    // na etapa +5
    await cob(devAna, cond1, 40, "pago"); // paga: fora
    await cob(devSemEmail, cond1, 10);
    await cob(devLua, cond2, 10);   // outro condomínio: fora da abrangência
    const [rg] = await db.insert(schema.reguasCobranca).values({ nome: "Régua e-mail", abrangenciaCondominio: "selecionados", condominiosSelecionados: JSON.stringify([cond1]) });
    reguaId = Number(rg.insertId);
    p5 = Number((await db.insert(schema.reguaPosicoes).values({ reguaId, diasInadimplencia: 5, tipoAcao: "email", titulo: "Lembrete {{condominio}}", template: "Olá {{nome}}, total {{valor}}." }))[0].insertId);
    p30 = Number((await db.insert(schema.reguaPosicoes).values({ reguaId, diasInadimplencia: 30, tipoAcao: "email", titulo: "Notificação 30 dias", template: "Prezado(a) {{nome}}\n{{lista_debitos}}" }))[0].insertId);
  });

  it("simulação não envia nem grava", async () => {
    const r = await executarRegua(reguaId, { simular: true, intervaloEmailMs: 0 });
    expect(enviados).toHaveLength(0);
    expect(r.emailsEnviados).toBe(1);
    expect(r.semEmail).toBe(1);
    expect(r.previa.map((p: any) => [p.devedorNome, p.situacao, p.quantidadeDebitos])).toEqual(expect.arrayContaining([["Ana", "enviar", 2], ["Sem Email", "sem_email", 1]]));
    const [{ n }] = (await db.execute("SELECT COUNT(*) n FROM reguaDisparos"))[0];
    expect(Number(n)).toBe(0);
  });

  it("execução real: um e-mail por devedor, etapa mais avançada, abrangência respeitada", async () => {
    const r = await executarRegua(reguaId, { intervaloEmailMs: 0 });
    expect(r.erros).toEqual([]);
    expect(enviados).toHaveLength(1);
    expect(enviados[0]).toMatchObject({ destinatario: "ana@ex.com", extras: ["ana2@ex.com"], assunto: "Notificação 30 dias" });
    expect(enviados[0].html).toMatch(/R\$\s?200,00/);
    const disparos = (await db.execute(`SELECT posicaoId, status FROM reguaDisparos ORDER BY id`))[0];
    // cobrança de 200 dias: +5 superada (ignorado) e +30 enviada; cobrança de 7 dias: +5 enviada
    expect(disparos.filter((d: any) => d.status === "enviado").map((d: any) => d.posicaoId).sort()).toEqual([p5, p30].sort());
    expect(disparos.filter((d: any) => d.status === "ignorado").map((d: any) => d.posicaoId)).toEqual([p5]);
    const [{ n }] = (await db.execute(`SELECT COUNT(*) n FROM tentativasCobranca WHERE devedorId = ${devAna} AND contactType = 'email'`))[0];
    expect(Number(n)).toBe(2);
  });

  it("segunda execução não reenvia", async () => {
    const r = await executarRegua(reguaId, { intervaloEmailMs: 0 });
    expect(enviados).toHaveLength(1);
    expect(r.emailsEnviados).toBe(0);
  });

  it("falha de envio fica como erro e é tentada de novo (máx. 3)", async () => {
    await db.update(schema.devedores).set({ email: "sememail@ex.com" }).where((await import("drizzle-orm")).eq(schema.devedores.id, devSemEmail));
    falharEnvio = true;
    for (let i = 0; i < 4; i++) await executarRegua(reguaId, { intervaloEmailMs: 0 });
    falharEnvio = false;
    const tentativasSemEmail = enviados.filter(e => e.destinatario === "sememail@ex.com").length;
    expect(tentativasSemEmail).toBe(3);
  });

  it("limite de e-mails por execução adia o restante sem gravar", async () => {
    const [nova] = await db.insert(schema.devedores).values({ name: "Carla", email: "carla@ex.com", unitNumber: "202",
      condominioId: (await db.execute("SELECT condominioId c FROM devedores WHERE name='Ana'"))[0][0].c });
    const condAna = (await db.execute("SELECT condominioId c FROM devedores WHERE name='Ana'"))[0][0].c;
    await db.insert(schema.cobrancas).values({ devedorId: Number(nova.insertId), condominioId: condAna, amount: 5000, dueDate: dia(6) });
    const antes = enviados.length;
    const r = await executarRegua(reguaId, { intervaloEmailMs: 0, orcamentoEmails: { restante: 0 } });
    expect(r.adiados).toBe(1);
    expect(enviados.length).toBe(antes);
    await executarRegua(reguaId, { intervaloEmailMs: 0 });
    expect(enviados.at(-1)?.destinatario).toBe("carla@ex.com");
  });
  it("débito ainda não vencido não entra na notificação de atraso", async () => {
    const [c] = await db.insert(schema.condominios).values({ name: "Vencimentos" });
    const cond = Number(c.insertId);
    const dv = Number((await db.insert(schema.devedores).values({ name: "Duda", email: "duda@ex.com", condominioId: cond, unitNumber: "1" }))[0].insertId);
    await db.insert(schema.cobrancas).values({ devedorId: dv, condominioId: cond, amount: 10000, dueDate: dia(40), status: "pendente", monthReference: "vencida" });
    await db.insert(schema.cobrancas).values({ devedorId: dv, condominioId: cond, amount: 7000, dueDate: dia(-2), status: "pendente", monthReference: "a-vencer" });
    const rid = Number((await db.insert(schema.reguasCobranca).values({ nome: "Régua vencimentos", condominioId: cond }))[0].insertId);
    await db.insert(schema.reguaPosicoes).values({ reguaId: rid, diasInadimplencia: -3, tipoAcao: "email", titulo: "Vence em breve", template: "{{lista_debitos}}" });
    await db.insert(schema.reguaPosicoes).values({ reguaId: rid, diasInadimplencia: 30, tipoAcao: "email", titulo: "Notificação 30 dias", template: "{{lista_debitos}}" });
    const antes = enviados.length;
    await executarRegua(rid, { intervaloEmailMs: 0 });
    const novos = enviados.slice(antes).filter(e => e.destinatario === "duda@ex.com");
    expect(novos).toHaveLength(2);
    const atraso = novos.find(e => e.assunto === "Notificação 30 dias")!;
    const aviso = novos.find(e => e.assunto === "Vence em breve")!;
    expect(atraso.html).toContain("vencida");
    expect(atraso.html).not.toContain("a-vencer");
    expect(aviso.html).toContain("a-vencer");
    expect(aviso.html).not.toContain("vencida");
  });

  it("duas execuções simultâneas (manual x agendada) não repetem e-mail", async () => {
    const [c] = await db.insert(schema.condominios).values({ name: "Concorrência" });
    const cond = Number(c.insertId);
    const rid = Number((await db.insert(schema.reguasCobranca).values({ nome: "Régua concorrência", condominioId: cond }))[0].insertId);
    await db.insert(schema.reguaPosicoes).values({ reguaId: rid, diasInadimplencia: 5, tipoAcao: "email", titulo: "Lembrete concorrência", template: "{{lista_debitos}}" });
    for (let i = 0; i < 3; i++) {
      const dv = Number((await db.insert(schema.devedores).values({ name: `C${i}`, email: `c${i}@ex.com`, condominioId: cond, unitNumber: String(i) }))[0].insertId);
      await db.insert(schema.cobrancas).values({ devedorId: dv, condominioId: cond, amount: 1000, dueDate: dia(10), status: "pendente" });
    }
    const antes = enviados.length;
    atrasoEnvioMs = 150;
    try {
      const [a, b] = await Promise.all([executarRegua(rid, { intervaloEmailMs: 0 }), executarRegua(rid, { intervaloEmailMs: 0 })]);
      expect([a.emExecucao, b.emExecucao].filter(Boolean)).toHaveLength(1);
    } finally { atrasoEnvioMs = 0; }
    expect(enviados.slice(antes).map(e => e.destinatario).sort()).toEqual(["c0@ex.com", "c1@ex.com", "c2@ex.com"]);
    await executarRegua(rid, { intervaloEmailMs: 0 }); // a trava foi liberada e nada é reenviado
    expect(enviados.length - antes).toBe(3);
  });

});
