/**
 * Chamados → tarefas de cobrança e demandas jurídicas, com banco real (opcional).
 * CHAMADOS_TEST_DATABASE_URL=mysql://... pnpm exec vitest run --no-file-parallelism server/chamados
 * (sem --no-file-parallelism, os dois testes de integração disputam o mesmo banco)
 * Use um banco descartável: o teste apaga as tabelas que usa. O Microsoft 365 é simulado.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.CHAMADOS_TEST_DATABASE_URL;
vi.mock("@azure/msal-node", () => ({ ConfidentialClientApplication: class { acquireTokenByClientCredential = async () => ({ accessToken: "tok", expiresOn: new Date(Date.now() + 3600_000) }); } }));
const esperar = (ms = 80) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!url)("Chamados → tarefas (integração com banco)", () => {
  let db: any; let s: any; let svc: typeof import("./chamados"); let trab: typeof import("./chamados-tarefas");
  let eq: any; let condA: number; let condB: number; let equipeId: number;
  const atores: Record<string, any> = {};
  const enviados: { para: string[]; assunto: string; html: string }[] = [];

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.PUBLIC_URL = "https://sis.ex";
    delete process.env.CHAMADOS_EQUIPE_JURIDICA_ID;
    const { getDb } = await import("./db");
    s = await import("../drizzle/schema");
    svc = await import("./chamados");
    trab = await import("./chamados-tarefas");
    eq = (await import("drizzle-orm")).eq;
    db = await getDb();
    for (const t of ["tarefasCobranca", "chamadoDemandas", "tarefaEventos", "tarefasDemanda", "timelineDemanda", "demandas", "colunasDemanda",
      "juridicoEquipeMembros", "juridicoEquipes", "chamadoAnexos", "chamadoMensagens", "chamados", "userCondominios", "users", "emailConfig", "condominios", "devedores"]) {
      await db.execute(`DELETE FROM \`${t}\``);
    }
    await db.insert(s.emailConfig).values({ tenantId: "t", clientId: "c", clientSecret: "s", emailRemetente: "triagem@ex.com", nomeRemetente: "Escritório", ativo: 1 });
    condA = Number((await db.insert(s.condominios).values({ name: "Residencial Sol" }))[0].insertId);
    condB = Number((await db.insert(s.condominios).values({ name: "Edifício Lua" }))[0].insertId);
    equipeId = Number((await db.insert(s.juridicoEquipes).values({ nome: "Consultivo" }))[0].insertId);
    const criar = async (chave: string, role: string, email: string, conds: number[]) => {
      const id = Number((await db.insert(s.users).values({ openId: `u_${chave}`, name: chave, email, role, condominioId: conds[0] ?? null, isActive: 1 }))[0].insertId);
      if (conds.length) await db.insert(s.userCondominios).values(conds.map((c) => ({ userId: id, condominioId: c, isActive: 1 })));
      atores[chave] = { id, role, condominioId: conds[0] ?? null, escopoCondominios: null, name: chave };
    };
    await criar("admin", "admin", "admin@ex.com", []);
    await criar("sindico", "sindico", "sindico@ex.com", [condA]);
    await criar("cobrador", "cobrador", "cobrador@ex.com", [condA]);
    await criar("cobradorB", "cobrador", "cobradorb@ex.com", [condB]);
    vi.stubGlobal("fetch", async (u: string, init: any) => {
      if (u.includes("/sendMail")) {
        const m = JSON.parse(init.body).message;
        enviados.push({ para: m.toRecipients.map((r: any) => r.emailAddress.address), assunto: m.subject, html: m.body.content });
        return new Response(null, { status: 202 });
      }
      return new Response("{}", { status: 404 });
    });
  });

  const notas = async (chamadoId: number) => (await db.select().from(s.chamadoMensagens).where(eq(s.chamadoMensagens.chamadoId, chamadoId)))
    .filter((m: any) => m.interna === 1).map((m: any) => m.conteudo as string);

  let chCob: number; let tarefaId: number;

  it("chamado de cobrança gera tarefa na fila, sem responsável, e não duplica", async () => {
    const r = await svc.abrirChamado(atores.sindico, { area: "cobranca", assunto: "segunda_via", titulo: "2ª via do 302", descricao: "Morador pediu a 2ª via.", unidade: "302", prioridade: "normal" });
    chCob = r.id;
    const g = await trab.gerarTrabalhoDoChamado(r.id, null);
    expect(g?.tipo).toBe("tarefa_cobranca");
    expect(await trab.gerarTrabalhoDoChamado(r.id, null)).toBeNull();
    const ts = await db.select().from(s.tarefasCobranca).where(eq(s.tarefasCobranca.chamadoId, r.id));
    expect(ts).toHaveLength(1);
    tarefaId = ts[0].id;
    expect(ts[0]).toMatchObject({ status: "pendente", responsavelId: null, origem: "chamado", condominioId: condA });
    expect(ts[0].titulo).toBe(`Emitir e enviar a 2ª via do boleto (${r.protocolo})`);
    expect(ts[0].prazo).toBeTruthy();
    expect((await notas(r.id)).some((n) => n.includes("Tarefa de cobrança criada"))).toBe(true);
    // o síndico não vê a nota interna
    const visto = await svc.detalheChamado(atores.sindico, r.id);
    expect(visto.mensagens.some((m) => m.conteudo.includes("Tarefa"))).toBe(false);
  });

  it("fila: cobrador vê a da carteira; de outra carteira não; síndico é barrado", async () => {
    const a = await trab.listarTarefasCobranca(atores.cobrador, { escopo: "sem_responsavel" });
    expect(a.itens.map((t) => t.id)).toEqual([tarefaId]);
    expect(a.contagem.semResponsavel).toBe(1);
    expect((await trab.listarTarefasCobranca(atores.cobradorB, {})).itens).toHaveLength(0);
    await expect(trab.listarTarefasCobranca(atores.sindico, {})).rejects.toThrow(/escritório/);
    await expect(trab.atualizarTarefaCobranca(atores.cobradorB, { id: tarefaId, status: "concluida" })).rejects.toThrow(/não encontrada/);
  });

  it("atribuir o chamado leva junto a tarefa sem dono", async () => {
    await svc.atualizarChamado(atores.admin, { id: chCob, responsavelId: atores.cobrador.id });
    await trab.aoAtribuirChamado(chCob, atores.cobrador.id);
    const [t] = await db.select().from(s.tarefasCobranca).where(eq(s.tarefasCobranca.id, tarefaId));
    expect(t.responsavelId).toBe(atores.cobrador.id);
  });

  it("concluir a última tarefa avisa o escritório (nota interna + e-mail ao responsável)", async () => {
    const extra = await trab.criarTarefaCobranca(atores.admin, { chamadoId: chCob, titulo: "Conferir endereço do devedor" });
    await trab.atualizarTarefaCobranca(atores.cobrador, { id: tarefaId, status: "concluida", conclusao: "2ª via enviada por e-mail." });
    expect((await notas(chCob)).some((n) => n.startsWith("Tarefas de cobrança concluídas"))).toBe(false); // ainda há tarefa aberta
    const antes = enviados.length;
    await trab.atualizarTarefaCobranca(atores.cobrador, { id: extra.id, status: "concluida" });
    await esperar();
    const n = await notas(chCob);
    expect(n.some((x) => x.includes("Tarefas de cobrança concluídas — 2ª via enviada por e-mail.") && x.includes("marque o chamado como resolvido"))).toBe(true);
    const email = enviados.slice(antes).find((e) => e.assunto.startsWith("Pronto para responder"));
    expect(email?.para).toEqual(["cobrador@ex.com"]);
    expect(email?.html).toContain(`https://sis.ex/chamados/${chCob}`);
    const [c] = await db.select().from(s.chamados).where(eq(s.chamados.id, chCob));
    expect(c.status).not.toBe("resolvido");
  });

  let chJur: number; let demandaId: number;

  it("chamado jurídico gera demanda em 'Demandas recebidas' com tarefa inicial; síndico não é o criador", async () => {
    const r = await svc.abrirChamado(atores.sindico, { area: "juridico", assunto: "notificacao", titulo: "Notificar o 501 por obra", descricao: "Obra fora do horário.", prioridade: "urgente" });
    chJur = r.id;
    const g = await trab.gerarTrabalhoDoChamado(r.id, null);
    expect(g?.tipo).toBe("demanda");
    demandaId = g!.id;
    const [d] = await db.select().from(s.demandas).where(eq(s.demandas.id, demandaId));
    expect(d).toMatchObject({ condominioId: condA, equipeId, tipo: "notificacao", prioridade: "urgente", canal: "portal", criadoPorId: null, solicitanteTipo: "Síndico" });
    const [col] = await db.select().from(s.colunasDemanda).where(eq(s.colunasDemanda.id, d.colunaId));
    expect(col.tipo).toBe("entrada");
    const ts = await db.select().from(s.tarefasDemanda).where(eq(s.tarefasDemanda.demandaId, demandaId));
    expect(ts).toHaveLength(1);
    expect(ts[0]).toMatchObject({ responsavelId: null, status: "pendente", prioridade: "alta" });
    expect(ts[0].titulo).toContain("Analisar o pedido do condomínio");
    expect(await trab.gerarTrabalhoDoChamado(r.id, null)).toBeNull();
  });

  it("tarefa inicial sem responsável não impede trocar a equipe; com responsável, impede", async () => {
    const { assertTrocaEquipeSemTarefas } = await import("./db-demandas");
    await expect(assertTrocaEquipeSemTarefas(demandaId)).resolves.toBeUndefined();
    await db.update(s.tarefasDemanda).set({ responsavelId: atores.admin.id }).where(eq(s.tarefasDemanda.demandaId, demandaId));
    await expect(assertTrocaEquipeSemTarefas(demandaId)).rejects.toThrow(/fluxo dedicado/);
  });

  it("painel do chamado mostra tarefa e demanda só para o escritório", async () => {
    const t = await trab.trabalhoDoChamado(atores.admin, chJur);
    expect(t.demandas).toHaveLength(1);
    expect(t.demandas[0]).toMatchObject({ id: demandaId, tarefasTotal: 1, tarefasAbertas: 1 });
    expect((await trab.trabalhoDoChamado(atores.sindico, chJur))).toEqual({ tarefasCobranca: [], demandas: [] });
    await expect(trab.gerarDemandaManual(atores.admin, chJur)).rejects.toThrow(/já tem/);
  });

  it("concluir a demanda no Kanban avisa o escritório no chamado", async () => {
    const { executarDemandasAtomico, getColunaSaida } = await import("./db-demandas");
    const saida = await getColunaSaida();
    const [d] = await db.select().from(s.demandas).where(eq(s.demandas.id, demandaId));
    await executarDemandasAtomico([{ id: demandaId, esperada: d, data: { colunaId: saida!.id } }], { id: atores.admin.id });
    await esperar(200);
    expect((await notas(chJur)).some((n) => n.startsWith(`Demanda jurídica ${d.numero} concluída.`))).toBe(true);
  });

  it("reclassificar para cobrança gera a tarefa; cancelar o chamado cancela tarefas abertas", async () => {
    const r = await svc.abrirChamado(atores.sindico, { area: "administrativo", assunto: "documentos", titulo: "Relatório", descricao: "Relatório de novembro.", prioridade: "normal" });
    expect(await trab.gerarTrabalhoDoChamado(r.id, null)).toBeNull();
    await svc.atualizarChamado(atores.admin, { id: r.id, area: "cobranca", assunto: "acordo" });
    expect((await trab.gerarTrabalhoDoChamado(r.id, atores.admin.id))?.tipo).toBe("tarefa_cobranca");
    await svc.cancelarPeloCondominio(atores.sindico, r.id, "Resolvido por fora");
    await trab.aoCancelarChamado(r.id, atores.sindico.id);
    const ts = await db.select().from(s.tarefasCobranca).where(eq(s.tarefasCobranca.chamadoId, r.id));
    expect(ts.every((t: any) => t.status === "cancelada")).toBe(true);
  });
});
