/**
 * Central de Chamados com banco real (opcional).
 * CHAMADOS_TEST_DATABASE_URL=mysql://... pnpm exec vitest run server/chamados-integracao.test.ts
 * Use um banco descartável: o teste apaga as tabelas que usa.
 * O Microsoft 365 é simulado (fetch e MSAL falsos); nada sai para a internet.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.CHAMADOS_TEST_DATABASE_URL;
vi.mock("@azure/msal-node", () => ({ ConfidentialClientApplication: class { acquireTokenByClientCredential = async () => ({ accessToken: "tok", expiresOn: new Date(Date.now() + 3600_000) }); } }));

const b64 = (s: string) => Buffer.from(s).toString("base64");
const esperar = () => new Promise((r) => setTimeout(r, 50));

describe.skipIf(!url)("Central de Chamados (integração com banco)", () => {
  let db: any; let schema: any; let svc: typeof import("./chamados");
  let condA: number; let condB: number;
  const atores: Record<string, any> = {};
  const enviados: { para: string[]; assunto: string; html: string }[] = [];

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    delete process.env.CHAMADOS_EMAIL_TRIAGEM;
    const { getDb } = await import("./db");
    schema = await import("../drizzle/schema");
    svc = await import("./chamados");
    db = await getDb();
    for (const t of ["chamadoAnexos", "chamadoMensagens", "chamados", "passwordResetTokens", "userCondominios", "users", "emailConfig", "condominios", "auditLogs"]) {
      await db.execute(`DELETE FROM \`${t}\``);
    }
    await db.insert(schema.emailConfig).values({ tenantId: "t", clientId: "c", clientSecret: "s", emailRemetente: "escritorio@ex.com", nomeRemetente: "Escritório", ativo: 1 });
    condA = Number((await db.insert(schema.condominios).values({ name: "Residencial Sol" }))[0].insertId);
    condB = Number((await db.insert(schema.condominios).values({ name: "Edifício Lua" }))[0].insertId);
    const criar = async (chave: string, role: string, email: string, conds: number[]) => {
      const id = Number((await db.insert(schema.users).values({
        openId: `u_${chave}`, name: chave, email, role, condominioId: conds[0] ?? null, isActive: 1,
      }))[0].insertId);
      if (conds.length) await db.insert(schema.userCondominios).values(conds.map((c) => ({ userId: id, condominioId: c, isActive: 1 })));
      atores[chave] = { id, role, condominioId: conds[0] ?? null, escopoCondominios: null, name: chave };
    };
    await criar("admin", "admin", "admin@ex.com", []);
    await criar("sindicoA", "sindico", "sindico.a@ex.com", [condA]);
    await criar("loginA", "sindico", "residencialsol@condominio.local", [condA]);
    await criar("sindicoB", "sindico", "sindico.b@ex.com", [condB]);
    await criar("advogada", "advogado", "adv@ex.com", [condA]);
    vi.stubGlobal("fetch", async (u: string, init: any) => {
      if (u.includes("/sendMail")) {
        const m = JSON.parse(init.body).message;
        enviados.push({ para: m.toRecipients.map((r: any) => r.emailAddress.address), assunto: m.subject, html: m.body.content });
        return new Response(null, { status: 202 });
      }
      return new Response("{}", { status: 404 });
    });
  });

  let chamadoId: number;

  it("síndico abre chamado com anexo; protocolo e prazo gravados", async () => {
    const r = await svc.abrirChamado(atores.sindicoA, {
      area: "juridico", assunto: "notificacao", titulo: "Barulho no 302", descricao: "Morador do 302 faz barulho após 22h.",
      unidade: "302", prioridade: "normal", anexos: [{ nome: "foto.jpg", base64: b64("JPEGDATA") }],
      condominioId: condB, // tentativa de abrir em condomínio alheio
    }).catch((e) => e);
    expect(r).toBeInstanceOf(Error);
    const ok = await svc.abrirChamado(atores.sindicoA, {
      area: "juridico", assunto: "notificacao", titulo: "Barulho no 302", descricao: "Morador do 302 faz barulho após 22h.",
      unidade: "302", prioridade: "normal", anexos: [{ nome: "foto.jpg", base64: b64("JPEGDATA") }],
    });
    chamadoId = ok.id;
    expect(ok.protocolo).toMatch(/^CH-\d{4}-\d{5}$/);
    expect(ok.lado).toBe("condominio");
    const d = await svc.detalheChamado(atores.sindicoA, ok.id);
    expect(d).toMatchObject({ status: "aberto", canal: "portal", condominioNome: "Residencial Sol", ultimaInteracaoLado: "condominio" });
    expect(d.prazoResposta).toBeTruthy();
    expect(d.anexosAbertura.map((a) => a.nome)).toEqual(["foto.jpg"]);
  });

  it("isolamento: outro condomínio não vê nem baixa; mesma carteira vê", async () => {
    await expect(svc.detalheChamado(atores.sindicoB, chamadoId)).rejects.toThrow(/não encontrado/);
    expect((await svc.listarChamados(atores.sindicoB, {})).total).toBe(0);
    expect((await svc.listarChamados(atores.sindicoA, {})).total).toBe(1);
    expect((await svc.listarChamados(atores.loginA, {})).total).toBe(1);
    expect((await svc.listarChamados(atores.admin, {})).total).toBe(1);
    expect((await svc.listarChamados(atores.advogada, {})).total).toBe(1);
    const anexo = (await svc.detalheChamado(atores.admin, chamadoId)).anexosAbertura[0];
    await expect(svc.baixarAnexo(atores.sindicoB, anexo.id)).rejects.toThrow();
    expect(Buffer.from((await svc.baixarAnexo(atores.sindicoA, anexo.id)).base64, "base64").toString()).toBe("JPEGDATA");
    await expect(svc.atualizarChamado(atores.sindicoA, { id: chamadoId, status: "resolvido" })).rejects.toThrow(/escritório/);
  });

  it("nota interna e anexo interno ficam ocultos para o condomínio", async () => {
    await svc.responderChamado(atores.admin, { id: chamadoId, conteudo: "Verificar convenção art. 12", interna: true, anexos: [{ nome: "parecer.pdf", base64: b64("%PDF") }] });
    let c = await svc.detalheChamado(atores.admin, chamadoId);
    expect(c.status).toBe("aberto"); // nota interna não conta como resposta
    expect(c.primeiraRespostaEm).toBeNull();
    const sind = await svc.detalheChamado(atores.sindicoA, chamadoId);
    expect(sind.mensagens.some((m) => m.conteudo.includes("convenção"))).toBe(false);
    const anexoInterno = c.mensagens.find((m) => m.interna)!.anexos[0];
    await expect(svc.baixarAnexo(atores.sindicoA, anexoInterno.id)).rejects.toThrow();
    // síndico não consegue gravar nota interna
    await svc.responderChamado(atores.sindicoA, { id: chamadoId, conteudo: "Tentando nota", interna: true });
    c = await svc.detalheChamado(atores.admin, chamadoId);
    expect(c.mensagens.find((m) => m.conteudo === "Tentando nota")).toMatchObject({ interna: false, lado: "condominio" });
  });

  it("resposta do escritório: primeira resposta, status e avisos", async () => {
    await svc.responderChamado(atores.admin, { id: chamadoId, conteudo: "Vamos preparar a notificação." });
    const c = await svc.detalheChamado(atores.admin, chamadoId);
    expect(c.status).toBe("em_andamento");
    expect(c.primeiraRespostaEm).toBeTruthy();
    expect(c.situacaoPrazo).toBe("respondido_no_prazo");
    expect(c.ultimaInteracaoLado).toBe("escritorio");
    // e-mail ao condomínio: só e-mails reais (login @condominio.local fica de fora)
    expect(await svc.emailsDoCondominio(condA)).toEqual(["sindico.a@ex.com"]);
    const avisos = await import("./chamados-avisos");
    await avisos.avisarRespostaDoEscritorio({ ...c }, "Vamos preparar a notificação.", "https://sis.ex");
    const ultimo = enviados.at(-1)!;
    expect(ultimo.para).toEqual(["sindico.a@ex.com"]);
    expect(ultimo.html).toContain("https://sis.ex/chamados/");
    const notas = (await svc.detalheChamado(atores.admin, chamadoId)).mensagens.filter((m) => m.lado === "sistema" && m.interna);
    expect(notas.at(-1)!.conteudo).toContain("enviado para sindico.a@ex.com");
  });

  it("atualizar: responsável, aguardando condomínio, resolvido e reabertura pelo condomínio", async () => {
    await expect(svc.atualizarChamado(atores.admin, { id: chamadoId, responsavelId: atores.sindicoA.id })).rejects.toThrow(/Responsável inválido/);
    let r = await svc.atualizarChamado(atores.admin, { id: chamadoId, responsavelId: atores.advogada.id, status: "aguardando_condominio" });
    expect(r).toMatchObject({ alterado: true, statusNovo: "aguardando_condominio" });
    expect((await svc.listarChamados(atores.admin, { responsavelId: atores.advogada.id })).total).toBe(1);
    expect((await svc.listarChamados(atores.admin, { responsavelId: "sem" })).total).toBe(0);
    await svc.responderChamado(atores.sindicoA, { id: chamadoId, conteudo: "Segue o regimento." });
    expect((await svc.detalheChamado(atores.admin, chamadoId)).status).toBe("em_andamento");
    r = await svc.atualizarChamado(atores.advogada, { id: chamadoId, status: "resolvido" });
    let c = await svc.detalheChamado(atores.admin, chamadoId);
    expect(c.status).toBe("resolvido");
    expect(c.resolvidoEm).toBeTruthy();
    const resp = await svc.responderChamado(atores.sindicoA, { id: chamadoId, conteudo: "O barulho continua." });
    expect(resp.reaberto).toBe(true);
    c = await svc.detalheChamado(atores.admin, chamadoId);
    expect(c.status).toBe("em_andamento");
    expect(c.resolvidoEm).toBeNull();
    expect(c.mensagens.some((m) => m.conteudo === "Chamado reaberto pelo condomínio.")).toBe(true);
    // mudança de área sem assunto válido cai em "outro"
    await svc.atualizarChamado(atores.admin, { id: chamadoId, area: "cobranca" });
    c = await svc.detalheChamado(atores.admin, chamadoId);
    expect(c).toMatchObject({ area: "cobranca", assunto: "outro" });
    expect((await svc.atualizarChamado(atores.admin, { id: chamadoId, area: "cobranca" })).alterado).toBe(false);
  });

  it("escritório registra em nome do condomínio; síndico cancela; resumo da fila", async () => {
    const reg = await svc.abrirChamado(atores.admin, {
      condominioId: condB, area: "cobranca", assunto: "segunda_via", titulo: "2ª via apto 101", descricao: "Pedido feito no grupo.",
      prioridade: "urgente", canal: "whatsapp",
    });
    let c = await svc.detalheChamado(atores.admin, reg.id);
    expect(c).toMatchObject({ canal: "whatsapp", prioridade: "urgente", ultimaInteracaoLado: "escritorio" });
    expect(new Date(c.prazoResposta!).getTime() - new Date(c.createdAt).getTime()).toBeLessThanOrEqual(4 * 3600_000 + 2000);
    await expect(svc.cancelarPeloCondominio(atores.admin, reg.id)).rejects.toThrow();
    await svc.cancelarPeloCondominio(atores.sindicoB, reg.id, "Já resolvemos");
    c = await svc.detalheChamado(atores.sindicoB, reg.id);
    expect(c.status).toBe("cancelado");
    await expect(svc.responderChamado(atores.sindicoB, { id: reg.id, conteudo: "oi" })).rejects.toThrow(/cancelado/);
    await expect(svc.cancelarPeloCondominio(atores.sindicoB, reg.id)).rejects.toThrow(/encerrado/);

    await svc.abrirChamado(atores.sindicoA, { area: "administrativo", assunto: "documentos", titulo: "Relatório mensal", descricao: "Enviar relatório de outubro.", prioridade: "normal" });
    const resumo = await svc.resumoFila(atores.admin);
    expect(resumo).toMatchObject({ abertos: 2, semResponsavel: 1, aguardandoEscritorio: 2, aguardandoCondominio: 0, atrasados: 0 });
    expect(resumo.mediaPrimeiraRespostaHoras).not.toBeNull();
    await expect(svc.resumoFila(atores.sindicoA)).rejects.toThrow(/escritório/);
    expect((await svc.listarChamados(atores.admin, { busca: "Relatório" })).total).toBe(1);
    expect((await svc.listarChamados(atores.admin, { busca: "Edifício Lua", status: "todos" })).total).toBe(1);
    expect((await svc.listarChamados(atores.admin, { status: "cancelado" })).total).toBe(1);
  });

  it("convite: link de 72h e lista de acessos", async () => {
    const link = await svc.gerarLinkConvite(atores.sindicoB.id, "https://sis.ex/");
    expect(link).toMatch(/^https:\/\/sis\.ex\/reset-password\?token=[0-9a-f]{64}$/);
    const [tok] = await db.select().from(schema.passwordResetTokens);
    expect(new Date(tok.expiresAt).getTime() - Date.now()).toBeGreaterThan(71 * 3600_000);
    // gerar de novo invalida o link anterior
    await svc.gerarLinkConvite(atores.sindicoB.id, "https://sis.ex");
    expect((await db.select().from(schema.passwordResetTokens)).length).toBe(1);
    const acessos = await svc.listarAcessosSindicos();
    expect(acessos.map((a) => a.name).sort()).toEqual(["loginA", "sindicoA", "sindicoB"]);
    expect(acessos.find((a) => a.name === "loginA")!.emailValido).toBe(false);
    expect(acessos.find((a) => a.name === "sindicoB")!.ultimoConvite).toBeTruthy();
    await expect(svc.usuarioSindicoParaConvite(atores.loginA.id)).rejects.toThrow(/e-mail real/);
    await expect(svc.usuarioSindicoParaConvite(atores.admin.id)).rejects.toThrow(/não encontrado/);
    await esperar();
  });
});
