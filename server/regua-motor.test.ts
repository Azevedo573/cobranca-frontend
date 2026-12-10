import { describe, expect, it } from "vitest";
import {
  chaveGrupoEnvio, condominiosDaRegua, dentroDaFaixa, destinatariosDoDevedor, diasBloqueioContato, diasDeAtraso, estadoDisparos,
  faixaDiasDaRegua, montarEmailRegua, planejarCobranca, renderizarTexto, statusAlvoDaRegua, type PosicaoMotor,
} from "./regua-motor";

const pos = (id: number, dias: number, tipoAcao = "email"): PosicaoMotor => ({ id, diasInadimplencia: dias, tipoAcao, titulo: `Etapa ${dias}`, template: null });
const etapas = [pos(1, -3), pos(2, 5), pos(3, 15), pos(4, 30)];

describe("planejarCobranca", () => {
  it("dívida antiga recebe só a etapa mais avançada; anteriores ficam superadas", () => {
    const p = planejarCobranca(etapas, 200, 10, estadoDisparos([]));
    expect(p.disparar?.id).toBe(4);
    expect(p.superadas.map(x => x.id).sort()).toEqual([1, 2, 3]);
  });
  it("não repete etapa já enviada e não ressuscita etapas superadas", () => {
    const estado = estadoDisparos([
      { posicaoId: 4, cobrancaId: 10, status: "enviado" },
      { posicaoId: 1, cobrancaId: 10, status: "ignorado" }, { posicaoId: 2, cobrancaId: 10, status: "ignorado" }, { posicaoId: 3, cobrancaId: 10, status: "ignorado" },
    ]);
    expect(planejarCobranca(etapas, 201, 10, estado)).toEqual({ disparar: null, superadas: [] });
  });
  it("avança para a próxima etapa quando ela é alcançada", () => {
    const estado = estadoDisparos([{ posicaoId: 2, cobrancaId: 10, status: "enviado" }, { posicaoId: 1, cobrancaId: 10, status: "enviado" }]);
    const p = planejarCobranca(etapas, 15, 10, estado);
    expect(p.disparar?.id).toBe(3);
    expect(p.superadas).toEqual([]);
  });
  it("lembrete preventivo antes do vencimento e nada antes da primeira etapa", () => {
    expect(planejarCobranca(etapas, -3, 1, estadoDisparos([])).disparar?.id).toBe(1);
    expect(planejarCobranca(etapas, -5, 1, estadoDisparos([])).disparar).toBeNull();
  });
  it("tenta de novo após erro, até 3 vezes; depois desiste sem cair para etapa anterior", () => {
    const erro = { posicaoId: 2, cobrancaId: 10, status: "erro" };
    expect(planejarCobranca(etapas, 6, 10, estadoDisparos([erro, erro])).disparar?.id).toBe(2);
    const p = planejarCobranca(etapas, 6, 10, estadoDisparos([erro, erro, erro]));
    expect(p.disparar).toBeNull();
  });
});

describe("configuração da régua", () => {
  it("abrangência de condomínios", () => {
    expect(condominiosDaRegua({ condominioId: 7 })).toEqual([7]);
    expect(condominiosDaRegua({ condominioId: null, abrangenciaCondominio: "todos" })).toBeNull();
    expect(condominiosDaRegua({ condominioId: null, abrangenciaCondominio: "selecionados", condominiosSelecionados: "[1,\"2\",0]" })).toEqual([1, 2]);
    expect(condominiosDaRegua({ condominioId: null, abrangenciaCondominio: "selecionados", condominiosSelecionados: "lixo" })).toEqual([]);
  });
  it("categoria, faixa de dias e bloqueio por contato", () => {
    expect(statusAlvoDaRegua("ajuizada")).toEqual(["judicial"]);
    expect(statusAlvoDaRegua("todos")).toEqual(["pendente", "em_cobranca"]);
    const faixa = faixaDiasDaRegua(JSON.stringify({ diasAtrasoMin: 10, diasAtrasoMax: null }));
    expect([dentroDaFaixa(9, faixa), dentroDaFaixa(10, faixa), dentroDaFaixa(999, faixa)]).toEqual([false, true, true]);
    expect(diasBloqueioContato({ intervaloMinimoContatos: 3, regrasBloqueio: JSON.stringify({ naoDisparar_seContatoRecente: true, diasIntervaloBloqueio: 7 }) })).toBe(7);
    expect(diasBloqueioContato({ intervaloMinimoContatos: 0, regrasBloqueio: JSON.stringify({ naoDisparar_seContatoRecente: false, diasIntervaloBloqueio: 7 }) })).toBe(0);
  });
  it("dias de atraso ignoram o horário", () => {
    expect(diasDeAtraso(new Date(2026, 0, 1, 23, 0), new Date(2026, 0, 11, 1, 0))).toBe(10);
  });
  it("destinatários: e-mail e e-mail 2 válidos, sem duplicar", () => {
    expect(destinatariosDoDevedor({ email: " a@x.com ", email2: "A@X.com" })).toEqual(["a@x.com"]);
    expect(destinatariosDoDevedor({ email: "invalido", email2: "b@y.com.br" })).toEqual(["b@y.com.br"]);
    expect(destinatariosDoDevedor({ email: null, email2: "" })).toEqual([]);
  });
});

describe("montarEmailRegua", () => {
  const dados = {
    nome: "Ana <script>", unidade: "101", bloco: "A", condominio: "Cond. Sol",
    debitos: [
      { valor: 10000, vencimento: new Date(2026, 0, 10), referencia: "01/2026", diasAtraso: 40 },
      { valor: 25050, vencimento: new Date(2026, 1, 10), referencia: "02/2026", diasAtraso: 9 },
    ],
  };
  it("soma os débitos, usa o mais antigo e escapa HTML das variáveis", () => {
    const e = montarEmailRegua({ titulo: "Aviso {{condominio}} - unidade {{unidade}}", template: "Olá {{nome}}, total {{valor}} desde {{vencimento}} ({{dias_atraso}} dias)." }, dados);
    expect(e.assunto).toBe("Aviso Cond. Sol - unidade 101");
    expect(e.html).toContain("Ana &lt;script&gt;");
    expect(e.html).not.toContain("<script>");
    expect(e.html).toMatch(/R\$\s?350,50/);
    expect(e.html).toContain("10/01/2026");
    expect(e.html).toContain("(40 dias)");
    expect(e.html).toContain("<table"); // tabela anexada ao final
  });
  it("{{lista_debitos}} posiciona a tabela no HTML e vira lista no texto", () => {
    const e = montarEmailRegua({ titulo: "T", template: "Débitos:\n{{lista_debitos}}\nFim" }, dados);
    expect(e.html.indexOf("<table")).toBeLessThan(e.html.indexOf("Fim"));
    expect((e.html.match(/<table/g) ?? []).length).toBe(1);
    expect(renderizarTexto("{{lista_debitos}}", dados)).toContain("• 01/2026");
  });
});

describe("chaveGrupoEnvio", () => {
  it("no e-mail, débitos vencidos e a vencer do mesmo devedor saem em mensagens separadas", () => {
    expect(chaveGrupoEnvio(7, pos(4, 30), 40)).toBe(chaveGrupoEnvio(7, pos(2, 5), 6));
    expect(chaveGrupoEnvio(7, pos(1, -3), -2)).not.toBe(chaveGrupoEnvio(7, pos(4, 30), 40));
    expect(chaveGrupoEnvio(7, pos(1, -3), 0)).toBe(chaveGrupoEnvio(7, pos(1, -3), -2)); // vence hoje: ainda não está em atraso
  });
  it("outros canais continuam agrupados por etapa", () => {
    expect(chaveGrupoEnvio(7, pos(2, 5, "whatsapp"), 6)).not.toBe(chaveGrupoEnvio(7, pos(4, 30, "whatsapp"), 40));
  });
});
