/**
 * Integração: réguas padrão + status do boleto, contra um MySQL/MariaDB real (opcional).
 * Rode com: REGUA_TEST_DATABASE_URL=mysql://usuario:senha@localhost:3306/banco_de_teste pnpm exec vitest run --no-file-parallelism server/regua
 * (--no-file-parallelism: divide o banco com regua-integracao.test.ts). O envio de e-mail é simulado.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.REGUA_TEST_DATABASE_URL;
const enviados: Array<{ destinatario: string; assunto: string; html: string }> = [];
let aoEnviar: ((destinatario: string) => Promise<void>) | null = null;
vi.mock("./email-service", () => ({
  getEmailConfig: async () => ({ id: 1, ativo: 1 }),
  enviarEmailMicrosoft365: async (p: any) => {
    if (aoEnviar) await aoEnviar(p.destinatario);
    enviados.push({ destinatario: p.destinatario, assunto: p.assunto, html: p.corpoHtml });
    return { sucesso: true, emailEnviadoId: enviados.length };
  },
}));

describe.skipIf(!url)("réguas padrão ligadas ao boleto (integração com banco)", () => {
  let db: any; let schema: any; let executarRegua: any; let criarReguasPadrao: any; let eq: any;
  let lembreteId: number; let atrasoId: number; let cond: number;
  const dia = (n: number) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d; };
  const devedor = async (name: string) =>
    Number((await db.insert(schema.devedores).values({ name, email: `${name.toLowerCase()}@ex.com`, condominioId: cond, unitNumber: name.slice(0, 3) }))[0].insertId);
  const cobranca = async (devedorId: number, dias: number, extra: Record<string, unknown> = {}) =>
    Number((await db.insert(schema.cobrancas).values({ devedorId, condominioId: cond, amount: 10000, dueDate: dia(dias), status: "pendente", monthReference: `ref${dias}`, ...extra }))[0].insertId);
  let seq = 0;
  const emissao = (cobrancaId: number, status: string, extra: Record<string, unknown> = {}) => {
    seq++;
    return db.insert(schema.btgCobrancasEmitidas).values({
      btgIntegracaoId: 1, btgContaRecebedoraId: 1, condominioId: cond, origemTipo: "cobranca", origemId: cobrancaId, revisao: 1,
      externalId: `ext-${seq}`, idempotencyKey: `idem-${seq}`, status, amount: 10000, dueDate: new Date(), agenciaRecebedora: "1", contaRecebedora: "2", ...extra,
    });
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    ({ executarRegua, criarReguasPadrao } = await import("./db-reguas"));
    ({ eq } = await import("drizzle-orm"));
    const { getDb } = await import("./db");
    schema = await import("../drizzle/schema");
    db = await getDb();
    for (const t of ["reguaDisparos", "reguaPosicoes", "reguasCobranca", "tentativasCobranca", "btgCobrancasEmitidas", "boletosUpload", "cobrancas", "devedores", "condominios"]) {
      await db.execute(`DELETE FROM \`${t}\``);
    }
    cond = Number((await db.insert(schema.condominios).values({ name: "Residencial Boleto" }))[0].insertId);
  });

  it("cria as duas réguas padrão desativadas, com as etapas pedidas, e não duplica", async () => {
    const [a, b] = await Promise.all([criarReguasPadrao(), criarReguasPadrao().catch((e: Error) => e)]);
    const r = a.criadas ? a : b;
    expect(r.criadas.map((x: any) => x.nome)).toEqual(["Lembrete de vencimento do boleto", "Boleto em atraso"]);
    const segunda = await criarReguasPadrao();
    expect(segunda.criadas).toEqual([]);
    expect(segunda.existentes).toHaveLength(2);
    const reguas = (await db.execute("SELECT id, nome, ativa FROM reguasCobranca ORDER BY id"))[0];
    expect(reguas).toHaveLength(2);
    expect(reguas.every((x: any) => Number(x.ativa) === 0)).toBe(true);
    [lembreteId, atrasoId] = reguas.map((x: any) => Number(x.id));
    const dias = async (id: number) => (await db.execute(`SELECT diasInadimplencia d, tipoAcao t FROM reguaPosicoes WHERE reguaId=${id} ORDER BY d`))[0];
    expect((await dias(lembreteId)).map((x: any) => [Number(x.d), x.t])).toEqual([[-10, "email"], [-5, "email"], [-3, "email"], [0, "email"]]);
    expect((await dias(atrasoId)).map((x: any) => Number(x.d))).toEqual([1, 5, 15, 30]);
  });

  it("régua desativada: a prévia funciona, o envio não", async () => {
    const ana = await devedor("Ana");
    const c = await cobranca(ana, -3);
    await emissao(c, "emitida", { bankSlipUrl: "https://btg.example/boleto-ana.pdf", linhaDigitavel: "00190.00009 01234" });
    const previa = await executarRegua(lembreteId, { simular: true, intervaloEmailMs: 0 });
    expect(previa.erros).toEqual([]);
    expect(previa.previa.map((p: any) => [p.devedorNome, p.situacao, p.boletos])).toEqual([["Ana", "enviar", ["emitido"]]]);
    expect(previa.previa[0].etapa).toMatch(/^Seu boleto do Residencial Boleto vence em \d{2}\/\d{2}\/\d{4}$/);
    const real = await executarRegua(lembreteId, { intervaloEmailMs: 0 });
    expect(real.erros).toEqual(["Régua não encontrada ou inativa"]);
    expect(enviados).toHaveLength(0);
  });

  it("lembrete de vencimento: só boleto emitido; pago, cancelado e sem boleto ficam de fora", async () => {
    await db.update(schema.reguasCobranca).set({ ativa: 1 }).where(eq(schema.reguasCobranca.id, lembreteId));
    await db.update(schema.reguasCobranca).set({ ativa: 1 }).where(eq(schema.reguasCobranca.id, atrasoId));
    const semBoleto = await devedor("Beto");
    await cobranca(semBoleto, -3);
    const pagaNoBanco = await devedor("Caio"); // banco confirmou, cobrança ainda pendente
    await emissao(await cobranca(pagaNoBanco, -3), "paga");
    const cancelado = await devedor("Dani");
    await cobranca(cancelado, -5, { btgCollectionId: "c1", btgStatus: "CANCELED" });
    const cnab = await devedor("Edu"); // remessa CNAB enviada
    await cobranca(cnab, -10, { statusRemessa: "enviado", nossoNumero: "1000000555", pixCopiaCola: "000201cnab" });
    const pdf = await devedor("Fabi"); // PDF anexado
    const cf = await cobranca(pdf, 0);
    await db.insert(schema.boletosUpload).values({ cobrancaId: cf, condominioId: cond, nomeArquivo: "b.pdf", urlS3: "s3://x", fileKey: "k", uploadedBy: 1 });
    const longe = await devedor("Gil"); // 11 dias antes: nenhuma etapa ainda
    await emissao(await cobranca(longe, -11), "emitida");

    const r = await executarRegua(lembreteId, { intervaloEmailMs: 0 });
    expect(r.erros).toEqual([]);
    expect(r.semBoletoEmitido).toBe(1);
    expect(r.boletoPagoOuCancelado).toBe(2);
    const porDestino = Object.fromEntries(enviados.map(e => [e.destinatario, e]));
    expect(Object.keys(porDestino).sort()).toEqual(["ana@ex.com", "edu@ex.com", "fabi@ex.com"]);
    expect(porDestino["ana@ex.com"].html).toContain('href="https://btg.example/boleto-ana.pdf"');
    expect(porDestino["ana@ex.com"].html).toContain("00190.00009 01234");
    expect(porDestino["edu@ex.com"].assunto).toMatch(/^Lembrete: seu boleto do Residencial Boleto vence em/);
    expect(porDestino["fabi@ex.com"].assunto).toBe("Seu boleto do Residencial Boleto vence hoje");
    // a régua de atraso não pega nada que ainda não venceu
    const antes = enviados.length;
    await executarRegua(atrasoId, { intervaloEmailMs: 0 });
    expect(enviados.length).toBe(antes);
  });

  it("boleto sem e-mail enviado volta a valer quando o boleto é emitido depois", async () => {
    const beto = Number((await db.execute("SELECT id FROM devedores WHERE name='Beto'"))[0][0].id);
    const cobrancaBeto = Number((await db.execute(`SELECT id FROM cobrancas WHERE devedorId=${beto}`))[0][0].id);
    await emissao(cobrancaBeto, "emitida");
    const antes = enviados.length;
    await executarRegua(lembreteId, { intervaloEmailMs: 0 });
    expect(enviados.slice(antes).map(e => e.destinatario)).toEqual(["beto@ex.com"]);
  });

  it("boleto em atraso: etapa conforme os dias; pagamento no meio da execução para o envio", async () => {
    const hugo = await devedor("Hugo");
    await emissao(await cobranca(hugo, 6), "emitida", { bankSlipUrl: "https://btg.example/hugo.pdf" });
    const ivo = await devedor("Ivo");
    const cobrancaIvo = await cobranca(ivo, 2, { statusRemessa: "retorno_recebido", nossoNumero: "77" });
    const antigo = await devedor("Juca"); // 100 dias: fora da faixa de 60 dias
    await emissao(await cobranca(antigo, 100), "emitida");
    const expirado = await devedor("Lia"); // boleto expirado: ainda é cobrado, sem link de pagamento
    await emissao(await cobranca(expirado, 16), "expirada", { bankSlipUrl: "https://btg.example/expirado.pdf" });

    // Enquanto o e-mail do primeiro devedor sai, o banco confirma o pagamento do Ivo (webhook)
    aoEnviar = async (destinatario) => {
      if (destinatario !== "ivo@ex.com") await db.update(schema.cobrancas).set({ status: "pago" }).where(eq(schema.cobrancas.id, cobrancaIvo));
    };
    const antes = enviados.length;
    let r: any;
    try { r = await executarRegua(atrasoId, { intervaloEmailMs: 0 }); } finally { aoEnviar = null; }
    expect(r.erros).toEqual([]);
    const novos = enviados.slice(antes);
    expect(novos.map(e => e.destinatario).sort()).toEqual(["hugo@ex.com", "lia@ex.com"]);
    expect(r.boletoPagoOuCancelado).toBe(1);
    expect(novos.find(e => e.destinatario === "hugo@ex.com")!.assunto).toBe("Segundo aviso: boleto em atraso — Residencial Boleto");
    expect(novos.find(e => e.destinatario === "hugo@ex.com")!.html).toContain("https://btg.example/hugo.pdf");
    const lia = novos.find(e => e.destinatario === "lia@ex.com")!;
    expect(lia.assunto).toBe("Débito em aberto há 16 dias — Residencial Boleto");
    expect(lia.html).not.toContain("expirado.pdf");
    // Ivo pago: nenhum disparo gravado para ele; nova execução também não envia
    const [{ n }] = (await db.execute(`SELECT COUNT(*) n FROM reguaDisparos WHERE cobrancaId=${cobrancaIvo}`))[0];
    expect(Number(n)).toBe(0);
    const depois = enviados.length;
    await executarRegua(atrasoId, { intervaloEmailMs: 0 });
    expect(enviados.length).toBe(depois);
  });
});
